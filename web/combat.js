import {chordActions,chordWindow,consumesMain,prepareChord} from "./combo-chords.js";
import {ArenaTerrain} from "./arena-terrain.js";
import {hitResponse,impactProfileFor} from "./impact-profiles.js";
import {trackLevelFlight, carryLevelShot, releaseLevelShot, applyLevelFlight} from "./level-flight.js";
import { balanceWeapon, comboDamage, MIN_COMBO_RATE, COMBO_RESET_TICKS } from "./damage-balance.js";
import {freezeChimeraRay,zoomFinish} from "./weapons.js";
// Fixed 60 Hz match simulation. Inputs are frame snapshots, graphics consume events.
import {
  collectMovement, switchMovementBearing, rotateLockDirection, airRecover,
  startMovement,
  advanceMovement,
  landingRecovery,
  resetMovement,
  movingState,
  mayAttack,
  stepToAttackTicks,
  afterAttackInput,
  turnToward,
  signedHeading,
  jogStride,
  plantsFeet,
  frostSprinting,
} from "./locomotion.js";
// Older authoring tools supply just the roster and defaults. The standalone room host
// always supplies the stages from its release snapshot and has no authoring assets.
const arenas = globalThis.process?.argv?.includes("--release") ? undefined : (await import("./arena-layouts.js")).arenas;
import { keepInsideArena } from "./arena-collision.js";
import {preparePalmRoutes, freshArts, amiyaCast, canUseArts, spendArts, absorbEmotion, artsSupport} from "./amiya.js";
import { contactMove } from "./move-style.js";
import { DOWN_LIMIT, prepareRanged, burstLink, shotLinkPace, canChargeCancel } from "./ranged-rules.js";
import { prepareSkill, selectSkill, advanceSkillTravel } from "./skill-travel.js";
import { Line3, Vector3 } from "three";
import { dispatch, advanceWeapons, advanceBlink, pulse, splashVisible, fireVsbr } from "./weapons.js";
import { openingSkillCall } from "./skill-calls.js";
import { sonicConeTouches, suzuneDefinition, distractedRange, dispiritedDamage } from "./suzune.js";
import { melodyDefinition } from "./melody.js";
import { eleanorDefinition } from "./eleanor.js";
import {sylvieDefinition,sylvieTiming,sailWeapons,fullSailKit,aegisFaces} from "./sylvie.js";
import {meridianDefinition, intervalBlocks} from "./meridian.js";
import { noelDefinition } from "./noel.js";
import { advanceRushClones, summonRushClones } from "./noel-rush.js";
import { yuraDefinition, prepareMoonPass, advanceMoonFlight, moonThrustTick } from "./yura.js";
import { rinDefinition, sayaSeatFrame } from "./rin.js";
import { wardBlocksHit, wardRiposteReady } from "./court-magic.js";
import {duelingBlade,resolveBladePairs} from "./blade-contact.js";
import {appendPrimaryTaps,consumePrimaryTap,discardPrimarySeries,preparePrimaryTap,primarySeriesKey} from "./primary-taps.js";
import { openShieldCounter,blockWithShield, SHIELD_BLOCK, SHIELD_MIN } from "./shield.js";
import { chloeDefinition, relayPair, needsDockedParts } from "./chloe.js";
import { prepareLily, whipTouches } from "./lily.js";
import { advanceTwinRush, releaseTwinRush, twistImpact } from "./kaiden-rush.js";
import { prepareMeleeBranches, meleeBearing, meleeDirection, branchDistance, advanceMeleeSidestep } from "./melee-branches.js";
import { bladeBeat,contactStroke,impactClass, groundedHitstun, impacts, torsoDrop, canAirRecover } from "./impact-timing.js";
import { applyCombatPacing } from "./combat-pacing.js";
import { weaponResources } from "./weapon-resources.js";
import {BurstInput} from "./burst-input.js";
import { BURST_STOP_TICKS, ESCAPE_GUARD_TICKS, ESCAPE_RADIUS, gainAwakening, makeAwakeningSkill } from "./awakening.js";
export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const isMelee = contactMove;
export const lockRange = (m, a) =>
  artsSupport(a) ? Infinity : (m.red_lock_range_m ||
    {
      main_shot: 35,
      charge_shot: 42,
      sub_shot: 32,
      special_shot: 46,
      special_melee: 20,
    }[m.move_id] ||
    18) * (a.awake ? 1.15 : 1) * (a.distracted ? distractedRange : 1);
export const CHARGE_TICKS = 60;
// Either rear diagonal is a mobile firing direction. The last 35 degrees
// on each side of straight back still require a planted turn.
const firingArcCos = Math.cos(145 * Math.PI / 180);
const precisionArcCos = Math.cos(110 * Math.PI / 180);
const rangedInputs = new Set(["main_shot", "sub_shot", "special_shot"]);
export const WAKE_GUARD_FRAMES = 72;
export const yellowLock = (a) => !!(a.down || a.wake || a.spawnGuard || a.escapeGuard || a.cloak || (a.move?.chimeraCast && a.frame<=a.move.startup_ticks));
// Timed lock breaks and move-bound protection suppress guidance, not contact.
export const lockBroken = target => !!(target.broken || target.move?.sustainedLockBreak);
const targetable = (a,b) => !!b && a.lock && !b.dead && !yellowLock(b) && !lockBroken(b);
export function canAimAt(a, b, m, origin = a.pos) {
  if (!targetable(a,b)) return false;
  // Only the committed attack inherits range. Search and detached emitters
  // still evaluate their own target and origin.
  if (a.savedRedLock != null && a.move === m && a.castOpponent === b && origin === a.pos)
    return a.savedRedLock && a.castEpoch === b.trackEpoch;
  return origin.distanceTo(b.pos) <= lockRange(m, a);
}
export function redReticle(a, b) {
  if (!targetable(a,b)) return false;
  const m = a.move;
  const cast = a.castOpponent?.slot === b.slot ? m : null;
  const firingAtTarget = cast && (m.move_id.endsWith("_shot") || m.faceLockOnCast);
  // The ring reports the newly exposed target. Shots already committed to a yellow
  // lock keep their original bearing. A later Step still breaks the current lock.
  const recovered = b.wakeEndEpoch === b.trackEpoch && a.castEpoch < b.wakeEndEpoch;
  if (firingAtTarget && !recovered && (a.castYellow || a.castEpoch !== b.trackEpoch)) return false;
  const useMoveRange = firingAtTarget || cast?.travel?.directionalBlink || cast?.wingArray ||
    cast?.variant === "roseSnipe" || cast?.variant === "meteorKick";
  return a.pos.distanceTo(b.pos) <= lockRange(useMoveRange ? m : a.kit.main_shot, a);
}
const hurt = (a) => !!(a.stun || a.down || a.dead || !a.hp);
function canAwaken(a) {
  if (a.hp <= 0 || a.dead || a.spawnGuard || a.awake) return false;
  const escaping = a.stun || a.down || (a.stop && a.flash);
  const fraction = escaping && a.def.awaken_type !== "extend" ? 1 : .5;
  return a.aw >= a.def.awaken_max * fraction;
}
const inWindow = (n, start, end) => end > 0 && n >= start && n <= end;
// Key competition callsigns by fighter ID so imported kits and saved rosters share the same names.
const callsigns = {
  polearm_z: "Queyue · 却月",
  pyro_f: "Yukishiro · 雪代",
  dual_k: "Volta · 沃尔塔",
  knight_x: "Mareel · 玛瑞尔",
  chloe: "DeepSeek · 大肥鱼",
};
const preparedDefinitions = new WeakSet();
export function prepare(data, {legacyRoster = true} = {}) {
  data = {...data, defaults:{...data.defaults,damage_correction_floor_pct:MIN_COMBO_RATE}, roster:{...data.roster}};
  if (legacyRoster) {
    data.roster.chloe ??= chloeDefinition();
    data.roster.eleanor ??= eleanorDefinition();
    data.roster.melody ??= melodyDefinition();
    data.roster.rin ??= rinDefinition();
    data.roster.suzune ??= suzuneDefinition();
    data.roster.yura ??= yuraDefinition();
    data.roster.noel ??= noelDefinition();
    data.roster.sylvie ??= sylvieDefinition();
    data.roster.meridian ??= meridianDefinition();
  }
  for (const [id, source] of Object.entries(data.roster)) {
    if (preparedDefinitions.has(source)) continue;
    const def = data.roster[id] = {...source, moves:{...source.moves}, mecha:{...source.mecha}};
    if (callsigns[id]) def.display_name = callsigns[id];
    if (def.character_id === "mecha_s") prepareLily(def);
    for (const kit of [def.moves, def.mecha]) {
      const rig = def.has_mecha_form
        ? (kit === def.mecha ? "mecha_s_mecha" : "mecha_s_human") : def.character_id;
      for (const key of Object.keys(kit)) {
        kit[key] = { ...data.defaults, ...kit[key], ...weaponResources[rig]?.[key] };
        // Imported kits give CS a magazine. In the web rules the held charge is its only resource.
        if (key === "charge_shot")
          Object.assign(kit[key], { ammo_max: 0, ammo_recover_ticks: 0, cooldown_ticks: 0 });
        if (def.has_mecha_form) kit[key].audioForm = kit === def.mecha ? rig : "mecha_s";
        if (rig==="ak_amiya") kit[key].authoredTiming=true;
        prepareSkill(kit[key],rig);
        for (const move of [kit[key], kit[key].branch, ...(kit[key].extraBranches ?? []), kit[key].followup])
          if (move) { prepareRanged(move,rig); balanceWeapon(move,rig); }
      }
      if (kit.special_melee?.onHitRush) balanceWeapon(kit.special_melee.onHitRush,rig);
      prepareMeleeBranches(kit, rig);
      if (rig==="ak_amiya" && kit.melee) preparePalmRoutes(kit);
      if (rig === "yura" && kit.special_melee) prepareMoonPass(kit);
      if (kit.melee) {
        const ultimate = makeAwakeningSkill(kit, rig);
        def[kit === def.mecha ? "mechaUltimate" : "ultimate"] = ultimate;
        if (rig==="sylvie") {
          const sail=sailWeapons(data.defaults,kit);
          applyCombatPacing({...kit,...sail},ultimate,sylvieTiming,rig);
          def.phantomKit=fullSailKit(kit,sail);
        } else applyCombatPacing(kit,ultimate,undefined,rig);
      }
    }
    preparedDefinitions.add(def);
  }
  return { ...data, stages: data.stages ?? arenas };
}
const shots = [
  "charge_shot",
  "main_shot",
  "sub_shot",
  "melee",
  "special_shot",
  "special_melee",
];
const idleWeapons = ["ultimate", ...shots];
function ammoKit(a) {
  return Object.fromEntries(
    Object.entries(a.kit).map(([k, m]) => [
      k,
      { n: m.ammo_max, cd: 0, reload: 0 },
    ]),
  );
}
export class Fighter {
  constructor(def, spawn, slot) {
    Object.assign(this, {
      def,
      slot,
      team: slot % 2,
      reserve: { cost: 6000 },
      spawn: v(...spawn),
      pos: v(...spawn),
      vel: v(),
      face: v(slot ? -1 : 1, 0, 0),
      launchDir: v(slot ? -1 : 1, 0, 0),
      castAxis: v(),
      riposteAt: -Infinity,
      travelSide: 1,
      approachDistance: 0,
      axis: v(),
      impulse: v(),
      hp: def.hp_max,
      respawnHp: def.hp_max,
      arts:def.character_id==="ak_amiya" ? freshArts() : null,
      boost: def.boost_max,
      aw: 0,
      awake: 0,
      escapeGuard: 0,
      ultimateUsed: false,
      dv: 0,
      rate: 100,
      combo: 0, comboDamage: 0,
      idle: 0,
      stop: 0,
      stun: 0,
      distracted: 0,
      dispirited: 0,
      frozen: 0,
      slow: 1,
      broken: 0,
      cloak: 0,
      partsAway: 0,
      nextDiagonal: 0,
      down: 0,
      downLandedAt: null,
      wake: 0,
      wakeEndEpoch: -1,
      spawnGuard: 0,
      syncTicks:0, intervalCooldown:0,
      mepeTicks: 0, phantomTicks: 0, sailRushReadyAt: 0, ember: null,
      dead: 0,
      land: 0,
      hot: false,
      form: 0,
      formCD: 0,
      frame: 0,
      move: null,
      moveSpent: false,
      canceledMove: null,
      canceledFrame: 0,
      ground: false,
      lock: true,
      charge: 0,
      chargeHeld: false,
      mobility: "free",
      levelFlight: null,
      motionFrame: 0,
      bdAttackReadyAt: 0,
      bdStepReadyAt: 0,
      trackEpoch: 0,
      castEpoch: 0,
      castRed: false,
      hasAimPoint: false,
      savedRedLock: null,
      routedShot: false,
      steerRate: 0,
      thrust: 0,
      bank: 0,
      pivotFrames: 0,
      turnShotTicks: 0,
      entryDrift: v(),
      lastJump: -Infinity,
      jumpControlsBD: false,
      jumpTapSpend: 0,
      dashPrepaid: 0,
      lastStick: null,
      shieldHitFrame: -Infinity,
      stepDirection: v(),
      stepCarryX: 0, stepCarryZ: 0,
      aimPoint: v(),
      castBearing: v(),
      gaitCycle: 0,
      gaitSpeed: 0,
      landingLength: 0,
      inertiaLanding: false,
      landingSpeed: 0,
      time: 0,
      held: {},
      queue: new Map(),
      queuedMeleeDirection: "neutral",
      queuedAxes: new Map(),
      bufferedBranch: null,
      struckAt: new Map(),
      flash: 0,
      suppressed: new Set(),
      reactionAt: -Infinity,
      reactionDuration: 1,
      hitFore: -1,
      hitSide: 0,
      hitWeight: 0,
      hitKind: null,
      hitDelivery: null,
      hitStroke: null,
      flightBlend: 0,
      hitCount: 0,
      stats: { kills: 0, damage: 0, deaths: 0, assists: 0 },
      contributors: new Set(),
      finisher: null,
    });
    this.baseKit = def.moves;
    this.ammo = ammoKit(this);
  }
  get kit() { return this.phantomTicks>0 && this.def.phantomKit ? this.def.phantomKit : this.baseKit; }
  get cost() { return this.reserve.cost; }
  set cost(value) { this.reserve.cost = value; }
  takeDamage(attacker, amount) {
    const lost = Math.min(this.hp, amount);
    if (lost <= 0) return 0;
    this.hp -= lost;
    attacker.stats.damage += lost;
    this.contributors.add(attacker);
    if (this.hp === 0) this.finisher = attacker;
    return lost;
  }
  countDeath() {
    this.stats.deaths++;
    if (this.finisher) {
      this.finisher.stats.kills++;
      for (const attacker of this.contributors) {
        if (attacker !== this.finisher) attacker.stats.assists++;
      }
    }
    this.contributors.clear();
    this.finisher = null;
  }
  get ultimate() { return this.form ? this.def.mechaUltimate : this.def.ultimate; }
  awaken() {
    const portion = this.aw > 0 ? Math.max(.5,this.aw/this.def.awaken_max) : 1;
    this.aw = 0;
    this.burstDuration = Math.round(this.def.awaken_duration_ticks * (this.def.awaken_type === "extend" ? 1.5 : 1) * portion);
    this.awake = this.burstDuration;
    this.ultimateUsed = false;
    const thermalCell=["mepe","phantomLight"].includes(this.baseKit.special_melee?.variant) ? this.ammo.special_melee : null;
    this.ammo = ammoKit(this);
    if(thermalCell)this.ammo.special_melee=thermalCell;
    this.formCD = 0;
    this.boost = this.def.boost_max;
    if (this.hot) this.land = 0;
    this.hot = false;
  }
  available(k, m = this.kit[k], weaponCancel = false) {
    if (this.move?.supportShot) return false;
    if (k === "ultimate") return !!(this.awake && !this.ultimateUsed && this.ultimate && !needsDockedParts(this.ultimate,this));
    const a = this.ammo[k];
    if (!m || !a || (m.requires_mecha_form && !this.form)) return false;
    if (this.arts && !canUseArts(this,m)) return false;
    const recall = weaponCancel && m.variant === "bindArray" && canChargeCancel(this.move);
    if (!recall && needsDockedParts(m,this)) {
      // A reserved trigger can wind up while the last pair is on final approach.
      if(m.variant!=="relay" || !this.queue.has(k) || this.queue.get(k)!==this.relayReservedAt ||
          !relayPair(this,this.partsAway & ~this.relayApproaching))return false;
    }
    if (m.triggers_mecha_form_toggle) return this.form > 0 || this.formCD === 0;
    if (m.variant==="harmonicaRush") return this.phantomTicks>0 && this.time>=this.sailRushReadyAt;
    if (this.wingKickLink(m)) return true;
    const rapid=weaponCancel && this.awake>0 && this.def.awaken_type==="blast" && this.moveSpent &&
      m.ammo_max>0 && burstLink("blast",this.move,m);
    return (a.cd<=0 || rapid) && (!m.ammo_max || a.n>0);
  }
  wingKickLink(m) {
    return m.variant === "meteorKick" && this.move?.variant === "wingWeave" && this.moveSpent &&
      this.frame >= this.move.cancel_window_start && this.frame < this.move.cancel_window_end;
  }
  transform(on) {
    discardPrimarySeries(this);
    this.form = on ? this.def.mecha_form_duration_ticks : 0;
    this.formCD = on ? 0 : this.def.mecha_form_revert_cd_ticks;
    this.baseKit = on ? { ...this.def.moves, ...this.def.mecha } : this.def.moves;
    this.ammo = ammoKit(this);
    // Expiry interrupts an unpaid cast, including a manual revert in startup.
    // After a deliberate toggle, the shared switch animation can finish.
    if (this.move && (!this.moveSpent ||
      (this.move !== this.kit[this.move.move_id] && !this.move.triggers_mecha_form_toggle)))
      this.move = null;
  }
  spendMove() {
    if (this.moveSpent) return;
    const m = this.move;
    if (this.arts) spendArts(this,m);
    if (m.variant==="harmonicaRush") this.sailRushReadyAt=this.time+m.cooldown_ticks;
    else if (!m.ultimateName) {
      const r = this.ammo[m.move_id];
      if (m.ammo_max && !m.triggers_mecha_form_toggle) {
        r.n--;
        // A shared single round reloads at the rate of the move that spent it.
        if (m.ammo_max===1) r.reloadTicks=m.ammo_recover_ticks;
      }
      r.cd = m.cooldown_ticks;
    }
    this.moveSpent = true;
  }
  canFollowUp(k) {
    const m = this.move;
    return !!m?.followup && m.move_id === k && this.moveSpent && this.frame >= m.startup_ticks+4 && this.riposteAt === -Infinity &&
      this.frame < m.startup_ticks + m.active_ticks;
  }
  canLinkMelee() {
    const link = this.move?.melee_followup;
    return this.move && this.frame >= this.move.cancel_window_start && this.frame < this.move.cancel_window_end &&
      (link === "recovery" || (link === "hit" && this.struckAt.size > 0) ||
       (link === "counter" && Number.isFinite(this.riposteAt)));
  }
  authoredWeaponRoutes() {
    const m=this.move;
    if (!m || !this.moveSpent || this.frame<=m.startup_ticks) return;
    if (wardRiposteReady(this)) return m.wardRiposteRoutes;
    // A confirmed strike is itself a route condition. Some slides hit before
    // their whiff/recovery route opens, but never cancel on release.
    if (this.frame>=m.startup_ticks+4 && this.frame<m.cancel_window_end && this.confirmedMelee() &&
        ["auroraLance","frostSlideCut","powerSlideStrum"].includes(m.variant)) return m.cancel_routes;
    if (this.frame>=m.cancel_window_start && this.frame<m.cancel_window_end) return m.cancel_routes;
  }
  weaponCancelRoutes() {
    if (this.move?.supportShot) return [];
    const routes=this.windowedWeaponRoutes();
    if (canChargeCancel(this.move) && (this.charge >= CHARGE_TICKS || this.queue.has("charge_shot")) &&
        !routes?.includes("charge_shot")) return [...(routes ?? []),"charge_shot"];
    return routes;
  }
  windowedWeaponRoutes() {
    const m=this.move;
    if (!m || !this.moveSpent) return;
    let routes=this.authoredWeaponRoutes();
    const elapsed=this.frame-m.startup_ticks;
    const target=this.primaryContact?.target;
    if (m.move_id==="main_shot" && !m.supportShot && target && target===this.castOpponent &&
        target.hp && target.stun && !yellowLock(target) && this.lock && this.pos.distanceToSquared(target.pos)<=36)
      routes=[...new Set([...(routes??[]),"melee"])];

    const type=this.awake && this.def.awaken_type;
    const commitment=type==="blast" ? 10 : type==="assault" && contactMove(m) ? 6 : Math.max(6,Math.min(12,m.active_ticks));
    const burstOpen=type && elapsed>=commitment && this.frame<m.startup_ticks+m.active_ticks+m.recovery_ticks;
    if (!burstOpen && (!routes?.length || m.move_id!=="main_shot")) return routes;
    const candidates=burstOpen ? [...new Set([...(routes??[]),...shots])] : routes;
    const confirmed=burstOpen && this.confirmedMelee();
    return candidates.filter(k=>{
      if (!this.kit[k]) return false;
      const selected=k==="melee" ? this.meleeFor(this.queuedMeleeDirection) :
        selectSkill(this.kit[k],this,this.queue.has(k)?this.queuedAxes.get(k):this.axis);
      if (!routes?.includes(k) && !burstLink(type,m,selected,confirmed)) return false;
      const pace=shotLinkPace(m,selected,type);
      return !pace || elapsed>=pace.commit;
    });
  }
  confirmedMelee() {
    const b = this.castOpponent;
    return this.move && b && b.hp > 0 && b.stun > 0 && !yellowLock(b) &&
      (this.struckAt.has(b.slot) || (this.move?.variant==="dragonVaultSlam" && this.waveConfirmed));
  }
  meleeFor(direction) {
    return this.kit.melee.branches?.[direction] || this.kit.melee;
  }
  bufferMeleeCancel() {
    const m = this.move, branches = this.kit.melee.branches;
    if (!m || this.bufferedBranch || this.queue.has("step") || this.frame >= m.cancel_window_end || !this.confirmedMelee()) return;
    let key, next;
    const routes=m.confirmedCancelRoutes ?? (m.bufferCancelRoutes ? m.cancel_routes : [m.skillCancel]);
    const closeLink=m.move_id.startsWith("melee") && this.kit.special_melee && this.queue.has("special_melee");
    for (const route of closeLink ? ["special_melee",...routes] : routes) {
      if (route === "charge_shot" && canChargeCancel(m)) continue;
      if (!this.queue.has(route)) continue;
      const skillAxis = this.queuedAxes.get(route) || this.axis;
      const skill = m.variant==="dragonVaultSlam" && route==="sub_shot" ? this.kit.sub_shot.followup :
        (m.variant==="crimsonDive" || m.variant==="wingCrossBlitz" || m.variant==="starLungeRiposte" || m.bufferCancelRoutes) && route==="melee" ? this.meleeFor(this.queuedMeleeDirection) :
        selectSkill(this.kit[route],this,skillAxis);
      if (!this.available(route,skill)) continue;
      this.queue.delete(route);
      this.queue.delete("melee");
      this.bufferedBranch = {move:skill, axis:skillAxis.clone()};
      return;
    }
    if (this.queue.has("melee") && (m.move_id === "melee" || m.move_id === "melee_2")) {
      key = "melee";
      if (m.meleeBranch) next = m.nextMelee;
      else next = branches?.[this.queuedMeleeDirection] || this.kit[m.move_id === "melee" ? "melee_2" : "melee_3"];
    } else if (this.queue.has("melee") && m.melee_followup === "hit") {
      key = "melee";
      next = this.meleeFor(this.queuedMeleeDirection);
    } else return;
    if (!next) return;
    this.queue.delete(key);
    this.bufferedBranch = {move:next, axis:(this.queuedAxes.get(key) ?? this.axis).clone()};
  }
  endWakeGuard() {
    if (this.wake > 0) {
      this.wake = 0;
      this.wakeEndEpoch = ++this.trackEpoch;
    }
  }
  begin(k, selected, axis = this.axis, route = null) {
    const start = this.planMove(k, selected, axis, route);
    return start ? start() : false;
  }
  planMove(k, selected, axis, route = null) {
    const weaponCancel = route === "cancel";
    const followup = this.canFollowUp(k) ? this.move.followup : null;
    const move = followup || selected || (k === "ultimate" ? this.ultimate : k === "melee"
      ? this.meleeFor(meleeDirection(this)) : this.kit[k] && selectSkill(this.kit[k],this,axis));
    if (
      hurt(this) ||
      this.stop ||
      this.spawnGuard ||
      this.mobility === "shield" || this.mobility === "shieldRecovery" ||
      (!followup && !this.available(k,move,weaponCancel))
    )
      return false;
    if (k === "ultimate") {
      return () => {
        this.ultimateUsed = true;
        return this.startMove(move, axis, this.opponent);
      };
    }
    const chargeCancel = weaponCancel && k === "charge_shot" && canChargeCancel(this.move);
    if (weaponCancel && !chargeCancel && this.awake && this.move && !this.bufferedBranch &&
        !this.weaponCancelRoutes()?.includes(k) &&
        !burstLink(this.def.awaken_type,this.move,move,this.confirmedMelee())) return false;
    const pace = weaponCancel && !chargeCancel && !followup ? shotLinkPace(this.move,move,this.awake && this.def.awaken_type) : undefined;
    if (pace && this.frame-this.move.startup_ticks < pace.commit) return false;
    const nextStage = followup || move === this.move?.nextMelee;
    const link = chargeCancel ? null : nextStage ? "followup" : route;
    const target = link && this.castOpponent?.hp ? this.castOpponent : this.opponent;
    const alreadySpent = (!!followup && this.moveSpent) || this.wingKickLink(move);
    const prefix=this.chordPrefix;
    const fromPrefix=prefix && (chordActions[prefix.mask]===k ||
      prefix.mask===2 && k.startsWith("melee") || prefix.branch?.move===move);
    const firstSpend=move.startup_ticks-(move.blinkTravelTicks ?? 0);
    if (fromPrefix && (this.move || firstSpend<=chordWindow || move.chimeraCast ||
        move.variant==="mepe" ||
        move.startupLockBreak || move.sustainedLockBreak || move.variant==="vaultRoll" || this.wake && k!=="melee")) {
      // Hold an irreversible release / cancel until a possible third button has
      // been sampled. Preserve the route and direction accepted on this frame.
      const bearing=axis.clone();
      prefix.parent=this.move;
      prefix.launch=()=>this.startMove(move,bearing,target,alreadySpent,link,pace?.windup);
      return () => true;
    }
    return () => this.startMove(move, axis, target, alreadySpent, link, pace?.windup);
  }
  startMove(move, axis, opponent, alreadySpent = false, link = null, windup = move.startup_ticks) {
    consumePrimaryTap(this,move);
    this.endWakeGuard();
    if (this.arts) move=amiyaCast(this,move,axis,opponent);
    if (this.phantomTicks && !move.ultimateName && move.move_id.startsWith("melee"))
      move={...move,melee_hitbox_radius_m:move.melee_hitbox_radius_m+.52,ember:true};
    const inheritsLock = link && this.move && opponent && this.castOpponent === opponent;
    this.savedRedLock = inheritsLock ? this.savedRedLock ?? this.castRed : null;
    // A new weapon cancel acquires guidance again. Stages of one attack
    // keep the same tracking epoch, so an opponent's Step still evades them.
    if (!inheritsLock || link !== "followup") {
      this.castEpoch = inheritsLock && lockBroken(opponent) ? -1 : opponent?.trackEpoch ?? 0;
    }
    const shootingLink = link === "cancel" && !isMelee(move);
    this.routedShot = shootingLink && !this.awake;
    if (move.ultimateName && move.variant==="resonanceDome") this.encoreCast={beat:0};
    if (move.variant==="crescentGuard") this.wardLocalAt=-Infinity;
    if (move.variant==="courtWard") {
      this.wardLocalAt=this.wardPulseAt=-Infinity;
      this.wardReturned=false;
    }
    if (move.ultimateName && move.variant==="blackSun") this.eclipseCast={beat:0};
    this.staffPlant = null;
    this.blinkPath = null;
    const drops = shootingLink && this.move && !this.ground && !plantsFeet(move) &&
      (this.turnShotTicks || plantsFeet(this.move) || this.move.move_id!=="main_shot");
    const carry = drops ? this.entryDrift.clone().multiplyScalar(Math.exp(-this.frame/45)) : null;
    this.entryDrift.set(this.vel.x,0,this.vel.z);
    this.canceledMove = this.move;
    this.canceledFrame = this.frame;
    this.castWindup = !move.sniperSight && !move.chimeraCast && windup < move.startup_ticks ? windup : 0;
    this.windupElapsed = 0;
    this.move = move;
    this.primaryContact = move.move_id==="main_shot" && !move.supportShot ? {target:null} : null;
    if (this.chordPrefix && chordActions[this.chordPrefix.mask]===move.move_id)
      this.chordPrefix.move=move;
    if (move.variant === "mepe") this.rushClones = summonRushClones(this.pos);
    else if (!this.mepeTicks) this.rushClones = null;
    this.bufferedBranch = null;
    this.castOpponent = opponent;
    this.leadingBD=!!opponent && (opponent.mobility==="bd" || opponent.mobility==="coast");
    this.closeApproach=!!opponent && Math.hypot(opponent.pos.x-this.pos.x,opponent.pos.z-this.pos.z)<=7;
    this.chasingStrafe=false;
    if (move.variant === "vaultRoll" || move.startupLockBreak || move.sustainedLockBreak) this.trackEpoch++;
    if (move.variant === "moonVault") this.moonVaultOrigin = this.pos.clone();
    if (move.variant === "wingPulseBackflip") this.wingPulseCast = {};
    if (move.variant === "frostFanVault") this.fanCast = {};
    this.castAxis.copy(axis);
    this.riposteAt = -Infinity;
    this.moveSpent = alreadySpent;
    this.approachDistance = 0;
    this.travelSide = 1;
    this.passArc = 0;
    this.passShoulder = 0;
    this.frame = 0;
    this.pivotFrames = 0;
    this.castYellow = opponent && yellowLock(opponent);
    this.castRed = this.hadAim = canAimAt(this, opponent, move);
    // Every selected living target supplies a firing mark. Only red lock can update it.
    this.hasAimPoint = !!(this.lock && opponent?.hp && !opponent.dead);
    this.aimPoint.copy(opponent?.pos ?? this.pos);
    if (this.hasAimPoint && !contactMove(move)) this.aimPoint.y -= torsoDrop(opponent);
    this.castBearing.set(0, 0, 0);
    if (
      this.lock &&
      opponent &&
      !opponent.dead &&
      !this.castYellow &&
      !lockBroken(opponent)
    ) {
      this.castBearing.copy(this.aimPoint).sub(this.pos).setY(0).normalize();
    }
    // A mobile direct shot outside the firing arc becomes a planted turn shot.
    // A moving pivot plants the feet for longer than a standing turn.
    const directShot = move.move_id.endsWith("_shot") && !plantsFeet(move) &&
      !move.funnel_count && !move.places_trap && !move.field_range_m && move.variant!=="satellites" &&
      !move.cloak_ticks && move.damage > 0;
    const arcCos = move.sniperSight ? precisionArcCos : firingArcCos;
    // A primary fired from airborne BD has the same body turn on either side
    // of red range. Green still uses the single mark captured at input.
    const mobilePrimary = move.move_id==="main_shot" && !this.ground &&
      (this.mobility==="bd" || this.mobility==="coast") && this.castBearing.lengthSq()>0;
    const rearShot = directShot && move.variant!=="emotionFlare" && (this.castRed || mobilePrimary) &&
      this.face.dot(this.castBearing) < arcCos-1e-10;
    const pivotTicks = Math.hypot(this.vel.x, this.vel.z) > .8 ? 5 : 3;
    this.turnShotTicks = rearShot ? (move.faceLockOnCast ? 1 : pivotTicks) : 0;
    if (move.faceLockOnCast && !mobilePrimary && this.castRed && this.castBearing.lengthSq()) this.face.copy(this.castBearing);
    this.struckAt.clear();
    this.intervalContacts?.clear();
    this.waveConfirmed = false;
    if (this.move.startupStrafe) meleeBearing(this,this.launchDir,opponent);
    else this.launchDir.copy(this.face);
    afterAttackInput(this);
    carryLevelShot(this, move.move_id === "main_shot" && !drops && (!plantsFeet(move) || move.supportShot));
    if (drops && !this.turnShotTicks) {
      if (carry.lengthSq()>this.vel.x**2+this.vel.z**2) {
        this.vel.x=carry.x; this.vel.z=carry.z;
      }
      this.vel.y=Math.min(this.vel.y,0);
      movingState(this,"freefall");
    }
    return true;
  }
}
export class Match {
  constructor(data, ids, stage, terrain) {
    this.stage = stage;
    this.frame = 0;
    this.inputFrame = 0;
    this.burstCutIn = null;
    this.result = null;
    this.weapons = [];
    this.events = [];
    // Every simulation owns its destructible state, even when sharing a view or stage package.
    const layout=terrain?.layout ?? stage;
    const ownTerrain=terrain ? terrain instanceof ArenaTerrain && layout.breakableCover?.length : layout.cover;
    this.terrain = ownTerrain ? new ArenaTerrain().setStage(layout,terrain?.theme ?? stage.id) : terrain ?? {};
    this.lowCostTriggered = [false, false];
    this.emptyCueFrames = new WeakMap();
    if (![2, 4].includes(ids.length)) throw new Error("对战需要两名或四名角色");
    this.timeLimitFrames = (ids.length === 2 ? 240 : 180) * 60;
    this.teams = [[], []];
    this.f = ids.map((id, i) => {
      const spawn = v(...stage[i % 2 ? "EnemySpawn" : "P1Spawn"]);
      if (ids.length === 4) {
        const line = v(...stage.EnemySpawn).sub(v(...stage.P1Spawn)).setY(0).normalize();
        spawn.addScaledVector(v(-line.z, 0, line.x), i < 2 ? -2.4 : 2.4);
      }
      const a = new Fighter(data.roster[id], spawn.toArray(), i);
      const team = this.teams[a.team];
      if (team.length) a.reserve = team[0].reserve;
      team.push(a);
      return a;
    });
    for (const a of this.f) {
      a.opponent = this.f[a.slot ^ 1];
      a.face.copy(a.opponent.pos).sub(a.pos).setY(0).normalize();
      if (!a.face.lengthSq()) a.face.set(a.slot ? -1 : 1, 0, 0);
      a.ground = a.pos.y <= (this.terrain.height?.(a.pos, a.pos) || 0) + 0.001;
    }
  }
  get remainingFrames() {
    return Math.max(0, this.timeLimitFrames - this.frame);
  }
  enemy(a) {
    return a.opponent;
  }
  enemies(a) {
    return this.teams[1 - a.team];
  }
  scorecard(winner = this.result) {
    const rows = this.f.map(a => ({
      slot: a.slot, team: a.team, hp: a.hp, cost: a.cost, ...a.stats, mvp: false,
    }));
    const contenders = rows.filter(row => row.damage > 0 && (winner === -1 || row.team === winner));
    const compare = (a, b) => b.damage - a.damage || b.kills - a.kills || b.assists - a.assists || a.deaths - b.deaths;
    const best = contenders.sort(compare)[0];
    for (const row of contenders) row.mvp = compare(row, best) === 0;
    return rows;
  }
  cycleTarget(a) {
    const opponents = this.enemies(a);
    this.emit("lockSwitch", a);
    if (opponents.length < 2) return;
    const enemies = opponents.filter(b => b.hp && !b.dead);
    if (!enemies.length) return;
    a.opponent = enemies[(enemies.indexOf(a.opponent) + 1) % enemies.length];
    a.lock = true;
  }
  emit(type, a, extra = {}) {
    this.events.push({
      type,
      a,
      frame: this.frame,
      pos: extra.pos ?? a.pos.clone(),
      ...extra,
    });
  }
  interrupt(victim, damage, incoming, kind, delivery = null, stroke = null) {
    const d = incoming.clone().setY(0);
    if (d.lengthSq() < 0.0001) d.copy(victim.face).negate();
    d.normalize();
    victim.clashStepUntil=undefined;
    victim.hitFore = d.dot(victim.face);
    victim.hitSide = d.x * victim.face.z - d.z * victim.face.x;
    victim.hitWeight = clamp(0.65 + damage / 220, 0.65, 1.4);
    victim.hitKind = kind;
    victim.hitDelivery = delivery;
    victim.hitStroke = stroke;
    victim.reactionAt = victim.time;
    victim.reactionDuration = Math.max(1, victim.stun);
    victim.move = null;
    victim.levelFlight = null;
    victim.axis.set(0, 0, 0);
    victim.vel.x = victim.vel.z = 0;
    victim.queue.clear();
    for (const [k, held] of Object.entries(victim.held))
      if (held) victim.suppressed.add(k);
    victim.held = {};
    resetMovement(victim);
  }
  dealDamage(attacker, victim, damage) {
    const lost = victim.takeDamage(attacker, damage);
    gainAwakening(this, attacker, lost);
    gainAwakening(this, victim, lost * 3);
    return lost;
  }
  comboHit(a,b,power,loss) {
    const correction=b.rate, prior=b.combo ? b.comboDamage : 0;
    const damage=comboDamage(power,correction,prior);
    const hpLost=this.dealDamage(a,b,damage);
    b.comboDamage=prior+hpLost;
    b.rate=Math.max(MIN_COMBO_RATE,correction-loss);
    b.idle=0;
    return {damage,hpLost,correction,comboHits:++b.combo,comboDamage:b.comboDamage};
  }
  hit(a, b, m, delivery = contactMove(m) ? "contact" : "shot", incoming, damageScale = 1, contactPoint) {
    const contact = delivery === "contact";
    if (
      a.team === b.team || b.dead ||
      !b.hp ||
      yellowLock(b) ||
      inWindow(
        b.frame,
        b.move?.invincible_start_tick,
        b.move?.invincible_end_tick,
      )
    )
      return false;
    if (blockWithShield(this,a,b,m,delivery,incoming) || wardBlocksHit(this,a,b,delivery,incoming,m)) return false;
    if (intervalBlocks(this,a,b,m,delivery)) return false;
    const guard = b.move;
    if (
      contact &&
      guard?.counter_stun_ticks &&
      (!guard.frontCounter || aegisFaces(b,incoming ?? b.pos.clone().sub(a.pos).normalize())) &&
      b.riposteAt === -Infinity &&
      inWindow(b.frame, guard.counter_window_start, guard.counter_window_end)
    ) {
      // Long Yan's counter window can open before his normal active frame.
      b.spendMove();
      b.riposteAt = b.time;
      if (a.escapeGuard || m.remoteContact) return false;
      a.stun = Math.max(a.stun, guard.counter_stun_ticks);
      const direction = a.pos.clone().sub(b.pos).normalize();
      const riposte = this.comboHit(b,a,guard.counter_riposte_damage * (b.dispirited ? dispiritedDamage : 1),guard.damage_correction_per_hit_pct);
      this.interrupt(a, riposte.damage, direction, "heavy", "contact");
      a.flash = 9;
      this.emit("counter", b, {
        move: guard,
        victim: a,
        attacker: b,
        ...riposte,
        impactPos: a.pos.clone(),
        direction,
        kind: "heavy",
        impactProfile: impactProfileFor(guard,"counter",b.def.behaviorId ?? b.def.character_id,!!b.form),
        response: "stun",
      });
      return false;
    }
    if (guard?.variant==="mirageBird" && !contact && b.frame>=guard.startup_ticks && b.frame<guard.startup_ticks+guard.active_ticks-5 && !m.piercesGuard && aegisFaces(b,incoming ?? b.pos.clone().sub(a.pos).normalize())) damageScale*=.55;
    const syncHit = contact && a.syncTicks > 0;
    if (syncHit) damageScale *= 1.45;
    const shatter = (a.def.behaviorId ?? a.def.character_id) === "pyro_f" && b.frozen > 0 && m.damage_mult_vs_frozen > 1;
    const awakePower = a.awake ? ({assault:1.3,blast:1,extend:1.1}[a.def.awaken_type] ?? 1.3) : 1;
    const power=m.damage * damageScale * (a.dispirited ? dispiritedDamage : 1) * awakePower *
      (b.frozen ? m.damage_mult_vs_frozen : 1);
    if (m.eclipseCast && m.eclipseCast===a.eclipseCast && a.move?.ultimateName) {
      const beat=m.variant==="starCrown" ? 2 : 1;
      if (beat>=a.eclipseCast.beat) Object.assign(a.eclipseCast,{beat,at:a.time,targetSlot:b.slot});
    }
    if (contact && a.def.character_id==="noel" && m.meleeBranch==="finish") zoomFinish(this,a,b,m);
    const impact=this.comboHit(a,b,power,m.damage_correction_per_hit_pct);
    const {hpLost,damage:dmg}=impact;
    if (hpLost && m.absorption) absorbEmotion(a,m);
    if (contact && m.ember && b.hp) b.ember={source:a,remaining:10};
    b.dv += m.down_value;
    const healed = Math.min(a.def.hp_max-a.hp, Math.round(hpLost*m.lifesteal_pct));
    a.hp += healed;
    const airborneImpact=!b.ground;
    const weight=impactClass(m,delivery);
    const [baseStop,baseStun,launch,lift]=impacts[weight];
    const finish = contact && (b.dv >= DOWN_LIMIT || b.hp === 0);
    const timedStop=contact && !finish && m.chainLength && m.chainStep>1
      ? Math.max(m.hitstop_ticks_override || baseStop,5+bladeBeat(m)) : m.hitstop_ticks_override || baseStop;
    const stop = Math.min(finish?16:15,timedStop+(finish?2:0)+(syncHit?3:0));
    b.stop = Math.max(b.stop, stop);
    if (contact && !m.remoteContact) a.stop = Math.max(a.stop, stop);
    if (m.distracted_ticks) b.distracted = Math.max(b.distracted, m.distracted_ticks);
    if (m.dispirited_ticks) b.dispirited = Math.max(b.dispirited, m.dispirited_ticks);
    if (m.applies_freeze) {
      b.frozen = m.freeze_duration_ticks;
      b.slow = m.freeze_speed_mult;
    }
    if (m.applies_stun_ticks) b.stun = Math.max(b.stun, m.applies_stun_ticks);
    if (b.dv >= DOWN_LIMIT) {
      if (b.arts) b.arts.emotion=Math.min(3,b.arts.emotion+1);
      b.down = 102;
      b.downLandedAt = null;
      b.trackEpoch++;
      b.stun = 0;
      b.dv = 0;
      b.rate = 100;
      b.combo = b.comboDamage = 0;
      b.move = null;
      b.vel.y = lift;
      b.ground = false;
    } else if (
      !inWindow(
        b.frame,
        guard?.super_armor_start_tick,
        guard?.super_armor_end_tick,
      )
    ) {
      b.stun = Math.max(
        b.stun,
        groundedHitstun(m,delivery,baseStun),
      );
      if (m.launch_speed) {
        b.vel.y = m.launch_speed;
        b.ground = false;
      }
      b.move = null;
    }
    const direction = (
      incoming?.clone() || b.pos.clone().sub(a.pos)
    ).normalize();
    const kind = b.down
      ? "knockdown"
      : !b.stun
        ? "armor"
        : contact || m.damage >= 100 || m.applies_stun_ticks
          ? "heavy"
          : "light";
    if (b.stun || b.down) {
      this.interrupt(b, dmg, direction, kind, delivery, contact ? contactStroke(m) : null);
      b.launchRecoverable = !b.down && m.launch_speed > 0 && !m.applies_stun_ticks && !m.applies_freeze;
    }
    if (m.wardPulse && b.stun) {
      const next=b.pos.clone().addScaledVector(direction.clone().setY(0).normalize(),.85);
      this.terrain.slide?.(b.pos,next);
      keepInsideArena(next,this.stage.arena_radius || this.stage.radius);
      b.pos.copy(next);
    }
    if (b.down) {
      const dir=m.variant==="meteorKick" ? a.launchDir.clone() : direction.clone();
      dir.y=0;
      if(dir.lengthSq()<1e-6) dir.subVectors(b.pos,a.pos).setY(0);
      if(dir.lengthSq()<1e-6) dir.copy(a.face);
      const speed=m.knockback_speed_mps ?? (m.variant==="meridianRecoil" ? 26 : m.variant==="meteorKick" ? 38 : launch);
      b.vel.copy(dir.normalize()).multiplyScalar(speed);
      b.vel.y=m.variant==="meteorKick" ? 6 : lift;
      b.lastWallImpact=-Infinity;
    } else if (!contact && b.stun && b.hp>0) {
      const push=m.shot_push_mps ?? (weight==="heavyShot"?7.4:weight==="beam"?2.2:4.2);
      const dir=direction.clone().setY(0);
      if(dir.lengthSq()<1e-6)dir.subVectors(b.pos,a.pos).setY(0);
      dir.normalize();
      b.vel.x=dir.x*push;b.vel.z=dir.z*push;
    }
    b.flash = 9;
    a.hitCount++;
    this.emit("hit", b, {
      attacker: a,
      ...impact, healed,
      ...(contactPoint && {contactPoint}),
      ...(syncHit && {syncHit:true}),
      ...(shatter && {shatter:true}),
      move: m,
      delivery,
      kind,
      impactProfile:impactProfileFor(m,delivery,a.def.behaviorId ?? a.def.character_id,!!a.form),
      response:hitResponse(m,kind,b),
      ...(airborneImpact && {airborneImpact:true}),
      direction,
      color: m.visual_color,
    });
    return true;
  }
  escapeHit(a, bursting) {
    a.stop = a.stun = a.down = a.land = a.flash = a.frozen = 0;
    a.combo = a.comboDamage = a.dv = a.idle = 0;
    a.rate = 100;
    a.reactionAt = -Infinity;
    a.hitKind = null;
    a.downLandedAt = null;
    a.pendingLanding = a.bufferedBranch = a.move = null;
    a.vel.set(0,0,0);
    a.ground = a.pos.y <= (this.terrain.height?.(a.pos,a.pos) || 0) + .001;
    resetMovement(a);
    a.queue.clear();
    a.trackEpoch++;
    // Includes the activation frame, followed by twelve live frames after the cut-in.
    a.escapeGuard = ESCAPE_GUARD_TICKS + 1;

    const origin = a.pos.clone().add(v(0,1,0));
    for (const enemy of this.enemies(a)) {
      if (bursting.includes(enemy) || !enemy.hp || enemy.dead || yellowLock(enemy) ||
          inWindow(enemy.frame,enemy.move?.invincible_start_tick,enemy.move?.invincible_end_tick) ||
          enemy.pos.distanceToSquared(a.pos) > ESCAPE_RADIUS ** 2 || !splashVisible(this,origin,enemy)) continue;
      const away = enemy.pos.clone().sub(a.pos).setY(0);
      if (away.lengthSq() < .0001) away.copy(a.face);
      away.normalize();
      enemy.stun = Math.max(enemy.stun, ESCAPE_GUARD_TICKS);
      this.interrupt(enemy, 0, away, "light");
      const end = enemy.pos.clone().addScaledVector(away,3);
      this.terrain.slide?.(enemy.pos,end);
      keepInsideArena(end,this.stage.arena_radius || this.stage.radius);
      enemy.pos.copy(end);
    }
  }
  tick(inputs = [{}, {}]) {
    if (this.result !== null) return;
    this.events = [];
    // Network input packets keep their sequence while the entire playfield holds.
    this.inputFrame++;
    if (this.burstCutIn?.remaining > 0) {
      for (const a of this.f) {
        const c=inputs[a.slot];
        this.burstInputs[a.slot].sample(c || {},BURST_STOP_TICKS-this.burstCutIn.remaining+1);
        if (consumesMain(c)) {
          a.charge=0;
          a.chargeHeld=false;
        }
      }
      // A distinct second press can wait for the first live combat frame.
      for (const {slot} of this.burstCutIn.casts) {
        const a = this.f[slot], input = inputs[slot];
        const held = !!input?.held?.awaken;
        if (a.awake && !hurt(a) && (input?.press?.includes("awaken") || (held && !a.held.awaken)))
          a.queue.set("ultimate", this.frame);
        a.held.awaken = held;
      }
      this.burstCutIn.remaining--;
      return;
    }
    const resuming=this.burstCutIn;
    this.burstCutIn = null;
    this.frame++;
    for (const a of this.f)
      if (!a.opponent.hp || a.opponent.dead) {
        const previous = a.opponent;
        a.opponent = this.enemies(a).find(b => b.hp && !b.dead) || a.opponent;
        if (a.opponent !== previous) this.emit("lockSwitch", a);
      }
    for (const a of this.f) {
      // All slots see the same get-up boundary before inputs, locks or hits.
      if (!a.stop && !a.dead && a.hp) {
        if (a.down === 1) {
          a.down = 0;
          a.wake = WAKE_GUARD_FRAMES;
        } else if (a.wake === 1) a.endWakeGuard();
        else if (a.wake > 1) a.wake--;
      }
      if (a.escapeGuard) a.escapeGuard--;
    }
    for (const a of this.f) {
      let c=inputs[a.slot] || {};
      const buffered=resuming && this.burstInputs[a.slot];
      if(buffered) c=buffered.resume(a,c,BURST_STOP_TICKS+1,resuming.casts.some(cast=>cast.slot===a.slot));
      this.readInput(a,c,buffered?.move);
      if(buffered && !hurt(a)) buffered.restoreGesture(a,BURST_STOP_TICKS+1,this.frame);
    }
    this.burstInputs=null;
    // Resolve every burst before slot-ordered attacks and projectile contacts.
    const bursting = this.f.filter(a => a.queue.delete("awaken") && canAwaken(a));
    if (bursting.length) {
      this.burstCutIn = {remaining:BURST_STOP_TICKS, casts:[]};
      for (const a of bursting) {
        const escape = !!(a.stun || a.down || (a.stop && a.flash));
        if (escape) this.escapeHit(a, bursting);
        const full = a.aw >= a.def.awaken_max;
        a.awaken();
        this.emit("awaken", a, {escape});
        this.burstCutIn.casts.push({slot:a.slot, mecha:!!a.form, full});
      }
      this.burstInputs=this.f.map(a=>{
        const buffer=new BurstInput(a,inputs[a.slot],this.frame);
        buffer.move=a.burstFollow || null;
        a.burstFollow=null;
        return buffer;
      });
    }
    for (const a of this.f) {
      const stepAt=a.queue.get("step");
      openShieldCounter(this,a);
      const fromThrust = a.mobility === "bd" || a.mobility === "coast";
      startMovement(this,a);
      if (stepAt!==undefined && a.mobility==="step" && a.motionFrame===0 && !a.queue.has("step")) {
        // The feet start the new impulse now. The rig briefly carries the old
        // heading above the hips, in proportion to the speed actually redirected.
        const speed = Math.hypot(a.vel.x, a.vel.z);
        const impulse = Math.hypot(a.impulse.x, a.impulse.z);
        const scale = fromThrust && speed && impulse ? 1 / Math.max(speed, 3*a.def.move_speed_air) : 0;
        a.stepCarryX = scale * (a.vel.x - speed * a.impulse.x / (impulse || 1));
        a.stepCarryZ = scale * (a.vel.z - speed * a.impulse.z / (impulse || 1));
        if(a.clashStepUntil>=this.frame) this.emit("cancelSnap",a);
        // Simultaneous Step + strike can wait together through contact hitstop.
        for (const key of [...rangedInputs,"melee","special_melee"])
          if (a.queue.get(key)>=stepAt) a.queue.set(key,this.frame);
      }
    }
    // Resolve valid wake attacks together, before either slot can land a melee
    // contact or snapshot a shot. Blocked/buffered buttons keep their protection.
    let prepared;
    if (this.f.some(a=>a.wake)) {
      prepared=new Map();
      const starts=[];
      for (const a of this.f) if (a.wake && !a.stop && !hurt(a) && (a.queue.size || a.chordLaunch))
        prepared.set(a,this.prepareActorTick(a,bursting.includes(a),starts));
      for (const {actor} of starts) actor.endWakeGuard();
      for (const {start} of starts) start();
    }
    this.liveBlades ??=[];this.bladeContacts ??=[];
    this.liveBlades.length=this.bladeContacts.length=0;
    for(const fighter of this.f)(fighter.tickOrigin??=v()).copy(fighter.pos);
    for (const a of this.f) {
      if (prepared?.has(a) && (a.stop || hurt(a))) continue;
      const state = prepared?.get(a) ?? this.prepareActorTick(a, bursting.includes(a));
      if (state) this.advanceActorTick(a, state);
    }
    if (this.liveBlades.length) resolveBladePairs(this,this.liveBlades,this.bladeContacts);
    advanceWeapons(this);
    const knockedOut = this.f.filter(a => !a.hp && !a.dead);
    for (const a of knockedOut) a.cost = Math.max(0, a.cost - a.def.cost);
    // Snapshot after all KOs on this tick. Later team losses cannot change
    // the HP already awarded to a fighter waiting to respawn.
    for (const a of knockedOut) {
      a.respawnHp = Math.ceil(a.def.hp_max * Math.min(a.cost, a.def.cost) / a.def.cost);
      const killer = a.finisher || this.enemies(a)[0];
      a.countDeath();
      a.dead = 180;
      a.levelFlight = null;
      a.awake = 0;
      a.syncTicks=a.intervalCooldown=0;
      a.mepeTicks = a.phantomTicks = 0;
      a.rushClones = null;
      a.ember=null;
      a.distracted = a.dispirited = 0;
      a.cloak = a.partsAway = a.relayApproaching = a.nextDiagonal = 0;
      for (const [key, resource] of Object.entries(a.ammo)) {
        resource.n = ["mepe","phantomLight"].includes(a.kit[key].variant) ? 0 : a.kit[key].ammo_max;
        resource.reload = 0;
        delete resource.reloadTicks;
      }
      a.trackEpoch++;
      resetMovement(a);
      a.move = null;
      this.emit("ko", a);
      this.emit("killConfirm", killer, { victim: a, team: 1 - a.team });
      const partner = this.teams[a.team].find(b => b !== a && b.hp > 0 && !b.dead);
      if (partner) this.emit("allyDown", partner, { victim: a, team: a.team });
    }
    for (const [a] of this.teams) {
      if (!this.lowCostTriggered[a.team] && a.cost > 0 && a.cost <= 2000) {
        this.lowCostTriggered[a.team] = true;
        this.emit("lowCost", a, { team: a.team });
      }
    }
    const lost = this.teams.map(([a]) => a.cost === 0);
    if (lost.some(Boolean))
      this.result = lost[0] === lost[1] ? -1 : lost[0] ? 1 : 0;
    const remaining = this.remainingFrames;
    const timedOut = remaining === 0 && this.result === null;
    if (timedOut) {
      const [a, b] = this.f;
      const health = team => team.reduce((sum, member) => sum + member.hp, 0);
      const d = a.cost - b.cost || health(this.teams[0]) - health(this.teams[1]);
      this.result = d === 0 ? -1 : d > 0 ? 0 : 1;
    }
    const doubleKO = knockedOut.some(a => a.team === 0) && knockedOut.some(a => a.team === 1);
    if (doubleKO && this.result === null) this.emit("doubleKO", this.f[0]);
    if (this.result !== null) this.emit("matchEnd", this.f[0], { winner: this.result, doubleKO, timedOut });
    else if (remaining === 30 * 60) this.emit("hurryUp", this.f[0]);
    else if (remaining <= 10 * 60 && remaining % 60 === 0)
      this.emit("countdownTick", this.f[0], { remainingSeconds: remaining / 60 });
  }
  observeEmptyAmmo(a, key, axis) {
    const r = a.ammo[key];
    if (!r || r.n !== 0 || r.cd > 0 || a.stop || a.land || a.hot || a.spawnGuard ||
        !mayAttack(a) || a.canFollowUp(key)) return;
    if (a.move) {
      if (!a.weaponCancelRoutes()?.includes(key)) return;
    }
    const m = selectSkill(a.kit[key], a, axis);
    if (!m.ammo_max || m.triggers_mecha_form_toggle || a.wingKickLink(m) || (m.requires_mecha_form && !a.form) || needsDockedParts(m, a)) return;
    const times = this.emptyCueFrames.get(a) || {};
    if (this.frame - (times[key] ?? -Infinity) < 18) return;
    times[key] = this.frame;
    this.emptyCueFrames.set(a, times);
    this.emit("ammoEmpty", a, { key });
  }
  readInput(a, c, bufferedMove) {
    const movementAxis=bufferedMove || c;
    prepareChord(a,c,this);
    const raw = c.held || {},
      held = { ...raw };
    // Sample the physical trigger on the match clock, independent of action/hitstop clocks.
    const released = c.releaseShot || (a.chargeHeld && !raw.main_shot && !consumesMain(c));
    const charged = a.charge >= CHARGE_TICKS;
    a.chargeHeld = !!raw.main_shot;
    if (released || !a.chargeHeld) a.charge = 0;
    if (a.chargeHeld) a.charge = Math.min(CHARGE_TICKS, a.charge + 1);
    if (!charged && a.charge === CHARGE_TICKS) this.emit("chargeReady", a);
    // Target selection follows the input clock, even while combat actions are frozen.
    const freshLock = c.press?.includes("lock") || (raw.lock && !a.held.lock && !a.suppressed.has("lock"));
    const priorTarget = a.opponent;
    if (freshLock && !a.dead && a.hp > 0) this.cycleTarget(a);
    // A mutual blade rebound can queue normal controls. The movement and
    // weapon gates still wait for both hitstop and recoil to finish.
    const clashRecoil=a.clashStepUntil>=this.frame && !a.down && a.hp>0 && !a.dead;
    const freshBurst=c.press?.includes("awaken") || (raw.awaken && !a.held.awaken && !a.suppressed.has("awaken"));
    if (hurt(a) && (!clashRecoil || freshBurst)) {
      const nearGetup = a.hp>0 && !a.dead && !a.stop && a.ground && a.down>=2 && a.down<=5;
      const movementKeys = ["jump","boost","step","shield"];
      const fresh = movementKeys.filter(k => c.press?.includes(k) || raw[k] && !a.suppressed.has(k));
      const tech = fresh.includes("jump") && canAirRecover(a);
      for (const [key, pressed] of Object.entries(raw))
        if (pressed) a.suppressed.add(key);
      for (const key of a.suppressed) if (!raw[key]) a.suppressed.delete(key);
      a.held = {};
      a.axis.set(0, 0, 0);
      if (nearGetup) {
        a.axis.set(movementAxis.x || 0,0,movementAxis.z || 0).clampLength(0,1);
        collectMovement(a,c,fresh,this.frame);
        if (a.opponent!==priorTarget) switchMovementBearing(a,c.lockView,this.frame);
        a.axis.set(0,0,0);
      } else a.queue.clear();
      if (freshBurst && canAwaken(a)) {
        // A second seat may have pressed escape and then moved during the first
        // portrait. Carry that seat's own follow-up across its new portrait.
        const follow=new BurstInput(a,c,this.frame);
        follow.sample({x:movementAxis.x,z:movementAxis.z,press:fresh,directionTaps:c.directionTaps},0);
        a.burstFollow=follow.move;
        if (a.burstFollow && a.opponent!==priorTarget)
          rotateLockDirection(a.burstFollow,a.opponent.pos.clone().sub(a.pos),c.lockView);
        a.queue.set("awaken", this.frame);
        a.suppressed.delete("awaken");
        a.held.awaken = !!raw.awaken;
      } else if (tech) airRecover(this,a,movementAxis);
      return;
    }
    const discardRelease =
      a.suppressed.has("main_shot") && !c.press?.includes("main_shot");
    for (const key of a.suppressed) {
      if (!raw[key] || c.press?.includes(key)) a.suppressed.delete(key);
      else held[key] = false;
    }
    const edges = [...(c.press || [])];
    for (const k of Object.keys(held))
      if (held[k] && !a.held[k] && !edges.includes(k)) edges.push(k);
    a.axis.set(movementAxis.x || 0, 0, movementAxis.z || 0).clampLength(0, 1);
    collectMovement(a, c, edges, this.frame);
    if (bufferedMove?.key==="boost" && a.axis.lengthSq()) a.queuedAxes.set("boost",a.axis.clone());
    if (a.opponent!==priorTarget) switchMovementBearing(a,c.lockView,this.frame);
    if (bufferedMove) a.axis.set(c.x || 0,0,c.z || 0).clampLength(0,1);
    if (charged && released || edges.some(k=>shots.includes(k) && k!=="main_shot"))
      discardPrimarySeries(a);
    if (released && !a.spawnGuard && (charged || !discardRelease)) {
      const key = charged ? "charge_shot" : "main_shot";
      this.observeEmptyAmmo(a, key, a.axis);
      if (charged || !c.primaryTaps || !appendPrimaryTaps(a,c.primaryTaps,this.frame)) {
        a.queue.set(key, this.frame);
        a.queuedAxes.set(key, a.axis.clone());
      }
    }
    for (const k of edges) {
      if (k === "main_shot") this.observeEmptyAmmo(a, k, a.axis);
      if (k === "awaken" && !a.spawnGuard) {
        if (a.awake || canAwaken(a))
          a.queue.set(a.awake ? "ultimate" : "awaken", this.frame);
      } else if (shots.includes(k) && k !== "main_shot" && k !== "charge_shot") {
        if (k === "melee") a.queuedMeleeDirection = meleeDirection(a);
        const chord = k === "sub_shot" ? c.subAxis : k === "special_shot" ? c.specialShotAxis : k === "special_melee" ? c.specialMeleeAxis : null;
        const axis = chord ? v(chord.x,0,chord.z).clampLength(0,1) : a.axis.clone();
        this.observeEmptyAmmo(a, k, axis);
        a.queuedAxes.set(k,axis);
        a.queue.set(k, this.frame);
      }
    }
    preparePrimaryTap(a,this.frame);
    for (const [k, t] of a.queue) {
      if (k===primarySeriesKey) continue;
      let buffer = 8;
      if ((a.mobility==="shield" || a.mobility==="shieldRecovery") && (k==="step" || k==="boost"))
        buffer=Math.max(SHIELD_BLOCK,SHIELD_MIN);
      if (a.move?.followup && k===a.move.move_id) buffer=Math.max(buffer,a.move.startup_ticks+4);
      else if (k==="special_melee" && a.kit[k].travel?.directionalBlink) buffer=stepToAttackTicks;
      else if ((rangedInputs.has(k) || k==="melee" || k==="special_melee") &&
          (a.mobility==="step" || a.mobility==="stepBrake" || a.queue.has("step"))) buffer=stepToAttackTicks;
      else if ((k==="melee" || k==="special_melee") && a.move && contactMove(a.move))
        buffer=Math.max(16,Math.min(18,a.move.startup_ticks));
      else if (rangedInputs.has(k) && (a.mobility==="bd" || a.queue.has("boost"))) {
        // Carry one tap through a short weapon cooldown during BD.
        // Longer bespoke cooldowns and empty magazines still gate the shot.
        buffer=15;
      }
      // A relay can have both diagonal pairs in flight. Reserve this BD tap
      // for one returning pair, without creating a limb or bypassing the dock.
      if (k==="main_shot" && a.kit[k].variant==="relay" && (!a.kit[k].ammo_max || a.ammo[k].n>0)) {
        if (t===this.frame && (a.mobility==="bd" || a.queue.has("boost") || a.move?.variant==="relay") &&
            needsDockedParts(a.kit[k],a)) a.relayReservedAt=t;
        if (a.relayReservedAt===t) buffer=60;
      }
      if (t < this.frame - buffer && !(k==="main_shot" && a.queue.has(primarySeriesKey))) a.queue.delete(k);
      else if (a.stop && t < this.frame && k !== "awaken" && k !== "ultimate")
        a.queue.set(k,t+1);
    }
    // Accept a confirmed follow-up on impact, even if hitstop and the rest of
    // the crossing last longer than the ordinary eight-frame input buffer.
    const previousBranch=a.bufferedBranch;
    a.bufferMeleeCancel();
    if (a.chordPrefix && a.bufferedBranch!==previousBranch) a.chordPrefix.branch=a.bufferedBranch;
    a.held = { ...held };
  }
  startIdleAttack(a, wakeStarts, landingDash) {
    for (const key of idleWeapons) {
      if (!a.queue.has(key) || (landingDash && rangedInputs.has(key))) continue;
      if (key === "ultimate") a.queue.delete(key);
      const melee = key === "melee" ? a.meleeFor(a.queuedMeleeDirection) : undefined;
      const start = a.planMove(key, melee, a.queuedAxes.get(key) ?? a.axis);
      if (!start) continue;
      a.queue.delete(key);
      const launch = () => {
        start();
        if (key === "ultimate") this.emit("ultimate", a, {move:a.move, color:a.move.visual_color, radius:3.4});
      };
      if (wakeStarts && !a.chordPrefix?.launch) wakeStarts.push({actor:a, start:launch});
      else launch();
      return;
    }
  }
  prepareActorTick(a, startedBurst, wakeStarts) {
    const held = a.held;
    const pending=a.chordLaunch;
    a.chordLaunch=null;
    if (a.dead) {
      if (--a.dead === 0) {
        a.pos.copy(a.spawn);
        turnToward(a.face, a.opponent.pos.clone().sub(a.pos), Math.PI);
        a.vel.set(0, 0, 0);
        a.hp = a.respawnHp;
        if (a.arts) a.arts=freshArts();
        a.stop = a.down = a.stun = a.dv = a.combo = a.comboDamage = a.flash = 0;
        a.rate = 100;
        a.wake = 0;
        a.reactionAt = -Infinity;
        a.flightBlend = 0;
        a.spawnGuard = 120;
        resetMovement(a);
        a.hot = false;
        a.land = 0;
        a.boost = a.def.boost_max;
        a.ground =
          a.pos.y <= (this.terrain.height?.(a.pos, a.pos) || 0) + 0.001;
        a.queue.clear();
        this.emit("respawn", a);
        if (a.respawnHp < a.def.hp_max) this.emit("costOver", a, { team: a.team });
      }
      return;
    }
    if (a.stop) {
      a.stop--;
      return;
    }
    const wasHurt = hurt(a);
    const wasAwake = a.awake > 0 && !startedBurst;
    if (a.cloak === 1) this.emit("veilExit",a);
    a.time++;
    if (a.mepeTicks > 0 && --a.mepeTicks === 0) a.rushClones = null;
    const syncing=a.syncTicks>0;
    if (syncing) a.syncTicks--;
    if (a.intervalCooldown) a.intervalCooldown--;
    const ventClosed=a.phantomTicks>0;
    if (ventClosed) a.phantomTicks--;
    if (a.ember && --a.ember.remaining===0) {
      const source=a.ember.source;
      a.ember=null;
      if(a.hp && !yellowLock(a))this.emit("burn",a,{attacker:source,...this.comboHit(source,a,16,0)});
    }
    for (const k of [
      "stun",
      "flash",
      "broken",
      "cloak",
      "frozen",
      "distracted",
      "dispirited",
      "spawnGuard",
      "formCD",
    ])
      if (a[k] > 0) a[k]--;
    if (a.form && --a.form === 0) a.transform(false);
    if (a.down > 1) a.down--;
    const landingDash = a.land === 1 && a.queue.has("boost") && [...rangedInputs].some(key => a.queue.has(key));
    if (landingDash) {
      // Movement has already run this tick. Start the buffered dash first next tick.
      a.queue.set("boost", this.frame);
      for (const key of rangedInputs) if (a.queue.has(key)) a.queue.set(key, this.frame);
    }
    if (a.land && --a.land === 0) {
      a.boost = a.def.boost_max;
      a.hot = false;
      this.emit("boostRecover", a);
    }
    if (a.combo && !wasHurt && ++a.idle >= COMBO_RESET_TICKS) {
      a.combo = a.comboDamage = 0;
      a.dv = 0;
      a.rate = 100;
    }
    for (const [k, r] of Object.entries(a.ammo)) {
      const m = a.kit[k];
      if ((m.variant==="meridianSync" && syncing) || (m.variant === "mepe" && a.mepeTicks) || (k==="special_melee" && ventClosed)) continue;
      // A flank spends its magazine when it departs. Reload and cooldown
      // begin at arrival, or immediately once the committed flight is cut.
      if (a.move?.blinkTravelTicks && !a.move.ultimateName && a.move.move_id===k &&
          a.moveSpent && a.frame<a.move.startup_ticks) continue;
      if (r.cd) r.cd--;
      // A second stocked round may still be fired. Only the shared refill
      // waits for this pilot's last deployment from this slot to leave play.
      if (r.n<m.ammo_max && m.reloadAfterWeapon && this.weapons.some(s=>
        s.a===a && s.type===m.reloadAfterWeapon && s.m.move_id===k && !s.m.ultimateName)) continue;
      const reloadTicks=r.reloadTicks ?? m.ammo_recover_ticks;
      if (
        (m.emptyReload ? r.n===0 : r.n < m.ammo_max) &&
        reloadTicks &&
        ++r.reload >= reloadTicks
      ) {
        r.n=m.emptyReload ? m.ammo_max : r.n+1;
        if (m.emptyReload || r.n === 1) this.emit("ammoReload", a, { key: k });
        r.reload = 0;
        delete r.reloadTicks;
      }
    }
    const priorVelocity = (a.velocityBeforeMotion ??= v()).set(a.vel.x,0,a.vel.z);
    const canAct = !wasHurt && !a.hot && mayAttack(a);
    trackLevelFlight(a);
    const spent = advanceMovement(this, a, held);
    if (canAct && (!a.land || a.bufferedBranch)) {
      const cancelWindow = a.move && a.frame >= a.move.cancel_window_start && a.frame < a.move.cancel_window_end;
      const cancelRoutes=a.weaponCancelRoutes();
      const buffered = a.bufferedBranch?.move;
      const burstMelee = buffered && a.awake && cancelRoutes?.includes("melee") &&
        burstLink(a.def.awaken_type,a.move,buffered,a.confirmedMelee());
      const confirmedLink = buffered && a.confirmedMelee() &&
        (cancelWindow || burstMelee || a.authoredWeaponRoutes()?.includes(buffered.move_id));
      if (pending && !a.spawnGuard && !a.land && (!a.move || pending.parent===a.move)) {
        if (wakeStarts) wakeStarts.push({actor:a,start:pending.launch});
        else pending.launch();
      } else if (a.land) {
        // Touchdown during a confirmed chain preserves only the authored follow-up.
        if (confirmedLink) a.begin(buffered.move_id, buffered, a.bufferedBranch.axis, "cancel");
      } else if (!a.move && !a.spawnGuard) {
        this.startIdleAttack(a, wakeStarts, landingDash);
      } else if (a.queue.has("charge_shot") && canChargeCancel(a.move) &&
          a.begin("charge_shot", undefined, a.queuedAxes.get("charge_shot"), "cancel")) {
        a.queue.delete("charge_shot");
      } else if (cancelWindow && a.queue.delete("ultimate") && a.begin("ultimate")) {
        this.emit("ultimate", a, {move:a.move, color:a.move.visual_color, radius:3.4});
      } else if (a.move?.followup && a.canFollowUp(a.move.move_id) && a.queue.delete(a.move.move_id)) {
        a.begin(a.move.move_id);
      } else if (cancelWindow || cancelRoutes?.length) {
        const slot = a.move.move_id;
        if (confirmedLink) {
          a.begin(buffered.move_id, buffered, a.bufferedBranch.axis, "cancel");
        } else if (cancelWindow && held.melee && a.move.nextMelee && a.confirmedMelee()) {
          const next=a.move.nextMelee;
          a.begin(next.move_id,next,a.axis,"followup");
        } else if (cancelWindow && !a.move.meleeBranch && (slot === "melee" || slot === "melee_2") && a.queue.delete("melee")) {
          if (!a.meleeFor(a.queuedMeleeDirection).meleeBranch)
            a.begin(slot === "melee" ? "melee_2" : "melee_3",undefined,a.axis,"followup");
        } else if (a.canLinkMelee() && a.queue.delete("melee"))
          a.begin("melee", a.meleeFor(a.queuedMeleeDirection), a.axis, "followup");
        else {
          for (const route of cancelRoutes ?? [])
            if (a.queue.has(route) && a.begin(route, route==="melee" ? a.meleeFor(a.queuedMeleeDirection) : undefined, a.queuedAxes.get(route), "cancel")) {
              a.queue.delete(route);
              break;
            }
        }
      }
    }
    return {wasHurt, wasAwake, priorVelocity, spent};
  }
  advanceActorTick(a, {wasHurt, wasAwake, priorVelocity, spent}) {
    const held = a.held;
    const m = wasHurt ? null : a.move;
    const b = (m && a.castOpponent) || a.opponent;
    let strikeMove = null;
    // Travel yaw follows the resolved path. Only an offensive action gets to
    // turn the body toward its lock; the camera can stay on target throughout.
    const attack =
      m &&
      m.variant !== "pressure" &&
      m.variant !== "resonanceDome" &&
      !m.cloak_ticks &&
      !m.triggers_mecha_form_toggle &&
      !m.counter_stun_ticks &&
      !m.places_trap &&
      (!m.directional_dash || m.variant==="harmonicaRush" || m.prismVolley || m.whipSweepDeg || m.variant==="wingPulseBackflip" || m.crossedBlades || m.variant==="runicSwordSalvo" || m.wardPulse || m.dash_multi_hit || m.variant === "dragonVaultSlam" || m.variant === "vectorRoll" || m.variant === "astralSweep" || m.variant === "glissandoSpin" || m.variant === "vaultRoll" || m.variant === "frostFanVault");
    const recovering = m && a.frame >= m.startup_ticks + m.active_ticks;
    if (m) {
      // Contesting blades aim at the same tick boundary in either seat order.
      const aimFrom=duelingBlade(a) && duelingBlade(b) ? b.tickOrigin : b.pos;
      const delta = aimFrom.clone().sub(a.pos),
        distance = delta.length(),
        toward = delta.clone().setY(0).normalize();
      const tracking =
        canAimAt(a, b, m) &&
        !a.castYellow &&
        (a.castEpoch === b.trackEpoch || (contactMove(m) && m.homing_break_immune));
      const startup = Math.max(1, m.startup_ticks);
      const canAim =
        attack &&
        !recovering &&
        (a.frame < startup || (!contactMove(m) && !m.is_ashidome && m.variant !== "vectorRoll" && m.variant !== "vaultRoll"));
      let yawLeft = 0;
      if (canAim && tracking && a.frame < (m.aim_commit_tick ?? Infinity)) {
        a.hadAim = true;
        a.hasAimPoint = true;
        a.aimPoint.copy(aimFrom);
        let aim=toward;
        if (a.leadingBD && m.move_id.startsWith("melee") && !m.ultimateName && !b.stun && (b.mobility==="bd" || b.mobility==="coast") && distance<12) {
          const lead=Math.min(3,m.active_ticks)/60;
          aim=delta.clone().addScaledVector(b.vel,lead).setY(0).normalize();
        }
        yawLeft = turnToward(a.face, aim, 0.48);
      } else if (canAim && !contactMove(m) && !m.teleport_strike && a.lock && a.hasAimPoint && !b.dead) {
        yawLeft = turnToward(a.face, a.aimPoint.clone().sub(a.pos), 0.48);
      } else if (
        canAim &&
        a.lock &&
        !b.dead &&
        !lockBroken(b) &&
        !yellowLock(b) &&
        !a.castYellow
      ) {
        if (a.hadAim)
          yawLeft = turnToward(a.face, a.aimPoint.clone().sub(a.pos), 0.48);
        // Green lock supplies a single bearing at input. It cannot steer a shot.
        else if (!a.hadAim) yawLeft = turnToward(a.face, a.castBearing, 0.48);
      }
      // A rearward snap shot can need a few frames to bring the muzzle around.
      // Other phases and the move's own cancel window keep their authored clocks.
      const previousFrame = a.frame;
      const compressed = a.castWindup > 0 && a.frame < startup;
      const nextFrame = compressed ? Math.min(startup,Math.floor((a.windupElapsed+1)*startup/a.castWindup)) : a.frame+1;
      if (a.pivotFrames < a.turnShotTicks ||
          (!a.blinkPath && nextFrame === startup && yawLeft > 0.055 && a.pivotFrames < 5))
        a.pivotFrames++;
      else {
        if (compressed) a.windupElapsed++;
        // The cast starts immediately. Its four emitters can deploy once every limb is home.
        const waiting=nextFrame===startup && (m.variant==="bindArray" && a.partsAway ||
          m.variant==="relay" && !relayPair(a));
        if(!waiting)a.frame=nextFrame;
      }
      if (m.chimeraCast && previousFrame<m.aim_commit_tick && a.frame>=m.aim_commit_tick)
        a.chimeraRay=freezeChimeraRay(this,a,b,m);
      if (previousFrame===0 && a.frame>0) {
        const cue=openingSkillCall(m);
        if (cue) this.emit("skillCall",a,{move:m,cue});
      }
      if (m.blinkTravelTicks && a.frame>startup-m.blinkTravelTicks && a.frame<=startup)
        advanceBlink(this,a,b,m,(a.frame-startup+m.blinkTravelTicks)/m.blinkTravelTicks);
      if (m.is_ashidome) a.vel.set(0, Math.min(0, a.vel.y), 0);
      if (a.canceledMove && m.followHeight && a.frame<startup && tracking && b.stun && !b.ground) {
        // The confirmed return winds up alongside a falling or launched
        // opponent. Keep its vertical lead without steering the attack line.
        a.vel.y=b.vel.y+clamp(delta.y*12,-10,10);
      }
      if (recovering && m.variant === "meteorKick" && a.struckAt.size) {
        const age = a.frame - startup - m.active_ticks;
        // Drive through the impact for ten ticks, then plant. Cover clips
        // this forward motion in exactly the same way as the incoming kick.
        const speed = 33 * Math.max(0,1-(age-.5)/10);
        a.vel.x = a.launchDir.x * speed;
        a.vel.z = a.launchDir.z * speed;
      }
      if (m.variant === "vsbrPair" && a.frame <= startup && !m.ultimateName) {
        const side = a.castAxis.x*a.face.z-a.castAxis.z*a.face.x;
        a.vel.x = a.face.z*side*4.1;
        a.vel.z = -a.face.x*side*4.1;
      }
      if (m.startupStrafe && a.frame < startup)
        advanceMeleeSidestep(a, m, previousFrame);
      if (
        a.frame > (m.lungeDelayTicks || 0) && a.frame < m.startup_ticks &&
        a.lock &&
        tracking &&
        !b.dead &&
        Math.abs(delta.y) <= (a.closeApproach?4:3.3) &&
        isMelee(m) &&
        (!m.meleeBranch || (m.meleeBranch === "back" && a.canceledMove && b.stun)) &&
        !m.travel?.approach &&
        !m.teleport_strike &&
        !m.directional_dash && !m.whipSweepDeg &&
        !m.rush_distance_m &&
        distance <= (m.melee_lunge_max_range_m || 22)
      ) {
        const chase = Math.min(
          m.melee_lunge_speed || 26,
          Math.max(0, distance - (m.melee_lunge_stop_distance_m || 2.2)) * 60,
        );
        a.vel.copy(toward).multiplyScalar(chase);
        a.vel.y = clamp(delta.y * 1.3, -2.8, 2.8);
      }
      // Match the lock's altitude during the approach. The active swing keeps
      // its committed bearing; a Step still breaks its tracking epoch.
      const blade=m.move_id.startsWith("melee") && !m.ultimateName && !m.teleport_strike && !m.swordBeat;
      if (blade && a.closeApproach && tracking && (a.frame>1 || !a.canceledMove) && a.frame<=startup && Math.abs(delta.y)<=4.5 &&
          distance<=(m.melee_lunge_max_range_m || 12) &&
          (!a.ground || !b.ground)) {
        a.vel.y=clamp(b.vel.y+delta.y*15,-22,22);
        const side=b.vel.x*toward.z-b.vel.z*toward.x;
        if (a.leadingBD && Math.abs(side)>1.5 && !b.stun && a.frame<startup) {
          const correction=clamp(side,-15,15)-(a.vel.x*toward.z-a.vel.z*toward.x);
          a.vel.x+=toward.z*correction;
          a.vel.z-=toward.x*correction;
        }
      }
      if (a.frame === Math.max(1, m.startup_ticks)) {
        a.spendMove();
        a.launchDir.copy(a.face);
        a.chasingStrafe=blade && a.leadingBD && tracking && (b.mobility==="bd" || b.mobility==="coast") && b.vel.lengthSq()>9;
        if (m.staffBeat==="vault") {
          // A fixed fulcrum survives hitstop and the body's backward travel.
          a.staffPlant=a.pos.clone().addScaledVector(a.face,.45);
          a.staffPlant.add(v(-a.face.z*.22,.04,a.face.x*.22));
        }
        if (m.meleeBranch || m.travel?.limit !== undefined)
          a.approachDistance = branchDistance(m.travel, Math.hypot(delta.x,delta.z), tracking);
        // A straight cut that passes the lock sweeps past its shoulder, then
        // returns to the authored exit. A Step before release breaks the aim.
        if (tracking && m.move_id.startsWith("melee") && m.travel?.exit>0) {
          const exit=a.approachDistance-Math.hypot(delta.x,delta.z);
          if (!m.travel.arc && exit>0) a.passArc=.78;
          // At the very edge of reach the nominal endpoint can coincide
          // with the target. Finish beside it when there is no room to pass.
          if (exit>-.6 && exit<1.6)
            a.passShoulder=Math.sign(m.travel.arc || 1)*1.05;
        }
        if (m.variant === "vaultCut") {
          const floor = this.terrain.height?.(a.pos,a.pos) ?? 0;
          a.passRise = clamp(tracking ? delta.y : floor-a.pos.y, -7, m.travel.height-2);
        }
        if (m.followHeight || m.variant==="meteorKick") {
          a.passRise = m.variant==="nightfallCut" ? delta.y : tracking ? clamp(delta.y,-4,4) : 0;
          a.passFallSpeed = tracking && !b.ground ? b.vel.y : 0;
          a.passAirTarget = tracking && !b.ground;
        }
        this.emit("moveRelease", a, {move:m});
        releaseLevelShot(a, m);
        dispatch(this, a, b, m);
      }
      const active =
        a.frame >= Math.max(1, m.startup_ticks) &&
        a.frame < m.startup_ticks + m.active_ticks;
      if (active) {
        if (m.beam_holds_altitude) a.vel.y = 0;
        if (m.travel?.weave && a.frame === m.startup_ticks + Math.floor(m.active_ticks/2))
          a.trackEpoch++;
        const bracing = a.frame < startup+(m.guardWindup || 0);
        if (bracing) { a.vel.x=0; a.vel.z=0; }
        else if (m.variant==="moonPass") advanceMoonFlight(this,a,b,m,tracking);
        else if (m.directional_dash || m.rush_distance_m || m.travel?.approach || m.meleeBranch) {
          const distance = m.travel?.approach || m.meleeBranch ? a.approachDistance : m.directional_dash
            ? m.dash_distance_m : Math.min(m.rush_distance_m, m.rush_speed_mps*(m.active_ticks-(m.guardWindup || 0))/60);
          if (m.stop_on_contact && a.struckAt.size) a.vel.set(0,0,0);
          else if (m.travel) advanceSkillTravel(a, m, distance);
          else a.vel.copy(a.launchDir).multiplyScalar(distance*60/m.active_ticks);
          if (m.followHeight) {
            const fall = a.passAirTarget ? a.passFallSpeed - (a.frame-startup)*18/60 : 0;
            a.vel.y = a.passRise * 60 / m.active_ticks + fall;
            if (m.hopHeight) {
              const phase=(a.frame-startup)*Math.PI/m.active_ticks;
              a.vel.y+=60*m.hopHeight*(Math.sin(phase+Math.PI/m.active_ticks)-Math.sin(phase));
            }
            if (m.diveHeight) {
              const t=(a.frame-startup)/m.active_ticks, dt=1/m.active_ticks;
              a.vel.y+=60*m.diveHeight*(Math.sin(Math.PI*(t+dt))-Math.sin(Math.PI*t));
            }
          }
        }
        if (a.chasingStrafe && blade && tracking && !a.struckAt.size && a.frame<startup+9 && distance<10) {
          const sideX=a.launchDir.z,sideZ=-a.launchDir.x;
          const relative=delta.x*sideX+delta.z*sideZ;
          const desired=clamp(relative*14+(b.vel.x*sideX+b.vel.z*sideZ),-20,20);
          const correction=desired-(a.vel.x*sideX+a.vel.z*sideZ);
          a.vel.x+=sideX*correction;
          a.vel.z+=sideZ*correction;
          const along=delta.dot(a.launchDir)-(m.melee_hitbox_forward_m || 1.2);
          if(along>.15) {
            const closing=Math.min(18,along*13);
            const extra=Math.max(0,closing-a.vel.dot(a.launchDir));
            a.vel.addScaledVector(a.launchDir,extra);
          }
        }
        if (m.variant==="twinRush") strikeMove=advanceTwinRush(this,a,b,m);
        // The orbiting arm resolves its own swept blade in advanceOrbitArm.
        else if (!bracing && m.variant!=="orbitCut" && contactMove(m) && m.damage > 0 && !(m.variant==="crimsonDive" && a.struckAt.size) && (!m.impactTick || a.frame >= startup+m.impactTick) &&
          (m.variant !== "moonPass" || a.frame >= startup + moonThrustTick) &&
          (m.variant !== "vaultCut" || a.frame >= startup + m.travel.riseTicks)) strikeMove=m;
      }
    }
    const old = (this.motionOrigin ??= v()).copy(a.pos);
    applyLevelFlight(a, wasHurt);
    a.pos.addScaledVector(a.vel, 1 / 60);
    const intendedX=a.pos.x, intendedZ=a.pos.z, intendedY=a.pos.y;
    this.terrain.slide?.(old, a.pos);
    if (m?.swordBeat===1 && strikeMove && Math.hypot(a.pos.x-intendedX,a.pos.z-intendedZ)>.01) {
      a.frame=m.startup_ticks+m.active_ticks;
      a.vel.set(0,0,0);
      strikeMove=null;
    }
    if (a.vel.y > 0 && a.pos.y < intendedY - 1e-6) a.vel.y = 0;
    keepInsideArena(a.pos, this.stage.arena_radius || this.stage.radius);
    const collision = a.down && Math.hypot(a.pos.x-intendedX,a.pos.z-intendedZ)>.006;
    if (collision) {
      const normal=v(a.pos.x-intendedX,0,a.pos.z-intendedZ).normalize(), speed=a.vel.dot(normal);
      if (speed<0) {
        const rebound=!a.ground && -speed>12 && !Number.isFinite(a.lastWallImpact);
        a.vel.addScaledVector(normal,-speed*(rebound?1.32:1));
        if (this.frame-(a.lastWallImpact??-Infinity)>12) {
          a.lastWallImpact=this.frame;
          this.emit("wallImpact",a,{direction:normal.clone().negate(),rebound});
        }
      }
    }
    if (m?.variant==="starLungeRiposte" && a.frame>=m.startup_ticks && a.frame<m.startup_ticks+m.active_ticks &&
        (a.frame-m.startup_ticks)%3===0 && a.pos.distanceToSquared(old)>.01)
      this.emit("courtWake",a,{move:m,pos:old});
    if (m?.variant==="frostSlideCut" && a.frame>=m.startup_ticks && a.frame<m.startup_ticks+m.active_ticks &&
        (a.frame-m.startup_ticks)%3===0 && a.pos.distanceToSquared(old)>.01)
      this.emit("frostWake",a,{move:m});
    if (frostSprinting(a) &&
        a.motionFrame%4===0 && old.distanceToSquared(a.pos)>.004)
      this.emit("frostSprintWake",a,{pos:old});
    const travel = (this.motionTravel ??= v()).set(a.pos.x-old.x,0,a.pos.z-old.z);
    const freeFacing = !m || (!attack && !m.travel?.roll) || (recovering && !plantsFeet(m) && !a.turnShotTicks);
    if (!wasHurt && !a.land && freeFacing && travel.lengthSq() > 1e-7) {
      // A cross-body rainbow Step can leave the chest facing the cancelled
      // strike. Pivot the rig over six ticks while the feet follow actual travel.
      const pivot = a.lockStepPivot && a.mobility==="step" && a.motionFrame<=6;
      turnToward(
        a.face,
        travel,
        pivot ? .45 : a.ground ? 0.34 : 0.27,
        pivot ? .48 : a.ground ? 0.38 : 0.32,
      );
    }
    if (!m && (!wasHurt || a.down) && !collision) {
      a.vel.x = travel.x * 60;
      a.vel.z = travel.z * 60;
      if (a.mobility === "inertiaJump") a.impulse.set(a.vel.x, 0, a.vel.z);
    }
    const curve =
      !a.ground &&
      !wasHurt &&
      travel.lengthSq() > 0.001 &&
      priorVelocity.lengthSq() > 1
        ? clamp(signedHeading(priorVelocity, travel) / 0.066, -1, 1)
        : 0;
    a.bank += (curve - a.bank) * 0.2;
    const power =
      !wasHurt && ((!a.ground && a.mobility === "bd") ||
        (m && (m.travel?.weave || m.travel?.approach) && a.frame >= m.startup_ticks && !recovering))
        ? 1
        : !wasHurt &&
            !a.hot &&
            !a.ground &&
            !m &&
            held.jump && !a.jumpControlsBD &&
            ["free", "inertiaJump"].includes(a.mobility)
          ? 0.4
          : 0;
    a.thrust += (power - a.thrust) * (power > a.thrust ? 0.32 : 0.22);
    if (strikeMove) {
      const heading = m.rush_distance_m ? a.launchDir : a.face;
      const reach = m.melee_hitbox_forward_m || 2.5;
      const radius =
        (m.melee_hitbox_radius_m || 3) * m.visual_size_scale + 0.45;
      const from = old.clone().addScaledVector(heading, reach);
      const to = a.pos.clone().addScaledVector(heading, reach);
      const duel=duelingBlade(a) && this.enemies(a).some(duelingBlade);
      if(duel)this.liveBlades.push({actor:a,move:m,reach});
      // Confirmed rushes stay with their victim. Ordinary swings test both enemies.
      const rush = m.variant === "twinRush";
      for (const victim of rush || m.swordBeat || m.onHitRush || m.variant==="nightfallCut" ? [b] : this.enemies(a)) {
        const last = a.struckAt.get(victim.slot);
        if (!rush && last !== undefined &&
            (!m.melee_rehit_interval_ticks || a.frame-last < m.melee_rehit_interval_ticks)) continue;
        const touchesBody=()=>{
          const near = from.equals(to) ? to : new Line3(from,to).closestPointToPoint(victim.pos,true,v());
          const ray = victim.pos.clone().sub(a.pos), distance = ray.length();
          const clear = this.terrain.clip?.(a.pos.clone().add(v(0,1,0)),ray.normalize(),distance) ?? distance;
          const inner=m.move_id.startsWith("melee") && ray.dot(heading)>0 &&
            new Line3(a.pos,to).closestPointToPoint(victim.pos,true,v()).distanceToSquared(victim.pos)<.55**2;
          return clear >= distance && (m.sonicCone ? sonicConeTouches(old,a,victim,m.sonicCone) :
            m.whipSweepDeg ? whipTouches(a,victim,m) :
            inner || Math.abs(near.y-victim.pos.y) < Math.min(1.7,radius) && near.distanceToSquared(victim.pos) < radius*radius);
        };
        const incoming = rush ? twistImpact(heading,strikeMove.rushHand) : m.variant === "meteorKick" ? heading : undefined;
        const apply=()=>{
          if(!this.hit(a,victim,strikeMove,"contact",incoming)) {
            if(rush && a.move===m)releaseTwinRush(a,m);
            return;
          }
          a.struckAt.set(victim.slot,a.frame);
          if (m.stop_on_contact) a.vel.set(0,0,0);
          if (m.swordBeat===1) a.frame=m.startup_ticks+m.active_ticks;
          if (m.variant==="meteorKick") a.frame=m.startup_ticks+m.active_ticks;
          if (m.swordStroke==="uppercut" && victim.stun) {
            // Carry the two bodies up together for the hook at the top of the rise.
            a.ground=false;
            a.vel.y=victim.vel.y;
            a.passRise=0;
            a.passAirTarget=true;
            a.passFallSpeed=victim.vel.y+(a.frame-m.startup_ticks)*18/60;
          }
          if (m.onHitRush && victim.stun && victim.hp && !victim.down) {
            a.canceledMove=m;
            a.canceledFrame=a.frame;
            a.move=m.onHitRush;
            a.frame=a.move.startup_ticks;
          }
          if (m.shockwave_at === "impact") pulse(this,a,m,victim.pos);
        };
        if(duel && duelingBlade(victim))this.bladeContacts.push({actor:a,move:m,victim,touchesBody,apply});
        else if(touchesBody())apply();
        else if(rush && a.move===m)releaseTwinRush(a,m);
        if (a.move !== m || ((m.variant === "meteorKick" || m.variant==="crimsonDive") && a.struckAt.size)) break;
      }
    }
    if (a.rushClones) advanceRushClones(this,a,fireVsbr);
    if (m && a.move === m) {
      if (a.def.character_id==="rin" && a.frame===sayaSeatFrame(m))
        this.emit("sayaSeat",a,{move:m});
      if (m.nextStage && a.frame === m.startup_ticks + m.active_ticks &&
          (!m.confirmNext || (a.struckAt.has(b.slot) && b.stun && b.hp && !yellowLock(b))))
        a.startMove(m.nextStage, a.castAxis, b, true, "followup");
      else if (a.frame >= m.startup_ticks + m.active_ticks + m.recovery_ticks) a.move = null;
    }
    const floor = this.terrain.height?.(a.pos, old) || 0,
      was = a.ground;
    // A pilot walking down a grass bank follows its grade without another landing recovery.
    const onSlope = was && this.terrain.groundHeight &&
      Math.abs(old.y-this.terrain.groundHeight(old.x,old.z))<.01;
    const drop = onSlope ? .001+.55*Math.hypot(a.pos.x-old.x,a.pos.z-old.z) : .001;
    a.ground = a.pos.y <= floor + drop && a.vel.y <= 0;
    if (was && !a.ground && a.mobility==="bd" && (a.def.behaviorId ?? a.def.character_id)==="pyro_f") movingState(a,"coast");
    if (a.ground) {
      a.levelFlight = null;
      a.launchRecoverable = false;
      const impactSpeed = Math.max(0, -a.vel.y);
      a.pos.y = floor;
      a.vel.y = 0;
      if (a.down && a.downLandedAt === null) a.downLandedAt = a.time;
      // These landings lead directly into the authored shooting cancel window.
      const skillLanding=(m?.variant==="auroraLance" || m?.variant==="frostFanVault") && a.frame>=m.startup_ticks &&
        a.frame<m.startup_ticks+m.active_ticks && !a.hot;
      if ((!was && !skillLanding) || (a.hot && !a.land && !["step","shield","shieldRecovery"].includes(a.mobility))) {
        if (a.mobility !== "step" && a.mobility !== "stepBrake") movingState(a);
        a.land = landingRecovery(a);
        a.landingLength = a.land;
        a.landingSpeed = impactSpeed;
        const heavy = a.land >= 30 || a.hot;
        this.emit("land", a, { heavy, frames: a.land });
        if (!was && m?.variant === "dragonVaultSlam" && a.move === m && a.frame >= m.super_armor_start_tick) {
          // A raised platform can end the plunge before its flat-ground release tick.
          a.frame = Math.max(a.frame,m.startup_ticks + m.active_ticks - 1);
          pulse(this,a,m,a.pos);
        }
        if (heavy) this.emit("landHeavy", a, { frames: a.land });
        if (!a.land) a.hot = false;
        if (a.pendingLanding) {
          pulse(this, a, a.pendingLanding, a.pos);
          a.pendingLanding = null;
        }
      } else if (!spent && !a.land)
        a.boost = Math.min(a.def.boost_max, a.boost + 1);
    }
    a.flightBlend += ((a.ground || a.down ? 0 : 1) - a.flightBlend) * 0.24;
    const stride = travel.length();
    const walking =
      a.ground && a.mobility === "free" && !a.land && !a.stun && !a.down;
    a.gaitSpeed +=
      (Math.min(1, walking ? (stride * 60) / a.def.move_speed_ground : 0) -
        a.gaitSpeed) *
      0.32;
    if (walking) a.gaitCycle += stride / jogStride(a.def.move_speed_ground, stride * 60, a.def.character_id);
    if (wasAwake) {
      a.awake--;
      if (!a.awake && a.hp > 0) this.emit("awakenEnd", a);
    }
  }
}
