// Fixed-clock trials. Each crossing has a same-input control on the starting side.
import {redReticle,lockRange} from "../web/combat.js";
import {setFlightForm} from "./flight-chain-cases.mjs";

const radians = Math.PI / 180;
const speed = a => Math.hypot(a.vel.x,a.vel.z);
const angle = (a,b) => Math.atan2(Math.abs(a.x*b.z-a.z*b.x),a.x*b.x+a.z*b.z)/radians;
const forward = {x:0,z:1};
const clocks = {armor:"form",mepe:"mepeTicks",sail:"phantomTicks",sync:"syncTicks"};

function putInAir(w) {
  const [a,b,c,d]=w.f;
  a.pos.set(-8,13,-39); b.pos.set(-8,13,-18);
  c.pos.set(-26,0,-45); d.pos.set(10,13,-38);
  a.vel.set(0,0,0); a.ground=b.ground=d.ground=false;
  a.face.set(0,0,1); a.opponent=b;
}
function formRemaining(a,form) {
  if (form==="chant") return Math.max(0,a.arts.chantUntil-a.time);
  return a[clocks[form]] ?? 0;
}
function expireForm(a,form,ticks) {
  if (form==="chant") a.arts.chantUntil=a.time+ticks;
  else if (clocks[form]) a[clocks[form]]=ticks;
}
export function expiryTrial(w,state,mode,next,expiry="burst",control=false) {
  putInAir(w);
  const [a,b,,d]=w.f;
  if (mode==="ukemi") {
    if (state.id==="meridian") w.hit(b,a,b.kit.main_shot,"shot");
    w.hit(d,a,d.kit.charge_shot,"wave",a.face);
    for (let f=0;f<100 && (a.stop || a.stun>8);f++) w.tick();
    if (!a.launchRecoverable || a.ground || !a.stun) throw Error("Missing recoverable launch");
  }
  setFlightForm(a,{...state,awake:false});
  a.aw=a.def.awaken_max*state.meter;
  a.awaken();
  const fullDuration=a.awake;
  const end={bd:18,step:7,ukemi:2}[mode];
  if (!control && expiry!=="form") a.awake=end;
  if (!control && expiry!=="burst") expireForm(a,state.form,end);
  const frames=[];
  let follow=null;
  for (let f=1;f<=end+17;f++) {
    const cmd={x:.8,z:.6};
    if (mode==="bd") cmd.held={boost:true};
    if (f===1) cmd.press=[{bd:"boost",step:"step",ukemi:"jump"}[mode]];
    if (f===end+1 && next!=="hold") cmd.press=[next];
    const old=a.pos.clone(), beforeFace=a.face.clone();
    w.tick([cmd]);
    const events=w.events.filter(e=>e.a===a).map(e=>e.type);
    if (f===1 && !events.includes({bd:"dash",step:"step",ukemi:"ukemi"}[mode])) throw Error("Missing "+mode);
    if (next!=="hold" && f>end && follow===null &&
        (next==="shield" ? a.mobility==="shield" : events.includes(next==="boost"?"dash":"step"))) follow=f-end;
    if (f>=end-1 && f<=end+10) frames.push({f:f-end,awake:a.awake,form:formRemaining(a,state.form),speed:speed(a),
      distance:Math.hypot(a.pos.x-old.x,a.pos.z-old.z),yaw:angle(beforeFace,a.face),mode:a.mobility,ended:events.includes("awakenEnd")});
  }
  return {fullDuration,follow,frames};
}

export function boundaryTrial(w,state,range,crossAt,sign,control=false) {
  putInAir(w);
  const [a,b,,d]=w.f;
  setFlightForm(a,state);
  const effective=lockRange(a.kit.main_shot,a);
  const threshold=range==="38m"?38:effective;
  if (!Number.isFinite(threshold)) return null;
  const frames=[];
  // F1 switches into BD, F8 triggers a mobile BR, F9 switches during startup.
  // F47 cancels into BD after the support rifle's longer recovery; F62 switches into Step.
  for(let f=1;f<=68;f++) {
    const distance=threshold+(control ? -sign*.06 : sign*Math.max(-.30,Math.min(.30,(f-crossAt+.5)*.12)));
    for(const [target,bearing] of [[b,-9],[d,9]]) {
      target.pos.set(a.pos.x+Math.sin(bearing*radians)*distance,a.pos.y,a.pos.z+Math.cos(bearing*radians)*distance);
      target.vel.set(0,0,0);target.ground=false;
    }
    const before=a.pos.clone(),face=a.face.clone(),red=redReticle(a,a.opponent);
    const cmd={x:.34,z:.94,held:{boost:f<8 || f>=47 && f<62}};
    if (f===1) Object.assign(cmd,{press:["lock","boost"],lockView:forward});
    if (f===8) cmd.releaseShot=true;
    if (f===9) Object.assign(cmd,{press:["lock"],lockView:forward});
    if (f===47) cmd.press=["boost"];
    if (f===62) Object.assign(cmd,{press:["step","lock"],lockView:forward});
    w.tick([cmd]);
    frames.push({f,distance,red,faceX:a.face.x,faceZ:a.face.z,yaw:angle(face,a.face),speed:speed(a),
      travel:Math.hypot(a.pos.x-before.x,a.pos.z-before.z),mode:a.mobility,move:a.move?.move_id ?? "",
      target:a.opponent.slot,events:w.events.filter(e=>e.a===a).map(e=>e.type)});
  }
  return {threshold,effective,frames};
}

export function measureEdgeState(make,state) {
  const lock=[],expiry=[];
  for(const range of ["38m","weapon"])for(const cross of [1,8,9,62])for(const sign of [-1,1]) {
    const live=boundaryTrial(make(),state,range,cross,sign);
    if (!live) continue;
    const ref=boundaryTrial(make(),state,range,cross,sign,true);
    const f=live.frames[cross-1],r=ref.frames[cross-1];
    const near=live.frames.slice(Math.max(0,cross-2),cross+2);
    lock.push({id:state.id,form:state.form,awake:state.awake,range,threshold:live.threshold,effective:Number.isFinite(live.effective)?live.effective:"unlimited",
      cross,sign,redBefore:r.red,redAt:f.red,target:f.target,mode:f.mode,move:f.move,speed:f.speed,travel:f.travel,yaw:f.yaw,
      extraYaw:Math.max(...near.map(v=>angle({x:v.faceX,z:v.faceZ},{x:ref.frames[v.f-1].faceX,z:ref.frames[v.f-1].faceZ}))),
      extraStop:near.filter(v=>v.travel<1e-7 && ref.frames[v.f-1].travel>1e-5).length,
      switches:live.frames.filter(v=>v.events.includes("lockSwitch")).length,
      dash:live.frames.find(v=>v.events.includes("dash"))?.f,
      shot:live.frames.find(v=>v.move==="main_shot")?.f,
      step:live.frames.find(v=>v.events.includes("step"))?.f});
  }
  const burstState={...state,meter:state.awake?1:.5};
  for (const mode of ["bd","step","ukemi"]) for (const next of ["hold","boost","step","shield"]) {
    const ref=expiryTrial(make(),burstState,mode,next,"burst",true);
    for (const end of state.form==="base"?["burst"]:["burst","form","both"]) {
      const {fullDuration,frames,follow}=expiryTrial(make(),burstState,mode,next,end);
      const [prev,zero,one]=frames;
      expiry.push({id:state.id,form:state.form,meter:burstState.meter,mode,next,end,fullDuration,
        awake0:zero.awake,form0:zero.form,ended:zero.ended,mode0:zero.mode,vMinus1:prev.speed,v0:zero.speed,v1:one.speed,
        d0:zero.distance,d1:one.distance,yaw0:zero.yaw,follow,controlFollow:ref.follow,
        v10:frames.at(-1).speed,controlV10:ref.frames.at(-1).speed});
    }
  }
  const rear=[-.05,.05].map(offset=>rearTrial(make(),state,offset)).filter(Boolean);
  return {lock,expiry,travel:measureTravel(make,state),rear};
}
// Four fighters advance through normal inputs. Mirror the enemy runs to keep both
// selectable targets at the same range before the switch.
export function travelTrial(w,state,sign,action,initial) {
  putInAir(w);
  const [a,b,,d]=w.f;
  setFlightForm(a,state);
  a.pos.set(-12,17,0);
  b.pos.set(-12,17,initial); d.pos.set(-12,17,-initial);
  b.vel.set(0,0,0); d.vel.set(0,0,0);
  a.face.set(1,0,0);
  const samples=[];
  for (let f=1;f<=19;f++) {
    const x=1,z=0;
    const cmd={x,z,held:{boost:true}};
    if (f===1) cmd.press=["boost"];
    if (action==="windup" && f===15 || action==="shot" && f===16) cmd.releaseShot=true;
    if (f===16 && action!=="shot") {
      cmd.press=action==="windup"?["lock"]:["lock",action];
      cmd.lockView=forward;
    }
    const old=a.pos.clone(),face=a.face.clone();
    w.tick([cmd,{z:sign,held:{boost:true}}, {}, {z:-sign,held:{boost:true}}]);
    samples.push({f,d:a.pos.distanceTo(a.opponent.pos),red:redReticle(a,a.opponent),
      mode:a.mobility,move:a.move?.move_id ?? "",target:a.opponent.slot,yaw:angle(face,a.face),
      faceX:a.face.x,faceZ:a.face.z,travel:Math.hypot(a.pos.x-old.x,a.pos.z-old.z),
      events:w.events.filter(e=>e.a===a).map(e=>e.type)});
  }
  return samples;
}
export function measureTravel(make,state) {
  const w=make();setFlightForm(w.f[0],state);
  const effective=lockRange(w.f[0].kit.main_shot,w.f[0]),rows=[];
  for (const threshold of new Set([38,effective])) {
    if (!Number.isFinite(threshold)) continue;
    for (const sign of [-1,1]) for (const action of ["boost","shot","windup","step"]) {
      let initial=threshold;
      let frames;
      for (let i=0;i<9;i++) {
        frames=travelTrial(make(),state,sign,action,initial);
        const middle=(frames[14].d+frames[15].d)/2;
        if (Math.abs(middle-threshold)<.0001) break;
        initial+=threshold-middle;
      }
      const pre=frames[14],at=frames[15];
      const offset=Math.max(.75,Math.abs(at.d-pre.d)*2);
      const ref=travelTrial(make(),state,sign,action,initial-sign*offset);
      rows.push({id:state.id,form:state.form,awake:state.awake,threshold,sign,action,initial,
        d15:pre.d,d16:at.d,red15:pre.red,red16:at.red,target:at.target,mode:at.mode,move:at.move,
        events:at.events.join("/"),travel:at.travel,controlTravel:ref[15].travel,yaw:at.yaw,
        yawDifference:angle({x:at.faceX,z:at.faceZ},{x:ref[15].faceX,z:ref[15].faceZ}),
        crossed:(pre.d-threshold)*sign<0 && (at.d-threshold)*sign>=0});
    }
  }
  return rows;
}

export function rearTrial(w,state,offset,tick=cmd=>w.tick(cmd)) {
  putInAir(w);const [a,b]=w.f;
  setFlightForm(a,state);
  const threshold=lockRange(a.kit.main_shot,a);
  if(!Number.isFinite(threshold)) return null;
  for(let f=0;f<14;f++) tick([{z:-1,held:{boost:true}}]);
  // The two stock casts differ only in target distance at the press.
  b.pos.copy(a.pos);b.pos.z+=threshold+offset;b.vel.set(0,0,0);
  const start=a.pos.clone(),face=a.face.clone();
  const frames=[];
  for(let f=1;f<=40;f++) {
    const old=a.pos.clone(),prior=a.face.clone();
    tick([{z:-1,releaseShot:f===1}]);
    frames.push({f,red:a.castRed,yaw:angle(prior,a.face),turned:angle(face,a.face),mode:a.mobility,
      step:Math.hypot(a.pos.x-old.x,a.pos.z-old.z),travel:Math.hypot(a.pos.x-start.x,a.pos.z-start.z),
      fire:w.events.some(e=>e.a===a && e.type==="moveRelease")});
  }
  return {id:state.id,form:state.form,awake:state.awake,threshold,offset,red:frames[0].red,
    yaw1:frames[0].yaw,travel1:frames[0].step,yaw2:frames[1].turned,travel5:frames[4].travel,
    fire:frames.find(r=>r.fire)?.f ?? null};
}
