import {fighterPalettes} from "./fighter-colors.js";
// World-space event layers share immutable shapes. Only opacity and the
// transforms of a short-lived burst belong to an individual event.
import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry, Vector3,
} from "three";
import { lunarPulseBurst } from "./yura-fx.js";
import { spectrumBurst } from "./melody-fx.js";
import { thunderDraw } from "./rin.js";

function radialShards(count, vertical) {
  const vertices=[];
  for (let i=0;i<count;i++) {
    const a=i*2*Math.PI/count, x=Math.cos(a), z=Math.sin(a);
    const end=i%2 ? .75 : 1.15, width=i%2 ? .035 : .075;
    const diamond=[[.14,0],[.42,width],[end,0],[.14,0],[end,0],[.42,-width]];
    for (const [r,w] of diamond) {
      const u=r*x-w*z, v=r*z+w*x;
      vertices.push(u,vertical ? v : .33*r,vertical ? 0 : v);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(vertices,3));
  return g;
}
// Narrow, disconnected slivers of ejecta distributed around the impact.
function cinderGeometry() {
  const xyz=[];
  for (let i=0;i<48;i++) {
    const y=1-2*(i+.5)/48, az=i*2.39996, span=Math.sqrt(1-y*y);
    const x=Math.cos(az)*span, z=Math.sin(az)*span;
    const tip=.52+.65*((i*7)%13)/12, tail=tip*(.78+.12*(i%3)/2);
    const width=.006+.012*(i%4)/3;
    xyz.push(x*tail-z*width,y*tail,z*tail+x*width,
      x*tip,y*tip,z*tip,x*tail+z*width,y*tail+width,z*tail-x*width);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  return g;
}
function slashCrescent() {
  const xyz=[], indices=[];
  for (let i=0;i<=32;i++) {
    const t=i/32, a=(t-.5)*Math.PI*1.50, taper=Math.sin(Math.PI*t);
    for (const r of [1-.16*taper,1]) xyz.push(Math.sin(a)*r,.16*taper,Math.cos(a)*r-.30);
    const j=2*i;
    if(i) indices.push(j-2,j-1,j,j-1,j+1,j);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setIndex(indices);
  return g;
}
// A tapered ascending coil with a faceted belly, dorsal spines and two horns.
// All sections are baked together so the silhouette costs a single draw.
function earthDragon() {
  const xyz=[], rgb=[], indices=[];
  for (let i=0;i<=48;i++) {
    const t=i/48, angle=t*8.6, radius=.49-.20*t;
    const x=Math.cos(angle), z=Math.sin(angle);
    const thickness=.028+.12*Math.sin(Math.PI*t)**.64+.065*t;
    for(let j=0;j<6;j++) {
      const section=j*Math.PI/3, r=radius+Math.cos(section)*thickness;
      xyz.push(r*x,t+.54*thickness*Math.sin(section),r*z);
      const shade=.61+.39*Math.cos(section);
      rgb.push(1,shade,.33+.67*shade);
      if (i) {
        const k=6*i+j, next=6*i+(j+1)%6;
        indices.push(k-6,next-6,k,k,next-6,next);
      }
    }
  }
  const fin=(a,b,c)=>{
    const k=xyz.length/3;
    xyz.push(...a,...b,...c);rgb.push(1,.44,.21,1,.83,.42,1,1,.81);
    indices.push(k,k+1,k+2);
  };
  for (let i=3;i<=45;i+=3) {
    const k=18*i, [x,y,z]=xyz.slice(k,k+3);
    fin([x,y,z],[x-.054*z,y+.032,z+.054*x],[1.21*x+.10*z,y+.065,1.21*z-.10*x]);
  }
  const a=8.6, x=Math.cos(a), z=Math.sin(a);
  const head=(along,out,h)=>[(.29+out)*x-along*z,h,(.29+out)*z+along*x];
  const brow=head(.07,0,1.12), nose=head(.36,0,1.075), jaw=head(.25,0,1.01);
  for (const side of [-1,1]) {
    const cheek=head(-.06,side*.15,1.03), lip=head(.29,side*.08,1.062);
    fin(cheek,brow,lip); fin(brow,nose,lip); fin(cheek,lip,jaw); fin(jaw,lip,nose);
    fin(cheek,head(-.19,side*.28,.96),head(.06,side*.12,1.045));
    // Forked antlers sweep back above the long muzzle.
    const base=head(-.025,side*.10,1.07), fork=head(-.16,side*.18,1.17);
    fin(base,head(-.12,side*.12,1.07),fork);
    fin(fork,head(-.12,side*.16,1.13),head(-.27,side*.17,1.23));
    fin(fork,head(-.135,side*.16,1.14),head(-.16,side*.29,1.21));
    fin(lip,head(.23,side*.10,1.06),head(.06,side*.31,1.04));
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new Float32BufferAttribute(rgb,3));
  g.setIndex(indices);
  return g;
}
// Three tapered ribbons spring from the mark and curl back towards its heart.
function tetherGeometry() {
  const xyz=[],indices=[];
  for(let i=0;i<3;i++) for(let j=0;j<=24;j++) {
    const t=j/24, a=2*Math.PI*i/3+t*2.8, r=.80*(1-t)+.06;
    const width=.009+.034*Math.sin(Math.PI*t);
    for(const edge of [-width,width])
      xyz.push((r+edge)*Math.cos(a),.04+.96*t,(r+edge)*Math.sin(a));
    const k=xyz.length/3-2;
    if(j) indices.push(k-2,k-1,k,k-1,k+1,k);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setIndex(indices);
  return g;
}
function prismSplinters() {
  const xyz=[],rgb=[];
  for (let i=0;i<18;i++) {
    const angle=i*2.39996, x=Math.cos(angle), z=Math.sin(angle);
    const r=.40+.48*((i*7)%13)/12, y=.06+.54*(i%4)/3;
    const corner=(dr,h,side)=>[(r+dr)*x-side*z,y+h,(r+dr)*z+side*x];
    const base=corner(-.08,-.12,0), tip=corner(.17,.18,0);
    const waist=[corner(0,.05,-.052),corner(.032,-.03,0),corner(0,.05,.052),corner(-.035,.089,0)];
    for(let j=0;j<4;j++) {
      const a=waist[j],b=waist[(j+1)%4];
      xyz.push(...base,...a,...b,...a,...tip,...b);
      for(let k=0;k<6;k++) rgb.push(.40+.18*j,.66+.10*j,1);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new Float32BufferAttribute(rgb,3));
  return g;
}
export function mistSkirt() {
  const g=new CylinderGeometry(.82,1,.42,36,4, true).translate(0,.21,0);
  const p=g.attributes.position, rgba=[];
  for (let i=0;i<p.count;i++) {
    const t=p.getY(i)/.42, a=Math.atan2(p.getX(i),p.getZ(i));
    p.setY(i,p.getY(i)*(.75+.24*Math.cos(5*a)+.16*Math.sin(8*a)));
    rgba.push(.75,.89,1,Math.sin(Math.PI*Math.min(1,t))*(.70+.28*Math.sin(3*a)));
  }
  g.setAttribute("color",new Float32BufferAttribute(rgba,4));
  return g;
}
// Six offset iris blades overlap at the hinge. The petal tips curl upward
// and trail the opening rotation in the second, counter-rotating layer.
function deployBlades(petals) {
  const xyz=[];
  for(let i=0;i<6;i++) {
    const corner=(r,angle,y)=>[r*Math.cos(i*Math.PI/3+angle),y,r*Math.sin(i*Math.PI/3+angle)];
    const hinge=corner(.52,-.41,0), ridge=corner(.78,.05,.10);
    const lip=corner(.96,.37,petals ? .35 : .06), heel=corner(.83,-.32,.025);
    const inner=corner(petals ? .68 : .74,.47,petals ? .24 : .02);
    xyz.push(...hinge,...ridge,...heel,...heel,...ridge,...lip,...hinge,...inner,...ridge,...inner,...lip,...ridge);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  return g;
}
// Coloured diffraction fringes, a pale ridge and a sharp tip share one draw.
function diffractionStar() {
  const xyz=[],rgba=[];
  for(let i=0;i<8;i++) {
    const angle=i*Math.PI/4+.16,c=Math.cos(angle),s=Math.sin(angle);
    const length=i%2?.65:i%4?1.15:1.72;
    const point=(r,w,tint,alpha)=>{
      xyz.push(c*r-s*w,s*r+c*w,0);rgba.push(...tint,alpha);
    };
    for(const side of [-1,1]) {
      point(-.05,0,[1,1,1],1);point(.24,side*.14,side>0?[.03,.8,1]:[.68,.14,1],1);
      point(length,side*.015,[.08,.85,1],.12);
      point(-.03,0,[1,1,1],1);point(.17,side*.055,[1,1,1],1);point(length*.93,0,[.8,1,1],.9);
    }
  }
  const g=new BufferGeometry();g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new Float32BufferAttribute(rgba,4));return g;
}
// A shock front has a narrow luminous crest and a transparent pressure skirt.
function shockFront() {
  const g=new RingGeometry(.76,1.04,64,4).rotateX(-Math.PI/2),rgba=[];
  for(const [light,alpha] of [[.25,0],[.54,.16],[.96,.52],[1.3,1],[.70,0]])
    for(let i=0;i<=64;i++)rgba.push(light,light,light,alpha);
  g.setAttribute("color",new Float32BufferAttribute(rgba,4));return g;
}
// A glancing hit ejects splinters along the shield tangent and back toward
// the attacker. A fixed fan gives every client identical contact silhouettes.
function deflectionFan() {
  const xyz=[],rgba=[];
  for(let i=0;i<22;i++){
    const lane=i%2 ? 1 : -1,angle=(i%11)*.14-.47;
    const dx=lane*Math.cos(angle),dy=Math.sin(angle),dz=.42+(i%4)*.12;
    const reach=.65+(i*7%13)*.115,tail=reach-(.16+.08*(i%4)),width=.016+.009*(i%3);
    xyz.push(dx*tail-dy*width,dy*tail+dx*width,dz*tail,dx*reach,dy*reach,dz*reach,dx*tail+dy*width,dy*tail-dx*width,dz*tail);
    rgba.push(.24,.77,1,.30,1,1,.91,1,.66,1,1,.81);
  }
  const g=new BufferGeometry();g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new Float32BufferAttribute(rgba,4));return g;
}
function rockSpurs(){
  const points=[];
  for(let i=0;i<13;i++){
    const a=i*Math.PI*2/13+.16*Math.sin(i),r=.76+.12*Math.sin(i*2.7);
    const x=r*Math.cos(a),z=r*Math.sin(a),tip=[1.11*x,.19+.21*(i%3)/2,1.11*z];
    const foot=(j)=>[x+.075*Math.cos(a+j*1.57),.0,z+.075*Math.sin(a+j*1.57)];
    for(let k=0;k<4;k++)points.push(...foot(k),...tip,...foot(k+1));
  }
  const g=new BufferGeometry();g.setAttribute("position",new Float32BufferAttribute(points,3));return g;
}
const shapes={
  spurs:rockSpurs(),diffraction:diffractionStar(),front:shockFront(),fan:deflectionFan(),
  iris:deployBlades(false), petals:deployBlades(true),
  diamonds:prismSplinters(), mist:mistSkirt(),
  tethers:tetherGeometry(),
  earthDragon:earthDragon(),
  crescent:slashCrescent(),
  ring:new RingGeometry(.945,1,48).rotateX(-Math.PI/2),
  collar:new CylinderGeometry(.87,1,.13,40,1,true),
  prism:new RingGeometry(.91,1,6).rotateX(-Math.PI/2),
  dome:new SphereGeometry(1,20,8,0,Math.PI*2,0,Math.PI/2),
  column:new CylinderGeometry(.12,.35,1,12,1,true).translate(0,.5,0),
  rays:radialShards(12,false), star:radialShards(10,true), cross:radialShards(4,true),
  cinders:cinderGeometry(),
};
for (const g of Object.values(shapes)) g.userData.reusable=true;

// Each layer has its own expansion, height, tilt and rise, in burst-radius units.
const layer=(shape,radius,alpha,options={})=>({shape,radius,alpha,...options});
const halo=[
  layer("ring",1,.86,{tilt:.28}), layer("ring",.85,.66,{tilt:-.43,rise:.26}),
  layer("dome",.87,.12), layer("column",1.25,.78,{height:9.6,rise:.12}),
];
const travelerImpacts={
  hydro:[layer("ring",.84,.85,{tilt:.83}),layer("mist",.60,.50),layer("rays",.54,.72)],
  wind:[layer("crescent",1.0,.85),layer("ring",.85,.60,{tilt:-.64})],
  geo:[layer("prism",1.0,.85),layer("rays",.82,.94),layer("cinders",.79,.84)],
  electro:[layer("cross",1.04,.94,{roll:.54}),layer("tethers",.80,.86)],
  dendro:[layer("petals",.86,.86),layer("rays",.64,.71,{tilt:.48})],
  cryo:[layer("diamonds",.98,.92),layer("star",.72,.80),layer("mist",.64,.36)],
  pyro:[layer("cinders",1.04,.98),layer("crescent",.83,.85),layer("dome",.58,.23)],
};
export function travelerImpact(e) {
  if (!e.move?.element || e.type!=="hit" || !e.hpLost || e.kind==="armor") return null;
  const large=e.kind==="knockdown" || e.delivery==="wave";
  const style={duration:large?.27:.17,start:.34,layers:travelerImpacts[e.move.element]};
  const burst=buildEventBurst({...e,type:"elementContact",radius:large?1.30:.67},style);
  if(e.contactPoint)burst.mesh.position.copy(e.contactPoint);
  return burst;
}
export const eventBurstStyles={
  finishBreak:{duration:.42,layers:[
    layer("cinders",1.43,1,{color:0xffcd77}),
    layer("cinders",.96,1,{color:0xfff3d9,tilt:.86}),
    layer("ring",1.12,.58,{color:0xffc777,tilt:.42}),
  ]},
  cancelSnap:{duration:.19,start:.66,layers:[layer("diffraction",1.35,1,{color:0xffffff}),layer("front",1.58,1,{color:0x7aefff,tilt:1.16,roll:.26})]},
  bladeClash:{duration:.18,start:.72,layers:[
    layer("cross",1.85,1,{color:0xffba3c,roll:.76}),
    layer("cross",1.03,.96,{color:0xffedac,roll:-.55}),
    layer("cinders",1.48,.94,{color:0xffb256}),
  ]},
  shieldMelee:{duration:.24,start:.48,layers:[layer("front",1.15,.76,{color:0x65e4ff}),layer("ring",.92,.9,{color:0xb7faff}),layer("ring",.66,.58,{color:0x70bfff})]},
  deflect:{duration:.22,start:.73,layers:[layer("fan",1.42,1,{color:0xeaffff,roll:.21}),layer("cinders",1.58,1,{color:0x5ae3ff,tilt:.9}),layer("cinders",1.78,1,{color:0xffcc72})]},
  sonicRing:{duration:.21,layers:[layer("ring",.83,.36,{color:0xa9eaff,tilt:1.4}),layer("ring",.61,.19,{color:0xe1ffff,tilt:1.4})]},
  awaken:{duration:.48,layers:halo},
  ultimate:{duration:.55,layers:[...halo,layer("rays",1.12,.68)]},
  form:{duration:.40,layers:[layer("prism",.94,.84,{tilt:.44,spin:1.2}),layer("prism",.72,.65,{tilt:-.48,rise:.32,spin:-.9}),layer("rays",1,.72)]},
  counter:{duration:.28,start:.72,layers:[
    layer("diffraction",1.55,1,{color:0xffdc74}),
    layer("front",1.75,1,{tilt:1.22,roll:.55,color:0x23e8e1}),
    layer("front",1.60,1,{tilt:-1.12,roll:-.56,color:0xffca41}),
    layer("crescent",1.28,.91,{tilt:.49,color:0xffecac}),
  ]},
  wave:{duration:.34,layers:[layer("collar",.93,.80),layer("ring",1.17,.54)]},
  warp:{duration:.24,layers:[layer("ring",.78,.76,{tilt:1.45}),layer("star",.65,.94,{spin:.46})]},
  active:{duration:.29,layers:[layer("collar",.83,.67,{tilt:1.31}),layer("star",.54,.87,{spin:-.38})]},
  respawn:{duration:.45,layers:[layer("dome",.8,.22),layer("ring",.93,.68,{rise:.48}),layer("column",.72,.54,{height:6.5})]},
  chimeraFracture:{duration:.26,layers:[
    layer("diamonds",.96,.94,{spin:.48,rise:.12,color:0x783642}),
    layer("cinders",.76,.82,{spin:-.21,color:0xf08668}),
  ]},
  wallImpact:{duration:.26,layers:[layer("cinders",.84,.75,{color:0xffcf89}),layer("collar",.76,.34,{tilt:1.45,color:0xcbbd9f})]},
  land:{duration:.28,layers:[layer("ring",1,.52),layer("rays",.78,.47,{height:.18})]},
  overheat:{duration:.20,start:.50,layers:[
    layer("cinders",.64,.90,{color:0xffa657,height:.58}),
    layer("mist",.48,.40,{color:0x998579,rise:.25}),
  ]},
  inertiaJump:{duration:.30,layers:[layer("collar",.76,.65,{tilt:.38}),layer("rays",.78,.63,{rise:.25})]},
};
const pale=new Color(0xfffaea), direction=new Vector3(), forward=new Vector3(0,0,1);
const heavyTouchdown={duration:.40,start:.47,layers:[
  layer("ring",1.85,.78,{color:0xffdbac}),
  layer("mist",1.55,.55,{color:0xd9c3a6,height:.34}),
  layer("cinders",1.10,.66,{color:0xe2c692,height:.35}),
]};
const bladeWake={duration:.21,layers:[
  layer("crescent",1.09,.84,{tilt:.30,roll:.63,spin:.71,color:0x70edff}),
  layer("crescent",.95,.74,{tilt:-.17,roll:-.64,spin:-.67,color:0xb18aff}),
]};
export function kaidenWake(e) {
  const opening=e.type==="warp" && e.move?.travel?.forwardBlink;
  const rush=e.type==="hit" && e.move?.rushClimax;
  const pass=e.type==="moveRelease" && e.move?.ultimateName;
  if (!(opening || rush || pass)) return null;
  const actor=e.attacker ?? e.a;
  if (actor?.def?.character_id !== "dual_k") return null;
  return buildEventBurst({type:"bladeWake",pos:e.end ?? e.pos,direction:actor.face,
    radius:pass ? 1.85 : opening ? 1.48 : 1.21},bladeWake);
}
const auroraBloom={duration:.52,layers:[
  layer("prism",1,.82,{spin:.62,color:0x9affee}),
  layer("prism",.81,.60,{spin:-.65,rise:.16,color:0xbba7ff}),
  layer("rays",.90,.66,{height:1.4,color:0xe2ffff}),
]};
const dragonEruption={duration:.63,layers:[
  layer("column",.61,.65,{height:3.3,color:0xffe2a0}),
  layer("earthDragon",.81,.99,{height:2.5,spin:1.1,color:0xffc449}),
  layer("rays",.89,.86,{height:1.45,color:0xff7c27}),
  layer("collar",1,.80,{color:0xffcf62}),
]};
const departure={duration:.22,layers:[
  layer("tethers",.92,.92,{spin:-.85,color:0xe92c56}),
  layer("crescent",.79,.74,{tilt:.52,roll:.67,color:0xffcb78}),
]};
const oathCharge={duration:.48,layers:[
  layer("ring",.92,.62,{color:0xffd368}),
  layer("cinders",.81,.88,{height:1.1,rise:.22,color:0xffe6a5}),
]};
const iaiFooting={duration:.24,start:.42,layers:[
  layer("ring",.78,.65,{color:0xa2bdff}),
  layer("rays",.64,.48,{height:.08,color:0xe8edff}),
]};
const trapBloom={duration:.42,layers:[
  layer("ring",1,.91,{color:0xffc071}),
  layer("tethers",1,.95,{height:.88,spin:1.5,color:0xe52355}),
  layer("tethers",.68,.85,{height:1.54,spin:-1.3,color:0x982249}),
]};
const frostMirror={duration:.32,layers:[
  layer("prism",.90,.94,{tilt:1.40,spin:.68,color:0xdaffff}),
  layer("prism",.67,.78,{tilt:1.18,roll:.43,spin:-1.2,color:0x8c9fea}),
  layer("diamonds",.86,.92,{spin:.23,color:0xd3faff}),
]};
const veilEntry={duration:.27,layers:[
  layer("prism",.68,.85,{tilt:1.18,spin:1.2,rise:.55,color:0x91eeff}),
  layer("prism",.77,.61,{tilt:-.94,spin:-1.1,rise:.41,color:0x537bea}),
  layer("collar",.83,.65,{rise:.17,color:0xb6fffa}),
]};
const veilExit={duration:.19,layers:[
  layer("prism",.64,.74,{tilt:-1.26,roll:.48,spin:-.95,color:0x95ffeb}),
  layer("star",.51,.88,{roll:.54,color:0xb7dcff}),
]};
const frostNova={duration:.43,layers:[
  layer("prism",.85,.87,{tilt:.31,spin:-.5,color:0xe7ffff}),
  layer("diamonds",1.10,1,{height:1.16,spin:.38,color:0xcdedff}),
  layer("mist",1,.62,{rise:.15,color:0xb5d8ff}),
]};
const frostBurial={duration:.54,layers:[
  ...frostMirror.layers,
  layer("prism",1.20,.68,{tilt:-.95,spin:-1.15,color:0x969fe6}),
  layer("diamonds",1.18,.86,{spin:-.28,rise:.12,color:0xe1ffff}),
]};
const armorDeploy={duration:.42,layers:[
  layer("iris",.86,.98,{tilt:.22,spin:1.35,color:0xffbc61}),
  layer("iris",.73,.82,{tilt:.22,spin:-.92,color:0xffe5ad}),
  layer("petals",1.04,.91,{tilt:-.27,rise:.38,spin:1.6,color:0xe74679}),
  layer("tethers",.76,.81,{height:1.3,rise:-.42,spin:-1.2,color:0x65f3c5}),
]};
const armorClang={duration:.26,start:.78,layers:[
  layer("tethers",.89,.98,{height:1.78,spin:.74,color:0xffbb24}),
  layer("front",1.15,.98,{tilt:.64,color:0xffdb54}),
  layer("diamonds",.89,.90,{tilt:-.32,color:0xffd561}),
  layer("fan",1.52,1,{color:0xffe497,roll:-.42}),
]};
export const fatalShatter={duration:.28,start:.55,layers:[
  layer("diamonds",1.35,1,{tilt:.84,color:0xffd370}),
  layer("cinders",2.1,1,{color:0xffffde}),
  layer("ring",1.34,.93,{tilt:1.20,roll:.32,color:0xffe686}),
]};
export function buildEventBurst(e, style=eventBurstStyles[e.type]) {
  // The two hand-bound lenses are the anticipation for this finisher.
  if (e.type==="ultimate" && e.move?.variant==="meridianNull") return null;
  if (e.type==="ultimate" && e.a?.def?.character_id==="rin" && thunderDraw(e.move)) style=iaiFooting;
  if (e.a?.def?.character_id==="melody" && (e.type==="awaken" || e.type==="ultimate" ||
      (e.type==="moveRelease" && e.move?.variant==="fullSpectrum"))) style=spectrumBurst;
  if (e.type==="wave" && (e.move?.wardPulse || e.move?.variant==="moonVault")) style=lunarPulseBurst;
  if (e.type==="wave" && e.move?.element==="geo") style={duration:.37,layers:[
    layer("spurs",1,.90,{color:0xb4873a}),layer("prism",.92,.84,{color:0xf8c45d}),layer("rays",.79,.73)]};
  if (e.type==="wave" && e.move?.element==="pyro") style={duration:.34,layers:[
    layer("cinders",.95,.98),layer("front",.81,.65,{color:0xffaf48}),layer("mist",.87,.34,{color:0x8b574c})]};
  if (e.type==="wave" && e.move?.cloak_ticks) style=veilEntry;
  if (e.type==="veilExit") style=veilExit;
  if (e.type==="form" && e.a?.def?.character_id==="mecha_s") style=armorDeploy;
  if (e.type==="frostDecoyBreak" || (e.type==="hit" && e.shatter)) style=frostNova;
  if (e.a?.def?.character_id==="pyro_f") {
    if (e.type==="warp" && e.move?.travel?.directionalBlink) style=frostMirror;
    if (e.type==="moveRelease" && e.move?.ultimateName)
      style=e.move.move_id==="special_shot" ? frostBurial : frostMirror;
  }
  if (e.type==="wave" && e.move?.impactFx==="dragonFinisher") style=dragonEruption;
  if ((e.type==="awaken" || e.type==="ultimate") && e.a?.def?.character_id==="caster_a")
    style=auroraBloom;
  if (e.a?.def?.character_id==="knight_x") {
    if (e.type==="ultimate" && e.move?.radiantBlade) style=oathCharge;
    if (e.type==="active" && e.move?.variant==="crimsonStep") style=departure;
    if (e.type==="wave" && e.move?.places_trap) style=trapBloom;
  }
  if(e.type==="awaken" && style!==eventBurstStyles.awaken)style={...style,layers:[...style.layers,halo[3]]};
  if(e.type==="overheat" && e.a?.cloak) return null;
  if(e.type==="land" && e.a?.down)style={duration:.38,layers:[layer("ring",1.5,.74),layer("mist",1.3,.52),layer("cinders",1.12,.83)]};
  else if(e.type==="land" && e.heavy)style=heavyTouchdown;
  if(e.type==="hit" && e.kind==="armor")style=armorClang;
  if (!style) return null;
  const mesh=new Group(), tint=e.type==="counter" ? new Color(0xffb93c)
    : new Color().fromArray(e.color ?? e.a?.def?.npr_rim_color ?? [.55,.9,1]);
  if(e.type==="awaken" && fighterPalettes[e.a?.def?.character_id])tint.set(fighterPalettes[e.a.def.character_id].accent);
  const ground=["wave","land","inertiaJump","awaken","ultimate","respawn"].includes(e.type);
  mesh.position.copy(e.type==="warp" && e.end ? e.end : e.pos);
  mesh.position.y+=ground || style===departure || e.type==="frostDecoyBreak" ? .06 : 1;
  const facing=e.type==="warp" && e.end ? direction.subVectors(e.end,e.pos) : e.direction ?? e.a?.face;
  if (facing && (["warp","active","bladeClash","shieldMelee"].includes(e.type)) && facing.lengthSq()>1e-8)
    mesh.quaternion.setFromUnitVectors(forward,direction.copy(facing).normalize());
  else if (facing) mesh.rotation.y=Math.atan2(facing.x,facing.z);
  for (const [i,s] of style.layers.entries()) {
    const mat=new MeshBasicMaterial({
      color:s.color ?? tint.clone().lerp(pale,i%2 ? .40 : .04), transparent:true, depthWrite:false,
      side:DoubleSide, forceSinglePass:true, toneMapped:false,
      vertexColors:!!shapes[s.shape].attributes.color,
    });
    const child=new Mesh(shapes[s.shape],mat);
    child.name=s.shape;
    mesh.add(child);
  }
  const burst={mesh,style,life:style.duration,radius:e.radius || (e.type==="land" ? .77 : 1.5)};
  tickEventBurst(burst,0);
  return burst;
}
export function tickEventBurst(burst,dt) {
  const {mesh,style,radius}=burst;
  burst.life-=dt;
  if (burst.life<=0) return false;
  const t=1-burst.life/style.duration, expansion=1-(1-t)**2;
  for (let i=0;i<mesh.children.length;i++) {
    const child=mesh.children[i], s=style.layers[i];
    const size=radius*s.radius*((style.start??.12)+(1-(style.start??.12))*expansion);
    child.scale.set(size,size*(s.height ?? 1),size);
    child.rotation.set(s.tilt ?? 0,(s.spin ?? 0)*t,s.roll ?? 0);
    child.position.y=radius*(s.rise ?? 0)*t;
    child.material.opacity=s.alpha*(1-t)*(1-.35*t);
  }
  return true;
}
