import {
  BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, RingGeometry, Vector3,
} from "three";

// Bevels and the perimeter share the face draw. RGBA vertices keep the pilot
// visible through the sapphire centre while the highest facets catch daylight.
function honeycomb() {
  const xyz=[],rgba=[];
  function vertex([x,y],tone,alpha) {
    xyz.push(x,y,.36*(1-x*x-y*y));
    rgba.push(...tone,alpha);
  }
  const blue=[.014,.22,.56],cyan=[.02,.86,1],white=[.78,1,1];
  for(let q=-2;q<=2;q++) for(let r=-2;r<=2;r++) {
    if(Math.abs(q+r)>2)continue;
    const x=.358*(q+r/2),y=.31*r;
    for(let k=0;k<6;k++) {
      const edge=(j,size)=>{const a=(j+.5)*Math.PI/3;return [x+.207*size*Math.cos(a),y+.207*size*Math.sin(a)];};
      const a=edge(k,.985),b=edge(k+1,.985),c=edge(k,.85),d=edge(k+1,.85);
      vertex([x,y],blue,.52);vertex(c,cyan,.31);vertex(d,cyan,.41);
      for(const p of [a,b,d,a,d,c]) vertex(p,k<3?white:cyan,.9);
    }
  }
  for(let i=0;i<64;i++) {
    const pt=(j,r)=>[r*Math.cos(j*Math.PI/32),r*Math.sin(j*Math.PI/32)];
    for(const [inner,outer,tone,alpha] of [[.90,.945,blue,.94],[.945,.976,white,1],[.976,1.04,cyan,.42]]) {
      for(const p of [pt(i,inner),pt(i,outer),pt(i+1,outer),pt(i,inner),pt(i+1,outer),pt(i+1,inner)])vertex(p,tone,alpha);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));g.setAttribute("color",new Float32BufferAttribute(rgba,4));return g;
}
const cells=honeycomb(),ring=new RingGeometry(.956,1,64);
cells.userData.reusable=ring.userData.reusable=true;
function material(props) {return new MeshBasicMaterial({transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,toneMapped:false,...props});}
export function buildGuardField(...forms) {
  const root=new Group(),surface=new Mesh(cells,material({vertexColors:true})),ripple=new Mesh(ring,material({color:0xe8ffff}));
  root.add(surface,ripple);root.visible=false;ripple.position.z=.38;
  const echo=new Group();echo.visible=false;
  for (const form of forms) if (form) form.motionEcho = makeEcho(form, echo);
  return {root,surface,ripple,echo,hit:-Infinity,lastEcho:-Infinity};
}

// The distant drawing LOD can still contain tens of thousands of skinned
// vertices. Collapse its seams and fine details in bind space at load time.
// Keep different dominant joints separate so crossed limbs move independently.
const echoShapes = new WeakMap();
const components = ["getX","getY","getZ","getW"];
function echoShape(g) {
  if (echoShapes.has(g)) return echoShapes.get(g);
  if (!g.boundingBox) g.computeBoundingBox();
  const {position, skinIndex, skinWeight} = g.attributes;
  const {min, max} = g.boundingBox;
  const scale = 14 / (Math.max(max.x-min.x, max.y-min.y, max.z-min.z) || 1);
  const [start, count] = g.userData.fighterRanges?.at(-1) ?? [0, g.index.count];
  const cells = new Map(), remap = new Int32Array(position.count).fill(-1);
  const vertices = [], indices = [];
  function representative(source) {
    if (remap[source] >= 0) return remap[source];
    let joint = components[0];
    for (let i = 1; i < 4; i++)
      if (skinWeight[components[i]](source) > skinWeight[joint](source)) joint = components[i];
    const x = Math.floor((position.getX(source)-min.x)*scale);
    const y = Math.floor((position.getY(source)-min.y)*scale);
    const z = Math.floor((position.getZ(source)-min.z)*scale);
    const key = ((skinIndex[joint](source)*16 + z)*16 + y)*16 + x;
    let index = cells.get(key);
    if (index === undefined) {
      index = vertices.length;
      cells.set(key, index);
      vertices.push(source);
    }
    return remap[source] = index;
  }
  for (let i = start; i < start + count; i += 3) {
    const a = representative(g.index.getX(i)), b = representative(g.index.getX(i+1)), c = representative(g.index.getX(i+2));
    if (a !== b && b !== c && c !== a) indices.push(a,b,c);
  }
  const shape = {vertices, indices};
  echoShapes.set(g, shape);
  return shape;
}

const point=new Vector3(),offset=new Vector3(),matrix=new Matrix4();
function makeEcho(cur,parent) {
  const sources=[],indices=[],colours=[];
  cur.model.traverse(mesh=>{
    if(!mesh.isSkinnedMesh || (cur.detail && mesh!==cur.detail.far))return;
    const g=mesh.geometry;
    if(!g.index)return;
    const {vertices,indices:localIndices}=echoShape(g);
    const base=colours.length/3;
    for(const v of vertices){
      const shade=.35+.65*Math.abs(g.attributes.normal?.getX(v)??1);
      colours.push(.12+.46*shade,shade,1);
    }
    for(const index of localIndices) indices.push(base+index);
    sources.push({mesh,vertices,base});
  });
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(colours.length,3).setUsage(DynamicDrawUsage));
  geometry.setAttribute("color",new Float32BufferAttribute(colours,3));geometry.setIndex(indices);
  const ghost=new InstancedMesh(geometry,material({vertexColors:true}),2);
  ghost.setColorAt(0,new Color(0x56f4ff));ghost.setColorAt(1,new Color(0xa99aff));
  ghost.frustumCulled=false;ghost.visible=false;parent.add(ghost);
  return {sources,ghost};
}
// Snapshot the posed, welded silhouette in world space. Each echo owns its streams.
export function captureMepeEcho(cur,origin) {
  const {ghost,sources}=cur.motionEcho;
  const geo=ghost.geometry.clone(),pos=geo.attributes.position,colors=geo.attributes.color;
  cur.root.updateMatrixWorld(true);
  for(const {mesh,vertices,base} of sources) for(let j=0;j<vertices.length;j++) {
    mesh.getVertexPosition(vertices[j],point).applyMatrix4(mesh.matrixWorld).sub(cur.root.position);
    const i=base+j,t=Math.min(1,Math.max(0,point.y/1.9));
    pos.setXYZ(i,point.x,point.y,point.z);
    colors.setXYZ(i,.28+.72*t,.98-.43*t,1);
  }
  const echo=new Mesh(geo,new MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.5,side:DoubleSide,depthWrite:false}));
  echo.name="MEPE";echo.position.copy(origin);echo.frustumCulled=false;return echo;
}
function poseEcho(cur,fx,a,frame,seats) {
  const {ghost,sources}=cur.motionEcho;
  for(const child of fx.echo.children)child.visible=child===ghost;
  cur.root.updateMatrixWorld(true);
  const pos=ghost.geometry.attributes.position;
  for(const {mesh,vertices,base} of sources) for(let j=0;j<vertices.length;j++) {
    mesh.getVertexPosition(vertices[j],point).applyMatrix4(mesh.matrixWorld);
    pos.setXYZ(base+j,point.x,point.y,point.z);
  }
  pos.needsUpdate=true;ghost.count=seats>2?1:2;
  const dir=a.impulse.lengthSq()>.001?a.impulse:a.face;
  for(let j=0;j<ghost.count;j++) {
    offset.copy(dir).normalize().multiplyScalar(-.42-.62*j);
    ghost.setMatrixAt(j,matrix.makeTranslation(offset.x,offset.y,offset.z));
  }
  ghost.instanceMatrix.needsUpdate=true;fx.lastEcho=frame;
}
export function placeGuardField(fx,cur,a,frame,seats,reduced) {
  const age=frame-fx.hit;
  fx.root.visible=!a.dead && (a.mobility==="shield" || (age>=0 && age<12));
  if(fx.root.visible) {
    fx.root.position.copy(a.pos).addScaledVector(a.face,.86);fx.root.position.y+=1.09;
    fx.root.rotation.y=Math.atan2(a.face.x,a.face.z);fx.root.scale.set(1.25,1.42,1);
    fx.surface.material.opacity=age>=0 && age<9?1:.88;
    fx.ripple.visible=age>=0 && age<12;
    if(fx.ripple.visible){fx.ripple.scale.setScalar(.68+1.17*(1-(1-age/12)**2));fx.ripple.material.opacity=.84*(1-age/12);}
  }
  const moving=!reduced && !a.dead && !a.stun && !a.down && !a.cloak && (a.mobility==="bd"||a.mobility==="step") && a.motionFrame<12;
  const restarted=fx.motion!==a.mobility || a.motionFrame<fx.motionFrame;
  if(moving && (!fx.echo.visible || restarted || cur.motionEcho?.ghost.visible!==true))poseEcho(cur,fx,a,frame,seats);
  fx.motion=a.mobility;fx.motionFrame=a.motionFrame;
  fx.echo.visible=moving;
  if(moving)cur.motionEcho.ghost.material.opacity=.60*Math.max(0,1-(frame-fx.lastEcho)/12);
}
