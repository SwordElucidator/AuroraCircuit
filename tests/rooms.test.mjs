import {officialCatalog} from "../scripts/official-packages.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { MatchRecords, requestPlayer, serveProfile } from "../scripts/match-records.mjs";
import { attachRooms } from "../scripts/rooms.mjs";
import { SORTIE_READY_TICKS } from "../web/combat-pacing.js";
import { frameFormat, networkAxis, packInput, unpackFrames } from "../web/room-wire.js";
import { RoomClient } from "../web/online.js";

test("static site can claim a profile and open a room only from the configured origin", async t => {
  const trusted = "https://acgame.net", other = "https://other.example";
  const before = process.env.MATCH_FRONTEND_ORIGIN;
  process.env.MATCH_FRONTEND_ORIGIN = trusted;
  t.after(() => {
    if (before === undefined) delete process.env.MATCH_FRONTEND_ORIGIN;
    else process.env.MATCH_FRONTEND_ORIGIN = before;
  });
  const records = new MatchRecords();
  const server = createServer((req,res) => serveProfile(req,res,records));
  attachRooms(server,records);
  server.listen(0,"127.0.0.1"); await once(server,"listening");
  const host = "127.0.0.1:"+server.address().port;
  t.after(() => new Promise(done => server.close(done)));
  const profile = origin => fetch("http://"+host+"/api/match-profile",{method:"POST",headers:{Origin:origin}});
  const accepted = await profile(trusted);
  assert.equal(accepted.status,200);
  assert.equal(accepted.headers.get("access-control-allow-origin"),trusted);
  assert.equal(accepted.headers.get("access-control-allow-credentials"),"true");
  assert.match(accepted.headers.get("set-cookie"),/HttpOnly/);
  const rejected = await profile(other);
  assert.equal(rejected.status,403);
  assert.equal(rejected.headers.get("access-control-allow-origin"),null);
  const ws = new WebSocket("ws://"+host+"/match",{origin:trusted});
  await once(ws,"open");
  const closed = once(ws,"close");
  ws.close(); await closed;
  const wrong = new WebSocket("ws://"+host+"/match",{origin:other});
  await assert.rejects(once(wrong,"open"));
});

async function client(url, request, clients, cookie) {
  const ws = new WebSocket(url,{headers:cookie ? {Cookie:cookie} : {}});
  clients.push(ws);
  const messages = [];
  ws.on("message", data => {
    const packet = JSON.parse(data);
    messages.push(Array.isArray(packet) ? {...unpackFrames(packet), compact:true} : packet);
    ws.emit("packet");
  });
  const take = async (type, predicate = () => true) => {
    for (;;) {
      const index = messages.findIndex(m => m.type === type && predicate(m));
      if (index !== -1) return messages.splice(index,1)[0];
      await once(ws,"packet",{signal:AbortSignal.timeout(3000)});
    }
  };
  const send = msg => ws.send(JSON.stringify(msg));
  await once(ws,"open"); send({catalogRevision:officialCatalog.revision,...request});
  return {ws,send,take};
}

test("rooms reject stale or missing catalog revisions and exclude EX fighters from seats and queues", async t => {
  const server=createServer(),clients=[];
  attachRooms(server); server.listen(0,"127.0.0.1"); await once(server,"listening");
  t.after(async()=>{ for (const ws of clients) ws.terminate(); await new Promise(done=>server.close(done)); });
  const url="ws://127.0.0.1:"+server.address().port+"/match";
  for (const catalogRevision of [null,"old"]) {
    const peer=await client(url,{type:"create",count:2,catalogRevision},clients);
    assert.match((await peer.take("ended")).reason,/官方内容包/);
  }
  const queue=await client(url,{type:"queue",count:2,fighter:"harbor_tide"},clients);
  assert.match((await queue.take("ended")).reason,/官方/);
  const host=await client(url,{type:"create",count:2},clients);
  const initial=await host.take("lobby");
  host.send({type:"pick",fighter:"harbor_tide"});
  assert.match((await host.take("error")).reason,/官方/);
  for (const stage of ["harbor_yard","constructor"]) {
    host.send({type:"stage",stage});
    assert.match((await host.take("error")).reason,/地图.*官方/);
  }
  host.send({type:"ready",ready:true});
  const after=await host.take("lobby");
  assert.equal(after.stage,initial.stage);
  assert.equal(after.seats[0].fighter,initial.seats[0].fighter);
});

for (const count of [2,4]) test(`online ${count}-seat room synchronizes loading, seat-bound input frames and disconnect`, async t => {
  const server = createServer(), clients = [];
  attachRooms(server);
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(async () => {
    for (const ws of clients) ws.terminate();
    await new Promise(done=>server.close(done));
  });
  const url = "ws://127.0.0.1:"+server.address().port+"/match";
  const host = await client(url,{type:"create",count},clients);
  const {code} = await host.take("lobby");
  const seats = [host];
  for(let i=1;i<count;i++) {
    const guest = await client(url,{type:"join",code},clients);
    assert.equal((await guest.take("seat")).slot,i);
    seats.push(guest);
  }
  const full = await client(url,{type:"join",code},clients);
  assert.match((await full.take("ended")).reason,/已满/);
  const stage=count===2?"ak_chernobog":"prism_relay", fighter=count===2?"ak_amiya":"sylvie";
  host.send({type:"stage",stage});
  host.send({type:"pick",fighter});
  seats.at(-1).send({type:"pick",fighter:"chloe"});
  await host.take("lobby",m=>m.stage===stage && m.seats[0]?.fighter===fighter && m.seats.at(-1)?.fighter==="chloe");
  for(const peer of seats) peer.send({type:"ready",ready:true});
  for(const peer of seats) {
    const msg = await peer.take("load");
    assert.equal(msg.ids.length,count); assert.equal(msg.ids.at(-1),"chloe");assert.equal(msg.ids[0],fighter);
    assert.equal(msg.stage,stage);
  }
  for(const peer of seats.slice(0,-1)) peer.send({type:"loaded"});
  seats.at(-1).send({type:"loaded"});
  for(const peer of seats) await peer.take("start");
  const last = seats.at(-1);
  last.send({type:"input",input:{x:1,press:["melee"],held:{right:true},releaseShot:true}});
  await Promise.all(seats.map(async peer => {
    let next = 1;
    while (next <= SORTIE_READY_TICKS + 1) {
      const packet = await peer.take("frames");
      assert.equal(packet.first,next);
      for (const frame of packet.frames) {
        if (next <= SORTIE_READY_TICKS) assert.deepEqual(frame,Array.from({length:count},()=>({})));
        if (next === SORTIE_READY_TICKS + 1) {
          const input = frame.at(-1);
          assert.equal(input.x,1);
          assert.equal(input.held.right,true);
          assert.ok(!input.press?.length && !input.releaseShot);
        }
        next++;
      }
    }
  }));
  seats.at(-1).send({type:"input",slot:0,input:{x:9,z:0,press:["jump"],held:{jump:true}}});
  const withJump = m => m.frames.some(frame=>frame.at(-1).press?.includes("jump"));
  const frames = await Promise.all(seats.map(p=>p.take("frames",withJump)));
  for(const msg of frames) assert.deepEqual(msg,frames[0]);
  const row = frames[0].frames.find(frame=>frame.at(-1).press?.includes("jump"));
  assert.equal(row.at(-1).x,1); assert.equal(row[0].held?.jump,undefined);
  host.send({type:"input",input:{press:["special_melee"],specialMeleeAxis:{x:-2,z:.5}}});
  host.send({type:"input",input:{x:0,z:0}});
  const chord=await host.take("frames",m=>m.frames.some(f=>f[0].press?.includes("special_melee")));
  assert.deepEqual(chord.frames.find(f=>f[0].press?.includes("special_melee"))[0].specialMeleeAxis,{x:-1,z:.5});
  const guardTaps=[{id:"pad6",x:0,z:-1},{id:"pad2",x:0,z:1}];
  host.send({type:"input",input:{directionTaps:guardTaps,held:{up:true}}});
  const guardFrames=await Promise.all(seats.map(p=>p.take("frames",
    m=>m.frames.some(f=>f[0].directionTaps?.some(t=>t.id==="pad2")))));
  const guardInput=guardFrames[0].frames.find(f=>f[0].directionTaps?.length)[0];
  assert.deepEqual(guardInput.directionTaps,guardTaps);
  assert.equal(guardInput.held.up,true);
  for (const packet of guardFrames) assert.deepEqual(packet,guardFrames[0]);
  seats.at(-1).ws.close();
  await Promise.all(seats.slice(0,-1).map(p=>p.take("ended",m=>m.reason.includes("离开"))));
});

test("mixed room formats replay the same axes and button edges for both players", async t => {
  const server = createServer(), clients = [];
  attachRooms(server);
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(async () => {
    for (const ws of clients) ws.terminate();
    await new Promise(done=>server.close(done));
  });
  const url = "ws://127.0.0.1:"+server.address().port+"/match";
  const host = await client(url,{type:"create",count:2},clients);
  const guest = await client(url,{type:"join",code:(await host.take("lobby")).code,frameFormat},clients);
  assert.equal((await guest.take("seat")).frameFormat,frameFormat);
  for (const p of [host,guest]) p.send({type:"ready",ready:true});
  for (const p of [host,guest]) { await p.take("load"); p.send({type:"loaded"}); }
  await Promise.all([host.take("start"),guest.take("start")]);
  const x = Math.cos(0.73);
  host.send({type:"input",input:{x,z:-x,held:{left:true}}});
  await guest.take("frames",m => m.frames.some(f=>f[0].x===x));
  const edges = {x:0.25,z:-1,held:{main_shot:true,down:true},press:["special_melee","sub_shot","sub_shot","special_shot"],
    directionTaps:[{id:"pad2",x:0,z:1}],releaseShot:true,primaryTaps:3,
    specialMeleeAxis:{x:-0.25,z:0.75},specialShotAxis:{x:0,z:-1},subAxis:{x:0.5,z:0}};
  guest.send(packInput(edges));
  const hasEdges = msg => msg.frames.some(f=>f[1].releaseShot);
  const [oldPacket,newPacket] = await Promise.all([host.take("frames",hasEdges),guest.take("frames",hasEdges)]);
  assert.equal(newPacket.compact,true);
  assert.equal(oldPacket.compact,undefined);
  assert.equal(oldPacket.first,newPacket.first);
  for (const p of [oldPacket,newPacket]) {
    const [legacy,compact] = p.frames.find(f=>f[1].releaseShot);
    assert.equal(legacy.x,x); assert.equal(legacy.z,-x);
    assert.deepEqual(compact,edges);
  }
  guest.send(0);
  await host.take("frames",m=>m.first>oldPacket.first && m.frames.some(f=>f[1].x===0 && !f[1].held?.main_shot));

  // A high-refresh client can send all three stages between two host ticks.
  guest.send(packInput({held:{main_shot:true},press:["main_shot"],chord:1}));
  guest.send(packInput({press:["sub_shot"],chord:3,chordFrom:1,chordWait:1,subAxis:{x:0,z:-1}}));
  guest.send(packInput({press:["awaken"],chord:7,chordFrom:3,chordWait:0}));
  guest.send(0);
  const hasBurst=m=>m.frames.some(f=>f[1].chord===7);
  const bursts=await Promise.all([host.take("frames",hasBurst),guest.take("frames",hasBurst)]);
  for(const p of bursts) {
    const edge=p.frames.find(f=>f[1].chord===7)[1];
    assert.deepEqual(edge.press,["awaken"]);
    assert.equal(edge.chordWait,0);assert.equal(edge.chordFrom,undefined);
    assert.equal(edge.subAxis,undefined);assert.ok(!edge.releaseShot);
  }
  const next=await guest.take("frames",m=>m.first>bursts[1].first);
  assert.ok(next.frames.every(f=>!f[1].chord && !f[1].press?.length));
});

test("compact controls suppress sub-grid axis noise and send release edges immediately", () => {
  const sent = [], net = Object.assign(Object.create(RoomClient.prototype),
    {compact:true,lastSent:-Infinity,send:packet=>sent.push(packet)});
  net.controls({x:0.30001});
  net.lastSent -= 20;
  net.controls({x:0.30002});
  assert.equal(sent.length,1);
  assert.equal(sent[0][1]/1024,networkAxis(0.30001));
  net.controls({x:0.30002,releaseShot:true});
  assert.equal(sent[1][3].releaseShot,true);
  net.compact = false; net.lastSent = -Infinity;
  net.controls({x:0.123456789});
  assert.equal(sent[2].type,"input"); assert.equal(sent[2].input.x,0.123456789);
});

async function matchingServer(t) {
  const records = new MatchRecords();
  const server = createServer((req,res)=>serveProfile(req,res,records)), clients = [];
  attachRooms(server,records);
  server.listen(0,"127.0.0.1"); await once(server,"listening");
  t.after(async () => {
    for (const ws of clients) ws.terminate();
    await new Promise(done=>server.close(done));
  });
  const host = "127.0.0.1:"+server.address().port, url = "ws://"+host+"/match";
  async function profile(cookie) {
    const res = await fetch("http://"+host+"/api/match-profile",{method:"POST",headers:cookie ? {Cookie:cookie} : {}});
    assert.equal(res.status,200);
    return {cookie:res.headers.get("set-cookie").split(";")[0], records:await res.json()};
  }
  const enter = (count,cookie,format)=>client(url,{type:"queue",count,fighter:"dual_k",wins:999,frameFormat:format},clients,cookie);
  function history(cookie,count,wins,losses) {
    const id = requestPlayer({headers:{cookie}});
    const ids = [id,...Array.from({length:count-1},(_,i)=>"fixture-"+i)];
    for (let i=0; i<wins+losses; i++) records.finish(ids,i<wins ? 0 : 1);
  }
  return {profile,enter,history,records};
}

test("timed-out teammates load without AI acknowledgements, share active AI inputs, and save only human records", {timeout:15_000}, async t => {
  const {profile,enter,records}=await matchingServer(t);
  const cookies=[(await profile()).cookie,(await profile()).cookie];
  const a=await enter(4,cookies[0]), b=await enter(4,cookies[1],frameFormat);
  await Promise.all([a.take("queued"),b.take("queued")]);
  const clock=performance.now.bind(performance);
  t.mock.method(performance,"now",()=>clock()+60_000);
  const [sa,sb]=await Promise.all([a.take("seat"),b.take("seat")]);
  assert.notEqual(sa.slot,sb.slot);
  assert.equal(sa.slot%2,sb.slot%2);
  const [load,other]=await Promise.all([a.take("load"),b.take("load")]);
  assert.deepEqual(load,other);
  assert.deepEqual(load.cpuSlots,[0,1,2,3].filter(i=>i%2!==sa.slot%2));
  assert.ok(load.ids.every(id=>officialCatalog.packages.some(pkg=>pkg.fighters.includes(id))));
  for (const p of [a,b]) p.send({type:"loaded"});
  await Promise.all([a.take("start"),b.take("start")]);
  const active=input=>input.x || input.z || input.press?.length || input.releaseShot || Object.values(input.held??{}).some(Boolean);
  const moved=new Set();
  let next=1;
  while (moved.size<2) {
    const [legacy,compact]=await Promise.all([a.take("frames"),b.take("frames")]);
    assert.equal(legacy.first,next);
    assert.equal(compact.first,next);
    assert.equal(compact.frames.length,legacy.frames.length);
    for (const [i,frame] of legacy.frames.entries()) for (const slot of load.cpuSlots) {
      const input=frame[slot], peer=compact.frames[i][slot];
      assert.deepEqual(packInput(peer),packInput(input));
      if (active(input)) { assert.ok(next+i>SORTIE_READY_TICKS); moved.add(slot); }
    }
    next+=legacy.frames.length;
  }
  a.ws.close();
  const result=await b.take("result");
  assert.equal(result.saved,true);
  assert.equal(result.forfeit,sa.slot);
  for (const cookie of cookies) assert.deepEqual((await profile(cookie)).records[4],{wins:0,losses:1,draws:0});
  assert.equal(records.db.prepare("SELECT count(*) AS n FROM records").get().n,2);
});

test("loading failures discard AI seats and reuse the remaining human's original wait", {timeout:15_000}, async t => {
  const {profile,enter,records}=await matchingServer(t);
  const cookie=(await profile()).cookie;
  const a=await enter(4,cookie), b=await enter(4,(await profile()).cookie);
  await Promise.all([a.take("queued"),b.take("queued")]);
  const clock=performance.now.bind(performance);
  t.mock.method(performance,"now",()=>clock()+60_000);
  const first=await a.take("load");
  assert.equal(first.cpuSlots.length,2);
  await b.take("load"); b.ws.close();
  assert.ok((await a.take("queued",q=>q.waitMs>=60_000)).waitMs>=60_000);
  const next=await a.take("load");
  assert.equal(next.cpuSlots.length,3);
  a.send({type:"loaded"}); await a.take("start");
  // The client can receive the close handshake before the server records the forfeit.
  const saved=Promise.withResolvers();
  const finish=records.finish.bind(records);
  t.mock.method(records,"finish",(...args)=>{ finish(...args); saved.resolve(); });
  const closed=once(a.ws,"close"); a.ws.close(); await Promise.all([closed,saved.promise]);
  assert.equal((await profile(cookie)).records[4].losses,1);
});

for(const count of [2,4]) test(`automatic ${count}-seat match assigns players, settles exactly once on forfeit and releases the queue`, async t => {
  const {profile,enter} = await matchingServer(t);
  const cookies=[], players=[];
  for(let i=0;i<count;i++) {
    const {cookie} = await profile(); cookies.push(cookie);
    const p=await enter(count,cookie); players.push(p);
    const q=await p.take("queued");
    assert.deepEqual(q.record,{wins:0,losses:0,draws:0});
    assert.equal(q.count,count);
  }
  const slots = await Promise.all(players.map(async p=>(await p.take("seat")).slot));
  assert.equal(new Set(slots).size,count);
  for(const p of players) { assert.deepEqual((await p.take("load")).ids,Array(count).fill("dual_k")); p.send({type:"loaded"}); }
  await Promise.all(players.map(p=>p.take("start")));
  const leaver = slots[0];
  players[0].ws.close();
  for(const p of players.slice(1)) {
    const result=await p.take("result");
    assert.equal(result.winner,1-leaver%2);
    assert.equal(result.forfeit,leaver); assert.equal(result.saved,true);
    assert.deepEqual(result.scorecard.map(row => [row.hp,row.cost]), result.stats);
    assert.deepEqual(result.scorecard.map(row => row.slot), Array.from({length:count}, (_,i) => i));
    assert.ok(result.scorecard.every(row => row.damage === 0 && row.deaths === 0 &&
      row.kills === 0 && row.assists === 0 && row.mvp === false));
  }
  for(const [i,cookie] of cookies.entries()) {
    const {records} = await profile(cookie), won = slots[i]%2 !== leaver%2;
    assert.deepEqual(records[count],{wins:+won,losses:+!won,draws:0});
    assert.deepEqual(records[count===2 ? 4 : 2],{wins:0,losses:0,draws:0});
  }
  const again = await enter(count,cookies[0]);
  assert.equal((await again.take("queued")).record.losses,1);
});

test("distinct queues, duplicate tabs, cancellation and a loading disconnect preserve records", async t => {
  const {profile,enter} = await matchingServer(t);
  const a=(await profile()).cookie, b=(await profile()).cookie;
  const duel=await enter(2,a); await duel.take("queued");
  const duplicate=await enter(4,a); assert.match((await duplicate.take("ended")).reason,/另一个页面/);
  const team=await enter(4,b); assert.equal((await team.take("queued")).count,4);
  const closed=once(team.ws,"close"); team.ws.close(); await closed;
  const second=await enter(2,b);
  await Promise.all([duel.take("load"),second.take("load")]);
  duel.send({type:"loaded"});
  second.ws.close();
  const status = await duel.take("queued",q=>q.waitMs>0);
  assert.equal(status.count,2); assert.equal((await profile(b)).records[2].losses,0);
});

test("the duel queue reads server history and skips an earlier but incompatible opponent", async t => {
  const {profile,enter,history} = await matchingServer(t);
  const cookies=await Promise.all([profile(),profile(),profile()]).then(rows=>rows.map(r=>r.cookie));
  const records=[[8,2],[2,8],[7,2]], players=[];
  for(const [i,cookie] of cookies.entries()) {
    history(cookie,2,...records[i]);
    const p=await enter(2,cookie); players.push(p);
    assert.equal((await p.take("queued")).record.wins,records[i][0]);
  }
  await Promise.all([players[0].take("load"),players[2].take("load")]);
  assert.equal((await players[1].take("queued",m=>m.waitMs>0)).count,2);
});

test("the team queue assigns actual websocket seats to the most even pair of teams", async t => {
  const {profile,enter,history}=await matchingServer(t);
  const players=[];
  for (const wins of [42,45,40,43]) {
    const {cookie}=await profile();
    history(cookie,4,wins,100-wins);
    const p=await enter(4,cookie); players.push(p);
    await p.take("queued");
  }
  const teams=await Promise.all(players.map(async p=>(await p.take("seat")).slot%2));
  assert.equal(teams[1],teams[2]); assert.equal(teams[0],teams[3]); assert.notEqual(teams[0],teams[1]);
});
