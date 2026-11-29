// A low, split-legged sprinter with swept pauldrons and two trailing swords.
// Bake the silhouette once so each echo costs one draw on either renderer.
import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, Mesh, Quaternion, OctahedronGeometry, RingGeometry, ShaderMaterial, Vector3,
} from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";

const up=new Vector3(0,1,0);
function phantomBody() {
  const parts=[];
  function segment(a,b,base,tip,sides=5) {
    const start=new Vector3(...a), end=new Vector3(...b), delta=end.clone().sub(start);
    const g=new CylinderGeometry(tip,base,delta.length(),sides).toNonIndexed();
    g.applyQuaternion(new Quaternion().setFromUnitVectors(up,delta.normalize()));
    const mid=start.lerp(end,.5);
    parts.push(g.translate(mid.x,mid.y,mid.z));
  }
  segment([0,.78,-.14],[0,1.35,.20],.18,.28);
  segment([0,1.61,.23],[0,1.79,-.045],.12,.004);
  parts.push(new OctahedronGeometry(1,1).scale(.165,.22,.17).translate(0,1.58,.27));
  for (const side of [-1,1]) {
    const x=side*.25, hand=[x*1.8,.90,side*.26-.07];
    segment([x*.5,1.26,.15],[x*1.9,1.45,-.18],.16,.025);
    segment([x,1.31,.15],[x*1.45,1.03,-.18],.11,.078);
    segment([x*1.45,1.03,-.18],hand,.09,.056);
    segment(hand,[x*3.0,.66,hand[2]-1.03],.075,.005,4);
    const knee=[x,.50,side*.37-.13], foot=[x*1.2,.12,side*.72-.34];
    segment([x*.53,.84,-.13],knee,.14,.088);
    segment(knee,foot,.10,.068);
    segment(foot,[foot[0],.07,foot[2]+.22],.09,.04);
  }
  const g=mergeGeometries(parts);
  for(const part of parts) part.dispose();
  return g;
}
// A diamond-section blade flash, white-hot down its central ridge.
function flashEdge() {
  const g=new OctahedronGeometry(1).scale(.092,1.48,.057);
  return g;
}
function sparks() {
  const p=[];
  for(let i=0;i<12;i++) {
    const angle=i*2.39996, c=Math.cos(angle), s=Math.sin(angle), r=.59+(i%4)*.19;
    p.push(.38*c,.38*s,0,r*c-.035*s,r*s+.035*c,.06,(r+.47)*c,(r+.47)*s,.12);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));
  g.computeVertexNormals();
  return g;
}
const shapes={
  phantom:phantomBody(), blade:flashEdge(), sparks:sparks(),
  ring:new RingGeometry(.932,1,52,1,.20,Math.PI*1.82),
};
for (const g of Object.values(shapes)) g.userData.reusable=true;

function ink(color,alpha) {
  return new ShaderMaterial({
    uniforms:{dye:{value:new Color(color)},opacity:{value:alpha},age:{value:0}},
    transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,toneMapped:false,
    vertexShader:`
      varying float rim;
      varying float level;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz)));
        level=position.y;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform vec3 dye;
      uniform float opacity,age;
      varying float rim,level;
      void main() {
        float line=smoothstep(.77,.96,sin(level*44.-age*5.));
        gl_FragColor=vec4(mix(dye,vec3(.84,1.,1.),clamp(.49*rim+.21*line,0.,1.)),
          opacity*(.72+.28*line));
        #include <colorspace_fragment>
      }`,
  });
}
export function kaidenFlash(e) {
  const actor=e.attacker ?? e.a;
  if(actor?.def?.character_id!=="dual_k") return null;
  const warp=e.type==="warp" && e.move?.travel?.forwardBlink;
  const vault=e.type==="fire" && e.index===0 && e.move?.variant==="mirageBackflip";
  const contact=e.type==="hit" && e.delivery==="contact";
  const rush=contact && e.move?.variant==="twinRush";
  const scissor=contact && e.move?.meleeBranch==="finish";
  if (!(warp || vault || rush || scissor)) return null;
  const star=scissor || (rush && e.move.rushFinish);
  const mesh=new Group();
  mesh.name=warp ? "Blink arrival" : vault ? "Mirage launch" : star ? "Twin-sword star-cross" : "Rush slash";
  const origin=warp ? e.end : vault ? actor.pos : e.pos;
  mesh.position.copy(origin);
  const yaw=Math.atan2(actor.face.x,actor.face.z);
  function part(name,shape,dye,alpha,parent=mesh) {
    const child=new Mesh(shapes[shape],ink(dye,alpha));
    child.name=name; child.userData.alpha=alpha; child.renderOrder=3;
    parent.add(child);
    return child;
  }
  if (warp || vault) {
    const count=warp ? Math.max(1,Math.min(5,Math.ceil(e.pos.distanceTo(e.end)/2.6))) : 2;
    for (let i=0;i<count;i++) {
      const t=(i+.25)/count, ghost=part("Phantom","phantom",0x00dfbd,.44+.46*t);
      if (warp) ghost.position.lerpVectors(e.pos,e.end,t).sub(origin);
      else ghost.position.addScaledVector(actor.face,(1-t)*1.8).y-=.55*(1-t);
      // Local geometry's feet are at zero. Pivot the flipped ghost around the waist.
      ghost.rotation.order="YXZ"; ghost.rotation.y=yaw;
      if(vault) { ghost.rotation.x=-Math.PI*(.58+.33*t); ghost.position.y+=1.64; }
    }
  }
  const burst=new Group();
  burst.name="Cut plane";
  burst.rotation.y=yaw;
  burst.position.y=vault ? 1.18 : 1.04;
  mesh.add(burst);
  const side=e.move?.rushHand ?? 0;
  if (rush && !star) burst.rotation.z=side*.62+.25*Math.sin(actor.frame*.28);
  function stroke(name,shape,dye,tilt,size,alpha) {
    const child=part(name,shape,dye,alpha,burst);
    child.rotation.z=tilt; child.scale.setScalar(size);
    return child;
  }
  const radius=star ? 1.78 : warp ? 1.24 : vault ? .97 : .70;
  stroke("Leading edge","blade",0x45fff1,-.79,radius,.98);
  if(!rush || star) stroke("Cross edge","blade",0x9884ff,.79,radius,.96);
  const ring=stroke("Slash ring","ring",0x18edcf,.48,radius,.88);
  ring.rotation.x=star ? .64 : 1.02; ring.rotation.y=.38*side;
  stroke("Shock sparks","sparks",0xcffffb,.37,radius,.91);
  if(star) {
    stroke("Thrust core","blade",0xf5ffff,0,.78,.96);
    const collar=stroke("Star collar","ring",0x9380ff,-.55,radius*.86,.92);
    collar.rotation.x=-.77;
  }
  const duration=star ? .41 : warp ? .32 : vault ? .29 : .15;
  const fx={mesh,burst,life:duration,duration,kaiden:true};
  tickKaidenFlash(fx,0);
  return fx;
}
export function tickKaidenFlash(fx,dt) {
  fx.life-=dt;
  if(fx.life<=0) return false;
  const t=1-fx.life/fx.duration;
  fx.burst.scale.setScalar(.54+1.06*(1-(1-t)**3));
  fx.mesh.traverse(child=>{
    if(!child.isMesh) return;
    child.material.uniforms.age.value=t;
    // Clear the arrival flare before the first rush cut. The silhouettes can
    // linger along the approach without obscuring contact at the destination.
    const fade=child.parent===fx.burst ? (1-t)**1.5 : 1-t*t;
    child.material.uniforms.opacity.value=child.userData.alpha*fade;
  });
  return true;
}
