import {crossfireInput,cutInput,dropStarter} from "./nightmare-crossfire.js";
// Preferred engagement distance for each weapon kit, in arena metres.
// Shorter ranges take point. Cost and seat order break ties in mirror teams.
import { visibleFrom } from "./weapons.js";
import { CHARGE_TICKS, canAimAt } from "./combat.js";
import {contactMove} from "./move-style.js";
import {chest, exposed, alliedLethalVolley, firingLane, finisherLane, incoming, evasiveDirection, landingWindow, crossPosition, flankExposure} from "./nightmare-awareness.js";
import { boostDashCost, mayAttack, plantsFeet, stepCost } from "./locomotion.js";

const ranges = {
  rin: 5, dual_k: 6, yura: 8, knight_x: 10, sylvie: 11, polearm_z: 12, mecha_s: 14,
  suzune: 17, chloe: 19, eleanor: 21, melody: 22, pyro_f: 23, caster_a: 26,
};
const baseRange = a => ranges[a.def.character_id] ?? 16;
const rangeOf = a => a.def.has_mecha_form && a.form ? 19 : baseRange(a);
const points = (a,b) => baseRange(a)-baseRange(b) || b.def.cost-a.def.cost || a.slot-b.slot;
const clip = (w,p,v,n) => w.terrain.clip?.(p,v,n) ?? n;

function chooseExit(w,a,b,sign) {
  const p=chest(a), target=chest(b), axis=target.clone().sub(p).setY(0).normalize();
  const side=axis.clone().set(-axis.z,0,axis.x);
  let best, bestScore=-Infinity;
  // Test both ends of a wall. Keep a reachable intermediate corner for L-shaped cover.
  for (const reach of [4,9,16]) for (const angle of [1.15,-1.15,.72,-.72,1.62,-1.62,2.1,-2.1,0]) {
    const dir=axis.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side,sign*Math.sin(angle));
    const ray=p.clone().addScaledVector(dir,.05);
    const travel=Math.min(reach,clip(w,ray,dir,reach)-.85);
    if (travel<1) continue;
    const end=p.clone().addScaledVector(dir,travel);
    const clear=visibleFrom(w,end,target);
    const score=(clear ? 45-travel : travel*.55) - end.distanceTo(target)*.35 - flankExposure(w,a,b,end);
    if (score>bestScore) {bestScore=score;best={end,climb:false};}
  }
  if (a.boost>=45 && clip(w,p,axis,8)<8) {
    const up=axis.clone().set(0,1,0);
    for (const rise of [2.5,4.5,6]) {
      if (clip(w,p,up,rise)<rise) break;
      const top=p.clone().addScaledVector(up,rise);
      const end=top.clone().addScaledVector(axis,Math.min(5,Math.max(0,clip(w,top,axis,5)-.8)));
      if (visibleFrom(w,end,target) && 45-rise*1.8-end.distanceTo(target)*.35-flankExposure(w,a,b,end)>bestScore)
        return {end,climb:true};
    }
  }
  return best ?? {end:p.clone().addScaledVector(side,sign*3),climb:false};
}

export class NightmareTactics {
  constructor() {
    this.exit=null; this.replan=0; this.scanAt=18;
    this.locks=[];this.lockedSlot=null; this.holdTargetUntil=0; this.preferredSince=null;
    this.shelterUntil=0; this.nextShelter=0;
    this.zundaUntil=-1;
    this.nextDash=20; this.defendAt=0; this.side=1;
  }
  input(cpu,w,a,weaponInput) {
    const c=this.decide(cpu,w,a,weaponInput);
    const dashCost=boostDashCost(a,c.x || c.z ? c : a.face);
    const stepFuel=stepCost(a);
    if(a.boost<=Math.max(dashCost,stepFuel)){
      const allowed=key=>{
        if(key==="boost")return a.boost>dashCost;
        if(key==="step")return a.boost>stepFuel;
        if(key==="jump")return a.boost>(["bd","coast"].includes(a.mobility)?12:10);
        return true;
      };
      if(c.press?.some(key=>!allowed(key)))c.press=c.press.filter(allowed);
      if(c.held)c.held=Object.fromEntries(Object.entries(c.held).filter(([key])=>allowed(key)));
    }
    if(a.boost<=14 && !a.ground && (c.held?.jump || c.held?.boost))
      c.held={...c.held,jump:false,boost:false};
    // Charge with the free trigger during a committed subweapon or approach.
    // A scored BR tap can still discharge this stock through the actual input buffer.
    if(w.f.length===4){
      if(a.dead || !a.hp || c.releaseShot || (!a.chargeHeld && this.stock))this.stock=false;
      if(!cpu.charging && !c.releaseShot && (a.move && a.move.move_id!=="main_shot" ||
          a.opponent.down || a.spawnGuard) && !a.chargeHeld && !a.dead)this.stock=true;
      if(this.stock){
        const target=a.opponent, ready=a.charge>=CHARGE_TICKS && !a.move && mayAttack(a) && !a.land &&
          !a.down && !a.stun && !a.stop && exposed(target) && canAimAt(a,target,a.kit.charge_shot) &&
          firingLane(w,a,target,a.kit.charge_shot.startup_ticks) &&
          (!contactMove(a.kit.charge_shot) || a.pos.distanceTo(target.pos)<(a.kit.charge_shot.rush_distance_m||14));
        if(ready){this.stock=false;return {...c,held:{...c.held,main_shot:false}};}
        return {...c,held:{...c.held,main_shot:true}};
      }
    }
    return c;
  }
  decide(cpu,w,a,weaponInput) {
    const b=a.opponent, f=w.frame, mate=w.teams[a.team].find(p=>p!==a);
    // A KO can change the lock in Match.tick without a pilot input.
    if (this.lockedSlot!==b.slot) {
      if (this.lockedSlot!==null){
        this.holdTargetUntil=f+850;this.locks=this.locks.filter(t=>f-t<3600);this.locks.push(f);
      }
      this.lockedSlot=b.slot;
      this.preferredSince=null;
    }
    const rear=mate && points(a,mate)>0;
    const held={main_shot:!!a.chargeHeld};
    const steer=(axis,press=[],keys=held)=>({x:axis.x,z:axis.z,held:{...keys},press});
    const escape=a.def.awaken_type==="extend" && !a.awake && !a.dead && a.hp>0 &&
      !a.wake && !a.spawnGuard && a.aw>=a.def.awaken_max*.5 && (a.stun>7 || a.down>10);
    if(escape)return steer(a.axis,["awaken"]);
    if (!a.hp || a.dead || a.down || a.wake || a.stop || a.stun || a.land ||
        a.move?.ultimateName) return weaponInput;
    const enemies=w.enemies(a), other=enemies.find(p=>p!==b);
    const axis=b.pos.clone().sub(a.pos).setY(0), gap=axis.length();
    axis.normalize();
    const flank=other && incoming(w,a,other);

    const direct=incoming(w,a,b);
    const threat=flank && (!direct || flank.eta<=direct.eta+3) ? flank : direct;
    const guarding=a.mobility==="shield";
    if(guarding || a.mobility==="shieldRecovery")
      return steer(a.axis,[],{up:!!(guarding && threat?.guard && a.boost>3 && a.motionFrame<50)});
    if(a.def.character_id==="sylvie" && !a.move && !a.hot){
      if(threat?.guard && threat.eta<15 && a.available("sub_shot")) return steer(axis,["sub_shot"]);
      if(!threat && a.phantomTicks && weaponInput.press?.some(k=>k==="sub_shot" || k==="special_shot" || k==="special_melee"))
        return weaponInput;
      if(!threat && !a.phantomTicks && gap<24 && a.available("special_melee")) return steer(axis,["special_melee"]);
    }
    if(a.def.character_id==="noel" && !a.move && !a.hot) {
      if((threat?.eta<12 || (!threat && gap<=18 && !b.down && !b.wake && b.mobility!=="shield" && Math.abs(b.pos.y-a.pos.y)<3)) && a.available("special_melee"))
        return steer(axis,["special_melee"]);
      if(b.mobility==="shield" && !b.awake && gap<34 && a.available("sub_shot"))
        return steer(axis,["sub_shot"]);
    }
    // A projectile aimed at this touchdown is often still outside the
    // immediate dodge radius. Delay one descent, then commit to recovery.
    if(!a.ground && !a.move && !a.hot && a.vel.y<-2 && a.boost>64 &&
        f>=(this.shiftAt||0) && !threat && !a.mobility.startsWith("step")){
      const height=a.pos.y-(w.terrain.height?.(a.pos,a.pos)??0);
      const shot=w.weapons.find(s=>s.type==="bolt" && s.b===a && s.locked && !s.returning &&
        s.targetEpoch===a.trackEpoch && s.pos.distanceTo(a.pos)<24 &&
        s.dir.dot(chest(a).sub(s.pos).normalize())>.91 && visibleFrom(w,s.pos,chest(a)));
      if(height>0 && height<2.5 && shot){
        this.shiftAt=f+90;this.nextDash=f+34;this.arc=true;
        return steer(evasiveDirection(w,a,{dir:shot.dir,guard:true},this.side),["boost"]);
      }
    }
    const caught=mate && mate.hp && !mate.down && (mate.stun || mate.stop) && enemies.find(e=>
      exposed(e) && e.castOpponent===mate && e.move && (e.struckAt.has(mate.slot) || contactMove(e.move)));
    // Cover a wounded partner during the windup. A shot started after the
    // first hit can be too late to interrupt the second swing.
    const peelThreat=mate && exposed(mate) && mate.hp<mate.def.hp_max*.55 && enemies.find(e=>
      exposed(e) && e.castOpponent===mate && e.move && contactMove(e.move) &&
      !e.moveSpent && e.pos.distanceTo(mate.pos)<(e.move.rush_distance_m || 4)+2 &&
      Math.abs(e.pos.y-mate.pos.y)<2.5);
    if (other && f>=this.scanAt) {
      this.scanAt=f+8;
      // Take the front seat’s distance and the partner’s position into account.
      // Breaking a potential Cost Over is worth following the front's lock.
      const enemyFront=points(b,other)<=0?b:other;
      const front=rear?mate:a;
      const score=e=>{
        const health=e.hp/e.def.hp_max;
        return (e===enemyFront?42:0)+(1-health)*44+e.def.cost/440-
          (front.pos.distanceTo(e.pos)*.65+mate.pos.distanceTo(e.pos)*.18)+
          (e.opponent===mate && mate.stun?10:0);
      };
      const matchPoint=other.cost<=other.def.cost && other.hp<other.def.hp_max*.32 &&
        other.hp+260<b.hp && exposed(other) && other.pos.distanceTo(a.pos)<40 && visibleFrom(w,chest(a),chest(other));
      const rescue=caught===other || !rear && mate.hp<mate.def.hp_max*.65 && other.opponent===mate &&
        other.pos.distanceTo(mate.pos)<13 && b.opponent!==mate;
      const follow=rear && mate.opponent===other && other===enemyFront && !b.stun;
      const transfer=(b.down>27 || b.wake || b.spawnGuard) && exposed(other) && other.pos.distanceTo(a.pos)<36 &&
        (!rear || other.opponent===mate && other.move && plantsFeet(other.move));
      const prefer=exposed(other) && (matchPoint || rescue || follow || score(other)>score(b)+4);
      this.preferredSince=prefer?(this.preferredSince??f):null;
      const imminentKO=other.hp<130 && mate.opponent===other && (other.stun || mate.move && mate.castOpponent===other);
      const coveredTarget=alliedLethalVolley(w,a,other);
      const urgent=rescue && caught===other && other.pos.distanceTo(mate.pos)<10;
      if(!imminentKO && !coveredTarget && this.locks.filter(t=>f-t<3600).length<4 &&
          (f>=this.holdTargetUntil || (matchPoint || urgent) && f+390>=this.holdTargetUntil) &&
          (!a.move || a.moveSpent && !a.confirmedMelee()) && !threat && b.hp && !b.dead &&
          (matchPoint || rescue || transfer || prefer && f-this.preferredSince>=40)){
        this.holdTargetUntil=f+850;
        this.preferredSince=null;
        return steer(a.axis,["lock"]);
      }
    }
    // An authored fly-through returns for its second strike automatically.
    // Keep the trigger clear while it is still in range or has confirmed.
    if(mate && !flank && !caught && exposed(b) && a.move?.nextStage && a.castOpponent===b &&
        (a.struckAt.has(b.slot) || a.frame<a.move.startup_ticks+a.move.active_ticks))
      return steer(a.castAxis);
    const skillDodge=weaponInput.specialMeleeAxis && weaponInput.held.special_melee && !a.move && !flank &&
      a.def.character_id==="polearm_z" && !threat?.beam;
    if(mate && direct && !flank && !a.move && mayAttack(a) && !a.hot && a.boost>48 &&
        gap<24 && f>=this.defendAt && exposed(b)){
      // A kit's protected counterattack punishes the recovery without spending BD.
      const guard=a.kit.sub_shot,art=a.kit.special_melee;
      let counter;
      if(a.available("sub_shot") && (guard.cloak_ticks || guard.shield_radius_m ||
          guard.counter_stun_ticks && contactMove(b.move) && gap<7 ||
          guard.invincible_end_tick>=direct.eta && direct.eta>3)) counter="sub_shot";
      else if(a.available("special_melee") && art.invincible_end_tick>=direct.eta && direct.eta>4)
        counter="special_melee";
      if(counter && firingLane(w,a,b,a.kit[counter].startup_ticks)){
        this.defendAt=f+15;
        return {...steer(axis,[counter]),subAxis:{x:0,z:0},specialMeleeAxis:{x:0,z:0}};
      }
    }
    if (!skillDodge && threat && f>=this.defendAt && (!a.move || a.moveSpent || threat.eta<6) &&
        (!a.confirmedMelee() || flank || threat.eta<5)) {
      const dodge=evasiveDirection(w,a,threat,this.side);
      const frontal=threat.guard && !threat.warp && axis.dot(threat.dir)<-.57;
      if(threat.jump && !frontal && !a.move && a.ground && a.boost>24) {
        this.defendAt=f+20;return steer(dodge,["jump"]);
      }
      const pinned=flank && direct && clip(w,chest(a),dodge,4)<3;
      const imminentBeam=threat.beam && threat.eta<=10;
      const pointBlank=direct===threat && contactMove(b.move) && gap<7 && threat.eta<=9;
      const flankingGun=mate && other && other.opponent===a && exposed(other) && canAimAt(other,a,other.kit.main_shot);
      const impact=threat.live && threat.eta<=8 || !threat.warp && threat.eta<=(mate && (flankingGun || gap<13)?12:4);
      if(!a.move && frontal && (a.boost<a.def.boost_max*.30 || imminentBeam || pinned || pointBlank || impact) &&
          ["free","coast","inertiaJump","freefall"].includes(a.mobility)) {
        this.defendAt=f+12;
        return steer(dodge,["shield"]);
      }
      const evadeByDash=a.move && !contactMove(a.move);
      if((flank || threat.eta<=(threat.live?17:8) || !threat.guard) && !a.hot && a.boost>(evadeByDash?boostDashCost(a,dodge):stepCost(a)) &&
          !a.mobility.startsWith("step") && (evadeByDash || a.time>=a.bdStepReadyAt)){
        // In a duel allow the step brake to settle. A second enemy can force an earlier response.
        this.defendAt=f+(mate?18:22);this.zundaUntil=-1;
        return steer(dodge,[evadeByDash?"boost":"step"]);
      }
    }
    const horizon=a.move && !a.moveSpent ? Math.max(1,a.move.startup_ticks-a.frame) : a.kit.main_shot.startup_ticks;
    if (!firingLane(w,a,b,horizon)) {
      if(rear && a.hp<a.def.hp_max*.85 && enemies.some(e=>e.opponent===a && e.move && !e.moveSpent) &&
          !caught && !a.move && !a.hot && !firingLane(w,a,b,1)){
        this.shelterUntil=Math.max(this.shelterUntil,f+15);
      }
      if(a.move && !a.moveSpent && a.boost>boostDashCost(a,axis) && !a.hot) return steer(axis,["boost"]);
      if (f>=this.nextShelter && !a.move && enemies.some(enemy=>enemy.move && enemy.castOpponent===a &&
          enemy.frame<enemy.move.startup_ticks+enemy.move.active_ticks)) {
        this.shelterUntil=f+(rear ? 20 : 10);this.nextShelter=f+110;
      }
      if (f<this.shelterUntil) return steer(axis.clone().set(0,0,0));
      if (!this.exit || this.exitTarget!==b || f>=this.replan || this.exit.end.distanceTo(chest(a))<1) {
        this.exit=chooseExit(w,a,b,this.side);this.exitTarget=b;this.replan=f+36;
      }
      const {end,climb}=this.exit, dir=end.clone().sub(chest(a)).setY(0).normalize();
      if (!a.move && a.ground && a.boost<a.def.boost_max*.23 && f+16<this.replan) return steer(a.axis.clone().set(0,0,0));
      if (climb && chest(a).y<end.y-.3 && !a.hot && a.boost>10)
        return steer(dir,a.ground && !a.held.jump ? ["jump"] : [],{...held,jump:true});
      if (!climb && f>=this.nextDash && !a.hot && a.boost>62 && !a.land &&
          a.pos.distanceTo(end)>3 && a.mobility!=="bd") {
        this.nextDash=f+32;return steer(dir,["boost"]);
      }
      return steer(dir);
    }
    this.exit=null;
    if (a.mobility.startsWith("step") && !mayAttack(a)) return steer(a.axis);
    if(!a.awake && (weaponInput.press?.includes("awaken") || weaponInput.held.awaken))return weaponInput;
    const landing=landingWindow(w,a,b,gap);
    const side=axis.clone().set(-axis.z,0,axis.x);
    const range=rangeOf(a);
    const conserve=rear && (a.stats.deaths<=mate.stats.deaths && a.hp/a.def.hp_max<.80 ||
      a.cost<=a.def.cost+mate.def.cost);
    const chasing=this.zundaTarget===b.slot && f<=this.zundaUntil;
    if(a.mobility==="bd" && !a.move && !threat && !caught && !landing && !b.stun && !chasing &&
        this.arc && a.motionFrame>=5 && a.motionFrame<=9 && a.boost>44)
      return steer(a.vel.clone().setY(0).normalize(),["jump"]);
    const closeSupport=rear && range<=12 && b.opponent===mate && !mate.down;
    const desired=rear ? Math.min(31,Math.max(closeSupport?(conserve?19:14):(conserve?26:17),range)) : range;
    const radial=gap>desired+2 ? 1 : gap<desired-3 ? -.9 : 0;
    const travel=axis.clone().multiplyScalar(radial).addScaledVector(side,this.side*(radial ? .42 : 1));
    let misplaced=false;
    if (rear && exposed(mate)) {
      const lane=crossPosition(a,b,mate,desired).sub(a.pos).setY(0);
      misplaced=lane.length()>10;
      if(lane.length()>3)travel.copy(lane);
      if(gap<desired-5)travel.addScaledVector(axis,-desired*.9);
      if(gap>desired+6)travel.addScaledVector(axis,gap);
    }
    // Watch the pursuer even when keeping a different firing lock. Back out
    // diagonally towards the front seat's effective range, not into a corner.
    const nearestPursuer=rear && enemies.filter(e=>exposed(e) && e.opponent===a)
      .sort((x,y)=>x.pos.distanceToSquared(a.pos)-y.pos.distanceToSquared(a.pos))[0];
    if(rear){
      const pursuer=nearestPursuer;
      if(pursuer && pursuer.pos.distanceTo(a.pos)<(conserve?25:17) && !caught){
        const away=a.pos.clone().sub(pursuer.pos).setY(0).normalize();
        const across=away.clone().set(-away.z,0,away.x);
        if(mate.pos.clone().sub(a.pos).dot(across)<0)across.negate();
        const retreat=away.multiplyScalar(.85).addScaledVector(across,.72).normalize();
        if(clip(w,chest(a),retreat,6)<4)retreat.copy(across);
        travel.copy(retreat);
        if(a.mobility==="bd" && !a.move && a.motionFrame<19 && a.boost>55 && this.breakAway>f)
          return steer(retreat,[],{...held,boost:true});
        if(f>=this.nextDash && (!a.move || a.moveSpent && !a.confirmedMelee()) &&
            a.boost>37 && !a.hot && a.mobility!=="bd"){
          this.nextDash=f+32;this.breakAway=f+21;this.arc=true;
          return steer(retreat,["boost"]);
        }
      }
    }
    // With one landing left to defend, a cost lead changes which trades are
    // worthwhile. Keep the rifle and shield available while opening distance.
    const clockRisk=mate && f>=9300 && a.hp<a.def.hp_max*.55 && a.cost>b.cost &&
      a.cost-a.def.cost<=b.cost && !caught && !landing && !b.stun;
    if(clockRisk && gap<29){
      travel.copy(axis).negate().addScaledVector(side,this.side*.7);
      if(!a.move && f>=this.nextDash && a.boost>65 && a.mobility==="free"){
        this.arc=true;this.nextDash=f+34;return steer(travel.normalize(),["boost"]);
      }
    }
    travel.normalize();
    // A yellow lock or our spawn protection is time to reload, charge and
    // get a useful angle. Do not feed buffered weapon edges into wake-up.
    if(a.spawnGuard || !exposed(b)){
      if(!a.move && f>=this.nextDash && a.boost>a.def.boost_max*.62 &&
          (gap>desired+5 || rear && misplaced) && a.mobility==="free"){
        this.nextDash=f+42;this.arc=gap>desired+7;return steer(travel,["boost"],{main_shot:true});
      }
      if(!a.move && this.arc && a.mobility==="bd" && a.motionFrame===6 && a.boost>64)
        return steer(travel,["jump"],{main_shot:true});
      return steer(travel,[],{main_shot:true});
    }
    const shooting=exposed(b) && a.lock && canAimAt(a,b,a.kit.main_shot);
    const routes=a.weaponCancelRoutes()||[];
    const canLink=k=>routes.includes(k) && a.available(k,a.kit[k],true);
    const fire=()=>({...steer(travel),releaseShot:true});
    const window=landing || b.stun || b.move && plantsFeet(b.move);
    if(a.mobility==="inertiaJump" && !a.move && !threat && !caught && !landing && !b.stun && !chasing &&
        a.motionFrame>=14 && (rear || gap>desired+3) && f>=this.nextDash && a.boost>52){
      this.nextDash=f+26;this.arc=true;return steer(travel,["boost"]);
    }
    const committed=weaponInput.press?.find(k=>k.includes("melee") || k.endsWith("_shot"));
    const cloak=a.kit.sub_shot;
    if(mate && cloak.cloak_ticks && exposed(b) && !caught){
      const blade=a.kit.special_melee.branch;
      const flat=Math.abs(a.pos.y-b.pos.y)<Math.max(1.75,gap*.14);
      const armed=blade?.variant==="horizon" && gap<blade.sword_length_m-.5 && flat && a.available("special_melee");
      if(!a.cloak && (!a.move || canLink("sub_shot")) && a.available("sub_shot") && mayAttack(a) &&
          (armed && (b.opponent===a || b.move) || other.opponent===a && b.opponent===a && gap<28))
        return {...steer(travel,["sub_shot"]),subAxis:{x:0,z:0}};
      if(a.cloak && armed && (!a.move || canLink("special_melee")) && mayAttack(a))
        return {...steer(axis,["special_melee"]),specialMeleeAxis:side};
    }
    if((caught===b || peelThreat===b && !threat) && shooting && mayAttack(a)){
      const cut=cutInput(a,b,gap,routes,axis);
      if(cut){this.zundaUntil=-1;return cut;}
    }
    if(!a.move && shooting && this.zundaTarget===b.slot && f<=this.zundaUntil && !b.down){
      // Queue the second tap during BD startup. A recovery timer must never
      // buffer an unrelated melee while the rifle is still cycling.
      const stock=a.ammo.main_shot;
      if(stock.cd<=4 && (!a.kit.main_shot.ammo_max || stock.n)){
        if(a.available("main_shot") && mayAttack(a))this.zundaUntil=-1;
        return fire();
      }
      return steer(travel);
    }
    const aboveGround=a.pos.y-(w.terrain.height?.(a.pos,a.pos)??0);
    if(!a.move && !a.ground && aboveGround>.85 && (a.boost<a.def.boost_max*.72 || a.vel.y<-1) &&
        a.charge<CHARGE_TICKS-2 && !plantsFeet(a.kit.main_shot) && shooting && mayAttack(a)){
      const drop=dropStarter(a,b,axis,side,!!mate);
      if(drop)return {...steer(drop.key==="special_shot"?drop.dir:travel,[drop.key]),
        subAxis:drop.dir,specialMeleeAxis:drop.dir};
    }
    if(rear && !caught && !peelThreat && !landing && !b.stun && !a.awake && !a.hot){
      const hunter=nearestPursuer;
      if(hunter && hunter.pos.distanceTo(a.pos)<(mate.dead || a.hp<a.def.hp_max*.7?36:30) && !a.confirmedMelee()){
        const away=a.pos.clone().sub(hunter.pos).setY(0).normalize();
        const tangent=away.clone().set(-away.z,0,away.x);
        if(mate.pos.clone().sub(a.pos).dot(tangent)<0)tangent.negate();
        const escape=away.multiplyScalar(.7).addScaledVector(tangent,.82).normalize();
        // At the rim or a wall, compare both tangents. Land on the protected
        // side of a pillar when it still leaves a line back to the fight.
        const from=chest(a),bound=w.stage.arena_radius||w.stage.radius||Infinity;
        const opposite=escape.clone().addScaledVector(tangent,-1.55).normalize();
        const value=dir=>{
          const reach=Math.min(8,clip(w,from,dir,8));
          const end=from.clone().addScaledVector(dir,reach);
          return reach+Math.min(0,bound-Math.hypot(end.x,end.z)-5)*3+
            (!visibleFrom(w,chest(hunter),end)?10:0)-Math.max(0,end.distanceTo(mate.pos)-26)*.35;
        };
        if(value(opposite)>value(escape)+1.2)escape.copy(opposite);
        if(clip(w,chest(a),escape,5)<3)escape.copy(tangent);
        if(!a.move && a.mobility==="bd" && a.motionFrame>=5 && a.boost>40)
          return steer(escape,["jump"]);
        if((!a.move || a.moveSpent) && f>=this.nextDash && a.boost>(hunter.pos.distanceTo(a.pos)<13?38:a.def.boost_max*.42) && a.mobility!=="bd"){
          this.nextDash=f+29;this.arc=true;return steer(escape,["boost"]);
        }
        if(!a.move && mayAttack(a) && shooting && a.available("main_shot") && axis.dot(a.face)>-.24)
          return {...steer(escape),releaseShot:true};
        if(!a.move || !a.moveSpent)return steer(escape);
      }
    }
    if(a.move?.move_id==="main_shot" && !a.moveSpent && !a.confirmedMelee())
      return steer(travel);
    // Spend the F extension during the hit confirm before a generic kit follow-up or cut-in.
    if(a.awake && a.def.awaken_type==="assault" && a.move && !flank && !a.bufferedBranch &&
        canLink("melee") && Math.abs(a.pos.y-b.pos.y)<2 && gap<(b.stun || b.land?9:5.5) &&
        (a.confirmedMelee() || a.move.move_id.endsWith("_shot")) && !b.mobility.startsWith("shield"))
      return steer(axis,["melee"]);
    if(a.available("ultimate") && (a.def.awaken_type!=="assault" || b.hp<230 || a.awake<110 || !a.move && b.stun>15) && exposed(b) && gap<=a.ultimate.aiRange &&
        (mate?.opponent===b && (b.stun || b.land || b.opponent===mate) || finisherLane(w,a,b)) &&
        (b.stun || landing || b.move && plantsFeet(b.move) || a.awake<65) &&
        (!a.move || routes.length))return steer(axis,["awaken"]);
    if(!a.awake && a.aw>=a.def.awaken_max*.5 && a.moveSpent && a.move && b.stun>9 &&
        ((a.def.awaken_type==="assault" && gap<8) ||
         (a.def.awaken_type==="blast" && a.ammo.main_shot.n<=2 && shooting)))
      return steer(travel,["awaken"]);
    if(!a.awake && a.aw>=a.def.awaken_max*.5 && exposed(b) && !a.move &&
        (a.def.awaken_type!=="extend" || a.hp<a.def.hp_max*.38) &&
        (a.boost<45 || window || gap<desired+3))return steer(travel,["awaken"]);
    // A confirmed kit-specific melee branch keeps its authored direction.
    if(mate && !flank && a.move && a.confirmedMelee() && !a.bufferedBranch &&
        (a.move.nextMelee || a.move.move_id==="melee" || a.move.move_id==="melee_2" || a.canLinkMelee()))
      return steer(axis,["melee"]);

    if(mate && !a.confirmedMelee() && b.stun && routes.length && !flank &&
        a.move.move_id!=="main_shot" && a.ground){
      const follow=crossfireInput(a,b,axis,travel,gap,conserve,routes);
      if(follow)return follow;
    }
    if(a.confirmedMelee() && committed)return weaponInput;
    if(a.chargeHeld && !weaponInput.held.main_shot && !a.move && a.charge>=CHARGE_TICKS && mayAttack(a))return weaponInput;
    if(a.move && a.def.character_id==="polearm_z" && a.move.move_id==="main_shot" &&
        gap<=a.kit.special_melee.max_distance_m && a.available("special_melee"))return weaponInput;
    if(shooting && canLink("main_shot") && ((!a.ground && a.move.move_id!=="main_shot" &&
        !plantsFeet(a.kit.main_shot)) || a.def.awaken_type==="blast" && a.awake))return fire();
    if(a.move?.move_id==="main_shot" && a.moveSpent && shooting){
      if(committed==="special_melee" && (b.stun || b.frozen))return weaponInput;
      const route=["special_shot","sub_shot"].find(k=>canLink(k) && canAimAt(a,b,a.kit[k]) &&
        (a.kit[k].damage || a.kit[k].is_beam || a.kit[k].funnel_count || a.kit[k].field_radius_m) &&
        (!a.kit[k].is_beam || gap<=a.kit[k].beam_length_m));
      if(route && (window || !a.ground || b.opponent===mate))return steer(axis,[route]);
      if(!route && a.frame<a.move.cancel_window_start && a.move.cancel_routes?.some(k=>
          ["sub_shot","special_shot"].includes(k) && a.available(k)) && (window || !a.ground && a.boost<105))
        return steer(travel);
      const settled=a.frame>=a.move.startup_ticks+Math.max(3,Math.min(16,a.move.active_ticks));
      if(!settled && gap>9 && weaponInput.held.melee && !canLink("melee"))
        return steer(travel);
      if(settled && a.boost>=65 && !a.hot && !cpu.charging && (window || !b.ground || gap>9)){
        this.zundaUntil=f+32;this.zundaTarget=b.slot;this.nextDash=f+25;
        // A lateral cancel keeps a solo rifle volley inside its firing arc.
        const dash = !threat && !rear && gap>9 ? side.clone().multiplyScalar(this.side).addScaledVector(axis,.35) : travel;
        return steer(dash,["boost"]);
      }
    }
    const blink=a.kit.special_melee;
    if(blink.teleport_strike && !flank && exposed(b) && mayAttack(a) &&
        (!a.move || canLink("special_melee")) && a.available("special_melee") &&
        canAimAt(a,b,blink) && (blink.travel?.directionalBlink || Math.abs(a.pos.y-b.pos.y)<=3.3) &&
        (b.stun+b.stop>=blink.startup_ticks-3 || b.land>=blink.startup_ticks-3 ||
         closeSupport && !conserve && b.move?.is_ashidome)){
      return {...steer(axis,["special_melee"]),specialMeleeAxis:{x:0,z:0}};
    }
    if(mate && landing && !a.move && !threat && exposed(b) && mayAttack(a)){
      const punish=crossfireInput(a,b,axis,travel,gap,!!rear);
      if(punish)return punish;
    }
    if(!a.move && shooting && mayAttack(a) && a.available("main_shot") && !cpu.charging &&
        (landing || this.zundaTarget===b.slot && f<=this.zundaUntil)){
      this.zundaUntil=-1;return fire();
    }
    const reserve=rear ? 54 : 43;
    if(a.mobility==="bd" && !a.move && this.arc && !landing && !b.stun &&
        a.motionFrame>=5 && a.motionFrame<=10 && a.boost>=reserve+10 && !threat)
      return steer(travel,["jump"]);
    const readyGun=!a.move && mayAttack(a) && shooting;
    // First use the kit's dedicated intercept (vault, orbit, shoulder salvo)
    // if the target actually offers its angle. Otherwise punish with a fast starter.
    const kitAttack=weaponInput.press?.some(k=>k.includes("melee") || k.endsWith("_shot")) ||
      Object.keys(weaponInput.held).some(k=>k!=="main_shot" && (k.includes("melee") || k.endsWith("_shot")) && weaponInput.held[k]);
    const vertical=Math.abs(a.pos.y-b.pos.y);
    // The rear seat leaves an exposed lane while its partner can still screen it.
    // Take a short diagonal BD, retain the gun on that heading and spend the rest on landing.
    if(rear && !caught && !a.move && misplaced && !window && a.boost>62 && !a.hot &&
        (!a.chargeHeld || this.stock) && f>=this.nextDash && a.mobility==="free" && (gap<desired-3 || gap>desired+6 || conserve)){
      this.nextDash=f+46;this.arc=gap>desired;return steer(travel,["boost"]);
    }
    if(readyGun && clockRisk && !plantsFeet(a.kit.main_shot) && a.available("main_shot"))return fire();
    if(!a.move && mayAttack(a) && exposed(b) && mate) {
      const pass=a.kit.special_melee;
      if(pass.nextStage && !rear && !threat && a.available("special_melee") &&
          gap>5 && gap<pass.rush_distance_m && Math.abs(a.pos.y-b.pos.y)<3 &&
          (b.opponent===mate || b.move || b.land || b.stun) && canAimAt(a,b,pass))
        return {...steer(axis,["special_melee"]),specialMeleeAxis:{x:0,z:0}};
      // The horizontal blade can cover both enemy seats in one sweep.
      // Its single-target damage estimate misses that opportunity.
      const blade=a.kit.special_melee.branch;
      if(blade?.variant==="horizon" && a.available("special_melee") && exposed(other) &&
          gap<blade.sword_length_m && a.pos.distanceTo(other.pos)<blade.sword_length_m &&
          Math.abs(a.pos.y-b.pos.y)<1.7 && Math.abs(a.pos.y-other.pos.y)<1.7 &&
          axis.dot(other.pos.clone().sub(a.pos).setY(0).normalize())>.1 &&
          firingLane(w,a,other,blade.startup_ticks))
        return {...steer(travel,["special_melee"]),specialMeleeAxis:side};
      // A flank shot at a committed enemy needs payload before sustained BR pressure.
      // Choose the attack and its directional chord together.
      const occupied=b.opponent===mate || b.stun || b.land || b.move && plantsFeet(b.move) || mate.opponent===b;
      if(occupied || b.ground || !threat){
        const strike=crossfireInput(a,b,axis,travel,gap,conserve && gap>8);
        if(strike)return strike;
      }
    }
    if(readyGun && a.available("melee") && vertical<1.35 && gap<6 &&
        !b.mobility.startsWith("shield") && !b.move?.counter_stun_ticks &&
        (window || b.moveSpent || (!rear && range<16 && !kitAttack)))return steer(axis,["melee"]);
    if(!mate && readyGun && !a.awake && !b.move && !b.stun){
      // Close into this kit's range while the opponent can still freely dodge.
      // When they run low in the air, keep the next shot for their touchdown.
      const waitingForLanding=!landing && !b.ground && b.vel.y<0 && b.boost<b.def.boost_max*.5 && gap>8;
      const closingDistance=!b.land && gap>Math.max(14,range-2) && b.boost>b.def.boost_max*.45 && (b.ground || b.vel.y>0);
      const lateral=Math.abs(b.vel.z*axis.x-b.vel.x*axis.z);
      const crossingShot=cpu.crossCut && weaponInput.held.special_shot ||
        lateral>2 && (weaponInput.held.special_shot || cpu.charging || weaponInput.releaseShot);
      if(!crossingShot && (waitingForLanding || closingDistance))return steer(travel);
    }
    if(readyGun && kitAttack && !b.mobility.startsWith("shield") &&
        (!rear || gap>=10 || b.stun || !conserve))return weaponInput;
    if(readyGun && !cpu.charging && (b.ground || window || b.move) && a.available("main_shot"))
      return fire();
    if (a.mobility==="bd" && !a.move && a.motionFrame>=5 && a.motionFrame<=11 && a.boost>=reserve+12 &&
        !landing && (rear || gap>desired+3 || b.ground) && this.arc) return steer(travel,["jump"]);
    const ready=!a.move || (a.moveSpent && a.frame>=a.move.startup_ticks+a.move.active_ticks &&
        !a.confirmedMelee() && (!b.stun || !a.weaponCancelRoutes()?.length));
    if (ready && f>=this.nextDash && !a.hot && a.boost>=reserve+boostDashCost(a,travel) && (!a.chargeHeld || this.stock) && exposed(b) &&
        (Math.abs(gap-desired)>2 || a.mobility==="inertiaJump" || a.moveSpent) &&
        (a.mobility!=="bd" || a.motionFrame>=8)) {
      this.side=cpu.random()<.32 ? -this.side : this.side;
      this.arc=gap>desired+6 || (rear && !b.land) || cpu.random()<.4;
      this.nextDash=f+(landing || b.stun || !this.arc ? 23 : 35)+Math.floor(cpu.random()*10);
      return steer(travel,["boost"]);
    }
    if (!a.move && !b.ground && !landing && !b.stun && !a.awake && gap>12 &&
        (a.mobility==="bd" || a.mobility==="inertiaJump" || a.boost<reserve))
      return steer(travel,[],{main_shot:!!weaponInput.held.main_shot || !!a.chargeHeld});
    // Directional skills receive the kit's own chord. Reposition between casts.
    if (!a.move && !weaponInput.press?.length && !weaponInput.releaseShot &&
        !Object.keys(weaponInput.held).some(k=>k!=="main_shot" && weaponInput.held[k])) {
      return {...weaponInput,x:travel.x,z:travel.z};
    }
    if(weaponInput.held.awaken || weaponInput.press?.includes("awaken"))return steer(travel);
    return weaponInput;
  }
}
