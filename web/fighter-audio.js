// A split screen shares one pair of speakers. Use the closest active camera so a
// nearby event stays audible on either half, and play each world event once.
export function earMix(point, listeners, pilotPositions) {
  let best=Infinity, pan=0;
  for (let i=0;i<listeners.length;i++) {
    const camera=listeners[i];
    if (!camera || !point) continue;
    const dx=point.x-camera.position.x, dy=point.y-camera.position.y, dz=point.z-camera.position.z;
    const eyeDistance=Math.hypot(dx,dy,dz), pilot=pilotPositions?.[i];
    // Speech range is measured from the player. Stereo follows that seat's displayed view.
    const distance=pilot ? Math.hypot(point.x-pilot.x,point.y-pilot.y,point.z-pilot.z) : eyeDistance;
    if (distance>=best) continue;
    best=distance;
    const right=camera.matrixWorld.elements;
    const side=dx*right[0]+dy*right[1]+dz*right[2];
    pan=pilotPositions ? Math.max(-.85,Math.min(.85,1.65*side/Math.max(1,eyeDistance))) :
      Math.max(-.7,Math.min(.7,side/Math.max(5,eyeDistance)));
  }
  const distance=best===Infinity ? 0 : best;
  const level=pilotPositions ? .56/(1+(distance/10)**2) : 1/(1+Math.max(0,distance-5)/14);
  return {pan,distance,level};
}
export function moonEffect(e) {
  if (e.type==="moonTurn") return "pass";
  if (e.type==="wardImpact") return "shield_hit";
  if (e.type==="fire") return e.move.move_id==="charge_shot" ? "twin_throw" : "claw_throw";
  if (e.type!=="active") return null;
  if (e.move.variant==="moonPass") return "vault";
  if (e.move.move_id==="sub_shot") return "shield_open";
  if (e.move.move_id==="special_shot") return "vault";
  if (e.move.move_id.startsWith("melee") || e.move.move_id==="special_melee")
    return e.move.variant==="moonFinish" || e.move.move_id==="melee_3" ? "scissors" : "pass";
  return null;
}

// One callout at move release, even for detached weapons or a simultaneous volley.
export function fighterLine(e) {
  const a = e.a, m = e.move;
  if (e.type === "hit" && a.hp > 0 && a.hp <= .3 * a.def.hp_max && e.kind !== "knockdown") return "pinch";
  if (e.type === "hit") return a.hp ? e.kind === "knockdown" ? "down" : "hurt" : null;
  if (e.type === "intervalGuard" || e.type === "counter" || e.type === "wardImpact" || e.type === "shieldBlock") return "block";
  const situation = { lowCost:"pinch", awakenReady:"awaken_ready", killConfirm:"kill", allyDown:"ally_down" }[e.type];
  if (situation) return situation;
  if (["select","victory","defeat","sortie","ko","respawn","awaken","ultimate"].includes(e.type)) return e.type;
  if (e.type !== "moveRelease" || m.ultimateName || m.variant==="nightfallCut") return null;
  if (m.variant==="sailWhip") return "melee";
  if (m.variant==="harmonica" || m.variant==="harmonicaRush") return "main_shot";
  if (m.audioForm === "mecha_s_mecha") {
    const line = {main_shot:"mecha_main",charge_shot:"mecha_charge",special_shot:"mecha_special",sub_shot:"revert"}[m.move_id];
    if (line) return line;
  }
  if (m.variant === "moonReturn" || m.variant === "moonFinish") return m.variant;
  if (m.meleeBranch === "finish" || m.chainStep === 1) return m.meleeBranch;
  if (m.chainStep > 1) return m.meleePose || "melee_2";
  return m.meleeBranch || m.move_id;
}

const variants = {
  main_shot:["main_shot","main_shot_2"], hurt:["hurt","hurt_2"], down:["down","down_2"],
};
const fallback = {
  select:"sortie", victory:"sortie", defeat:"down", pinch:"hurt", awaken_ready:"awaken",
  kill:"main_shot", ally_down:"down",
};
export function fighterLineCandidates(e) {
  const line = fighterLine(e);
  if (e.move?.chainStep === 1 && e.move.meleeBranch && e.type === "moveRelease" && line) return [line, "melee_alt"];
  return candidatesForLine(line);
}
export function candidatesForLine(line) {
  if (!line) return [];
  if (fallback[line]) return [line, ...(variants[fallback[line]] || [fallback[line]])];
  if (line === "melee") return [line, "melee_alt"];
  return variants[line] || [line];
}
export function availableLines(candidates, index) {
  const [first] = candidates;
  if (fallback[first] && index["vo_"+first]) return [first];
  return candidates.filter(key => index["vo_"+key]);
}
export function linePriority(cue) {
  if (cue === "ko") return 6;
  if (cue === "ultimate") return 5;
  if (["victory","defeat","select","awaken","respawn","sortie"].includes(cue)) return 4;
  if (cue === "down_2" || cue === "down" || cue === "finish" || cue === "moonFinish" || cue === "melee_3") return 3;
  if (["hurt","block","main_shot","mecha_main","melee","melee_2"].includes(cue)) return 1;
  return 2;
}

export function shotTake(m, index) {
  if (m.projectile_visual_style === "thunder_wave") return "fx_thunder";
  if ((m.move_id === "charge_shot" || m.move_id === "special_shot" ||
       m.variant === "twinRail" || m.variant === "vsbrPair" || m.variant === "harmonicaRush") && index.fx_heavy) return "fx_heavy";
  return "fx_shot";
}
