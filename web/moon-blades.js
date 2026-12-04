import * as T from "three";
import { buildRibbon, traceEdge } from "./weapon-ribbon.js";

import { actionPhase } from "./move-style.js";
import { moonCrystalMaterial, lunarVeil } from "./yura-fx.js";
import { crystalGlow, plasma } from "./projectile-surface.js";
import { moonThrustTick } from "./yura.js";

const wrist=new T.Vector3();

// Ridge, inner bevel and two tapered horns give the blade a visible edge from either camera.
export function crescentGeometry(width=1) {
  const vertices=[], colors=[], index=[];
  for (let i=0;i<=20;i++) {
    const t=i/20, angle=(t-.5)*Math.PI*1.42, belly=Math.sin(Math.PI*t);
    for (const [inset,depth,r,g,b] of [[0,0,1,.95,1],[.11,.115,.80,.60,1],
      [.47,.035,.52,.29,.80],[.54,0,.94,.82,1],[.16,-.095,.64,.44,.91],[0,0,1,.95,1]]) {
      const radius=1-width*inset*belly;
      vertices.push(radius*Math.sin(angle),depth*belly*width,radius*Math.cos(angle)-.40);
      colors.push(r,g,b);
    }
    if (i) for(let k=0;k<5;k++) {
      const j=i*6+k; index.push(j-6,j-5,j,j-5,j+1,j);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}
// The energy lip follows the cutting edge; the narrower strip leaves the crystal visible.
function projectilePetal(model, scale, tilt, offset, lip, bodyColor=0xc5aaff) {
  const geo=crescentGeometry(lip ? .13 : 1).scale(scale,scale,scale)
    .rotateZ(tilt).translate(0,offset,0);
  model.part(geo,lip ? 0xf6f2ff : bodyColor,lip ? plasma : crystalGlow);
}
export function moonClaw(model) {
  projectilePetal(model,1.5,0,0,false,0x7961b5);
  model.gem(.21,.79,0xfff2ff,5,plasma).translate(0,.07,.45);
}
export function moonClawLip(model) { projectilePetal(model,1.52,0,.012,true); }
export function moonPair(model) {
  for(const s of [-1,1]) {
    projectilePetal(model,1.16,s*.66,s*.27,false);
    model.gem(.16,.68,0xdfcdff,5,plasma).translate(0,s*.28,.39);
  }
}
export function moonPairLips(model) {
  for(const s of [-1,1]) projectilePetal(model,1.18,s*.66,s*.27+.012,true);
}

export function moonArray(root) {
  const geo=crescentGeometry().toNonIndexed(), material=moonCrystalMaterial();
  geo.computeVertexNormals();
  const blades=Array.from({length:4},()=>new T.Mesh(geo,material));
  const veil=lunarVeil();
  const crystal=new T.OctahedronGeometry(.16), gem=new T.MeshBasicMaterial({color:0xf2ccff});
  const trails=blades.slice(0,2).map((blade,i)=>{
    const socket=new T.Group(); socket.rotation.z=-Math.PI/2;
    blade.add(socket);
    return {group:socket,ribbon:buildRibbon(root,"yura",i)};
  });
  for (const blade of blades) {
    const heart=new T.Mesh(crystal,gem); heart.position.z=.35; heart.scale.set(.8,.65,1.3); blade.add(heart);
  }
  root.add(...blades,veil); return {blades,veil,trails,sweepOrigin:new T.Vector3()};
}
// Sleeve blades trail the turn: low-to-high on the pounce, outside-in on
// the return, and crossed in two separate planes at the finisher's contact.
const petalTarget=new T.Vector3();
function cutPetals(blade,branch,side,high,t,weight) {
  const arc=Math.sin(Math.PI*t);
  switch (branch) {
    case "front": petalTarget.set(side*(.64-.36*t),.52+.94*t+high*.18,.15+.98*arc); break;
    case "left": petalTarget.set(.86-1.26*t+side*.17,.97+high*.26,.22+.87*arc); break;
    case "right": petalTarget.set(-.94+1.32*t+side*.18,1.30-.46*t+high*.24,.15+.92*arc); break;
    case "back": petalTarget.set(side*(.25+.50*t),1.62-.83*t+high*.17,.88-.99*t); break;
    case "finish": petalTarget.set(side*(.82-1.32*t),1.12+high*.34*(1-.50*t),.12+.96*arc); break;
  }
  blade.position.lerp(petalTarget,weight);
  blade.rotation.z+=side*weight*(branch==="finish" ? -1.12*t : .62*arc);
}
export function poseMoonArray(cur,a) {
  const {blades,veil}=cur.moons, m=a.move, shield=m?.variant==="crescentGuard";
  const guarding=shield && a.frame>=m.startup_ticks && a.frame<m.startup_ticks+m.active_ticks;
  veil.visible=!!guarding;
  veil.position.set(0,1,.88);
  if (shield) veil.scale.setScalar(m.shield_radius_m);
  if (guarding) {
    const u=veil.material.uniforms;
    u.tick.value=a.time; u.impactAge.value=Math.min(20,Math.max(0,a.time-(a.wardLocalAt ?? -Infinity)));
    if (a.wardRipple) u.impactPoint.value.fromArray(a.wardRipple);
  }
  const crystal=blades[0].material.uniforms;
  crystal.tick.value=a.time;
  crystal.phase.value=shield ? 1 : m ? .5+.46*Math.sin(Math.PI*Math.min(1,a.frame/(m.startup_ticks+m.active_ticks)))
    : Math.min(.8,(a.charge || 0)/75);
  const cutting=m && (m.move_id.startsWith("melee") || m.move_id==="special_melee");
  const swing=cutting ? Math.sin(Math.PI*Math.min(1,a.frame/(m.startup_ticks+m.active_ticks))) : 0;
  const launch=m && ["main_shot","charge_shot"].includes(m.move_id) ? actionPhase(m,a.frame) : null;
  const cut=m?.meleeBranch && actionPhase(m,a.frame);
  const age = m ? a.frame-m.startup_ticks : 0;
  const wings = m?.variant==="moonPass" && age>=0 && age<moonThrustTick;
  blades.forEach((blade,i)=>{
    const side=i%2 ? 1 : -1, high=i<2 ? 1 : -1;
    if (shield) {
      const t=Math.min(1,a.frame/m.startup_ticks), theta=i*Math.PI/2+Math.PI/4;
      blade.position.set(Math.cos(theta)*.61*m.shield_radius_m,1+Math.sin(theta)*.61*m.shield_radius_m,-.18+t*1.08);
      blade.rotation.set(Math.PI/2,0,theta-Math.PI/2,"ZXY");
      blade.scale.setScalar(.46);
      if (m.ultimateName && t<1) {
        // Open the upper petals like a fan while the arms gather, then seat
        // every edge on the same ward disc at the first active frame.
        const fan=Math.sin(Math.PI*t), outward=Math.sign(Math.cos(theta));
        const upper=Math.sin(theta)>0;
        blade.position.x+=outward*fan*(upper ? .82 : .32);
        blade.position.y+=fan*(upper ? .46 : -.12);
        blade.rotation.z+=outward*fan*(upper ? .78 : .31);
      }
    } else if (m?.variant==="moonVault") {
      const t=T.MathUtils.clamp(age/m.active_ticks,0,1), coil=Math.sin(Math.PI*t);
      // Curl the petals around the somersaulting sleeves in the body's frame.
      petalTarget.set(side*(.57+.17*high),1.02+.32*high-side*.16*coil,-.25-.28*coil);
      blade.position.copy(cur.root.worldToLocal(cur.body.localToWorld(petalTarget)));
      blade.rotation.set(.28+.24*high,side*.78,side*(.51+.27*coil));
      blade.quaternion.premultiply(cur.body.quaternion);
      blade.scale.setScalar(.34);
    } else if (wings) {
      const bank=T.MathUtils.clamp((a.vel.x*a.launchDir.z-a.vel.z*a.launchDir.x)/40,-1,1);
      blade.position.set(side*(i<2 ? 1.10 : .74),1.18+high*.35-side*bank*.32,-.52-high*.22);
      blade.rotation.set(.38,side*1.10,side*.79-bank*.28);
      blade.scale.setScalar(.43);
    } else {
      const beat=a.time*.045+i*Math.PI;
      blade.position.set(side*(.50+.12*high+.30*swing),1.05+high*.34+.075*Math.sin(beat),
        -.22-.15*high+.82*swing*(i<2 ? 1 : .42));
      blade.rotation.set(.48+high*.18,side*(.75-swing*1.6),side*(.48+.54*swing));
      blade.scale.setScalar(.32+.09*swing);
      if (launch && (i===0 || (i===1 && m.move_id==="charge_shot"))) {
        cur.root.worldToLocal(cur.rig.limbs[i*4+1].tip.getWorldPosition(wrist));
        wrist.x+=side*.16; wrist.z+=.24+.19*launch.strike;
        blade.position.lerp(wrist,launch.weight);
        blade.rotation.z+=side*launch.weight*(.75-1.4*launch.strike);
      }
      if (cutting && i<2) {
        cur.root.worldToLocal(cur.rig.limbs[i*4+1].tip.getWorldPosition(wrist));
        wrist.z+=.32; wrist.x+=side*.15;
        blade.position.lerp(wrist,swing);
      }
      if (cut) {
        const t=T.MathUtils.smoothstep(a.frame-(i<2 ? 0 : 2),m.startup_ticks*.55,m.startup_ticks+m.active_ticks*.71);
        cutPetals(blade,m.meleeBranch,side,high,t,cut.weight);
      }
    }
  });
  for (const trail of cur.moons.trails) traceEdge(cur,trail,a);
}
