import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {elementSurface,elementWake,syncElementTick} from "./lumine-light.js";

const forward=new T.Vector3(0,0,1), white=new T.Color(0xfff7e9);
const hues={hydro:0x399be7,wind:0x42d6b4,geo:0xd99632,electro:0xa06bfa,
  dendro:0x95c944,cryo:0x89d5f4,pyro:0xf65b36};
const forms=new Map();

// A tapered sheet with a central ridge keeps its silhouette when seen edge-on.
function blade(length,width,bend,twist) {
  const vertices=[],indices=[];
  for(let i=0;i<=16;i++) {
    const t=i/16, arc=Math.sin(Math.PI*t), w=Math.pow(arc,.78)*width;
    const a=t*twist,c=Math.cos(a),s=Math.sin(a), spine=bend*arc;
    for(const lane of [-1,0,1]) vertices.push(spine+c*w*lane,s*w*lane+(1-Math.abs(lane))*.23*w,(t-.5)*length);
    if(i) for(let j=0;j<2;j++){const k=i*3+j;indices.push(k-3,k,k-2,k-2,k,k+1);}
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
function spiral(radius,turns,width,rise,phase=0) {
  const vertices=[],indices=[],sheen=[];
  for(let i=0;i<=48;i++) {
    const t=i/48,a=t*turns*2*Math.PI+phase,w=Math.max(.002,Math.sin(Math.PI*t)*width);
    for(const side of [-1,1]) {
      const r=radius*(.56+.44*t)+side*w;
      vertices.push(r*Math.cos(a),rise*(t-.5)+side*w*.66,r*Math.sin(a));
      sheen.push((side>0?.95:.44)*(.74+.26*Math.sin(Math.PI*t)));
    }
    if(i){const k=2*i;indices.push(k-2,k,k-1,k-1,k,k+1);}
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  g.setAttribute("sheen",new T.Float32BufferAttribute(sheen,1));g.setIndex(indices);g.computeVertexNormals();return g;
}

function geometryFor(element,form) {
  const key=element+form;
  if(forms.has(key))return forms.get(key);
  const color=new T.Color(hues[element]), bright=color.clone().lerp(white,.77), ink=color.clone().multiplyScalar(.41);
  const parts=[];
  function add(g,tint,x=0,y=0,z=0,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0){
    if(g.index)g=g.toNonIndexed();
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(sx,sy,sz)));
    g.deleteAttribute("uv");
    const c=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<c.length;i+=3){
      const value=g.attributes.sheen?.getX(i/3)??1;
      c[i]=tint.r*value;c[i+1]=tint.g*value;c[i+2]=tint.b*value;
    }
    g.deleteAttribute("sheen");
    g.setAttribute("color",new T.BufferAttribute(c,3));parts.push(g);
  }
  if(form==="field" && element==="wind"){
    for(let i=0;i<4;i++)add(spiral(.95,1.27,.053,.93,i*1.57),i%2?bright:color,0,.18);
  }else if(form==="field"){
    for(let i=0;i<9;i++){const a=i*2.40;add(blade(.66,.13,.06,.82),i%2?bright:color,.19*Math.sin(a),.23,.19*Math.cos(a),1,1,1,-.62,a);}
    add(new T.OctahedronGeometry(.14),bright,0,.42);
    add(spiral(.96,.94,.018,.05),color,0,.06);
  }else if(element==="hydro"){
    const profile=[[0,-1.22],[.20,-.68],[.49,-.27],[.67,.13],[.58,.54],[.34,.78],[0,.90]];
    add(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),20),color,0,0,0,1,1,1,Math.PI/2);
    add(spiral(.74,.79,.057,1.27),bright,0,0,-.10,1,1,1,Math.PI/2);
    add(blade(.61,.062,.09,.45),white,.37,.35,.13,1,1,1,-.15,.20);
  }else if(element==="wind"){
    for(let i=0;i<3;i++)add(spiral(.88, .84,.13,1.25,i*2.1),i===1?bright:color,0,0,0,1,1,1,Math.PI/2);
  }else if(element==="geo"){
    add(new T.IcosahedronGeometry(.84),ink,0,0,.05,1,.81,1.15,.38,.29);
    for(let i=0;i<6;i++){const a=i*1.05;add(new T.CylinderGeometry(.17,.28,.98,4),i%2?bright:color,.51*Math.cos(a),.50*Math.sin(a),-.03,1,1,1,.9,a,a);}
    add(spiral(.89,1.12,.043,.65),bright,0,0,0,1,1,1,.6);
  }else if(element==="electro"){
    const route=[[-.30,.02,-1.24],[.25,.14,-.42],[-.12,.01,-.23],[.28,-.12,.34],[-.05,0,.22],[.03,0,1.24]];
    function arc(a,b,thickness,tint){const start=new T.Vector3(...a),end=new T.Vector3(...b),delta=end.clone().sub(start);
      const g=new T.CylinderGeometry(thickness*.40,thickness,delta.length(),4).rotateX(Math.PI/2);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(forward,delta.normalize()));start.lerp(end,.5);add(g,tint,start.x,start.y,start.z);}
    for(let i=1;i<route.length;i++){arc(route[i-1],route[i],.127,color);arc(route[i-1].map((v,j)=>v+(j===1?.055:0)),route[i].map((v,j)=>v+(j===1?.055:0)),.051,white);}
    arc(route[2],[-.55,.09,.23],.056,bright);
  }else if(element==="dendro"){
    add(blade(2,.51,.12,.95),color);add(blade(1.74,.035,.12,.95),bright,0,.104);
    for(let i=0;i<3;i++)for(const side of [-1,1])add(blade(.47,.038,.033,.3),bright,side*(.18-i*.024),.081,i*.28-.34,1,1,1,0,side*.84);
  }else if(element==="cryo"){
    const stars=form==="volley";
    for(let i=0;i<(stars?4:3);i++){const a=i*2*Math.PI/(stars?4:3);
      add(new T.OctahedronGeometry(1),i%2?bright:color,.17*Math.cos(a),.17*Math.sin(a),-.20,.18,.19,stars?.66:.82,0,stars?.61:.22,a);}
    add(new T.OctahedronGeometry(1),white,0,0,.13,.19,.20,stars?.83:1.25);
  }else{
    add(new T.IcosahedronGeometry(.55,1),bright,0,0,.31);
    for(let i=0;i<6;i++){const a=i*1.047;add(blade(1.86,.32,.30,1.12),i%2?color:bright,.23*Math.cos(a),.23*Math.sin(a),-.23,1,1,1,0,.2,a);}
  }
  const geometry=mergeGeometries(parts);geometry.userData.reusable=true;
  const material=elementSurface(element,form==="field");
  const result=[geometry,material];forms.set(key,result);return result;
}
export function elementArt(s) {
  const field=s.type==="gravityWell";
  const form=field?"field":s.m.variant==="travelerIceStars"?"volley":"single";
  const root=new T.Group(), mesh=new T.Mesh(...geometryFor(s.m.element,form));
  root.userData.element=true;root.userData.lightTick=0;
  mesh.onBeforeRender=syncElementTick;root.add(mesh);
  if(field){
    const g=new T.RingGeometry(.969,1,72).rotateX(-Math.PI/2);
    const mark=new T.Mesh(g,new T.MeshBasicMaterial({color:hues[s.m.element],transparent:true,opacity:.38,depthWrite:false,side:T.DoubleSide}));
    root.add(mark);
  }else{
    const wake=elementWake(s.m.element);
    wake.onBeforeRender=syncElementTick;root.add(wake);
  }
  return root;
}
export function placeElementArt(obj,s) {
  obj.position.copy(s.pos);
  obj.userData.lightTick=s.age;
  if(s.type==="gravityWell"){
    const [body,mark]=obj.children, warm=T.MathUtils.clamp(s.age/s.m.field_windup,0,1);
    body.rotation.y=s.age*(s.m.element==="wind"?.14:.032);
    body.scale.setScalar(Math.max(.05,s.radius||warm*.42));
    mark.scale.setScalar(s.m.field_radius_m*(.83+.17*warm));
    mark.position.y=s.floorY-s.pos.y+.055;mark.material.opacity=warm<1?.16+.26*warm:.18+.16*Math.max(0,1-((s.age-s.m.field_windup)%18)/6);
  }else{
    obj.quaternion.setFromUnitVectors(forward,s.dir);
    if(s.m.element!=="electro")obj.rotateZ(s.age*(s.m.element==="wind"?.22:.046));
    obj.scale.setScalar(s.modelScale??s.radius);
  }
}

// Hold the release shape at the casting palm during anticipation. The simulation
// takes ownership at release, so a hit or cancel immediately removes the tell.
export function placeTravelerCast(cur,a) {
  const m=a.move;
  const fireBlade=m?.variant==="travelerFlameRush" && a.frame<m.startup_ticks+m.active_ticks;
  if (!m?.element || (a.frame>=m.startup_ticks && !fireBlade)) return;
  const fx=cur.skillFx, cache=fx.travelerCasts??=new Map();
  const form=m.elementField?"field":m.variant==="travelerIceStars"?"volley":"single";
  const key=m.element+form;
  let mesh=cache.get(key);
  if (!mesh){
    mesh=new T.Group();
    const body=new T.Mesh(...geometryFor(m.element,form));
    body.onBeforeRender=syncElementTick;mesh.add(body);
    cache.set(key,mesh);fx.root.add(mesh);
  }
  mesh.userData.lightTick=a.frame;
  const hand=cur.rig.limbs[m.element==="pyro" || m.element==="cryo"?1:5].tip;
  hand.getWorldPosition(mesh.position);fx.root.worldToLocal(mesh.position);
  const t=Math.min(1,(a.frame+1)/m.startup_ticks);
  mesh.scale.setScalar((m.move_id==="main_shot"?.14:.23)*(.24+.76*t));
  mesh.rotation.set(.51,a.frame*.12,.20);
  if(fireBlade && a.frame>=m.startup_ticks){
    mesh.scale.set(.20,.20,.53);mesh.position.z+=.28;
    mesh.rotation.set(-.08,.18,a.frame*.12);
  }
  mesh.visible=true;
}
