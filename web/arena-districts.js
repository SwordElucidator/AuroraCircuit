import { crossingPosts } from "./arena-structures.js";
import { setWaterSky, waterSkyShader } from "./water-reflection.js";
import * as T from "three";

const TAU = Math.PI * 2;

export function paintDistrictDeck(g, s, id, rng) {
  const wind = id === "cloud_harvest", r = s.radius;
  const slab = wind ? 7.5 : 5.5;
  g.fillStyle = wind ? "#aebbb6" : "#576779";
  g.fillRect(-r, -r, 2*r, 2*r);
  // Each slab has aggregate variation, a single expansion joint and a weathered edge.
  for (let z = -r; z < r; z += slab) {
    for (let x = -r; x < r; x += slab) {
      const v = rng();
      g.fillStyle = v < .5 ? 'rgba(26,48,63,'+(.025+v*.12)+')' : 'rgba(238,231,208,'+(v*.075)+')';
      g.fillRect(x,z,slab,slab);
      g.strokeStyle = wind ? "#879992" : "#415161";
      g.lineWidth = .055;
      g.strokeRect(x,z,slab,slab);
    }
  }
  if (wind) {
    // A central landing strip with thresholds, paired shoulders and offset taxiways.
    g.fillStyle = "#637b80";
    g.fillRect(-r,-5.6,2*r,11.2);
    g.fillStyle = "#4c666e";
    g.fillRect(-r,-6.6,2*r,.65); g.fillRect(-r,5.95,2*r,.65);
    for (const sign of [-1,1]) {
      g.fillStyle="#e0d6a4"; g.fillRect(-r,sign*5.3,2*r,.16);
      for(let i=0;i<7;i++) {g.fillStyle="#e0e4d7"; g.fillRect(sign*r*.69-3,-4.55+i*1.37,6,.58);}
      g.strokeStyle="#d49c53";g.lineWidth=.28;g.beginPath();g.moveTo(sign*8,0);
      g.bezierCurveTo(sign*22,0,sign*24,sign*15,sign*38,sign*15);g.lineTo(sign*r,sign*15);g.stroke();
      g.save();g.translate(sign*r*.55,0);g.rotate(sign*Math.PI/2);
      g.font="bold 2.5px sans-serif";g.textAlign="center";g.fillStyle="#e7e8d9";g.fillText(sign>0?"09":"27",0,.8);g.restore();
    }
    for(let x=-r+5;x<r;x+=6){g.fillStyle="#dadfd6";g.fillRect(x,-.11,2.4,.22);}
  } else {
    // Recessed rails run through both ends of the cargo yard; flush paint never flickers.
    for (const lane of [-17,17]) {
      g.fillStyle="#404e60";g.fillRect(-r,lane-2.1,2*r,4.2);
      for(let x=-r;x<r;x+=1.75){g.fillStyle="#354353";g.fillRect(x,lane-1.3,.23,2.6);}
      for(const offset of [-.96,.96]) {
        g.fillStyle="#223340";g.fillRect(-r,lane+offset-.12,2*r,.33);
        g.fillStyle="#9ba4a2";g.fillRect(-r,lane+offset,2*r,.11);
      }
    }
    for(const sign of [-1,1]) {
      g.strokeStyle="#c39a57";g.lineWidth=.19;
      g.strokeRect(-r*.65,sign*5-2.6,r*1.3,5.2);
      g.fillStyle="#b8b9a1";g.font="bold 1.9px sans-serif";
      g.fillText("QUAY  04",sign*r*.43-4,sign*9);
    }
  }
  // Contact dirt stays immediately around construction footprints. Cast shadows come from the light.
  for(const [x,z,w,d] of s.cover) {
    for(let i=4;i>=1;i--) {
      g.fillStyle= wind ? "rgba(59,66,53,.047)" : "rgba(20,28,35,.07)";
      g.fillRect(x-w/2-i*.13,z-d/2-i*.13,w+i*.26,d+i*.26);
    }
    g.lineWidth=.12;g.strokeStyle=wind?"#c0854f":"#d7a656";
    g.strokeRect(x-w/2-.55,z-d/2-.55,w+1.1,d+1.1);
  }
  for (let i=0;i<21000;i++) {
    const x=(rng()-.5)*2*r, z=(rng()-.5)*2*r;
    g.fillStyle=i%2?"rgba(244,237,214,.085)":"rgba(22,30,39,.085)";
    g.fillRect(x,z,rng()*.24+.025,.04+rng()*.055);
  }
  g.strokeStyle=wind?"#d3994f":"#eac171";g.lineWidth=.39;g.setLineDash([1.8,.44]);
  g.beginPath();g.arc(0,0,r-1.35,0,TAU);g.stroke();g.setLineDash([]);
}

// Painted corrugations, louvres and inspection plates occupy the box faces, not overlapping decals.
export function serviceSkin(wind) {
  const c=document.createElement("canvas");c.width=768;c.height=384;
  const g=c.getContext("2d");g.fillStyle=wind?"#e8e6d9":"#dcdfdf";g.fillRect(0,0,c.width,c.height);
  if(wind) {
    g.fillStyle="#65797c";g.fillRect(0,65,768,107);
    for(let i=0;i<12;i++){
      g.fillStyle="#35515b";g.fillRect(i*64+5,72,54,82);
      g.fillStyle="#8ca8a7";g.fillRect(i*64+7,73,49,10);
    }
    g.fillStyle="#8a928d";g.fillRect(0,198,768,5);
    g.fillStyle="#66736f";g.fillRect(38,222,174,127);
    for(let y=229;y<346;y+=16){g.fillStyle="#adb6aa";g.fillRect(44,y,160,6);}
    g.strokeStyle="#87928c";g.lineWidth=3;g.strokeRect(252,216,161,142);
    g.fillStyle="#6d7979";g.fillRect(386,269,8,26);
    g.font="bold 48px sans-serif";g.fillStyle="#596b6b";g.fillText("W / 03",490,279);
  } else {
    for(let x=0;x<768;x+=39){
      const f=g.createLinearGradient(x,0,x+39,0);f.addColorStop(0,"#c7cacc");f.addColorStop(.19,"#919aa2");f.addColorStop(.36,"#b2b9be");f.addColorStop(.48,"#e6e6e2");f.addColorStop(.9,"#dbdddc");f.addColorStop(1,"#b5bdc1");
      g.fillStyle=f;g.fillRect(x,0,39,384);
    }
    g.fillStyle="#f6f1de";g.fillRect(36,62,203,57);
    g.fillStyle="#33495b";g.font="bold 31px monospace";g.fillText("PD / 04",44,103);
    for(let i=0;i<3;i++){g.fillStyle="#e4d8a0";g.fillRect(590+i*39,281,27,17);}
  }
  for(const y of [10,365]){g.fillStyle="#9a9e9d";g.fillRect(0,y,768,5);}
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return map;
}

export function districtCover(k, id, entry, index) {
  const {put,box}=k, [x,z,w,d,h,kind]=entry, wind=id==="cloud_harvest";
  if (!wind && index<2) {
    const side=Math.sign(-z), Z=z+side*(d/2+.03);
    k.box("#334a58",x,h-.25,Z,1.55,.34,.13);
    k.put("lamp","#ffd285",x,h-.3,Z+side*.086,1.32,.18,.055);
  }
  if (kind === "garden") {
    // The planted windbreak sits on a solid plinth. Only soft groundcover rises above it.
    put("box","#a59e89",x,h*.45,z,w,h*.9,d);
    put("box","#93a66e",x,h*.93,z,w,h*.14,d);
    for (let i=0;i<38;i++) {
      const X=x+Math.sin(i*51.63+1)*w*.41, Z=z+Math.sin(i*17.27)*d*.40;
      const scale=.16+.16*(.5+.5*Math.cos(i*3.8));
      put("facet",i%3===0?"#a9bd76":"#779569",X,h+.05,Z,scale*1.4,scale*.68,scale);
      if (i%3===0) put("facet","#e7d396",X+.06,h+scale*.63,Z,.07,.07,.07);
    }
    return;
  }
  const station=kind==="station", terrace=kind==="terrace";
  const tint=wind ? (terrace?"#889d95":station?"#e7e2cd":"#b4cdca")
    : ["#b66647","#658595","#578987","#ad845b"][Math.floor(index/2)%4];
  const frame=wind?"#506a6b":"#34475a", trim=wind?"#df9e4e":"#dbac69";
  const sole=Math.min(h*.19,.32),cap=Math.min(.14,h*.15);
  put("box",frame,x,sole/2,z,w,sole,d);
  put(terrace ? "box" : "panel",tint,x,(sole+h-cap)/2,z,w,h-cap-sole,d);
  if(terrace) {
    for(const edge of [-1,1]) {
      box(trim,x,h*.64,z+edge*d*.5,w*.96,.13,.07);
      if(!wind) for(let i=-2;i<=2;i++)
        box(frame,x+i*w*.185,h*.41,z+edge*d*.5,.24,h*.64,.12);
    }
  }
  put("box",wind?"#c4cfc1":"#83959e",x,h-cap/2,z,w+.024,cap,d+.024);
  for(const side of [-1,1]){
    for(const end of [-1,1]) {
      box(frame,x+side*(w/2-.11),(h-cap)*.5,z+end*(d/2-.1),.29,h-cap,.30);
      box(trim,x+side*(w/2-.11),h*.81,z+end*(d/2-.1),.35,.14,.36);
    }
    if(station){
      box(frame,x,h*.68,z+side*d/2,w*.75,.15,.20);
      put("lamp",wind?"#e8dbad":"#ffcb85",x+w*.27,h*.61,z+side*(d/2+.045),.58,.13,.11);
    }
  }
  // Roof seams are inset in plan and thin enough to step across.
  for(const side of [-1,1])
    box(frame,x+side*w*.415,h+.032,z,.12,.064,d*.83);
}

export function localFrame(k, x, z, yaw) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const point=(u,y,v)=>[x+c*u+s*v,y,z-s*u+c*v];
  return {
    box:(color,u,y,v,w,h,d)=>k.box(color,...point(u,y,v),w,h,d,0,yaw),
    piece:(shape,color,u,y,v,w,h,d)=>k.put(shape,color,...point(u,y,v),w,h,d,0,yaw),
    bar:(color,a,b,width)=>k.spar(color,...point(...a),...point(...b),width),
    point,
  };
}

// A layered rock section makes the station read as an installation built on a high ridge.
function bluffGeometry() {
  const pos=[],colors=[], temp=new T.Color(), count=17;
  const rings=[[-1,.57,"#62678b"],[-.6,.83,"#737895"],[-.22,1,"#ada7a2"],[-.09,1.01,"#bec0ae"],[0,.94,"#a8ba99"]];
  function vertex(i,j) {
    const [y,r]=rings[j],a=(i%count)*TAU/count;
    const edge=r*(1+.087*Math.sin(3*a+.9)+.055*Math.cos(7*a+.31*j));
    return [Math.cos(a)*edge,y+(j===4?0:.027*Math.sin(4*a+j)),Math.sin(a)*edge];
  }
  function tri(a,b,c,color,shade){
    pos.push(...a,...b,...c);temp.set(color).multiplyScalar(shade);
    for(let i=0;i<3;i++)colors.push(temp.r,temp.g,temp.b);
  }
  for(let i=0;i<count;i++){
    for(let j=0;j<rings.length-1;j++){
      const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
      const shade=.95+.05*Math.cos(3*i+j);
      tri(a,c,b,rings[j][2],shade);tri(b,c,d,rings[j][2],shade*.98);
    }
    tri([0,0,0],vertex(i+1,4),vertex(i,4),rings[4][2],1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  return geo;
}

function turbineBlade() {
  // A thick tapered airfoil with a swept tip; the safety stripe rotates with the blade.
  const pos=[],colors=[],indices=[];
  const sections=[[.25,.14,0],[.87,.26,.02],[2.1,.55,.05],[4.8,.47,.27],[6.9,.31,.53],[7.25,.28,.59],[8.6,.095,.83]];
  for(const [y,width,sweep] of sections){
    for(const [u,v] of [[-1,0],[0,.44],[1,0],[0,-.32]]){
      pos.push(sweep+u*width,y,v*width);const tint=new T.Color(y>=7.25?"#f4ad59":y>=6.9?"#467b8b":u<0?"#9ebdcc":"#fff5d9");colors.push(tint.r,tint.g,tint.b);
    }
  }
  for(let j=0;j<sections.length-1;j++)for(let i=0;i<4;i++){
    const a=j*4+i,b=j*4+(i+1)%4;indices.push(a,a+4,b,b,a+4,b+4);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();return g;
}

function windFarm(view,k,r) {
  const {box,put,geos}=k;
  geos.bluff=bluffGeometry();
  const turbines=[];
  for(const [i,a] of [.04,.53,1.38,2.53,3.22,4.16,5.01,5.65].entries()){
    const rr=r+(i%3)*7+15,x=Math.cos(a)*rr,z=Math.sin(a)*rr;
    const h=[24,16,21,29][i%4],yaw=a+.79;
    put("bluff","#ffffff",x,-1.8,z,12+i%3,18+(i%3)*5,11,0,-a);
    put("drum","#677d7d",x,-1.4,z,2.15,.9,2.15);
    put("taper","#d6e0d8",x,h*.5-1.2,z,1.05,h,1.05);
    put("drum","#c68b50",x,2.1,z,.98,.42,.98);
    const site=localFrame(k,x,z,yaw);
    site.piece("casing","#eae5d4",0,h-1.2,0,1.7,1.45,3.5);
    site.piece("facet","#b8bdb2",0,h-1.2,1.86,.65,.65,.87);
    site.piece("lamp","#ff5149",0,h-.35,0,.27,.20,.28);
    turbines.push({position:new T.Vector3(...site.point(0,h-1.2,1.72)),yaw,phase:i*.91,scale:h/23});
    // Substations and access bridges, each completely outside the playable rim.
    site.box("#657e80",-4,-.6,1,4.8,2.4,5.3);
    site.box("#d0d4be",-4,.71,1,5.1,.24,5.6);
  }
  const blades=new T.InstancedMesh(turbineBlade(),new T.MeshStandardMaterial({vertexColors:true,roughness:.27,metalness:.28,envMapIntensity:2.3,side:T.DoubleSide}),turbines.length*3);
  blades.castShadow=blades.receiveShadow=true;blades.frustumCulled=false;
  blades.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const m=new T.Matrix4(),spin=new T.Matrix4(),scale=new T.Vector3();
  view.environment.userData.animate=frame=>{
    turbines.forEach((rotor,i)=>{
      for(let j=0;j<3;j++){
        m.makeRotationY(rotor.yaw).multiply(spin.makeRotationZ(rotor.phase+j*TAU/3+frame*.009));
        m.scale(scale.setScalar(rotor.scale)).setPosition(rotor.position);blades.setMatrixAt(i*3+j,m);
      }
    });
    blades.instanceMatrix.needsUpdate=true;
  };
  view.environment.userData.animate(0);view.environment.add(blades);
  put("bluff","#ffffff",0,-1.45,0,r+1,28,r+1);
  // Control tower at the east approach, a lower maintenance hangar at the west.
  for(const [x,z,yaw] of [[r+12,-21,.36],[-r-12,18,2.8]]){
    const f=localFrame(k,x,z,yaw);
    put("bluff","#ffffff",x,-1.8,z,14,21,12,0,-yaw);
    f.box("#d5d9c7",0,2.6,0,13,8,8);f.box("#687f83",0,4.6,0,13.3,1.5,8.2);
    f.box("#dee2ce",0,6.9,0,14,.55,9);
    f.box("#80959a",3,10,0,4.2,6.1,4);f.box("#426373",3,13.8,0,6.5,2.1,5.6);
    f.box("#ece5cf",3,15.1,0,7.4,.45,6.4);
    f.bar("#b2b9ad",[3,15.3,0],[3,19.6,0],.17);f.piece("lamp","#f5bc6e",3,19.7,0,.23,.22,.23);
  }
  // Sheltered alpine ridges give the service road a green horizon between the turbines.
  for (const [a,width] of [[.29,14],[1.76,21],[2.88,14],[3.7,17],[4.68,15],[5.92,19]]) {
    const x=Math.cos(a)*(r+22),z=Math.sin(a)*(r+22);
    put("bluff","#efedce",x,-1.7,z,width,19,width*.69,0,-a);
    for (let i=-3;i<=3;i++) {
      const X=x+Math.cos(a+1.57)*i*width*.16,Z=z+Math.sin(a+1.57)*i*width*.16;
      const h=3.2+Math.cos(i*2.1+a)*1.3;
      put("drum","#71665a",X,-1.7+h*.24,Z,.18,h*.5,.18);
      put("cone","#64856e",X,-1.7+h*.5,Z,h*.31,h*.70,h*.29);
      put("cone","#79967b",X+.08,-1.7+h*.76,Z,h*.24,h*.63,h*.21);
    }
  }
  // Recessed approach lights stay flush enough for a dash across the runway shoulder.
  for (let x=-r+8;x<r-5;x+=6) for (const side of [-1,1]) {
    const z=side*6.18;
    if(!k.groundClear(x,z,.67,.33)) continue;
    box("#4e6669",x,.026,z,.67,.052,.33);
    put("lamp","#ebedd4",x,.062,z,.40,.021,.15);
  }
  for(let i=0;i<32;i++){
    const a=TAU*i/32,x=(r+.4)*Math.cos(a),z=(r+.4)*Math.sin(a);
    box("#5c777c",x,-1.1,z,1.3,2.1,.9,0,-a);
    put("lamp","#a7dbd9",x,-.45,z,1.32,.16,.92,0,-a);
  }
}

function dockCrane(k,x,z,yaw) {
  const f=localFrame(k,x,z,yaw),steel="#bd7856",shadow="#48586b",rail="#d19969";
  for(const u of [-7.3,7.3]){
    for(const v of [-4.1,4.1]){
      f.box(shadow,u,-.2,v,2.4,2.5,2.1);
      f.bar(steel,[u,1,v],[u*.77,18,v*.63],.87);
    }
    f.bar(steel,[u,3,-3.9],[u*.8,13,2.9],.45);
    f.bar(steel,[u,3,3.9],[u*.8,13,-2.9],.45);
  }
  for(const v of [-2.6,2.6]){
    f.box(shadow,4,18,v,32,.72,.76);f.box(rail,4,20.2,v,32,.38,.39);
    for(let i=-12;i<19;i+=3.8)f.bar(steel,[i,18.2,v],[i+3.6,20.1,v],.28);
  }
  f.box(steel,4,19.8,0,31,.26,4.9);f.box(shadow,10,17,0,4.5,1.3,4.5);
  f.box("#b8b9b0",-7,19,0,4.2,4.5,5.8);f.box("#446577",-7,19.4,0,4.36,1.62,5.95);
  for(const v of [-1.12,1.12])f.bar("#3a4a59",[10,16.55,v],[10,7,v],.13);
  f.box(rail,10,6.95,0,5.1,.48,2.9);f.piece("panel","#b0654f",10,5.5,0,5,2.45,2.6);
  for(const u of [-6,13])f.piece("lamp","#ffd190",u,17.55,-2.65,1.8,.26,.5);
}

function shipHull() {
  const sections=[[-1,.08],[-.83,.77],[-.63,1],[.64,1],[.9,.68],[1,.02]];
  const p=[],cs=[],ink=new T.Color();
  function face(a,b,c,d,tint){p.push(...a,...b,...c,...a,...c,...d);ink.set(tint);for(let i=0;i<6;i++)cs.push(ink.r,ink.g,ink.b);}
  for(let i=0;i<sections.length-1;i++){
    const [x,w]=sections[i],[X,W]=sections[i+1];
    for(const s of [-1,1]){
      face([x,.1,s*w],[X,.1,s*W],[X,-.5,s*W*.89],[x,-.5,s*w*.89],"#31465c");
      face([x,-.5,s*w*.89],[X,-.5,s*W*.89],[X,-1,s*W*.68],[x,-1,s*w*.68],"#a76756");
    }
    face([x,.1,-w],[x,.1,w],[X,.1,W],[X,.1,-W],"#79818b");
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setAttribute("color",new T.Float32BufferAttribute(cs,3));g.computeVertexNormals();return g;
}

function polarHarbor(view,k,r,stage) {
  k.geos.hull=shipHull();
  // A working quay on one shore, a moored freighter on the other.
  const ship=localFrame(k,r+30,7,Math.PI*.54);
  ship.piece("hull","#ffffff",0,-.5,0,32,5.8,7.4);
  // Forecastle rail, bollards and capstan follow the taper of the raised bow.
  for(const side of [-1,1]){
    const contour=[[13,6.9],[20,6.9],[25.4,5.35],[28.7,4.3],[31.6,.56]];
    for(const [i,[u,v]] of contour.entries()){
      ship.bar("#bdc9c4",[u,.1,side*v],[u,1.04,side*v],.09);
      if(i){const [last,width]=contour[i-1];for(const y of [.63,1.04])
        ship.bar("#c0cec4",[last,y,side*width],[u,y,side*v],.070);}
    }
    ship.piece("drum","#364759",19,.51,side*4.15,.56,.82,.56);
    ship.piece("drum","#bfa57b",19,.96,side*4.15,.67,.13,.67);
    ship.piece("lamp",side<0?"#ffad77":"#86ebd2",25.4,1.10,side*5.35,.28,.16,.28);
  }
  ship.piece("drum","#596874",24,.48,0,1.12,.76,1.12);
  ship.piece("drum","#d5b88a",24,.92,0,.93,.18,.93);
  for(let i=-2;i<=2;i++)for(const row of [-1,1]){
    const tint=["#a97760","#6a8d94","#ac997b","#547386"][(i+3+(row>0?1:0))%4];
    ship.piece("panel",tint,i*6+2,1.12,row*2.15,5.72,2.3,3.8);
    if(Math.abs(i)!==2)ship.piece("panel","#68858c",i*6+2,3.52,row*2.15,5.72,2.3,3.8);
  }
  ship.box("#c2cbc8",-21,3.1,0,7.5,7.2,11);ship.box("#7898a0",-21,6.9,0,9.8,1.55,12.6);
  ship.box("#c5cec8",-21,7.92,0,10.4,.48,13.1);
  ship.piece("lamp","#ffe0a4",-21,6.85,-6.36,7.8,.34,.1);
  ship.piece("drum","#b96750",-24,8.5,1,1.22,5.4,1.22);
  ship.piece("drum","#414d5a",-24,10.98,1,1.24,.58,1.24);
  for(const [x,z,yaw] of [[r+7,-23,1.48],[-7,r+13,.06],[-r-13,13,-1.62],[-12,-r-18,3.05]]){
    const f=localFrame(k,x,z,yaw);
    f.box("#47596c",0,-2.9,0,56,5,19);dockCrane(k,x,z,yaw);
    for(let i=0;i<5;i++)f.piece("panel",i%2?"#738a92":"#a76b4b",-18+6*i,1.2,-6,5.7,3,3.2);
    for (const u of [-22,-14,0,14,22]) {
      f.piece("drum","#263849",u,.09,8.6,.44,.98,.44);
      f.piece("drum","#d49b55",u,.6,8.6,.57,.15,.57);
      f.box("#2e3d49",u,-1.6,9.5,1.1,2.4,.65);
    }
  }
  // A ferry terminal and its lit windows give the edge of the map a human scale.
  for(const a of [-.82,2.47]){
    const x=(r+22)*Math.cos(a),z=(r+22)*Math.sin(a),f=localFrame(k,x,z,-Math.PI/2-a);
    f.box("#687689",0,3,0,27,10,12);f.box("#43576b",0,8.2,0,29,.65,13);
    for(let i=-4;i<=4;i++){
      f.box("#344a61",i*2.75,5.35,6.04,2.28,2.3,.15);
      f.piece("lamp",i%3===0?"#c2deea":"#efbd81",i*2.75,5.45,6.14,1.79,1.42,.12);
    }
  }
  const breakable=new Map(stage.breakableCover);
  for(const [index,row] of stage.cover.slice(0,2).entries()){
    if (breakable.has(index)) continue;
    const [x,z,,d,h]=row;
    const Z=z+Math.sign(-z)*(d/2+.12);
    const lamp=new T.PointLight(0xffc380,52,12,2);
    lamp.position.set(x,h-.48,Z+Math.sign(-z)*.95);view.environment.add(lamp);
  }
}

export function buildDistrict(view,k,id,s) {
  const wind=id==="cloud_harvest";
  k.bridge(()=>{for(const layout of s.crossings)districtCrossing(k,layout,wind);});
  if(wind) windFarm(view,k,s.radius);
  else {
    polarHarbor(view,k,s.radius,s);
    harborWater(view,s.radius);
  }
}

export function districtCrossing(k,layout,wind) {
  const [x,z,w,d,clearance,thick]=layout;
  const ink=wind?"#435f68":"#3c5062",accent=wind?"#daae63":"#cf8c51";
  const top=clearance+thick;
  for(const [X,Z,width] of crossingPosts(wind?"cloud_harvest":"polar_dock",layout)){
    k.solid(X,Z,width,width,0,clearance,()=>{
      k.box(ink,X,clearance*.5,Z,width,clearance,width);
      k.box(accent,X,.63,Z,width+.02,.41,width+.02);
      k.box("#b8b9ac",X,clearance-.27,Z,width+.04,.48,width+.04);
    });
  }
  k.solid(...layout,()=>{
    k.box(ink,x,clearance+thick*.35,z,w,thick*.70,d);
    k.put("box",wind?"#becfce":"#a7adb0",x,top-thick*.15,z,w,thick*.30,d);
    if(wind) {
      for(const side of [-1,1])
        k.box(accent,x,clearance+.38,z+side*(d*.5+.015),w*.98,.13,.07);
      for(let j=-2;j<=2;j++){
        const X=x+j*w*.182;
        k.put("solar","#ffffff",X,top+.025,z,w*.168,.05,d*.79);
        for(const side of [-1,1])
          k.put("lamp","#e1f0ce",X,clearance-.01,z+side*d*.39,.85,.04,.13);
      }
    } else {
      for(const side of [-1,1]){
        k.box(accent,x+side*(w*.5+.02),clearance+.42,z,.12,.68,d);
        for(let j=-3;j<=3;j++)
          k.box(ink,x+side*(w*.5+.09),clearance+.41,z+j*d*.135,.09,.52,.31);
      }
      for(let j=-3;j<=3;j++)k.box("#677d85",x,top+.015,z+j*d*.14,w*.91,.03,.12);
    }
  });
}

export function collectorSkin() {
  const c=document.createElement("canvas");c.width=512;c.height=256;
  const g=c.getContext("2d");g.fillStyle="#365766";g.fillRect(0,0,512,256);
  for(let row=0;row<4;row++)for(let col=0;col<8;col++){
    g.fillStyle=(row+col)%3===0?"#608897":"#547c8c";
    g.fillRect(64*col+2,64*row+2,60,60);
    g.fillStyle="#8dabb0";g.fillRect(64*col+30,64*row+2,2,60);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;return map;
}

function harborWater(view,r) {
  const time={value:0};
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    extensions:{derivatives:true},uniforms:{time,source:{value:view.sun.position.clone().normalize()},radius:{value:r}},
    vertexShader:`varying vec3 world;
      void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`${waterSkyShader}
      varying vec3 world;uniform float time,radius;uniform vec3 source;
      float portLight(vec3 lamp,vec2 p,float ripple){
        float h=max(.2,cameraPosition.y-world.y);
        vec2 center=mix(cameraPosition.xz,lamp.xz,h/(h+max(1.,lamp.y-world.y)));
        vec2 axis=normalize(lamp.xz-cameraPosition.xz+vec2(.0001)),d=p-center;
        float across=dot(d,vec2(-axis.y,axis.x)),along=dot(d,axis);
        return exp(-across*across*.67-along*along*.008)*(.16+.84*smoothstep(-.23,.70,ripple));
      }
      void main(){
        vec2 p=world.xz;vec3 eye=normalize(cameraPosition-world);
        float a=sin(dot(p,vec2(.21,.54))+time)*.075+sin(dot(p,vec2(.62,-.34))-.8*time)*.035;
        float b=sin(dot(p,vec2(.31,1.06))+time*.6)*.075;
        float phase=dot(p,vec2(.23,2.9))+time*1.31+sin(p.x*.65-time*.3);
        float resolved=1./(1.+fwidth(phase)*1.7);
        float smallWave=sin(phase)*resolved;
        vec3 n=normalize(vec3(a+.014*smallWave,1.,b+.060*smallWave));
        float key=pow(max(0.,dot(n,normalize(eye+source))),94.);
        float fres=pow(1.-max(0.,dot(n,eye)),3.);
        vec3 c=mix(vec3(.020,.057,.100),vec3(.108,.173,.243),fres)+vec3(.47,.58,.70)*key;
        c*=mix(vec3(.81,.93,1.07),vec3(.58,.74,.91),smoothstep(radius+4.,radius+53.,length(p)));
        c=mix(c,reflectedSky(eye,n)*vec3(.60,.78,1.06),.14+.40*fres);
        float waves=sin(dot(p,vec2(.4,1.2))+time*.8)+.43*sin(dot(p,vec2(.7,-2.1))-time);
        float lights=portLight(vec3(radius+27.,6.85,28.),p,waves)+portLight(vec3(radius+7.,17.,-23.),p,waves)
          +portLight(vec3(-7.,15.,radius+13.),p,waves)+portLight(vec3(-radius-13.,14.,13.),p,waves);
        float curtain=pow(max(0.,1.-abs(reflect(-eye,n).z+.48*reflect(-eye,n).x+.14)*2.9),3.);
        c+=vec3(.022,.20,.14)*curtain*(.30+.70*fres)*(.66+.34*smallWave);
        c+=vec3(.87,.39,.105)*lights*(.92+.18*smallWave);
        vec2 hull=p-vec2(radius+30.,7.);
        hull=mat2(-.125,.992,-.992,-.125)*hull;
        float keel=length(hull/vec2(31.,6.2))-1.;
        c+=vec3(.15,.22,.24)*(1.-smoothstep(.02,.15,abs(keel+.025*waves)));
        float opacity=1.-smoothstep(radius+35.,radius+105.,length(p));
        gl_FragColor=vec4(c,opacity);
        #include <colorspace_fragment>
      }`,
  });
  setWaterSky(material,view);
  const sea=new T.Mesh(new T.RingGeometry(r-5,r+107,128),material);
  sea.rotation.x=-Math.PI/2;sea.position.y=-4.15;sea.renderOrder=-2;
  view.environment.add(sea);
  view.environment.userData.animate=frame=>{time.value=frame/60;};
}

export function dockRoughness(s) {
  const c=document.createElement("canvas");c.width=c.height=512;const g=c.getContext("2d"),r=s.radius;
  g.fillStyle="#cecece";g.fillRect(0,0,512,512);g.translate(256,256);g.scale(256/r,256/r);
  // Darker areas in this data texture carry clearer grazing reflections on damp asphalt.
  for(let i=0;i<35;i++) {
    g.save();g.translate(Math.sin(i*14.6)*r*.82,Math.cos(i*7.15)*r*.79);
    g.scale(3+(i%4)*2.2,1.1+(i%3)*.76);
    const wash=g.createRadialGradient(0,0,.1,0,0,1);wash.addColorStop(0,"#555555");wash.addColorStop(1,"rgba(100,100,100,0)");
    g.fillStyle=wash;g.fillRect(-1,-1,2,2);g.restore();
  }
  return new T.CanvasTexture(c);
}
