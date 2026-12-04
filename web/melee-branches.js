import { balanceMeleeRoute } from "./damage-balance.js";
import { pass, close, routeBeats } from "./melee-routes.js";
const withdraw = distance => ({ distance: -distance, start: .15, end: .36 });
const strike = (name, pose, travel, frames, damage, extra = {}) => ({
  name, meleePose: pose, travel, frames, damage, ...extra,
});

const frost = { applies_freeze: true, freeze_duration_ticks: 110, freeze_speed_mult: .74 };
const armor = { super_armor_start_tick: 7, super_armor_end_tick: 19 };
const sidestepMetres = { dual_k:2.4, rin:1.6, pyro_f:1.9 };
const styles = {
  gi_lumine:{
    front:strike("踏风挑剑","melee_2",close(7,1.15),[8,10,20],55,{launch_speed:3.8}),
    left:strike("回身横切","melee",pass(7.4,1.1),[9,11,21],54),
    right:strike("侧步回锋","melee_2",pass(7.4,-1.1),[9,11,21],54),
    back:strike("撤步截斩","melee",withdraw(2.5),[10,9,22],60),
    finish:strike("落星斩","melee_3",close(7,1.05),[11,11,26],92,{launch_speed:5}),
  },
  sylvie:{
    front:strike("扬帆挑空","melee_2",close(8,1.2),[8,10,19],65,{launch_speed:4.3}),
    left:strike("左舷盾切","melee",pass(8.2,1.35),[8,13,22],58),
    right:strike("右舷回焰","melee_2",pass(8.3,-1.35),[9,13,20],59),
    back:strike("舷盾反劈","melee_3",withdraw(2.85),[12,10,24],72,{frontCounter:true,counter_window_start:8,counter_window_end:16,counter_stun_ticks:28,counter_riposte_damage:64}),
    finish:strike("重剑断潮","melee_3",close(8,1.1),[12,13,29],116,{diveHeight:.95,impactTick:7,followHeight:true,launch_speed:6}),
  },
  meridian:{
    front:strike("抬轴肘","melee_2",close(8,1.04),[7,10,18],58,{launch_speed:3.8}),
    left:strike("错身掸掌","melee",pass(8.1,.94),[8,12,20],52),
    right:strike("回肩叩门","melee_2",close(7.9,1.03,-1.4),[8,12,20],58),
    back:strike("退尺截腕","melee",withdraw(2.8),[7,10,19],60),
    finish:strike("沉钟掌","melee_3",close(7,1.05),[11,10,25],94,{impactTick:3,launch_speed:5.2}),
  },
  noel: {
    front:strike("双光上撩","melee_2",close(7.9,1.2),[8,10,20],57,{launch_speed:3.8}),
    left:strike("左弧掠切","melee",pass(8.1,.96),[8,13,20],51),
    right:strike("右弧回切","melee_2",pass(8.2,-1.02),[9,12,20],53),
    back:strike("退步纵斩","melee_3",withdraw(2.8),[7,10,21],65),
    finish:strike("抵身双炮","melee_3",close(7,1.18),[12,10,24],94,{impactTick:3,launch_speed:5.6}),
  },
  yura: {
    front:strike("猫扑挑月","melee_2",close(7.7,1.1),[8,11,20],54,{launch_speed:3.6,skillCancel:"special_melee"}),
    left:strike("左弧擦切","melee",pass(8.2,.83),[8,13,21],50,{skillCancel:"special_shot"}),
    right:strike("右弧反抓","melee_2",pass(8.1,-.87),[9,12,20],52,{skillCancel:"special_melee"}),
    back:strike("退步落爪","melee_3",withdraw(2.9),[8,10,22],69),
    finish:strike("翻袖钩月","melee_3",pass(8,-.38),[9,12,23],85,{followHeight:true}),
  },
  caster_a: {
    front: strike("点星杖", "melee_3", close(5.8,1.75), [10,9,23], 48),
    left: strike("月轮绕杖", "melee", close(5.4,1.65,1.4), [11,13,23], 47, {skillCancel:"sub_shot"}),
    right: strike("挑星引路", "melee_2", close(5.7,1.55,-1.65), [9,11,22], 46),
    back: strike("落杖辞月", "melee_3", {...withdraw(3),roll:true}, [9,10,25], 58, {staffBeat:"vault"}),
    finish: strike("天顶坠星", "melee_3", close(5.6,1.6), [13,10,28], 75, {staffBeat:"meteor", impactTick:4}),
  },
  mecha_s_human: {
    front: strike("蔷薇直鞭", "melee", close(6.1,1.8), [8,10,21], 41),
    left: strike("裙摆回环", "melee_2", close(5.6,1.65,1.6), [11,12,23], 44),
    right: strike("掠肩反鞭", "melee", pass(6.6,-.83), [10,12,23], 47),
    back: strike("收蔓退步", "melee_2", withdraw(2.9), [8,10,22], 50),
    finish: strike("蔷薇落鞭", "melee_3", close(5.8,1.8), [12,11,28], 64, {lilyBeat:"crack",impactTick:2}),
  },
  chloe: {
    front: strike("甲刃破门", "melee", close(6.4,1.9), [12,11,24], 58),
    left: strike("月面犁刃", "melee_2", close(6,1.8,1.75), [13,12,26], 60),
    right: strike("折轴过肩", "melee", pass(7.3,-1), [12,14,26], 63),
    back: strike("坠锚截剑", "melee_3", withdraw(2.6), [10,10,27], 67),
    finish: strike("断层落刃", "melee_3", close(6.7,1.75), [15,12,31], 91,{impactTick:3}),
  },
  eleanor: {
    front: strike("王庭进剑", "melee_3", close(6.8,1.98), [8,10,20], 52),
    left: strike("侧身邀剑", "melee_2", close(5.4,1.2,1.5), [9,12,21], 47, {skillCancel:"sub_shot"}),
    right: strike("金线换位", "melee", pass(6.8,-.85), [10,11,23], 53),
    back: strike("退礼还剑", "melee_3", withdraw(3.2), [7,10,23], 58),
    finish: strike("星冠终刺", "melee_3", close(6.2,1.25), [12,10,26], 80, {foilStroke:"astrolabe",impactTick:3}),
  },
  melody: {
    front: strike("并翼刺", "melee_3", close(7,1.4), [9,11,21], 49),
    left: strike("左翼展弧", "melee", close(5.9,1.3,1.6), [10,12,22], 47, {skillCancel:"special_melee"}),
    right: strike("剪翼穿行", "melee_2", pass(7.5,-.97), [11,12,23], 55),
    back: strike("逆羽托刃", "melee_2", withdraw(3.4), [8,10,23], 57, {cancel_routes:[]}),
    finish: strike("双翼合剪", "melee_3", close(6.4,1.4), [10,10,24], 78,
      {impactTick:3, hitstop_ticks_override:8, impactFx:"wingChord"}),
  },
  suzune: {
    front: strike("踏拍闷弦", "melee", close(5.4,1.25), [8,10,20], 39),
    left: strike("摇摆切分", "melee_2", close(5.2,1.2,1.4), [10,12,21], 41),
    right: strike("转台滑音", "melee", pass(6.2,-.78), [11,12,23], 45),
    back: strike("休止反拍", "melee_2", withdraw(2.8), [7,9,21], 46),
    finish: strike("终止和弦", "melee_3", close(5.6,1.25), [10,14,24], 65,
      {guitarBeat:"chordSmash", hopHeight:1.18, followHeight:true, impactTick:9}),
  },
  dual_k: {
    front: strike("流星穿牙", "melee", pass(9), [9,12,24], 49),
    left: strike("左旋掠影", "melee_2", pass(7.8,1.24), [10,13,21], 45, { skillCancel:"special_melee" }),
    right: strike("右弧交剪", "melee", close(6.2,1.3,-1.55), [7,10,19], 42, { skillCancel:"sub_shot" }),
    back: strike("退月双剪", "melee_2", withdraw(3.6), [8,10,25], 60, {launch_speed:4.6}),
    finish: strike("回轨双突", "melee_3", pass(7.5,-.62), [9,11,28], 84),
  },
  rin: {
    front: strike("蝶影穿针", "melee", pass(9.4), [8,10,21], 62,
      {butterflyThrust:true, visual_color:[.78,.53,1,1], skillCancel:"special_shot"}),
    left: strike("左开小手", "melee", close(5.5,1.2,1.3), [6,8,18], 43, { skillCancel:"sub_shot" }),
    right: strike("右胴擦切", "melee_2", pass(7,-.96), [9,11,22], 58, { skillCancel:"special_melee" }),
    back: strike("引面", "melee_3", withdraw(3), [7,9,21], 54),
    finish: strike("返身拔胴", "melee_2", pass(6.5,.48), [8,10,25], 79),
  },
  polearm_z: {
    front: strike("探龙枪", "melee_3", close(8,2.8), [10,10,27], 63, { skillCancel:"special_melee" }),
    left: strike("盘龙扫", "melee", close(5.8,2,1.8), [12,12,25], 65, { skillCancel:"sub_shot", spearStroke:"wheel" }),
    right: strike("游龙过隙", "melee_2", pass(7.6,-1.4), [14,13,27], 72, {spearStroke:"weave"}),
    back: strike("回马枪", "melee_3", withdraw(3.2), [9,12,26], 72, {spearStroke:"plant"}),
    finish: strike("贯云送枪", "melee_3", close(7.8,2.3), [13,10,31], 101, {spearStroke:"impale"}),
  },
  knight_x: {
    front: strike("黑翼贯阵", "melee_3", pass(8.1), [13,13,27], 72),
    left: strike("左翼饮血", "melee_2", close(6,1.5,1.58), [11,12,25], 63, {lifesteal_pct:.15, skillCancel:"special_melee"}),
    right: strike("右翼破围", "melee", pass(7.6,-1.1), [12,12,24], 67, {skillCancel:"sub_shot",swordStroke:"crescent"}),
    back: strike("断翼退斩", "melee_3", withdraw(2.8), [10,12,29], 74),
    finish: strike("绯翼落剑", "melee_3", close(7,1.4), [14,12,32], 98, {lifesteal_pct:.1,swordStroke:"guillotine",impactTick:6}),
  },
  pyro_f: {
    front: strike("踏霜突", "melee_3", close(7.5,1.5), [9,10,22], 54, {skillCancel:"special_melee"}),
    left: strike("结霜回刃", "melee_2", close(5.8,1.25,1.45), [10,10,22], 48, frost),
    right: strike("掠雪穿花", "melee", pass(8,-1.05), [10,12,23], 58, {skillCancel:"sub_shot"}),
    back: strike("退雪切", "melee", withdraw(3.3), [8,10,24], 57),
    finish: strike("碎冰折刺", "melee_3", {...close(7,1.16),arc:.7}, [10,17,26], 78,
      {diveHeight:2.25, impactTick:12, followHeight:true, damage_mult_vs_frozen:1.35}),
  },
  mecha_s_mecha: {
    front: strike("铁肩开路", "melee", close(7.5,1.2), [13,13,30], 78, {...armor, skillCancel:"special_melee"}),
    left: strike("左翼勾拳", "melee_2", close(5.4,1.1,1.45), [10,11,25], 64, {lilyBeat:"gauntlet",leftFist:true}),
    right: strike("右翼冲拳", "melee", pass(7,-.9), [15,14,28], 75, {...armor,lilyBeat:"gauntlet"}),
    back: strike("倒步重锤", "melee_3", withdraw(2.4), [12,11,30], 80),
    finish: strike("合臂震落", "melee_3", close(6,1.15), [15,10,34], 105, {...armor,lilyBeat:"hammer"}),
  },
};

export const directionLabels = { front:"前", left:"左", right:"右", back:"后" };

export function prepareMeleeBranches(kit, rig) {
  const style = styles[rig];
  if (!style || !kit.melee) return;
  // prepare() also accepts already prepared data. Don't copy a previous tree
  // of branches into every new move.
  delete kit.melee.branches;
  const branches = {};
  for (const [key, spec] of Object.entries(style)) {
    const finish = key === "finish";
    const last = finish || routeBeats[rig][key].length === 0;
    const base = finish ? kit.melee_3 : kit.melee;
    const { frames:[startup, active, recovery], ...fields } = spec;
    branches[key] = {
      ...base, skillCancel:undefined, super_armor_start_tick:0, super_armor_end_tick:0,
      ...fields, meleeBranch:key, down_value:last ? 100 : 15,
      startup_ticks:startup, active_ticks:active, recovery_ticks:recovery,
      // The footwork completes before the next attack can turn back towards the target.
      cancel_window_start:last ? 0 : startup+active-1,
      cancel_window_end:last ? 0 : startup+active+11,
      hitstun_ticks_override:last ? 24 : 36, melee_rehit_interval_ticks:0,
      melee_hitbox_forward_m:rig === "polearm_z" ? 2.65 : 1.15,
      melee_hitbox_radius_m:rig === "polearm_z" ? 1.65 : 1.1,
    };
    if (sidestepMetres[rig] && (key === "left" || key === "right"))
      branches[key].startupStrafe = (key === "left" ? 1 : -1) * sidestepMetres[rig];
  }
  for (const [dir,beats] of Object.entries(routeBeats[rig])) {
    const opener=branches[dir], length=beats.length+1;
    opener.chainStep=1;
    opener.chainLength=length;
    let previous=opener;
    for (const [i,beat] of beats.entries()) {
      if (beat.meleeBranch==="finish") {
        previous.nextMelee={...branches.finish,chainStep:length,chainLength:length,followHeight:true,
          travel:dir==="back" && rig!=="knight_x" && rig!=="noel" && rig!=="meridian" && !branches.finish.diveHeight ? {...opener.travel} : branches.finish.travel};
        break;
      }
      const release=beat.startup_ticks+beat.active_ticks;
      const move={
        ...kit.melee, skillCancel:undefined, ...beat, move_id:"melee_2", meleePose:style[beat.meleeBranch].meleePose,
        chainStep:i+2, chainLength:length, down_value:9, followHeight:true,
        recovery_ticks:19, cancel_window_start:release-1, cancel_window_end:release+10,
        super_armor_start_tick:0, super_armor_end_tick:0, melee_rehit_interval_ticks:0,
        hitstop_ticks_override:rig==="yura" ? 3 : 4, hitstun_ticks_override:34,
        melee_hitbox_forward_m:opener.melee_hitbox_forward_m, melee_hitbox_radius_m:opener.melee_hitbox_radius_m,
      };
      previous.nextMelee=move;
      previous=move;
    }
  }
  for (const dir of Object.keys(routeBeats[rig])) balanceMeleeRoute(branches[dir],rig);
  kit.melee.branches = branches;
}

export function meleeBearing(a, out, target = a.opponent) {
  if (a.lock && target) {
    const dx = target.pos.x-a.pos.x, dz = target.pos.z-a.pos.z;
    const length = Math.hypot(dx,dz);
    if (length > .001) return out.set(dx/length,0,dz/length);
  }
  return out.copy(a.face);
}

// Capture on the button edge, including in hitstop. The opponent or camera
// may have moved to the opposite side by the time the cancel is consumed.
export function meleeDirection(a) {
  const {x,z} = meleeBearing(a, a.face.clone());
  const forward = a.axis.x*x + a.axis.z*z;
  const left = a.axis.x*z - a.axis.z*x;
  if (Math.max(Math.abs(forward), Math.abs(left)) < .45) return "neutral";
  if (Math.abs(left) > Math.abs(forward) + 1e-6) return left > 0 ? "left" : "right";
  return forward > 0 ? "front" : "back";
}

export function branchDistance(travel, gap, guided) {
  if (travel.distance !== undefined) return travel.distance;
  return guided ? Math.max(0,Math.min(travel.limit,gap+travel.exit)) : travel.limit;
}

// Cover the authored width over the wind-up, with a quick push off the
// outside foot. Use the entry bearing even as the fighter turns to swing.
export function advanceMeleeSidestep(a, m, previousFrame) {
  const ticks = Math.min(9, m.startup_ticks-1);
  const before = Math.max(0, 1-previousFrame/ticks);
  const after = Math.max(0, 1-a.frame/ticks);
  const speed = (before*before - after*after) * m.startupStrafe * 60;
  const axis = a.launchDir;
  a.vel.x = axis.z * speed;
  a.vel.z = -axis.x * speed;
}

export function travelDescription(m, t = (key, ...args) => key.replace(/\{(\d+)\}/g, (_, n) => args[n])) {
  const p = m.travel;
  if (p.distance < 0) return m.nextMelee ? t("近身截击后退开，命中可折返续段。") : t("近身截击后退开，命中击倒。");
  let text = p.exit > 0 ? t("穿过目标，在对侧收招。") : p.side ? t("斜步切入，停在侧翼。") : t("直线逼近，在目标身前出手。");
  if (m.startupStrafe)
    text = t("起手向{0}横移 {1} 米，可错开迎面弹道。{2}", t(directionLabels[m.meleeBranch]), Math.abs(m.startupStrafe), text);
  if (m.down_value >= 100) text += t("命中击倒。");
  if (m.lifesteal_pct) text += t("回复实际伤害的 {0}% HP。", Math.round(m.lifesteal_pct*100));
  if (m.applies_freeze) text += t("命中施加霜冻减速。");
  if (m.damage_mult_vs_frozen > 1) text += t("对霜冻目标增伤 {0}%。", Math.round((m.damage_mult_vs_frozen-1)*100));
  if (m.super_armor_end_tick) text += t("第 {0}–{1} 帧有霸体。", m.super_armor_start_tick, m.super_armor_end_tick);
  if (m.shockwave_at === "impact") text += t("命中震波可波及附近敌人。");
  return text;
}
