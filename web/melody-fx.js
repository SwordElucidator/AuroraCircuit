import * as T from "three";
import { canAimAt } from "./combat.js";
import { spectrumPorts } from "./melody.js";
import { crystalGlow, holoTech, plasma } from "./projectile-surface.js";

const tau=2*Math.PI;
const aqua=0x77faff, violet=0xbd93ff, pearl=0xedfeff;

export function pulseCore(model) {
  model.gem(.24,1.85,pearl,5,crystalGlow);
  model.turned([[-.78,.06],[-.54,.24],[-.32,.20],[-.17,.09]],aqua,holoTech,5);
}

export function pulseNeedle(model,coreRadius=.30) {
  model.gem(coreRadius,2.78,0xc2fffa,6,crystalGlow);
  for (let i=0;i<4;i++) {
    model.vane([[-1.19,.40,.014,.018],[-.81,.32,.10,.055],
      [-.23,.16,.074,.043],[.70,.075,.011,.012]],i*tau/4,aqua,holoTech);
  }
}

export function chordPrism(model) {
  model.gem(.50,1.94,violet,3,crystalGlow);
  for (let i=0;i<3;i++) {
    model.vane([[-.91,.66,.025,.027],[-.58,.52,.19,.12],
      [-.21,.42,.15,.10],[.63,.15,.025,.025]],i*tau/3,0x9382f0,holoTech);
    model.vane([[-.68,.72,.018,.02],[-.24,.55,.072,.048],[.48,.26,.012,.014]],
      i*tau/3+.15,aqua,crystalGlow);
  }
}

export function needleRim(model) {
  model.hoop(.40,.027,-.78,aqua,.23,tau,plasma);
  model.hoop(.29,.018,-.48,pearl,-.27,tau,plasma);
}

export function chordRim(model) {
  for (let i=0;i<3;i++)
    model.hoop(.74,.031,0,i===1 ? aqua : violet,.49,tau*.27,plasma).rotateZ(i*tau/3);
  model.hoop(.51,.025,-.57,pearl,-.44,tau,plasma);
}

// Each fighter owns one reusable line buffer. Frame sampling only moves the ten
// endpoints. The normal fighter disposal releases the buffer and its material.
export function buildSpectrumSights(root) {
  const geometry=new T.BufferGeometry();
  const positions=new T.Float32BufferAttribute(spectrumPorts.length*6,3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("position",positions);
  const colors=[];
  for (const tint of [pearl,violet,violet,aqua,aqua]) {
    const hue=new T.Color(tint);
    colors.push(hue.r,hue.g,hue.b,hue.r,hue.g,hue.b);
  }
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  const sights=new T.LineSegments(geometry,new T.LineBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,
  }));
  sights.name="SpectrumTargetingLasers";
  sights.visible=false;
  sights.frustumCulled=false;
  // Four open brackets close around the shared focus as the wings unfold.
  const brackets=[];
  for (let i=0;i<4;i++) {
    const u=new T.Vector3(Math.cos(i*tau/4),Math.sin(i*tau/4),0);
    const v=new T.Vector3(-u.y,u.x,0);
    for (const [along,across] of [[.65,-.27],[.92,0],[.92,0],[.65,.27]])
      brackets.push(u.clone().multiplyScalar(along).addScaledVector(v,across));
  }
  const reticle=new T.LineSegments(new T.BufferGeometry().setFromPoints(brackets),
    new T.LineBasicMaterial({color:aqua,transparent:true,depthWrite:false,toneMapped:false}));
  sights.add(reticle);
  root.add(sights);
  return sights;
}

const start=new T.Vector3(), end=new T.Vector3(), ray=new T.Vector3(), aim=new T.Vector3();
const forward=new T.Vector3(0,0,1);
export function placeSpectrumSights(cur,a,world,beams) {
  const {sights,iris,mounts}=cur.spectrum, m=a.move;
  const age=m ? a.frame-m.startup_ticks : 0;
  const target=a.castOpponent;
  sights.visible=!!(world && m && !a.stun && !a.down && !a.dead &&
    (m.variant==="fullSpectrum" ? age<0 : m.ultimateName && !m.sniperSight && age<3) &&
    (beams[0]?.focus || (target && a.castEpoch===target.trackEpoch && !a.castYellow && canAimAt(a,target,m))));
  if (!sights.visible) return;
  const point=m.variant==="fullSpectrum" && a.hadAim ? a.aimPoint : target.pos;
  const focus=beams[0]?.focus?.point ?? aim.copy(point).setY(point.y+1);
  const positions=sights.geometry.attributes.position;
  const reticle=sights.children[0];
  for (let i=0;i<spectrumPorts.length;i++) {
    (i ? mounts[i-1].mount : iris).getWorldPosition(start);
    const distance=ray.subVectors(focus,start).length();
    ray.divideScalar(distance || 1);
    const clear=world.terrain.clip?.(start,ray,distance) ?? distance;
    end.copy(start).addScaledVector(ray,Math.min(clear,distance));
    cur.root.worldToLocal(start);
    cur.root.worldToLocal(end);
    positions.setXYZ(2*i,start.x,start.y,start.z);
    positions.setXYZ(2*i+1,end.x,end.y,end.z);
    if (i===0) {
      reticle.visible=clear>=distance-.001;
      reticle.position.copy(end);
      reticle.quaternion.setFromUnitVectors(forward,ray.subVectors(end,start).normalize());
    }
  }
  positions.needsUpdate=true;
  sights.material.opacity=(.70+.24*Math.min(1,a.frame/m.startup_ticks))*(1-Math.max(0,age)/3);
  reticle.scale.setScalar(.52+.53*(1-Math.min(1,a.frame/m.startup_ticks)));
  reticle.material.opacity=sights.material.opacity;
}

export const spectrumBurst={duration:.39,layers:[
  {shape:"prism",radius:1.05,alpha:.88,tilt:.48,spin:1.12,color:aqua},
  {shape:"ring",radius:.88,alpha:.79,tilt:-.52,spin:-.91,rise:.22,color:violet},
  {shape:"rays",radius:1.13,alpha:.71,height:1.24,color:pearl},
]};

export const spectrumRibbonFragment=`
  float filament=1.-smoothstep(.012,.04,abs(strip.y-(.69+.12*strip.x)));
  body=dye.rgb*(.62+.36*strip.y);
  edge=max(smoothstep(.91,.98,strip.y),.83*filament);
`;

// A swept diamond section gives the cutting edge thickness even when seen
// end-on. The UV ridge is continuous across the front and back facets.
function phaseEdgeGeometry() {
  const positions=[], uv=[], indices=[];
  for (const [height,width,depth,sweep] of [[0,.035,.018,0],[.14,.13,.046,.03],
    [.51,.093,.032,.066],[1,.003,.002,.17]]) {
    const ring=positions.length/3;
    for (const [x,z,u] of [[-1,0,0],[0,1,.5],[1,0,1],[0,-1,.5]]) {
      positions.push(sweep+x*width,height,z*depth);
      uv.push(u,height);
    }
    if (ring) for (let i=0;i<4;i++) {
      const a=ring-4+i, b=ring-4+(i+1)%4;
      indices.push(a,b,a+4,b,b+4,a+4);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.userData.reusable=true;
  return geometry;
}
const phaseEdge=phaseEdgeGeometry();
const chordArc=new T.TorusGeometry(1,.015,5,24,Math.PI*.60);
chordArc.userData.reusable=true;

function phaseLight(tint) {
  return new T.ShaderMaterial({
    side:T.DoubleSide, forceSinglePass:true, transparent:true, depthWrite:false, toneMapped:false,
    uniforms:{tint:{value:new T.Color(tint)},tick:{value:0},strength:{value:1}},
    vertexShader:`varying vec2 blade;
      void main(){blade=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 blade;
      uniform vec3 tint;
      uniform float tick,strength;
      void main(){
        float ridge=1.-smoothstep(.035,.29,abs(blade.x-.5));
        float stripe=.5+.5*cos(31.*blade.y-tick*.38);
        vec3 glow=mix(tint*(.78+.22*stripe),vec3(.92,1.,1.),ridge);
        gl_FragColor=vec4(glow,strength*(.66+.32*ridge));
        #include <colorspace_fragment>
      }`,
  });
}

export function placeWingBlade(socket,opening,frame) {
  if (opening<=0) {
    if (socket.phaseBlade) {
      socket.phaseBlade.removeFromParent();
      socket.phaseBlade.material.dispose();
      socket.phaseBlade=null;
    }
    return;
  }
  const {mount,side,high}=socket;
  if (!socket.phaseBlade) {
    const blade=new T.Mesh(phaseEdge,phaseLight(high ? aqua : violet));
    blade.name="SkirtWingPhaseBlade";
    blade.renderOrder=3;
    mount.add(blade); socket.phaseBlade=blade;
  }
  const blade=socket.phaseBlade;
  blade.rotation.set(.22,0,-side*(high ? .99 : 2.04));
  blade.scale.set(side*opening,(high ? 1.65 : 1.43)*opening,opening);
  blade.material.uniforms.tick.value=frame;
}

export function wingCrossImpact(e) {
  if (e.type!=="hit" || e.delivery!=="contact" ||
      !(e.move?.variant==="wingCrossBlitz" || e.move?.impactFx==="wingChord")) return;
  const mesh=new T.Group();
  mesh.name="WingCrossImpact";
  mesh.position.copy(e.pos); mesh.position.y+=1.04;
  mesh.rotation.y=Math.atan2(e.direction.x,e.direction.z)-.24;
  const lights=[phaseLight(aqua),phaseLight(violet)];
  for (let i=0;i<4;i++) {
    const ray=new T.Mesh(phaseEdge,lights[i%2]);
    ray.rotation.z=Math.PI*(.24+i*.50);
    ray.renderOrder=4;
    mesh.add(ray);
  }
  // Two broken wavefronts mark the closing chord of the scissor combo.
  if (e.move.impactFx==="wingChord") for (let i=0;i<2;i++) {
    const echo=new T.Mesh(chordArc,lights[i]);
    echo.rotation.z=Math.PI*(i-.30);
    mesh.add(echo);
  }
  const effect={mesh,lights,at:e.frame,wingCross:true};
  sampleWingCrossImpact(effect,e.frame);
  return effect;
}

export function sampleWingCrossImpact(f,frame) {
  const t=T.MathUtils.clamp((frame-f.at)/18,0,1);
  for (const light of f.lights) {
    light.uniforms.tick.value=frame-f.at;
    light.uniforms.strength.value=1-t*t;
  }
  const reach=.78+1.48*(1-(1-t)**3);
  f.mesh.children.forEach((part,i)=>{
    if (i<4) part.scale.set(1.42*(1-t),reach,1-t);
    else part.scale.setScalar(reach*.70);
  });
  return t<1;
}
