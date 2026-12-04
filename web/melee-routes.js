// Distances are in the release bearing. A pass crosses the lock and a close
// stops at the specified reach, optionally to one side of the target.
export const pass = (limit, arc = 0) => ({limit, exit:2.1, arc, start:.65, end:.32});
export const close = (limit, gap, side = 0) => ({limit, exit:-gap, side, arc:side*.55, start:.35, end:.18});

// Intervening beats have their own travel, timing, damage and hand paths.
// The gesture selects the matching weapon rig (shaft, foil, whip, fret or claw).
function beat(name, gesture, travel, startup, active, damage, right, left) {
  return {name,meleeBranch:gesture,travel,startup_ticks:startup,active_ticks:active,damage,
    chainHands:[right.split(" "),left.split(" ")]};
}
function routes(front,left,right,back) { return {front,left,right,back}; }

const hook = beat("右爪回掏","left",pass(8,.67),5,9,24,"open cross chamber","cover fan back");
const rake = beat("左袖反撩","right",pass(8,-.72),5,9,24,"guard back low","draw across rise");
const pounce = beat("并爪追月","front",close(8,1.10),6,8,29,"low stab high","open stab check");
const ankleCut = beat("伏身勾爪","left",close(8,1.18,.72),5,9,26,"low rise across","high open balance");

const comet = beat("反轨掠刃","right",pass(8,-.56),5,9,28,"high cross low","low across high");
const shortBlade = beat("短刃上挑","left",close(7,1.18,.66),6,8,29,"across back guard","low rise high");
const twinFang = beat("交牙回刺","front",close(7,1.25),6,8,30,"draw stab lead","chamber stab reach");

const backhand = beat("燕返挑刃","left",pass(7,.43),7,10,34,"low across high","fold check balance");
const levelCut = beat("折腰横切","right",close(7,1.25,-.48),6,9,32,"back cross open","guard fold rest");
const shaftHook = beat("盘尾回挑","right",close(7,2.25,-.60),8,10,37,"low rise high","reach across guard");
const shaftDrive = beat("换把送枪","front",close(8,2.25),7,9,35,"back stab chamber","check reach lead");
const dragonPokes = {...beat("连环龙刺","front",close(8,2.35),7,12,43,"chamber stab back","cover reach lead"), spearStroke:"piston"};
const serpentSlash = {...beat("蛇矛穿林","right",close(8,2.2,-.9),8,11,45,"low sweep high","guard across lead"), spearStroke:"serpent"};
const whipBack = beat("反梢抽棘","right",close(6.7,1.64,-.62),6,9,28,"cross open high","fan fold back");
const lasso = {...beat("蔷薇旋鞭","left",close(6.7,1.50,.36),7,12,32,"high sweep open","cover fan balance"), lilyBeat:"lasso"};
const heel = {...beat("炽翼回旋踢","right",close(7.3,1.15),8,13,46,"cover open check","guard back fold"), lilyBeat:"heel", impactTick:8, hopHeight:.85};
const gauntlet = {...beat("等离子贯拳","front",close(6.4,1.12),6,10,39,"chamber stab open","cover guard back"), lilyBeat:"gauntlet"};
const wingEdge = {...beat("灼翼斜斩","left",close(6.5,1.2,.72),7,11,42,"high cut low","open across guard"), lilyBeat:"edge"};
const upper = beat("下潜升拳","left",close(6.4,1.1,.59),7,9,39,"guard cover fold","low stab rise");
const wingRise = {...beat("猩红升翼斩","left",close(7,1.36),8,11,42,"low rise high","fold fan back"),
  swordStroke:"uppercut", launch_speed:3.4};
const wingHook = beat("黑翼钩斩","left",close(7,1.37,.70),7,10,36,"low across high","fan reach cover");
const wingPass = beat("折翼斜掠","right",pass(7.8,-.63),8,10,37,"back cross open","cover back fan");
const snowReap = beat("雪华旋斩","left",pass(7.3,-.66),6,12,31,"draw sweep open","cross fan back");
const frostPoint = beat("霜尖点刺","front",close(7,1.26),6,8,30,"chamber stab rise","high fold balance");
const keelRise = beat("撬甲上挑","left",close(6.9,1.74,.54),9,10,41,"low rise high","cast back check");
const foilPistons = {...beat("王庭三连刺","front",close(7,1.98),6,15,39,"cover back balance","chamber stab lead"),
  foilStroke:"triple",impactTick:2};
const foilTurn = {...beat("星纹回旋刺","right",pass(7,-.76),7,12,38,"fan back cover","across stab open"),
  foilStroke:"turn"};
const orbitCut = {...beat("旋臂断潮","left",close(6.6,1.65),7,18,43,"draw sweep open","guard cast check"),
  variant:"orbitCut", orbitSign:1};
const foilFeint = beat("绕腕还剑","left",close(6.5,1.28,.48),6,8,30,"fan cover balance","open across high");
const wingLift = beat("展翼反挑","left",close(7.1,1.37,.64),7,9,31,"low rise open","high sweep back");
const featherCut = beat("星羽双切","left",close(6.7,1.28,.56),5,9,32,"high cut back","low rise open");
const prismCross = beat("棱光交斩","right",close(7.2,1.34,-.60),7,10,38,"open cross low","back across high");

// A route lists everything after its opener. An empty list ends on the
// opener itself. Longer routes close with the character's own finishing move.
const finisher = {meleeBranch:"finish"};
const combo = (...beats) => [...beats,finisher];
export const routeBeats = {
  gi_lumine:routes(combo(backhand),combo(levelCut),combo(backhand),[]),
  sylvie:routes(combo(beat("盾缘撞飞","front",close(7,1.1),6,9,36,"high cross guard","fold stab reach")),
    combo(backhand),combo(levelCut),combo()),
  meridian:routes(combo(beat("入怀寸劲","front",close(7,1),5,8,28,"chamber stab check","cover lead fold")),
    combo(beat("反掌回拨","right",close(7,1,-.65),6,9,31,"open across guard","draw stab check")),combo(),combo()),
  noel:routes(combo(wingLift),combo(featherCut),combo(prismCross),combo()),
  yura:routes(combo(hook,rake,pounce),combo(rake,ankleCut,hook),combo(hook,pounce,rake),combo(rake,ankleCut)),
  dual_k:routes(combo(comet,shortBlade),combo(shortBlade,comet,twinFang),combo(comet,twinFang),combo({...shortBlade,airRevolution:true},twinFang)),
  rin:routes(combo(backhand,levelCut),combo(levelCut),combo(levelCut,backhand),combo(levelCut)),
  polearm_z:routes(combo(shaftHook,dragonPokes),combo(shaftDrive,shaftHook),combo(shaftDrive,serpentSlash),combo(shaftDrive)),
  caster_a:routes(
    combo({...beat("星盘升挑","right",close(6,1.48),7,11,35,"low rise high","fan across cast"),
      staffBeat:"astrolabe",launch_speed:3.3}),
    combo({...beat("冰晶交旋","left",close(6,1.55,-.68),7,13,34,"across sweep high","high open back"),
      staffBeat:"crossSpin"}),combo(),[]),
  mecha_s_human:routes(combo(lasso),combo(whipBack,lasso),combo(lasso),[]),
  mecha_s_mecha:routes(combo(upper,heel),combo(gauntlet),combo(wingEdge),[]),
  knight_x:routes(combo(wingRise,wingHook),combo(wingPass,wingHook),combo(wingHook,wingPass),combo(wingHook)),
  pyro_f:routes(combo(snowReap),combo(frostPoint,snowReap),combo(snowReap,frostPoint),combo(frostPoint)),
  chloe:routes(combo(keelRise),combo(orbitCut),combo({...orbitCut,meleeBranch:"right",orbitSign:-1}),[]),
  eleanor:routes(combo(foilPistons),combo(foilFeint,foilTurn),combo(foilTurn),[]),
  melody:routes(combo(featherCut),combo(prismCross),combo(wingLift,prismCross),[]),
  suzune:routes(
    combo({...beat("强音回摆","right",close(5.6,1.22),6,15,33,"back sweep open","fold lead check"),
      guitarBeat:"staffSpin",impactTick:6}),
    combo({...beat("切分反扫","left",close(5.6,1.2,.48),7,11,32,"low rise high","reach check lead"),
      guitarBeat:"risingChord",impactTick:3}),combo(),[]),
};
