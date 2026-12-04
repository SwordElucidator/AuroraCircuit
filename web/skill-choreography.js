import { phrase, sweep, draw, lunge, crush, rise, cast, fan, brace, slip, flick, float, carve, scissors, vault, dive, recoil, crosswind, hover, thrust } from "./pose-phrases.js";
import { directionalScores, directStroke } from "./directional-choreography.js";
import { burstDelay } from "./move-style.js";
import { twinRushPose } from "./kaiden-rush.js";
import { moonThrustTick } from "./yura.js";
import { fireCutAge, fireCutFollow, thunderDraw, thunderSweep } from "./rin.js";
// Each hand has three keys: preparation, contact, and the exit into recovery
// or the next attack. Names here describe a shoulder/elbow pair in fighter space.
export const handShapes = {
  rest: "low loose",
  guard: "elbow fold",
  check: "elbow brace",
  cover: "brace fold",
  chamber: "elbow chamber",
  draw: "back cock",
  back: "wide back",
  cross: "reach cross",
  open: "wide cutOut",
  cut: "reach down",
  high: "lift vertical",
  rise: "elbow guide",
  lead: "brace point",
  stab: "point reach",
  flick: "brace cutOut",
  across: "brace drawAcross",
  cast: "elbow up",
  fan: "wide up",
  sweep: "wide cut",
  fold: "freeArm guardWrist",
  balance: "low fallAway",
  staff: "low staffWrist",
  low: "whipArm whipWrist",
  reach: "brace reach",
};

const dualDraw = {clavicle:.105, overshoot:.065};
const staffFlourish = {clavicle:.16, overshoot:.10};
const spearDrive = {clavicle:.18, overshoot:.09, snap:.48};
const greatsword = {clavicle:.21, overshoot:.16, snap:.32};
const kunaiFlick = {clavicle:.14, overshoot:.075, snap:.65};
const branchPhrases = {
  sailWhip: phrase("draw sweep open","cover guard fold",draw,carve,1,1.05),
  harmonica: phrase("chamber lead check","fold cover guard",brace,recoil,1,.95),
  harmonicaRush: phrase("chamber lead check","fold cover guard",lunge,recoil,1,1.08),
  nightfallCut: phrase("guard balance open","high cut low",crush,dive,-1,1.16,dualDraw),
  horizonVertical: phrase("high cut low","high cut guard",crush,dive,1,1.18),
  dragonVaultSlam: phrase("low high cut","reach high lead",crush,vault,1,1.10,spearDrive),
  powerSlideStrum: phrase("fold sweep low","guard lead reach",slip,carve,-1,1.06),
  glissandoSpin: phrase("low sweep open","draw across reach",slip,crosswind,1,1.08),
  starLungeRiposte: phrase("cover back balance","chamber stab lead",lunge,thrust,-1,1.12),
  astralSweep: phrase("cover back balance","across sweep open",sweep,crosswind,-1,.96),
  vaultRoll: phrase("fold lead open","cover fan balance",slip,vault,-1,1.04),
  wingCrossBlitz: phrase("back cross cut","fold across rise",lunge,scissors,1,1.12),
  reverseIai: phrase("across low back","cover fold rest",draw,recoil,-1,1.04),
  veilSidestep: phrase("cover low guard","across open check",slip,recoil,-1,.90),
  frostFanVault: phrase("fold fan cut","cover open cut",rise,vault,-1,1.1,kunaiFlick),
  frostSlideCut: phrase("low rise high","back across guard",draw,carve,-1,1.06,kunaiFlick),
  frostTempest: phrase("draw sweep open","across fan balance",sweep,carve,-1,1.06),
  twinKunai: phrase("across open back", "cross sweep balance", brace, scissors, -1, 1.04, kunaiFlick),
  crimsonDive: phrase("back stab across","cover fan back",lunge,dive,1,1.18,greatsword),
  runicSwordSalvo: phrase("draw cast high","fold fan balance",fan,hover,-1,1.06,greatsword),
  crimsonStep: phrase("draw back cut", "cover reach balance", lunge, dive, -1, 1.05, greatsword),
  crossCrescent: phrase("back cross open","high across cut",sweep,crosswind,1,1.04,dualDraw),
  mirageBackflip: phrase("low high cut","draw fan cross",rise,vault,-1,1.06,dualDraw),
  orbitBlades: phrase("cross open back", "across sweep back", fan, recoil, -1, .94, dualDraw),
  roseForm: phrase("cover fan high", "cover fan high", rise, vault, 1, .86),
  roseWhipVortex: phrase("high sweep open","across fan balance",sweep,crosswind,1,1.08),
  wingPulseBackflip: phrase("cover high lead","fold fan open",rise,vault,-1,1.06),
  roseSnipe: phrase("chamber lead check", "across reach fold", brace, hover, 1, .93),
  microMissileArc: phrase("cover high open", "guard fan balance", fan, hover, -1, .92),
  meteorKick: phrase("guard back check", "cover open guard", lunge, dive, -1, 1.04),
  guardSnipe: phrase("cover lead chamber", "across reach check", brace, hover, 1, .95, spearDrive),
  pressure: phrase("high cut staff", "reach cut check", crush, dive, -1, 1.07, spearDrive),
  dragonSweep: phrase("draw cross open", "across reach high", sweep, crosswind, -1, 1.05, spearDrive),
  flankBeams: phrase("across fan lead", "across fan lead", fan, hover, 1, .93, staffFlourish),
  auroraLance: phrase("back stab reach","high fan back",lunge,crosswind,-1,1.18,staffFlourish),
  crystalLances: phrase("chamber stab reach", "across check fold", lunge, thrust, 1, 1.02, staffFlourish),
  frostOrbit: phrase("across cast high", "high sweep across", fan, float, -1, .94, staffFlourish),
  wingWeave: phrase("cover open guard", "open check fan", slip, crosswind, -1, 1.04),
};
export function vaultGripWeight(a) {
  if (!a.staffPlant || a.move?.staffBeat!=="vault") return 0;
  return 1-smooth((a.frame-a.move.startup_ticks-2)/3);
}
const crescentCorridor = phrase("high fan open","draw sweep lead",rise,crosswind,-1,1.12);
const thunderIai = phrase("high sweep back","fold balance guard",rise,carve,-1,1.10);
// Routes sharing a button still need different hand accents and transfers of weight.
const travelerCast = {
  wind: phrase("guard across back","draw cast open",fan,crosswind,-1,1.12,staffFlourish),
  vortex: phrase("low rise high","fold sweep fan",rise,hover,-1,1.06,staffFlourish),
  geo: phrase("chamber stab low","reach high guard",brace,thrust,1,1.06,spearDrive),
  quake: phrase("high cut low","cast low balance",crush,dive,1,1.18,greatsword),
  electro: phrase("back across high","cover reach check",draw,scissors,1,1.12,kunaiFlick),
  lightning: phrase("high stab lead","fold cover back",lunge,thrust,1,1.18,spearDrive),
  dendro: phrase("draw flick open","guard fan balance",sweep,carve,-1,1.04,kunaiFlick),
  lotus: phrase("cover rise open","low cast high",rise,hover,-1,.95,staffFlourish),
  cryo: phrase("chamber stab lead","open across back",brace,thrust,1,1.14,spearDrive),
  stars: phrase("high fan open","cover sweep reach",fan,scissors,-1,1.08,kunaiFlick),
  rush: phrase("draw stab lead","reach back guard",lunge,dive,1,1.19,spearDrive),
  wildfire: phrase("back cast high","lead cover balance",draw,carve,1,1.12,greatsword),
};
function travelerScore(m) {
  const form = m.elementField ? (m.element==="wind" ? "vortex" : "lotus")
    : m.shockwave_at==="active_start" ? "quake" : m.variant==="travelerLightning" ? "lightning"
    : m.variant==="travelerIceStars" ? "stars" : m.variant==="travelerFlameRush" ? "rush"
    : m.element==="pyro" ? "wildfire" : m.element;
  return travelerCast[form];
}
export function scoreFor(rig, m) {
  if (rig==="gi_lumine" && m.element && m.element!=="hydro") return travelerScore(m);
  if (rig === "rin" && thunderDraw(m)) return thunderIai;
  if (rig === "yura" && m.ultimateName && m.variant === "crescentGuard") return crescentCorridor;
  const direction=m.meleeBranch && directionalScores[rig]?.[m.meleeBranch];
  if (direction) return direction;
  return branchPhrases[m.variant] || skillBook[rig][m.meleePose || m.move_id];
}
export const skillBook = {
  gi_lumine:{
    main_shot:phrase("draw guard open","fold stab lead",flick,float,1,.8),
    charge_shot:phrase("back guard balance","fold stab lead",brace,thrust,1,.95),
    sub_shot:phrase("draw cover open","fold cast fan",cast,crosswind,-1,1),
    special_shot:phrase("high sweep open","cover lead fold",sweep,carve,1,1.05),
    special_melee:phrase("back stab lead","fold fan balance",lunge,thrust,1,1.10),
    melee:phrase("draw cross open","cover guard fold",draw,carve,1,1),
    melee_2:phrase("back rise high","guard cover reach",rise,crosswind,-1,1),
    melee_3:phrase("high cut low","fold reach check",crush,dive,1,1.1),
  },
  ak_amiya:{
    main_shot:phrase("chamber flick lead","rest fold rest",flick,float,1,.8),
    charge_shot:phrase("open across stab","fold cover guard",brace,thrust,1,1.04),
    sub_shot:phrase("guard cast fold","open across check",fan,hover,-1,.9),
    special_shot:phrase("fold cast fan","guard lead open",brace,recoil,1,1.08),
    melee:phrase("cover check guard","guard stab chamber",lunge,thrust,-1,.94),
    melee_2:phrase("chamber stab fold","guard cover fold",lunge,recoil,1,1),
    melee_3:phrase("chamber stab open","cover guard back",brace,recoil,1,1.12),
    special_melee:phrase("draw stab open","cover back balance",brace,thrust,1,1.14),
  },
  sylvie:{
    main_shot:phrase("guard lead check","fold cover guard",flick,float,1,.78),
    charge_shot:phrase("back sweep open","cover guard fold",draw,carve,1,1.05),
    sub_shot:phrase("chamber guard check","cover stab lead",brace,thrust,-1,1.02),
    special_shot:phrase("back stab sweep","guard lead fan",lunge,crosswind,1,1.10),
    melee:phrase("draw cross open","cover guard fold",draw,carve,1,1),
    melee_2:phrase("back rise high","guard cover reach",rise,crosswind,-1,1),
    melee_3:phrase("high cut low","fold reach check",crush,dive,1,1.12),
    special_melee:phrase("low rise open","fold fan cover",brace,hover,1,.98),
  },
  meridian:{
    main_shot:phrase("chamber flick lead","rest fold rest",flick,float,1,.78),
    charge_shot:phrase("open across stab","fan cross lead",brace,thrust,-1,1.10),
    sub_shot:phrase("guard cast fold","open across check",fan,hover,-1,.92),
    special_shot:phrase("draw stab open","cover back balance",lunge,recoil,1,1.16),
    melee:phrase("guard stab chamber","cover check guard",lunge,thrust,1,.92),
    melee_2:phrase("check guard open","chamber rise high",rise,crosswind,-1,.97),
    melee_3:phrase("back stab low","check fold balance",crush,dive,1,1.12),
    special_melee:phrase("cast cross chamber","fold across guard",brace,hover,1,.87),
  },
  noel:{
    main_shot:phrase("chamber lead check","fold guard rest",flick,float,1,.69),
    charge_shot:phrase("guard lead open","cover check back",brace,recoil,1,1.0),
    sub_shot:phrase("back lead check","open lead fold",brace,hover,-1,.94),
    special_shot:phrase("chamber sweep high","fold cover reach",lunge,thrust,1,1.05),
    melee:phrase("draw cross open","cover guard rest",draw,carve,1,.93),
    melee_2:phrase("open rise high","fold check back",rise,crosswind,-1,.99),
    melee_3:phrase("high cut low","open fan fold",crush,dive,1,1.08),
    special_melee:phrase("draw stab open","fold reach balance",lunge,thrust,1,1.04),
  },
  yura:{
    main_shot:phrase("fold flick open","rest fan balance",flick,carve,1,.72),
    charge_shot:phrase("chamber flick open","back cross fan",fan,scissors,-1,.92),
    sub_shot:phrase("fan cover lead","open check reach",brace,thrust,-1,1.05),
    special_shot:phrase("low high back","fold fan open",slip,vault,1,1.16),
    melee:phrase("draw cross open","chamber sweep back",draw,carve,1,1),
    melee_2:phrase("open high guard","low rise cross",rise,crosswind,-1,1),
    melee_3:phrase("high cut low","fan cross cut",crush,dive,1,1.1),
    special_melee:phrase("back cut open","cover fan sweep",sweep,scissors,-1,1.11),
  },
  suzune: {
    main_shot:phrase("check flick rest","guard check guard",flick,float,1,.58),
    charge_shot:phrase("draw sweep rest","guard lead check",sweep,scissors,-1,1.12),
    sub_shot:phrase("fold open check","guard fan rest",fan,carve,1,.82),
    special_shot:phrase("fold flick rest","rise high check",rise,vault,1,1.06),
    melee:phrase("rest cut fold","guard lead check",draw,float,1,.72),
    melee_2:phrase("low rise guard","fold reach check",rise,carve,-1,.78),
    melee_3:phrase("rise cut rest","guard lead fold",crush,recoil,1,.9),
    special_melee:phrase("rise sweep fold","check fan guard",crush,recoil,-1,1.03),
  },
  rin: {
    main_shot: phrase("across open check","low fold rest",draw,carve,1,.82),
    charge_shot: phrase("low lead cross","guard balance fold",lunge,thrust,1,1.12),
    sub_shot: phrase("draw cross open","fold balance rest",sweep,carve,1,1.06),
    special_shot: phrase("across chamber check","low balance fold",slip,crosswind,1,.70),
    melee: phrase("across sweep back","fold check balance",draw,carve,1,1.04),
    melee_2: phrase("low across rise","balance fold open",rise,scissors,-1,1.08),
    melee_3: phrase("high cross open","guard lead fold",sweep,carve,1,1.12),
    special_melee: phrase("high cut low","rise lead balance",crush,dive,1,1.15),
  },
  melody: {
    main_shot: phrase("chamber lead flick","rest balance rest",flick,float,1,.65),
    charge_shot: phrase("cover stab open","across fan check",fan,hover,-1,.92),
    sub_shot: phrase("across open check","cover fan check",brace,recoil,1,.81),
    special_shot: phrase("cover fan high","cross open rise",fan,hover,-1,1.05),
    melee: phrase("back cross cut","check back open",sweep,carve,1,.95),
    melee_2: phrase("cut back high","open cross draw",rise,scissors,-1,1),
    melee_3: phrase("high stab open","chamber stab lead",lunge,thrust,1,1.08),
    special_melee: phrase("cover lead check","fold fan balance",slip,crosswind,-1,.87),
  },
  eleanor: {
    main_shot: phrase("rest check rest","chamber stab lead",brace,hover,1,.78),
    charge_shot: phrase("rest rise fold","across fan high",fan,float,-1,.88),
    sub_shot: phrase("rest fold rest","cross reach check",brace,hover,1,.72),
    special_shot: phrase("rest chamber check","high cast open",cast,float,-1,1.04),
    melee: phrase("rest balance check","draw cut open",sweep,carve,1,.95),
    melee_2: phrase("check fold rest","open cross high",draw,crosswind,-1,1.02),
    melee_3: phrase("rest back check","chamber stab rise",lunge,thrust,1,1.08),
    special_melee: phrase("rest balance check","high fan lead",fan,hover,1,1.02),
  },
  chloe: {
    main_shot: phrase("check lead open", "chamber across check", draw, scissors, 1, .72),
    charge_shot: phrase("cross fan lead", "cover open reach", brace, hover, 1, .94),
    sub_shot: phrase("across fold rest", "cover fold rest", slip, float, 1, .59),
    special_shot: phrase("draw cross open", "across fan balance", sweep, crosswind, 1, 1.04),
    melee: phrase("back cross cut", "cover reach check", sweep, carve, 1, 1.05),
    melee_2: phrase("cut across high", "fold check cover", rise, vault, -1, 1),
    melee_3: phrase("high cut low", "rise lead check", crush, dive, 1, 1.14),
    special_melee: phrase("draw cross open", "chamber across reach", sweep, crosswind, -1, 1.2, greatsword),
  },
  caster_a: {
    main_shot: phrase("staff flick staff", "fold balance fold", flick, carve, 1, .72),
    charge_shot: phrase("cross fan open", "across fan high", fan, scissors, -1, 1.05, staffFlourish),
    sub_shot: phrase("staff high staff", "across fan open", fan, float, 1, 0.88),
    special_shot: phrase("high reach lead", "check balance back", brace, hover, -1, 1, staffFlourish),
    melee: phrase("rise cross open", "fold rise fold", sweep, carve, 1, 0.89),
    melee_2: phrase("across open rise", "fold fold check", draw, scissors, -1, 0.88),
    melee_3: phrase("high cut low", "high open back", crush, dive, 1, 1.12, staffFlourish),
    special_melee: phrase("staff high staff", "cross fan balance", slip, recoil, -1, 0.86),
  },
  dual_k: {
    main_shot: phrase("check flick chamber", "across cover guard", flick, carve, 1, .58, dualDraw),
    charge_shot: phrase("across cross open", "low check balance", draw, thrust, -1, .93, dualDraw),
    sub_shot: phrase("chamber stab flick", "guard lead cover", lunge, carve, 1, .84, dualDraw),
    special_shot: phrase("back cross across", "cross sweep open", sweep, crosswind, -1, 1, dualDraw),
    melee: phrase("draw cross across", "chamber lead cross", sweep, scissors, 1, .98, dualDraw),
    melee_2: phrase("chamber lead cross", "draw cross across", draw, carve, -1, 1, dualDraw),
    melee_3: phrase("chamber stab cut", "cover stab guard", lunge, thrust, 1, 1.04, dualDraw),
    special_melee: phrase("across open back", "high cut cross", draw, crosswind, -1, 1.08, dualDraw),
  },
  polearm_z: {
    main_shot: phrase("check lead check", "reach lead reach", flick, thrust, 1, 0.53),
    charge_shot: phrase("chamber stab rise", "cover reach high", rise, vault, 1, 1.01),
    sub_shot: phrase("check cover check", "lead across reach", brace, recoil, -1, 0.83),
    special_shot: phrase("high lead rise", "rise reach lead", crush, hover, -1, 0.97),
    melee: phrase("back cross open", "reach lead check", sweep, carve, 1, 0.97),
    melee_2: phrase("across open rise", "check reach lead", rise, crosswind, -1, 0.95),
    melee_3: phrase("draw stab check", "cover lead reach", lunge, scissors, 1, 0.98),
    special_melee: phrase("chamber stab reach", "across lead cover", lunge, dive, -1, 1.13, spearDrive),
  },
  knight_x: {
    main_shot: phrase("check lead check", "fold guard fold", flick, hover, 1, 0.6, greatsword),
    charge_shot: phrase("high cut across", "rise cover guard", crush, dive, 1, 0.97, greatsword),
    sub_shot: phrase("chamber rise check", "fold cut open", slip, vault, -1, 0.9, greatsword),
    special_shot: phrase("high lead open", "across cover check", brace, hover, 1, 1.08, greatsword),
    melee: phrase("draw cross cut", "guard check guard", sweep, carve, 1, 1.07),
    melee_2: phrase("across open high", "guard guard cover", rise, vault, -1, 1.04, greatsword),
    melee_3: phrase("high cut chamber", "cover check balance", crush, dive, 1, 1.16, greatsword),
    special_melee: phrase("chamber stab across", "back reach cover", lunge, crosswind, -1, 1.07, greatsword),
  },
  pyro_f: {
    main_shot: phrase("check lead guard", "cross flick fold", flick, carve, -1, .78, kunaiFlick),
    charge_shot: phrase("chamber across lead", "cover stab fold", cast, recoil, 1, 0.86),
    sub_shot: phrase("across back check", "fold fan balance", slip, crosswind, -1, 0.75),
    special_shot: phrase("chamber high lead", "cover rise open", rise, vault, 1, 1.06, kunaiFlick),
    melee: phrase("draw cross open", "guard back check", draw, crosswind, -1, .91, kunaiFlick),
    melee_2: phrase("flick across rise", "rest fold fold", sweep, scissors, 1, 0.85),
    melee_3: phrase("check stab lead", "rise balance fold", lunge, thrust, -1, 1.01),
    special_melee: phrase("draw cross open", "chamber across sweep", draw, scissors, -1, 1.07, kunaiFlick),
  },
  mecha_s_human: {
    main_shot: phrase("low flick low", "fold rise fold", flick, float, 1, 0.54),
    charge_shot: phrase("rise high open", "fold cast balance", fan, vault, -1, 0.9),
    sub_shot: phrase("cover fan high", "cover fan high", rise, vault, 1, 0.86),
    special_shot: phrase("cover lead chamber", "fold reach check", brace, hover, -1, .95),
    melee: phrase("rise cut open", "fold balance fold", draw, carve, 1, 0.89),
    melee_2: phrase("across open high", "fold fold rise", sweep, crosswind, -1, 0.97),
    melee_3: phrase("high cut low", "rise balance fold", crush, dive, 1, 1.05),
    special_melee: phrase("flick back low", "cover fan fold", slip, recoil, 1, 0.83),
  },
  mecha_s_mecha: {
    main_shot: phrase("check lead check", "rest check rest", flick, hover, 1, 0.44),
    charge_shot: phrase("cover fan check", "cover open check", brace, recoil, -1, 0.89),
    sub_shot: phrase("fan cover low", "open cover fold", cast, float, -1, 0.8),
    special_shot: phrase("fan stab lead", "fan stab lead", brace, hover, 1, 1.08),
    melee: phrase("check stab chamber", "cover check cover", lunge, thrust, 1, 0.96),
    melee_2: phrase("guard cover check", "chamber rise open", rise, vault, -1, 1.02),
    melee_3: phrase("high cut check", "high cut cover", crush, dive, 1, 1.18),
    special_melee: phrase("chamber stab guard", "check back check", lunge, thrust, -1, 1.12),
  },
};

const smooth = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a + (b - a) * t;

// Extra body keys for moves whose weapon grip alone cannot communicate their role.
// Each row is wind-up, release, follow-through. Components are torso pitch,
// pelvis yaw, bank (radians), and signed free-foot lift (fraction of leg length).
const accents = {
  eleanor: {
    giltRay:    [[-.10,.28,-.04,0],[.18,-.16,.08,0],[.06,-.12,.03,0]],
    starBall:   [[.08,-.36,.12,-.06],[-.13,.30,-.14,.12],[.04,-.11,.04,.04]],
    courtWard:  [[.22,.18,-.11,0],[.14,.34,-.18,0],[.12,.27,-.12,0]],
    blackSun:   [[.23,-.30,.09,-.08],[-.22,.23,-.11,.17],[-.08,.16,-.06,.08]],
    starCrown:  [[.11,.32,.09,0],[-.19,-.34,-.10,.15],[-.06,-.13,0,.05]],
    starLungeRiposte:[[.08,.35,-.08,-.10],[.39,-.29,-.11,0],[.12,-.12,-.05,0]],
    astralSweep:[[.12,-.45,.17,-.10],[.03,-.28,.20,.09],[-.06,.49,-.14,0]],
    melee:      [[.06,-.31,-.07,0],[.18,.28,.11,0],[.05,.35,.05,0]],
    melee_2:    [[.17,.32,.12,.08],[-.14,-.40,-.16,-.09],[-.06,-.24,-.04,0]],
    melee_3:    [[-.12,.23,.07,.12],[.37,-.19,-.09,0],[.14,-.15,-.04,0]],
    front:      [[-.05,.17,.04,-.06],[.29,-.27,-.10,0],[.13,-.16,-.06,0]],
    left:       [[.13,-.29,-.17,0],[-.10,.39,.12,.13],[.03,.18,.06,.04]],
    right:      [[-.04,.41,.19,.07],[.20,-.32,-.20,-.06],[.09,-.22,-.08,0]],
    back:       [[-.23,-.15,.08,.13],[.16,.19,-.08,0],[.07,.12,-.04,0]],
    finish:     [[-.17,.34,.11,.14],[.40,-.29,-.15,0],[.18,-.21,-.08,0]],
  },
  melody: {
    main_shot:[[.04,-.16,-.03,0],[.10,.09,.035,.02],[.02,.06,0,0]],
    prismChord:[[-.10,.29,.09,-.06],[.19,-.31,-.13,.11],[.04,-.15,-.04,0]],
    twinRail:[[.19,-.08,-.04,-.04],[-.15,.07,.05,.07],[.05,.03,.02,0]],
    fullSpectrum:[[.22,.19,-.10,-.08],[-.19,-.06,.03,.18],[-.05,-.10,.05,.04]],
    vectorRoll:[[.16,-.29,-.20,-.14],[-.07,.31,.33,.24],[.08,.14,.09,.04]],
    vaultRoll:[[.34,.09,.06,-.20],[-.26,-.15,.09,.32],[.22,-.06,-.05,-.09]],
    wingCrossBlitz:[[.22,-.31,.19,-.13],[.36,.28,-.27,.15],[.09,.17,-.08,.04]],
    melee:[[.13,-.36,-.12,0],[.23,.41,.17,0],[.09,.29,.08,0]],
    melee_2:[[.17,.40,.16,.08],[-.11,-.42,-.19,-.10],[.04,-.30,-.07,0]],
    melee_3:[[-.16,-.21,.11,.14],[.35,.18,-.08,-.08],[.16,.10,-.04,0]],
    front:[[.09,-.17,.05,0],[.31,.14,-.08,-.11],[.14,.08,-.04,0]],
    left:[[.18,-.32,-.18,-.12],[-.08,.39,.23,.14],[.05,.23,.10,0]],
    right:[[-.06,.38,.14,.11],[.24,-.36,-.22,-.10],[.09,-.18,-.08,0]],
    back:[[-.21,-.12,.08,.17],[.17,.22,-.11,0],[.06,.13,-.07,-.04]],
    finish:[[.21,.34,.10,-.14],[.29,-.31,-.17,.09],[.14,-.18,-.04,0]],
  },
  suzune: {
    main_shot:[[.03,-.11,.08,0],[.08,.13,-.06,0],[.02,.08,-.02,0]],
    minorChord:[[.22,.46,-.24,.08],[.41,-.54,-.32,-.08],[.27,-.68,-.18,0]],
    pickDuet:[[.07,-.10,-.06,0],[-.06,.17,.08,.08],[.03,.06,-.02,0]],
    cafeStage:[[-.16,-.36,.18,.16],[-.26,.42,.24,.20],[-.18,.35,.16,.09]],
    resonanceDome:[[-.11,-.24,.08,.20],[.54,.40,-.18,-.12],[.24,.22,-.09,0]],
    powerSlideStrum:[[.16,-.26,.14,0],[-.20,.32,-.20,-.05],[-.08,.19,-.11,0]],
    glissandoSpin:[[.12,-.38,-.22,.09],[-.10,.48,.32,.14],[.09,.63,.17,0]],
    melee:[[.12,-.13,.08,0],[.24,.22,-.12,0],[.12,.08,-.06,0]],
    melee_2:[[.22,.29,-.13,-.06],[-.18,-.31,.15,.14],[-.07,-.17,.08,.06]],
    melee_3:[[-.19,-.41,.14,.19],[.38,.48,-.23,-.10],[.21,.28,-.15,0]],
    front:[[.13,.16,-.05,0],[.29,-.18,.09,-.04],[.11,-.23,.05,0]],
    left:[[.04,.23,.16,.12],[-.13,-.37,-.20,.06],[.10,-.29,-.09,0]],
    right:[[-.05,-.34,-.16,.06],[.12,.42,.27,.12],[.16,.24,.13,0]],
    back:[[.14,.20,.06,0],[-.22,-.27,-.10,.14],[-.13,-.17,-.05,.08]],
    finish:[[-.12,-.32,.13,.19],[.46,.39,-.21,-.08],[.17,.31,-.09,0]],
  },
  yura: {
    // Pitch, waist turn, bank, and lifted foot at coil, release, and exit.
    main_shot:    [[-.12,.32,-.12,.03],[.13,-.27,.10,.09],[.04,-.10,.03,0]],
    charge_shot:  [[.17,-.41,.11,-.06],[-.12,.34,-.13,.14],[.02,.17,.08,.04]],
    crescentGuard:[[-.08,.15,.05,0],[.10,-.18,-.06,.06],[.03,-.08,0,0]],
    wardPulse:    [[.18,-.12,.08,-.04],[-.18,.16,-.13,.10],[-.04,.08,.03,.02]],
    moonVault:    [[.22,.29,-.14,.15],[-.19,-.23,.22,.31],[.10,-.12,-.10,.09]],
    moonPass:     [[.19,-.32,.17,.08],[.12,.29,-.12,.19],[.21,.04,.09,.07]],
    moonReturn:   [[-.09,.38,-.21,.10],[.21,-.46,.24,.16],[.06,-.18,.11,.05]],
    moonFinish:   [[-.23,-.32,.14,.26],[.33,.29,-.06,-.06],[.12,.10,0,0]],
    melee:        [[-.12,.26,-.12,0],[.16,-.32,.13,0],[.08,-.12,.03,.04]],
    melee_2:      [[.17,-.36,.11,.05],[-.12,.39,-.21,.18],[.04,.21,-.06,.07]],
    melee_3:      [[-.18,.21,.09,.22],[.30,-.18,-.08,-.03],[.14,-.05,.02,0]],
    front:        [[.20,.12,-.08,-.08],[-.16,-.25,.11,.26],[-.08,-.12,.07,.12]],
    left:         [[-.06,.34,.26,.12],[.12,-.41,-.22,.15],[.04,-.20,-.08,.02]],
    right:        [[.11,-.39,-.16,-.04],[-.10,.34,.24,.21],[.03,.16,.10,.04]],
    back:         [[.14,-.20,-.10,.18],[-.21,.18,.12,.22],[-.08,.06,.04,.06]],
    finish:       [[-.19,.35,-.15,.22],[.27,-.40,.17,-.04],[.10,-.22,.05,0]],
  },
  rin: {
    main_shot: [[.10,-.46,-.06,0],[.09,.27,.07,0],[.03,.16,.03,0]],
    flameRush: [[.49,-.39,-.18,-.10],[.41,.24,.14,.16],[.09,.45,.05,0]],
    sub_shot: [[.25,-.70,-.23,-.04],[.06,.48,.15,.06],[-.04,.31,.06,0]],
    special_shot: [[.31,.22,-.21,-.10],[.35,-.21,-.24,.12],[.08,-.15,.06,0]],
    vaultCut: [[.48,-.18,-.10,.18],[-.24,.12,.05,.32],[.38,.26,-.12,0]],
    reverseIai: [[.20,-.51,-.23,.06],[-.14,.42,.17,-.12],[-.08,.18,.05,0]],
    melee: [[.38,-.54,-.16,0],[.25,.36,.20,.12],[.10,.48,.11,0]],
    melee_2: [[.43,.43,.19,.10],[-.19,-.42,-.18,-.14],[-.12,-.27,-.06,0]],
    melee_3: [[.12,-.62,-.17,-.10],[.19,.43,.15,0],[.02,.54,.07,0]],
    front: [[.24,-.21,-.06,.06],[.32,.24,.10,-.10],[.09,.16,.03,0]],
    left: [[.19,.32,-.17,-.09],[.26,-.28,-.22,.14],[.09,-.18,-.08,0]],
    right: [[.28,-.29,.14,.10],[-.12,.38,.21,-.13],[.06,.25,.07,0]],
    back: [[-.12,.21,.11,-.13],[.25,-.31,-.12,.07],[.14,-.18,-.04,0]],
    finish: [[.15,-.32,-.09,.11],[.34,.35,.19,-.07],[.08,.28,.06,0]],
  },
  chloe: {
    relay: [[.14,-.21,-.10,0],[-.12,.27,.16,.13],[.04,.11,.04,0]],
    satellites: [[.20,-.45,-.10,-.08],[-.12,.57,.17,.19],[.09,.26,-.04,0]],
    bindArray: [[.16,-.18,.03,-.06],[-.12,.18,-.03,0],[.08,.05,0,0]],
    veil: [[.28,.20,-.13,-.07],[.39,-.10,-.23,0],[.06,-.24,.06,.08]],
    veilSidestep: [[.32,-.24,.16,-.14],[-.16,.32,-.27,.22],[.15,.19,-.05,0]],
    horizonVertical: [[-.38,.09,-.10,.22],[.52,-.12,.06,-.08],[.32,-.09,.04,0]],
    horizon: [[.15,.62,.15,-.12],[.24,.36,.10,0],[.06,-.68,-.22,.11]],
    melee: [[.12,-.38,-.10,0],[.28,.40,.21,0],[.13,.52,.07,0]],
    melee_2: [[.24,.36,.14,.08],[-.14,-.41,-.19,-.09],[-.08,-.29,-.05,0]],
    melee_3: [[-.21,.23,.10,.18],[.46,-.28,-.16,0],[.22,-.19,-.05,0]],
    front: [[.17,-.22,.09,0],[.35,.21,-.13,-.08],[.16,.28,-.06,0]],
    left: [[.28,-.24,-.14,-.08],[-.15,.31,.15,.17],[.03,.20,.07,0]],
    right: [[.08,.42,.10,.12],[.22,-.34,-.18,-.06],[.14,-.23,-.08,0]],
    back: [[-.18,-.11,.08,.14],[.31,.16,-.06,0],[.18,.07,.02,0]],
    finish: [[-.21,.32,.12,.16],[.38,-.25,-.14,-.08],[.19,-.12,-.04,0]],
  },
  caster_a: {
    main_shot: [[.06,-.17,-.05,0],[.12,.17,.09,0],[.02,.08,.02,0]],
    charge_shot: [[-.16,.42,-.13,-.06],[-.24,-.43,.16,.16],[-.08,-.25,.08,.05]],
    auroraLance: [[.32,-.62,.21,-.12],[.49,.34,-.30,.19],[.12,.27,-.08,.07]],
    crystalLances: [[.14,-.45,.08,-.06],[.33,.24,-.12,.09],[.12,.31,-.05,0]],
    frostOrbit: [[-.08,-.43,.10,0],[-.14,.48,-.14,-.08],[-.06,.27,.06,0]],
    melee: [[.17,-.44,-.11,0],[.24,.42,.19,0],[.06,.31,.07,0]],
    melee_2: [[.13,.46,.12,.06],[-.15,-.44,-.21,-.12],[-.06,-.23,-.08,0]],
    melee_3: [[-.24,-.24,.07,.16],[.45,.21,-.12,0],[.23,.17,-.05,0]],
    sub_shot: [[.08,.18,-.12,.02],[-.09,-.28,.14,.12],[.02,-.12,.03,0]],
    flankBeams: [[-.07,0,-.08,.15],[-.15,.03,.04,0],[.04,.04,-.05,0]],
    special_melee: [[.22,-.31,.09,-.09],[-.24,.08,-.18,.27],[-.08,.32,.08,.06]],
    special_shot: [[-.15,.34,-.14,0],[-.18,-.19,.08,0],[-.06,-.14,.04,0]],
  },
  dual_k: {
    main_shot: [[.06,-.16,-.03,0],[.11,.18,.04,.04],[.02,.10,0,0]],
    charge_shot: [[.35,-.54,.10,-.09],[.19,.39,-.12,.07],[.05,.24,-.04,0]],
    sub_shot: [[.13,-.26,-.07,.05],[.21,.32,.07,-.09],[.04,.17,.03,0]],
    orbitBlades: [[.20,.49,.08,-.09],[-.10,-.48,-.15,.12],[-.04,-.24,-.07,.03]],
    special_shot: [[.13,-.46,-.09,-.06],[.07,.51,.10,.08],[.02,.26,.05,0]],
    melee: [[.11,-.22,-.05,0],[.12,.26,.07,0],[.03,.14,.02,0]],
    melee_2: [[.08,.25,.06,.05],[.15,-.32,-.09,-.07],[.04,-.15,-.04,0]],
    melee_3: [[.19,-.23,-.06,-.08],[.24,.18,.03,.08],[.06,.10,0,0]],
    special_melee: [[.32,-.74,-.19,-.12],[.06,.33,.27,.18],[-.13,.77,-.12,-.07]],
    front: [[.23,-.12,.04,-.09],[.34,.09,-.05,.08],[.09,.04,.01,0]],
    left: [[.08,-.47,-.22,.08],[.16,.42,.21,-.14],[.06,.16,.12,.05]],
    right: [[-.06,.44,.18,.09],[.18,-.41,-.22,-.11],[.10,.18,.12,0]],
    back: [[.38,.15,-.13,-.14],[-.24,-.25,.19,.27],[-.05,.19,.11,.12]],
    finish: [[-.18,.55,.23,.10],[.27,-.49,-.21,-.08],[.07,-.22,-.12,0]],
    crossCrescent: [[.16,-.44,-.20,-.07],[.09,.48,.23,.13],[-.07,.17,.06,0]],
    mirageBackflip: [[.33,-.20,.07,-.14],[-.18,.24,-.12,.30],[.18,.09,.04,.11]],
    twinRush: [[.05,-.08,-.04,0],[.06,.10,.03,.02],[.10,.04,.02,0]],
  },
  polearm_z: {
    main_shot: [[.06,-.23,-.06,0],[.13,.17,.06,0],[.01,.08,.03,0]],
    special_shot: [[-.21,.33,.09,0],[-.13,-.31,-.08,.08],[-.04,-.17,-.05,0]],
    dragonSweep: [[.13,-.59,-.16,.06],[.19,-.39,-.08,0],[.08,.65,.17,.11]],
    dragonVaultSlam: [[.39,-.36,.19,-.22],[-.34,.27,-.22,.33],[.53,.22,.12,-.18]],
    melee: [[.14,-.52,-.10,0],[.25,.44,.12,0],[.10,.57,.17,.08]],
    melee_2: [[.25,.39,.15,.08],[-.18,-.54,-.17,.19],[-.10,-.36,-.06,0]],
    melee_3: [[.30,-.32,-.14,-.09],[.43,.26,.08,.15],[.17,.16,.03,0]],
    sub_shot: [[.12,.29,-.16,0],[.04,.07,-.05,0],[.08,.11,-.04,0]],
    pressure: [[-.24,-.34,.12,.23],[.57,.22,-.13,0],[.26,.18,.07,0]],
    guardSnipe: [[.13,.48,-.12,0],[.19,-.26,.04,0],[-.18,.10,.07,0]],
    charge_shot: [[.37,.29,-.18,-.06],[-.22,-.28,.12,.18],[-.13,-.21,.04,.07]],
    special_melee: [[.34,.53,.18,.10],[.45,-.34,-.15,-.26],[.22,-.40,-.10,-.12]],
  },
  knight_x: {
    main_shot: [[.11,-.23,-.08,0],[-.04,.18,.08,.04],[-.03,.13,.04,0]],
    crimsonDive: [[.36,-.48,.22,-.14],[.54,.32,-.28,.19],[.19,.39,.10,.07]],
    runicSwordSalvo: [[.22,.32,.15,-.14],[-.24,-.36,-.20,.20],[-.06,.20,.08,.04]],
    left: [[.29,-.52,-.18,-.18],[-.28,.54,.18,.31],[-.14,.47,.14,.09]],
    right: [[.14,.62,.23,.09],[.16,-.67,-.21,-.13],[.10,-.40,-.10,0]],
    finish: [[-.35,.10,.05,.28],[.55,-.12,-.06,-.17],[.28,-.09,.02,.02]],
    crimsonStep: [[.32,.34,-.14,-.10],[.49,-.16,-.22,.16],[.12,-.28,-.06,0]],
    melee: [[.19,-.54,-.17,0],[.31,.49,.22,0],[.14,.56,.12,0]],
    melee_2: [[.24,.47,.13,.08],[-.15,-.55,-.20,-.11],[-.09,-.38,-.08,0]],
    melee_3: [[-.23,-.34,.09,.14],[.51,.28,-.18,0],[.26,.23,-.09,0]],
    charge_shot: [[-.12,-.28,.06,.08],[.24,.19,-.09,0],[.07,.32,-.04,0]],
    sub_shot: [[.41,.41,-.22,0],[.27,.14,-.34,-.10],[-.10,-.48,.16,.23]],
    special_shot: [[-.13,-.39,.17,.10],[-.15,.05,-.08,0],[-.16,.68,.11,0]],
    special_melee: [[-.15,.55,.27,.16],[.30,-.54,-.31,-.22],[.12,-.75,-.10,-.06]],
  },
  pyro_f: {
    main_shot: [[.22,-.27,.09,0],[.14,.19,-.10,-.04],[.08,.27,-.04,0]],
    charge_shot: [[.33,.29,-.13,.08],[-.12,-.38,.13,0],[.15,-.19,.04,0]],
    frostFanVault: [[.28,-.22,.11,-.10],[-.32,.16,-.18,.42],[.25,-.14,.11,.12]],
    frostSlideCut: [[.49,-.26,-.19,0],[.36,-.38,.24,-.13],[-.23,.53,-.12,.25]],
    front: [[.38,-.26,.17,.07],[.34,.19,-.23,-.10],[.12,.34,-.06,0]],
    left: [[.25,.41,-.17,.10],[.09,-.42,.23,.23],[.17,-.28,.13,.06]],
    right: [[.19,-.43,.24,.12],[.32,.31,-.29,-.16],[.10,.39,-.13,.05]],
    finish: [[-.32,.30,.15,.30],[-.24,-.11,-.25,.34],[.47,-.43,.14,.08]],
    twinKunai: [[.31,.42,-.17,-.10],[.12,.14,.08,.06],[.18,-.18,.07,0]],
    melee: [[.27,-.32,.10,0],[.35,.25,-.18,0],[.15,.37,-.08,0]],
    melee_2: [[.16,.36,-.12,.06],[.23,-.41,.22,-.06],[.02,-.53,.10,.09]],
    melee_3: [[.34,-.18,.17,.13],[.46,.12,-.10,-.12],[.18,.20,-.04,0]],
    special_shot: [[.18,-.42,.16,-.06],[-.04,.26,-.19,.14],[.09,.44,-.08,.04]],
    sub_shot: [[.23,-.12,-.19,-.09],[.28,.12,-.35,.22],[.09,-.34,.21,-.16]],
    special_melee: [[-.14,.17,.16,.20],[-.06,-.29,-.09,0],[.21,-.19,-.08,0]],
  },
  mecha_s_human: {
    roseForm: [[.12,.18,.06,0],[-.13,-.12,-.04,.09],[.02,-.07,0,0]],
    main_shot: [[-.04,-.13,.06,0],[.11,.18,-.07,0],[.04,.08,-.03,0]],
    melee: [[.11,-.30,.12,0],[.22,.39,-.18,0],[.05,.53,-.11,0]],
    melee_2: [[.15,.34,-.10,0],[.07,-.46,.24,-.07],[-.03,-.31,.09,0]],
    melee_3: [[-.16,-.23,.05,.16],[.35,.24,-.12,0],[.17,.35,-.07,0]],
    right: [[.08,.27,-.16,0],[-.05,-.38,.15,.08],[.14,-.25,.09,0]],
    finish: [[-.23,-.12,.08,.14],[.37,.19,-.11,-.06],[.21,.27,-.06,0]],
    roseSnipe: [[.11,.32,-.10,0],[-.20,-.08,.05,0],[.04,.20,-.07,0]],
    special_shot: [[-.14,-.28,-.08,.12],[.23,.32,.14,0],[.03,.45,.06,0]],
    charge_shot: [[-.16,-.19,.09,.15],[-.10,-.57,-.12,0],[.09,.23,.08,0]],
  },
  mecha_s_mecha: {
    charge_shot: [[.18,.22,-.08,0],[-.08,-.13,.09,0],[.07,-.24,.05,0]],
    microMissileArc: [[.24,.07,.03,0],[-.21,-.10,-.06,.10],[.12,.16,.08,0]],
    roseForm: [[-.08,.22,-.12,0],[.20,-.18,.14,.09],[.08,-.12,.05,0]],
    main_shot: [[.10,-.12,.05,0],[.04,.16,-.04,0],[.12,.09,.03,0]],
    special_shot: [[.27,-.08,.03,0],[-.18,.08,-.03,0],[.14,.03,0,0]],
    melee: [[.16,-.34,.14,0],[.29,.29,-.16,0],[.16,.39,-.10,0]],
    melee_2: [[.28,.31,-.16,0],[-.10,-.33,.19,-.12],[.04,-.40,.08,0]],
    wingWeave: [[.20,.40,.20,.15],[.24,-.37,-.42,-.29],[-.08,.44,.35,.18]],
    meteorKick: [[.31,-.43,-.18,.24],[-.33,.40,.26,.35],[.13,.15,.04,-.08]],
    melee_3: [[-.22,.06,.01,.15],[.33,-.05,-.02,0],[.31,-.05,0,0]],
  },
};

function accentStroke(s, keys, m, frame, weight, air, side) {
  const age = frame - m.startup_ticks;
  const [from,to] = age < 0 ? [keys[0],keys[1]] : [keys[1],keys[2]];
  const t = age < 0 ? smooth((frame/m.startup_ticks-.48)/.52)
    : smooth(age/Math.max(1,m.active_ticks-1));
  const pitch = weight*mix(from[0],to[0],t);
  const twist = weight*mix(from[1],to[1],t);
  const bank = weight*mix(from[2],to[2],t);
  const lift = weight*mix(from[3],to[3],t);
  s.pitch += pitch;
  s.ribPitch -= .26*pitch;
  s.hipYaw += twist*.55;
  s.chestYaw += twist*.45;
  s.bank += bank;
  s.shift += bank*.16;
  s.depth += Math.max(0, pitch)*.16;
  s.footLift = lift;
  s.airKnee += air*Math.abs(lift);
  if (m.travel?.arc || m.travel?.flank) {
    const turn = Math.sin(Math.PI * t) * (age >= 0 ? side : 0) * weight;
    s.bank += .19*turn;
    s.chestYaw += .23*turn;
  }
  if (m.travel?.weave && age >= 0) {
    const bank = Math.sin(2*Math.PI*Math.min(1,age/m.active_ticks))*weight;
    s.bank += .47*bank;
    s.airTurn += .31*bank;
  }
}

// The pelvis initiates the stroke. The ribs catch up, then the elbow leads
// the wrist. Follow-through is keyed to active frames and freezes in hitstop.
export function sequenceAt(score, m, frame, phase, airborne, rig, travelSide = 1, actor) {
  const { ground: g, air: f, side, power } = score;
  const wind = frame / Math.max(1, m.startup_ticks),
    age = frame - m.startup_ticks;
  const hip = smooth((wind - 0.15) / 0.64),
    ribs = smooth((wind - 0.3) / 0.68);
  const second = m.melee_rehit_interval_ticks;
  const exit = second
    ? smooth(age / second)
    : smooth(age / Math.max(5, Math.min(16, m.active_ticks + m.recovery_ticks * 0.17)));
  const w = phase.weight * power,
    air = airborne * phase.weight * (0.8 + 0.2 * power);
  const load = (1 - hip) * 0.94 + hip * 0.36 + Math.sin(Math.PI * hip) * 0.35;
  const hipTurn = mix(0.72, -0.79, hip) + (second ? 0.54 : -0.18) * exit;
  const ribTurn = mix(0.55, -0.7, ribs) + (second ? 0.38 : -0.24) * exit;
  let beat = 0;
  if (m.burst_count > 1 && age >= 0) {
    for (let i=0;i<m.burst_count;i++) {
      const since = age-burstDelay(m,i);
      if (since < 0) break;
      beat = Math.max(0,1-since/2);
    }
  }
  const stroke = {
    exit,
    elbow: smooth((wind - 0.31) / 0.58),
    wrist: second && age >= 0 ? 1 : phase.strike,
    hipYaw: -side * w * g.pivot * hipTurn,
    chestYaw: -side * w * g.pivot * ribTurn,
    ribPitch: w * (g.load * 0.74 * (1 - ribs) + g.drive * 0.45 * ribs),
    ribBank: side * w * g.pivot * (0.32 - 0.57 * ribs - 0.12 * exit),
    pitch: w * g.drive * mix(-0.43, 1, hip) + air * f.pitch * (0.6 + 0.4 * ribs) - beat * w * 0.029,
    bank: side * (w * g.spread * 0.28 * (0.7 - hip) + air * f.bank * (0.57 - 1.4 * ribs - 0.18 * exit)),
    airTurn: side * air * f.turn * (0.81 - 1.36 * hip - 0.28 * exit),
    depth: w * g.load * load,
    drive: w * g.drive * mix(-0.43, 0.84, hip),
    shift: side * w * g.spread * mix(-0.3, 0.42, hip),
    width: g.spread,
    stride: side * (0.12 + g.drive * 0.46),
    lead: side,
    beat,
    airKnee: air * f.knee,
    airTrail: air * f.trail,
    exchange: f.exchange * ribs,
    airBank: air * f.bank,
    wind: 1 - ribs,
    footLift: 0,
  };
  const snap = score.snap ?? 0, overshoot = score.overshoot ?? 0;
  const settle = Math.sin(Math.PI*exit)*(1-exit);
  stroke.elbow += snap * stroke.elbow * (1-stroke.elbow) * (2*stroke.elbow-1);
  stroke.wrist += snap * stroke.wrist * (1-stroke.wrist) * (2*stroke.wrist-1);
  stroke.ribPitch += w*overshoot*settle;
  stroke.chestYaw += side*w*overshoot*settle;
  stroke.clavicle = (score.clavicle ?? 0)*w*(ribs-stroke.wind+overshoot*settle);
  const accent = m.wardPulse ? accents.yura.wardPulse : accents[rig]?.[m.meleeBranch] ?? accents[rig]?.[m.variant || m.move_id] ?? accents[rig]?.[m.move_id];
  if (rig==="mecha_s_human") {
    stroke.clavicle += side*.17*w*(ribs-stroke.wind);
    if (m.projectile_visual_style==="rose_rocket") {
      // Plant the lead foot and drop the rear knee under the shoulder launcher.
      stroke.depth+=.32*w*(1-airborne)*(.55+.45*ribs);
      stroke.stride-=.16*w;
    }
    if (m.variant==="roseSnipe") {
      stroke.depth+=.19*w;
      stroke.chestYaw-=.32*w;
      stroke.ribBank-=.14*w;
    }
  }
  if (m.variant==="reverseIai") {
    const cut=smooth((age+3)/4);
    stroke.wrist=stroke.elbow=cut;
    stroke.exit=smooth((age-2)/6);
    stroke.depth+=.24*w;
    stroke.chestYaw+=w*(.44-.89*cut);
    stroke.bank+=.19*w*(1-2*cut);
  }
  if (m.variant==="starBall" && age>=0 && age<m.active_ticks) {
    const pulse=.5+.5*Math.cos(age*Math.PI/6);
    stroke.wrist-=.23*(1-pulse);
    stroke.ribBank+=.12*w*Math.sin(age*Math.PI/12);
    stroke.footLift+=.07*w*pulse;
  }
  if (m.variant==="starLungeRiposte") stroke.leftContact=.94*w*ribs;
  if (m.variant==="astralSweep") {
    stroke.bank+=travelSide*.23*w;
    stroke.chestYaw+=travelSide*.58*w*(2*smooth(age/m.active_ticks)-1);
  }
  if (m.wardPulse) {
    stroke.handKeys=[["cross","cover","fan"],["across","check","open"]];
    stroke.depth+=.12*w*(1-exit);
  }
  if (m.variant === "moonPass" && age >= 0) {
    const thrust = smooth((age-moonThrustTick+2)/6);
    const lateral = actor ? actor.vel.x*actor.launchDir.z - actor.vel.z*actor.launchDir.x : 0;
    const bank = Math.max(-1,Math.min(1,lateral/34))*(1-thrust)*w;
    stroke.bank = -.66*bank;
    stroke.ribBank = -.26*bank;
    stroke.airKnee += air*.46*(1-thrust);
    stroke.pitch += w*(.14+.41*thrust);
    stroke.elbow = stroke.wrist = thrust;
    stroke.exit = smooth((age-m.active_ticks+3)/9);
  }
  if (m.variant === "vaultCut") {
    const drop = smooth((age-m.travel.riseTicks)/(m.active_ticks-m.travel.riseTicks-2));
    stroke.elbow = stroke.wrist = drop;
    stroke.exit = smooth((age-m.active_ticks+2)/8);
    stroke.pitch += w * (-.34+.60*drop);
    stroke.airKnee += air * .68 * (1-drop);
  }
  if (m.variant === "twinRush") twinRushPose(stroke,Math.min(age,m.active_ticks-1),phase.weight,airborne);
  if (rig === "dual_k" && m.move_id === "charge_shot") stroke.depth += .25*w*(1-hip);
  if (m.variant==="nightfallCut") {
    const drop=smooth((age-m.impactTick+2)/5);
    stroke.wrist=stroke.elbow=drop;
    stroke.exit=smooth((age-m.impactTick-2)/7);
    stroke.pitch+=w*(-.27+.73*drop);
    stroke.airKnee+=air*.88*(1-drop);
  }
  if (m.spiritSword) {
    stroke.handKeys=[["draw","reach","balance"],["back","chamber","sweep"]];
    stroke.exit=smooth(age/9);
    stroke.chestYaw+=.26*w*stroke.exit;
  }
  if (accent) accentStroke(stroke, accent, m, frame, w, airborne, travelSide);
  if (rig==="rin" && thunderDraw(m)) {
    const sweep=thunderSweep(m,frame);
    stroke.wrist=stroke.elbow=sweep;
    stroke.depth+=.20*w*(1-sweep);
    stroke.chestYaw+=w*(.52-.98*sweep);
    stroke.ribPitch-=.26*w*(1-sweep);
    stroke.bank+=.20*w*(1-2*sweep);
  }
  if (rig==="rin" && m.variant==="flameRush") {
    const contactAge=fireCutAge(actor);
    const bite=(1-smooth(contactAge/6))*w, through=fireCutFollow(contactAge)*w;
    stroke.depth+=.29*bite+.26*through;
    stroke.drive+=.18*bite;
    stroke.ribPitch+=.25*bite;
    stroke.hipYaw-=.42*through;
    stroke.chestYaw-=.56*through;
    stroke.ribPitch+=.18*through;
    stroke.stride+=.22*through;
  }
  if (m.variant==="powerSlideStrum") {
    const slide=w*smooth(frame/m.startup_ticks);
    stroke.kneeSlide=Math.min(1,slide); stroke.depth+=.48*slide;
    stroke.drive+=.16*slide; stroke.airKnee+=.68*air;
  }
  if (m.variant==="glissandoSpin" && age>=0) {
    const glide=smooth(age/m.active_ticks);
    stroke.bank+=travelSide*.33*w*Math.sin(Math.PI*glide);
    stroke.chestYaw+=travelSide*.42*w*glide;
  }
  if (m.variant==="relay" && actor) {
    // The launch flips nextDiagonal on release. Keep the loaded hip on the
    // same side through recoil, then exchange the arms on the following cast.
    const left=actor.moveSpent ? !actor.nextDiagonal : !!actor.nextDiagonal;
    if (left) {
      stroke.handKeys=[score.hands[1],score.hands[0]];
      stroke.bank*=-1; stroke.shift*=-1; stroke.footLift*=-1;
    }
  }
  if (m.cloak_ticks) stroke.depth+=.23*w*(1-exit);
  if (m.variant==="horizon" && m.reverseSweep) {
    stroke.hipYaw*=-1; stroke.chestYaw*=-1; stroke.bank*=-1;
  }
  if (m.variant==="crimsonDive") {
    const turn=2*Math.PI*smooth(age/m.active_ticks);
    stroke.bank+=.55*w*Math.sin(turn);
    stroke.pitch-=.30*w*Math.cos(turn);
  }
  if (m.variant==="frostSlideCut") {
    const slash=smooth((age-m.impactTick+3)/5);
    stroke.depth+=.67*w*(1-slash); stroke.pitch+=.29*w*(1-slash);
    stroke.stride-=.56*w; stroke.wrist=stroke.elbow=slash;
    stroke.exit=smooth((age-m.impactTick)/6);
  }
  if (m.variant==="frostFanVault") {
    const tuck=Math.sin(Math.PI*smooth(age/m.active_ticks))*w;
    stroke.airKnee+=1.1*tuck; stroke.footLift-=.45*tuck;
    stroke.wrist=smooth((age-m.active_ticks/2+3)/4);
    stroke.exit=smooth((age-m.active_ticks/2)/6);
  }
  if (rig==="pyro_f" && m.meleeBranch==="front") stroke.depth+=.52*w*(1-exit);
  if (m.variant==="crimsonStep") stroke.depth += .22*w*(1-exit);
  if (m.variant==="pressure") stroke.depth += .18*w*ribs;
  if (m.variant==="dragonVaultSlam") {
    const arc=Math.sin(Math.PI*Math.min(1,Math.max(0,(age+1)/m.active_ticks)));
    stroke.airKnee+=.83*arc; stroke.bank+=travelSide*.38*arc;
    stroke.pitch+=w*(.40-.82*arc); stroke.footLift+=travelSide*.49*arc;
  }
  if (m.meleeBranch && score.motif) {
    directStroke(stroke, score, m, frame, phase, airborne);
    if (m.butterflyThrust) {
      const spring=smooth((age+2)/4), held=1-smooth((age-m.active_ticks+2)/7);
      stroke.depth=w*(.25-.09*spring);
      stroke.pitch=w*(.29+.12*spring)*held;
      stroke.drive=.18*spring*w*held;
      stroke.stride=.20+.11*spring*w;
      stroke.wrist=stroke.elbow=spring;
      stroke.exit=1-held;
    }
    if (m.chainHands) stroke.handKeys=m.chainHands;
    if (m.foilStroke==="triple" && age>=0 && age<m.active_ticks) {
      const piston=Math.sin(Math.PI*3*(age+.5)/m.active_ticks)**2;
      stroke.wrist=stroke.elbow=piston;
      stroke.leftContact=.87*piston;
      stroke.exit=0;
      stroke.drive+=.19*piston;
    }
    if (m.foilStroke==="turn") {
      const pivot=smooth((age+4)/(m.active_ticks+2));
      stroke.spinYaw=-2*Math.PI*pivot;
      stroke.leftContact=.88*pivot*w;
    }
    if (m.foilStroke==="astrolabe") stroke.leftContact=.94*smooth((age+3)/6)*w;
    if (m.swordStroke==="guillotine") {
      const drop=smooth((age+1)/(m.impactTick+1));
      stroke.elbow=stroke.wrist=drop;
      stroke.depth-=.62*w*Math.sin(Math.PI*smooth(frame/(m.startup_ticks+m.impactTick)));
      stroke.pitch+=w*(-.33+.72*drop);
    }
    if (m.spearStroke==="weave" || m.spearStroke==="plant") {
      const vault=Math.sin(Math.PI*smooth((age+3)/(m.active_ticks+2)));
      stroke.footLift+=.85*vault; stroke.depth-=.30*vault;
      stroke.pitch+=(m.spearStroke==="plant" ? -.54 : .34)*vault;
    }
    const t = smooth((age+1)/m.active_ticks);
    const push = Math.sin(Math.PI*t)*w;
    const side = Math.sign(m.travel.arc || 0);
    const recoil = m.travel.distance < 0;
    stroke.bank += side*.32*push;
    stroke.chestYaw += side*.42*push;
    stroke.pitch += (recoil ? -.28 : .22)*push;
    stroke.depth += .10*push;
    stroke.footLift += (side || 1)*.21*push;
    stroke.stride += (recoil ? -.24 : .21)*push;
    if (m.startupStrafe && age < 0) {
      const step = Math.sin(Math.PI*smooth(frame/Math.min(6,m.startup_ticks-1))) * w;
      const lean = Math.sign(m.startupStrafe)*step;
      stroke.bank -= .29*lean;
      stroke.shift += .12*lean;
      stroke.footLift += .23*lean;
    }
  }
  if (m.guitarBeat==="staffSpin") {
    stroke.spinYaw=2*Math.PI*smooth((age+4)/(m.active_ticks+3));
  } else if (m.guitarBeat==="risingChord") {
    const rise=smooth((age+3)/(m.impactTick+5));
    stroke.depth+=.26*w*(1-rise); stroke.ribPitch+=w*(.23-.52*rise);
  } else if (m.guitarBeat==="chordSmash") {
    const drop=smooth((age-m.impactTick+5)/6);
    stroke.pitch=w*(-.24+.78*drop); stroke.ribPitch=w*(-.06+.26*drop);
    stroke.footLift+=.35*w*(1-drop); stroke.airKnee+=.38*air*(1-drop);
  }
  if (m.whipSweepDeg) {
    const sweep=smooth((age+2)/m.active_ticks);
    stroke.chestYaw+=travelSide*(.62-1.22*sweep)*w;
    stroke.bank+=travelSide*.29*w;
  }
  if (m.lilyBeat==="heel") {
    const turn=smooth((age+5)/(m.impactTick+5));
    stroke.spinYaw=2*Math.PI*turn;
    stroke.pitch+=w*(-.26+.59*turn);
    stroke.footLift+=.78*w*(1-turn);
  }
  if (m.lilyBeat==="edge") {
    const sweep=smooth((age+4)/(m.active_ticks+1));
    stroke.chestYaw+=w*(-.54+1.26*sweep);
    stroke.bank-=.36*w*Math.sin(Math.PI*sweep);
  }
  if (m.lilyBeat==="gauntlet") {
    const drive=Math.sin(Math.PI*smooth((age+4)/10))*w;
    stroke.drive+=.32*drive;
    stroke.clavicle+=(m.leftFist ? -.20 : .20)*drive;
  }
  if (m.lilyBeat==="crack") {
    const crack=smooth((age+3)/(m.impactTick+3));
    stroke.wrist=stroke.elbow=crack;
    stroke.ribPitch+=w*(-.35+.65*crack);
  }
  if (m.diveHeight) {
    const plunge=smooth((age-m.impactTick+5)/6);
    stroke.airKnee+=.76*w*(1-plunge); stroke.bank-=.38*w;
    stroke.pitch+=w*(-.37+.85*plunge);
    stroke.wrist=stroke.elbow=plunge;
    stroke.exit=smooth((age-m.impactTick)/5);
  }
  if (m.staffBeat) {
    const lead=m.startup_ticks*.35, turn=smooth((age+lead)/(m.active_ticks+lead));
    const lift=Math.sin(Math.PI*turn)*w;
    if (m.staffBeat==="astrolabe") {
      stroke.ribPitch+=.30*w*(1-2*turn);
      stroke.chestYaw+=.86*lift; stroke.footLift+=.36*lift;
      stroke.wrist=turn; stroke.exit=smooth((turn-.56)/.44);
    } else if (m.staffBeat==="crossSpin") {
      stroke.hipYaw-=.73*lift; stroke.chestYaw+=1.22*lift;
      stroke.bank-=.31*lift; stroke.footLift-=.35*lift;
    } else if (m.staffBeat==="meteor") {
      const drop=smooth((age+4)/(m.impactTick+4));
      stroke.wrist=stroke.elbow=drop; stroke.exit=smooth((age-m.impactTick)/6);
      stroke.pitch+=w*(-.40+.81*drop); stroke.footLift+=.48*lift;
    } else if (m.staffBeat==="vault") {
      stroke.depth+=.22*w*(1-turn); stroke.airKnee+=.76*lift; stroke.stride-=.50*lift;
    }
  }
  if (m.travel?.swordPass) {
    const rebound=m.move_id==="melee_2", finish=m.move_id==="melee_3";
    const hitFrame=actor?.struckAt?.get(actor.castOpponent?.slot);
    const beat=hitFrame ?? m.startup_ticks+m.active_ticks*.40;
    const cut=smooth((frame-beat+4)/6), through=smooth((frame-beat-1)/7);
    const drive=Math.sin(Math.PI*smooth((age+2)/(m.active_ticks+3)))*phase.weight;
    // The hips break first. The elbow opens across contact, and the wrist
    // carries the point high on the return or level on the final exit.
    stroke.elbow=smooth((frame-beat+6)/7);
    stroke.wrist=cut;
    stroke.exit=through;
    stroke.hipYaw+=side*(.58-.98*cut)*phase.weight;
    stroke.chestYaw+=side*(.32-.72*cut)*phase.weight;
    stroke.pitch+=(rebound ? .34-.53*cut : finish ? .27 : .38)*drive;
    stroke.bank+=side*(rebound ? .42 : .27)*drive;
    stroke.depth+=(rebound ? .22*(1-cut) : .15)*drive;
    stroke.footLift+=side*(rebound ? .41 : .28)*drive;
    stroke.stride+=side*.39*drive;
    if (hitFrame !== undefined && frame>=hitFrame)
      stroke.bladeContact=[(1-smooth((frame-hitFrame)/4))*phase.weight,0];
  }
  if (m.is_beam || m.burst_count > 1) {
    // Catch the recoil in the ribs and then the hips. The muzzle constraints
    // run after the pose, keeping continuous beams on their real firing axis.
    const ignition = age < 0 ? 0 : smooth(age/2)*(1-smooth((age-2)/9));
    const kick = w*(m.is_beam ? ignition : beat*.54);
    stroke.ribPitch -= .14*kick;
    stroke.drive -= .065*kick;
    stroke.depth += .045*kick;
  }
  if (second && age >= 0 && age < m.active_ticks) {
    // Recoil between the two blade contacts. Both contact frames stay exact.
    const load = Math.sin(Math.PI*(age%second)/second)**2 * w;
    stroke.chestYaw += side*.20*load;
    stroke.ribBank -= side*.09*load;
    stroke.depth += .034*load;
  }
  // Hold the readable silhouette up to release, then hand it back to the swing.
  if (rig==="chloe" && !m.ultimateName && (m.variant==="horizon" || m.variant==="horizonVertical")) {
    const set = smooth(frame/4)*(1-smooth(age/5));
    if (m.variant==="horizonVertical") {
      stroke.pitch -= .28*set;
      stroke.ribPitch += .21*set;
    } else {
      const side=m.reverseSweep ? -1 : 1;
      stroke.hipYaw += side*.37*set;
      stroke.chestYaw += side*.46*set;
      stroke.bank -= side*.12*set;
    }
  }
  return stroke;
}
