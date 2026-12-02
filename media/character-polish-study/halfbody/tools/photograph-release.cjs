// Render four native 1180 × 664 views from the embedded game and its own GLBs.
const fs=require("node:fs/promises"),path=require("node:path"),{pathToFileURL}=require("node:url");
const {chromium}=require(process.cwd()+"/node_modules/playwright");
const home=require(process.cwd()+"/scripts/ui/open-game-home.cjs");
const root=path.resolve("media/character-polish-study/halfbody");
const expose=require("./release-bindings.cjs");
async function photograph({id,iron,tier,fit}){
 const {View,Match,data}=globalThis.halfRenderAPI();
 const canvas=document.createElement("canvas");canvas.style.cssText="width:1180px;height:664px";document.body.append(canvas);
 const v=new View(canvas);v.setQuality(tier==="high"?1.3:1);
 const urls=[];const fetchModel=v.gltf.bind(v);v.gltf=(url,...rest)=>{urls.push(url);return fetchModel(url,...rest);};
 await v.load(data,[id,id==="rin"?"yura":"rin"],"polar_dock");
 const w=new Match(data,[id,id==="rin"?"yura":"rin"],data.stages.polar_dock,v),[a,b]=w.f;
 a.pos.set(0,0,8);b.pos.set(0,0,24);a.face.set(0,0,1);b.face.set(0,0,-1);if(iron)a.transform(true);
 const m=iron?v.models[0].alt:v.models[0],re=v.renderer;const setRatio=re.setPixelRatio.bind(re);re.setPixelRatio=()=>setRatio(1);re.setPixelRatio(1);
 const limits=fit,pics={},meta={},orig=re.render.bind(re);let pose=null,which="";
 const cam=new v.renderCamera.constructor(34,1180/664,.08,650);
 re.render=(scene,camera)=>{
  if(scene!==v.scene || !camera.isPerspectiveCamera)return orig(scene,camera);
  if(pose!==null){
   const x=a.pos.x,y=a.pos.y,z=a.pos.z;
   const {fy,dist}=limits;
   cam.position.set(x+dist*Math.sin(pose),y+fy+.055,z+dist*Math.cos(pose));cam.lookAt(x,y+fy,z);cam.updateMatrixWorld();cam.layers.mask=camera.layers.mask;
   // The inspection lens selects near geometry while the normal simulation and production shader run.
   const owner=v.portraitSubject,light=m.palette?.portraitLight,val=light?.value;v.portraitSubject=m.root;if(light)light.value=1;
   try{orig(scene,cam);}finally{v.portraitSubject=owner;if(light)light.value=val;}
   camera=cam;
  }else orig(scene,camera);
  if(which)meta[which]={matrix:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray(),head:m.rig.head.matrixWorld.toArray()};
 };
 function step(press){v.captureMotion(w);w.tick([press?{press:["awaken"]}:{},{}]);v.events(w.events);v.draw(w,1/60,[0]);}
 function grab(name,yaw){which=name;pose=yaw;v.draw(w,0,[0]);pics[name]=canvas.toDataURL("image/png").split(",")[1];which="";}
 for(let i=0;i<20;i++)step(false);grab("front",0);grab("quarter",.32);
 pose=null;a.aw=a.def.awaken_max;for(let i=0;i<8;i++)step(i===0);if(v.beats.get(0)?.kind!=="burst")throw Error("No EX");
 grab("ex-live",null);grab("ex-half",.12);

 if(!urls.some(u=>u.includes("/"+tier+"/"))||canvas.width!==1180||canvas.height!==664||re.getContext().getError())throw Error("Capture mismatch");
 const mats=[];m.model.traverse(o=>{if(o.isMesh)for(const mat of [].concat(o.material))mats.push([!!mat.transparent,mat.alphaTest,mat.map?.format]);});
 return {pics,meta,urls,mats,fit:limits};
}

(async()=>{
 const [file,out,tier,...selection]=process.argv.slice(2);
 if(!file || !out || !["high","standard"].includes(tier))throw Error("Usage: node tools/photograph-release.cjs <html> <output> <high|standard> [actor ...]");
 const setup=JSON.parse(await fs.readFile(path.join(root,"capture-audit.json")));
 const looks=selection.length?selection:Object.keys(setup.looks);
 const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--mute-audio"]});
 try{for(const actor of looks){
  const context=await browser.newContext({offline:true,viewport:{width:1180,height:664},deviceScaleFactor:1}),errors=[];
  try{
   const page=await context.newPage();
   page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
   page.on("request",q=>{if(q.url().startsWith("http"))errors.push(q.url());});
   await home(page,pathToFileURL(path.resolve(file)).href,{waitUntil:"domcontentloaded",timeout:180000});await expose(page);
   await page.evaluate(()=>{let s=99881;Math.random=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);});
   const result=await page.evaluate(photograph,{id:actor==="iron"?"mecha_s":actor,iron:actor==="iron",tier,fit:setup.looks[actor][tier].fit});
   if(errors.length)throw Error(errors.join("\n"));
   const dir=path.join(out,actor,tier);await fs.mkdir(dir,{recursive:true});
   for(const [k,img] of Object.entries(result.pics))await fs.writeFile(path.join(dir,k+".png"),Buffer.from(img,"base64"));
   delete result.pics;await fs.writeFile(path.join(dir,"capture.json"),JSON.stringify(result));
   console.log(actor,tier);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
