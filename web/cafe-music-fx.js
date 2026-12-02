import * as T from "three";

import { ProjectileModel, bodyMaterial, crystalGlow, enamel, holoTech } from "./projectile-surface.js";
import { historyLength, pathSampler } from "./shot-particles.js";

const rose=0xff7fa7, emerald=0x50ddbb, gilt=0xffdfa0;

function noteHead(model,x,y,color) {
  model.part(new T.SphereGeometry(1,12,8).scale(.57,.36,.28).rotateZ(.32).translate(x,y,0),color,crystalGlow);
  model.part(new T.CylinderGeometry(.085,.105,1.85,8).translate(x+.43,y+.94,0),gilt,holoTech);
}
function headRim(model,x,y) {
  model.part(new T.TorusGeometry(1,.054,5,32).scale(.57,.36,.44).rotateZ(.32).translate(x,y,.045),0xffedba);
}
function bevel(shape) {
  return new T.ExtrudeGeometry(shape,{depth:.11,bevelThickness:.055,bevelSize:.045,bevelSegments:2,curveSegments:9})
    .translate(0,0,-.055);
}
export function eighthNote(model) {
  noteHead(model,-.43,-.82,rose);
  const flag=new T.Shape();
  flag.moveTo(-.05,1.10);flag.bezierCurveTo(.31,1.01,.94,.68,.71,-.09);
  flag.bezierCurveTo(.64,.32,.24,.52,-.05,.59);flag.closePath();
  model.part(bevel(flag),emerald,enamel);
}
export function eighthRim(model) { headRim(model,-.43,-.82); }
export function minorNotes(model) {
  noteHead(model,-.80,-.95,emerald);noteHead(model,.44,-.60,rose);
  for(const y of [.82,.39]) {
    const beam=new T.Shape();
    beam.moveTo(-.41,y);beam.lineTo(.91,y+.35);beam.lineTo(.91,y+.53);
    beam.lineTo(-.41,y+.18);beam.closePath();
    model.part(bevel(beam),y>.5?emerald:gilt,holoTech);
  }
}
export function minorRim(model) { headRim(model,-.80,-.95);headRim(model,.44,-.60); }

// Stage markers, picks and status icons share a solid, scaled-down quaver.
let markerGeometry;
export function quaver(color) {
  if (!markerGeometry) {
    const note=new ProjectileModel();
    eighthNote(note);
    markerGeometry=note.build().scale(.43,.43,.43);
  }
  return new T.Mesh(markerGeometry,bodyMaterial(new T.Color(color)));
}

// Five narrow strips read the same world-space history as the particle wake.
// This preserves the curve in a glissando instead of dragging a straight tail.
function staffGeometry() {
  const vertices=[], indices=[];
  for(let line=-2;line<=2;line++) {
    const start=vertices.length/3;
    for(let t=0;t<historyLength;t++) {
      vertices.push(t,line,-1,t,line,1);
      if(t) {
        const i=start+2*t;
        indices.push(i-2,i-1,i,i,i-1,i+1);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(vertices,3));geo.setIndex(indices);
  geo.userData.reusable=true;
  return geo;
}
const staff=staffGeometry();
export function staffWake(particles) {
  const {path,bearing,radius,age}=particles.material.uniforms;
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{path,bearing,radius,age},
    vertexShader:`uniform vec3 path[${historyLength}], bearing;
      uniform float radius,age; varying float fade,dye;
      ${pathSampler}
      void main(){
        float t=position.x; vec3 p=previousPoint(t);
        vec3 delta=previousPoint(max(0.,t-1.))-previousPoint(t+1.);
        vec3 dir=length(delta)>.001?normalize(delta):bearing;
        vec3 side=normalize(cross(dir,abs(dir.y)>.97?vec3(0.,0.,1.):vec3(0.,1.,0.)));
        vec3 up=normalize(.75*cross(side,dir)+.4*side);
        p+=radius*up*(position.y*.32+.10*sin(age*.31-t*.5)+.043*position.z);
        // The five staff lines fade before the opaque notehead arrives.
        fade=pow(1.-t/${historyLength-1}.,1.6)*.48; dye=(position.y+2.)*.25;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying float fade,dye; void main(){
      gl_FragColor=vec4(mix(vec3(.24,.94,.78),vec3(1.,.44,.66),dye),fade);
      #include <colorspace_fragment>
    }`});
  const mesh=new T.Mesh(staff,mat);mesh.name="HarmonicStaff";mesh.frustumCulled=false;
  return mesh;
}

export const musicEngraving=`
  vec2 music=vec2(fract(strip.x*2.8),strip.y);
  float staffLine=1.-smoothstep(.024,.11,abs(fract(strip.y*5.)-.5));
  float head=1.-smoothstep(.85,1.,length((music-vec2(.41,.39))/vec2(.14,.095)));
  float pole=(1.-smoothstep(.025,.043,abs(music.x-.53)))*step(.38,music.y)*step(music.y,.83);
  float flag=step(.53,music.x)*step(music.x,.77)*(1.-smoothstep(.04,.08,abs(music.y-.81+.80*(music.x-.53))));
  float glyph=max(head,max(pole,flag));
  body=mix(mix(ink,mid,staffLine),core,glyph);alpha*=.22+.78*max(glyph,staffLine);
`;

const disc=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
const curtain=new T.CylinderGeometry(1,1,1,64,1,true).translate(0,.5,0);
const sphere=new T.SphereGeometry(1,64,32);
const pickOutline=new T.Shape();
pickOutline.moveTo(0,-.44);pickOutline.bezierCurveTo(-.13,-.32,-.38,.02,-.36,.19);
pickOutline.bezierCurveTo(-.33,.45,.33,.45,.36,.19);
pickOutline.bezierCurveTo(.38,.02,.13,-.32,0,-.44);
const pickBody=bevel(pickOutline), ear=new T.ConeGeometry(.14,.30,3);
for(const mesh of [disc,curtain,sphere,pickBody,ear]) mesh.userData.reusable=true;

const shaderCore=`
  varying vec2 tex; varying float lensDepth; uniform float clock, charge, fade; const float tau=6.2831853;
  float stroke(float d,float w){return 1.-smoothstep(w,w+max(fwidth(d),.001),abs(d));}
  float lines(float f,float w){return 1.-smoothstep(w,w+clamp(fwidth(f),.001,.09),abs(fract(f+.5)-.5));}
`;
function screenMaterial(fragment) {
  return new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,extensions:{derivatives:true},
    uniforms:{clock:{value:0},charge:{value:0},fade:{value:1}},
    vertexShader:`varying vec2 tex; varying float lensDepth;
      void main(){tex=uv;vec4 p=modelViewMatrix*vec4(position,1.);lensDepth=-p.z;gl_Position=projectionMatrix*p;}`,
    fragmentShader:shaderCore+'void main(){'+fragment+'\n#include <colorspace_fragment>\n}'});
}
const fretDisc=new T.PlaneGeometry(2,2);
fretDisc.userData.reusable=true;
export function fretBurst(root) {
  const mesh=new T.Mesh(fretDisc,screenMaterial(`
    vec2 p=tex*2.-1.;float r=length(p);if(r>1.)discard;
    float strings=lines(p.y*3.+.16*sin(8.*p.x-clock*7.),.055)*step(abs(p.y),.75);
    float ring=stroke(r-.94,.028);
    gl_FragColor=vec4(mix(vec3(.33,1.,.76),vec3(1.,.69,.81),ring),
      (ring+.62*strings)*(1.-clock));`));
  mesh.name="FretBurst";root.add(mesh);return mesh;
}
const netFloor=`
  vec2 p=tex*2.-1.; float r=length(p); if(r>1.) discard;
  float grid=max(lines((p.x+p.y)*3.,.016),lines((p.x-p.y)*3.,.016));
  float edge=max(stroke(r-.972,.014),stroke(r-.917,.006));
  float ripple=stroke(r-fract(clock)*.92,.018)*(1.-fract(clock))*charge;
  // Four footlights light up in sequence; a concentric ring travels on each downbeat.
  for(int i=0;i<4;i++){
    float a=float(i)*tau*.25+.785;
    float pool=length(p-.65*vec2(cos(a),sin(a)));
    float pulse=exp(-4.*fract(clock))*max(0.,1.-abs(mod(floor(clock),4.)-float(i)));
    ripple=max(ripple,charge*pulse*(.48*exp(-15.*pool*pool)+stroke(pool-.24,.018)));
  }
  vec3 ink=mix(vec3(.53,.16,.73),vec3(.40,1.,.85),max(ripple,grid*.55));
  gl_FragColor=vec4(mix(ink,vec3(1.,.83,.93),edge),(.045+.32*grid+.82*edge+.48*ripple)*fade);
  if(charge<.5){
    float countdown=stroke(r-(1.-clock)*.94,.024);
    gl_FragColor=vec4(mix(vec3(1.,.48,.06),vec3(1.,.91,.58),countdown),
      .10+.86*max(edge,countdown));
  } `;
const netWall=`
  float x=tex.x*8., y=tex.y;
  float bend=.075*sin(x*tau*3.+clock*13.)*sin(x*tau*.5);
  float strings=lines(y*5.+.5+bend,.055);
  float knots=lines(x,.034), diagonals=max(lines(y*4.+x,.042),lines(y*4.-x,.042));
  float spark=pow(max(0.,cos((x*.25-clock)*tau)),16.);
  float ink=max(max(strings,knots),diagonals*.56);
  vec3 color=mix(vec3(.65,.25,.96),vec3(.30,1.,.86),spark+.3*y);
  gl_FragColor=vec4(mix(color,vec3(1.,.92,.76),knots*.68+spark*strings*.55),
     (.018+ink*(.38+.50*charge)+spark*strings*.2)*fade*smoothstep(.55,3.2,lensDepth)); `;
const domeMesh=`
  float x=tex.x*tau, y=tex.y;
  float wobble=.065*sin(x*9.+clock*17.)+.042*sin(x*17.-clock*12.);
  float staff=lines(y*12.+wobble,.035)*smoothstep(.03,.12,y)*smoothstep(.03,.12,1.-y);
  float spokes=lines(tex.x*12.+.13*sin(y*tau+clock*4.),.030);
  float crest=stroke(y-(.5+.20*sin(x*2.+clock*3.)+.012*sin(x*17.-clock*14.)),.006);
  float glow=pow(max(0.,cos((y*2.-clock)*tau)),9.);
  vec3 c=mix(vec3(1.,.34,.64),vec3(.55,.96,1.),clamp(.58*y+.44*glow,0.,1.));
  gl_FragColor=vec4(mix(c,vec3(1.,.96,.81),crest),(.01+.42*staff+.18*spokes+.67*crest+.32*glow*glow)*fade*smoothstep(.55,2.8,lensDepth)); `;
const theatreDome=`
  float x=tex.x*tau, y=tex.y;
  float fold=.5+.5*cos(16.*x);
  float scallop=.59+.13*pow(abs(sin(4.*x)),.76);
  float hem=stroke(y-scallop,.007);
  float trim=stroke(y-scallop+.035,.004);
  float wire=lines(tex.x*16.,.025)*smoothstep(.18,.31,y);
  float rose=pow(fold,7.)*smoothstep(.27,.72,y);
  float wave=stroke(y-.46-.045*sin(5.*x+clock*4.),.008);
  vec3 cloth=mix(vec3(.18,.018,.11),vec3(.83,.10,.28),fold);
  vec3 ink=mix(cloth,vec3(1.,.82,.52),max(max(hem,trim),wire*.73));
  gl_FragColor=vec4(mix(ink,vec3(1.,.86,.78),wave),
    (.035+.27*rose+.72*hem+.50*trim+.48*wire+.65*wave)*fade*smoothstep(.55,2.8,lensDepth)); `;

function duetArt(index) {
  const group=new T.Group(), color=index?0xdf719e:0x4ec6ac;
  const mint=new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.16,roughness:.29,metalness:.32});
  const gold=new T.MeshStandardMaterial({color:gilt,emissive:0xffc787,emissiveIntensity:.28,roughness:.34,metalness:.28});
  const body=new T.Mesh(pickBody,mint);body.scale.set(1.02,1.28,.57);group.add(body);
  for(const x of [-.23,.23]) {
    const tip=new T.Mesh(ear,gold);tip.position.set(x,.49,0);tip.rotation.z=-x*.9;group.add(tip);
  }
  const note=quaver(0xffe9b7);note.position.y=.85;note.scale.setScalar(.65);group.add(note);
  return group;
}
export function cafeArt(s) {
  if(s.type==="duetPick") return duetArt(s.index);
  if(s.type==="resonanceDome") {
    const shell=new T.Mesh(sphere,screenMaterial(s.m.ultimateName ? domeMesh : theatreDome));shell.renderOrder=3;return shell;
  }
  const group=new T.Group();
  for(const [geometry,fragment] of [[disc,netFloor],[curtain,netWall]]) {
    const mesh=new T.Mesh(geometry,screenMaterial(fragment));mesh.renderOrder=2;group.add(mesh);
  }
  for(let i=0;i<8;i++) group.add(quaver(i%2?0xffabca:0x8cebd8));
  return group;
}
export function placeCafeArt(obj,s) {
  obj.position.copy(s.pos);
  if(s.type==="duetPick") {obj.rotation.y=s.age*.12+s.index*Math.PI;return;}
  const m=s.m;
  if(s.type==="resonanceDome") {
    const elapsed=s.age-m.dome_windup_ticks;
    obj.scale.setScalar(elapsed<=0 ? .40+.30*s.age/m.dome_windup_ticks : s.radius);
    obj.material.uniforms.clock.value=s.age/m.dome_growth_ticks;
    obj.material.uniforms.fade.value=Math.min(1,(m.dome_growth_ticks+m.dome_hold_ticks-elapsed)/5);
    return;
  }
  // The simulation increments age after sampling the tick used for hit detection.
  const tick=Math.max(0,s.age-1), elapsed=tick-m.field_windup, ready=elapsed>=0;
  const clock=ready ? elapsed/m.beat_interval : tick/m.field_windup;
  obj.position.y+=.045;
  obj.children[0].scale.set(m.field_radius_m,1,m.field_radius_m);
  obj.children[1].visible=ready;
  obj.children[1].scale.set(m.field_radius_m,m.field_height_m,m.field_radius_m);
  for(const mesh of obj.children.slice(0,2)) {
    mesh.material.uniforms.clock.value=clock;
    mesh.material.uniforms.charge.value=Number(ready);
  }
  for(let i=0;i<8;i++) {
    const theta=i*Math.PI/4, note=obj.children[i+2];
    note.rotation.y=Math.PI/2-theta+clock*.24;
    note.position.set(m.field_radius_m*Math.cos(theta),(ready?m.field_height_m:.45)+.16*Math.sin(theta+clock*6),
      m.field_radius_m*Math.sin(theta));note.scale.setScalar(.86);
  }
}

// The cone opens along local +Z (the release bearing). The staff sweeps
// behind the guitar body around the planted foot. Both use authored UVs so
// the five staves stay legible at either renderer's resolution.
const waveShell=new T.CylinderGeometry(1,.06,1,56,1,true).translate(0,.5,0).rotateX(Math.PI/2);
const swingStaff=new T.CylinderGeometry(1,1,.36,52,1,true,0,-Math.PI*1.46);
const quaverShape=new T.Shape();
quaverShape.moveTo(.07,.02);
quaverShape.bezierCurveTo(-.09,-.07,-.23,-.01,-.23,.10);
quaverShape.bezierCurveTo(-.23,.21,-.08,.26,.015,.20);
quaverShape.lineTo(.015,.70);
quaverShape.bezierCurveTo(.18,.65,.31,.55,.24,.36);
quaverShape.bezierCurveTo(.22,.46,.15,.50,.075,.52);
quaverShape.lineTo(.075,.09);quaverShape.closePath();
const chordNote=new T.ExtrudeGeometry(quaverShape,{depth:.068,bevelThickness:.016,bevelSize:.013,
  bevelSegments:2,curveSegments:12}).translate(0,-.30,-.034);
for(const g of [waveShell,swingStaff,chordNote]) g.userData.reusable=true;

const sonicWave=`
  float phase=tex.y*3.-clock*2.+.075*sin(tau*(tex.x*5.+clock));
  float crest=lines(phase,.055), lip=stroke(tex.y-.97,.019);
  float harmonic=lines(phase*3.,.038)*(.45+.55*cos(tau*(tex.x-clock))*.5);
  vec3 color=mix(vec3(.12,.94,.98),vec3(1.,.72,.20),smoothstep(-.4,.55,cos(tex.y*tau*1.5)));
  gl_FragColor=vec4(color,(.055+.75*crest+.80*lip+.24*harmonic)*fade);`;
const spinningStaves=`
  float bars=lines(tex.y*5.-.5,.085);
  vec3 color=mix(vec3(.26,1.,.83),vec3(1.,.83,.36),tex.y);
  gl_FragColor=vec4(color,(.04+.90*bars)*pow(1.-tex.x,.65)*fade);`;
const smashStaves=`
  vec2 p=2.*tex-1.; float r=length(p);
  if(r>1. || r<.61) discard;
  float stave=lines((r-.65)/.075,.12);
  float spokes=lines(atan(p.y,p.x)/tau*12.,.055);
  gl_FragColor=vec4(mix(vec3(.26,1.,.81),vec3(1.,.77,.30),stave),
    (.81*stave+.28*spokes)*smoothstep(.61,.65,r)*(1.-smoothstep(.96,1.,r))*fade);`;

function chordArt(kind) {
  if(kind==="powerSlideStrum") return new T.Mesh(waveShell,screenMaterial(sonicWave));
  if(kind==="staffSpin") return new T.Mesh(swingStaff,screenMaterial(spinningStaves));
  const group=new T.Group(), smash=kind==="chordSmash";
  if(smash) {
    const ring=new T.Mesh(disc,screenMaterial(smashStaves));
    ring.name="ChordRing";group.add(ring);
  }
  const tints=[gilt,emerald].map(color=>new T.MeshStandardMaterial({color,emissive:color,
    emissiveIntensity:.42,roughness:.30,metalness:.22,transparent:true,depthWrite:false}));
  for(let i=0;i<(smash ? 8 : 4);i++) group.add(new T.Mesh(chordNote,tints[i%2]));
  return group;
}

const fretOrigin=new T.Vector3();
function theatreMask() {
  const group=new T.Group();
  const shape=new T.Shape();
  shape.moveTo(0,.72);shape.quadraticCurveTo(.46,1.05,.85,.83);
  shape.quadraticCurveTo(1.05,.14,.61,-.48);shape.quadraticCurveTo(.33,-.86,0,-.98);
  shape.lineTo(.064,-.27);shape.lineTo(0,-.15);shape.closePath();
  const eye=new T.Path();
  eye.moveTo(.13,.14);eye.quadraticCurveTo(.39,.46,.77,.48);
  eye.quadraticCurveTo(.58,.09,.32,.075);eye.closePath();shape.holes.push(eye);
  const surface=bevel(shape);
  const porcelain=new T.MeshBasicMaterial({color:0xffedcc,side:T.DoubleSide});
  const trim=new T.MeshBasicMaterial({color:0xb77c34,side:T.DoubleSide});
  const inlay=new T.MeshBasicMaterial({color:0x8e2147,side:T.DoubleSide});
  const tear=new T.Shape();
  tear.moveTo(.42,.037);tear.quadraticCurveTo(.27,-.14,.39,-.27);
  tear.quadraticCurveTo(.49,-.18,.42,.037);
  const drop=new T.ShapeGeometry(tear);
  for(const sign of [-1,1]) {
    const half=new T.Group(), face=new T.Mesh(surface,[porcelain,trim]), mark=new T.Mesh(drop,inlay);
    mark.position.z=.11;
    const cordGeo=new T.BufferGeometry().setFromPoints([
      new T.Vector3(.29,.78,0),new T.Vector3(.45,2.9,0),new T.Vector3(.81,.83,0),new T.Vector3(.91,2.65,0)]);
    const cords=new T.LineSegments(cordGeo,new T.LineBasicMaterial({color:0xf6c78e,transparent:true,opacity:.72}));
    half.userData.sign=sign;half.add(cords,face,mark);group.add(half);
  }
  group.name="Porcelain stage mask";
  return group;
}

function placeStageMask(cur,a,retire,dome) {
  const fx=cur.skillFx, m=dome?.m ?? a.move;
  // The released chord survives a cancel. Its clock also owns the porcelain halves.
  const age=dome ? dome.age-1-m.dome_windup_ticks : a.frame-(m?.startup_ticks??0)-(m?.dome_windup_ticks??0);
  if (m?.variant!=="resonanceDome" || m.ultimateName || (!dome && a.stun) || a.down || a.dead || age>=16) {
    if (fx.stageMask) {retire(fx.stageMask);fx.stageMask=null;}
    return;
  }
  if (!fx.stageMask) {fx.stageMask=theatreMask();fx.root.add(fx.stageMask);}
  const mask=fx.stageMask, split=T.MathUtils.smoothstep(age,0,15);
  const enter=dome ? 1 : T.MathUtils.smoothstep(a.frame,0,5);
  cur.root.worldToLocal(cur.rig.head.getWorldPosition(mask.position));
  mask.position.y+=.10+.36*(1-enter)+.72*split;
  mask.position.z+=.24;
  fx.root.visible=mask.visible=true;
  for(const half of mask.children) {
    const sign=half.userData.sign, size=(.32+.38*split)*(1-T.MathUtils.smoothstep(age,12,16));
    half.scale.set(sign*size,size,size);
    half.position.x=sign*(.11*(1-enter)+1.19*split);
    half.rotation.set(.20*split,sign*.67*split,-sign*.61*split);
  }
}
export function placeGuitarBeat(cur,a,retire,dome) {
  const fx=cur.skillFx, m=a.move;
  placeStageMask(cur,a,retire,dome);
  const kind=m?.guitarBeat ?? (m?.variant==="powerSlideStrum" ? m.variant : null);
  const start=(m?.startup_ticks ?? 0)+(kind==="chordSmash" || kind==="risingChord" ? m.impactTick : 0);
  const age=a.frame-start;
  const duration=kind==="chordSmash" ? 20 : kind==="risingChord" ? 13 : m?.active_ticks;
  const playing=kind && !a.stun && !a.down && !a.dead && age>=0 && age<duration;
  let obj=fx.guitarBeat;
  if(obj && (!playing || obj.userData.move!==m || age<obj.userData.age)) {
    retire(obj);obj=fx.guitarBeat=null;
  }
  if(!playing) return;
  if(!obj) {
    obj=fx.guitarBeat=chordArt(kind);
    obj.name=kind;obj.userData.move=m;fx.root.add(obj);
    if(kind==="chordSmash" || kind==="risingChord") {
      obj.userData.origin=kind==="chordSmash"
        ? cur.root.localToWorld(new T.Vector3(0,.08-m.hopHeight*Math.sin(Math.PI*Math.min(1,(a.frame-m.startup_ticks+1)/m.active_ticks)),1.18))
        : cur.rig.guitar.localToWorld(new T.Vector3(-.17,0,.06));
    }
  }
  obj.visible=true;obj.userData.age=age;
  const t=age/duration, fade=Math.min(1,(1-t)*4);
  if(kind==="powerSlideStrum" || kind==="staffSpin") {
    cur.root.worldToLocal(cur.rig.guitar.localToWorld(fretOrigin.set(-.17,0,.06)));
    if(kind==="powerSlideStrum") {
      obj.position.copy(fretOrigin);
      obj.rotation.set(-.10,Math.atan2(a.launchDir.x,a.launchDir.z)-cur.root.rotation.y,0,"YXZ");
      obj.scale.set(m.sonicCone.radius,m.sonicCone.radius,m.sonicCone.length);
    } else {
      const radius=Math.max(.79,Math.hypot(fretOrigin.x,fretOrigin.z)+.47);
      obj.position.y=fretOrigin.y;obj.rotation.y=Math.atan2(fretOrigin.x,fretOrigin.z);
      obj.scale.set(radius,1,radius);
    }
    obj.material.uniforms.clock.value=t;obj.material.uniforms.fade.value=fade;
    return;
  }
  obj.position.copy(cur.root.worldToLocal(fretOrigin.copy(obj.userData.origin)));
  const smash=kind==="chordSmash", offset=Number(smash);
  if(smash) {
    obj.children[0].scale.setScalar(.62+2.15*t);
    obj.children[0].material.uniforms.fade.value=fade;
  }
  for(let i=offset;i<obj.children.length;i++) {
    const note=obj.children[i], n=i-offset, angle=smash ? n*Math.PI/4+.20 : n*.43-.60;
    const r=smash ? .48+1.75*t : .19+.81*t;
    note.position.set(Math.sin(angle)*r,(smash ? .22 : .08)+t*(1.9+.21*(n%3))-1.3*t*t,Math.cos(angle)*r);
    note.rotation.set(-.18+t*.5,.35*Math.cos(angle)+t*.6,.28*Math.sin(n+t*3));
    note.scale.setScalar((smash ? .62 : .49)*(1-.22*t));
    note.material.opacity=fade;
  }
}
