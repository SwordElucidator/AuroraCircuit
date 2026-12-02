import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createServer} from "node:http";
import {once} from "node:events";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {WebSocket} from "ws";
import {GameAnalytics,analyticsEndpoint} from "../scripts/game-analytics.mjs";
import {AnalyticsWriter} from "../scripts/analytics-writer.mjs";
import {gameReport,reportHtml} from "../scripts/game-report.mjs";
import {createGameAnalytics} from "../web/game-analytics.js";
import {attachRooms} from "../scripts/rooms.mjs";
import {MatchRecords} from "../scripts/match-records.mjs";
import {officialCatalog} from "../scripts/official-packages.mjs";

const catalog={packages:[{fighters:['a','b'],stages:['arena']}]};
const newGame=(visitor,changes={})=>({type:'game',id:randomUUID(),visitor,mode:'solo',difficulty:2,stage:'arena',fighters:['a','b'],seconds:0,status:'active',winner:null,...changes});

test("duplicate and reordered local snapshots count one game, separate CPU and survive midnight",t=>{
  let now=Date.parse("2026-11-30T23:59:50+08:00");
  const store=new GameAnalytics(':memory:',catalog,()=>now); t.after(()=>store.close());
  const visitor=randomUUID(),e=newGame(visitor);
  const v={type:'visit',visitor,id:randomUUID()};
  assert.ok(store.ingest(v));store.ingest(v);store.ingest({...v,id:randomUUID()});
  store.ingest(e);now+=25000;
  store.ingest({...e,seconds:25,status:'complete',winner:0});
  store.ingest({...e,seconds:2});store.ingest({...e,seconds:25,status:'complete',winner:0});
  assert.equal(store.ingest({...e,fighters:['custom','unpublished EX title']}),false);
  const r=gameReport(store.db,{now,days:2});
  assert.deepEqual(r.overview,{opens:2,visitors:1,players:1,soloPlayers:1,queuePlayers:0,matchedPlayers:0,games:1,gameSeconds:25});
  assert.equal(r.daily[0].games,1);assert.equal(r.daily[1].games,0);assert.equal(r.modes[0].complete,1);
  assert.equal(r.fighters.find(f=>f.role==='CPU').losses,1);assert.equal(r.fighters.find(f=>f.role==='玩家').wins,1);
  assert.equal(r.activity[0].modes[0].seconds,25);assert.ok(!JSON.stringify(r).includes(visitor));
  assert.match(reportHtml(r),/双方阵容/);
  now+=91*86400000;store.prune();assert.equal(gameReport(store.db,{now}).overview.games,0);
});

test("first-party browser clock excludes background and pause and respects opt-out, file and privacy signals",()=>{
  function mock(protocol='https:',navigator={}) {
    const storage=new Map(),events=[],handlers={},doc={},timers=new Map();
    let now=0;
    const env={location:{protocol},crypto:{randomUUID},navigator,document:{hidden:false,addEventListener:(k,f)=>doc[k]=f},performance:{now:()=>now},
      localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
      addEventListener:(k,f)=>handlers[k]=f,setInterval:f=>{timers.set(1,f);return 1;},clearInterval:k=>timers.delete(k),
      fetch:(url,options)=>{assert.equal(url,'/api/game-analytics'); assert.equal(options.credentials,'omit');events.push(JSON.parse(options.body));return Promise.resolve({ok:true});}};
    return {env,events,timers,storage,handlers,api:createGameAnalytics(env),tick:n=>now+=n,doc};
  }
  const {api,events,tick,doc,env,handlers,timers}=mock();
  assert.equal(events[0].type,'visit');
  const g={mode:'solo',stage:'arena',fighters:['a','b'],difficulty:1};
  api.start(g);tick(32000);timers.get(1)(); api.pause();tick(4000);api.resume();tick(8000);
  env.document.hidden=true;doc.visibilitychange();tick(80000);env.document.hidden=false;doc.visibilitychange();api.resume();
  tick(5000);api.end(1);
  assert.equal(events.at(-1).seconds,45);assert.equal(events.at(-1).winner,1);assert.equal(timers.size,0);
  api.start(g);tick(2100);handlers.pagehide({persisted:false});assert.equal(events.at(-1).status,'left');
  api.configure(false);const n=events.length;api.start(g);api.end(1);assert.equal(events.length,n);
  for(const x of [mock('file:'),mock('https:',{doNotTrack:'1'}),mock('https:',{globalPrivacyControl:true})]) {
    x.api.start(g);assert.equal(x.events.length,0);assert.equal(x.storage.size,0);
  }
});

test("worker-backed intake accepts a same-origin event, rejects invalid data and ignores privacy signals",async t=>{
  const directory=await mkdtemp(join(tmpdir(),'acgame-analytics-test-')),path=join(directory,'stats.sqlite');
  const writer=new AnalyticsWriter(path,catalog), handle=analyticsEndpoint(writer);
  const server=createServer((req,res)=>handle(req,res,{allowReceipt:req.url==='/api/analytics'}));
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  t.after(async()=>{await new Promise(ok=>server.close(ok)); const done=once(writer.worker,'exit');writer.close();await done;await rm(directory,{recursive:true,force:true});});
  const origin='http://127.0.0.1:'+server.address().port, visitor=randomUUID();
  const send=(event,h={})=>fetch(origin,{method:'POST',headers:{origin,'content-type':'application/json',...h},body:JSON.stringify(event)});
  const id=randomUUID();
  assert.equal((await send({type:'visit',visitor,id})).status,204);
  const receipt=headers=>fetch(origin+'/api/analytics',{headers});
  const headers={'X-Visit-Id':id,'X-Visitor-Id':visitor};
  assert.deepEqual(await (await receipt(headers)).json(),{received:true});
  assert.equal((await receipt({...headers,'X-Visitor-Id':randomUUID()})).status,404);
  assert.equal((await receipt({})).status,400);
  assert.equal((await receipt({...headers,origin:'https://other.invalid'})).status,403);
  assert.equal((await fetch(origin,{headers})).status,405);
  assert.equal((await send({type:'visit',visitor,id:randomUUID()},{dnt:'1'})).status,204);
  assert.equal((await send({type:'visit',visitor,id:randomUUID()},{origin:'https://other.invalid'})).status,403);
  assert.equal((await send({type:'visit',visitor,id:randomUUID(),data:'a'.repeat(2048)})).status,413);
  assert.equal((await send(newGame(visitor,{mode:'match'}))).status,400);
  const db=new DatabaseSync(path,{readOnly:true});try {assert.equal(gameReport(db).overview.opens,1);}finally{db.close();}
});

test("real matchmaking counts a cancelled attempt, successful seats, team assignments and authoritative forfeit once",async t=>{
  const store=new GameAnalytics(':memory:',officialCatalog),server=createServer(),clients=[];
  attachRooms(server,new MatchRecords(),store);
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  t.after(async()=>{for(const ws of clients)ws.terminate();await new Promise(ok=>server.close(ok));store.close();});
  async function player(fighter,visitor,count) {
    const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/match',{headers:{Cookie:'af_match_player='+randomUUID().replaceAll('-','').repeat(2)}});
    clients.push(ws);const messages=[];
    ws.on('message',buf=>{const m=JSON.parse(buf);messages.push(m);ws.emit('packet');});
    async function take(type) {
      for(;;){const i=messages.findIndex(m=>m.type===type);if(i>=0)return messages.splice(i,1)[0];await once(ws,'packet',{signal:AbortSignal.timeout(5000)});}
    }
    await once(ws,'open');const send=m=>ws.send(JSON.stringify(m));
    send({type:'queue',catalogRevision:officialCatalog.revision,analyticsVisitor:visitor,count,fighter});
    await take('queued');return {ws,take,send};
  }
  const v1=randomUUID(),v2=randomUUID();
  const cancel=await player('rin',v1,4);cancel.ws.close();await once(cancel.ws,'close');
  const a=await player('rin',v1,2), b=await player('melody',v2,2);
  const [aSeat]=await Promise.all([a.take('seat'),b.take('seat')]);
  await Promise.all([a,b].map(async p=>{await p.take('load');p.send({type:'loaded'});await p.take('start');}));
  b.ws.close();const end=await a.take('result');assert.equal(end.winner,aSeat.slot%2);
  const r=gameReport(store.db);
  assert.equal(r.overview.queuePlayers,2);assert.equal(r.overview.matchedPlayers,2);
  assert.equal(r.overview.games,1);assert.equal(r.modes[0].forfeit,1);
  assert.equal(r.queue.reduce((s,x)=>s+x.started,0),2);assert.equal(r.queue.reduce((s,x)=>s+x.cancelled,0),1);
  assert.equal(r.fighters.find(x=>x.fighter==='rin').wins,1);assert.equal(r.fighters.find(x=>x.fighter==='melody').losses,1);
});

test("private games, partial participation and midgame opt-out keep only participating seats",t=>{
  const store=new GameAnalytics(':memory:',catalog);t.after(()=>store.close());
  const people=[randomUUID(),null,randomUUID(),null];
  const room={matched:false,stage:'arena',seats:people.map((analyticsVisitor,i)=>({analyticsVisitor,fighter:i%2?'b':'a'}))};
  const id=store.onlineStart(room);store.withdraw(null,id,2);store.onlineEnd(id,'left',36);
  const r=gameReport(store.db);assert.equal(r.modes[0].key,'好友房 2v2');assert.equal(r.modes[0].people,1);
  assert.equal(r.fighters.length,1);assert.equal(r.fighters[0].unfinished,1);assert.equal(r.overview.gameSeconds,36);
  assert.equal(store.onlineStart({...room,seats:room.seats.map(()=>({}))}),undefined);
});
