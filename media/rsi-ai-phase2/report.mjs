import fs from "node:fs";
import {prepare} from "../../web/combat.js";
import {summarize} from "./summary.mjs";
import {verifiedFreeze} from "./freeze.mjs";

const root=new URL("./",import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL(name+".json",root)));
const {stages}=prepare(JSON.parse(fs.readFileSync(new URL("../../assets/game-data.json",root))));
const generations=["1b","Round 2","Round 2b"];
const selfs=["baseline","round2-baseline/current","current"].map(read);
const batches=["mirror","validation","holdout","blind","blind2"];
const versus=batches.map(read),previous=read("round2"),proof=read("verification");
const movement=["movement-round2","movement-round2b"].map(read);
const cover=read("cover");
const digest=verifiedFreeze();
if(proof.freeze!==digest)throw Error("verification.json does not match frozen controller");
const percent=(n,d)=>d?(100*n/d).toFixed(2)+"%":"—";
const ratio=(n,d)=>n+"/"+d+"（"+percent(n,d)+"）";
const summaries=selfs.map(summarize);
const mode=(g,n)=>g.filter(x=>x.ids.length===n);
const wins=gs=>gs.filter(g=>g.newTeam===g.winner).length;
const rowSum=(rows,k)=>rows.reduce((n,r)=>n+r[k],0);
const lines=[];
const line=s=>lines.push(s);
const table=(heads,rows)=>{
  line("");line("| "+heads.join(" | ")+" |");line("|"+heads.map(()=>"---").join("|")+"|");
  for(const cells of rows)line("| "+cells.join(" | ")+" |");
  line("");
};
line("# Nightmare AI · Round 2b 验收");
line("");
line("三代 AI 均运行在已封板的 1b 战斗规则下。八图各跑一场 1v1 和一场 2v2 自对局。强度测试每批 12 组单挑、12 组双打阵容，每组使用同一种子交换新版出生边，各跑一场。180 秒超时采用游戏内结算，平局计入分母。人分钟含死亡等待，以 60 Hz 对战时钟计算。");
line("");
line("## 实战改动");
line("");
line("单挑在没有来弹、着地机会或已预约的第二枪时可以从 BD 起跳。抓落地成功进入追击时，AI 会为下一发 BR 保留输入。正面来弹以飞行轨迹及到达时间区分预警和即将命中，侧后方另行观察。低槽、被夹击或无法及时离开照射时保留盾，横移有空间时用 Step 或 BD。");
line("");
line("双打后卫优先比较追兵与队友的方向，在气量 35–57 的可行动区间也能斜向脱离。锁定变更计入滚动窗口，并给强制击坠换锁留余量。救援用可用武器的发射和到达时间选招。双打援射的武装排序由 13 套实战武装在五个距离、侧移／着地／交火三种场景的离线实打生成。");
line("");
line("F 觉在命中确认和合法射转格窗口优先出派生。空中用可以连主射的武装进入 freefall，判断高度、下落速度、蓄力和武装是否足止。释放、气量、降落和觉醒均由原有游戏输入与 1b 规则结算。");
line("");
line("## 换边胜率与独立盲测");
table(["种子批次","对手","1v1","2v2"],[...versus.map((gs,i)=>[batches[i],"1b",...[2,4].map(n=>{const set=mode(gs,n);return ratio(wins(set),set.length);})]),
  ["五批合计","1b",...[2,4].map(n=>{const g=mode(versus.flat(),n);return ratio(wins(g),g.length);})],
  ["独立换边","Round 2",...[2,4].map(n=>{const g=mode(previous,n);return ratio(wins(g),g.length);})]]);
line("前四批沿用原种子，均参与本轮开发回归。第五批 blind2 单独检验泛化。根据已定稿的源码、测试驱动及阵容清单 SHA-256 派生每组的新种子，两个出生边共享同一组种子。冻结指纹为 `"+digest+"`。");
line("");
line("## 逐项验收");
const r2=summaries[1],r2b=summaries[2],duels=mode(versus.flat(),2),teams=mode(versus.flat(),4);
const valid=cover.filter(c=>!c.skipped),bad=valid.filter(c=>!c.open || !c.attack);
const rearShare=100*r2b.damage.rear/(r2b.damage.rear+r2b.damage.front);
const peak=g=>Math.max(...g.flatMap(x=>x.rows.map(r=>r.maxSwitchesInMinute)));
const gates=[
 ["对 1b 的 1v1 合计","≥78%",percent(wins(duels),duels.length),wins(duels)/duels.length>=.78],
 ["对 1b 的 2v2 合计","≥85%",percent(wins(teams),teams.length),wins(teams)/teams.length>=.85],
 ...[2,3,4].map(i=>{const g=mode(versus[i],4);return [batches[i]+" 双打","≥20/24",ratio(wins(g),g.length),wins(g)>=20];}),
 ["对 Round 2 直接交手",">50%",ratio(wins(previous),previous.length),wins(previous)>previous.length/2],
 ["自对局遮挡出手","<1%",r2b.blocked+"%",r2b.blocked<1],
 ["有效掩体开火","全部通过",ratio(valid.length-bad.length,valid.length),bad.length===0],
 ["过热","0",r2b.total.oh,r2b.total.oh===0],
 ["自对局滚动 60 秒最高换锁","≤6",peak(selfs[2]),peak(selfs[2])<=6],
 ["自对局 24f 内回切（含自动）","0",r2b.total.quickReturn,r2b.total.quickReturn===0],
 ["后卫承伤","≤39%",rearShare.toFixed(2)+"%",rearShare<=39],
 ["后卫先坠","≤2 支 / 16 支参赛队伍",r2b.first.rear+" / 16（另有 "+(16-r2b.first.rear-r2b.first.front)+" 支零坠机）",r2b.first.rear<=2],
 ["救队友 / 其中格斗","高于 Round 2 的 10 / 3",r2b.total.cuts+" / "+r2b.total.meleeCuts,r2b.total.cuts>r2.total.cuts && r2b.total.meleeCuts>r2.total.meleeCuts],
 ["实际盾挡 / 人分钟","1.5–4.0",r2b.rates.shield,r2b.rates.shield>=1.5 && r2b.rates.shield<=4]];
for(const n of [2,4]){
 const before=summarize(mode(selfs[1],n)),after=summarize(mode(selfs[2],n));
 for(const [k,l] of [["jumpBD","惯性跳→BD"],["stepBreak","Step 断诱导"],["fall","落下取消"],["F","F 觉派生"]]){
   const a=k==="F"?before.total[k]:before.rates[k],b=k==="F"?after.total[k]:after.rates[k];
   gates.push([(n===2?"1v1 ":"2v2 ")+l+(k==="F"?" 次":" / 人分钟"),"高于 Round 2",a+" → "+b,b>a]);
 }
}
table(["验收项","目标","实测","结果"],gates.map(([a,b,c,ok])=>[a,b,c,ok?"通过":"未达标"]));
line("16 支参赛队伍里有 "+r2b.first.front+" 支前卫先坠、"+r2b.first.rear+" 支后卫先坠、"+(16-r2b.first.front-r2b.first.rear)+" 支全程零坠机。表内同时列出参赛队伍与有坠机队伍的口径。");
line("");
line("## 实际行为");
const labels={jump:"惯性跳",jumpBD:"惯性跳后 BD",chainBD:"连续 BD",zunda:"主→BD→主",links:"主→副／特射",fall:"落下取消",step:"Step",stepBreak:"Step 实际切断诱导",shield:"实际盾挡",oh:"过热",switches:"所有换锁",awaken:"觉醒"};
table(["八图两模式加权",...generations],[
 ["人分钟",...summaries.map(s=>s.minutes)],
 ["被挡 / 释放",...summaries.map(s=>ratio(s.total.blocked,s.total.releases))],
 ["抓着地 / 命中",...summaries.map(s=>ratio(s.total.landingHits,s.total.hits))],
 ...Object.entries(labels).map(([k,l])=>[l+" / 人分钟（次数）",...summaries.map(s=>s.rates[k]+"（"+s.total[k]+"）")]),
 ...Object.entries({F:"F 射→格／格→格",exclusiveF:"其中仅靠 F 扩展",S:"S 射→射",exclusiveS:"其中仅靠 S 扩展或绕过 CD",E:"E 受击脱出",combosOnMate:"队友受连续追击段数",cuts:"救援当场打断",meleeCuts:"其中打断格斗"}).map(([k,l])=>[l,...summaries.map(s=>s.total[k])]),
 ["觉醒技有效发动 / 所有发动",...summaries.map(s=>ratio(s.total.ultimateHit,s.total.ultimate))],
 ["后卫先坠 / 有死亡的队伍",...summaries.map(s=>ratio(s.first.rear,s.first.front+s.first.rear))],
 ["后卫实际承伤 / 全队扣血",...summaries.map(s=>ratio(s.damage.rear,s.damage.front+s.damage.rear))]]);
table(["模式","版本","惯性跳→BD/min","Step 断诱导/min","落下取消/min","合法主射派生/min","ズンダ/min","盾挡/min","F / S / E 次","抓着地"],[2,4].flatMap(n=>selfs.slice(1).map((g,i)=>{
 const s=summarize(mode(g,n));return [n===2?"1v1":"2v2",generations[i+1],...["jumpBD","stepBreak","fall","links","zunda","shield"].map(k=>s.rates[k]),[s.total.F,s.total.S,s.total.E].join(" / "),s.land+"%"];
})));
line("Step 断诱导和 Step 后反击分开计数。下表从同一场对局增加旁路观察。在 Step 后 40f 内首次释放主或副射，或首先启动 BD，才计一次。落地、受击和其他武装释放会结束这次观察。举盾次数为进入 shield 状态，盾挡次数为 shieldBlock，一个盾可以挡下多段照射。");
table(["版本","实际举盾 / 人分钟","Step→主／副 次","Step→BD 次","两类衔接 / 人分钟"],movement.map((g,i)=>{
 const s=summarize(g);return [generations[i+1],(s.total.shieldEntries/s.minutes).toFixed(2),s.total.stepToShot,s.total.stepToDash,((s.total.stepToShot+s.total.stepToDash)/s.minutes).toFixed(2)];
}));
line("本次实际成型的ズンダ由 "+r2.rates.zunda+" 降至 "+r2b.rates.zunda+" 次/人分钟。原有抓落地后 BR→BD→BR 的 22–35f 实战回归继续通过，惯性跳和武装连携增加。遮挡出手从 "+r2.blocked+"% 变为 "+r2b.blocked+"%。");
line("");
table(["2v2 队形","0–30°","30–60°","60–90°","90–120°","120–150°","150–180°"],selfs.slice(1).flatMap((g,i)=>["angles","sharedAngles"].map(k=>{
 const bins=[0,0,0,0,0,0];for(const x of g)for(const r of x.rows)r[k].forEach((n,j)=>bins[j]+=n);
 return [generations[i+1]+(k==="angles"?" 全部":" 双锁同敌"),...bins.map(n=>percent(n,bins.reduce((a,b)=>a+b)))];
})));
const seats=[...versus.flat(),...previous].flatMap(g=>g.rows.filter(r=>r.seat%2===g.newTeam));
line("288 场直接交手中仅统计新版席位。滚动一分钟换锁峰值 "+Math.max(...seats.map(r=>r.maxSwitchesInMinute))+"，24f 内输入回切 "+rowSum(seats,"manualQuickReturn")+" 次，含游戏自动回切 "+rowSum(seats,"quickReturn")+" 次，过热 "+rowSum(seats,"oh")+" 次。");
line("");
line("## 八图逐场");
table(["地图 / 模式","被挡 / 释放","抓着地 / 命中","惯性跳→BD","Step 断诱导","落下取消","盾挡","Cut","F / S / E"],selfs[2].map((g,i)=>{
 const a=summarize([selfs[1][i]]),b=summarize([g]);const pair=fn=>[a,b].map(fn).join(" → ");
 return [stages[g.stage].name+" "+(g.ids.length===2?"1v1":"2v2"),pair(s=>ratio(s.total.blocked,s.total.releases)),pair(s=>ratio(s.total.landingHits,s.total.hits)),...["jumpBD","stepBreak","fall","shield","cuts"].map(k=>pair(s=>s.total[k])),pair(s=>[s.total.F,s.total.S,s.total.E].join("/"))];
}));
table(["地图","有效掩体入口","重获射线且开火","最迟开火帧","自然通视等排除"],[...new Set(cover.map(c=>c.id))].map(id=>{
 const cs=cover.filter(c=>c.id===id),v=cs.filter(c=>!c.skipped);return [stages[id].name,v.length,v.filter(c=>c.open && c.attack).length,Math.max(...v.map(c=>c.attack)),cs.length-v.length];
}));
line("逐场表每格按 Round 2 → 2b 排列。射线在实际释放帧连接施招者与施招目标胸口。抓落地以接受命中之前的 land 判定，多段照射按实际命中数计算。ズンダ要求相邻两发主射间出现 BD、释放间隔 ≤65f。Cut 要求同一敌人已命中队友、正在继续该段攻击，救援命中当场打断。后卫按开局武装定位固定，承伤为实际扣血。后卫存活且目标和队友有效时，每 30f 取一次队形夹角。");
line("");
line("## 回归与复现");
line("");
line("全量测试 "+proof.tests.pass+"/"+proof.tests.total+" 通过，"+proof.tests.fail+" 失败，"+proof.tests.skip+" 跳过。dist 与单文件 Aurora Circuit.html 已重建，离线包 "+(proof.offlineBytes/1048576).toFixed(1)+" MiB。两代自博弈各自逐字节复现，校验值、产物 SHA-256 和浏览器记录见 verification.json。");
table(["发布入口","难度 / 模式","地图","对战倒计时","浏览器异常"],proof.smoke.map(r=>[r.release,"Nightmare "+r.mode,r.stage,r.clock,r.errors.length]));
line("round2-baseline/ 保留 Round 2 五个模块的原始字节、四批成绩、自博弈和旧版报告。镜像对战共用正式的 Match、地图和对战计时器，双方只发送玩家输入。行为数据是八图固定阵容之内的观测，单批双打每一局占 4.17 个百分点。");
line("");
line("在项目根目录运行以下命令。freeze.mjs 验证交付指纹，源码漂移时 blind2 会直接报错。");
line("");
line(["```sh","node media/rsi-ai-phase2/calibrate-punishes.mjs","node media/rsi-ai-phase2/freeze.mjs","for batch in baseline round2-self current mirror validation holdout blind round2 blind2","do","  node media/rsi-ai-phase2/benchmark.mjs \"$batch\" \"/tmp/$batch.json\"","done","node media/rsi-ai-phase2/benchmark.mjs round2-self /tmp/movement-round2.json --movement","node media/rsi-ai-phase2/benchmark.mjs current /tmp/movement-round2b.json --movement","node media/rsi-ai-phase2/cover.mjs /tmp/cover.json","node media/rsi-ai-phase2/report.mjs","npm test","npm run offline","# 另一个终端启动 npm start 后","node media/rsi-ai-phase2/smoke.cjs","```"].join("\n"));
fs.writeFileSync(new URL("阶段2验收.md",root),lines.join("\n")+"\n");
