// Simulation ticks at 60 Hz. Volley spacing, travel and the time until the
// next legal input are separate clocks.
import { burstDelay, contactMove } from "./move-style.js";

export const SORTIE_READY_TICKS = 36;

const seen = new WeakSet();
const sniperLead = {roseSnipe:12, guardSnipe:8, vsbrPair:8, zoomLauncher:9, twinRail:8};
const utility = new Set(["courtWard","crescentGuard","pressure","veil","roseForm"]);
const clamp = (v,min,max) => Math.max(min,Math.min(v,max));
// Frames gained on a neutral opener. Forward and side entries gain at most
// two; a retreating counter or a confirmed combo stage keeps its own timing.
const meleeOpenerLead = {rin:3, dual_k:2, yura:2, knight_x:2, polearm_z:2, sylvie:1};

function category(m) {
  if (m.ultimateName) return "ultimate";
  if (m.move_id==="main_shot") {
    if (m.variant==="relay") return "limbRelay";
    if (m.is_beam) return "shortBeam";
    if (m.projectile_visual_style==="vulcan_round") return "vulcan";
    return m.burst_count>1 ? "burst" : "rifle";
  }
  if (m.meleeBranch) return m.nextMelee ? "branch" : "finisher";
  if (m.move_id==="melee_3") return "finisher";
  if (m.move_id==="melee" || m.move_id==="melee_2") return "melee";
  if (m.is_beam) return "gerobi";
  if (m.counter_stun_ticks || m.funnel_orbit_guard || m.cloak_ticks || m.triggers_mecha_form_toggle ||
      utility.has(m.variant)) return "defense";
  if (m.directional_dash || contactMove(m)) return "technique";
  if (m.funnel_count || m.places_trap) return "deploy";
  return m.move_id==="charge_shot" ? "charged" : "powerShot";
}

// Movement, hitboxes and weapon animation events are authored together for
// these techniques. Keep their tested travel and follow-through clocks.
const techniqueFrames={
  meridianPoint:[7,36],
  vaultCut:[6,27], flameRush:[17,27], reverseIai:[9,23], meteorKick:[20,35],
  frostSlideCut:[6,26], frostFanVault:[5,24], dragonVaultSlam:[8,37],
  wingCrossBlitz:[10,28], powerSlideStrum:[9,28], starLungeRiposte:[10,28],
  crimsonDive:[12,34], crimsonStep:[5,20], runicSwordSalvo:[8,35],
  orbitBlades:[16,26], twinKunai:[17,32], dragonSweep:[27,44],
  horizon:[24,41], horizonVertical:[22,39], crystalLances:[16,37], frostOrbit:[7,27],
  roseWhipVortex:[9,25], astralSweep:[10,34], mepe:[10,24],
};

// Retiming the distance as well as its contact beat keeps the hitbox on the
// moving fighter. Confirmed combo stages have their own victim choreography.
function paceTravel(m) {
  if (m.teleport_strike && !m.travel?.approach) {
    // The attack lands at arrival. Count the approach as part of its startup.
    const travel=m.ultimateName ? null : m.travel;
    m.blinkTravelTicks=travel?.blinkTravelTicks ?? 28;
    const windup=travel?.windupTicks ?? Math.max(10,m.startup_ticks-5);
    m.startup_ticks=windup+m.blinkTravelTicks;
    return;
  }
  if (m.variant==="moonPass") return;
  const regular=m.move_id.startsWith("melee") && !m.ultimateName;
  if (m.ultimateName && m.meleeBranch && m.travel?.exit>0) {
    // Cut past the shoulder. Passing through the lock point would reverse its
    // bearing even at walking speed when the two centres coincide.
    m.travel={...m.travel,exitOffset:Math.sign(m.travel.arc || 1)*.65};
  }
  const previous=m.active_ticks;
  const range=m.dash_distance_m && m.directional_dash ? m.dash_distance_m :
    m.travel?.limit || (regular && Math.abs(m.travel?.distance || 0)) || (m.rush_speed_mps && Math.min(m.rush_distance_m,m.rush_speed_mps*previous/60));
  if (!(range>0)) return;
  const ticks=Math.max(previous,Math.ceil(range/(m.variant==="meteorKick" ? .80 : regular ? .55 : .53)));
  if (ticks===previous) return;
  if (m.impactTick) m.impactTick=Math.round(m.impactTick*ticks/previous);
  if (m.travel?.riseTicks) m.travel={...m.travel,riseTicks:Math.round(m.travel.riseTicks*ticks/previous)};
  if (m.rush_speed_mps) m.rush_speed_mps*=previous/ticks;
  m.active_ticks=ticks;
}

function paceWeapons(m,type) {
  if (m.ultimateName || m.move_id==="main_shot" || m.move_id.startsWith("melee")) return;
  const escape=m.directional_dash && !m.dash_multi_hit && !m.whipSweepDeg;
  // A planted counter, timed impact or deployed volume already has a separate
  // first-hit clock. Keep its tell paired with the actual attack beat.
  const immediateRush=m.stop_on_contact || m.dash_multi_hit;
  if (immediateRush && !escape && !m.shield_radius_m && !m.teleport_strike &&
      !(m.impactTick>0) && m.variant!=="vaultCut") {
    const quickEntry=m.move_id==="special_melee" && !m.super_armor_end_tick && !m.invincible_end_tick;
    m.startup_ticks=quickEntry ? Math.min(10,m.startup_ticks) : Math.max(17,m.startup_ticks);
  }
  if (m.variant==="pressure") m.startup_ticks=Math.max(17,m.startup_ticks);
  if ((type==="powerShot" || (type==="charged" && !m.pacedStartup)) && m.damage>0 && !m.funnel_count &&
      !m.directional_dash && !m.field_radius_m && !m.dome_radius_m && m.variant!=="pickDuet")
    m.startup_ticks=Math.max(16,m.startup_ticks);
  if (m.burst_count>1 && m.burst_interval_ticks>0 && m.burst_interval_ticks<4) {
    m.burst_interval_ticks++;
    m.active_ticks=Math.max(m.active_ticks,burstDelay(m,m.burst_count-1)+1);
  }
  if (m.is_beam && m.beam_tick_interval<4) m.beam_tick_interval=4;
  // Two-stock offensive guns can still fire their second round on demand.
  // Space out back-to-back shots and the return of sustained magazine pressure.
  if (type==="powerShot" && m.ammo_max===2) {
    m.cooldown_ticks+=8;
    m.ammo_recover_ticks=Math.ceil(m.ammo_recover_ticks*112/100);
  }
}

function retime(m,ultimateOpener,timing,openerLead) {
  const s=m.startup_ticks, a=m.active_ticks, r=m.recovery_ticks;
  const type=m.paceClass=category(m);
  if (m.authoredTiming) return;
  // Bind durations are measured from each successful application. Multi-hit
  // weapons keep their existing rules for which hit can apply the bind.
  for (const key of ["applies_stun_ticks","counter_stun_ticks","entry_stun_ticks"])
    if (m[key]>0) m[key]+=4;
  switch(type) {
    case "rifle":
      // BD changes the next round's flight time, especially when retreating.
      // Allow a three-shot confirm through two on-time cancels.
      m.hitstun_ticks_override=Math.max(m.hitstun_ticks_override || 0,41);
      // Move six ticks from the draw into the follow-through. A BD can cut
      // that follow-through, while standing fire keeps its full firing cycle.
      m.startup_ticks=clamp(s+1,7,10); m.active_ticks=4; m.recovery_ticks=33+Math.min(4,Math.floor(r/6));
      // The physical spear must finish extending through the projectile's flight.
      if(m.projectile_visual_style==="dragon_lance_bolt"){m.active_ticks=12;m.recovery_ticks-=8;}
      m.cooldown_ticks=15; break;
    case "burst":
      m.hitstun_ticks_override=Math.max(m.hitstun_ticks_override || 0,41);
      m.startup_ticks=10; m.active_ticks=Math.max(5,burstDelay(m,m.burst_count-1)+2);
      m.recovery_ticks=30; m.cooldown_ticks=15; break;
    case "vulcan":
      m.hitstun_ticks_override=Math.max(m.hitstun_ticks_override || 0,41);
      m.startup_ticks=11; m.active_ticks=burstDelay(m,m.burst_count-1)+1;
      m.recovery_ticks=20; m.cooldown_ticks=15; break;
    case "limbRelay":
      // At the edge of red lock the third pair must dock and cross the retreat gap.
      m.hitstun_ticks_override=Math.max(m.hitstun_ticks_override || 0,46);
      m.startup_ticks=10; m.active_ticks=5; m.recovery_ticks=32; m.cooldown_ticks=15; break;
    case "shortBeam":
      m.startup_ticks=17; m.active_ticks=a; m.recovery_ticks=15; m.cooldown_ticks=15; break;
    case "melee":
      m.startup_ticks=m.move_id==="melee" ? clamp(s+4,17,18)-openerLead : clamp(s+3,12,17);
      m.recovery_ticks=clamp(r+3,20,34); break;
    case "finisher":
      m.startup_ticks=clamp(s+5,13,24); m.recovery_ticks=Math.max(26,r+4); break;
    case "branch":
      m.startup_ticks=Math.max(8,s+4); m.recovery_ticks=r+2; break;
    case "charged":
      // Charge time has already elapsed at release. Heavier rounds still
      // take longer to fire, without making the player charge a second time.
      m.startup_ticks=s<=16 ? Math.max(14,s+2) : Math.min(22,18+Math.round((s-16)/3));
      m.recovery_ticks=Math.max(r,25); break;
    case "gerobi":
      m.startup_ticks=clamp(s+6,20,45); m.recovery_ticks=Math.max(r+5,26); break;
    case "powerShot":
      m.startup_ticks=Math.max(m.move_id.endsWith("_shot") && !m.variant && m.damage>0 ? 13 : 7,s+2);
      m.recovery_ticks=Math.max(21,r+3); break;
    case "deploy":
      m.startup_ticks=Math.max(8,s+2); m.recovery_ticks=Math.max(19,r+2); break;
    case "defense":
      m.startup_ticks=Math.min(9,s); m.recovery_ticks=r+2; break;
    case "technique":
      m.startup_ticks=m.directional_dash ? s : s+2; m.recovery_ticks=r+3; break;
    // Cinematic stages keep their choreographed action clock.
  }
  if (!m.ultimateName && techniqueFrames[m.variant])
    [m.startup_ticks,m.recovery_ticks]=techniqueFrames[m.variant];
  if (!m.ultimateName && m.pacedStartup) m.startup_ticks=m.pacedStartup;
  // Give a fresh approach a readable wind-up. Confirmed follow-ups keep their
  // own choreography and do not pay for the opening tell a second time.
  if (!m.ultimateName && m.chainStep===1) {
    const retreat=m.meleeBranch==="back";
    m.startup_ticks=Math.max(retreat ? 12 : 16,m.startup_ticks) - (retreat ? 0 : Math.min(2,openerLead));
  }
  paceWeapons(m,type);
  paceTravel(m);
  const override=!m.ultimateName && !m.meleeBranch && timing?.[m.variant || m.move_id];
  if (override) [m.startup_ticks,m.recovery_ticks]=override;
  if (m.shield_radius_m && !m.wardPulse && ["crescentGuard","phantomBash","saberSpin"].includes(m.variant)) {
    // Raise the shield on its original beat. Brace before starting the
    // damaging run, so an opponent in contact has time to step aside.
    m.guardWindup=Math.max(0,17-m.startup_ticks);
    m.active_ticks+=m.guardWindup;
  }
  if (ultimateOpener && m.ultimateName && !m.guardWindup && m.variant!=="resonanceDome")
    m.startup_ticks=Math.max(18,m.startup_ticks);
  if(m.is_beam && Math.abs(m.beam_sweep_deg)>90) {
    // The wide fan must still be crossing centre when the front reaches midrange.
    const extra=Math.max(0,30-m.active_ticks);
    m.active_ticks+=extra;
    m.recovery_ticks-=Math.min(extra,m.recovery_ticks-1);
  }
  const startup=m.startup_ticks, active=m.active_ticks, recovery=m.recovery_ticks;
  const total=startup+active+recovery;
  function frame(t) {
    if(t<=s) return Math.round(t*startup/Math.max(1,s));
    if(t<=s+a) return startup+Math.round((t-s)*active/Math.max(1,a));
    return startup+active+Math.round((t-s-a)*recovery/Math.max(1,r));
  }
  if(m.cancel_window_end>0) {
    // A BR or burst finishes its payload before the weapon-to-weapon link.
    // A sustained beam, travel skill or guard may be cut after commitment.
    const settle=m.move_id==="main_shot" && type!=="shortBeam" ? Math.max(5,active) :
      m.move_id==="melee" || m.move_id==="melee_2" ? Math.min(6,Math.max(4,active)) : 4;
    const first=startup+Math.max(settle,m.impactTick||0);
    m.cancel_window_start=clamp(m.move_id==="main_shot" ? first : Math.max(first,frame(m.cancel_window_start)),startup+1,total-1);
    m.cancel_window_end=clamp(frame(m.cancel_window_end),m.cancel_window_start+1,total);
  }
  for(const key of ["super_armor_start_tick","super_armor_end_tick","invincible_start_tick","invincible_end_tick"])
    if(m[key]>0 && type!=="defense" && !(m.directional_dash && !m.dash_multi_hit)) m[key]=frame(m[key]);
  const horizonCut=m.variant==="horizon" || m.variant==="horizonVertical";
  if (horizonCut && !m.ultimateName) {
    m.super_armor_start_tick=0;
    m.super_armor_end_tick=startup+active-1;
  }
  if(m.weapon_frame_events?.length)
    m.weapon_frame_events=m.weapon_frame_events.map(e=>({...e,tick:frame(e.tick)}));
  if(contactMove(m) || horizonCut || ["meteorKick","flameRush","vaultCut"].includes(m.variant)) {
    // Spend the opening tell setting the feet. Extra wind-up time must not
    // extend the distance a neutral opener can chase before the first swing.
    if (type==="melee" && m.move_id==="melee") m.lungeDelayTicks=startup-clamp(s,13,14);
    m.melee_lunge_speed=(m.melee_lunge_speed||26)*.88;
    if(m.rush_distance_m && m.rush_speed_mps) m.rush_speed_mps*=.90;
  }
}

export function applyCombatPacing(kit,ultimate,timing,rig) {
  const openerLead=meleeOpenerLead[rig] ?? 0;
  function visit(m,ultimateOpener=false) {
    if(!m || seen.has(m)) return;
    seen.add(m);retime(m,ultimateOpener,timing,openerLead);
    if(Object.hasOwn(sniperLead,m.variant)) {
      m.sniperSight=true;
      m.startup_ticks=Math.max(16,m.startup_ticks);
      m.aim_commit_tick=m.startup_ticks-sniperLead[m.variant];
      m.homing_turn_rate_rad_per_sec=m.homing_pitch_rate_rad_per_sec=0;
    }
    if(m.is_beam) {
      m.beam_extend_mps ??= m.variant==="fullSpectrum" ? 144 : m.beam_radius_m>=2 ? 120 : 138;
      if(m.beam_tracks_target && m.variant!=="fullSpectrum") m.beam_track_ticks ??= 4;
      if(m.beam_tracks_target || m.beam_converge) m.aim_commit_tick ??= Math.max(0,m.startup_ticks-4);
    }
    if(m.variant==="bindArray" || m.variant==="satellites") m.beam_extend_mps ??= 168;
    for(const next of [m.branch,...(m.extraBranches??[]),...Object.values(m.branches??{}),
      m.followup,m.nextMelee,m.onHitRush,m.nextStage]) visit(next);
    if(m.nextMelee) supportLinks(m,[m.nextMelee]);
  }
  function supportLinks(m,next) {
    const windup=Math.max(0,...next.filter(Boolean).map(n=>{
      // After release a travelling blade still needs to reach the hurtbox.
      const approach=n.travel?.limit>0 ? Math.ceil(n.active_ticks*.60) : 0;
      // Allow the close-range pivot and landing settle on a confirmed pass.
      const settle=approach ? 9 : 2;
      return n.startup_ticks+Math.max(n.impactTick||0,approach)+settle;
    }));
    m.hitstun_ticks_override=Math.max(m.hitstun_ticks_override||0,
      m.cancel_window_start-m.startup_ticks+windup);
  }
  for(const m of Object.values(kit)) visit(m);
  visit(ultimate,true);
  const main=kit.main_shot;
  // Amiya’s support buff and ordinary shot each use their own route
  // commitment. The longer one must not close the other input window.
  if (main?.cancel_window_end && main.variant!=="artsNeedle") {
    const followups=[kit.sub_shot,kit.special_shot].filter(m=>m && main.cancel_routes?.includes(m.move_id));
    for (const follow of followups)
      main.cancel_window_start=Math.max(main.cancel_window_start,main.startup_ticks+20-follow.startup_ticks);
  }
  for(const [m,next] of [[kit.melee,kit.melee_2],[kit.melee_2,kit.melee_3]])
    if(m && next) supportLinks(m,[next,...Object.values(kit.melee.branches??{})]);
}
