// Presentation is selected per damaging stage. Movement, damage and hitstop
// continue to come from combat resolution, including combo-dependent knockdowns.
import {contactStroke} from "./impact-timing.js";
import {contactMove} from "./move-style.js";

// Zoom is the peak fractional magnification of the authored attack track.
// receive scales the victim's existing short, collision-clipped camera impulse.
// travel is the peak visual displacement in metres at confirmed contact.
function profile(label, frames, zoom, receive, fan, travel) {
  return {label, frames, zoom, receive, fan, travel};
}
export const impactProfiles={
  shot:profile("点射",4,.009,.68,1.45,.054),
  drive:profile("贯穿重射",6,.041,1.05,.46,.16),
  beam:profile("连续照射",5,.019,.55,.40,.055),
  blast:profile("爆炸",8,.065,1.24,Math.PI,.235),
  pulse:profile("力场脉冲",6,.029,.74,Math.PI,.155),
  jab:profile("轻拳／钝击",4,.023,.82,1.45,.105),
  cut:profile("轻斩",4,.021,.80,.83,.115),
  thrust:profile("突刺",5,.036,.93,.32,.16),
  heavy:profile("重斩",8,.053,1.10,1.05,.215),
  smash:profile("重拳／重钝击",8,.059,1.13,1.72,.23),
  slam:profile("下砸",8,.067,1.17,1.46,.19),
};
const fields=new Set(["cafeStage","blackSun","meridianWell","resonanceDome","meridianRecoil","pressure"]);
const remoteBlades=new Set(["orbitCut","horizon","horizonVertical","satelliteCut"]);
const explosiveShots=new Set(["rose_rocket","rose_missile"]);
export function hotShell(m) {
  return explosiveShots.has(m?.projectile_visual_style);
}

// The catalogue can ask about a cast before it has fired. Live hits always
// supply delivery, including a beam's tick, a trap's burst or a remote blade.
export function authoredDelivery(m) {
  if (m.variant==="courtWard") return "shot"; // the ward returns a ray to the source
  if (m.counter_riposte_damage) return "counter";
  if (m.is_beam || m.variant==="bindArray") return "beam";
  if (m.places_trap || m.frostDecoy) return "trap";
  if (m.elementField) return "field";
  if (fields.has(m.variant) || (!m.damage && m.shockwave_at && m.shockwave_damage)) return "wave";
  if (!m.damage && !m.funnel_shot_damage) return "none";
  if (remoteBlades.has(m.variant) || contactMove(m)) return "contact";
  return "shot";
}
export function impactProfileFor(m={},delivery=authoredDelivery(m),rig="",armour=false) {
  if (delivery==="none") return null;
  if (m.element) {
    if (delivery==="wave" && m.shockwave_at==="impact") return "blast";
    if (delivery==="field" || delivery==="wave") return "pulse";
    if (delivery==="contact" && m.element==="pyro") return "thrust";
    if (delivery==="shot" && (m.burst_count>1 || m.move_id==="main_shot")) return "shot";
    if (delivery==="shot" && ["geo","cryo","electro"].includes(m.element)) return "drive";
  }
  if (Object.hasOwn(impactProfiles,m.impactProfile)) return m.impactProfile;
  if (delivery==="counter") return "heavy";
  if (delivery==="contact") {
    if(m.variant==="twinRush") return m.rushFinish ? "thrust" : m.rushClimax ? "heavy" : "cut";
    const stroke=contactStroke(m);
    if (stroke==="slam" || m.variant==="vaultCut" || m.variant==="crimsonDive") return "slam";
    if (stroke==="thrust" || m.variant==="starLungeRiposte") return "thrust";
    const blunt=rig==="meridian" || rig==="caster_a" || rig==="suzune" || (rig==="mecha_s" && armour) ||
      m.variant==="artsPalm" || m.variant==="artsPush" || m.variant==="meteorKick";
    if (stroke==="heavy" || m.variant==="flameRush" || m.variant==="meteorKick") return blunt ? "smash" : "heavy";
    return blunt ? "jab" : "cut";
  }
  if (hotShell(m) || m.blast_ticks) return "blast";
  if (delivery==="beam") return m.variant==="giltRay" ? "drive" : "beam";
  if (delivery==="wave" || delivery==="field" || delivery==="trap" || delivery==="frostDecoy") return "pulse";
  if (m.sniperSight || m.supportShot || m.variant==="mirrorReturn" || m.variant==="courtWard" ||
      m.launch_speed || m.down_value>=100 ||
      (!m.funnel_count && (m.move_id==="charge_shot" || m.damage>=110))) return "drive";
  return "shot";
}

// Read the resolved velocity: a rifle's third hit can knock down, an ice shot
// can freeze horizontally, and a rocket can detonate on an already airborne foe.
export function hitResponse(m,kind,victim) {
  if (kind==="armor") return "armor";
  if (kind==="knockdown") {
    const v=victim?.vel;
    return v && v.y>Math.hypot(v.x,v.z) ? "launch" : "blowaway";
  }
  if (m?.launch_speed>0 && victim?.vel?.y>0 && !victim.ground) return "launch";
  if (m?.applies_freeze) return "freeze";
  if (m?.applies_stun_ticks) return "stun";
  return "stagger";
}
