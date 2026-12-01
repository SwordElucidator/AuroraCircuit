import {createServer} from "node:http";
import {DatabaseSync} from "node:sqlite";
import {resolve} from "node:path";
import {pathToFileURL, fileURLToPath} from "node:url";
import {parseArgs} from "node:util";
import {fighterName} from "../web/i18n.js";

const dayMs=86400000;
const shanghai=timestamp=>new Date(timestamp+8*3600000).toISOString().slice(0,10);
const modes={solo:"单人",local:"本地分屏",match:"线上匹配",friend:"好友房"};
const modeName=(mode,seats)=>modes[mode]+" "+(seats===2?"1v1":"2v2");
const levels=["简单","普通","困难","专家","噩梦"];
const average=(sum,count)=>count?Math.round(sum/count):null;
function group(map,key,create) {
  if (!map.has(key)) map.set(key,create());
  return map.get(key);
}
const countRow=()=>({people:new Set(),games:0,seconds:0,complete:0,forfeit:0,left:0,active:0});
function tally(row,game,people) {
  for (const id of people) row.people.add(id);
  row.games++; row[game.status]++; row.seconds+=game.seconds;
}
const rows=map=>Array.from(map,([key,v])=>({key,...v,...(v.people && {people:v.people.size})}));
function dateLimit(value) {
  if (typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error("日期使用 YYYY-MM-DD");
  const t=Date.parse(value+"T00:00:00+08:00");
  if (!Number.isFinite(t) || shanghai(t)!==value) throw Error("无效日期");
  return t;
}

export function gameReport(db,{days=7,from,to,now=Date.now()}={}) {
  days=Number(days);
  if (!Number.isInteger(days) || days<1 || days>90) throw Error("天数范围为 1–90");
  const last=dateLimit(to || shanghai(now)), begin=from?dateLimit(from):last-(days-1)*dayMs, end=last+dayMs;
  if (end<=begin || end-begin>90*dayMs) throw Error("日期范围为 1–90 天");
  const byDay=new Map(), byMode=new Map(), byStage=new Map(), byDifficulty=new Map(), pilots=new Map(), lineups=new Map(), queue=new Map();
  const activity=new Map();
  const activityFor=id=>group(activity,id,()=>({browser:activity.size+1,opens:0,queues:0,modes:new Map()}));
  const visitors=new Set(), players=new Set(), solo=new Set(), queued=new Set(), matched=new Set();
  let opens=0, matches=0, playSeconds=0;
  for (let d=begin; d<end; d+=dayMs) byDay.set(shanghai(d),{opens:0,visitors:new Set(),players:new Set(),queued:new Set(),games:0,seconds:0});
  const range=[begin,end];
  for (const v of db.prepare("SELECT visitor,at FROM visits WHERE at>=? AND at<?").iterate(...range)) {
    opens++; visitors.add(v.visitor); activityFor(v.visitor).opens++; const d=byDay.get(shanghai(v.at)); d.opens++; d.visitors.add(v.visitor);
  }
  for (const g of db.prepare("SELECT * FROM games WHERE at>=? AND at<?").iterate(...range)) {
    const day=byDay.get(shanghai(g.at)), ids=JSON.parse(g.visitors), people=new Set(ids.filter(Boolean)), fighters=JSON.parse(g.fighters);
    const mode=modeName(g.mode,g.seats);
    for (const id of people) { players.add(id); day.players.add(id); if(g.mode==="solo") solo.add(id); if(g.mode==="match") matched.add(id); }
    for (const id of people) {
      const a=group(activityFor(id).modes,mode,()=>({games:0,seconds:0}));
      a.games++; a.seconds+=g.seconds;
    }
    day.games++; day.seconds+=g.seconds; playSeconds+=g.seconds; matches++;
    tally(group(byMode,mode,countRow),g,people);
    tally(group(byStage,JSON.stringify([mode,g.stage]),countRow),g,people);
    if (g.mode==="solo") tally(group(byDifficulty,JSON.stringify([mode,levels[g.difficulty]]),countRow),g,people);
    for (const [slot,fighter] of fighters.entries()) {
      if (!fighter) continue;
      const role=g.mode==="solo" && slot!==0?"CPU":"玩家";
      const result=group(pilots,JSON.stringify([mode,fighter,role]),()=>({picks:0,wins:0,losses:0,draws:0,unfinished:0}));
      result.picks++;
      if (g.winner===null) result.unfinished++;
      else if (g.winner===-1) result.draws++;
      else if (g.winner===slot%2) result.wins++;
      else result.losses++;
    }
    const team=side=>fighters.filter((_,i)=>i%2===side).map(id=>id || "unknown").sort().join(" + ");
    const result=group(lineups,JSON.stringify([mode,g.stage,team(0),team(1)]),()=>({games:0,seconds:0,blue:0,red:0,draws:0,unfinished:0}));
    result.games++; result.seconds+=g.seconds;
    result[g.winner===null?"unfinished":g.winner===-1?"draws":g.winner===0?"blue":"red"]++;
  }
  for (const ticket of db.prepare("SELECT visitor,at,seats,fighter,status,wait FROM tickets WHERE at>=? AND at<?").iterate(...range)) {
    activityFor(ticket.visitor).queues++;
    queued.add(ticket.visitor); byDay.get(shanghai(ticket.at)).queued.add(ticket.visitor);
    const r=group(queue,JSON.stringify([modeName('match',ticket.seats),ticket.fighter]),()=>({
      people:new Set(),attempts:0,started:0,cancelled:0,load_failed:0,waiting:0,found:0,waits:[],cancelTime:0}));
    r.people.add(ticket.visitor); r.attempts++; r[ticket.status]++;
    if (ticket.status==='started') r.waits.push(ticket.wait);
    if (ticket.status==='cancelled') r.cancelTime+=ticket.wait;
  }
  const modesRows=rows(byMode).map(r=>({...r,meanSeconds:average(r.seconds,r.games)}));
  const queues=rows(queue).map(({waits,cancelTime,...r})=>{
    waits.sort((a,b)=>a-b);
    return {...r,meanWait:average(waits.reduce((a,b)=>a+b,0),waits.length),p90Wait:waits.length?waits[Math.ceil(waits.length*.9)-1]:null,meanCancel:average(cancelTime,r.cancelled)};
  });
  const expand=(list,fields)=>list.map(({key,...r})=>Object.assign(Object.fromEntries(JSON.parse(key).map((v,i)=>[fields[i],v])),r));
  return {from:shanghai(begin),to:shanghai(last),generated:new Date(now).toISOString(),
    overview:{opens,visitors:visitors.size,players:players.size,soloPlayers:solo.size,queuePlayers:queued.size,matchedPlayers:matched.size,games:matches,gameSeconds:playSeconds},
    daily:rows(byDay).map(r=>({...r,visitors:r.visitors.size,players:r.players.size,queued:r.queued.size})),
    activity:[...activity.values()].map(a=>({...a,modes:rows(a.modes)})),
    modes:modesRows,queue:expand(queues,['mode','fighter']),fighters:expand(rows(pilots),['mode','fighter','role']),
    lineups:expand(rows(lineups),['mode','stage','blueTeam','redTeam']),maps:expand(rows(byStage),['mode','stage']),
    difficulty:expand(rows(byDifficulty),['mode','difficulty'])};
}

const escape=value=>String(value??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function reportHtml(r,{live=false,sample=false}={}) {
  const minutes=s=>s==null?"—":(s/60).toFixed(1);
  const name=id=>id==="unknown"?"未参与统计":id==="custom"?"自定义":fighterName(id,"zh");
  const team=s=>s.split(" + ").map(name).join(" + ");
  const table=(title,columns,data)=>`<section><h2>${title}</h2><div class="scroll"><table><thead><tr>${columns.map(c=>"<th>"+c+"</th>").join("")}</tr></thead><tbody>${data.length?data.map(row=>"<tr>"+row.map(v=>"<td>"+escape(v)+"</td>").join("")+"</tr>").join(""):`<tr><td colspan="${columns.length}">所选时间内暂无记录</td></tr>`}</tbody></table></div></section>`;
  const o=r.overview;
  const cards=[['访问浏览器',o.visitors],['页面打开',o.opens],['开战浏览器',o.players],['单人玩家',o.soloPlayers],['加入匹配',o.queuePlayers],['匹配开战玩家',o.matchedPlayers],['开战局数',o.games],['累计对局分钟',minutes(o.gameSeconds)]];
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>极光回路 · 游戏统计</title><style>
  *{box-sizing:border-box}body{font:15px/1.5 Inter,"Source Sans 3","PingFang SC","Microsoft YaHei",sans-serif;background:#f5f6f8;color:#172331;max-width:1250px;margin:0 auto;padding:24px}h1{font-size:30px}h2{font-size:20px}small,p{color:#475968}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px}.cards div,section{background:white;border:1px solid #dce1e6;border-radius:8px;padding:14px}.cards strong{display:block;font-size:26px}section{margin:18px 0}.scroll{overflow:auto;max-height:500px}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:left;white-space:nowrap;padding:6px 10px;border-bottom:1px solid #e5e8ec}th{background:#eef2f5;position:sticky;top:0}</style>
  <h1>极光回路 · 游戏统计</h1>${sample?"<p><b>演示数据</b> · 来自隔离测试库，用于预览报表。</p>":""}${live?`<form method="get"><label>从 <input name="from" type="date" value="${escape(r.from)}" required></label> <label>至 <input name="to" type="date" value="${escape(r.to)}" required></label> <button>查看</button> <a href="/?days=1">今天</a> · <a href="/?days=7">近 7 天</a> · <a href="/?days=30">近 30 天</a></form>`:""}<p>${escape(r.from)} 至 ${escape(r.to)} · 上海时间 · 生成于 ${escape(new Date(r.generated).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}))}</p>
  <div class="cards">${cards.map(([k,v])=>`<div><small>${escape(k)}</small><strong>${escape(v)}</strong></div>`).join("")}</div>
  ${table("每日访问与游玩",["日期","页面打开","访问浏览器","开战浏览器","排队浏览器","开战局数","对局分钟"],r.daily.map(x=>[x.key,x.opens,x.visitors,x.players,x.queued,x.games,minutes(x.seconds)]))}
  ${table("模式与时长",["模式","浏览器","开战","正常结算","判负退出","中途离开","未结算","对局分钟","平均每局分钟"],r.modes.map(x=>[x.key,x.people,x.games,x.complete,x.forfeit,x.left,x.active,minutes(x.seconds),minutes(x.meanSeconds)]))}
  ${table("线上匹配",["模式","所选角色","浏览器","排队次数","成功开战","取消","载入失败","排队未结","组队载入中","平均等候秒","P90 等候秒","平均取消秒"],r.queue.map(x=>[x.mode,name(x.fighter),x.people,x.attempts,x.started,x.cancelled,x.load_failed,x.waiting,x.found,x.meanWait,x.p90Wait,x.meanCancel]))}
  ${table("角色胜负",["模式","角色","操控者","出场席次","胜","负","平","未结算","胜率（胜负局）"],r.fighters.sort((a,b)=>b.picks-a.picks).map(x=>[x.mode,name(x.fighter),x.role,x.picks,x.wins,x.losses,x.draws,x.unfinished,x.wins+x.losses?(100*x.wins/(x.wins+x.losses)).toFixed(1)+"%":"—"]))}
  ${table("双方阵容",["模式","地图","蓝队","红队","局数","蓝胜","红胜","平局","未结算","平均每局分钟"],r.lineups.sort((a,b)=>b.games-a.games).map(x=>[x.mode,x.stage,team(x.blueTeam),team(x.redTeam),x.games,x.blue,x.red,x.draws,x.unfinished,minutes(average(x.seconds,x.games))]))}
  ${table("地图与难度",["模式","维度","名称","局数","浏览器","对局分钟"],[...r.maps.map(x=>[x.mode,"地图",x.stage,x.games,x.people,minutes(x.seconds)]),...r.difficulty.map(x=>[x.mode,"电脑难度",x.difficulty,x.games,x.people,minutes(x.seconds)])])}
  ${table("逐浏览器游玩明细（本报表内编号）",["浏览器","打开次数","排队次数","游玩模式","对局数","对局分钟"],r.activity.flatMap(x=>x.modes.length?x.modes.map(m=>[x.browser,x.opens,x.queues,m.key,m.games,minutes(m.seconds)]):[[x.browser,x.opens,x.queues,"—",0,0]]))}
  <p>人数按参与统计的浏览器去重，分屏计一台。局数和时长按开战日归属，每场联机只计一次。单机时长扣除暂停和后台，联机为房间开战到结束的时间。异常关闭可能仅保留最后一次进度。胜负包含匹配掉线判负。离线文件版不采集。</p></html>`;
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const {values}=parseArgs({options:{...Object.fromEntries(['db','days','from','to','format','port'].map(k=>[k,{type:'string'}])),serve:{type:'boolean'}}});
  const path=values.db || resolve(process.env.MATCH_DATA_DIR || fileURLToPath(new URL("../.match-data/",import.meta.url)),"analytics.sqlite");
  const read=(options)=>{
    const db=new DatabaseSync(path,{readOnly:true});
    try { db.exec("BEGIN"); return gameReport(db,options); }
    finally { db.close(); }
  };
  if (values.serve) {
    const port=Number(values.port||4185);
    if (!Number.isInteger(port) || port<1 || port>65535) throw Error("无效端口");
    createServer((req,res)=>{
      const host="127.0.0.1:"+port;
      if (req.headers.host!==host || req.method!=="GET") { res.writeHead(403).end(); return; }
      const url=new URL(req.url,"http://"+host);
      if (url.pathname!=="/") { res.writeHead(404).end(); return; }
      try {
        const options={...values};
        for (const k of ["days","from","to"]) if (url.searchParams.has(k)) options[k]=url.searchParams.get(k);
        const body=reportHtml(read(options),{live:true});
        res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
          "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"}).end(body);
      } catch (e) { res.writeHead(400,{"Content-Type":"text/plain; charset=utf-8"}).end(e.message); }
    }).listen(port,"127.0.0.1",()=>console.log("游戏统计 http://127.0.0.1:"+port));
  } else {
    const report=read(values);
    if (!['html','json'].includes(values.format||'html')) throw Error("format 须为 html 或 json");
    console.log(values.format==='json'?JSON.stringify(report,null,2):reportHtml(report));
  }
}
