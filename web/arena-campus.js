import { squareRim, squareRimPoint } from "./arena-collision.js";
import { crossingPosts, courtyardTrees } from "./arena-structures.js";
import { weatherFinish } from "./arena-weather.js";
import { setWaterSky, waterSkyShader } from "./water-reflection.js";
// Architecture beyond the playable boundary, and the two walk-through field structures.
import * as T from "three";
import { localFrame } from "./arena-districts.js";
import { campusThemes } from "./arena-campus-surfaces.js";
import { buildFacultyGrounds } from "./arena-faculties.js";

const TAU=Math.PI*2;
export function courtBridge(k,s,id) {
  const t=campusThemes[id],pier=id==="tidal_lock";
  for(const layout of s.crossings) {
    const [x,z,w,d,clearance,thickness]=layout;
    const top=clearance+thickness, wood="#bc9975", wide=w>d;
    for(const [X,Z,post] of crossingPosts(id,layout)) {
      k.solid(X,Z,post,post,0,clearance,()=>{
        k.box(t.trim,X,clearance/2,Z,post,clearance,post);
        k.box(t.accent,X,.57,Z,post+.014,.19,post+.014);
        k.box(t.light,X,clearance-.22,Z,post+.02,.12,post+.02);
      });
    }
    k.solid(...layout,()=>{
      k.box(pier?wood:t.wall,x,clearance+thickness/2,z,w,thickness,d);
      const length=wide?w:d;
      for(let i=-length/2+.32;i<length/2;i+=pier?.52:1.7)
        k.box(pier?"#9c8165":t.base,x+(wide?i:0),top+.009,z+(wide?0:i),
          wide?.046:w*.99,.018,wide?d*.99:.046);
      if(!pier) for (const side of [-1,1])
        k.box(t.trim,x+side*(w/2-.12),top+.018,z,.18,.036,d);
      for(const a of [-1,1]) {
        k.box(t.accent,x+(wide?0:a*w/2),clearance+thickness*.40,z+(wide?a*d/2:0),
          wide?w:.04,.10,wide?.04:d);
        k.put("lamp",t.light,x+(wide?a*w*.32:0),clearance-.024,z+(wide?0:a*d*.32),.68,.045,.22);
      }
    });
  }
}
function hall(k,x,z,yaw,width,height,depth,t,floors) {
  const f=localFrame(k,x,z,yaw),step=height/floors;
  f.box(t.base,0,-.45,0,width+1.5,.9,depth+1.4);
  for(let i=0;i<floors;i++) {
    const y=(i+.5)*step;
    const bays=Math.max(1,Math.round(width/11));
    for(let bay=0;bay<bays;bay++)
      f.piece(i>0?"windows":"facade","#ffffff",width*((bay+.5)/bays-.5),y,0,width/bays,step,depth);
    f.box(t.wall,0,(i+1)*step-.1,0,width+.75,.26,depth+.75);
  }
  f.box(t.trim,0,height+.20,0,width+1.4,.40,depth+1.1);
  for(let i=-2;i<=2;i++) f.box(t.wall,i*width*.235,height*.5,depth*.5+.15,.5,height,.52);
  return f;
}
function blossomCrown() {
  // Interlocking tufts break up the outline, with warmer lit blossoms on the upper branches.
  const core=new T.IcosahedronGeometry(1,1),attr=core.attributes.position,p=[],colors=[];
  function point(x,y,z) {
    p.push(x,y,z);
    const shade=.91+.09*Math.sin(26*x+17*z)+.065*y;
    colors.push(Math.min(1,shade+.04),shade*.97,shade);
  }
  for(let i=0;i<attr.count;i++) point(attr.getX(i),attr.getY(i),attr.getZ(i));
  for(let i=0;i<64;i++) {
    const y=1-2*(i+.5)/64,a=i*2.39996,d=Math.sqrt(1-y*y),x=d*Math.cos(a),z=d*Math.sin(a);
    const tuft=.105+.09*(.5+.5*Math.sin(i*39.1));
    const tangent=new T.Vector3(-Math.sin(a),0,Math.cos(a));
    const up=new T.Vector3(x,y,z).cross(tangent);
    const tip=[x*(1+tuft*.7),y*(1+tuft*.7),z*(1+tuft*.7)];
    for(let j=0;j<4;j++) {
      point(...tip);
      for(const n of [j,j+1]) {
        const u=tuft*Math.cos(n*TAU/4),v=tuft*Math.sin(n*TAU/4);
        point(x+tangent.x*u+up.x*v,y+up.y*v,z+tangent.z*u+up.z*v);
      }
    }
  }
  core.dispose();
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  g.userData.shadowVertices=attr.count;
  g.computeVertexNormals();
  const natural=new T.Vector3(),radial=new T.Vector3(),normals=g.attributes.normal;
  for(let i=0;i<normals.count;i++){
    radial.fromBufferAttribute(g.attributes.position,i).normalize();
    natural.fromBufferAttribute(normals,i).lerp(radial,.93).normalize();
    normals.setXYZ(i,natural.x,natural.y,natural.z);
  }
  // Unwrap each triangle at the meridian rather than projecting the flower
  // atlas through the crown. Lateral tufts keep their rounded petal shapes.
  const uv=new Float32Array(normals.count*2),tau=2*Math.PI;
  for(let i=0;i<normals.count;i+=3){
    for(let j=0;j<3;j++){
      radial.fromBufferAttribute(g.attributes.position,i+j).normalize();
      uv[2*(i+j)]=Math.atan2(radial.z,radial.x)/tau+.5;
      uv[2*(i+j)+1]=Math.acos(Math.min(1,Math.max(-1,radial.y)))/Math.PI;
    }
    const a=uv[i*2],b=uv[i*2+2],c=uv[i*2+4];
    if(Math.max(a,b,c)-Math.min(a,b,c)>.5)
      for(let j=0;j<3;j++)if(uv[2*(i+j)]<.5)uv[2*(i+j)]++;
  }
  g.setAttribute("petalCoord",new T.BufferAttribute(uv,2));
  return g;
}
function cherry(k,x,z,h,phase,base=0,trunkWidth=0) {
  const bark="#745b59";
  k.put("fallenPetals","#ffffff",x,base+.025,z,h*1.55,h*1.55,1,-Math.PI/2,0,phase);
  if(trunkWidth) k.solid(x,z,trunkWidth,trunkWidth,base,h*.62,()=>
    k.box(bark,x,base+h*.31,z,trunkWidth,h*.62,trunkWidth));
  else k.drum(bark,x,base+h*.31,z,.27,h*.62,.25);
  for(let i=0;i<6;i++) {
    const a=phase+i*2.4, distance=h*(i===0?.08:.24+.06*Math.sin(a*1.73));
    const X=x+Math.cos(a)*distance,Z=z+Math.sin(a)*distance;
    const y=base+h*(i===0?.96:.75+.12*Math.cos(a));
    k.spar(bark,x,base+h*.41,z,X,y-.4,Z,.26);
    const size=h*(.24+.035*Math.sin(i+phase));
    k.put("blossom",i%2?"#df9eaf":"#edb4be",X,y,Z,size*1.3,size*.88,size,0,a);
    k.put("blossom",i%2?"#edb3bb":"#f3c8c8",X-.34,y+size*.44,Z-.21,size*1.09,size*.64,size*.94,0,-a);
  }
}
export function buildCourtyardTrees(k) {
  for(const {x,z,height,phase,base,trunkWidth} of courtyardTrees)
    cherry(k,x,z,height,phase,base,trunkWidth);
}
function clockTower(k,r,t) {
  const x=r+17,z=-12,yaw=Math.atan2(-x,-z),f=localFrame(k,x,z,yaw);
  f.box(t.base,0,2.3,0,12,5.8,10);
  f.piece("facade","#ffffff",0,8.9,0,10.4,8,9.5);
  f.box(t.wall,0,18.1,0,7.9,12,7.9);
  for(const side of [-1,1]) {
    f.box(t.base,side*3.62,16.1,3.84,.35,7.7,.36);
    for(let j=-1;j<=1;j++) f.box(t.trim,j*.84,15.4,side*3.97,.45,3.8,.13);
  }
  f.box(t.trim,0,19.35,0,8.35,.38,8.35);
  f.box(t.wall,0,23.2,0,8.6,7.55,8.6);
  for(let i=0;i<4;i++) {
    const a=yaw+i*Math.PI/2;
    k.put("clock","#ffffff",x+4.31*Math.sin(a),23.3,z+4.31*Math.cos(a),6.16,6.16,1,0,a);
  }
  f.box(t.trim,0,27.13,0,9.45,.46,9.45);
  k.put("spire",t.trim,x,29.55,z,6.65,4.6,6.65,0,yaw+Math.PI/4);
  k.drum("#b99560",x,33.0,z,.12,2.4,.12);
  k.put("facet","#e4bc77",x,34.3,z,.27,.48,.27);
}
function academy(view,k,r,t) {
  k.geos.clock=new T.CircleGeometry(.5,64);
  k.geos.spire=new T.ConeGeometry(1,1,4);
  k.geos.blossom=blossomCrown();
  k.geos.fallenPetals=new T.PlaneGeometry(1,1);
  k.put("platform","#9cac91",0,-1.70,0,r+49,2.4,r+49);
  clockTower(k,r,t);
  // The clock sits between two staggered teaching wings. A gatehouse closes the opposite view.
  for(const [angle,width,height,depth,floors] of [[-.49,43,13.4,12,3],[.34,47,13.4,12,3],[1.22,38,9.1,11,2],[2.27,44,13,11,3],[3.07,30,9,10,2],[4.41,44,9,11,2],[5.18,31,8.8,10,2]]) {
    const [x,z]=squareRimPoint(r+16,angle),yaw=Math.atan2(-x,-z);
    const f=hall(k,x,z,yaw,width,height,depth,t,floors);
    f.box(t.trim,0,3.25,depth*.5+1.5,width*.44,.42,3);
    for(const side of [-1,1]) f.box(t.base,side*width*.19,1.5,depth*.5+2.75,.38,3,.38);
    if(floors===3) {
      f.box(t.wall,0,height+1.1,-1,width*.36,1.9,depth*.46);
      f.box(t.trim,0,height+2.12,-1,width*.38,.22,depth*.5);
    }
  }
  // The levitation faculty's demonstration balances a crystal over an open brass cradle.
  const court=localFrame(k,r+6,12,-1.75);
  court.piece("drum",t.base,0,.75,0,3.7,1.75,3.7);
  court.piece("drum",t.wall,0,1.77,0,2.8,.38,2.8);
  for(const side of [-1,1]) {
    court.bar(t.trim,[side*2.1,1.9,0],[side*3.4,6.1,0],.37);
    court.bar("#ba9971",[side*3.4,6.1,0],[side*2.9,8.15,0],.26);
  }
  const [cx,cy,cz]=court.point(0,7,0);
  k.put("hoop","#b59069",cx,cy,cz,3.8,3.8,3.8,.86,.54,-.25);
  k.put("facet","#97d9ce",cx,cy+.3,cz,1.43,2.8,1.43,0,.65);
  const gate=localFrame(k,-r-11,2,1.61);
  gate.box(t.trim,0,7,0,19,2.8,2.5);
  gate.piece("sign","#ffffff",0,7,1.26,12.5,2.5,1);
  for(const side of [-1,1]) gate.box(t.wall,side*8,3.2,0,2.1,7.2,3.2);
  for(const side of [-1,1]){
    gate.piece("lamp","#ffd794",side*7.6,4.9,1.9,.42,.78,.32);
    gate.bar("#a18c70",[side*7.4,7.8,1.35],[side*7.4,11.9,1.35],.09);
    gate.piece("pennant","#9c4261",side*7.4+1.22,11.15,1.35,2.45,1.1,.7);
    for(let u=0;u<7;u++){
      gate.bar(t.trim,[side*(9+u*1.6),.12,1.2],[side*(9+u*1.6),1.3,1.2],.09);
    }
    gate.bar(t.trim,[side*9,1.18,1.2],[side*18.6,1.18,1.2],.09);
  }
  for(let i=0;i<22;i++) {
    const a=i*TAU/22+.10,rr=squareRim(r+4+(i%3)*1.75,a);
    cherry(k,rr*Math.cos(a),rr*Math.sin(a),5.8+1.2*Math.sin(i*2.2),i*.9);
  }
  buildCourtyardTrees(k);

}
function shoreline(view,k,r) {
  view.scene.userData.waterRadius=r;
  // Carry the square playfield into a gently scalloped beach. Surf follows this same radial profile.
  const pos=[],colors=[],indices=[],count=192,ink=new T.Color();
  for(let i=0;i<=count;i++) {
    const a=i*TAU/count,edge=squareRim(r,a),coast=edge+6+2.8*Math.sin(3*a+.5)+1.45*Math.cos(7*a);
    for(const [radius,y,tint] of [[edge-.17,-.03,"#e7cda2"],[coast,-.68,"#d1b58c"],[coast+3,-1.28,"#a6b79e"],[coast+9,-2.45,"#70bdae"]]) {
      pos.push(radius*Math.cos(a),y,radius*Math.sin(a));ink.set(tint);colors.push(ink.r,ink.g,ink.b);
    }
    if(i<count)for(let j=0;j<3;j++){const n=4*i+j;indices.push(n,n+4,n+1,n+1,n+4,n+5);}
  }
  const sand=new T.BufferGeometry();
  sand.setAttribute("position",new T.Float32BufferAttribute(pos,3));sand.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  sand.setIndex(indices);sand.computeVertexNormals();
  const berm=new T.Mesh(sand,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1}));
  berm.receiveShadow=true;view.environment.add(berm);
  const time={value:0};
  // Our sloping beach mesh and water use the same angular coast profile.
  weatherFinish(berm.material,"swash",time,{light:`
    float a=atan(weatherWorld.z,weatherWorld.x);
    float waterline=length(weatherWorld.xz)-${r.toFixed(1)}/max(abs(cos(a)),abs(sin(a)))-6.5-2.8*sin(3.*a+.5)-1.45*cos(7.*a);
    float wash=smoothstep(-2.3,.8,waterline+.60*sin(districtTime*1.04+5.*a));
    float gleam=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
    outgoingLight=mix(outgoingLight,outgoingLight*.55+vec3(.11,.18,.20)*gleam,wash);`});
  // Outside this radius even the most seaward point of the coast is over 22 m
  // away. The adjacent rings share vertices along their common boundary.
  const shallowEnd=r*Math.SQRT2+34;
  const water=new T.Mesh(new T.RingGeometry(r-1,shallowEnd,192),new T.ShaderMaterial({
    transparent:true,depthWrite:false,extensions:{derivatives:true},uniforms:{radius:{value:r},time,sunDir:{value:view.sun.position.clone().normalize()}},
    vertexShader:`varying vec3 world;
      void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`${waterSkyShader}
      varying vec3 world;uniform float radius,time;uniform vec3 sunDir;
      void main() {
        vec2 p=world.xz;float a=atan(p.y,p.x),dist=length(p);
        float shore=dist-radius/max(abs(cos(a)),abs(sin(a)))-7.2-2.8*sin(3.*a+.5)-1.45*cos(7.*a);
        float chop=sin(dot(p,vec2(.51,.31))+time*.9)*.31+sin(dot(p,vec2(.16,-.72))+time*.65)*.16;
        float glint=sin(dot(p,vec2(.48,.94))+time*1.1)*.59+sin(dot(p,vec2(.12,1.62))-time)*.42;
        vec3 attenuation=exp(-max(shore+.8,0.)*vec3(.26,.075,.048));
        vec3 c=mix(vec3(.012,.255,.48),vec3(.22,.85,.66),attenuation);
        vec3 eye=normalize(cameraPosition-world),normal=normalize(vec3(chop*.16,1.,glint*.10));
        float fresnel=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
        vec3 sky=reflectedSky(eye,normal);
        float reflection=.11+.36*fresnel;
        #ifndef OPEN_WATER
          reflection*=smoothstep(-.2,12.,shore);
        #endif
        c=mix(c,sky*vec3(.66,.98,1.12),reflection);
        float alpha=1.,spark=smoothstep(.91,1.,glint)*.19;
        float sunDot=max(0.,dot(normal,normalize(sunDir+eye)));
        float track=pow(sunDot,52.);
        c+=vec3(.88,.85,.62)*track*(.29+.83*smoothstep(.54,.96,glint));
        #ifndef OPEN_WATER
        if(shore<22.){
        float moving=shore+chop+sin(a*13.+time)*.36;
        float line=1.-smoothstep(.08,.48,abs(mod(moving-time*.52+2.,3.4)-1.7));
        float wash=1.-smoothstep(.18,.65,abs(moving-.45*sin(a*21.+time)));
        float lace=1.-smoothstep(.045,.22,abs(moving+.46*sin(33.*a+time)+.14*sin(a*76.-time)-1.15));
        float backwash=1.-smoothstep(.06,.27,abs(moving+1.22+.37*sin(a*47.-time*.71)));
        float foam=(line+.48*wash+.51*lace+.35*backwash)*(1.-smoothstep(.8,8.,shore))*(.7+.3*sin(a*74.+time));
        vec2 q=p*.90+vec2(.31,-.18)*time;
        float wave=sin(q.x+sin(q.y*1.2))+sin(q.y*.97+cos(q.x*.74-time*.22));
        float vein=sin(q.y*1.6+time*.47+cos(q.x))*.46+sin(q.x*1.3-time*.24);
        float caustic=.60*(1.-smoothstep(.035,.17+fwidth(wave),abs(wave)))+.40*(1.-smoothstep(.03,.14+fwidth(vein),abs(vein)));
        c+=(1.-smoothstep(14.,22.,shore))*vec3(.15,.27,.18)*caustic*exp(-max(0.,shore)*.16)*smoothstep(-1.,.6,shore);
        vec2 yacht=p-vec2(radius+22.,17.);
        yacht=mat2(.718,-.696,.696,.718)*yacht;
        float keel=length(yacht/vec2(6.5,2.0))-1.;
        float base=length(p-vec2(radius+11.,-14.))-4.;
        float fringe=(1.-smoothstep(.07,.48,abs(keel+chop*.32)))+.8*(1.-smoothstep(.12,.64,abs(base+chop)));
        c=mix(c,vec3(.77,.98,.95),clamp(foam+.6*fringe+spark,0.,.84));
          alpha=smoothstep(-1.4,.2,moving);
        }else
        #endif
        {
          c=mix(c,vec3(.77,.98,.95),spark);
        }
        gl_FragColor=vec4(c,alpha*(1.-smoothstep(90.,260.,dist)));
        #include <colorspace_fragment>
      }`,
  }));
  setWaterSky(water.material,view);
  water.rotation.x=-Math.PI/2;water.position.y=-.88;water.renderOrder=1;view.environment.add(water);
  // Alpha fades to zero at 260 m. Leave one metre for the chords of the rim.
  const offshore=new T.Mesh(new T.RingGeometry(shallowEnd,261,192),new T.ShaderMaterial({
    defines:{OPEN_WATER:1},uniforms:water.material.uniforms,
    vertexShader:water.material.vertexShader,fragmentShader:water.material.fragmentShader,
    transparent:true,depthWrite:false,extensions:{derivatives:true}
  }));
  offshore.rotation.copy(water.rotation);offshore.position.copy(water.position);
  offshore.renderOrder=water.renderOrder;view.environment.add(offshore);
  view.environment.userData.animate=frame=>{time.value=frame/60;};
}
function sailCloth() {
  // Sewn panels form a cambered triangular sail with a roach on its trailing edge.
  const p=[],colors=[],ink=new T.Color();
  function panel(a,b,c,tint) {
    p.push(...a,...b,...c);ink.set(tint);
    for(let i=0;i<3;i++)colors.push(ink.r,ink.g,ink.b);
  }
  function row(v) {const width=(1-v)*(.88+.24*Math.sin(v*Math.PI));return [[.02,v,0],[width*.46,v,width*.15],[width,v,0]];}
  for(let i=0;i<7;i++) {
    const a=row(i/7),b=row((i+1)/7),shade=i===2?"#d37558":i===3?"#69999c":"#fff0cf";
    for(let j=0;j<2;j++) {panel(a[j],b[j],a[j+1],shade);if(i<6)panel(a[j+1],b[j],b[j+1],shade);}
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setAttribute("color",new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
function yacht(k,x,z,yaw,size) {
  const f=localFrame(k,x,z,yaw);
  f.piece("hull","#4f7f86",0,-.56,0,4.2*size,.76*size,1.24*size);
  f.piece("hull","#e9dfc0",0,-.24,0,4.36*size,.33*size,1.29*size);
  f.box("#eee4ce",.6*size,.24*size,0,2*size,.6*size,1.3*size);
  f.box("#487b8c",.6*size,.49*size,0,1.62*size,.26*size,1.34*size);
  f.bar("#876f58",[0,0,0],[0,8.9*size,0],.11*size);
  f.piece("sail","#ffffff",0,.92*size,0,3.9*size,7.9*size,2*size);
  // The jib is shorter and hanked to the forestay ahead of the mast.
  k.put("sail","#f5dfbf",...f.point(-.08*size,1.14*size,0),3.4*size,6.7*size,size,0,yaw+Math.PI);
}
function lighthouse(k,x,z) {
  const white="#eee5cd",coral="#cc6750",navy="#466874";
  k.drum("#b7aa8d",x,-.72,z,5.4,2.2,5.4);
  for(let i=0;i<5;i++) {
    const rr=2.65-i*.27;
    k.put("towerBand",i%2?coral:white,x,2.0+3.3*i,z,rr,3.32,rr);
    if(i%2===0) k.box(navy,x-rr*.91,2+3.3*i,z,.16,.82,.44);
  }
  k.drum(navy,x,16.98,z,2.1,.42,2.1);k.drum("#b5ded9",x,18.22,z,1.34,2.14,1.34);
  k.put("lamp","#fff0b0",x,18.15,z,1.94,.75,1.94);
  for(let j=0;j<8;j++) {
    const a=j*TAU/8;k.drum(navy,x+1.36*Math.cos(a),18.2,z+1.36*Math.sin(a),.078,2.3,.078);
  }
  k.put("cone",coral,x,20.13,z,1.99,1.88,1.99);k.drum(navy,x,21.25,z,.09,1.15,.09);
}
function palmFrond() {
  const p=[],colors=[],ink=new T.Color();
  function leaf(a,b,c,tint) {
    p.push(...a,...b,...c);ink.set(tint);for(let i=0;i<3;i++) colors.push(ink.r,ink.g,ink.b);
  }
  const stem=u=>[u,.45*Math.sin(u*2.9)-.33*u,0];
  for(let i=0;i<11;i++) {
    const u=i/11,v=(i+1)/11,a=stem(u),b=stem(v);
    leaf(a,[a[0],a[1],.024],b,"#9dba79");
    for(const side of [-1,1]) {
      const breadth=(.032+.15*Math.sin(Math.PI*(u+.04)))*side;
      leaf(a,b,[u+.10,a[1]-.08-.13*Math.abs(breadth),breadth],i%2?"#5c9476":"#7caa7b");
    }
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));
  g.setAttribute("color",new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
function beachPalm(k,x,z,h,phase) {
  const bark="#a18765",lean=h*.16;
  k.spar(bark,x,-.35,z,x+lean*.18,h*.47,z+.1,.36);
  k.spar(bark,x+lean*.18,h*.47,z+.1,x+lean,h,z+.19,.31);
  for(let j=0;j<12;j++) {
    const a=phase+j*2.4,len=h*(.54+.12*Math.sin(j*1.3));
    k.put("frond","#ffffff",x+lean,h,z+.19,len,len*(j%2?.76:1.02),len,0,a);
  }
}
function coast(view,k,r,t) {
  k.geos.buoyRing=new T.TorusGeometry(1,.22,8,28);
  k.geos.hull=new T.SphereGeometry(1,16,8);
  k.geos.sail=sailCloth();
  k.geos.pierPlank=new T.BoxGeometry(1,1,1);
  k.geos.frond=palmFrond();
  k.geos.towerBand=new T.CylinderGeometry(.89,1,1,32);
  shoreline(view,k,r);
  for(const a of [-.52,.43,1.72,2.86,3.51,4.76]) {
    const [x,z]=squareRimPoint(r+2.3,a);
    beachPalm(k,x,z,6.1,a);beachPalm(k,x-2.4*Math.sin(a),z+2.4*Math.cos(a),4.7,a+.8);
  }
  lighthouse(k,r+11,-14);
  const school=hall(k,-r-10,-20,1.24,27,5.6,9,t,2);
  school.box(t.accent,0,5.98,0,29,.5,10);
  school.piece("sign","#ffffff",0,3.9,4.61,10,2.8,1);
  for(const [x,z,yaw,scale] of [[r+22,17,.77,1.55],[r*.62,-r-13,2.53,1.14],[-r-19,21,-.75,1.30],[1,r+26,-.45,1.03]]) yacht(k,x,z,yaw,scale);
  // A slimmer timber training pier reaches from dry sand to the dinghy mooring.
  for(const [a,length] of [[.40,20],[2.48,15],[-1.38,16]]) {
    const [x,z]=squareRimPoint(r+length*.5+1,a);
    const f=localFrame(k,x,z,-a);
    f.piece("pierPlank","#b29170",0,-.24,0,length,.42,3.15);
    for(const side of [-1,1])for(let u=-length*.42;u<=length*.46;u+=3.4) {
      if(u+3.4<=length*.46){
        f.bar("#a38a63",[u,.70,side*1.45],[u+1.7,.47,side*1.45],.048);
        f.bar("#a38a63",[u+1.7,.47,side*1.45],[u+3.4,.70,side*1.45],.048);
      }
      f.piece("drum","#826c56",u,-.85,side*1.45,.13,3.1,.13);
      f.piece("drum",t.wall,u,.74,side*1.45,.15,.12,.15);
    }
  }
  // A wind pennant and a graduated tide staff mark the seaward end of the main pier.
  const gauge=localFrame(k,...squareRimPoint(r+19,.4),-.4);
  gauge.piece("buoyRing",t.accent,0,1.6,1.4,.50,.50,.28);
  gauge.box(t.wall,0,2.3,1.2,.38,5.7,.38);
  for(let i=0;i<8;i++) gauge.box(i%2?t.trim:t.accent,0,.1+i*.54,1.2,.396,.26,.396);
  gauge.bar(t.trim,[0,4.9,1.2],[0,7.65,1.2],.105);
  gauge.piece("pennant",t.accent,.88,7.3,1.2,1.72,.64,.65);
  for(let i=0;i<14;i++) {
    const a=TAU*i/14+.26,[x,z]=squareRimPoint(r+17,a);
    k.drum(i%3===0?t.accent:t.light,x,-.67,z,.42,.49,.42);
    k.put("cone",i%3===0?t.accent:t.trim,x,-.21,z,.33,.58,.33);
  }
}
export function buildCampus(view,k,id,s) {
  k.bridge(()=>courtBridge(k,s,id));
  if(id==="verdant_vault") academy(view,k,s.radius,campusThemes[id]);
  else if(id==="tidal_lock") coast(view,k,s.radius,campusThemes[id]);
  else buildFacultyGrounds(k,id,s.radius,campusThemes[id]);
}
