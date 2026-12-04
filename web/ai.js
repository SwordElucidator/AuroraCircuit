import { CHARGE_TICKS, canAimAt, lockBroken } from "./combat.js";
import { NightmareTactics } from "./nightmare-tactics.js";
import { wardRiposteReady } from "./court-magic.js";
import { boostDashCost, mayAttack, stepCost } from "./locomotion.js";
export const levels = ["Easy", "Normal", "Hard", "Expert", "Nightmare"];
const delay = [21, 15, 9, 6, 4],
  error = [0.3, 0.18, 0.08, 0.03, 0],
  threshold = [0.9, 0.6, 0.4, 0.3, 0.2];
export class Cpu {
  constructor(level = 1, random = Math.random) {
    this.level = level;
    this.tactics = level === 4 ? new NightmareTactics() : null;
    this.random = random;
    this.next = 0;
    this.until = 0;
    this.action = "";
    this.evadeAt = 0;
    this.charging = false;
    this.nextDash = 20;
    this.nextSwitch = 45;
    this.dashCount = 0;
    this.dashAxis = { x: 0, z: 0 };
  }
  sample(w, a = w.f[1]) {
    const input = this.chooseAction(w, a);
    if (this.tactics) return this.tactics.input(this,w,a,input);
    if (this.level === 0 || a.dead || a.stun || a.stop || a.down || a.spawnGuard ||
        a.land || a.hot || a.mobility.startsWith("shield") || a.mobility.startsWith("step") ||
        input.press?.some(key => ["awaken", "step", "shield"].includes(key))) return input;
    const b = a.opponent, m = a.move;
    if (!m && w.f.length === 4 && w.frame >= this.nextSwitch && !a.available("ultimate")) {
      this.nextSwitch = w.frame + 45 + a.slot * 3;
      const other = w.enemies(a).find(enemy => enemy !== b && canAimAt(a, enemy, a.kit.main_shot));
      if (other && (!canAimAt(a, b, a.kit.main_shot) ||
          other.pos.distanceTo(a.pos) + 6 < b.pos.distanceTo(a.pos))) {
        return { ...input, held: { main_shot: !!a.held.main_shot }, releaseShot: false, press: ["lock"] };
      }
    }
    if (b.dead || !a.lock || m?.ultimateName || input.held.awaken ||
        (a.available("ultimate") && a.pos.distanceTo(b.pos) <= a.ultimate.aiRange)) return input;
    const held = input.held.main_shot ? { main_shot: true } : {};
    if (a.mobility === "bd" && !m) {
      const drift = { ...this.dashAxis, held };
      if (!mayAttack(a)) {
        held.jump = a.motionFrame < 3;
        return drift;
      }
      if (a.charge >= CHARGE_TICKS && !held.main_shot) return input;
      if (this.dashCount % 4 === 0 && a.motionFrame === 5 && a.boost > 55 && a.pos.y < b.pos.y + 2)
        return { ...drift, press: ["jump"] };
      // Keep a charge or a role-specific attack when it can be used on this pass.
      if (input.press?.length || input.releaseShot || held.main_shot) return input;
      if (a.available("main_shot") && canAimAt(a, b, a.kit.main_shot)) drift.releaseShot = true;
      return drift;
    }
    if (w.frame < this.nextDash + a.slot * 2 || a.boost < 62 || input.held.jump ||
        (a.charge >= CHARGE_TICKS && (!held.main_shot || input.press?.length))) return input;
    // Finish the payload and confirmed combo before cancelling recovery with BD.
    if (m) {
      if (!a.moveSpent || a.frame < m.startup_ticks + m.active_ticks) return input;
      if (a.frame < m.cancel_window_end && (m.move_id !== "main_shot" || a.confirmedMelee() ||
          a.frame < m.cancel_window_start || input.press?.some(key => m.cancel_routes?.includes(key)) ||
          (input.releaseShot && m.cancel_routes?.includes("main_shot")))) return input;
    }
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, gap = Math.hypot(dx, dz);
    if (gap < 3.8 || b.down || b.wake || b.spawnGuard) return input;
    const closeIn = ["dual_k", "polearm_z", "knight_x", "rin", "yura"].includes(a.def.character_id);
    const radial = gap > (closeIn ? 6 : 20) ? 1 : gap < 9 ? -.48 : .24;
    const side = (this.dashCount + a.slot) % 2 ? -1 : 1;
    const length = gap * Math.hypot(radial, 1);
    this.dashAxis = { x: (radial * dx + side * dz) / length, z: (radial * dz - side * dx) / length };
    this.nextDash = w.frame + 19 + (4 - this.level) ** 2 * 5 + Math.floor(this.random() * 16);
    this.dashCount++;
    return { ...this.dashAxis, held: { ...held, jump: true, boost: true }, press: ["boost"] };
  }
  chooseAction(w, a) {
    const behaviorId=a.def.behaviorId ?? a.def.character_id;
    if ((a.stun || a.down) && a.hp > 0 && !a.dead && !a.awake && !a.spawnGuard &&
        a.aw >= a.def.awaken_max && w.frame >= this.next && 1 - a.hp / a.def.hp_max >= threshold[this.level]) {
      this.action = "";
      this.next = w.frame + delay[this.level];
      return {held:{}, press:["awaken"]};
    }
    const b = a.opponent,
      dir = b.pos.clone().sub(a.pos).setY(0),
      dist = dir.length();
    dir.normalize();
    const mid = Math.max(0, 1 - Math.abs(dist - 15) / 12),
      melee = Math.max(0, 1 - dist / 8),
      hp = a.hp / a.def.hp_max,
      bg = a.boost / a.def.boost_max;
    const profiles = {
      gi_lumine:[mid+.22,melee*1.05,dist<36?1.08:.42,b.land?1.18:.60],
      ak_amiya:[mid,melee*.72,dist>6 && dist<35 ? 1.55 : .58,dist>8 ? 1.20 : .45],
      sylvie:[mid*.69,melee*1.36,dist<15 ? 1.44 : .42,dist>5 && dist<20 ? 1.18 : .38],
      meridian:[mid*.83,melee*1.14,dist<35 && dist>8 ? 1.15 : .40,dist<23 ? 1.27 : .18],
      noel: [mid*.86,melee*1.1,b.land || b.mobility==="shield" ? 1.48 : mid*.58,dist<13 ? 1.08 : .22],
      yura: [mid*.45,melee*1.35,dist>5 && dist<14 ? 1.2 : .30,bg*.76],
      suzune: [b.distracted ? .52 : .8, melee*.64, dist>7 && dist<34 ? (b.stun || b.land ? 1.30 : .86) : .15, bg*.54],
      rin: [dist < 20 ? .43 : .05, 1.24*melee, dist>6 && dist<11 ? .96 : .09, bg*.70],
      melody: [dist<40 ? .78 : .3, melee*.88, b.land || b.stun ? 1.18 : mid*.47, bg*.76],
      eleanor: [mid*.9+.2,melee*.8,dist>8 && dist<26 ? .93 : .12, bg*.35],
      chloe: [mid*.94+.14, melee*.86, dist>9 && dist<38 ? .78 : .18, bg*.4],
      caster_a: [
        mid * 0.9 + bg * 0.1,
        melee * 0.4,
        hp < 0.5 ? mid * 0.6 : 0.2,
        (1 - mid) * bg,
      ],
      dual_k: [mid * 0.4, melee, hp < 0.4 ? melee * 0.7 : 0.3, mid * bg],
      polearm_z: [
        mid * 0.5,
        melee * 0.9 + (1 - melee) * 0.2,
        hp < 0.5 ? melee * 0.55 : 0.25,
        mid * bg,
      ],
      mecha_s: [
        mid * 0.5,
        melee,
        hp < 0.4 ? melee * 0.75 : 0.3,
        mid * bg * 1.2,
      ],
      knight_x: [mid * 0.7, melee * 0.7, mid * 0.4, (hp < 0.3 ? 1 : 0.5) * bg],
      pyro_f: [
        mid * 0.85,
        melee * 0.7,
        hp < 0.45 ? mid * 0.45 : 0.2,
        (1 - mid) * bg,
      ],
    };
    const [gun, blade, special, dash] = profiles[behaviorId],
      close =
        blade > gun ||
        ["dual_k", "polearm_z", "mecha_s", "rin", "yura"].includes(behaviorId);
    const radial = close ? +(dist > 4) : dist < 12 ? -1 : +(dist > 22),
      juke = Math.sin(w.frame * 0.06) * 0.7;
    const selene = behaviorId === "caster_a";
    const chloe = behaviorId === "chloe";
    const highCleave=chloe && b.pos.y>a.pos.y+3 && canAimAt(a,b,a.kit.special_melee) &&
      a.pos.distanceTo(b.pos)<=a.kit.special_melee.sword_length_m;
    const lily = a.def.has_mecha_form;
    const vortexTarget=lily && !a.form && this.level>=3 && dist<=3.4 && Math.abs(b.pos.y-a.pos.y)<1.2;
    const pulseTarget=lily && a.form && this.level>=3 && dist<=11 && (b.move || b.vel.dot(dir)<-3);
    const arcTarget = lily && a.form && dist >= 17 && dist <= 48 && canAimAt(a,b,a.kit.charge_shot.branch);
    const longYan = behaviorId === "polearm_z";
    const seraphina = behaviorId === "knight_x";
    const yukino = behaviorId === "pyro_f";
    const fanRetreat=yukino && this.level>=3 && dist<10 && (b.mobility==="bd" || b.vel.dot(dir)<-3);
    const slideEntry=yukino && this.level>=3 && dist>=7.8 && dist<=10.3 && Math.abs(a.pos.y-b.pos.y)<1 &&
      !b.frozen && (b.land || b.move?.is_ashidome);
    const kunaiTarget = yukino && canAimAt(a,b,a.kit.special_shot) &&
      (b.frozen || (dist >= 7 && dist <= 28 && Math.abs(b.vel.x*dir.z-b.vel.z*dir.x) > 2));
    const shadowEntry = seraphina && dist >= 9 && dist <= 17 && canAimAt(a,b,a.kit.sub_shot);
    const diveTarget=seraphina && dist<=14 && Math.abs(b.pos.y-a.pos.y)<1.5 &&
      !!b.move && !b.stun && canAimAt(a,b,a.kit.special_melee.branch);
    const salvoTarget=seraphina && dist>=15 && Math.abs(b.vel.x*dir.z-b.vel.z*dir.x)>2 &&
      canAimAt(a,b,a.kit.special_shot.branch);
    const sweepTarget = longYan && dist >= 12 && dist <= a.kit.special_shot.branch.beam_length_m &&
      canAimAt(a,b,a.kit.special_shot.branch) && Math.abs(b.vel.x*dir.z-b.vel.z*dir.x)>2;
    const vaultTarget = longYan && this.level>=3 && dist>=6 && dist<=15 &&
      canAimAt(a,b,a.kit.special_melee.branch) && !b.stun &&
      (b.pos.y-a.pos.y>1.4 || b.move?.move_id.endsWith("_shot"));
    const lanceTarget = selene && dist >= 15 && canAimAt(a,b,a.kit.charge_shot) &&
      Math.abs(b.vel.x*dir.z - b.vel.z*dir.x) > 2;
    const auroraTarget = selene && dist<=14 && Math.abs(b.pos.y-a.pos.y)<1.6 &&
      (dist>=9 || (b.move && dist>3)) && canAimAt(a,b,a.kit.special_melee.branch);
    const guardTarget = selene && canAimAt(a,b,a.kit.sub_shot.extraBranches.find(m=>m.funnel_orbit_guard)) &&
      (dist < 10 || b.move || b.mobility === "bd");
    const c = {
      x: dir.x * radial - dir.z * juke,
      z: dir.z * radial + dir.x * juke,
      held: {},
    };
    const eleanor=behaviorId==="eleanor";
    const strafe=b.vel.x*dir.z-b.vel.z*dir.x;
    const musician=behaviorId==="suzune";
    const glissTarget=musician && this.level>=3 && dist>=10 && dist<=26 && Math.abs(strafe)>2 &&
      Math.abs(b.pos.y-a.pos.y)<1.7 && canAimAt(a,b,a.kit.special_melee.branch);
    const slideTarget=musician && this.level>=3 && !glissTarget && dist>=8.5 && dist<=12.3 &&
      Math.abs(b.pos.y-a.pos.y)<1.1 && canAimAt(a,b,a.kit.special_melee.extraBranches[0]);
    if (musician && this.level>=3 && a.move?.variant==="powerSlideStrum") {
      c.x=c.z=0;
      if (a.confirmedMelee()) {
        if (dist<3.3) {c.x=dir.x;c.z=dir.z;c.press=["melee"];}
        else if (a.available("sub_shot")) c.press=["sub_shot"];
      }
      return c;
    }
    if (musician && this.level>=3 && a.move?.variant==="resonanceDome" && !a.move.ultimateName) {
      c.x=c.z=0;
      if (b.stun && a.frame>=a.move.cancel_window_start &&
          w.weapons.some(s=>s.type==="resonanceDome" && s.a===a && s.victims.has(b))) {
        if (a.available("main_shot")) c.releaseShot=true;
        else if (a.available("sub_shot")) c.press=["sub_shot"];
      }
      return c;
    }
    const haloTarget=eleanor && this.level>=3 && dist>=8 && dist<=30 && Math.abs(strafe)>2 &&
      Math.abs(b.pos.y-a.pos.y)<2 && canAimAt(a,b,a.kit.special_melee.branch);
    const lungeTarget=eleanor && this.level>=3 && !haloTarget && dist>=4 && dist<=11.5 &&
      Math.abs(b.pos.y-a.pos.y)<1.2 && canAimAt(a,b,a.kit.special_melee.extraBranches[0]);
    if (eleanor && this.level>=3 && a.move?.variant==="starLungeRiposte" && a.confirmedMelee()) {
      c.x=c.z=0;
      c.press=[dist<3 || !a.available("sub_shot") ? "melee" : "sub_shot"];
      return c;
    }
    if (eleanor && this.level>=3 && wardRiposteReady(a)) {
      c.x=c.z=0;
      if (dist<5) c.press=["melee"];
      else if (a.available("special_melee")) {
        c.press=["special_melee"];
        if (haloTarget) c.specialMeleeAxis={x:dir.z*Math.sign(strafe),z:-dir.x*Math.sign(strafe)};
      } else c.releaseShot=true;
      return c;
    }
    if (this.charging) c.held.main_shot = true;
    if (a.mobility === "shield" || a.mobility === "shieldRecovery") {
      c.x=c.z=0;
      c.held.up = a.mobility === "shield" && a.motionFrame < 24;
      return c;
    }
    if (behaviorId==="sylvie" && this.level>=3 && !a.move && !a.stun && !a.down) {
      if (dist<16 && a.available("sub_shot") && b.move?.move_id==="main_shot") {
        c.press=["sub_shot"];c.subAxis={x:0,z:0};return c;
      }
      if (a.phantomTicks && !b.down && !b.wake) {
        if (dist<=a.kit.sub_shot.branch.whipReach && Math.abs(b.pos.y-a.pos.y)<1.2 && a.available("sub_shot")) {
          c.press=["sub_shot"]; c.subAxis={x:dir.z,z:-dir.x};return c;
        }
        if (dist>=12 && dist<=28 && a.available("special_melee") && canAimAt(a,b,a.kit.special_melee)) {
          c.press=["special_melee"];return c;
        }
        if (dist>7 && dist<36 && a.available("special_shot") && canAimAt(a,b,a.kit.special_shot)) {
          c.press=["special_shot"];return c;
        }
      }
      if (!a.phantomTicks && dist<22 && a.available("special_melee")) {c.press=["special_melee"];return c}
    }
    if (behaviorId==="noel" && this.level>=3 && !a.move && !a.down && !a.stun) {
      const incoming=w.weapons.find(s=>s.a.team!==a.team && s.type==="bolt" && s.locked && s.b===a && s.pos.distanceTo(a.pos)<12);
      if ((incoming || (dist<=18 && b.mobility!=="shield" && !b.down && !b.wake && Math.abs(b.pos.y-a.pos.y)<3)) && a.available("special_melee")) {
        c.press=["special_melee"];return c;
      }
      if (b.mobility==="shield" && !b.awake && dist<36 && a.available("sub_shot")) {
        c.press=["sub_shot"];return c;
      }
    }
    if (behaviorId==="yura" && this.level>=3 && !a.move?.ultimateName) {
      const m=a.move, window=m && a.moveSpent && a.frame>=m.cancel_window_start && a.frame<m.cancel_window_end;
      const canLink=key=>(!m || (window && m.cancel_routes?.includes(key))) && a.available(key);
      const rush=dist<7 && (b.move?.move_id.startsWith("melee") || b.move?.rush_distance_m || b.mobility==="bd");
      const incoming=w.weapons.some(s=>s.type==="bolt" && s.a.team!==a.team &&
        s.dir.dot(a.face)<-.5 && s.pos.distanceTo(a.pos)<10 && s.dir.dot(a.pos.clone().sub(s.pos).normalize())>.89);
      if ((rush || incoming || (b.move?.is_beam && dist<18)) && canLink("sub_shot")) {
        c.subAxis={x:-dir.x,z:-dir.z}; c.press=["sub_shot"];
        return c;
      }
      if (m && (m.wardPulse || ["moonVault","main_shot","charge_shot"].includes(m.variant || m.move_id))) {
        if (canLink("special_melee") && canAimAt(a,b,a.kit.special_melee)) c.press=["special_melee"];
        else if (canLink("special_shot")) c.press=["special_shot"];
        else if (canLink("main_shot")) c.releaseShot=true;
        return c;
      }
    }
    if (radial && w.terrain.clip && a.ground && !a.move && !a.stun && !a.down) {
      const direction = dir.clone().set(c.x, 0, c.z).normalize();
      const origin = a.pos.clone();
      origin.y += 0.68;
      if (w.terrain.clip(origin, direction, 2.1) < 2.1) {
        const side = direction.clone().set(-direction.z, 0, direction.x);
        const left = w.terrain.clip(origin, side, 4);
        const right = w.terrain.clip(origin, side.clone().negate(), 4);
        if (right > left) side.negate();
        c.x = side.x;
        c.z = side.z;
        if (a.boost >= 35) c.held.jump = true;
      }
    }
    const canShield = this.level >= 2 && !a.move && !a.spawnGuard &&
      !a.cloak && ["free","coast","inertiaJump"].includes(a.mobility);
    const canStep = !a.hot && a.boost >= stepCost(a);
    const canRoll = a.kit.special_melee.variant==="vectorRoll" && a.available("special_melee");
    if (
      w.frame >= this.evadeAt &&
      (canShield || canStep || canRoll) &&
      !a.land &&
      !a.stun &&
      !a.down
    ) {
      const threat = w.weapons.find((s) => {
        if (s.type !== "bolt" || s.b !== a || !s.locked || s.returning)
          return false;
        const to = a.pos.clone().sub(s.pos);
        to.y += 1;
        const distance = to.length();
        return (
          distance > 2 &&
          distance < 6 + this.level * 1.5 &&
          to.dot(s.dir) > distance * 0.92
        );
      });
      if (threat) {
        this.evadeAt = w.frame + 90 - this.level * 10;
        if (this.random() >= error[this.level]) {
          if (canShield && !canStep && threat.dir.dot(dir) < -.65) {
            c.x=c.z=0;
            c.press=["shield"];
            c.held.up=true;
            return c;
          }
          if (canStep || canRoll) {
            const side = juke >= 0 ? 1 : -1;
            c.x = side * threat.dir.z;
            c.z = -side * threat.dir.x;
            c.press = [canRoll ? "special_melee" : "step"];
            return c;
          }
        }
      }
    }
    if (a.move?.ultimateName) return c;
    if (behaviorId === "melody" && this.level >= 3 && !this.charging) {
      const m=a.move;
      if (m?.variant==="fullSpectrum") return c;
      const window=m && a.moveSpent && a.frame>=m.cancel_window_start && a.frame<m.cancel_window_end;
      if (m?.variant==="wingCrossBlitz") {
        if (window && a.confirmedMelee()) {
          c.x=dir.x; c.z=dir.z;
          c.press=["melee"];
        }
        return c;
      }
      const threatened=dist<9 && (b.move?.move_id.startsWith("melee") || b.move?.rush_distance_m || b.mobility==="bd");
      if (threatened && (!m || (window && m.cancel_routes?.includes("special_melee"))) && a.available("special_melee")) {
        c.specialMeleeAxis={x:-dir.x,z:-dir.z};
        c.press=["special_melee"];
        return c;
      }
      if (!m && dist>=5 && dist<=12 && Math.abs(b.pos.y-a.pos.y)<1.2 &&
          (b.land || b.stun || b.move?.is_ashidome) && a.available("special_melee") && canAimAt(a,b,a.kit.special_melee.extraBranches[0])) {
        c.specialMeleeAxis={x:dir.x,z:dir.z};
        c.press=["special_melee"];
        return c;
      }
      const next=m?.move_id==="main_shot" ? "special_melee" : m?.move_id==="special_melee" ? "sub_shot"
        : m?.variant==="twinRail" ? "special_shot" : null;
      if (next && a.available(next)) {
        if (window) {
          if (next==="special_melee") c.specialMeleeAxis={x:dir.z,z:-dir.x};
          c.press=[next];
        }
        return c;
      }
    }
    if (this.level>=3 && behaviorId==="rin") {
      const m=a.move;
      const inWindow=m && a.moveSpent && a.frame>=m.cancel_window_start && a.frame<m.cancel_window_end;
      if (m===a.kit.special_shot && inWindow && canAimAt(a,b,a.kit.main_shot)) {
        c.x=c.z=0;
        if (dist<5) c.press=["melee"];
        else if (a.available("sub_shot")) c.press=["sub_shot"];
        else if (a.charge<CHARGE_TICKS) c.releaseShot=true;
        return c;
      }
      if (m===a.kit.sub_shot && this.charging) {
        if (inWindow && a.charge>=CHARGE_TICKS && dist<19 && canAimAt(a,b,a.kit.charge_shot) &&
            w.events.some(e=>e.type==="hit" && e.attacker===a && e.a===b && e.move===m && b.stun)) {
          this.charging=false; this.action=""; c.held.main_shot=false;
        }
        return c;
      }
      if (!m && !a.stop && !a.stun && !a.land && !a.down && !a.available("ultimate") &&
          a.aw<a.def.awaken_max && dist>=7 && dist<=16 &&
          !b.stun && a.available("sub_shot") && canAimAt(a,b,a.kit.charge_shot)) {
        // Hold the firing line while stocking CS. The wave has time to reach
        // this range before the end of its cancel window.
        this.charging=true; c.held.main_shot=true;
        c.x=-dir.z*juke*.52; c.z=dir.x*juke*.52;
        if (a.charge>=CHARGE_TICKS) { c.press=["sub_shot"]; c.subAxis={x:0,z:0}; }
        return c;
      }
    }
    if (chloe && a.move && a.moveSpent) {
      const m=a.move, inWindow=a.frame>=m.cancel_window_start && a.frame<m.cancel_window_end;
      if (((m.skillCancel==="sub_shot" && a.confirmedMelee() && a.frame<m.cancel_window_end &&
            (a.boost<a.def.boost_max*.45 || m.move_id==="melee_2")) ||
           ((m.variant==="horizon" || m.variant==="horizonVertical") && inWindow && !b.down)) && a.available("sub_shot")) {
        const retreat=a.available("sub_shot",a.kit.sub_shot.branch) && dist<13;
        c.subAxis={x:retreat ? -dir.x : 0,z:retreat ? -dir.z : 0};
        c.press=["sub_shot"];
        return c;
      }
      if (m.cloak_ticks && inWindow && canAimAt(a,b,a.kit.special_shot)) {
        const next=highCleave ? "special_melee" : dist<5 ? "melee" : b.stun || b.land ? "special_melee" : "special_shot";
        if (a.available(next) && (highCleave || dist>=5 || b.stun || b.land)) {
          if(next==="special_melee" && !highCleave) c.specialMeleeAxis={x:dir.z,z:-dir.x};
          c.x=c.z=0; c.press=[next];
          return c;
        }
      }
    }
    if (lily && a.moveSpent && a.move && a.frame >= a.move.cancel_window_start && a.frame < a.move.cancel_window_end) {
      if (!a.form && (a.move.move_id==="main_shot" || ["roseSnipe","roseWhipVortex"].includes(a.move.variant)) && a.available("sub_shot")) {
        c.press=["sub_shot"];
        return c;
      }
      if (a.form && ["charge_shot","special_shot"].includes(a.move.move_id) &&
          a.available("special_melee") && canAimAt(a,b,a.kit.special_melee)) {
        c.x=c.z=0;
        c.press=["special_melee"];
        return c;
      }
      if (a.move.variant==="wingPulseBackflip" && a.available("special_shot")) {
        c.press=["special_shot"];
        return c;
      }
      if (a.move.variant==="roseForm" && canAimAt(a,b,a.kit.main_shot) && a.available("main_shot")) {
        c.releaseShot=true;
        return c;
      }
    }
    if (lily && a.move && (["roseForm","meteorKick","roseSnipe","roseWhipVortex","wingPulseBackflip"].includes(a.move.variant) ||
        (a.form && ["charge_shot","special_shot"].includes(a.move.move_id)))) return c;
    if (a.move?.variant==="frostFanVault") {
      c.x=c.z=0;
      if (a.weaponCancelRoutes()?.includes("special_shot") && a.available("special_shot")) c.press=["special_shot"];
      return c;
    }
    if (a.move?.variant==="frostSlideCut") {
      c.x=c.z=0;
      if (a.confirmedMelee()) c.press=["melee"];
      return c;
    }
    if (yukino && a.move?.move_id==="special_melee" && a.frame<a.move.cancel_window_end) {
      c.x=dir.z; c.z=-dir.x;
      if (a.confirmedMelee() && kunaiTarget && a.available("special_shot")) c.press=["special_shot"];
      else if (a.frame>=a.move.cancel_window_start && a.available("sub_shot")) c.press=["sub_shot"];
      return c;
    }
    if (yukino && a.move?.move_id==="main_shot" && a.moveSpent &&
        a.frame>=a.move.cancel_window_start && a.frame<a.move.cancel_window_end && b.frozen &&
        a.available("special_melee") && canAimAt(a,b,a.kit.special_melee)) {
      c.specialMeleeAxis={x:0,z:0}; c.press=["special_melee"];
      return c;
    }
    if (seraphina && a.move?.move_id==="special_melee" && a.confirmedMelee() && a.frame<a.move.cancel_window_end) {
      c.x=c.z=0;
      if (!a.bufferedBranch) c.press=[a.available("special_shot") ? "special_shot" : "melee"];
      return c;
    }
    if (a.move?.variant==="crimsonStep" && a.frame>=a.move.cancel_window_start && canAimAt(a,b,a.kit.special_melee)) {
      c.x=c.z=0;
      c.press=[a.available("special_melee") ? "special_melee" : "melee"];
      return c;
    }
    if (longYan && a.move?.move_id==="main_shot" && a.frame<a.move.cancel_window_end &&
        a.available("special_melee") && dist<=a.kit.special_melee.max_distance_m && canAimAt(a,b,a.kit.special_melee)) {
      // Keep the conversion window open while the spear-bolt is in flight.
      if (b.stun && a.moveSpent && a.frame>=a.move.cancel_window_start) {
        c.specialMeleeAxis={x:0,z:0}; c.press=["special_melee"];
      }
      return c;
    }
    if (longYan && a.move?.move_id==="special_melee" && a.confirmedMelee() &&
        a.frame<a.move.cancel_window_end) {
      c.x=c.z=0;
      if (!a.bufferedBranch) c.press=[a.move.variant==="dragonVaultSlam" && dist>3.3 && a.available("sub_shot") ? "sub_shot" : "melee"];
      return c;
    }
    if (behaviorId === "dual_k" && a.move?.move_id === "charge_shot" &&
        a.moveSpent && a.frame >= a.move.cancel_window_start && a.frame < a.move.cancel_window_end &&
        a.available("special_melee") && dist <= a.kit.special_melee.max_distance_m &&
        a.lock && !b.down && !b.wake && !b.spawnGuard && !b.cloak && !lockBroken(b) &&
        (b.stun || b.land)) {
      c.specialMeleeAxis={x:0,z:0};
      c.press = ["special_melee"];
      return c;
    }
    if (a.move?.meleeBranch && a.move.cancel_window_end && a.confirmedMelee() &&
        a.frame <= a.move.cancel_window_start && !a.bufferedBranch) {
      const skill = a.move.skillCancel;
      c.press = [this.level >= 2 && skill && a.available(skill) ? skill : "melee"];
      return c;
    }
    if (a.canLinkMelee() && dist < 6) { c.press = ["melee"]; return c; }
    if (a.canFollowUp("sub_shot") && a.frame >= 17 && dist > 9 && dist <= a.move.followup.red_lock_range_m) {
      c.press = ["sub_shot"];
      return c;
    }
    if (this.charging) {
      if (arcTarget) { c.x=dir.z*.55; c.z=-dir.x*.55; }
      if (a.charge >= CHARGE_TICKS && !a.stun && !a.down && !a.dead && !a.stop &&
          !a.spawnGuard && !a.land && !a.hot && !a.move && mayAttack(a)) {
        this.charging = false;
        c.held.main_shot = false;
        if (arcTarget) { c.x=-dir.x; c.z=-dir.z; }
        else if (selene) {
          c.x = lanceTarget ? dir.z : 0;
          c.z = lanceTarget ? -dir.x : 0;
        }
        this.next = w.frame + delay[this.level];
        this.action = "";
      }
      return c;
    }
    if (w.frame >= this.next) {
      this.next = w.frame + 12 + delay[this.level];
      this.until = w.frame + 6;
      const maneuver = close ? dist > 6 : dist < 8 || dist > 26;
      const scores = {
        main_shot: gun,
        melee: blade,
        special_shot: special,
        boost: maneuver ? Math.max(dash, bg * 0.85) : 0,
      };
      // Let the utility selector consider ready kit-specific tools through the same input path.
      if (!a.def.has_mecha_form && a.available("sub_shot") && w.frame > 90)
        scores.sub_shot = .56 * (.8 + .2 * Math.sin(w.frame));
      if(behaviorId==="eleanor" && a.available("sub_shot") &&
        (b.move?.is_beam || (b.move?.move_id.startsWith("melee") && dist<5))) scores.sub_shot=1.4;
      if (a.available("special_melee") && dist < 9) scores.special_melee = 0.78;
      if (a.def.has_mecha_form) {
        const art=a.kit.special_melee;
        scores.special_melee = a.form ? (dist>5 && dist<=art.red_lock_range_m ? 1.12 : .12)
          : dist>=24 && dist<=art.red_lock_range_m ? 1.17 : .30;
        if (!a.form && dist<25 && w.frame>90) scores.sub_shot=1.18;
      }
      if (behaviorId === "suzune") {
        if (a.available("sub_shot")) scores.sub_shot=dist>=6 && dist<=32 ? 1.12 : .20;
        if (a.available("special_melee"))
          scores.special_melee=w.enemies(a).some(enemy=>enemy.hp && !enemy.dead && !enemy.down &&
            !enemy.wake && !enemy.spawnGuard && !enemy.stun && enemy.pos.distanceTo(a.pos)<10) ? 1.55 : glissTarget || slideTarget ? 1.48 : 0;
      }
      if (behaviorId === "yura") {
        if (dist<13 && a.available("sub_shot")) scores.sub_shot=b.move && !b.stun ? 1.28 : .68;
        if (a.available("special_melee") && a.pos.distanceTo(b.pos)<=a.kit.special_melee.red_lock_range_m &&
            !b.down && !b.wake && !b.spawnGuard && !lockBroken(b) && !b.cloak)
          scores.special_melee=dist>=12 || b.stun || !b.ground ? 1.40 : .92;
      }
      if (behaviorId==="meridian" && a.available("special_melee") && dist<16 && !a.syncTicks && !b.down)
        scores.special_melee=1.31;
      // Catch a lateral approach with the two return lanes.
      const orbit = a.kit.sub_shot.branch?.variant === "orbitBlades" && dist >= 7 && dist <= 17 &&
        Math.abs(b.vel.x * dir.z - b.vel.z * dir.x) > 3 && !b.down && !b.wake;
      const closing = behaviorId==="dual_k" && !b.down && !b.wake &&
        (b.vel.dot(dir)<-3 || (dist<9 && b.move?.move_id.startsWith("melee")));
      this.mirage = closing && dist<=9;
      this.crossCut = closing && dist>9 && dist<=23;
      if (this.mirage) scores.special_melee=1.50;
      if (this.crossCut) scores.special_shot=1.43;
      if (orbit) scores.sub_shot = 1.24;
      if (behaviorId === "rin") {
        scores.sub_shot = dist >= 8 && dist <= 30 && !b.stun && !b.down ? 1.08 : .04;
        if (this.level>=3 && dist>16 && dist<=22 && a.available("special_shot") && !b.stun && !b.down)
          scores.special_shot=1.22;
        if (dist >= 7 && dist < 25 && a.available("charge_shot"))
          scores.charge_shot = b.stun || !a.available("sub_shot") ? 1.25 : .80;
        if (a.available("special_melee") && dist > 5 && dist < 12) scores.special_melee = 1.12;
      }
      if (a.kit.special_melee.variant==="starCrown" && a.available("special_melee"))
        scores.special_melee=haloTarget ? 1.36 : lungeTarget ? 1.48 : dist>=18 && dist<=a.kit.special_melee.red_lock_range_m ? .98 : 0;
      if (behaviorId === "chloe" && a.available("special_melee") && dist > 12 && dist < 37)
        scores.special_melee = b.stun || b.land ? 1.3 : .65;
      if(highCleave) scores.special_melee=1.52;
      if (behaviorId !== "rin" && a.available("charge_shot") && dist > 24) scores.charge_shot = 0.72;
      if ((vortexTarget || pulseTarget) && a.available("special_melee")) scores.special_melee=1.55;
      if (auroraTarget && a.available("special_melee")) scores.special_melee=1.53;
      if (selene && dist<3 && !b.move && canAimAt(a,b,a.kit.melee)) scores.melee=1.48;
      if (lanceTarget) scores.charge_shot = 1.18;
      if (arcTarget) scores.charge_shot = 1.32;
      if (lily && a.form && dist >= 11 && dist <= 30 && (b.land || b.stun)) scores.special_shot = 1.45;
      if (longYan && !b.stun && dist>4 && dist<=a.kit.special_melee.max_distance_m && a.available("special_melee"))
        scores.main_shot=1.10;
      if (diveTarget) scores.special_melee=1.48;
      if (salvoTarget) scores.special_shot=1.36;
      if (sweepTarget) scores.special_shot=1.34;
      if (vaultTarget) scores.special_melee=1.52;
      if (guardTarget && a.available("sub_shot")) scores.sub_shot = 1.32;
      if (shadowEntry && a.available("sub_shot")) scores.sub_shot=1.16;
      if (chloe && dist<9 && b.move && !b.stun && a.available("sub_shot")) scores.sub_shot=1.4;
      if (kunaiTarget) scores.special_shot=1.26;
      if (slideEntry) scores.sub_shot=1.47;
      if (fanRetreat) scores.special_melee=1.53;
      if (yukino && dist<6 && b.move && !b.stun && a.available("sub_shot")) scores.sub_shot=1.48;
      const ranked = Object.keys(scores)
        .filter((k) => k === "boost" ? this.level === 0 && a.boost >= boostDashCost(a,c) : a.available(k))
        .sort((x, y) => scores[y] - scores[x]);
      this.action = ranked[0] || "";
      if (ranked.length > 1 && this.random() < error[this.level])
        this.action =
          ranked[1 + Math.floor(this.random() * (ranked.length - 1))];
      this.orbit = orbit && this.action === "sub_shot";
      if (a.aw >= a.def.awaken_max && 1 - hp >= threshold[this.level])
        this.action = "awaken";
      if (a.available("ultimate") && !a.move && !a.land && !a.hot && !a.stun && !a.down &&
          !b.down && !b.dead && !b.wake && !b.spawnGuard && !b.cloak && dist <= a.ultimate.aiRange)
        this.action = "awaken";
    }
    if (this.action === "charge_shot") {
      this.charging = true;
      c.held.main_shot = true;
    } else if (w.frame < this.until && this.action) {
      if (chloe && this.action==="special_melee")
        c.specialMeleeAxis=highCleave ? {x:0,z:0} : {x:dir.z,z:-dir.x};
      if (selene && this.action==="special_melee")
        c.specialMeleeAxis={x:auroraTarget ? dir.x : 0,z:auroraTarget ? dir.z : 0};
      if (selene && this.action==="melee") { c.x=dir.x; c.z=dir.z; }
      if (behaviorId==="dual_k" && this.action==="special_melee")
        c.specialMeleeAxis={x:this.mirage ? -dir.x : 0,z:this.mirage ? -dir.z : 0};
      if (this.crossCut && this.action==="special_shot") { c.x=dir.z; c.z=-dir.x; }
      if (musician && this.action==="special_melee") {
        const side=glissTarget ? Math.sign(strafe) : 0;
        c.specialMeleeAxis=slideTarget ? {x:dir.x,z:dir.z} : {x:dir.z*side,z:-dir.x*side};
      }
      if (eleanor && this.action==="special_melee")
        c.specialMeleeAxis=lungeTarget ? {x:dir.x,z:dir.z} :
          {x:haloTarget ? dir.z*Math.sign(strafe) : 0,z:haloTarget ? -dir.x*Math.sign(strafe) : 0};
      if (longYan && this.action==="special_melee") {
        const side=vaultTarget ? Math.sign(strafe || juke || 1) : 0;
        c.specialMeleeAxis={x:dir.z*side,z:-dir.x*side};
      }
      if (this.action==="special_melee" && lily) {
        c.specialMeleeAxis=vortexTarget ? {x:dir.z,z:-dir.x} : pulseTarget ? {x:-dir.x,z:-dir.z} : {x:0,z:0};
      }
      if (longYan && this.action==="special_shot") {
        c.x=sweepTarget ? dir.z : 0;
        c.z=sweepTarget ? -dir.x : 0;
      }
      if (yukino && (this.action==="special_shot" || this.action==="sub_shot")) {
        const side=this.action==="sub_shot" || kunaiTarget;
        c.x=side ? dir.z : 0;
        c.z=side ? -dir.x : 0;
      }
      if (slideEntry && this.action==="sub_shot") { c.x=dir.x; c.z=dir.z; }
      if (fanRetreat && this.action==="special_melee") { c.x=-dir.x; c.z=-dir.z; }
      if ((this.orbit || guardTarget) && this.action === "sub_shot") { c.x = -dir.x; c.z = -dir.z; }
      if (chloe && this.action==="sub_shot") {
        const retreat=dist<13 && a.available("sub_shot",a.kit.sub_shot.branch);
        c.subAxis={x:retreat ? -dir.x : 0,z:retreat ? -dir.z : 0};
      }
      if (seraphina && this.action==="special_melee")
        c.specialMeleeAxis={x:diveTarget ? dir.x : 0,z:diveTarget ? dir.z : 0};
      if (seraphina && this.action==="special_shot") {
        c.x=salvoTarget ? dir.z : 0; c.z=salvoTarget ? -dir.x : 0;
      }
      if (seraphina && this.action==="sub_shot") {
        c.x=shadowEntry ? dir.x : -dir.x;
        c.z=shadowEntry ? dir.z : -dir.z;
      }
      c.held[this.action]=true;
    }
    return c;
  }
}
