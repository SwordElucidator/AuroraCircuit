// Fighter-space metres. The strip topology is immutable across seats, poses and casts.
// uv.x runs from root to tip; uv.y runs across a feather, thorn or ribbon.
import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, Mesh, ShaderMaterial,
  Vector3, DoubleSide, MathUtils } from "three";
import { whipAngle } from "./lily.js";

const shapes=new Map(), up=new Vector3(0,1,0), ray=new Vector3();
const tau=2*Math.PI;
function strips(key, count, steps, point) {
  if (shapes.has(key)) return shapes.get(key);
  const positions=[], uvs=[], indices=[];
  for (let n=0;n<count;n++) {
    const base=positions.length/3;
    for (let i=0;i<=steps;i++) {
      const t=i/steps;
      for (const edge of [-1,1]) {
        positions.push(...point(n,t,edge));
        uvs.push(t,(edge+1)/2);
      }
      const j=base+i*2;
      if (i<steps) indices.push(j,j+1,j+2,j+2,j+1,j+3);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.userData.reusable=true;
  shapes.set(key,geometry);
  return geometry;
}

function feathers() {
  return strips("feathers",8,32,(i,t,edge)=>{
    const fan=i/7, curve=Math.sin(Math.PI*t);
    const width=(.04+.16*curve)*(1-t*t);
    return [(.12+2.95*t)*(1-.49*fan)+curve*.33,
      .09+i*.014+t*(1.73-2.92*fan)+curve*.33+edge*width,
      -.10-t*(1.14+fan*.76)-curve*.19+edge*width*.44];
  });
}
// Separated jets from one binder describe an upper and lower wing in light.
function butterflyWings() {
  const jets=[[3.25,2.18,-1.25,.45],[2.91,1.34,-1.55,.35],[2.56,.65,-1.83,.21],
    [2.20,-.37,-1.98,.26],[1.78,-1.13,-2.13,.33],[1.36,-1.53,-1.72,.18]];
  return strips("combustionWings",jets.length,42,(i,t,edge)=>{
    const [span,lift,trail,width]=jets[i], arch=Math.sin(Math.PI*t);
    const plume=(.06+.94*arch**.7)*(1-.35*t);
    return [.045+t*span, lift*t+(i<3 ? .24 : -.18)*arch+edge*width*plume,
      -.14+trail*t*t-.19*arch+edge*.24*width*plume];
  });
}
function vortex(m) {
  return strips("vortex"+m.whipSweepDeg+"/"+m.whipReach,3,96,(i,t,edge)=>{
    const angle=whipAngle(m,m.startup_ticks+t*(m.active_ticks-1),1);
    const thorn=Math.max(0,1-Math.abs((t*15)%1-.74)*8);
    const radius=m.whipReach-.39+i*.13+(.09+(i===2 ? thorn*.33 : 0))*edge;
    return [radius*Math.sin(angle),.98+i*.12+.18*Math.sin(t*tau+i*.67)+edge*.07,radius*Math.cos(angle)];
  });
}
function machCone() {
  return strips("mach",3,64,(i,t,edge)=>{
    const angle=t*tau, z=(edge+1)/2, radius=.095+i*.055+z*(.45+i*.08);
    return [radius*Math.sin(angle),.13+i*.27+z*.62,radius*Math.cos(angle)];
  });
}
function petalBurst() {
  return strips("burst",24,16,(i,t,edge)=>{
    const angle=i*tau/24, spike=i%2, radius=.28+t*(spike ? 2.20 : 1.76);
    const width=edge*(spike ? .075 : .16)*Math.sin(Math.PI*t)**.75;
    return [Math.sin(angle)*radius+Math.cos(angle)*width,
      .04+.29*Math.sin(Math.PI*t)+(spike ? .24 : .74)*t*t,
      Math.cos(angle)*radius-Math.sin(angle)*width];
  });
}
function aperture() {
  return strips("aperture",2,64,(i,t,edge)=>{
    const r=.25+i*.115+edge*(i ? .017 : .042);
    return [r*Math.cos(t*tau),i*.07,r*Math.sin(t*tau)];
  });
}
function helix() {
  return strips("helix",3,40,(i,t,edge)=>{
    const angle=t*tau*2+i*tau/3, petal=Math.sin(t*Math.PI*6)**4;
    const r=.095+.085*petal+edge*(.022+.067*petal);
    return [r*Math.cos(angle),t,r*Math.sin(angle)];
  });
}

const vertexShader=`
  varying vec2 ribbon;
  void main(){
    ribbon=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const fragmentShader=`
  uniform float phase, strength;
  varying vec2 ribbon;
  void main(){
    float u=ribbon.x, v=ribbon.y;
    float spine=1.-smoothstep(.035,.18,abs(v-.48-.12*sin(u*7.)));
    float edge=smoothstep(.68,.98,v);
    vec3 rose=vec3(.92,.035,.23), gold=vec3(1.,.54,.22), pearl=vec3(1.,.94,.81);
    float alpha=.72;
    #ifdef FEATHER
      float barb=sin(48.*u+5.*v-4.*phase);
      rose=mix(vec3(1.,.14,.42),gold,.30+.29*barb);
      spine+=.30*smoothstep(.58,1.,barb);
      alpha=(.40+.36*spine+.18*edge)*(1.-.55*u);
    #endif
    #ifdef VORTEX
      float etched=sin(94.*u-5.*v+2.*phase);
      rose=mix(vec3(.36,.002,.045),rose,.46+.4*etched);
      alpha*=1.-smoothstep(phase,phase+.06,u);
      spine+=.28*smoothstep(.84,1.,etched);
    #endif
    #ifdef MACH
      rose=mix(rose,gold,v);
      spine=.18+.58*(1.-smoothstep(.01,.16,v));
      alpha=.075+.31*edge+.10*spine;
    #endif
    #ifdef FIREFLY
      float bend=.12*sin(9.*u-12.*phase)*sin(3.14159*u);
      float axis=abs(2.*v-1.+bend);
      float flame=exp(-2.6*axis*axis),core=exp(-19.*axis*axis);
      float stream=.5+.5*cos(26.*u-21.*phase+2.*v);
      rose=mix(vec3(.006,.44,.27),vec3(.025,.96,.39),flame);
      pearl=vec3(.38,1.,.53);
      spine=core*(.52+.48*stream);
      edge=0.;
      alpha=(.50*flame+.49*core)*(1.-smoothstep(.62,1.,axis))*(1.-.28*u);
    #endif
    #ifdef PETAL
      rose=mix(rose,gold,u*u);
      alpha=.86-.35*u;
    #endif
    vec3 rgb=mix(rose,pearl,clamp(.77*spine+.67*edge,0.,1.));
    gl_FragColor=vec4(rgb,alpha*strength);
    #include <colorspace_fragment>
  }`;
function ink(kind) {
  return new ShaderMaterial({defines:{[kind]:1},vertexShader,fragmentShader,
    ...(kind==="FIREFLY" && {blending:AdditiveBlending}),
    uniforms:{phase:{value:0},strength:{value:1}},side:DoubleSide,transparent:true,
    forceSinglePass:true,depthWrite:false,toneMapped:false});
}
function add(root,geometry,material,name) {
  const mesh=new Mesh(geometry,material);
  mesh.name=name; mesh.renderOrder=4;
  root.add(mesh);
  return mesh;
}
const wingMoves=new Set(["meteorKick","wingWeave","wingPulseBackflip"]);
export function warmWingEffects() {
  const group=new Group();
  group.add(new Mesh(butterflyWings(),ink("FIREFLY")),new Mesh(feathers(),ink("FEATHER")),
    new Mesh(machCone(),ink("MACH")));
  return group;
}
function assemble(cur,m) {
  const root=new Group();
  root.name="Lily · "+(m.lilyBeat || m.variant);
  cur.root.add(root);
  const fx={root,m};
  if (m.whipSweepDeg) fx.vine=add(root,vortex(m),ink("VORTEX"),"Crimson thorn vortex");
  if (wingMoves.has(m.variant) || m.lilyBeat==="heel" || m.lilyBeat==="edge") {
    const butterfly=m.variant==="meteorKick", material=ink(butterfly?"FIREFLY":"FEATHER");
    fx.wings=cur.rig.binders.map(()=>add(root,butterfly?butterflyWings():feathers(),material,
      butterfly?"Combustion butterfly wing":"Wings of Light"));
  }
  if (m.variant==="meteorKick" || m.lilyBeat==="heel" || m.lilyBeat==="gauntlet")
    fx.cone=add(root,machCone(),ink("MACH"),"Mach compression rings");
  cur.scene?.adoptGeometry?.(root);
  return fx;
}

export function retireLilyPose(cur,dispose) {
  if (!cur.lilyFx) return;
  dispose(cur.lilyFx.root);
  cur.lilyFx=null;
}
export function placeLilyPose(cur,a,dispose) {
  const m=a.move;
  const lit=m && !a.dead && !a.down && !a.stun && a.frame<m.startup_ticks+m.active_ticks+7 &&
    (m.whipSweepDeg || wingMoves.has(m.variant) || ["gauntlet","edge","heel"].includes(m.lilyBeat));
  if (cur.lilyFx && (!lit || cur.lilyFx.m!==m)) retireLilyPose(cur,dispose);
  if (!lit) return;
  const fx=cur.lilyFx ??= assemble(cur,m);
  const age=a.frame-m.startup_ticks, t=MathUtils.clamp(age/(m.active_ticks-1),0,1);
  const spread=MathUtils.smoothstep(a.frame,0,m.startup_ticks+1)*(1-MathUtils.smoothstep(age,m.active_ticks-1,m.active_ticks+7));
  for (const [i,wing] of (fx.wings ?? []).entries()) {
    const binder=cur.rig.binders[i], outlet=binder.userData.outlet ?? binder;
    cur.root.worldToLocal(outlet.getWorldPosition(wing.position));
    const side=i ? 1 : -1;
    const edge=m.lilyBeat==="edge";
    wing.visible=!edge || i===0;
    const opening=m.variant==="meteorKick" ? MathUtils.smoothstep(a.frame,m.super_armor_start_tick-4,m.super_armor_start_tick+3) : 1;
    wing.scale.set(side*spread*opening,spread*(edge ? .24 : 1)*opening,spread);
    wing.rotation.y=edge ? -1.5+2.8*MathUtils.smoothstep(a.frame,m.startup_ticks-4,m.startup_ticks+6) : 0;
    wing.rotation.z=side*(.09*Math.sin(t*tau)-.16*(1-spread));
    wing.material.uniforms.phase.value=t;
    wing.material.uniforms.strength.value=spread;
  }
  if (fx.vine) {
    fx.vine.scale.x=a.travelSide;
    fx.vine.material.uniforms.phase.value=t;
    fx.vine.material.uniforms.strength.value=spread;
    fx.vine.visible=age>=0;
  }
  if (fx.cone) {
    const limb=cur.rig.limbs[m.lilyBeat==="gauntlet" ? (m.leftFist ? 5 : 1) : 3];
    cur.root.worldToLocal(limb.tip.getWorldPosition(fx.cone.position));
    cur.root.worldToLocal(limb.bone.getWorldPosition(ray)).sub(fx.cone.position).normalize();
    fx.cone.quaternion.setFromUnitVectors(up,ray);
    fx.cone.scale.setScalar(spread*(m.lilyBeat==="gauntlet" ? .68 : 1));
    fx.cone.material.uniforms.strength.value=spread;
  }
}

export function lilyBurst(e) {
  const crack=e.type==="hit" && e.delivery==="contact" && e.move?.lilyBeat==="crack";
  const snipe=e.move?.variant==="roseSnipe";
  if (!crack && !(snipe && (e.type==="fire" || e.type==="tracer"))) return null;
  const trail=e.type==="tracer", mesh=new Mesh(crack ? petalBurst() : trail ? helix() : aperture(),ink("PETAL"));
  mesh.renderOrder=5;
  mesh.position.copy(e.pos);
  if (crack) mesh.position.y+=.20;
  else {
    if (trail) ray.subVectors(e.end,e.pos);
    else ray.copy(e.dir ?? e.a.face);
    if (trail) mesh.scale.y=ray.length();
    mesh.quaternion.setFromUnitVectors(up,ray.normalize());
  }
  return {mesh,lily:true,start:e.frame,ticks:crack ? 17 : trail ? 13 : 9,expanding:!trail};
}
export function advanceLilyBurst(fx,frame) {
  const t=Math.max(0,(frame-fx.start)/fx.ticks);
  if (t>=1) return false;
  if (fx.expanding) fx.mesh.scale.setScalar(.38+.78*(1-(1-t)**3));
  fx.mesh.material.uniforms.strength.value=1-t*t;
  return true;
}
