import { DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import {aegisFaces,bypassAegis} from "./sylvie.js";
import { yellowLock } from "./combat.js";
import { keepInsideArena } from "./arena-collision.js";

import {projectileClearance,wardEntry} from "./projectile-contact.js";
import { shieldFaces, shieldImpact } from "./shield.js";

const up=new Vector3(0,1,0);
const eye=a=>a.pos.clone().add(up);
const wardRadius=1.55;
export const wardCenter=a=>eye(a).addScaledVector(a.face,.88);
function wardOpen(a) {
  const m=a.move;
  if (a.mobility === "shield") return !!a.hp && !a.dead;
  return (m?.variant==="phantomBash" || m?.variant==="courtWard" || m?.variant==="crescentGuard" || m?.variant==="saberSpin") && !a.dead && a.hp>0 && !a.stun && !a.down &&
    a.frame>=m.startup_ticks && a.frame<m.startup_ticks+m.active_ticks;
}
export function wardRiposteReady(a) {
  const age=a.time-a.wardLocalAt;
  return a.move?.variant==="courtWard" && a.moveSpent && age>=0 && age<14;
}
function wardFlash(w,a,point,source) {
  if (a.mobility === "shield") { shieldImpact(w,a,point); return; }
  const firstMirror=a.move.variant==="courtWard" && a.wardPulseAt===-Infinity;
  if (a.move.variant==="courtWard") {
    a.wardLocalAt=a.time;
    if (source && !a.wardReturned) {
      a.wardReturned=true;
      const pos=wardCenter(a), dir=eye(source).sub(pos);
      if (dir.lengthSq()<.0001) dir.copy(a.face);
      const m={...a.move, variant:"mirrorReturn", damage:105, down_value:35,
        startup_ticks:16,aim_commit_tick:1,homing_turn_rate_rad_per_sec:0,homing_pitch_rate_rad_per_sec:0,
        projectile_range_m:60, hitstun_ticks_override:18};
      dir.normalize();
      const radius=.40,length=projectileClearance(w.terrain,pos,dir,m.projectile_range_m,radius);
      w.weapons.push({type:"mirrorReturn",a,b:source,m,pos,dir,radius,length,age:0});
    }
  }
  if(w.frame-(a.wardFlashAt??-100)<5) return;
  a.wardFlashAt=w.frame;
  a.wardLocalAt=a.time;
  if (a.move.variant==="crescentGuard") {
    const delta=point?.clone().sub(wardCenter(a)), r=a.move.shield_radius_m;
    a.wardRipple=delta ? [(delta.x*a.face.z-delta.z*a.face.x)/r,delta.y/r] : [0,0];
  }
  if (a.move.variant==="courtWard") {
    a.wardPulseAt=a.time;
    const offset=point ? point.clone().sub(wardCenter(a)) : new Vector3();
    a.wardRipple=[(offset.x*a.face.z-offset.z*a.face.x)/wardRadius,offset.y/wardRadius];
  }
  w.emit("wardImpact",a,{pos:point?.clone() ?? wardCenter(a),move:a.move,color:a.move.visual_color,firstMirror});
}
export function wardIntersection(a,from,dir,limit,radius=0) {
  if(!wardOpen(a) || (a.move?.variant==="phantomBash" && !aegisFaces(a,dir))) return null;
  if ((a.mobility === "shield" || a.move?.variant==="saberSpin") && !shieldFaces(a,dir)) return null;
  const shieldRadius = a.mobility === "shield" ? 1.1 : a.move.shield_radius_m ?? wardRadius;
  return discIntersection(a,from,dir,limit,radius+shieldRadius);
}
function discIntersection(a,from,dir,limit,radius) {
  const approach=dir.dot(a.face);
  if(approach>=-.001) return null;
  const center=wardCenter(a);
  const t=center.clone().sub(from).dot(a.face)/approach;
  if(t<0 || t>limit) return null;
  return from.clone().addScaledVector(dir,t).distanceToSquared(center)<=radius**2 ? t : null;
}
function impactWard(w,ward,point,source) {
  if (!ward.escort) return wardFlash(w,ward.defender,point,source);
  const move=ward.escort.move;
  w.emit("wardImpact",ward.defender,{pos:point.clone(),move,color:move.visual_color});
}
export function wardBeamDistance(w,s,length,radius) {
  const shield=firstWard(w,s,s.pos,length,radius);
  if(!shield) return null;
  impactWard(w,shield,s.pos.clone().addScaledVector(s.dir,shield.distance),s.a);
  return shield.distance;
}
const wardTouch=new Vector3();
function firstWard(w,s,start,length,radius,solid=false) {
  let nearest=null;
  for(const defender of w.enemies(s.a)) {
    if (defender.mepeTicks && defender.hp && !defender.dead && !s.m?.piercesGuard && !s.m?.blast_ticks && s.m?.shockwave_at!=="impact") {
      const escort=defender.rushClones?.find(c=>c.role==="spin" && c.move && c.frame>=c.move.startup_ticks);
      if (escort && shieldFaces(escort,s.dir)) {
        const r=escort.move.shield_radius_m;
        const distance=solid ? wardEntry(start,s.dir,s,wardCenter(escort),escort.face,r,length,wardTouch) : discIntersection(escort,start,s.dir,length,radius+r);
        if(distance!==null && distance<=length && (!nearest || distance<nearest.distance)) nearest={defender,distance,escort,point:solid && wardTouch.clone()};
      }
    }
    if (defender.move?.variant==="phantomBash" && bypassAegis(s.m)) continue;
    if ((s.m?.piercesGuard && !defender.awake) || (defender.move?.variant==="saberSpin" && (s.m?.blast_ticks || s.m?.shockwave_at==="impact"))) continue;
    if(!wardOpen(defender) || (defender.move?.variant==="phantomBash" && !aegisFaces(defender,s.dir)) ||
       ((defender.mobility==="shield" || defender.move?.variant==="saberSpin") && !shieldFaces(defender,s.dir))) continue;
    const r=defender.mobility==="shield" ? 1.1 : defender.move.shield_radius_m ?? wardRadius;
    const distance=solid ? wardEntry(start,s.dir,s,wardCenter(defender),defender.face,r,length,wardTouch) : discIntersection(defender,start,s.dir,length,radius+r);
    if(distance!==null && distance<=length && (!nearest || distance<nearest.distance))
      nearest={defender,distance,point:solid && wardTouch.clone()};
  }
  return nearest;
}
export function wardBolt(w,s,start,length) {
  const ward=firstWard(w,s,start,length,s.radius,true);
  if(!ward) return false;
  const {defender,distance}=ward;
  s.pos.copy(start).addScaledVector(s.dir,distance);
  if (ward.escort || defender.mobility === "shield" || defender.move.variant==="phantomBash" || defender.move.variant==="crescentGuard" || defender.move.variant==="saberSpin") {
    impactWard(w,ward,ward.point);
    s.absorbed=true;
    return true;
  }
  s.dir.reflect(defender.face).normalize();
  s.pos.addScaledVector(s.dir,.025);
  s.waveOrigin?.copy(s.pos);
  s.b=s.a; s.a=defender;
  s.targetEpoch=s.b.trackEpoch; s.locked=false; s.hit=false; s.returning=false;
  if(s.m.boomerang_return_ticks) s.m={...s.m,boomerang_return_ticks:0};
  wardFlash(w,defender,ward.point);
  return true;
}
export function wardBlocksHit(w,a,b,delivery,incoming,move) {
  if(b.mobility === "shield" || !wardOpen(b) || !["shot","beam","contact"].includes(delivery)) return false;
  if(b.move.variant==="crescentGuard" && delivery==="contact") return false;
  const dir=incoming ?? b.pos.clone().sub(a.pos).normalize();
  if(b.move.variant==="phantomBash" && (delivery==="contact" || bypassAegis(move) || !aegisFaces(b,dir))) return false;
  if(move?.piercesGuard && !b.awake) return false;
  if(b.move.variant==="saberSpin" && (delivery==="contact" || !shieldFaces(b,dir) || move?.blast_ticks || move?.shockwave_at==="impact")) return false;
  if(dir.dot(b.face)>=-.18) return false;
  if(delivery==="contact" && !move?.remoteContact && !a.escapeGuard && a.pos.distanceTo(b.pos)<5.2) {
    a.stun=Math.max(a.stun,26);
    w.interrupt(a,0,b.face,"light");
    const next=a.pos.clone().addScaledVector(b.face,1.4);
    w.terrain.slide?.(a.pos,next);
    keepInsideArena(next,w.stage.arena_radius||w.stage.radius);
    a.pos.copy(next);
  }
  wardFlash(w,b,undefined,delivery==="shot" ? undefined : a);
  return true;
}
export function castField(w,a,b,m,aim,type="gravityWell") {
  const origin=eye(a), {dir,locked}=aim(a,b,m,origin);
  const range=locked ? Math.min(m.field_range_m,origin.distanceTo(eye(b))) : m.field_range_m;
  const floor=w.terrain.floorBase??0;
  const ground=dir.y<0 ? Math.max(0,(origin.y-floor-.65)/-dir.y) : Infinity;
  const length=Math.min(ground,w.terrain.clip?.(origin,dir,range)??range);
  const pos=origin.addScaledVector(dir,Math.max(0,length-.16));
  keepInsideArena(pos,w.stage.arena_radius||w.stage.radius);
  const floorY=w.terrain.height?.(pos,pos)??floor;
  if (type==="cafeStage") pos.y=floorY+.06;
  if (m.elementField && m.element==="dendro") pos.y=floorY+.12;
  if (m.ultimateName && m.variant==="blackSun") m={...m,eclipseCast:a.eclipseCast};
  w.weapons.push({type,a,b,m,pos,floorY,age:0,radius:0,
    ...(type==="cafeStage" && m.ultimateName && {encoreCast:a.encoreCast})});
  w.emit("fire",a,{move:m,pos:pos.clone(),color:m.visual_color});
}
export function advanceField(w,s) {
  const {m,a,pos,age}=s;
  const tick=age-m.field_windup;
  const collapse=tick===m.field_ticks && m.collapseDamage>0;
  if(a.dead || !a.hp || (tick>=m.field_ticks && !collapse)) return false;
  s.radius=m.field_radius_m*Math.min(1,Math.max(0,(tick+1)/12));
  if(tick<0) return true;
  const pulse=collapse ? {...m,damage:m.collapseDamage,down_value:100} : m;
  if(collapse) w.emit("gravityCollapse",a,{move:m,pos:pos.clone()});
  for(const b of w.enemies(a)) {
    if(b.dead || !b.hp || yellowLock(b)) continue;
    const target=eye(b), delta=pos.clone().sub(target), dist=delta.length();
    if(dist>s.radius) continue;
    if(dist>.001 && (w.terrain.clip?.(target,delta.clone().normalize(),dist)??dist)<dist-.001) continue;
    if(dist>.04 && m.element!=="dendro") {
      delta.multiplyScalar(Math.min(dist,.11+.13*(1-dist/m.field_radius_m))/dist);
      const next=b.pos.clone().add(delta);
      w.terrain.slide?.(b.pos,next);
      next.y=Math.max(w.terrain.height?.(next,b.pos)??0,next.y);
      keepInsideArena(next,w.stage.arena_radius||w.stage.radius);
      b.pos.copy(next);
    }
    if(collapse || tick%18===0) w.hit(a,b,pulse,"field",new Vector3().subVectors(target,pos).normalize());
  }
  return !collapse;
}
export function startBarrage(w,a,b,m,muzzle,aim) {
  const pos=muzzle(w,a);
  const {dir}=aim(a,b,m,pos);
  if (m.variant==="astralSweep") {
    const right=new Vector3(dir.z,0,-dir.x).normalize();
    a.travelSide=a.castAxis.dot(right)<0 ? -1 : 1;
    a.launchDir.copy(right).multiplyScalar(a.travelSide);
  }
  w.weapons.push({type:"starScore",a,b,m,pos,dir,age:0});
}
const crownRings=[
  {count:8,spread:.080,radius:.64,speed:31,phase:Math.PI/8,twist:.48},
  {count:12,spread:.153,radius:1.22,speed:26,phase:0,twist:-.38},
];
// Lay the two rings in the plane perpendicular to the cast, including for aerial casts.
// Lift each ring just enough to keep its bottom lane playable against a grounded target.
export function castStarCrown(w,a,b,m,origin,aim,fireBolt) {
  const {dir,locked}=aim(a,b,m,origin);
  if (m.ultimateName) m={...m,eclipseCast:a.eclipseCast};
  const right=new Vector3(dir.z,0,-dir.x).normalize();
  const vertical=dir.clone().cross(right);
  const depth=locked ? Math.max(12,origin.distanceTo(eye(b))) : 36;
  const focus=origin.clone().addScaledVector(dir,depth);
  const floor=w.terrain.height?.(focus,focus)??w.terrain.floorBase??0;
  fireBolt(w,a,b,m,0,0,{fixedDirection:true,dir,pos:origin});
  for(const {count,spread,radius,speed,phase,twist} of crownRings) {
    const wave={...m,projectile_speed_mps:speed};
    const width=depth*spread, height=width*.80;
    const lift=Math.max(0,floor+.65+height*vertical.y-focus.y);
    for(let i=0;i<count;i++) {
      const angle=phase+2*Math.PI*i/count;
      const portAngle=angle+twist;
      const offset=right.clone().multiplyScalar(radius*Math.cos(portAngle))
        .addScaledVector(vertical,radius*.62*Math.sin(portAngle));
      offset.y+=.32;
      const distance=offset.length();
      offset.divideScalar(distance);
      const clear=w.terrain.clip?.(origin,offset,distance)??distance;
      const pos=origin.clone().addScaledVector(offset,Math.max(0,clear-.015));
      const target=focus.clone().addScaledVector(right,width*Math.cos(angle))
        .addScaledVector(vertical,height*Math.sin(angle));
      target.y+=lift;
      const heading=target.sub(pos).normalize();
      fireBolt(w,a,b,wave,0,i+1,{fixedDirection:true,dir:heading,pos,quiet:true});
    }
  }
}
export function advanceBarrage(w,s,fireBolt,muzzle) {
  const {a,b,m}=s;
  if(a.move!==m || a.dead || !a.hp) return false;
  const frame=a.frame-m.startup_ticks;
  if (m.variant==="astralSweep") {
    const index=Math.floor(frame/2);
    if (frame<0 || frame>=m.active_ticks) return false;
    if (s.played!==index) {
      s.played=index;
      fireBolt(w,a,b,m,(index-4)*4*a.travelSide,index,
        {fixedDirection:true,dir:s.dir,pos:muzzle(w,a),quiet:index!==0});
    }
    return index<8;
  }
  const wave=Math.floor(frame/12);
  if(wave<0 || wave>2) return false;
  if(s.played===wave) return true;
  s.played=wave;
  const pos=muzzle(w,a);
  const move={...m,projectile_speed_mps:[19,23,27][wave],visual_color:wave===1?m.burst_alt_visual_color:m.visual_color};
  for(let j=-6;j<=6;j++) {
    const dir=s.dir.clone().applyAxisAngle(up,(j+(wave===1?.5:0))*.106);
    dir.y+=.065*Math.sin(j*.87+wave*2);
    dir.normalize();
    fireBolt(w,a,b,move,0,j+6,{fixedDirection:true,dir,pos,quiet:j!==0});
  }
  return wave<2;
}

// One quad serves as parchment for every seal. Only the inscriptions and
// their animation uniforms belong to an individual cast.
let courtQuad;
const courtVertex = `
  varying vec2 page;
  uniform float emblem;
  void main() {
    page=uv*2.-1.;
    vec4 eye=modelViewMatrix*vec4(position,1.);
    if (emblem>1.5) {
      eye=modelViewMatrix*vec4(0.,0.,0.,1.);
      eye.xy+=position.xy*length(modelMatrix[0].xyz);
    }
    gl_Position=projectionMatrix*eye;
  }`;
const courtFragment = `
  varying vec2 page;
  uniform float emblem, age;
  float line(float d,float w) { return 1.-smoothstep(w,w+.012,abs(d)); }
  void main() {
    float r=length(page), angle=atan(page.y,page.x+.00001)+age*.65;
    float marks=step(.91,cos(angle*24.))*step(.76,r)*step(r,.90);
    float rim=line(r-.91,.011)+line(r-.72,.009);
    float compass=.17+.38*pow(abs(cos(angle*4.)),8.);
    float star=line(r-compass,.016);
    float ink=rim+marks;
    if (emblem<.5) ink+=star+line(r-.59,.007);
    if (emblem>1.5) {
      float flare=abs(page.x)+abs(page.y)+8.*abs(page.x*page.y);
      ink=(1.-smoothstep(.78,.99,flare))*(1.-smoothstep(.16,1.,r));
    }
    float alpha=clamp(ink,0.,1.)*(1.-smoothstep(.30,1.,age));
    if (alpha<.015) discard;
    vec3 gilt=mix(vec3(.98,.53,.07),vec3(1.,.95,.65),clamp(ink*.60+.25*(1.-r),0.,1.));
    if (emblem>2.5) gilt=mix(vec3(.96,.04,.025),vec3(1.,.87,.62),1.-smoothstep(.03,.65,r));
    gl_FragColor=vec4(gilt,alpha);
    #include <colorspace_fragment>
  }`;

function inscription(group,name,emblem,radius) {
  if (!courtQuad) {
    courtQuad=new PlaneGeometry(2,2);
    courtQuad.userData.reusable=true;
  }
  const material=new ShaderMaterial({
    uniforms:{emblem:{value:emblem},age:{value:0}},vertexShader:courtVertex,fragmentShader:courtFragment,
    side:DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,
  });
  const mesh=new Mesh(courtQuad,material);
  mesh.name=name;
  mesh.scale.setScalar(radius);
  mesh.renderOrder=4;
  group.add(mesh);
  return mesh;
}

export function courtBurst(e,terrain) {
  const m=e.move, actor=e.attacker ?? e.a;
  if (actor?.def?.character_id!=="eleanor") return null;
  const launch=e.type==="moveRelease" && m?.variant==="starLungeRiposte";
  const trail=e.type==="courtWake" && m?.variant==="starLungeRiposte";
  const impact=e.type==="hit" && e.delivery==="contact" && m?.foilStroke==="astrolabe";
  const collapse=e.type==="gravityCollapse";
  if (!launch && !trail && !impact && !collapse) return null;
  const mesh=new Group();
  mesh.position.copy(e.pos);
  mesh.rotation.y=Math.atan2(actor.launchDir.x,actor.launchDir.z);
  if (collapse) {
    mesh.name="Collapsed event horizon";
    const axial=inscription(mesh,"Tidal flash",3,1);
    axial.scale.set(m.field_radius_m,.59,1);
    const meridian=inscription(mesh,"Polar flash",3,1);
    meridian.scale.set(.42,m.field_radius_m*.66,1);
    inscription(mesh,"Accretion echo",1,m.field_radius_m*.64).rotation.x=-1.27;
  } else if (launch) {
    mesh.name="Heel sigil";
    mesh.position.addScaledVector(actor.launchDir,-.66);
    mesh.position.y=(terrain?.height?.(mesh.position,e.pos) ?? terrain?.floorBase ?? 0)+.045;
    inscription(mesh,"Compass rose",0,1.62).rotation.x=-Math.PI/2;
  } else if (trail) {
    mesh.name="Propulsion rings";
    mesh.position.y+=.94;
    inscription(mesh,"Star ring",0,.71);
    inscription(mesh,"Inner halo",1,.44).position.z=-.24;
  } else {
    mesh.name="Astrolabe detonation";
    mesh.position.y+=1.06;
    inscription(mesh,"Ecliptic",0,1.56).rotation.y=.30;
    inscription(mesh,"Equator",1,1.72).rotation.x=1.15;
    inscription(mesh,"Meridian",1,1.49).rotation.y=1.39;
    inscription(mesh,"Nova",2,.81);
  }
  return {mesh,court:true,born:e.frame,ticks:launch ? 27 : trail ? 15 : 25};
}

// Remember each extension once per beat. The afterimage stays where the
// point actually was, independently of subsequent footwork or camera yaw.
export function foilTipGlint(cur,a,frame) {
  const age=a.frame-(a.move?.startup_ticks ?? 0);
  if (a.move?.foilStroke!=="triple" || age<0 || age>=a.move.active_ticks) {
    cur.foilPulse=-1;
    return null;
  }
  const phase=age*3/a.move.active_ticks, index=Math.floor(phase);
  if (phase-index<.29 || cur.foilPulse===index) return null;
  cur.foilPulse=index;
  const mesh=new Group();
  mesh.name="Foil tip "+(index+1);
  cur.gear[0].group.localToWorld(mesh.position.set(0,1.98,0));
  inscription(mesh,"Piston glint",2,.43);
  return {mesh,court:true,born:frame,ticks:16};
}

export function advanceCourtBurst(effect,frame) {
  const t=Math.max(0,(frame-effect.born)/effect.ticks);
  if (t>=1) return false;
  effect.mesh.scale.setScalar(.64+.54*Math.sin(Math.min(1,t*3)*Math.PI/2)+.20*t);
  for (const layer of effect.mesh.children) layer.material.uniforms.age.value=t;
  return true;
}
