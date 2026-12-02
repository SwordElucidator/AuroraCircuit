// Field markings are painted in metres. They stay flush under a dashing fighter.
import {paintAeolian,paintRoofMarkings} from "./district-courts.js";
import * as T from "three";

const TAU = Math.PI * 2;
export const campusThemes = {
  verdant_vault:{wall:"#e8d7bc", base:"#9a8e80", trim:"#577e77", accent:"#b66d79", glass:"#568c91", light:"#f9e4c1", label:"CHIME COURT", dept:"ACADEMIC QUARTER", mark:"01"},
  tidal_lock:{wall:"#ede4c9", base:"#648f93", trim:"#427678", accent:"#dd6750", glass:"#53a8b1", light:"#fff1cd", label:"SAIL LAB", dept:"MARINE FIELD SCHOOL", mark:"02"},
  solar_kiln:{wall:"#c6b1a3", base:"#685565", trim:"#705065", accent:"#da8355", glass:"#675a76", light:"#ffe6a0", label:"HELIO WORKS", dept:"ENERGY SYSTEMS", mark:"03"},
  dune_array:{wall:"#ddc39a", base:"#a27160", trim:"#547f84", accent:"#aa583b", glass:"#477984", light:"#e9e0b6", label:"MESA SURVEY", dept:"FIELD SCIENCES", mark:"04"},
  prism_relay:{wall:"#c4c4d8", base:"#666b89", trim:"#555878", accent:"#a98bc3", glass:"#525e8d", light:"#c4f5ed", label:"ASTRAL PRISM", dept:"CELESTIAL OPTICS", mark:"05"},
  lunar_velodrome:{wall:"#cbd2cb", base:"#5e7180", trim:"#416278", accent:"#d47768", glass:"#437988", light:"#ffe4ac", label:"LUNAR CIRCUIT", dept:"INTERSCHOLASTIC LEAGUE", mark:"06"},
};

function ring(g,x,z,r,color,width,dash=[]) {
  g.beginPath(); g.strokeStyle=color; g.lineWidth=width; g.setLineDash(dash);
  g.arc(x,z,r,0,TAU); g.stroke(); g.setLineDash([]);
}
function line(g,points,color,width) {
  g.beginPath(); g.strokeStyle=color; g.lineWidth=width;
  for (const [i,[x,y]] of points.entries()) {
    if (i===0) g.moveTo(x,y); else g.lineTo(x,y);
  }
  g.stroke();
}
function lettering(g,txt,x,z,size,color,serif=false) {
  g.fillStyle=color; g.textAlign="center"; g.textBaseline="middle";
  g.font=(serif?"bold "+size+"px Georgia, serif":"bold "+size+"px sans-serif");
  g.fillText(txt,x,z);
}
function tile(g,r,w,h,rng) {
  const count=Math.ceil(r/h);
  for(let row=-count;row<=count;row++) {
    for(let x=-r-w+(row%2)*w*.5;x<r;x+=w) {
      const z=row*h;
      g.fillStyle=rng()<.5?"rgba(255,247,216,.08)":"rgba(43,55,63,.045)";
      g.fillRect(x,z,w,h);
      g.strokeStyle="rgba(63,65,71,.23)";g.lineWidth=.045;g.strokeRect(x,z,w,h);
    }
  }
}
function sand(g,r,rng) {
  // Patches of wind-rippled sand, with irregular spaces of clean sand between.
  for(let i=0;i<310;i++) {
    const x=(rng()*2-1)*r,z=(rng()*2-1)*r, length=.7+4*rng();
    for(let j=0;j<3;j++) {
      g.beginPath();g.moveTo(x+j*.31,z+j*.28);
      g.quadraticCurveTo(x+length*.6,z-.17+j*.34,x+length-j*.18,z+.36+j*.25);
      g.strokeStyle=j===0?"rgba(253,239,194,.41)":"rgba(143,109,82,.17)";
      g.lineWidth=.055+j*.012;g.stroke();
    }
  }
}
function academyDeck(g,r,rng) {
  tile(g,r,3.2,1.6,rng);
  for(const side of [-1,1]) {
    g.fillStyle="#b9a79a"; g.fillRect(-r,side*6.1-.35,2*r,.7);
    g.fillStyle="#eedcc0"; g.fillRect(-r,side*6.1-.11,2*r,.22);
  }
  g.fillStyle="#9faaa1";g.beginPath();g.arc(0,0,5.3,0,TAU);g.fill();
  ring(g,0,0,5.4,"#aa876b",.24);ring(g,0,0,4.95,"#f0e2c4",.11);
  // The inset brass compass has asymmetric light and shadow facets.
  for(let i=0;i<8;i++) {
    g.save();g.rotate(i*TAU/8);
    const length=i%2?2:3.7;
    for(const side of [-1,1]) {
      g.beginPath();g.moveTo(0,0);g.lineTo(side*.46,-.65);g.lineTo(0,-length);g.closePath();
      g.fillStyle=side<0?"#f0deac":"#a58566";g.fill();
    }
    g.restore();
  }
  for(let i=0;i<420;i++) {
    const x=(rng()*2-1)*r,z=Math.sin(x*.085)*7+Math.cos(x*.19)*4+(rng()-.5)*9;
    g.fillStyle=i%3?"#dba8a9":"#f5d1c9";
    g.beginPath();g.ellipse(x,z,.065+rng()*.04,.043,rng()*TAU,0,TAU);g.fill();
  }
}
function beachDeck(g,r,rng) {
  sand(g,r,rng);paintAeolian(g,r,false);
  // Two plank paths meet at the survey huts, cutting diagonally across the beach.
  for(const [angle,offset,width] of [[-.25,0,6.8],[.88,26,4.6]]) {
    g.save();g.rotate(angle);g.translate(0,offset);
    g.fillStyle="#9e8061";g.fillRect(-r*1.5,-width/2,r*3,width);
    for(let x=-r*1.5;x<r*1.5;x+=.58) {
      g.fillStyle=["#c29e78","#caa982","#c6a47c","#bfa17d"][Math.floor(rng()*4)];
      g.fillRect(x,-width/2,.545,width);
      g.fillStyle="rgba(83,75,64,.4)";g.fillRect(x+.2,width*.40,.07,.07);g.fillRect(x+.2,-width*.40,.07,.07);
    }
    for(const side of [-1,1]) {
      g.fillStyle="#efe6ce";g.fillRect(-r*1.5,side*(width/2-.22),r*3,.12);
    }
    g.restore();
  }
}
function solarDeck(g,r,rng) {
  tile(g,r,4.8,3.1,rng);
  for(const sign of [-1,1]) {
    for(let j=0;j<3;j++) {
      const offset=sign*(6.3+j*.48);
      line(g,[[-r,offset],[-20,offset],[-12,offset+sign*5],[23,offset+sign*5],[35,offset],[r,offset]],j===1?"#d49661":"#64565c",.17);
    }
    for(let x=-36;x<=36;x+=3.4){
      g.fillStyle="#c99871";g.fillRect(x,sign*18,1.1,.23);
    }
  }
  ring(g,0,0,5.5,"#d7a56d",.2,[1.3,.25]);
}
function surveyDeck(g,r,rng) {
  sand(g,r,rng);paintAeolian(g,r,true);
  for(let i=-9;i<=9;i++) {
    const points=[];
    for(let z=-r;z<=r;z+=1.5) points.push([i*7+3.1*Math.sin(z*.072+i*.5)+1.4*Math.cos(z*.17+i),z]);
    line(g,points,"rgba(147,88,62,.23)",.085);
  }
  for(let x=-r;x<=r;x+=4) for(let z=-r;z<=r;z+=8) {
    line(g,[[x-.25,z],[x+.25,z]],"#c6926e",.07);line(g,[[x,z-.25],[x,z+.25]],"#c6926e",.07);
  }
}
function astralDeck(g,r,rng) {
  tile(g,r,4,4,rng);
  for(const radius of [3.8,12,22,36,48]) ring(g,0,0,radius,"#b1a5c2",.13);
  for(let i=0;i<60;i++) {
    const a=i*TAU/60,w=i%5?.8:2.1;
    line(g,[[Math.cos(a)*22,Math.sin(a)*22],[Math.cos(a)*(22-w),Math.sin(a)*(22-w)]],"#c3b6c9",.12);
  }
  for(const sign of [-1,1]) {
    const constellation=[[-23,4],[-17,8],[-13,5],[-9,7],[-4,2]].map(([x,z])=>[x*sign,z*sign]);
    line(g,constellation,"#b8c1d3",.09);
    for(const [x,z] of constellation) ring(g,x,z,.33,"#d9dfcd",.17);
  }
}
function circuitDeck(g,r) {
  for(let i=0;i<5;i++) {
    const radius=r-6-i*1.6;
    ring(g,0,0,radius,i%2?"#bd6d5c":"#c48165",1.6);
    ring(g,0,0,radius+.78,"#f5dfc6",.085);
  }
  g.fillStyle="#628182";g.fillRect(-r*.73,-5.5,r*1.46,11);
  for(const side of [-1,1]) line(g,[[-r*.73,side*5.5],[r*.73,side*5.5]],"#e6d6b7",.18);
  for(let i=0;i<2;i++)for(let j=0;j<16;j++) {
    g.fillStyle=(i+j)%2?"#ecdeca":"#47636a";g.fillRect((i-1)*.67,(j-8)*.67,.67,.67);
  }
  for(const sign of [-1,1]) {
    lettering(g,sign<0?"01":"02",sign*r*.48,0,3.6,"#ddcfa7");
    for(let i=0;i<3;i++) line(g,[[sign*(10+2*i),-1],[sign*(11.2+2*i),0],[sign*(10+2*i),1]],"#c8bb98",.21);
  }
}
const groundPainters={verdant_vault:academyDeck,tidal_lock:beachDeck,solar_kiln:solarDeck,dune_array:surveyDeck,prism_relay:astralDeck,lunar_velodrome:circuitDeck};
export function paintCampusDeck(g,s,id,rng) {
  const r=s.radius,t=campusThemes[id];
  g.fillStyle=s.palette[2];g.fillRect(-r,-r,2*r,2*r);
  groundPainters[id](g,r,rng);
  for(const [x,z,w,d] of s.cover) {
    for(let i=3;i>=1;i--) {
      g.fillStyle="rgba(55,49,57,.047)";g.fillRect(x-w/2-i*.14,z-d/2-i*.14,w+i*.28,d+i*.28);
    }
  }
  for(let i=0;i<18000;i++) {
    g.fillStyle=i%2?"rgba(246,236,212,.11)":"rgba(60,54,54,.08)";
    g.fillRect((rng()*2-1)*r,(rng()*2-1)*r,.035+rng()*.12,.035+rng()*.07);
  }
  for(const [x,,z] of [s.P1Spawn,s.EnemySpawn]) ring(g,x,z,1.65,t.light,.095,[.94,.42]);
  g.strokeStyle=id==="tidal_lock"?"#b68b63":t.accent;
  g.lineWidth=.20; g.setLineDash([2.5,.65]);
  g.strokeRect(.95-r,.95-r,2*r-1.9,2*r-1.9); g.setLineDash([]);
}

function coverFace(g,t,id) {
  // Each field structure has a different section: sea gauge, flowerbed, cooler, strata, lens or pit wall.
  g.fillStyle=id==="tidal_lock"?t.glass:t.wall;g.fillRect(0,0,1024,512);
  g.fillStyle=t.base;g.fillRect(0,428,1024,84);
  if(id==="tidal_lock") {
    const glass=g.createLinearGradient(0,35,0,425);
    glass.addColorStop(0,"#90c9bd");glass.addColorStop(.35,"#6badab");glass.addColorStop(1,"#407f88");
    g.fillStyle=glass;g.fillRect(12,27,1000,391);
    for(let i=0;i<11;i++){
      line(g,[[50,74+i*28],[i%2?78:106,74+i*28]],"#eee4c6",4);
    }
    for(let i=0;i<3;i++) {
      g.fillStyle="rgba(214,249,224,.14)";g.beginPath();g.moveTo(175+i*210,29);g.lineTo(237+i*210,29);
      g.lineTo(139+i*210,415);g.lineTo(98+i*210,415);g.fill();
    }
    lettering(g,"TIDE  /  M",801,348,30,"#eadabd");
  } else if(id==="verdant_vault") {
    g.fillStyle="#c8b39e";g.fillRect(0,0,1024,512);
    for(let j=0;j<5;j++)for(let i=-1;i<9;i++) {
      const x=i*145+(j%2)*72,y=j*95;
      g.fillStyle=(i+j)%3?"#d4c0aa":"#d9c7b1";g.fillRect(x+2,y+2,141,91);
      g.fillStyle="#e1cdb7";g.fillRect(x+3,y+3,139,2);
    }
    g.fillStyle=t.base;g.fillRect(0,475,1024,37);
  } else if(id==="solar_kiln") {
    g.fillStyle="#665258";g.fillRect(0,0,1024,512);
    for(let col=0;col<5;col++){
      const x=24+col*197;
      g.fillStyle="#453e49";g.fillRect(x,65,170,328);
      for(let j=0;j<13;j++){g.fillStyle="#986f61";g.fillRect(x+6,72+j*24,158,7);}
      g.fillStyle=t.accent;g.fillRect(x+8,423,48,12);
    }
  } else if(id==="dune_array") {
    const bands=["#c29372","#bb8369","#d2a17b","#ac795f","#d0a180","#ad7964","#c48b6b"];
    for(let j=0;j<bands.length;j++) {
      g.beginPath();g.moveTo(0,512);
      for(let x=0;x<=1024;x+=16)g.lineTo(x,j*74+16*Math.sin(x*.009+j*.7)+9*Math.cos(x*.022+j*.4));
      g.lineTo(1024,512);g.closePath();g.fillStyle=bands[j];g.fill();
    }
  } else if(id==="prism_relay") {
    g.fillStyle=t.trim;g.fillRect(0,0,1024,512);
    const stars=[[34,198],[173,292],[254,226],[424,311],[572,103],[729,187],[856,102],[986,161]];
    line(g,stars,"#ac9bae",3);
    stars.forEach(([x,y],i)=>ring(g,x,y,i%3?4:9,"#dad4bd",3));
    for(const y of [32,466])line(g,[[0,y],[1024,y]],"#c6b397",4);
  } else {
    g.fillStyle="#526e79";g.fillRect(0,0,1024,512);
    for(let i=0;i<12;i++) {
      g.fillStyle=i%4===0?"#dd9d7e":i%4===1?"#dad3b8":"#60808b";
      g.fillRect(i*86,32,80,384);
      g.fillStyle="rgba(25,43,55,.34)";g.fillRect(i*86+4,374,72,28);
    }
    g.fillStyle=t.accent;g.fillRect(0,437,1024,20);
  }
}
function roofPaint(g,t,id) {
  g.fillStyle=t.wall;g.fillRect(0,0,1024,512);
  if(id==="tidal_lock") {
    for(let i=0;i<23;i++) {
      g.fillStyle=i%3?"#c2a080":"#cfb491";g.fillRect(i*44+2,6,41,500);
      for(const y of [28,473]){g.fillStyle="#816f62";g.fillRect(i*44+13,y,4,5);}
    }
  } else if(id==="solar_kiln") {
    g.fillStyle="#6b5961";g.fillRect(0,0,1024,512);
    for(let i=0;i<18;i++) {
      g.fillStyle="#433d48";g.fillRect(48+i*52,78,29,355);
      g.fillStyle="#917668";g.fillRect(48+i*52,78,6,355);
    }
  } else if(id==="prism_relay") {
    g.fillStyle="#847f9d";g.fillRect(0,0,1024,512);
    for(const rad of [50,90,120,160])ring(g,512,256,rad,"#bdb5c7",4,[14,7]);
    line(g,[[163,256],[860,256]],"#cbc0b6",4);
  } else if(id==="lunar_velodrome") {
    g.fillStyle="#b6c0b9";g.fillRect(0,0,1024,512);
    for(let j=0;j<2;j++)for(let i=0;i<16;i++) {
      g.fillStyle=i%2===j?"#638491":"#dfd6ba";g.fillRect(i*64,38+j*30,64,30);
    }
  } else {
    g.strokeStyle=t.base;g.lineWidth=4;g.strokeRect(22,18,980,476);
    for(let i=1;i<5;i++)line(g,[[i*205,20],[i*205,493]],t.base,2);
  }
}
function paintBridgeDeck(g,t,id) {
  const wind=id==="cloud_harvest", polar=id==="polar_dock", pier=id==="tidal_lock";
  g.save();
  g.scale(g.canvas.width,g.canvas.height);
  g.fillStyle=wind ? "#becfce" : polar ? "#a7adb0" : pier ? "#bc9975" : t.wall;
  g.fillRect(0,0,1,1);
  if(wind) {
    for(let i=-2;i<=2;i++){
      g.save();
      g.translate(.5+i*.182-.084,.105);g.scale(.168,.79);
      g.fillStyle="#384962";g.fillRect(0,0,1,1);
      for(let row=0;row<4;row++)for(let col=0;col<8;col++){
        g.fillStyle=(row+col)%3===0 ? "#637f9b" : "#506b8a";
        g.fillRect((col+.03)/8,(row+.03)/4,.94/8,.94/4);
        g.fillStyle="#91a6b9";g.fillRect((col+.47)/8,(row+.03)/4,.03/8,.94/4);
      }
      g.restore();
    }
  }else if(polar){
    g.fillStyle="#677d85";
    for(let i=-3;i<=3;i++)g.fillRect(.5+i*.14-.004,.045,.008,.91);
  }else{
    const seams=pier ? 23 : 8;
    g.fillStyle=pier ? "#9c8165" : t.base;
    for(let i=0;i<seams;i++)g.fillRect((i+.5)/seams,.005,.004,.99);
    if(!pier){
      g.fillStyle=t.trim;
      for(const y of [.009,.951])g.fillRect(0,y,1,.04);
    }
  }
  g.restore();
}
export function campusGrain(id,radius) {
  const canvas=document.createElement("canvas");canvas.width=canvas.height=256;
  const ctx=canvas.getContext("2d"),image=ctx.createImageData(256,256);
  const sandy=id==="tidal_lock" || id==="dune_array";
  let seed=29317;
  for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const ripples=sandy?Math.sin(y*TAU*9/256+1.9*Math.sin(x*TAU/256)+.8*Math.sin(x*TAU*3/256))*26:0;
    const level=128+ripples+((seed/4294967296)-.5)*(sandy?124:77),i=4*(y*256+x);
    image.data[i+2]=level;image.data[i+3]=255;
  }
  // The floor is a plane. Store its two local slopes next to the paint grain
  // so the mip chain filters all three together, including across tile edges.
  const height=(x,y)=>image.data[4*((y & 255)*256+(x & 255))+2];
  for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
    const i=4*(y*256+x);
    image.data[i]=128+.5*(height(x-1,y)-height(x+1,y));
    image.data[i+1]=128+.5*(height(x,y+1)-height(x,y-1));
  }
  ctx.putImageData(image,0,0);
  const map=new T.CanvasTexture(canvas);map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.setScalar(radius*2/4);map.anisotropy=8;return map;
}
function signFace(g,t,id) {
  g.fillStyle=t.trim;g.fillRect(0,0,1024,512);
  g.fillStyle=t.accent;g.fillRect(18,18,12,476);
  if(id==="lunar_velodrome") {
    g.fillStyle="#192f44";g.fillRect(34,34,965,438);
    lettering(g,"INTERSCHOLASTIC  /  FINAL",510,90,39,t.light);
    lettering(g,"01    :    02",510,261,147,"#ffcf80");
    lettering(g,"HOME                         AWAY",510,399,37,"#d6ece8");
  } else {
    lettering(g,t.dept,520,137,47,t.light);
    lettering(g,t.label,520,284,88,"#fff1d3",id==="verdant_vault");
    g.fillStyle=t.accent;g.fillRect(442,391,155,6);
  }
}
function clockFace(g,t) {
  g.translate(512,256);g.scale(2,1);
  g.fillStyle="#f7e8c6";g.fillRect(-256,-256,512,512);
  ring(g,0,0,237,t.trim,10);ring(g,0,0,201,"#bea579",3);
  for(let i=0;i<60;i++) {
    g.save();g.rotate(TAU*i/60);g.fillStyle=t.trim;
    g.fillRect(i%5?-1.5:-4,-220,i%5?3:8,i%5?9:22);g.restore();
  }
  for(const [i,n] of ["XII","III","VI","IX"].entries()) lettering(g,n,Math.sin(i*Math.PI/2)*165,-Math.cos(i*Math.PI/2)*165,39,t.trim,true);
  line(g,[[0,0],[-82,-78]],t.trim,15);line(g,[[0,0],[115,-108]],t.trim,9);
  ring(g,0,0,9,"#bd896b",12);
}
export function campusSkin(id,kind) {
  const c=document.createElement("canvas");c.width=1024;c.height=512;
  const g=c.getContext("2d"),t=campusThemes[id];
  if(kind==="instrument") {
    g.fillStyle="#294f59";g.fillRect(0,0,1024,512);
    g.strokeStyle="#47717a";g.lineWidth=2;
    for(let x=35;x<1024;x+=60)line(g,[[x,178],[x,448]],"#47717a",2);
    for(let y=188;y<462;y+=48)line(g,[[32,y],[990,y]],"#47717a",2);
    const marine=id==="tidal_lock",wave=[];
    for(let x=36;x<990;x+=4) {
      const y=marine?302+61*Math.sin(x*.009)+12*Math.sin(x*.019):310+Math.sin(x*.027)*112*Math.exp(-Math.pow((x-510)/206,2));
      wave.push([x,y]);
    }
    line(g,wave,"#b3e9d9",7);
    lettering(g,marine?"潮位观测":"能力同步演习",311,89,69,"#f1e2c4");
    lettering(g,marine?"TIDE GAUGE":"RESONANCE LAB",800,100,35,"#a6d5cb");
    g.fillStyle=t.accent;g.fillRect(34,148,950,6);
  } else if(kind==="clock") clockFace(g,t);
  else if(kind==="sign") signFace(g,t,id);
  else if(kind==="mirror") {
    const gradient=g.createLinearGradient(0,0,430,512);
    gradient.addColorStop(0,"#aebed2");gradient.addColorStop(.52,"#c4a6a8");
    gradient.addColorStop(.57,"#ebc4a4");gradient.addColorStop(1,"#938290");
    g.fillStyle=gradient;g.fillRect(0,0,1024,512);
    g.strokeStyle="#64657a";g.lineWidth=5;
    for(let row=0;row<2;row++) for(let col=0;col<4;col++) g.strokeRect(col*256,row*256,256,256);
  } else if(kind==="seating") {
    g.fillStyle="#324c61";g.fillRect(0,0,1024,512);
    for(let row=0;row<7;row++) for(let j=0;j<28;j++) {
      const x=j*37+(row%2)*7,y=row*74;
      g.fillStyle=(Math.floor(j/5)+row)%4===0?"#ddb580":j<14?"#ba786d":"#71a0a7";
      g.fillRect(x,y,29,45); g.fillStyle="#526575";g.fillRect(x,y+45,29,11);
    }
  } else if(kind==="planterLid") {
    g.fillStyle="#8da38b";g.fillRect(0,0,c.width,c.height);
    for(let i=0;i<26;i++){
      const x=c.width*(.5+.42*Math.sin((i+1)*37.2)),y=c.height*(.5+.40*Math.sin(i*19.31));
      g.save();g.translate(x,y);g.rotate(i);
      g.fillStyle=i%6===0 ? "#d69aa2" : i%2 ? "#82a081" : "#6e937e";
      g.beginPath();g.ellipse(0,0,17,8,0,0,TAU);g.fill();
      line(g,[[-13,0],[11,0]],"#627e71",1.8);
      g.restore();
    }
  } else if(kind==="bridgeDeck") paintBridgeDeck(g,t,id);
  else if(kind==="roof") {
    if(t) roofPaint(g,t,id);
    else {
      g.fillStyle=id==="cloud_harvest" ? "#c4cfc1" : "#aab7bf";
      g.fillRect(0,0,c.width,c.height);
    }
    paintRoofMarkings(g,id);
  }
  else coverFace(g,t,id);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return map;
}

export function campusCover(k,id,entry) {
  const [x,z,w,d,h,kind]=entry,t=campusThemes[id],station=kind==="station";
  const plinth=Math.min(.34,h*.2),lip=Math.min(.16,h*.12);
  k.box(t.base,x,plinth*.5,z,w,plinth,d);
  if(station) {
    k.put("facade","#ffffff",x,(h+plinth-lip)*.5,z,w,h-plinth-lip,d);
    for(const a of [-1,1]) for(const b of [-1,1])
      k.box(t.wall,x+a*(w*.5-.12),(h-lip)*.5,z+b*(d*.5-.12),.36,h-lip,.36);
  } else {
    k.put("fieldWall",kind==="screen"?"#dedfd5":"#ffffff",x,(h+plinth-lip)*.5,z,w,h-plinth-lip,d);
    for(const side of [-1,1]) {
      const front=z+side*d*.5;
      if(id==="verdant_vault") {
        for(let i=-1;i<=1;i++) {
          k.box(t.base,x+i*w*.30,h*.50,front,w*.22,h*.46,.05);
          k.box("#c7b6a0",x+i*w*.30,h*.50,front+side*.029,w*.19,h*.34,.045);
        }
      } else if(id==="dune_array" || id==="solar_kiln") {
        for(let i=-2;i<=2;i++) k.box(t.base,x+w*i*.175,h*.51,front,w*.09,h*.51,.075,0,0,-.18);
      } else {
        k.box(t.accent,x,h*.55,front,w*.93,.14,.06);
        for(const f of [-.32,.32]) k.box(t.wall,x+w*f,h*.48,front,.15,h*.72,.09);
      }
    }
  }
  if(id==="solar_kiln")for(const side of [-1,1]){
    // Recessed inspection lights catch the grille and identify the service side at dusk.
    k.box("#7c6667",x,h*.77,z+side*(d*.5+.052),w*.86,.105,.12);
    for(const offset of [-.31,.31])k.put("lamp","#ffba70",x+w*offset,h*.77,z+side*(d*.5+.121),w*.18,.045,.028);
    k.put("lamp","#e39e75",x+side*(w*.5+.014),h*.62,z+d*.33,.035,.095,.43);
  }
  const garden=id==="verdant_vault" && !station && kind!=="screen";
  k.put(garden?"planterLid":"roof","#ffffff",x,h-lip*.5,z,w+.02,lip,d+.02);
  if(kind==="screen" && (id==="verdant_vault" || id==="tidal_lock")) {
    const side=x<0?1:-1,wide=w>d,span=Math.min(6.4,wide?w*.76:d*.76),height=Math.min(h*.68,span*.44);
    k.put("instrument","#ffffff",x+(wide?0:side*(w/2+.037)),h*.55,z+(wide?side*(d/2+.12):0),
      span,height,1,0,wide?(side>0?0:Math.PI):side*Math.PI/2);
  }
}
