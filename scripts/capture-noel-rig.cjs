// Isolate the production skin in a studio and stress its real Standard-24 joint hierarchy.
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");
const [url,out="media/rsi-noel/rig",id="noel"]=process.argv.slice(2);
(async()=>{
  const b=await chromium.launch({channel:"chrome",args:["--use-angle=metal"]});
  fs.mkdirSync(out,{recursive:true});
  try{
    const p=await b.newPage();
    await p.route(url,r=>r.fulfill({contentType:"text/html",body:'<link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas></canvas>'}));
    await p.goto(url);
    const result=await p.evaluate(async(id)=>{
      const [T,{View},{prepare,Match}]=await Promise.all([import("three"),import("/web/view.js"),import("/web/combat.js")]);
      const v=new View(document.querySelector("canvas")),data=prepare(await fetch("/assets/game-data.json").then(r=>r.json()));
      await v.load(data,[id,"rin"],"tidal_lock");
      const w=new Match(data,[id,"rin"],data.stages.tidal_lock,v);v.draw(w,1/60);
      const body=v.models[0].model,s=new T.Scene(),c=new T.PerspectiveCamera(34,1,.03,50);
      s.background=new T.Color("#263549");s.add(body);
      s.add(new T.HemisphereLight(0xfffaff,0x93acc8,2));
      const light=new T.DirectionalLight(0xfff5df,2);light.position.set(-2,4,3);s.add(light);
      const mesh=v.models[0].faceMeshes[0],bones=mesh.skeleton.bones;
      // The original LOD hook measures the match root, which is outside the studio.
      mesh.onBeforeRender=()=>mesh.geometry.setDrawRange(...mesh.geometry.userData.mainLods[0]);
      for(const bone of bones)bone.rotation.set(0,0,0);
      const base=bones.map(b=>b.quaternion.clone());
      v.renderer.setScissorTest(false);v.renderer.setPixelRatio(1);v.renderer.setSize(900,900,false);
      const frames={};
      const poses=[
        ["rest",[],[.75,1.35,3.65],[0,.97,0]],
        ["right-guard",[["RightArm",-1.5,0,-.55],["RightForeArm",-1.0,.25,0],["Head",-.2,.2,0]],[1.6,1.7,3.1],[0,1,0]],
        ["left-point",[["LeftArm",-1.25,.48,1.0],["LeftForeArm",-.62,0,0],["Head",.12,-.26,0]],[-1.2,1.7,3.25],[0,1,0]],
        ["stride",[["LeftUpLeg",-1.18,0,.12],["LeftLeg",1.52,0,0],["RightUpLeg",.7,0,-.12],["RightLeg",.39,0,0],["Spine",0,.57,0]],[2.3,1.35,2.75],[0,.97,0]],
        ["squat",[["LeftUpLeg",-1.05,0,.13],["RightUpLeg",-1.05,0,-.13],["LeftLeg",1.9,0,0],["RightLeg",1.9,0,0],["Spine",.38,0,0]],[2.35,1.35,2.45],[0,.99,0]],
        ["skirt",[["LeftUpLeg",-.8,0,.12],["RightUpLeg",.64,0,-.14],["Spine",0,-.4,0]],[-1.45,.95,1.37],[0,.75,0]],
        ["hair",[["Head",-.39,.65,0],["RightArm",-1.62,0,-.73]],[-1.45,1.76,1.75],[0,1.38,0]],
        ["chin-down",[["Head",.52,-.12,0]],[.28,1.75,1.10],[0,1.54,0]],
        ["chin-up",[["Head",-.45,.08,0]],[.28,1.75,1.10],[0,1.54,0]],
        ["backflip",[["LeftUpLeg",-1,0,0],["LeftLeg",1.9,0,0],["RightUpLeg",-.75,0,0],["RightLeg",1.38,0,0],["Hips",-2.48,0,0]],[1.7,1.51,2.95],[0,1.02,0]],
      ];
      if (id==="sylvie")poses.push(
        ["overhead",[["RightArm",-.3,0,-2.58],["LeftArm",-.3,0,2.58]],[-.43,1.65,2.82],[0,1.22,0]],
        ["sword-cut",[["Spine",.13,-.46,0],["RightArm",-1.4,.5,-.82],["RightForeArm",-.26,.4,0]],[-1.45,1.6,2.10],[0,1.32,.02]],
        ["shield-raise",[["Spine",0,.22,0],["LeftArm",-1.21,-.24,.43],["LeftForeArm",-1.06,-.43,.22]],[1.3,1.6,2.05],[0,1.32,.02]],
        ["axilla",[["RightArm",-.45,0,-2.26],["Head",.1,.22,0]],[-.80,1.16,.84],[-.08,1.36,0]],
      );
      for(const [name,joints,eye,aim] of poses) {
        bones.forEach((b,i)=>b.quaternion.copy(base[i]));
        for(const [name,x,y,z] of joints)body.getObjectByName(name).rotation.set(x,y,z);
        body.updateMatrixWorld(true);v.poseSerial++;mesh.skeleton.update();
        c.position.set(...eye);c.lookAt(...aim);v.renderer.render(s,c);
        frames[name]=v.canvas.toDataURL("image/jpeg",.95).split(",")[1];
      }
      const gl=v.renderer.getContext().getError();v.dispose();return {frames,gl};
    },id);
    for(const [name,bytes] of Object.entries(result.frames))fs.writeFileSync(path.join(out,name+".jpg"),Buffer.from(bytes,"base64"));
    if(result.gl)throw Error("GL "+result.gl);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
