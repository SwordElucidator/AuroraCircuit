// Inspect the production four-camera volley and mixed load at peak concurrency.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
import {driver} from "./ui/shot-benchmark-match.mjs";
import {reviewPage} from "./ui/shot-review-match.mjs";

function maskProbe(){
 window.installShotMask=async(view)=>{
   const T=await import("three"),renderer=view.renderer,original=renderer.renderBufferDirect;
   const programs=new Map();
   view.scene.background=new T.Color(0);
   renderer.renderBufferDirect=function(camera,scene,geometry,material,object,group){
     if(!scene || !camera.isPerspectiveCamera)return original.apply(this,arguments);
     if(!material.uniforms?.path){
       const saved=material.colorWrite;
       try{material.colorWrite=false;return original.apply(this,arguments);}
       finally{material.colorWrite=saved;}
     }
     // Count rasterized fragments before the production shader's alpha discard.
     // Red counts the twelve ink cells; green counts the other path billboards.
     let mask=programs.get(material);
     if(!mask){
       mask=new T.ShaderMaterial({defines:material.defines,uniforms:material.uniforms,vertexShader:material.vertexShader,
         fragmentShader:`varying float pointRole;
           void main(){
             #ifdef INK_TRAIL
               if(pointRole==1.){gl_FragColor=vec4(8./255.,0.,0.,1.);return;}
             #endif
             gl_FragColor=vec4(0.,8./255.,0.,1.);
           }`,
         side:material.side,depthTest:material.depthTest,depthWrite:false,transparent:true,toneMapped:false,
         blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor});
       programs.set(material,mask);
     }
     return original.call(this,camera,scene,geometry,mask,object,group);
   };
   window.readShotMask=gl=>{
     const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight,data=new Uint8Array(width*height*4);
     gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
     const stats=[0,1].map(channel=>{
       let covered=0,total=0,peak=0,saturated=0;
       for(let i=channel;i<data.length;i+=4){
         const sample=data[i];if(!sample)continue;
         covered++;total+=sample/8;peak=Math.max(peak,sample/8);if(sample===255)saturated++;
       }
       return {covered,coverage:covered/(width*height),fragments:total,peak,saturated};
     });
     renderer.renderBufferDirect=original;
     for(const m of programs.values())m.dispose();
     return {ribbon:stats[0],otherParticles:stats[1]};
   };
 };
}
const [accepted,candidate,out]=process.argv.slice(2);
await fs.mkdir(out,{recursive:true});
const result=[];
for(const [key,pilots,frame] of [
  ["volley",["sylvie","chloe","caster_a","mecha_s"],95],
  ["mixed",["meridian","yura","polearm_z","suzune"],100]]){
 for(const [height,label,root,mask] of [[1080,"accepted",accepted,false],[1080,"optimized",candidate,false],
                                        [720,"mask",accepted,true],[1080,"mask",accepted,true]]){
   const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--enable-webgl-developer-extensions","--mute-audio"]});
   try{
     const {page,errors}=await reviewPage(browser,root,driver,{width:height===720?1280:1920,height:height+69},1138);
     if(mask)await page.evaluate(maskProbe);
     const sample=await page.evaluate(([ids,frame,mask])=>shotBlock(ids,false,{frame,mask}),[pilots,frame,mask]);
     assert.deepEqual(errors,[]);assert.equal(sample.gl,0);assert.equal(sample.size[1],height);
     if(sample.image){
       await fs.writeFile(path.join(out,key+"-"+label+".png"),Buffer.from(sample.image.split(",")[1],"base64"));
       delete sample.image;
     }
     result.push({key,height,label,...sample});
     console.log(key,height,label,sample.weapons.length,sample.mask);
   }finally{await browser.close();}
 }
 const [a,b]=result.filter(s=>s.key===key && s.label!=="mask");
 assert.deepEqual(a.weapons,b.weapons);
}
await fs.writeFile(path.join(out,"samples.json"),JSON.stringify(result,null,2)+"\n");
