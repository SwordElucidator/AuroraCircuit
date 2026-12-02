// A/B the accepted ink shader on a fixed four-camera peak frame. All three
// modes use the same poses, depth map, viewport sizes, draw list and GPU process.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {chromium} from "playwright";
import {driver} from "./ui/shot-benchmark-match.mjs";
import {reviewPage} from "./ui/shot-review-match.mjs";

function install(){
 window.installShotMask=async view=>{
   const {Vector4}=await import("three");
   const r=view.renderer,draw=r.renderBufferDirect,sceneRender=r.render;
   const lenses=[],modes=["accepted","flatRibbonFragment","clipRibbon"],cache=new Map();
   let mode=modes[0],inkDraws=0;
   r.render=function(scene,cam){
     if(scene===view.scene && cam.isPerspectiveCamera){
       lenses.push({cam:cam.clone(),tile:r.getViewport(new Vector4())});
     }
     return sceneRender.apply(this,arguments);
   };
   r.renderBufferDirect=function(cam,scene,g,material,obj,group){
     if(!material.uniforms?.trailWidth || !scene)return draw.apply(this,arguments);
     inkDraws++;
     if(mode===modes[0])return draw.apply(this,arguments);
     let variants=cache.get(material);
     if(!variants){
       const flat=material.clone(),clip=material.clone();
       flat.uniforms=clip.uniforms=material.uniforms;
       flat.fragmentShader=flat.fragmentShader.replace("if(pointRole==1.){","if(pointRole==1.){gl_FragColor=vec4(.5,.3,.8,opacity);return;");
       clip.vertexShader=clip.vertexShader.replace("if(role>=1. && role<1.5){","if(role>=1. && role<1.5){gl_Position=vec4(2.,2.,2.,1.);return;");
       if(flat.fragmentShader===material.fragmentShader || clip.vertexShader===material.vertexShader)throw Error("Ink shader probe missed its branch");
       variants={flatRibbonFragment:flat,clipRibbon:clip};cache.set(material,variants);
     }
     return draw.call(this,cam,scene,g,variants[mode],obj,group);
   };
   window.readShotMask=()=>null;
   window.profileFrozen=async()=>{
     if(lenses.length!==4)throw Error("Expected all four chase cameras");
     const gl=r.getContext(),timer=gl.getExtension("EXT_disjoint_timer_query_webgl2");
     const previous=r.shadowMap.autoUpdate;
     r.render=sceneRender;r.shadowMap.autoUpdate=false;r.setScissorTest(true);
     const queries=[],samples=[];
     try{
       for(let round=-3;round<48;round++){
         const k=(round+3)%6;
         for(let j=0;j<3;j++){
           mode=modes[k<3?(k+j)%3:(k-j+3)%3];inkDraws=0;
           const query=round>=0?gl.createQuery():null;
           if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
           for(const {cam,tile} of lenses){r.setViewport(tile);r.setScissor(tile);r.render(view.scene,cam);}
           if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push(query);samples.push({round,mode,inkDraws});}
           gl.finish();
         }
         await new Promise(requestAnimationFrame);
       }
       while(!gl.getQueryParameter(queries.at(-1),gl.QUERY_RESULT_AVAILABLE))await new Promise(requestAnimationFrame);
       if(gl.getParameter(timer.GPU_DISJOINT_EXT))throw Error("Disjoint GPU clock");
       queries.forEach((q,i)=>{samples[i].ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;gl.deleteQuery(q);});
       return {samples,gl:gl.getError()};
     }finally{
       r.renderBufferDirect=draw;r.shadowMap.autoUpdate=previous;r.setScissorTest(false);
       for(const {flatRibbonFragment,clipRibbon} of cache.values()){flatRibbonFragment.dispose();clipRibbon.dispose();}
     }
   };
 };
}
const [root,out]=process.argv.slice(2),rows=[];
for(const [key,pilots,frame] of [["volley",["sylvie","chloe","caster_a","mecha_s"],95],
   ["mixed",["meridian","yura","polearm_z","suzune"],100]]){
 for(const height of [720,1080]){
  const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--enable-webgl-developer-extensions","--mute-audio"]});
  try{
   const {page,errors}=await reviewPage(browser,root,driver,{width:height===720?1280:1920,height:height+69},1138);
   await page.evaluate(install);
   const match=await page.evaluate(([ids,frame])=>shotBlock(ids,false,{frame,mask:true}),[pilots,frame]);
   const {samples,gl}=await page.evaluate(()=>profileFrozen());
   assert.equal(gl,0);assert.deepEqual(errors,[]);assert.ok(samples.every(s=>s.ms>0 && s.inkDraws===samples[0].inkDraws && s.inkDraws>0));
   const quantile=(v,q)=>v.sort((a,b)=>a-b)[Math.ceil(v.length*q)-1];
   const summary=Object.fromEntries(["accepted","flatRibbonFragment","clipRibbon"].map(mode=>{
     const ms=samples.filter(s=>s.mode===mode).map(s=>s.ms);
     return [mode,{p50:quantile(ms,.5),p95:quantile(ms,.95)}];
   }));
   rows.push({key,height,frame,inkDraws:samples[0].inkDraws,weapons:match.weapons,summary,samples});
   console.log(key,height,summary);
  }finally{await browser.close();}
 }
}
await fs.writeFile(out,JSON.stringify(rows)+"\n");
