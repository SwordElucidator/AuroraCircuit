// Shared inputs for the four-seat renderer and headless 60 Hz match.
import {setFlightForm} from "./flight-chain-cases.mjs";
export const defenseIds = id => [id,"melody","rin","sylvie"];
const atExit = ["step","shield","jump"].flatMap(action=>[-1,0,1].map(offset=>({kind:"exit",action,offset})));
export const defenseCases = [
  {kind:"switch",action:"hold"}, {kind:"switch",action:"boost"}, {kind:"switch",action:"step"},
  {kind:"meleeSwitch",action:"step"},{kind:"meleeSwitch",action:"boost"},
  {kind:"entry",action:"idle"},{kind:"entry",action:"bd"},{kind:"entry",action:"recovery"},
  ...["empty","block"].flatMap(kind=>["step","boost"].map(action=>({kind,action}))),
  ...[9,8,1].map(offset=>({kind:"tech",action:"jump",offset})),
  {kind:"tech",action:"idle"},{kind:"hard",action:"jump"},
  ...["step","shield","boost"].map(action=>({kind:"getup",action})), ...atExit,
];
export const caseName = ({kind,action,offset}) => [kind,action,offset].filter(v=>v!==undefined).join("-");
const round = n => Math.round(n*1000)/1000;
const guard = () => ({directionTaps:[{id:"down",x:0,z:-1},{id:"up",x:0,z:1}],held:{up:true}});
const full = (x,z,press) => ({x,z,press:[press]});
const angle = (x,z,u,v) => Math.atan2(Math.abs(x*v-z*u),x*u+z*v)*180/Math.PI;
export function beginDefense(w,state,c) {
  const [a,b,ally,d]=w.f;
  setFlightForm(a,state);
  a.pos.set(-8,0,-39);b.pos.set(-8,0,-22);ally.pos.set(-24,0,-46);d.pos.set(10,0,-39);
  b.opponent=d.opponent=a;a.opponent=b;
  a.face.set(0,0,1);b.face.set(0,0,-1);d.face.set(-1,0,0);
  if (["switch","meleeSwitch"].includes(c.kind)) {a.pos.y=3;a.ground=false;}
  // Leave room below the opener so landing recovery cannot precede its cancel.
  if (c.kind==="meleeSwitch" && !c.lowApproach) {
    a.pos.y=b.pos.y=10;
    b.ground=false;
    a.vel.y=b.vel.y=0;
  }
  const reaction=["tech","hard","getup","exit"].includes(c.kind);
  if (reaction) {
    // A real Sylvie charged wave. Prime the charge out of shot; release via normal input.
    a.pos.y=4;a.vel.y=6;a.ground=false;d.pos.set(-1,4,-39);d.ground=false;d.charge=80;d.chargeHeld=true;
    if (state.id==="meridian") w.hit(b,a,b.kit.main_shot,"shot");
    if(c.kind!=="tech") a.dv=65;
  }
  const metrics={input:null,start:null,delay:null,mode:null,switchTo:null,angle:null,travelAngle:null,faceAngle:null,
    motion:null,cut:null,block:null,hit:null,tech:null,techY:null,peak:null,land:null,landX:null,landZ:null,
    protected:null,invulEnd:null,getup:null,follow:null,gas:null,damage:0};
  const baseline=a.hp;
  let shot,requested=false,lastWake=0,observedWake=false,originX,originZ,expected,initialSpeed;
  let f=0;
  const limit=reaction ? (c.kind==="tech"?145:220) : (c.kind==="meleeSwitch"||c.action==="recovery"?130:56);
  function step(tick) {
    f++;
    let input={},enemy={},other={};
    function request(cmd) {
      metrics.input=f;requested=true;input=cmd;originX=a.pos.x;originZ=a.pos.z;
      initialSpeed=Math.hypot(a.vel.x,a.vel.z);
    }
    const {kind,action,offset}=c;
    if(kind==="switch" || kind==="meleeSwitch") {
      if(kind==="switch") {
        if(f<16)input={x:1,held:{boost:true}};
        if(f===1 && action==="step")enemy={releaseShot:true};
      } else {
        if(f===1)input={press:["melee"]};
        if(a.move && a.frame===a.move.startup_ticks+a.move.active_ticks-10)enemy={releaseShot:true};
      }
      const go=kind==="switch" ? f===16 : a.move && a.frame>=a.move.startup_ticks+a.move.active_ticks;
      if(!requested && go) {
        const dx=d.pos.x-a.pos.x,dz=d.pos.z-a.pos.z,n=Math.hypot(dx,dz);
        // Camera faces +Z before the switch. Test forward BD and screen-right Step.
        expected=action==="boost"?[dx/n,dz/n]:action==="step"?[-dz/n,dx/n]:[a.vel.x,a.vel.z];
        const cmd=action==="hold"?{x:1,held:{boost:true},press:["lock"]}:
          action==="boost"?{z:1,press:["lock","boost"]}:{x:-1,press:["lock","step"]};
        request({...cmd,lockView:{x:0,z:1}});
        shot=w.weapons.find(s=>s.a===b && s.type==="bolt" && s.locked);
      } else if(requested && action==="hold") input={x:1,held:{boost:true}};
    } else if(kind==="entry") {
      if(action==="recovery" && f===1)input={press:["melee"]};
      if(action==="bd")input={x:1,held:{boost:true}};
      if(!requested && (action==="idle" || (action==="bd" && f===13) ||
          (action==="recovery" && a.move && a.frame>=a.move.startup_ticks+a.move.active_ticks+a.move.recovery_ticks-4))) {
        request(guard());
      }
    } else if(kind==="block" || kind==="empty") {
      if(f===1){input=guard();if(kind==="block")enemy={releaseShot:true};}
      if(kind==="block" && f>1 && !metrics.block)input={held:{up:true}};
      if(!requested && (kind==="block"?metrics.block!==null:f===2))
        request(action==="step"?full(-1,0,"step"):full(0,-1,"boost"));
    } else {
      if(f===1)other={releaseShot:true};
      if(kind==="tech" && action==="jump" && !requested && !a.stop && a.stun===offset)
        request(full(-1,0,"jump"));
      if(kind==="hard" && !requested && a.down && !a.stop && !a.ground)request(full(-1,0,"jump"));
      if(kind==="getup" && !requested && a.ground && a.down===4) {
        request(action==="shield"?guard():full(-1,0,action));
      }
      // Read the guard at the start of the next tick. With wake==1 the upcoming tick is F73.
      if(kind==="exit" && metrics.getup!==null) {
        const boundary=metrics.getup+72+offset;
        if(action==="jump" && f===boundary-7) input=full(-1,0,"boost");
        if(f===boundary)request(action==="shield"?guard():full(-1,0,action));
      }
      if(kind==="getup" && action==="boost" && metrics.start!==null && f===metrics.start+3)input={press:["jump"]};
    }
    const before=a.pos.clone(),epoch=a.trackEpoch;
    tick([input,enemy,{},other]);
    const ev=w.events.filter(e=>e.a===a).map(e=>e.type);
    if(ev.includes("hit"))metrics.hit??=f;
    if(ev.includes("shieldBlock"))metrics.block??=f;
    if(ev.includes("ukemi")) {metrics.tech=f;metrics.techY=round(a.pos.y);metrics.cut=a.trackEpoch===epoch+1;}
    if(ev.includes("land") && (!reaction || metrics.hit!==null) && metrics.land===null) {
      metrics.land=f;metrics.landX=round(a.pos.x);metrics.landZ=round(a.pos.z);
    }
    if(metrics.hit!==null && metrics.land===null)metrics.peak=round(Math.max(metrics.peak??0,a.pos.y));
    if(a.wake && !observedWake){observedWake=true;metrics.getup=f;}
    if(lastWake && !a.wake)metrics.invulEnd=f;
    lastWake=a.wake;
    if(requested && metrics.start===null) {
      let accepted;
      if(kind==="switch" && action==="hold")accepted=ev.includes("lockSwitch") && a.mobility==="bd";
      else if(kind==="entry" || action==="shield")accepted=a.mobility==="shield";
      else if(kind==="tech" || kind==="hard")accepted=ev.includes("ukemi");
      else accepted=ev.includes(({boost:"dash",step:"step",jump:"inertiaJump"})[action]);
      if(accepted) {
        metrics.start=f;metrics.delay=f-metrics.input;metrics.mode=a.mobility;metrics.gas=a.boost;
        metrics.protected=!!a.wake;
        if(expected) {
          const v=action==="hold"?a.vel:a.impulse;
          metrics.angle=round(angle(v.x,v.z,...expected));
          metrics.travelAngle=round(angle(a.pos.x-before.x,a.pos.z-before.z,...expected));
          metrics.motion=round(Math.hypot(a.pos.x-before.x,a.pos.z-before.z));
          metrics.speedRatio=initialSpeed>.001?round(Math.hypot(a.vel.x,a.vel.z)/initialSpeed):null;
          if(action==="step")metrics.cut=!!shot && !shot.locked && a.trackEpoch===epoch+1;
        }
      }
    }
    if(expected && f===metrics.input){metrics.switchTo=a.opponent.slot;metrics.faceAtInput=round(angle(a.face.x,a.face.z,...expected));}
    if(expected && f===metrics.input+5)metrics.faceAngle=round(angle(a.face.x,a.face.z,...expected));
    if(metrics.start && f>metrics.start && ev.includes("inertiaJump") && kind==="getup")metrics.follow=f;
    if(metrics.tech && f===metrics.tech+5)metrics.techDrift=round(Math.hypot(a.pos.x-originX,a.pos.z-originZ));
    metrics.damage=baseline-a.hp;
    return {f,x:round(a.pos.x),y:round(a.pos.y),z:round(a.pos.z),mode:a.mobility,gas:a.boost,lock:a.opponent.slot,
      wake:a.wake,stun:a.stun,down:a.down,stop:a.stop,hp:a.hp,move:a.move?.move_id,ev};
  }
  return {step,metrics,limit};
}
