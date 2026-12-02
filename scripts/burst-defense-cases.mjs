// Fixed four-seat pressure sequences shared by the live WebGL match and the frame measurements.
import {setFlightForm} from "./flight-chain-cases.mjs";
import {dispatch} from "../web/weapons.js";
export const burstActions=["boost","step","shield","lock","lockStep"];
export const burstThreats=["rifle","launch","melee"];
export const burstTimings=[1,48,49]; // physical inputs after activation; +49 is live again
const guard=()=>({directionTaps:[{id:"down",x:0,z:-1},{id:"up",x:0,z:1}]});
export function burstCommand(action) {
  if(action==="shield")return guard();
  if(action==="lockStep")return {x:-1,press:["lock","step"],lockView:{x:0,z:1}};
  return {x:-1,press:[action],lockView:{x:0,z:1}};
}
export function startBurstTrial(w,state,threat,action,timing) {
  const [a,b,ally,d]=w.f;
  setFlightForm(a,{form:state.form,awake:false});
  if(state.active) { a.aw=a.def.awaken_max*state.meter; a.awaken(); }
  a.pos.set(-8,0,-39);b.pos.set(-8,0,threat==="melee"?-36.9:-29);
  d.pos.set(7,0,-39);ally.pos.set(-26,0,-48);
  a.face.set(0,0,1);b.face.set(0,0,-1);d.face.set(-1,0,0);
  a.opponent=b;b.opponent=d.opponent=a;
  if(state.id==="meridian")w.hit(b,a,b.kit.main_shot,"shot");
  if(threat==="launch") {
    a.pos.y=b.pos.y=d.pos.y=4;a.vel.y=6;a.ground=b.ground=d.ground=false;
    d.pos.x=-1;d.charge=80;d.chargeHeld=true;
  }
  const r={...state,type:a.def.awaken_type,threat,action,timing,hits:0,activated:false,cut:false,
    cleared:false,gas:0,gasMax:a.def.boost_max,guard:0,start:null,angle:null};
  let f=0,trigger,projectile,epoch,targetDir,contactBranch=false;
  function step(tick) {
    f++;
    let p={},enemy={},other={};
    if(f===1) {
      if(threat==="rifle")enemy={releaseShot:true};
      if(threat==="launch")other={releaseShot:true};
      if(threat==="melee")enemy={press:["melee"]};
    }
    if(threat==="melee" && r.hits===1 && !contactBranch){enemy={press:["melee"]};contactBranch=true;}
    if(trigger===undefined && (threat==="melee"?r.hits>=2:r.hits>0)) {
      trigger=f;
      if(!(a.stun || a.down || a.stop && a.flash))throw Error("missing hit reaction");
      const shooter=threat==="launch"?b:d;
      shooter.face.copy(a.pos).sub(shooter.pos).setY(0).normalize();
      dispatch(w,shooter,a,shooter.kit.main_shot);
      projectile=w.weapons.findLast(s=>s.a===shooter && s.b===a && s.type==="bolt" && s.locked);
      if(!projectile)throw Error("missing incoming tracking round: "+threat);
      r.grounded=a.ground;r.hitstun=a.stun;r.combo=a.combo;epoch=a.trackEpoch;
      if(!state.active) a.aw=a.def.awaken_max*state.meter;
      a.boost=0;a.hot=true;
      p={press:["awaken"]};
    }
    if(trigger!==undefined && f===trigger+timing) {
      p=burstCommand(action);
      const t=d.pos.clone().sub(a.pos).setY(0).normalize();
      targetDir=action==="lockStep"?[-t.z,t.x]:[-1,0];
    }
    tick([p,enemy,{},other]);
    const ev=w.events.filter(e=>e.a===a);
    if(trigger===undefined)r.hits+=ev.filter(e=>e.type==="hit").length;
    if(f===trigger) {
      r.activated=ev.some(e=>e.type==="awaken" && e.escape);
      r.cleared=!a.stun && !a.down && !a.stop && !a.combo && !a.dv;
      r.cut=!projectile.locked && a.trackEpoch>epoch;r.gas=a.boost;r.guard=a.escapeGuard;r.hot=a.hot;
    }
    if(r.cut && projectile.locked)throw Error("a round regained its pre-burst target");
    if(trigger!==undefined && f>trigger && r.start===null && r.activated){
      const event={boost:"dash",step:"step",lockStep:"step",lock:"lockSwitch"}[action];
      if(action==="shield"?a.mobility==="shield":ev.some(e=>e.type===event)) {
        r.start=f-trigger;r.target=a.opponent.slot;
        if(action==="step"||action==="lockStep"||action==="boost") {
          const [x,z]=targetDir,v=a.impulse;
          r.angle=Math.round(Math.atan2(Math.abs(v.x*z-v.z*x),v.x*x+v.z*z)*180/Math.PI*10000)/10000;
        }
      }
    }
    return {f,relative:trigger===undefined?null:f-trigger,remaining:w.burstCutIn?.remaining??0,mode:a.mobility,
      hp:a.hp,gas:a.boost,lock:a.opponent.slot,awake:a.awake,hit:r.hits,cut:r.cut};
  }
  return {r,step,get done(){return trigger!==undefined && f>=trigger+(r.activated?68:1);}};
}
export function runBurstTrial(w,state,threat,action,timing,tick=input=>w.tick(input)) {
  const trial=startBurstTrial(w,state,threat,action,timing);
  for(let i=0;i<220 && !trial.done;i++)trial.step(tick);
  if(!trial.done)throw Error("pressure scenario timed out: "+JSON.stringify(trial.r));
  return trial.r;
}
