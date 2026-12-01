// Landmarks for the engineering, field science, astronomy and athletics grounds.
import * as T from "three";
import { localFrame } from "./arena-districts.js";

const TAU=Math.PI*2;
function facing(k,r,a) {
  const x=r*Math.cos(a),z=r*Math.sin(a);
  return localFrame(k,x,z,Math.atan2(-x,-z));
}
function utilityWing(f,t,w,h,d) {
  f.piece("facade","#ffffff",0,h*.48,0,w,h,d);
  f.box(t.base,0,.28,0,w+.5,.60,d+.46);
  f.box(t.wall,0,h,0,w+.68,.36,d+.65);
}
function solarPlant(k,r,t) {
  k.geos.mirror=new T.BoxGeometry(1,1,1);
  const f=facing(k,r+14,.18);
  utilityWing(f,t,21,4.7,11);
  for(const a of [-1,1])for(const b of [-1,1]) {
    f.bar(t.wall,[a*4.7,4.8,b*3.4],[a*1.64,25,b*1.64],1.12);
    f.bar(t.accent,[a*4.4,6.4,b*3.2],[-a*2.1,18,b*2.05],.27);
    f.bar(t.base,[a*3.1,13,b*2.6],[-a*1.65,23,b*1.65],.23);
  }
  f.piece("drum",t.base,0,24.8,0,2.65,.9,2.65);
  f.piece("drum","#a5654e",0,27.5,0,2.26,4.9,2.26);
  for(let i=0;i<12;i++) {
    const a=i*TAU/12;
    f.piece("lamp","#ffcb75",2.22*Math.cos(a),27.6,2.22*Math.sin(a),.32,3.85,.32);
  }
  f.piece("drum",t.trim,0,30.1,0,2.73,.6,2.73);f.piece("cone",t.wall,0,31.4,0,2.45,2.15,2.45);
  f.piece("sign","#ffffff",0,3.2,5.54,9.5,2.55,1);
  // Individual heliostats cant on a single axle, exposing the segmented mirrors from the court.
  for(const [start,count] of [[.45,7],[1.74,6],[3.28,7],[4.95,6]]) {
    for(let i=0;i<count;i++) {
      const a=start+i*.105,rr=r+8+(i%2)*6,x=rr*Math.cos(a),z=rr*Math.sin(a);
      const yaw=Math.atan2(-x,-z),tilt=-.58+(i%3)*.09;
      k.drum(t.base,x,1.9,z,.27,4.8,.27);
      const rot=new T.Euler().setFromQuaternion(new T.Quaternion().setFromEuler(new T.Euler(tilt,yaw,0,"YXZ")));
      // Seat the back plate behind the tilted glass along its own normal.
      const back=new T.Vector3(0,0,-.16).applyEuler(rot);
      k.put("box","#877559",x+back.x,4.55+back.y,z+back.z,6.05,3.88,.16,rot.x,rot.y,rot.z);
      k.put("mirror","#ffffff",x,4.55,z,5.9,3.75,.19,rot.x,rot.y,rot.z);
    }
  }
  for(const a of [1.43,3.04,4.60]) {
    const wing=facing(k,r+16,a);
    utilityWing(wing,t,23,5.6,10);
    for(const x of [-6.4,0,6.4]) {
      wing.piece("drum",t.base,x,6.05,0,2.4,.65,2.4);
      wing.piece("drum",t.wall,x,7.62,0,1.52,2.65,1.52);
      wing.piece("drum",t.accent,x,8.84,0,1.67,.45,1.67);
    }
  }
}
function mesaGeometry() {
  const p=[],cols=[],ink=new T.Color(),count=13;
  const rings=[[0,1,"#985e4c"],[.25,.90,"#bd7655"],[.34,.92,"#e3a674"],[.43,.74,"#ae694e"],[.69,.67,"#cc8460"],[.75,.71,"#ebad7e"],[.94,.59,"#b97a5c"],[1,.56,"#dfad83"]];
  function vertex(i,j) {
    const [h,r]=rings[j],a=(i%count)*TAU/count;
    const ragged=1+.10*Math.sin(a*3+.4)+.08*Math.cos(a*5+.31*j);
    return [Math.cos(a)*r*ragged,h+.015*Math.cos(a*3+j*.26),Math.sin(a)*r*ragged];
  }
  function tri(a,b,c,tint,shade) {
    p.push(...a,...b,...c);ink.set(tint).multiplyScalar(shade);
    for(let i=0;i<3;i++)cols.push(ink.r,ink.g,ink.b);
  }
  for(let i=0;i<count;i++) {
    for(let j=0;j<rings.length-1;j++) {
      const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1),shade=.96+.04*Math.cos(i+j);
      tri(a,c,b,rings[j][2],shade);tri(c,d,b,rings[j][2],shade*.99);
    }
    tri([0,1,0],vertex(i+1,7),vertex(i,7),rings[7][2],1);
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));
  g.setAttribute("color",new T.Float32BufferAttribute(cols,3));g.computeVertexNormals();return g;
}
function dishGeometry() {
  const profile=Array.from({length:10},(_,i)=>{const u=i/9;return new T.Vector2(u,.32*u*u);});
  return new T.LatheGeometry(profile,40);
}
function dishArray(k,x,z,yaw,scale,t) {
  const f=localFrame(k,x,z,yaw),angle=.83, co=Math.cos(angle),si=Math.sin(angle);
  f.piece("drum",t.base,0,.7,0,2.9*scale,1.6,2.9*scale);
  for(const side of [-1,1])f.bar(t.wall,[side*2.1*scale,1,0],[side*.9*scale,6.6*scale,0],.64*scale);
  const radius=4.6*scale,cy=6.95*scale;
  function onDish(u,y,v) {return [u*radius,cy+(y*co-v*si)*radius,(y*si+v*co)*radius];}
  const rot=new T.Euler().setFromQuaternion(new T.Quaternion().setFromEuler(new T.Euler(angle,yaw,0,"YXZ")));
  k.put("reflector","#d6ddd4",x,cy,z,radius,radius,radius,rot.x,rot.y,rot.z);
  for(let j=0;j<8;j++) {
    const a=j*TAU/8;
    const edge=onDish(Math.cos(a),.32,Math.sin(a));
    const mid=onDish(.55*Math.cos(a),.084,.55*Math.sin(a));
    f.bar(t.base,onDish(0,0,0),mid,.08);f.bar(t.base,mid,edge,.08);
    if(j%2===0)f.bar(t.trim,edge,onDish(0,.82,0),.095*scale);
  }
  f.piece("lamp","#ff875c",...onDish(0,.86,0),.21,.17,.21);
  f.piece("facet",t.accent,...onDish(0,.82,0),.48*scale,.50*scale,.40*scale);
}
function desert(k,r,t) {
  k.geos.mesa=mesaGeometry();k.geos.reflector=dishGeometry();
  for(const [a,rr,w,h] of [[-.34,22,14,14],[.73,32,20,13],[1.35,29,17,18],[2.59,29,22,12],[3.79,25,15,15],[4.4,32,23,17],[5.37,24,15,10]]) {
    const x=(r+rr)*Math.cos(a),z=(r+rr)*Math.sin(a);
    k.put("mesa","#ffffff",x,-1.2,z,w,h,w*.73,0,a);
    k.put("mesa","#ecddc6",x-w*.69,-1,z+w*.50,w*.65,h*.51,w*.65,0,-a);
  }
  for(const [a,scale] of [[.36,1.55],[.57,.92],[2.26,1.12],[3.22,1.12],[5.76,.95]]) {
    const x=(r+14)*Math.cos(a),z=(r+14)*Math.sin(a);
    dishArray(k,x,z,Math.atan2(-x,-z)+.28,scale,t);
  }
  for(const a of [1.85,3.50,4.98]) {
    const f=facing(k,r+12,a);utilityWing(f,t,16,4.4,8);
    f.piece("sign","#ffffff",0,2.8,4.04,7,2.2,1);
    f.bar(t.trim,[5,4.6,0],[5,11,0],.13);f.box(t.accent,5.9,9.9,0,1.75,.66,.09);
  }
}
function observatory(k,r,t) {
  k.geos.dome=new T.SphereGeometry(1,40,18,0,TAU,0,Math.PI/2);
  const main=facing(k,r+22,-.5);
  for(const [x,z,scale] of [[0,0,1],[-21,5,.54],[21,6,.49]]) {
    main.piece("drum",t.base,x,3.2*scale,z,10.3*scale,7.1*scale,10.3*scale);
    main.piece("drum",t.light,x,5.92*scale,z,10.4*scale,.24*scale,10.4*scale);
    main.piece("drum",t.wall,x,7.0*scale,z,10.65*scale,.73*scale,10.65*scale);
    main.piece("dome",t.wall,x,7.34*scale,z,10.2*scale,9.5*scale,10.2*scale);
    // The open observing slit traces the dome profile from horizon to zenith.
    for(let j=0;j<16;j++) {
      const a=j*Math.PI/32,b=(j+1)*Math.PI/32;
      main.bar(t.trim,[x,scale*(7.34+9.57*Math.sin(a)),z+scale*10.24*Math.cos(a)],
        [x,scale*(7.34+9.57*Math.sin(b)),z+scale*10.24*Math.cos(b)],.9*scale);
    }
  }
  for(const a of [.20,2.14,3.57,5.04]) {
    const rr=r+12,x=Math.cos(a)*rr,z=Math.sin(a)*rr,yaw=Math.atan2(-x,-z),f=localFrame(k,x,z,yaw);
    f.piece("drum",t.base,0,1.1,0,4.3,3.1,4.3);
    for(const side of [-1,1]) f.bar(t.wall,[side*2.9,2,0],[side*2.05,7.0,0],.57);
    k.put("hoop",t.wall,x,10.8,z,5.2,5.2,5.2,.32,yaw,.44);
    k.put("hoop","#b49abf",x,10.8,z,4.62,4.62,4.62,.91,yaw+.86,-.6);
    k.put("hoop","#c4b587",x,10.8,z,3.45,3.45,3.45,1.26,yaw-.53,.2);
    k.put("facet",t.light,x,10.8,z,1.16,2.47,1.16,0,yaw);
  }
  // Flush inlays follow the star chart painted on the playing surface.
  for(const side of [-1,1])for(const [x,z] of [[-23,4],[-17,8],[-13,5],[-9,7],[-4,2]]){
    if(!k.groundClear(side*x,side*z,.22,.22)) continue;
    k.put("lamp","#adeeea",side*x,.018,side*z,.22,.024,.22);
  }
  const annex=facing(k,r+13,1.18);utilityWing(annex,t,30,7.7,12);
  annex.piece("sign","#ffffff",0,4.7,6.04,12,3.5,1);
}
function stadium(k,r,t) {
  k.geos.scoreboard=new T.PlaneGeometry(1,1);
  k.geos.seating=new T.BoxGeometry(1,1,1);
  for(const [a,w] of [[-.25,32],[.34,23],[1.43,31],[2.27,26],[3.3,34],[4.49,30],[5.30,22]]) {
    const f=facing(k,r+12,a);
    for(let row=0;row<5;row++) {
      f.box(t.base,0,row*.73+.15,3.8-row*1.15,w,row*1.48+.8,1.35);
      f.piece("seating","#ffffff",0,row*1.46+.81,3.8-row*1.15,w-.35,.60,1.25);
    }
    for(const x of [-w*.43,0,w*.43]) {
      f.bar(t.trim,[x,0,-2.5],[x,11.2,-2.5],.51);
      f.bar(t.wall,[x,6.7,-2.4],[x,10.6,4.6],.34);
    }
    f.bar(t.trim,[-w*.41,11.1,0],[-w*.41,15.2,0],.11);
    f.piece("pennant",a>2?"#8e4780":"#34848d",-w*.41+1.48,14.4,0,2.9,1.24,.8);
    f.box(t.wall,0,11.15,.7,w+1,.44,8);
    f.box(t.accent,0,10.95,4.68,w+1,.46,.25);
  }
  for(const a of [.11,3.98]) {
    const f=facing(k,r+19,a);
    for(const x of [-6.8,6.8]) f.bar(t.trim,[x,0,0],[x,17,0],.52);
    f.box(t.trim,0,14.4,0,17.2,6.2,.64);
    f.piece("scoreboard","#ffffff",0,14.4,.34,16.6,5.8,1);
    for(const side of [-1,1])f.piece("lamp","#8df2dc",side*7.7,11.30,.40,.78,.10,.14);
  }
  for(const a of [.88,1.9,2.91,4.83,5.82]) {
    const f=facing(k,r+8,a);
    f.bar(t.base,[0,0,0],[0,16.2,0],.34);
    f.box(t.trim,0,16.2,0,4.4,1.36,.58);
    for(let j=0;j<6;j++) f.piece("lamp",t.light,-1.77+j*.70,16.2,.32,.53,.83,.10);
  }
}
const grounds={solar_kiln:solarPlant,dune_array:desert,prism_relay:observatory,lunar_velodrome:stadium};
export function buildFacultyGrounds(k,id,r,t) {
  k.put("platform",id==="dune_array"?"#c69671":t.base,0,-2.05,0,r+50,2.6,r+50);
  grounds[id](k,r,t);
}
