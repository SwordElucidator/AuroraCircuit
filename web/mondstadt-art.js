import * as T from "three";
import {registerWallBatch} from "./camera-walls.js";
import {lightDistrict} from "./arena-lighting.js";
import {meadowHeight} from "./mondstadt-ground.js";

// Physical landmarks beyond the rim give the lake, bridge and city separate parallax.
export function buildMondstadt(view,theme,stage) {
  const env=view.environment, r=stage.radius;
  const ready=lightDistrict(view,theme,r,stage.id);
  env.userData.bridgeOccluders=[];
  env.userData.bridgeWalls=[];
  view.cameraWalls=view.solids.map(box=>({box,slots:[],level:0}));
  let owner=null;
  let seed=481227;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const geometry={stone:new T.DodecahedronGeometry(1),box:new T.BoxGeometry(1,1,1),
    leaves:new T.IcosahedronGeometry(1,1),drum:new T.CylinderGeometry(1,1,1,12),
    spire:new T.ConeGeometry(1,1,8),tree:new T.ConeGeometry(1,1,8),petal:new T.OctahedronGeometry(1)};
  const canopy=new T.IcosahedronGeometry(1,2), foliage=[], cp=canopy.attributes.position;
  for(let i=0;i<cp.count;i++){
    const x=cp.getX(i),y=cp.getY(i),z=cp.getZ(i);
    const lobe=Math.sin(x*9+y*5)*Math.cos(z*8-x*3);
    const radial=1+.10*lobe+.045*Math.sin(y*16+z*8);
    cp.setXYZ(i,x*radial,y*radial,z*radial);
    const shade=.65+.18*y+.12*lobe;
    foliage.push(shade,.11+shade,.03+shade*.85);
  }
  canopy.setAttribute("color",new T.Float32BufferAttribute(foliage,3));
  geometry.grove=geometry.leaves;
  geometry.leaves=canopy;
  geometry.hill=new T.SphereGeometry(1,16,10);
  // Small forked twigs break the smooth outline of a broadleaf crown. Each
  // transparent tile is cut out in depth, so opposite sides can cross cleanly.
  const leavesMap=new T.Texture();leavesMap.colorSpace=T.SRGBColorSpace;leavesMap.anisotropy=4;
  const foliageReady=new T.ImageLoader().loadAsync("assets/architecture/"+stage.id+".webp").then(image=>{
    leavesMap.image=image;leavesMap.needsUpdate=true;
  });
  geometry.twig=new T.PlaneGeometry(1,1);
  const batches=new Map(), obj=new T.Object3D();
  function put(shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.set(rx,ry,rz);obj.updateMatrix();
    if(!batches.has(shape)) batches.set(shape,[]);
    batches.get(shape).push([obj.matrix.clone(),color,owner]);
  }
  // Tiled brush marks supply fine grass and sand grain between the terrain vertices.
  const tile=document.createElement("canvas");tile.width=tile.height=512;
  const paint=tile.getContext("2d");paint.fillStyle="#f5f3dd";paint.fillRect(0,0,512,512);
  for(let i=0;i<11700;i++) {
    const x=random()*512,y=random()*512;
    paint.strokeStyle=i%3?"rgba(104,109,64,.23)":"rgba(255,255,242,.82)";
    paint.lineWidth=.55+random()*1.5;
    paint.beginPath();paint.moveTo(x,y);paint.quadraticCurveTo(x+1.4,y-.7,x+1.9+random()*2,y-1-random()*2.6);paint.stroke();
  }
  const texture=new T.CanvasTexture(tile);texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.repeat.set(13,13);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  const path=z=>Math.sin(z*.065)*3;
  const ground=new T.PlaneGeometry(2*r+12,2*r+12,140,140).rotateX(-Math.PI/2);
  const v=ground.attributes.position, colors=[],grass=new T.Color(),shade=new T.Color();
  for(let i=0;i<v.count;i++) {
    const x=v.getX(i),z=v.getZ(i),y=meadowHeight(x,z);
    v.setY(i,y);
    const track=Math.min(Math.abs(z-path(x)),Math.abs(x+z*.65+8)*1.3)+.24*Math.sin(x*1.9+z*.84)+.20*Math.cos(x*.9-z*1.4);
    const patch=(Math.sin(x*.54+z*.31)+Math.sin(z*.63-x*.17))*.08+.48+.19*random();
    grass.setHex(0x75a94f).lerp(shade.setHex(0xb6cd6a),patch);
    grass.lerp(shade.setHex(0xd5ba88),T.MathUtils.clamp((2.25-track)*1.25+random()*.23,0,1));
    colors.push(grass.r,grass.g,grass.b);
  }
  ground.setAttribute("color",new T.Float32BufferAttribute(colors,3));ground.computeVertexNormals();
  const lawn=new T.Mesh(ground,new T.MeshLambertMaterial({vertexColors:true,map:texture}));lawn.receiveShadow=true;env.add(lawn);
  // Join the meadow edge to a weathered bank. The battle rim ends at r,
  // leaving the shoreline entirely outside the collision surface.
  const bankVerts=[],bankColors=[], bankIndices=[];
  for(let i=0;i<=200;i++){
    const a=i*Math.PI/100,c=Math.cos(a),sn=Math.sin(a),edge=(r+6)/Math.max(Math.abs(c),Math.abs(sn));
    const x=c*edge,z=sn*edge,variation=2.1*Math.sin(a*17)+1.2*Math.sin(a*31);
    for(const [offset,y,color] of [[0,meadowHeight(x,z),0x91ad62],[2.8+variation*.30,-.19,0xada877],[5.1+variation*.56,-.68,0xbeb796],[7.3+variation,-1.4,0xacae8d]]){
      bankVerts.push(x+c*offset,y,z+sn*offset);const tint=new T.Color(color);bankColors.push(tint.r,tint.g,tint.b);
    }
    if(i)for(let j=0;j<3;j++){const k=i*4+j;bankIndices.push(k-4,k-3,k,k,k-3,k+1);}
  }
  const bank=new T.BufferGeometry();bank.setAttribute("position",new T.Float32BufferAttribute(bankVerts,3));
  bank.setAttribute("color",new T.Float32BufferAttribute(bankColors,3));bank.setIndex(bankIndices);bank.computeVertexNormals();
  env.add(new T.Mesh(bank,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})));
  for(const [index,[x,z,w,d,h,type]] of stage.cover.entries()) {
    owner=view.cameraWalls[index];
    if(type==="garden") {
      const base=meadowHeight(x,z);
      put("drum",0x766047,x,(h+base)/2,z,w*.47,h-base,d*.47);
      for(let j=0;j<6;j++){
        const a=j*2.4, dx=Math.cos(a),dz=Math.sin(a),top=h+1.0+j*.29;
        put("drum",0x816b4c,x+dx*.83,h-.30,z+dz*.83,.19,2.7,.19,.63*dx,0,-.63*dz);
        for(let k=0;k<4;k++){
          const radius=1.48+random()*.64,xx=x+dx*(1.3+k*.25)+(random()-.5)*1.4,zz=z+dz*1.8+(random()-.5)*2;
          put("leaves",[0x668e43,0x7ba54a,0x96b856,0xa8c568][k],xx,top+(k-1)*.48,zz,radius*.82,radius*.53,radius*.68,0,a,.18);
          for(let spray=0;spray<4;spray++){
            const yaw=spray*1.57+a;
            put("twig",k<2?0xb1c28b:0xe9edbb,xx+Math.sin(yaw)*radius*.53,top+(k-1)*.48+.16,zz+Math.cos(yaw)*radius*.53,
              radius*1.91,radius*1.80,1,-.22,yaw,(spray%2-.5)*.52);
          }
        }
      }
      continue;
    }
    // Broad horizontal lips coincide with the collision top even on the hillside.
    const rim=[[-.5,-.30],[-.29,-.49],[.11,-.50],[.38,-.47],[.50,-.24],[.48,.21],
      [.33,.47],[.04,.49],[-.29,.46],[-.49,.28]];
    const verts=[], facets=[];
    const ring=(y,scale,jag)=>rim.map(([px,pz],i)=>[
      px*scale+Math.sin(i*4+index)*jag,y+Math.cos(i*2+index)*jag,pz*scale+Math.cos(i*5)*jag]);
    const low=ring(-.50,1,.032),waist=ring(.13,.98,.068),top=ring(.49,.93,.012);
    function face(a,b,c,tint){
      verts.push(...a,...b,...c);
      for(let j=0;j<3;j++)facets.push(...tint);
    }
    for(const [i] of rim.entries()){
      const j=(i+1)%rim.length,t=.73+.18*Math.sin(i*3.1);
      const shadow=[t*.95,t,t*.96],sunlit=[.95,.93,.85];
      face(low[i],waist[i],waist[j],shadow);face(low[i],waist[j],low[j],shadow);
      face(waist[i],top[i],top[j],sunlit);face(waist[i],top[j],waist[j],[.87,.85,.78]);
      face(top[i],[0,.50,0],top[j],[.67,.80,.43]);
    }
    const ledge=new T.BufferGeometry();
    ledge.setAttribute("position",new T.Float32BufferAttribute(verts,3));
    ledge.setAttribute("color",new T.Float32BufferAttribute(facets,3));ledge.computeVertexNormals();
    const shape="ledge"+index;geometry[shape]=ledge;
    put(shape,0xb6b39c,x,h*.50,z,w,h,d);
    for(let i=0;i<9;i++){
      const t=random()-.5,side=i%2?-1:1,size=.20+random()*.50;
      const xx=x+t*w,zz=z+side*d*.50;
      put("stone",i%3?0x9b9f8b:0xafb2a0,xx,meadowHeight(xx,zz)+size*.13,zz,size*1.65,size*.75,size*1.15,0,random()*3);
    }
  }
  owner=null;
  for(let i=0;i<6200;i++) {
    const x=(random()-.5)*101,z=(random()-.5)*101;
    if(Math.min(Math.abs(z-path(x)),Math.abs(x+z*.65+8)*1.3)<2.6) continue;
    const y=meadowHeight(x,z),h=.09+random()*.19;
    put("petal",random()>.45?0xb5ce6e:0x76a954,x,y+h*.39,z,.038,h*.62,.018,0,random()*3,-.28);
    if(i%11===0)put("petal",i%3?0xffecc0:0x86c8e9,x+.04,y+h,z,.093,.063,.088);
  }
  for(let i=0;i<290;i++){
    const a=random()*96-48,z=path(a)+(random()-.5)*4.5,sz=.05+random()*.12;
    put("stone",i%2?0xbeae8a:0xddd1a4,a,meadowHeight(a,z)+.015,z,sz,.025,sz*.64,0,random()*3);
  }
  // A dotted edge is visible in the turf before the player reaches the boundary.
  for(let i=-r;i<=r;i+=2) for(const sign of [-1,1]) {
    put("stone",0xcbd6a3,i,.07,sign*r,.37,.12,.21);put("stone",0xcbd6a3,sign*r,.07,i,.21,.12,.37);
  }
  const waterPaint=document.createElement("canvas");waterPaint.width=waterPaint.height=512;
  const waves=waterPaint.getContext("2d");waves.fillStyle="#69acb8";waves.fillRect(0,0,512,512);
  for(let i=0;i<1700;i++){
    const x=random()*512,y=random()*512,width=2+random()**2*40;
    waves.strokeStyle=i%4?"rgba(177,224,218,.39)":"rgba(58,137,158,.35)";
    waves.lineWidth=.5+random()*.8;waves.beginPath();waves.moveTo(x,y);
    waves.bezierCurveTo(x+width*.27,y+1.4,x+width*.62,y-1.6,x+width,y+.3);waves.stroke();
  }
  const lakeTexture=new T.CanvasTexture(waterPaint);lakeTexture.wrapS=lakeTexture.wrapT=T.RepeatWrapping;
  lakeTexture.repeat.set(29,29);lakeTexture.colorSpace=T.SRGBColorSpace;lakeTexture.anisotropy=4;
  const water=new T.Mesh(new T.CircleGeometry(340,128).rotateX(-Math.PI/2),new T.MeshLambertMaterial({map:lakeTexture}));
  water.position.y=-1.1;env.add(water);
  env.userData.animate=frame=>{lakeTexture.offset.x=(frame%18000)/18000;};
  // Ring of grassy outcrops, open towards Cider Lake on the east.
  function tree(x,y,z,h) {
    put("drum",0x795d43,x,y+h*.24,z,h*.065,h*.54,h*.065);
    for(let i=0;i<3;i++) put("grove",[0x567e4f,0x78a558,0x90af63][i],x+(random()-.5)*h*.29,
      y+h*(.49+.13*i),z+(random()-.5)*h*.28,h*(.39-.066*i),h*.32,h*(.37-.04*i),0,random()*3,.12);
  }
  for(let i=0;i<155;i++) {
    const a=random()*Math.PI*2;if(Math.cos(a)>.54) continue;
    const range=(57+random()*58)/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
    const x=Math.cos(a)*range,z=Math.sin(a)*range, h=4+random()*12;
    put("hill",0x819861,x,-3.4,z,15,h*.90,18,0,a);tree(x,h*.90-3.5,z,4+random()*5);
  }
  for(let i=0;i<32;i++) {
    const a=random()*Math.PI*2,dist=51/Math.max(Math.abs(Math.sin(a)),Math.abs(Math.cos(a)));
    if(Math.cos(a)<.55) tree(dist*Math.cos(a),0,dist*Math.sin(a),3.8+random()*4.4);
  }
  const cz=2, wall=0xc5bdab;
  // Entry portal sits just ahead of the baked city wall, at the deck height.
  const portal=new T.Shape();portal.moveTo(-2.65,0);portal.lineTo(-2.65,5.7);
  portal.lineTo(2.65,5.7);portal.lineTo(2.65,0);portal.lineTo(1.65,0);portal.lineTo(1.65,2.3);
  portal.quadraticCurveTo(1.61,3.86,0,4.66);portal.quadraticCurveTo(-1.61,3.86,-1.65,2.3);
  portal.lineTo(-1.65,0);portal.closePath();
  geometry.portal=new T.ExtrudeGeometry(portal,{depth:1.25,bevelEnabled:false});
  put("portal",0xb0b2a7,74.0,2.1,cz,1,1,1,0,-Math.PI/2);
  const door=new T.Shape();door.moveTo(-1.65,0);door.lineTo(1.65,0);door.lineTo(1.65,2.3);
  door.quadraticCurveTo(1.61,3.86,0,4.66);door.quadraticCurveTo(-1.61,3.86,-1.65,2.3);door.closePath();
  geometry.gate=new T.ShapeGeometry(door);put("gate",0x4e4e4a,74.12,2.13,cz,1,1,1,0,-Math.PI/2);
  for(const dz of [-3,3]){
    put("box",0xb4b5a7,73.8,4.72,cz+dz,2.1,7.03,1.65);
    put("box",0xaca699,73.8,8.22,cz+dz,2.28,.31,1.89);
    put("box",0x647e93,72.70,5.88,cz+dz,.08,2.40,.71);
    put("box",0xd7c9a2,72.61,6.86,cz+dz,.08,.12,.89);
  }
  for(let i=-2;i<=2;i++)put("box",0xb1afa0,73.50,8.13,cz+i*.96,1.49,.80,.56);
  // Half-timber mills with four latticed canvas sails above the roofline.
  const mills=[];
  for(const [mx,my,mz,scale] of [[105,2.7,-15,.83],[117,4.1,19,1.0]]){
    const h=11.1*scale;
    put("drum",0xd1bb94,mx,my+h*.47,mz,2.22*scale,h,2.22*scale);
    put("spire",0x985048,mx,my+h*1.03,mz,2.73*scale,3.3*scale,2.73*scale);
    for(const level of [.39,.72,.89])put("drum",0x82725f,mx,my+h*level,mz,2.36*scale,.19*scale,2.36*scale);
    const hub=new T.Group();hub.position.set(mx-2.23*scale,my+h*.74,mz);hub.scale.setScalar(scale);
    const ribs=[],canvas=[];
    const beam=(slots,y,z,w,h,a)=>{obj.position.set(-.05,y,z);obj.rotation.set(a,0,0);obj.scale.set(.14,h,w);obj.updateMatrix();slots.push(obj.matrix.clone());};
    for(let k=0;k<4;k++){
      const a=k*Math.PI/2+.37;
      const vane=(slots,r,side,w,h)=>beam(slots,r*Math.cos(a)-side*Math.sin(a),r*Math.sin(a)+side*Math.cos(a),w,h,a);
      vane(ribs,2.4,0,.16,4.8);vane(canvas,3.16,.40,.76,2.81);
      vane(ribs,3.11,.83,.075,2.97);
      for(let j=0;j<6;j++)vane(ribs,1.76+j*.52,.41,.90,.066);
    }
    for(const [parts,c] of [[canvas,0xf0e2bc],[ribs,0x7d624c]]){
      const layer=new T.InstancedMesh(geometry.box,new T.MeshLambertMaterial({color:c}),parts.length);
      parts.forEach((matrix,i)=>layer.setMatrixAt(i,matrix));if(parts===ribs)layer.position.x=-.1;
      hub.add(layer);
    }
    env.add(hub);mills.push(hub);
  }
  const waterMotion=env.userData.animate;
  env.userData.animate=frame=>{waterMotion(frame);mills.forEach((mill,i)=>{mill.rotation.x=frame*(i?.0021:.0027);});};

  // Stone arches beneath the causeway.
  const arch=new T.Shape();arch.moveTo(-3.36,0);arch.lineTo(-3.36,3.25);
  arch.lineTo(3.36,3.25);arch.lineTo(3.36,0);arch.lineTo(2.6,0);
  arch.absellipse(0,0,2.6,2.55,0,Math.PI,false,0);arch.closePath();
  geometry.arch=new T.ExtrudeGeometry(arch,{depth:1,bevelEnabled:false,curveSegments:9}).translate(0,0,-.5);
  // Smoothly lead the path up to deck height on the scenic side of the rim.
  const ramp=new T.Shape();ramp.moveTo(48,-.4);ramp.lineTo(55.0,-.4);
  ramp.lineTo(55.0,2.28);ramp.lineTo(48,.015);ramp.closePath();
  geometry.ramp=new T.ExtrudeGeometry(ramp,{depth:3.8,bevelEnabled:false});
  put("ramp",0xbfb08e,0,0,cz-1.9,1,1,1);
  for(let i=0;i<3;i++){
    const x=58.3+i*6.7;put("arch",0xc9be9e,x,-1.15,cz,1,1,3.7);put("box",wall,x,2.18,cz,6.68,.22,3.8);
    put("box",0xb7ae96,x-3,.1,cz,1.0,2.6,3.7);
    for(const side of [-1,1]){
      put("box",wall,x,2.60,cz+side*1.8,6.68,.67,.20);
      put("box",0xd2cabb,x,2.99,cz+side*1.8,6.68,.13,.32);
    }
  }
  for(const [key,items] of batches) {
    const material=key==="twig"
      ? new T.MeshBasicMaterial({map:leavesMap,alphaTest:.40,side:T.DoubleSide})
      : new T.MeshLambertMaterial({flatShading:key!=="leaves" && key!=="grove" && key!=="hill",vertexColors:!!geometry[key].attributes.color});
    const mesh=new T.InstancedMesh(geometry[key],material,items.length);
    items.forEach(([mat,color],i)=>{mesh.setMatrixAt(i,mat);mesh.setColorAt(i,new T.Color(color));});
    registerWallBatch(mesh,items.map(item=>item[2]));
    mesh.receiveShadow=true;mesh.castShadow=key!=="petal";env.add(mesh);
  }
  return Promise.all([ready,foliageReady]);
}
