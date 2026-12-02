import { squareRim, squareRimPoint } from "./arena-collision.js";
import {CanvasTexture, MeshBasicMaterial, SRGBColorSpace} from "three";
// Paint metre-scale patterns into the existing mipmapped deck atlas. Broad
// material changes read from above, fine joints disappear naturally with distance.
const tau=2*Math.PI;
function stroke(g,points,color,width,close=false){
  g.beginPath();g.moveTo(...points[0]);for(const p of points.slice(1))g.lineTo(...p);
  if(close)g.closePath();g.strokeStyle=color;g.lineWidth=width;g.stroke();
}
function ring(g,r,color,w){
  g.beginPath();g.arc(0,0,r,0,tau);g.strokeStyle=color;g.lineWidth=w;g.stroke();
}
function fill(g,points,color){
  g.beginPath();g.moveTo(...points[0]);for(const p of points.slice(1))g.lineTo(...p);
  g.closePath();g.fillStyle=color;g.fill();
}
const polar=(r,a)=>[r*Math.cos(a),r*Math.sin(a)];
function academy(g,r){
  // Rose-coloured brick promenades around a pale limestone quadrangle.
  for(let axis=0;axis<2;axis++){
    g.save();g.rotate(axis*Math.PI/2+.18);
    for(const side of [-1,1]){
      for(let z=11;z<19;z+=1.)
        for(let x=-r-3;x<r;x+=2.4){
          const offset=(z%2)*1.2;
          g.fillStyle=['#cdab9e','#d8b9a6','#c79891','#dec7af'][Math.abs(Math.floor((x+r)*7+z*3))%4];
          g.fillRect(x+offset,side*z,2.35,.94);
        }
      for(const z of [10.7,19.3]){g.fillStyle='#826969';g.fillRect(-r,z*side-.10,2*r,.24);}
    }
    g.restore();
  }
  g.save();g.rotate(Math.PI/4);g.fillStyle='#ad8784';g.fillRect(-6,-6,12,12);
  g.strokeStyle='#fff1d2';g.lineWidth=.22;g.strokeRect(-5.6,-5.6,11.2,11.2);g.restore();
  for(let i=0;i<5;i++){
    g.save();g.rotate(i*tau/5);g.fillStyle='#efd8bf';g.beginPath();g.ellipse(0,-2.05,1.06,2.0,0,0,tau);g.fill();g.restore();
  }
}
function windDeck(g,r){
  for(let i=-8;i<9;i++)for(let j=-8;j<9;j++){
    const x=i*9,z=j*9;
    g.fillStyle=['#d7e5e7','#cfdee3','#e0e8e6','#c4d9e2'][Math.abs(i*7+j*3)%4];
    g.fillRect(x+.075,z+.075,8.85,8.85);
    for(const d of [.36,8.61]){g.fillStyle='#97aeba';g.fillRect(x+d,z+.30,.16,.16);}
  }
  for(let i=-2;i<=2;i++){
    const x=i*24;
    stroke(g,[[x-8,-r],[x-8,-14],[x+4,-2],[x+4,r]],'#418299',2.25);
    stroke(g,[[x-6.5,-r],[x-6.5,-14.7],[x+5.5,-2.7],[x+5.5,r]],'#efbd4d',.37);
    for(let z=6;z<r;z+=8)fill(g,[[x+3.3,z],[x+4,z+1.2],[x+4.7,z],[x+4,z+.45]],'#ecf2de');
  }
}
export function paintAeolian(g,r,desert){
  // A continuous baked height slope has no strip endpoints. Vary the wind
  // wavelength and limit the milder beach relief to wind-exposed patches.
  const tile=document.createElement("canvas");tile.width=tile.height=512;
  const ctx=tile.getContext("2d"),image=ctx.createImageData(512,512);
  for(let j=0;j<512;j++)for(let i=0;i<512;i++){
    const x=(i/511*2-1)*r,z=(j/511*2-1)*r;
    const bend=1.8*Math.sin(x*.071+z*.023)+.55*Math.cos(z*.13-x*.076);
    const phase=z*.73+x*.19+bend+1.1*Math.sin(z*.065);
    const wave=Math.cos(phase)+.31*Math.cos(2*phase-.57);
    const patch=.52+.48*Math.sin(x*.043-z*.035+.62*Math.sin(x*.088));
    const hue=wave>0?(desert?[255,212,148]:[255,232,184]):(desert?[146,79,97]:[151,123,112]);
    const offset=4*(512*j+i);
    image.data[offset]=hue[0];image.data[offset+1]=hue[1];image.data[offset+2]=hue[2];
    image.data[offset+3]=Math.min(1,Math.abs(wave))*(desert?104:58)*(.24+.76*patch);
  }
  ctx.putImageData(image,0,0);g.drawImage(tile,-r,-r,2*r,2*r);
}
function starCourt(g,r){
  g.fillStyle='#344162';g.fillRect(-r,-r,2*r,2*r);
  for(let j=-12;j<13;j++)for(let i=-12;i<13;i++){
    const x=i*6,z=j*6;
    g.fillStyle=['#303c5d','#354361','#374765','#34415e'][Math.abs(i+j*3)%4];
    g.fillRect(x+.06,z+.06,5.89,5.89);
    const d=2.4*Math.sin(i*.97+j*.78);
    stroke(g,[[x,z+2+d],[x+2,z+2.3+d],[x+3.4,z+2.15+d],[x+6,z+3+d]],'#4c5870',.045);
  }
  for(const R of [5.8,12,12.45,21.5,22.15,35.6,36.25,r-4])ring(g,R,R===22.15?'#82cfca':'#c8ac78',R===12||R===35.6?.34:.14);
  for(let i=0;i<72;i++){
    const a=i*tau/72;
    stroke(g,[polar(22,a),polar(22-(i%6?.8:2.1),a)],'#dfc98b',i%6?.13:.25);
  }
  for(let i=0;i<12;i++){
    const a=i*tau/12;
    fill(g,[polar(12,a),polar(3.8,a+.17),polar(1.45,a),polar(3.8,a-.17)],i%2?'#7eb1bd':'#c3ab74');
    const stars=[[27,a+.07],[30,a+.11],[32.5,a+.03],[36,a+.09]].map(([R,t])=>polar(R,t));
    stroke(g,stars,'#98bbcd',.17);
    for(const [x,z] of stars){g.beginPath();g.arc(x,z,.35,0,tau);g.fillStyle='#e0d59d';g.fill();}
  }
}
function grass(g,r,rand){
  g.save();g.beginPath();g.arc(0,0,r-13.4,0,tau);g.clip();g.rotate(-.21);
  for(let x=-r;x<r;x+=6){g.fillStyle=Math.floor((x+r)/6)%2?'#47805b':'#579266';g.fillRect(x,-r,6,2*r);}
  for(let i=0;i<16000;i++){g.fillStyle=i%2?'rgba(25,58,51,.20)':'rgba(183,204,129,.25)';g.fillRect((rand()*2-1)*r,(rand()*2-1)*r,.065,.17);}
  ring(g,8,'#d3dbc0',.16);stroke(g,[[0,-r],[0,r]],'#cfddbf',.17);
  g.strokeStyle='#cbd6bd';g.lineWidth=.16;g.strokeRect(-r*.51,-r*.38,r*1.02,r*.76);
  g.restore();
}
function thermal(g,r){
  for(let i=0;i<12;i++){
    const a=i*tau/12;
    g.save();g.rotate(a);
    for(const side of [-1,1]){
      const pts=[[6,side*.75],[14,side*.75],[19,side*2.2],[r,side*2.2]];
      stroke(g,pts,'#594755',.99);stroke(g,pts,'#ce915a',.37);
      for(let x=20;x<r;x+=4)stroke(g,[[x,side*1.8],[x,side*2.6]],'#ebc184',.22);
    }
    g.restore();
  }
  for(const R of [6.4,19.5,r-5.5])ring(g,R,'#cc9867',.32);
}
export function paintCourt(g,r,id,rand){
  g.save();
  switch(id){
    case 'verdant_vault':academy(g,r);break;
    case 'cloud_harvest':windDeck(g,r);break;
    case 'prism_relay':starCourt(g,r);break;
    case 'solar_kiln':thermal(g,r);break;
    case 'lunar_velodrome':grass(g,r,rand);break;
    case 'polar_dock':
      for(let i=-3;i<=3;i++){
        stroke(g,[[i*19,-r],[i*19,r]],'#c59851',.27);
        for(let z=-r;z<r;z+=14)stroke(g,[[i*19+1,z+2],[i*19+1,z],[i*19+4.2,z]],'#b6bac1',.22);
      }
  }
  g.restore();
}
const trim={
  verdant_vault:['#ad7d71','#fff1c6','#57816a'],tidal_lock:['#926e55','#f4e6b8','#4395a0'],
  cloud_harvest:['#ecf0ed','#f8ca50','#478ba5'],polar_dock:['#315066','#ffbc60','#9db6bc'],
  solar_kiln:['#745664','#ffc479','#ae7958'],dune_array:['#aa6d51','#ead0a0','#65565c'],
  prism_relay:['#373954','#dbbd7e','#88d8d6'],lunar_velodrome:['#446e85','#fbda8c','#db795d']
};
export function finishCover(k,id,[x,z,w,d,h],index){
  const [base,accent,detail]=trim[id];
  // The cap and ribs are surface appliqués on the existing collision footprint.
  for(const side of [-1,1]){
    const front=z+side*(d*.5+.014);
    const capWidth=w-Math.min(.66,w*.22);
    k.box(base,x,h*.90,front,capWidth,.16,.06);
    for(const off of [-.35,.35]){
      k.box(detail,x+off*w,h*.43,front+side*.019,.19,h*.77,.07);
      k.put('lamp',accent,x+off*w,h*.75,front+side*.061,id==='polar_dock'?.62:.34,.105,.035);
    }
    if(id==='dune_array'){
      for(let i=0;i<3;i++)k.box(['#8e655c','#c68b63','#9e6f5c'][i],x,h*(.19+.15*i),front+side*.04,w*(.91-.08*i),.09,.08,0,0,.009*(i-1));
    }else if(id==='prism_relay'){
      k.put('facet','#86bfc9',x,h*.54,front+side*.045,.36,h*.22,.11);
    }else if(id==='polar_dock' || id==='tidal_lock'){
      for(const offset of [-.23,0,.23])
        k.box(id==='polar_dock'?detail:base,x+offset*w,h*.48,front+side*.035,.09,h*.68,.09,0,0,id==='tidal_lock'?.36:0);
    }
  }
  if(k.mark && ['polar_dock','cloud_harvest','lunar_velodrome'].includes(id)){
    for(const side of [-1,1])k.mark(index,x+w*.21,h*.56,z+side*(d*.5+.135),
      Math.min(w*.30,2.6),Math.min(.60,h*.27),1,0,side<0?Math.PI:0);
  }
}

// Keep thin roof markings on the lid itself so the GPU filters them together at distance.
export function paintRoofMarkings(g,id){
  const [base,accent,detail]=trim[id];
  g.save();
  g.translate(g.canvas.width/2,g.canvas.height/2);
  g.scale(g.canvas.width,g.canvas.height);
  function panel(color,x,width,depth){
    g.fillStyle=color;g.fillRect(x-width/2,-depth/2,width,depth);
  }
  if(id==="tidal_lock"){
    for(let i=-3;i<=3;i++)panel(i%2 ? "#78a3a0" : "#e6d6ac",i*.122,.120,.79);
  }else if(id==="cloud_harvest" || id==="solar_kiln"){
    for(let i=-2;i<=2;i++)panel(i%2 ? detail : accent,i*.137,.103,.63);
  }else if(id==="prism_relay"){
    panel(base,0,.87,.71);
    for(const sign of [-1,1])stroke(g,[[sign*.39,-.31],[-sign*.39,.31]],accent,.014);
  }else if(id==="lunar_velodrome"){
    for(let i=-2;i<=2;i++)panel(i%2 ? base : detail,i*.166,.15,.80);
  }else if(id==="polar_dock"){
    panel("#e1e1df",0,.94,.84);
    for(let i=-4;i<=4;i++)panel("#ffffff",i*.102,.012,.78);
  }else{
    panel(id==="dune_array" ? "#bc8d68" : "#c6b7a1",0,.92,.78);
  }
  for(const sign of [-1,1]){
    panel(id==="polar_dock" ? "#5f707c" : base,sign*.423,.014,.84);
    panel(detail,sign*.41,.010,.73);
  }
  g.restore();
}
export function rimProps(k,id,r){
  if(id==='tidal_lock')for(let i=0;i<18;i++){
    const a=i*.45+.28,dist=r+4.7+2*Math.sin(i*2.3);
    const [x,z]=squareRimPoint(dist,a);
    k.put('facet',i%2?'#819286':'#aa9d89',x,-.42,z,.75+(i%3)*.24,.61,1.2,0,a);
    for(let j=0;j<3;j++)k.put('cone','#719e86',x+.24*j,-.03,z-.2*j,.085,.48+.2*j,.10,.12,a,.15*j);
  }
  if(id==='solar_kiln')for(let i=0;i<26;i++){
    const a=i*2.39996,R=squareRim(r+47+(i%3)*17,a);
    k.put('facet',i%2?'#a57578':'#b18079',R*Math.cos(a),-5.7,R*Math.sin(a),13+i%5,5.5+i%4,10+i%6,0,a);
  }
  if(id==='solar_kiln')for(let i=0;i<13;i++){
    const a=-1.15+i*.19, b=a+.19, [x,z]=squareRimPoint(r+9,a),[X,Z]=squareRimPoint(r+9,b);
    k.box('#8c695e',x,2.05,z,.46,4.1,.46);
    for(const y of [2.9,3.48])k.spar('#c18c61',x,y,z,X,y,Z,.30);
  }
}

export function serviceMarkers(id){
  const c=document.createElement("canvas");c.width=1024;c.height=160;
  const g=c.getContext("2d"),dock=id==="polar_dock",race=id==="lunar_velodrome";
  for(let i=0;i<8;i++){
    const x=i%4*256,y=Math.floor(i/4)*80;
    g.fillStyle=dock?"#293e4b":race?"#31526a":"#d8e6e4";g.fillRect(x,y,256,80);
    g.fillStyle=dock?"#f6b969":race?"#e49a74":"#e8b24e";g.fillRect(x+6,y+6,12,68);
    g.fillStyle=dock||race?"#ede5cd":"#344e65";g.font="bold 42px sans-serif";
    g.fillText((dock?"PD":race?"GRID":"WIND")+" "+String(i+1).padStart(2,"0"),x+29,y+55);
  }
  const map=new CanvasTexture(c);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  const material=new MeshBasicMaterial({map});
  material.onBeforeCompile=shader=>{
    shader.vertexShader="attribute float markerCell;\n"+shader.vertexShader.replace("#include <uv_vertex>",
      "#include <uv_vertex>\n vMapUv=(vMapUv+vec2(mod(markerCell,4.),1.-floor(markerCell*.25)))*vec2(.25,.5);");
  };
  return material;
}
