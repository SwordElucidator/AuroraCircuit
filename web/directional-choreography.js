// Poses are written in anatomical right/left hand order, independent of the
// seat or camera. A left-handed fencer keeps her foil in that hand on both routes.
import { phrase, lunge, draw, sweep, crush, rise, brace, slip, fan,
  thrust, carve, crosswind, scissors, vault, recoil, dive, hover } from "./pose-phrases.js";

const thrustLine = {ground:lunge, air:thrust, timing:[.30,.09,.48]},
  drawCut = {ground:draw, air:carve, timing:[.68,.19,.67]},
  wheel = {ground:sweep, air:crosswind, timing:[.24,.29,.89]},
  lift = {ground:rise, air:vault, timing:[.49,.21,.83]},
  hammer = {ground:crush, air:dive, timing:[.65,.14,.52]},
  recoilCut = {ground:slip, air:recoil, timing:[.32,0,.41]},
  pincer = {ground:sweep, air:scissors, timing:[.41,.16,.58]},
  lash = {ground:fan, air:carve, timing:[.59,.12,.94]},
  shoulder = {ground:brace, air:thrust, timing:[.22,.08,.53]},
  glide = {ground:fan, air:hover, timing:[.29,.21,.76]};

function key(motif, side, right, left, cue, flourish) {
  return {...phrase(right,left,motif.ground,motif.air,side,1),motif,cue,flourish};
}

export const directionalScores = {
  gi_lumine:{
    front:key(lift,1,"draw rise high","cover lead open","压低剑尖后由下向上挑起"),
    left:key(drawCut,1,"back across open","reach cover guard","左脚踏出，转髋从左侧横切","crossStep"),
    right:key(wheel,-1,"draw sweep high","open guard balance","右侧错步后回身扫过","crossStep"),
    back:key(recoilCut,-1,"high cut guard","cover lead balance","先撤重心，迎着追击截斩"),
    finish:key(hammer,1,"high cut low","reach guard open","举剑停半拍，再向下劈落"),
  },
  sylvie:{
    front:key(lift,1,"low rise high","guard stab check","扬刃挑空"),
    left:key(drawCut,1,"draw across open","cover lead guard","左舷切入"),
    right:key(wheel,-1,"back sweep high","fold cover guard","右舷重斩"),
    back:key(recoilCut,-1,"high cut low","cover guard lead","举盾反击"),
    finish:key(hammer,1,"high cut low","reach across low","全出力劈地"),
  },
  meridian:{
    front:key(lift,1,"chamber rise high","cover check guard","贴身抬肘"),
    left:key(glide,-1,"open across check","guard back balance","错步拂掌"),
    right:key(shoulder,1,"cover lead guard","draw stab chamber","沉肩叩门"),
    back:key(recoilCut,-1,"lead check fold","cover across low","收腕退步"),
    finish:key(thrustLine,1,"chamber stab low","open check balance","压肩发掌"),
  },
  noel:{
    front:key(lift,1,"chamber stab high","low rise check","上撩挑空"),
    left:key(drawCut,1,"draw across open","fold balance back","左肩掠入"),
    right:key(wheel,-1,"back sweep high","guard lead check","反肩回切"),
    back:key(recoilCut,-1,"high cut low","open check rest","撤身截击"),
    finish:key(shoulder,1,"cover lead check","fold stab reach","双炮抵身"),
  },
  yura:{
    front:key(lift,1,"chamber rise high","low lead check","蜷腕猫扑，双刃挑月"),
    left:key(drawCut,1,"back cross open","fold fan balance","压左肩，月刃沿腰侧擦过"),
    right:key(wheel,-1,"cover fan open","back sweep high","露出左袖，反抓敌人右肩"),
    back:key(recoilCut,-1,"high cut fold","open guard back","双膝回收，落爪后退步"),
    finish:key(pincer,1,"high cross cut","fan sweep low","交叉翻袖，从背后合刃"),
  },
  // Qubeley Papillon: poised wrist leads a long staff, free arm counterbalances.
  caster_a:{
    front:key(thrustLine,1,"staff lead stab","fan fold balance","竖杖收肘，杖头向前一点"),
    left:key(wheel,1,"back open across","across fan cast","绕左脚旋杖，空手在身后打开"),
    right:key(lift,-1,"low rise high","high cover open","从右侧低挑，杖头停在肩上"),
    back:key(recoilCut,-1,"high cut staff","fan across high","落杖截住对手，后脚带走重心"),
    finish:key(hammer,1,"high cut low","cast lead balance","双臂高举，杖头从正面砸落"),
  },
  // Exia: the long and short blades trade the lead.
  dual_k:{
    front:key(thrustLine,1,"draw stab lead","chamber stab reach","压低双肩，两把剑平行穿刺","crossDraw"),
    left:key(wheel,1,"back open chamber","across cross high","旋身绕左，双刃先后走过外圈","crossDraw"),
    right:key(pincer,-1,"high cross cut","low across rise","从右侧合剪，一高一低交刃","crossDraw"),
    back:key(lift,-1,"low rise high","draw across fan","反握蹲身，上挑后腾空回旋","crossDraw"),
    finish:key(pincer,-1,"high cross open","back across high","双刃张开，从两肩向中线交剪","crossDraw"),
  },
  // Kimaris Trooper: planted shaft, long tip travel, short steps under the grip.
  polearm_z:{
    front:key(thrustLine,1,"chamber stab lead","cover reach check","枪尾抵肩，前手送枪"),
    left:key(wheel,1,"draw sweep across","reach across cover","压住后把，枪刃绕身横扫一周"),
    right:key(drawCut,-1,"cross open back","check reach high","收窄双肘穿过右侧，枪尾向外甩"),
    back:key(recoilCut,-1,"back stab check","guard lead fold","后脚撤地，枪尖回点中线"),
    finish:key(thrustLine,1,"low stab lead","check reach high","后手拧枪，前手引枪贯穿中线"),
  },
  // Master Gundam: a narrow forward lash, a circular sweep and a reverse snap.
  mecha_s_human:{
    front:key(lash,1,"chamber stab flick","cover check balance","手肘先送，鞭梢最后弹直"),
    left:key(wheel,1,"high fan open","across open fold","抬腕绕身，鞭梢从左侧追上手柄"),
    right:key(drawCut,-1,"across open back","high fold balance","右肩擦过对手，反手把鞭带出去"),
    back:key(recoilCut,-1,"open cross chamber","lead guard fold","重心后移，手腕向腰侧收鞭"),
    finish:key(hammer,1,"high cut low","fan check rest","从肩后起鞭，越过头顶向下甩"),
  },
  // Maxter: protected chin, planted feet, shoulder before the fist.
  mecha_s_mecha:{
    front:key(shoulder,1,"cover check chamber","guard fold cover","收紧双臂，用肩甲先撞入"),
    left:key(lift,1,"cover guard fold","chamber across rise","压低左肩，勾拳沿肋侧向上"),
    right:key(thrustLine,-1,"chamber stab cross","check cover guard","后腿蹬直，右拳穿过中线"),
    back:key(hammer,-1,"high cut guard","cover check chamber","后坐让出身位，拳甲向下截击"),
    finish:key(hammer,1,"high cut chamber","high cut guard","双拳举过头顶，同时砸落"),
  },
  // Deathscythe Hell: fold the free arm in, then open a large outside arc.
  knight_x:{
    front:key(thrustLine,1,"high stab back","cover fold fan","收翼突入，剑从肩侧送出"),
    left:key(lift,1,"low across high","fan reach fold","从低处钩起剑尖，空手回扣胸前"),
    right:key(wheel,-1,"across open back","cover fan balance","张开双臂，从右侧旋身掠过"),
    back:key(recoilCut,1,"open cross guard","fan cover fold","折翼仰身，横刃封在身前"),
    finish:key(hammer,-1,"high cut back","fan reach balance","侧身举剑，从肩顶压落重刃"),
  },
  // Spiegel: low entries, quick reversal and a rising exit.
  pyro_f:{
    front:key(drawCut,-1,"low cross open","back fold stab","伏身小跑，双刃自腰侧拔出"),
    left:key(wheel,1,"draw sweep rise","cross open back","低位回刃，双刀旋身划满一周"),
    right:key(pincer,-1,"back cross low","fan across high","侧步错身，两刃在胸前交叉剪过"),
    back:key(recoilCut,1,"draw cut high","reach check fold","退步压剑，刀尖回挑护面"),
    finish:key(hammer,-1,"high cut low","fan across back","收膝跃起，从左肩向右膝斜劈碎冰"),
  },
  // Barbatos Lupus: use the mass of the sword to carry the shoulder through.
  chloe:{
    front:key(shoulder,1,"cover lead cut","cross check balance","肩甲抵住宽刃，整个人压向前"),
    left:key(lift,1,"low sweep high","high back open","贴地拖剑，从左下抡到肩高"),
    right:key(wheel,-1,"back open cross","cover fan guard","大剑在身后蓄势，转轴过右肩"),
    back:key(hammer,-1,"high cut low","rise check fold","后脚撑住身体，竖剑砸地截击"),
    finish:key(hammer,1,"high cut sweep","guard reach balance","延迟落肩，让重刃从头顶砸下"),
  },
  // Gyan: left-hand point on line, off-hand guard in opposition.
  eleanor:{
    front:key(thrustLine,-1,"cover fan back","chamber stab lead","侧身弓步，左手光剑直刺"),
    left:key(drawCut,1,"fan cover check","across open rise","右手虚引，左剑从外侧划开"),
    right:key(glide,-1,"cover open back","high cross lead","错步穿身，光剑贴肩走细弧"),
    back:key(recoilCut,-1,"fan check rest","open stab guard","上身后仰，左剑伸在中线上"),
    finish:key(thrustLine,1,"rise back balance","high stab open","空臂后展，左剑长步送到底"),
  },
  // Freedom: wings accent the change between open and crossed beam sabers.
  melody:{
    front:key(thrustLine,-1,"chamber stab lead","cover stab check","并拢双翼，两刃沿中线送出"),
    left:key(glide,1,"cross open high","high fan back","左翼先开，交叉步带动双臂展成扇面","crossStep"),
    right:key(wheel,-1,"high cross low","low open high","右侧转入，双刃交换上下位"),
    back:key(lift,-1,"low rise guard","low high fold","双刃从腰侧上托，借势撤步"),
    finish:key(pincer,1,"back cross cut","open across rise","翼尖收拢，两把光刃向内交剪"),
  },
  // Astray Red Frame: delay the draw, with the left hand at the scabbard.
  rin:{
    front:key(thrustLine,1,"chamber stab lead","cover back balance","压低重心蹬地，空手后展，一线送出刀尖"),
    left:key(lift,1,"low flick rise","fold guard check","小幅提腕，刀尖从左下挑起"),
    right:key(drawCut,-1,"across sweep back","fold balance open","压肩擦过右侧，长刀从腰侧拖出"),
    back:key(recoilCut,-1,"high cut chamber","rise fold rest","退身劈面，收刀回到腰侧"),
    finish:key(wheel,1,"open cross draw","balance lead fold","回身一周，横切后将刀带回鞘侧"),
  },
  // Nobel Gundam: dance phrasing translated to a guitar held in both hands.
  suzune:{
    front:key(shoulder,1,"check cut fold","guard lead check","踩拍压肩，掌根闷住琴弦"),
    left:key(glide,1,"low rise open","fold reach check","肩和膝错开半拍，左摆时反拨","offbeat"),
    right:key(wheel,-1,"rise open low","guard reach fold","绕右脚转身，左手沿琴颈滑音"),
    back:key(recoilCut,-1,"high cut fold","reach check guard","仰身留一拍，向下一扫即退"),
    finish:key(hammer,1,"high cut rest","fold lead check","提膝再踏稳，重扫终止和弦"),
  },
};

const smooth = n => { const t=Math.max(0,Math.min(1,n)); return t*t*(3-2*t); };

// Arrival, follow-through and foot placement follow the simulation frame. The
// same sample is used by the skeleton and the blade, including through hitstop.
export function directStroke(s, score, m, frame, phase, airborne) {
  const {motif,side} = score;
  const [wind,delay,release] = motif.timing;
  const start=m.startup_ticks, active=m.active_ticks, age=frame-start;
  const strike=smooth((frame-start*wind)/(start*(1-wind)+active*delay));
  const exit=smooth((age-active*delay)/(active*(release-delay)));
  const w=phase.weight, load=(1-strike)*w, push=strike*(1-exit)*w, after=exit*w;
  s.elbow=smooth((frame-start*wind+2)/(start*(1-wind)+active*delay));
  s.wrist=strike;
  s.exit=exit;
  if (motif === wheel) {
    // One complete rotation around the planted foot. Keep the completed turn
    // at 2π through recovery so fading the pose never reverses the spin.
    const turn=smooth((frame-start*.28)/(start*.72+active*.80));
    if (score.flourish === "crossDraw" && m.chainHands && !m.airRevolution) {
      // The short-blade follow-up is a rising cut off the planted hip.
      // Keep the full revolution for the entry pass.
      s.spinYaw=side*.82*Math.sin(Math.PI*turn);
      s.pitch+=.18*load-.14*push;
    } else s.spinYaw=side*Math.PI*2*turn;
    s.footLift+=side*Math.sin(Math.PI*turn)*.46*w;
    s.bank+=side*.23*push;
  } else if (motif === thrustLine) {
    s.drive+=.21*push; s.pitch+=.27*push; s.stride+=side*.43*push;
    s.chestYaw+=side*(.37*load-.24*push);
  } else if (motif === drawCut) {
    s.depth+=.18*load; s.hipYaw+=side*(.46*load-.53*push);
    s.chestYaw+=side*(.28*load-.44*after); s.ribBank-=side*.23*push;
  } else if (motif === lift) {
    s.depth+=.23*load; s.pitch+=.27*load-.26*push;
    s.footLift+=side*.44*push; s.airKnee+=airborne*.38*push;
  } else if (motif === hammer) {
    s.pitch+=-.29*load+.40*(push+.68*after);
    s.depth+=.19*(push+after); s.footLift+=side*.39*load;
    s.ribPitch+=.16*after;
  } else if (motif === recoilCut) {
    s.drive-=.24*(push+.7*after); s.pitch-=.34*push;
    s.stride-=side*.36*push; s.footLift-=side*.27*after;
  } else if (motif === pincer) {
    s.chestYaw+=side*(.47*load-.57*push); s.depth+=.15*push;
    s.ribBank+=side*(.22*load-.29*after);
  } else if (motif === lash) {
    s.elbow=smooth((frame-start*.24)/(start*.70));
    s.chestYaw+=side*(.52*load-.63*push); s.ribBank-=side*.28*after;
  } else if (motif === shoulder) {
    s.depth+=.20*(load+push); s.bank+=side*.34*push;
    s.pitch+=.39*push; s.drive+=.20*push;
  } else if (motif === glide) {
    s.bank-=side*(.22*load-.40*push); s.shift+=side*.16*push;
    s.footLift-=side*.37*(push+.35*after);
  }
  if (score.flourish === "crossDraw") {
    s.clavicle += .23*(push-load);
    s.chestYaw += side*.27*(after-load);
    if (motif===thrustLine) {
      s.depth+=.25*(load+push); s.pitch+=.35*push;
      s.rightContact=s.leftContact=.86*push;
    } else if (motif===lift) {
      s.depth+=.38*load; s.airKnee+=.60*after;
      s.spinYaw=-.82*Math.sin(Math.PI*smooth(age/active));
    } else {
      s.ribBank+=side*.38*(load-after);
      const cross=Math.sin(Math.PI*exit)*w;
      s.rightContact=(m.meleeBranch==="finish" ? .82 : .78)*push;
      s.leftContact=m.meleeBranch==="finish" ? .82*push : .80*cross;
    }
  } else if (score.flourish==="corkscrew") {
    const tilt=Math.sin(Math.PI*smooth((frame-start*.25)/(start*.75+active*.85)))*w;
    s.bank+=side*(.19+1.07*airborne)*tilt;
    s.airKnee+=airborne*.61*tilt;
    s.ribPitch+=.19*tilt;
  } else if (score.flourish==="crossStep") {
    s.width-=.40*Math.sin(Math.PI*strike);
    s.stride+=side*.34*(push-after); s.exchange+=.29*exit;
  } else if (score.flourish==="offbeat") {
    const rock=Math.sin(2*Math.PI*smooth((age+start*.52)/(start*.52+active)))*w;
    s.shift+=.13*rock; s.ribBank-=.27*rock; s.footLift+=.27*rock;
  }
}
