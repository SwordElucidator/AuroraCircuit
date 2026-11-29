import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {harmonicaLanes,harmonicaPort} from "./sylvie.js";
import {whipAngle} from "./lily.js";

const ivory=0xf9efd2, gold=0xdab77d, edge=0x9f855a;
const emerald=0x24e09c, mint=0xbeffda;
const wrist=new T.Vector3(),fore=new T.Vector3();
const forward=new T.Vector3(0,0,1),tip=new T.Vector3();
function enamel(pieces) {
  const layers=pieces.map(([shape,color])=>{
    const g=shape.index ? shape.toNonIndexed() : shape;
    g.deleteAttribute("uv");g.computeVertexNormals();
    const colors=new Float32Array(g.attributes.position.count*3),ink=new T.Color(color);
    for(let n=0;n<colors.length;n+=3)ink.toArray(colors,n);
    g.setAttribute("color",new T.BufferAttribute(colors,3));return g;
  });
  const result=new T.Mesh(mergeGeometries(layers),new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.26,side:T.DoubleSide}));
  for(const geo of layers)geo.dispose();
  result.castShadow=true;return result;
}
// Convex raised enamel on a shaped rim. Both faces are finished for rear chase shots.
function panel(points,z,thickness,ridge) {
  const x=points.reduce((s,p)=>s+p[0],0)/points.length,y=points.reduce((s,p)=>s+p[1],0)/points.length;
  const flat=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    flat.push(x,y,z+ridge,...a,z,...b,z, x,y,z-thickness,...b,z-thickness,...a,z-thickness,
      ...a,z,...a,z-thickness,...b,z-thickness,...a,z,...b,z-thickness,...b,z);
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(flat,3));return g;
}
const kite=[[0,-.55],[.20,-.26],[.30,.12],[.26,.34],[.14,.37],[0,.49],[-.14,.37],[-.26,.34],[-.30,.12],[-.20,-.26]];
const leaf=(x,y,s,h,sign)=>[[x,y],[x+s*.43*sign,y+h*.50],[x+s*sign,y+h],[x+s*.90*sign,y+h*.38]];
function shield(){
  const pieces=[[panel(kite,0,.065,.11),edge],[panel(kite.map(([x,y])=>[x*.97,y*.97]),.012,.018,.115),gold],
    [panel(kite.map(([x,y])=>[x*.86,y*.89]),.025,.01,.137),ivory],
    [panel(kite.map(([x,y])=>[-x*.94,y*.96]),-.070,-.008,-.045),gold],
    [panel(kite.map(([x,y])=>[-x*.84,y*.87]),-.085,-.008,-.056),ivory]];
  for(const face of [-1,1]){
    const z=face<0?-.14:.143;
    for(const side of [-1,1])for(let i=0;i<3;i++){
      const shape=leaf(side*.018,-.27+i*.12,.15+i*.015,.19+i*.013,side);
      pieces.push([panel(shape,z,.008,.015*face),gold]);
    }
    for(const sign of [-1,1]){
      const stem=[[0,-.38],[sign*.045,-.26],[sign*.14,.02],[sign*.19,.23],[sign*.168,.11],[sign*.095,-.12],[sign*.026,-.29]];
      pieces.push([panel(stem,z+.006*face,.003,.008*face),gold]);
      for(let i=0;i<4;i++){
        const x=sign*(.061+.03*i),y=-.20+i*.096;
        pieces.push([panel([[x,y],[x+sign*.048,y+.024],[x+sign*.075,y+.087],[x+sign*.04,y+.061]],z+.016*face,.002,.010*face),0xeed4a3]);
      }
    }
    pieces.push([panel([[0,-.20],[.07,.04],[0,.29],[-.07,.04]],z+.015*face,.012,face*.052),emerald]);
  }
  return enamel(pieces);
}
function flameGeometry(ribbons){
  const pos=[],uv=[],index=[];
  for(const [x,y,z,dx,dy,dz,width,seed] of ribbons){
    const first=pos.length/3;
    for(let j=0;j<=9;j++){
      const t=j/9,w=width*(1-t)*(.60+.48*Math.sin(3*t));
      for(const k of [-1,1]){pos.push(x+dx*t+k*w,y+dy*t,z+dz*t);uv.push(k,t,seed);}
      if(j<9){const a=first+2*j;index.push(a,a+1,a+2,a+1,a+3,a+2);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.setAttribute("flame",new T.Float32BufferAttribute(uv,3));g.setIndex(index);return g;
}
function fire(ribbons){
  return new T.Mesh(flameGeometry(ribbons),new T.ShaderMaterial({uniforms:{tick:{value:0}},transparent:true,depthWrite:false,
    side:T.DoubleSide,toneMapped:false,vertexShader:`
    uniform float tick;attribute vec3 flame;varying vec3 plume;
    void main(){plume=flame;vec3 p=position;float u=flame.y;
      p.x+=u*(.033*sin(u*8.-tick*.16+flame.z)+.014*sin(u*16.-tick*.29+flame.z));
      p.z+=u*.027*cos(6.*u-tick*.12+flame.z);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying vec3 plume;void main(){float core=pow(1.-abs(plume.x),1.8)*(1.-plume.y);
      vec3 c=mix(vec3(.025,.78,.36),vec3(.77,1.,.83),core);
      gl_FragColor=vec4(c,(.48+.5*core)*(1.-smoothstep(.81,1.,plume.y)));}`}));
}
function tick(mesh,frame,visible){
  mesh.visible=visible;if(visible)mesh.material.uniforms.tick.value=frame;
}
export function buildBuster(group){
  const pieces=[[new T.CylinderGeometry(.034,.028,.26,12).translate(0,-.015,0),edge]];
  for(const s of [-1,1]){
    pieces.push([panel([[s*.018,.095],[s*.125,.20],[s*.092,.34],[s*.038,.21]],.014,.04,.035),gold],
      [panel([[s*.016,.19],[s*.065,.25],[s*.034,.66],[s*.008,.72]],.008,.035,.022),ivory],
      [panel([[s*.026,.24],[s*.043,.28],[s*.019,.63]],.032,.012,.005),emerald]);
  }
  pieces.push([new T.OctahedronGeometry(.056).scale(.62,1.35,.50).translate(0,.164,.047),mint]);
  group.add(enamel(pieces));
  const blade=fire([[0,.28,0,.01,1.13,0,.097,1],[-.038,.33,0,-.07,.75,.018,.066,4],[.042,.31,0,.09,.63,-.012,.055,7]]);
  const bladeFace=blade.geometry;
  const spine=bladeFace.clone().scale(.46,1,1).rotateY(Math.PI/2);
  blade.geometry=mergeGeometries([bladeFace,spine]);
  bladeFace.dispose();spine.dispose();
  blade.visible=false;group.add(blade);return blade;
}
export function buildPhantomGear(root,model){
  const barrels=[[new T.BoxGeometry(1.46,.14,.22).translate(0,1.19,.48),ivory]];
  for(const lane of harmonicaLanes){
    const [x,y,z]=harmonicaPort(lane);
    barrels.push([new T.CylinderGeometry(.077,.095,.36,8).rotateX(Math.PI/2).translate(x,y,z-.18),gold],
      [new T.CylinderGeometry(.057,.057,.018,8).rotateX(Math.PI/2).translate(x,y,z),emerald]);
  }
  const rack=enamel(barrels);
  const chain=[[new T.BoxGeometry(.038,.035,1).translate(0,0,.5),emerald]];
  for(let i=0;i<12;i++){
    const taper=1-i/17;
    chain.push([new T.OctahedronGeometry(1).scale(.102*taper,.059*taper,.040).translate(0,0,(i+.5)/12),i%3===0?gold:mint]);
  }
  const whip=enamel(chain);
  rack.visible=whip.visible=false;root.add(rack,whip);
  const mount=new T.Group();root.add(mount);
  const plate=shield();plate.scale.setScalar(.82);mount.add(plate);plate.layers.enable(1);
  const rim=fire(kite.map(([x,y],i)=>[x,y,.026,x*.16,.14+.16*Math.abs(x),-.05,.030,i*1.8]));
  rim.scale.copy(plate.scale);mount.add(rim);
  const wall=new T.Group();mount.add(wall);wall.position.z=.23;
  wall.add(new T.Mesh(new T.CircleGeometry(.66,6),new T.MeshBasicMaterial({color:emerald,opacity:.18,transparent:true,depthWrite:false,side:T.DoubleSide})));
  const lattice=[];
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3,b=a+Math.PI/3;
    for(const r of [.34,.61,.66])lattice.push(r*Math.cos(a),r*Math.sin(a),.005,r*Math.cos(b),r*Math.sin(b),.005);
    lattice.push(.34*Math.cos(a),.34*Math.sin(a),.005,.61*Math.cos(a),.61*Math.sin(a),.005);
  }
  const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(lattice,3));
  wall.add(new T.LineSegments(geo,new T.LineBasicMaterial({color:mint,transparent:true,opacity:.75})));
  const wings=[];
  for(const sign of [-1,1])for(let i=0;i<6;i++)
    wings.push([sign*(.14+i*.050),1.30-i*.092,-.23,sign*(.57+i*.062),.72-i*.028,-.46-i*.061,.165-i*.006,1.75*i+sign]);
  const wing=fire(wings);root.add(wing);
  const bird=fire([[-.12,1.20,.34,-1.05,.38,-.94,.18,2],[.12,1.20,.34,1.05,.38,-.94,.18,5],
    [-.44,1.3,-.1,-.85,.12,-1.04,.13,3],[.44,1.3,-.1,.85,.12,-1.04,.13,4],
    [0,1.14,-.65,0,.08,1.85,.16,6],[0,1.13,-.22,-.34,.21,-1.23,.10,8],[0,1.13,-.22,.34,.21,-1.23,.10,9]]);
  // Broad cambered pinions join the narrower streaming primaries in plan view.
  const membrane=[];
  for(const sign of [-1,1]){
    for(let row=0;row<7;row++){
      const f=row/6;
      membrane.push([sign*(.02+f*.37),1.19+.12*f,.70-f*.62,
        sign*(1.25-f*.16),.32-f*.23,-.84-f*.62,.27-f*.09,3*f]);
    }
  }
  const pinions=fire(membrane);bird.add(pinions);
  const embers=new T.BufferGeometry(),dots=[];
  for(let i=0;i<32;i++)dots.push(((i%2)*2-1)*(.27+(i%9)*.071),.77+(i%11)*.078,-.30-(i%7)*.119);
  embers.setAttribute("position",new T.Float32BufferAttribute(dots,3));
  const sparks=new T.Points(embers,new T.ShaderMaterial({uniforms:{tick:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`uniform float tick;varying float strength;void main(){float t=fract(tick*.014+position.x*7.+position.y*3.);
      vec3 p=position+vec3(sin(t*6.+position.x)*.09,t*.54,-t*.56);
      vec4 eye=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*eye;
      gl_PointSize=clamp(13./max(.5,-eye.z),1.,5.);strength=sin(t*3.14159);}`,
    fragmentShader:`varying float strength;void main(){float d=length(gl_PointCoord-.5)*2.;
      gl_FragColor=vec4(.57,1.,.63,strength*(1.-smoothstep(.15,1.,d)));}`}));
  const halo=fire(Array.from({length:28},(_,i)=>{
    const theta=2*Math.PI*i/28,x=Math.sin(theta),z=Math.cos(theta);
    return [x,.28+.09*Math.sin(theta*3),z,.37*z,.40+.26*Math.sin(theta*5+1),-.37*x,.16,i];
  }));
  root.add(sparks,bird,halo);
  return {mount,plate,wall,rim,wing,bird,pinions,sparks,halo,rack,whip,grip:model.getObjectByName("RightPalmGrip") ?? model.getObjectByName("RightHand"),
    wrist:model.getObjectByName("LeftHand"),elbow:model.getObjectByName("LeftForeArm")};
}
export function placePhantomGear(cur,a){
  const {mount,wall,rim,wing,bird,pinions,sparks,halo,rack,whip,grip,wrist:hand,elbow}=cur.phantom;
  const m=a.move,flight=m?.variant==="mirageBird",guard=a.mobility==="shield" || m?.variant==="phantomBash",lit=!!a.phantomTicks || !!m?.ultimateName;
  cur.root.worldToLocal(hand.getWorldPosition(wrist));cur.root.worldToLocal(elbow.getWorldPosition(fore));
  mount.position.copy(wrist).lerp(fore,.31);mount.position.x+=guard?.06:.16;mount.position.y-=guard?.025:.17;mount.position.z+=guard?.19:.09;
  mount.rotation.set(-.07,guard?.12:.34,guard?-.06:-.18);
  wall.visible=guard || lit || flight;tick(rim,a.time,wall.visible);tick(wing,a.time,lit && !flight);tick(bird,a.time,flight);tick(pinions,a.time,flight);tick(sparks,a.time,lit || flight);
  const age=m ? a.frame-m.startup_ticks : 0;
  rack.visible=(m?.variant==="harmonica" || m?.variant==="harmonicaRush") && age<m.active_ticks+8;
  if(rack.visible) {
    rack.scale.x=T.MathUtils.clamp((a.frame+1)/m.startup_ticks,.16,1);
    const beat=m.variant==="harmonicaRush" && age>=0 && age<m.burst_count*m.burst_interval_ticks ? age%m.burst_interval_ticks : age;
    rack.position.z=beat<0 ? 0 : -.12*Math.max(0,1-beat/5);
  }
  whip.visible=m?.variant==="sailWhip" && age>=-3 && age<m.active_ticks+4;
  if(whip.visible){
    const side=age<0 ? -Math.sign(a.castAxis.x*a.face.z-a.castAxis.z*a.face.x)||1 : a.travelSide;
    const angle=whipAngle(m,a.frame,side), reach=m.whipReach*T.MathUtils.clamp(Math.min((age+4)/4,(m.active_ticks+4-age)/5),0,1);
    cur.root.worldToLocal(grip.getWorldPosition(whip.position));
    tip.set(Math.sin(angle)*reach,1.12,Math.cos(angle)*reach).sub(whip.position);
    whip.scale.z=tip.length();
    whip.quaternion.setFromUnitVectors(forward,tip.normalize());
  }
  const sacred=m?.meleeBranch==="finish";
  const neutralSpin=m?.move_id==="melee_3" && !m.meleeBranch;
  const whirl=(m?.ultimateName && m?.meleeBranch==="left") || neutralSpin || sacred;
  const active=whirl && age>=-3 && age<m.active_ticks+7;
  tick(halo,a.time,active);
  if(active){
    const u=T.MathUtils.clamp((age+3)/(m.active_ticks+9),0,1);
    const radius=(sacred?2.20:1.62)*(.35+.88*u);
    halo.position.y=sacred?.06:.48;halo.rotation.y=u*2.7;
    halo.scale.set(radius,Math.sin(Math.PI*u)*1.25+.25,radius);
  }
  const blade=cur.gear[0].flame;
  tick(blade,a.time,!!(m && (m.move_id.startsWith("melee") || m.move_id==="charge_shot" || m.ultimateName)));
  const size=m?.meleeBranch==="finish"?1.80:lit?1.32:1;
  blade.scale.set(size,size,1);
}
