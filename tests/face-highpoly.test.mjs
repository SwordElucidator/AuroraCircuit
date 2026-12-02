import assert from "node:assert/strict";
import test from "node:test";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
import {gunzipSync} from "node:zlib";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {BufferGeometry,Float32BufferAttribute,Mesh} from "three";
import {prepare} from "../web/combat.js";
import {chloeDefinition} from "../web/chloe.js";
import {battleTelemetry} from "../web/battle-hud.js";
import {bindHurtFace,expressionPose,poseHurtFace} from "../web/hurt-face.js";
import {faceThreshold,fringeTexture,facialShadow} from "../web/portrait-lighting.js";
import {portraitLocks} from "../scripts/portrait-lock.mjs";
import {faceLandmarks} from "../web/face-landmarks.js";

const assets=new URL("../assets/",import.meta.url);
test("DeepSeek keeps its saved character key and exposes its exact mixed-case name",async()=>{
  const data=prepare(JSON.parse(await readFile(new URL("game-data.json",assets))));
  assert.equal(chloeDefinition().display_name,"DeepSeek · 大肥鱼");
  assert.equal(data.roster.chloe.character_id,"chloe");
  assert.equal(data.roster.chloe.display_name,"DeepSeek · 大肥鱼");
  assert.equal(data.roster.eleanor.character_id,"eleanor");
  assert.equal(data.roster.eleanor.display_name,"Eleanor");
  const hud=battleTelemetry();
  hud.observe({type:"awaken",a:{def:data.roster.chloe}},128);
  assert.equal(hud.visible("burst",128).who,"DeepSeek · 大肥鱼");
  hud.observe({type:"ultimate",a:{def:data.roster.chloe}},210);
  assert.equal(hud.visible("burst",210).who,"DeepSeek · 大肥鱼");

  // innerText includes the stylesheet's text-transform, even when the roster spelling is correct.
  const executablePath=chromium.executablePath();
  const browser=await chromium.launch(existsSync(executablePath)?{executablePath}:{channel:"chrome"});
  try {
    const page=await browser.newPage();
    await page.addStyleTag({content:await readFile(new URL("../web/ui.css",import.meta.url),"utf8")});
    for(const {character_id,display_name} of [data.roster.chloe,data.roster.eleanor]){
      const rendered=await page.evaluate(({character_id,display_name})=>{
        document.body.innerHTML='<div class="pilot-info"><strong></strong></div>'+
          '<div class="versus-fighter"><strong></strong></div>'+
          '<div class="burst-card"><div class="burst-caption"><small></small></div></div>';
        return [...document.body.children].map(panel=>{
          panel.dataset.fighter=character_id;
          const label=panel.querySelector("strong,small");
          label.textContent=display_name;
          return label.innerText;
        });
      },{character_id,display_name});
      const expected=character_id==="chloe"?"DeepSeek · 大肥鱼":"ELEANOR";
      assert.deepEqual(rendered,[expected,expected,expected]);
    }
  } finally {
    await browser.close();
  }
});

test("the mirrored face threshold has distinct brow, nose and cheek contours at texel centres",()=>{
  const {data,width,height:packedHeight}=fringeTexture("pyro_f").image;
  const height=packedHeight/2;
  const lids=data.subarray(width*height*4);
  assert.ok(lids.some((v,i)=>i%4===3 && v===255) && lids.some((v,i)=>i%4===3 && v===0));
  assert.ok(width>=64 && height>=64);
  for(const x of [3,31,62,95,120])for(const y of [15,42,80]){
    const target=faceThreshold(4*(x+.5)/width-2,3*(y+.5)/height-1.75,true);
    assert.ok(Math.abs(data[4*(width*y+x)+1]/255-target)<=.5/255);
  }
  for(let y=0;y<height;y++){
    for(let x=1;x<width;x++)assert.ok(data[4*(width*y+x)+1]>=data[4*(width*y+x-1)+1]);
  }
  assert.ok(faceThreshold(-.06,-.47,true)>faceThreshold(-.06,.22,true)+.03);
  assert.ok(faceThreshold(-.06,-.47)>faceThreshold(-.06,.22)+.20);
  assert.ok(faceThreshold(-1,-.47)<65/180 && faceThreshold(1,-.47)>65/180);
  assert.match(facialShadow,/sign\(azimuth\)\*face\.x/);
});

test("expressions follow the actor clock, prefer hurt then blink, and deform identically on eight slots",()=>{
  const pilot={slot:0,team:1,time:4,awake:0};
  assert.equal(expressionPose(pilot).blink,1);
  assert.equal(expressionPose({...pilot,slot:1}).blink,0);
  assert.equal(expressionPose({...pilot,time:20,move:{ultimateName:"burst"}},true).fierce,0);
  assert.equal(expressionPose(pilot,true).smile,0);
  const [left,,lip]=faceLandmarks.rin;
  const points=[[...left],[left[0],left[1]+.01,left[2]],[lip[0]+.015,lip[1],lip[2]],lip,[0,0,0]];
  const geometry=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(points.flat(),3));
  const native=new Mesh(geometry),compact=new Mesh(geometry);
  assert.ok(bindHurtFace(native,"rin"));assert.ok(bindHurtFace(compact,"rin",true));
  for(const state of ["blink","fierce","smile"]){
    poseHurtFace([native,compact],0,{[state]:1});
    const target=geometry.morphAttributes.position[native.morphTargetDictionary[state]];
    assert.ok(target.array.some(v=>Math.abs(v)>.0001),state);
    for(let i=0;i<points.length;i++)for(let k=0;k<3;k++){
      const value=compact.geometry.attributes.position.array[i*3+k];
      assert.ok(Math.abs(value-points[i][k]-target.array[3*i+k])<1e-6,state);
    }
    poseHurtFace([native,compact],1,{[state]:1});
    assert.equal(native.morphTargetInfluences[native.morphTargetDictionary[state]],0);
  }
});

test("portrait nose relief is local, symmetric, and calibrated for each face",()=>{
  function relief(id,x,y){
    const {width,height,data}=fringeTexture(id).image;
    const col=Math.floor((x+2)*width/4), row=Math.floor((y+1.75)*height/6);
    return data[4*(width*row+col)+2];
  }
  for(const id of Object.keys(faceLandmarks)){
    assert.ok(relief(id,0,-.55)>32,id);
    assert.equal(relief(id,1,0),0,id);
    assert.equal(relief(id,0,-1.05),0,id);
    assert.equal(relief(id,-.22,-.54),relief(id,.22,-.54),id);
  }
  assert.ok(relief("dual_k",0,-.55)>2*relief("noel",0,-.55));
  assert.equal(relief("unknown",0,-.55),0);
});

test("Rin settles into her drawn expression during the fifteen-frame burst shot",()=>{
  const pilot={slot:0,time:4,def:{character_id:"rin"}};
  const shot=age=>expressionPose(pilot,{kind:"burst",age});
  assert.equal(shot(0).fierce,0);
  assert.ok(shot(4).fierce>0 && shot(4).fierce<shot(8).fierce);
  assert.ok(shot(14).fierce>.3 && shot(14).fierce<shot(8).fierce);
  assert.equal(shot(4).blink,0);
  assert.equal(expressionPose(pilot,{kind:"victory",age:8}).fierce,0);
  const noel={...pilot,def:{character_id:"noel"}};
  const peak=expressionPose(noel,{kind:"burst",age:8}), finish=expressionPose(noel,{kind:"burst",age:14});
  assert.ok(peak.fierce>0 && peak.fierce<shot(8).fierce);
  assert.ok(finish.smile>peak.smile && finish.fierce<peak.fierce);
  assert.equal(expressionPose({...pilot,def:{character_id:"unlisted"}},{kind:"burst",age:8}).fierce,0);
});

test("native high meshes have 4K colour and protected positions survive both main LODs and the four-seat mesh",async()=>{
  const full={sylvie:280000,noel:70000,chloe:2200000,polearm_z:600000,mecha_s_human:600000,pyro_f:500000,caster_a:290000,dual_k:290000,knight_x:300000};
  await MeshoptDecoder.ready;
  for(const id of Object.keys(faceLandmarks).filter(id=>id!=="ak_amiya")){ // Base package legacy sidecars.
    const model=await readFile(new URL("fighters/"+id+".glb",assets)),end=20+model.readUInt32LE(12);
    const doc=JSON.parse(model.toString("utf8",20,end)),bin=model.subarray(end+8);
    const lod=await readFile(new URL("fighters/"+id+".lod",assets));
    let at=4+lod.readUInt32LE(0);
    const entries=JSON.parse(lod.toString("utf8",4,at));
    const weave=gunzipSync(await readFile(new URL("fighters/"+id+".weave",assets)));
    assert.equal(weave.toString("ascii",0,4),"WRB2");
    let seatAt=weave.readUInt32LE(4);
    if(full[id]){
      const triangles=doc.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+doc.accessors[p.indices].count/3,0);
      assert.ok(triangles>=full[id],id+" "+triangles);
      const view=doc.bufferViews[doc.images[0].bufferView],offset=view.byteOffset??0;
      assert.equal(doc.images[0].mimeType,"image/png");
      assert.equal(bin.readUInt32BE(offset+16),4096);assert.equal(bin.readUInt32BE(offset+20),4096);
    }
    let count=0;
    for(const entry of entries){
      const p=doc.meshes[entry.m].primitives[entry.j];
      function accessor(key,Type,n){
        const a=doc.accessors[key],v=doc.bufferViews[a.bufferView];
        assert.equal(v.byteStride??n*Type.BYTES_PER_ELEMENT,n*Type.BYTES_PER_ELEMENT);
        return new Type(bin.buffer,bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),a.count*n);
      }
      const pos=accessor(p.attributes.POSITION,Float32Array,3);
      const indices=accessor(p.indices,doc.accessors[p.indices].componentType===5125?Uint32Array:Uint16Array,1);
      const locked=portraitLocks(id,pos,indices),protectedIDs=[];
      for(let i=0;i<locked.length;i++)if(locked[i])protectedIDs.push(i);
      assert.equal(protectedIDs.length,entry.protectedVertices);
      count+=protectedIDs.length;
      const key=i=>pos[3*i]+","+pos[3*i+1]+","+pos[3*i+2];
      function checkPositions(encoded,count,level){
        const reduced=new Uint32Array(count);
        MeshoptDecoder.decodeIndexBuffer(new Uint8Array(reduced.buffer),count,4,encoded);
        const present=new Uint8Array(pos.length/3);
        for(const i of reduced){
          if(i>=present.length)assert.fail(id+" out-of-range index in "+level);
          present[i]=1;
        }
        const missing=protectedIDs.filter(i=>!present[i]);
        if(missing.length){
          const coincident=new Set();
          for(let i=0;i<present.length;i++)if(present[i])coincident.add(key(i));
          assert.ok(missing.every(i=>coincident.has(key(i))),id+" lost a locked position in "+level);
        }
      }
      for(const [level,stream] of entry.levels.entries()){
        if(level<2)checkPositions(lod.subarray(at,at+stream.bytes),stream.count,"LOD"+(level+1));
        at+=stream.bytes;
      }
      assert.equal(weave.readUInt16LE(seatAt),entry.m);
      assert.equal(weave.readUInt16LE(seatAt+2),entry.j);
      const seatCount=weave.readUInt32LE(seatAt+4),size=weave.readUInt32LE(seatAt+8);
      seatAt+=12;
      checkPositions(weave.subarray(seatAt,seatAt+size),seatCount,"four-seat mesh");
      seatAt+=size;
    }
    assert.ok(count>100,id);
    assert.equal(at,lod.length);
    assert.equal(seatAt,weave.length);
  }
});
