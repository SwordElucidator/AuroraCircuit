// Run from the repository root. The CSV includes the full prepared move list.
// Independent weapon inputs also get a no-cancel whiff trial from full stock.
import {projectileCasts,projectileDuel} from "./measure-projectiles.mjs";
import {skillRows} from "../web/armament-hud.js";
import {CHARGE_TICKS} from "../web/combat.js";

function resourceKind({path,move:m,form}) {
  if (path.startsWith("ultimate")) return "每次觉醒一次";
  if (path.startsWith("melee")) return "格斗动作／命中派生";
  if (path.startsWith("charge_shot")) return "蓄力";
  if (path.endsWith(".rush") || path.endsWith(".followup") || form==="counter") return "原招式派生";
  if (m.triggers_mecha_form_toggle) return "形态计时";
  if (m.variant==="chimera" || m.variant==="chimeraFan") return "情绪";
  if (m.variant==="tacticalChant" || form==="chant") return "咏唱";
  if (m.variant==="mepe" || m.variant==="phantomLight" || m.variant==="meridianSync") return "强化结束后装填";
  if (m.variant==="harmonicaRush") return "形态内独立冷却";
  if (m.reloadAfterWeapon) return "同槽部署物退场后装填";
  if (m.emptyReload) return "打空整仓装填";
  return m.ammo_max ? "逐发装填" : "招式冷却";
}

function trial({id,form,move:m},kind) {
  if (!["逐发装填","招式冷却","同槽部署物退场后装填","打空整仓装填"].includes(kind)) return [];
  const w=projectileDuel(id,80), [a]=w.f, slot=m.move_id;
  if (form==="armor") a.transform(true);
  if (form==="sail") a.phantomTicks=1200;
  const stock=a.ammo[slot];
  // Test the last round for a whole-magazine reload, otherwise a full magazine.
  if (m.emptyReload) stock.n=1;
  if (!a.begin(slot,m)) throw Error("Unavailable starting weapon: "+id+"/"+m.name);
  let spent, idle, next, refilled;
  for (let t=1;t<=2400;t++) {
    w.tick();
    if (spent===undefined && a.moveSpent) spent=t;
    if (spent===undefined) continue;
    if (!a.move) {
      idle ??= t;
      if (a.available(slot,m)) next ??= t;
    }
    if (m.ammo_max && stock.n===m.ammo_max) refilled ??= t;
    if (next!==undefined && (!m.ammo_max || refilled!==undefined))
      return [idle-spent,next-idle,refilled===undefined ? "" : refilled-spent];
  }
  throw Error("Incomplete recovery trial: "+id+"/"+m.name);
}

const escape=value=>'"'+String(value??"").replaceAll('"','""')+'"';
const write=values=>console.log(values.map(escape).join(","));
write(["角色ID","形态","招式路径","招式","资源机制","弹数","施放CD帧","装填帧","蓄力帧","起手帧","生效帧","收招帧",
  "实测扣费至动作结束帧","实测动作结束后等到可再用帧","实测扣费至补回一发或空仓装满帧"]);
for (const c of projectileCasts()) {
  const {id,form,path}=c, kind=resourceKind(c);
  let m=c.move;
  if (form==="chant") {
    const [a]=projectileDuel(id,80).f;
    a.arts.chantUntil=a.time+240;
    a.begin(m.move_id,m);
    m=a.move;
  }
  const name=m.name || m.ultimateName || new Map(skillRows(id,form==="armor")).get(m.move_id) || m.move_id;
  const timed=!["每次觉醒一次","格斗动作／命中派生","蓄力","原招式派生","情绪","形态计时"].includes(kind);
  const measured=trial(c,kind);
  write([id,form,path,name,kind,timed?m.ammo_max:"",timed?m.cooldown_ticks:"",timed&&m.ammo_max?m.ammo_recover_ticks:"",
    kind==="蓄力"?CHARGE_TICKS:"",m.startup_ticks,m.active_ticks,m.recovery_ticks,...(measured.length ? measured : ["","",""])]);
}
