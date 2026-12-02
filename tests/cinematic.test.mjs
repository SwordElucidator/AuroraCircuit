import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4, PerspectiveCamera, Object3D, Vector3, Euler, Box3, Mesh, BufferGeometry, Float32BufferAttribute} from "three";
import {MatchLoading, rosterAssets, fighterUrl, evictInactive} from "../web/match-loading.js";
import {heroBeat} from "../web/action-camera.js";
import {placeHeroLens} from "../web/hero-portrait.js";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {featuredPilot} from "../web/result-board.js";
import {faceLandmarks} from "../web/face-landmarks.js";
import {expressionPose, bindHurtFace} from "../web/hurt-face.js";
import {gzipSync} from "node:zlib";

test("briefing counts decoded payload bytes exactly once across chunks and unknown lengths",()=>{
  const frames=[], p=new MatchLoading(row=>frames.push(row));
  for(let i=0;i<3;i++)p.stageReady();
  p.models(["mesh","lod"]);p.transfer("mesh",20,100,false);p.transfer("mesh",100,100,true);
  p.transfer("lod",17,0,false);p.transfer("lod",36,0,true);
  p.warmup();p.complete();
  assert.equal(frames.at(-1).bytes,136);assert.equal(frames.at(-1).percent,100);
  for(let i=1;i<frames.length;i++)assert.ok(frames[i].percent>=frames[i-1].percent);
});
test("warm rematch and mirror seats share models and only fetch the selected quality tier",()=>{
  const paths=[...rosterAssets(["mecha_s","mecha_s","yura","yura"])];
  assert.equal(paths.length,3);assert.equal(paths[1],fighterUrl("iron_angel",1.3));
  assert.ok(paths[2].endsWith("/standard/yura.glb"));
  assert.ok([...rosterAssets(["yura"],1.3)][0].endsWith("/high/yura.glb"));
  const frames=[],p=new MatchLoading(row=>frames.push(row));
  p.models([]);p.warmup();p.complete();assert.equal(frames.at(-1).bytes,0);
});
test("retiring pending models disposes only departed ownership once after resolution",async()=>{
  let resolve;
  const old=new Promise(r=>{resolve=r}),live=Promise.resolve("live"),freed=[];
  const cache=new Map([["departed",old],["ready",Promise.resolve("ready")],["live",live]]);
  evictInactive(cache,new Set(["live"]),v=>freed.push(v));
  evictInactive(cache,new Set(["live"]),v=>freed.push(v));
  assert.deepEqual([...cache.keys()],["live"]);resolve("old");await old;
  assert.deepEqual(freed,["ready","old"]);assert.equal(cache.get("live"),live);
});
test("sortie light rises during the opening and the chase is back on the control beat",()=>{
  const a={slot:1};
  assert.equal(heroBeat(a,0,0,null,false).light,.75);
  assert.ok(heroBeat(a,25,0,null,false).light===1);
  assert.equal(heroBeat(a,36,0,null,false),null);assert.equal(heroBeat(a,6,0,null,true),null);
});
test("burst flash yields to the card and a finisher gets only its initial startup shot",()=>{
  const move={startup_ticks:19},a={slot:1,frame:2,ultimate:move,move};
  assert.equal(heroBeat(a,90,0,{remaining:42,casts:[{slot:1}]},false).kind,"burst");
  assert.equal(heroBeat(a,90,0,{remaining:33,casts:[{slot:1}]},false),null);
  assert.equal(heroBeat(a,90,0,null,false).kind,"ultimate");
  a.frame=12;assert.equal(heroBeat(a,90,0,null,false),null);
});
test("victory features a winning MVP or surviving team's seat, and the camera holds the source face throughout the shot",()=>{
  const rows=[{team:1,slot:1,mvp:true},{team:0,slot:0},{team:0,slot:2,mvp:true}];
  assert.equal(featuredPilot(rows,0,1),2);assert.equal(featuredPilot(rows.map(s=>({...s,mvp:false})),0,2),2);
  assert.equal(expressionPose({team:0,slot:0,time:20},true).smile,0);
  assert.equal(expressionPose({team:0,slot:0,time:215},true).blink,0);
});
test("portrait camera keeps the horizon level, clips from the head and clears old framing",()=>{
  const head=new Object3D(),model={rig:{head,id:"iron_angel"},root:new Object3D()};
  head.position.set(1,2,3);model.root.rotation.y=.6;
  const lens=new PerspectiveCamera(),clip={clip:()=>.7};
  placeHeroLens(lens,model,1.7,{kind:"victory"},clip,.23);
  assert.ok(lens.view.enabled);assert.ok(lens.position.distanceTo(head.getWorldPosition(new Vector3()))<.71);
  placeHeroLens(lens,model,1.7,{kind:"ultimate"},clip);
  assert.equal(lens.view.enabled,false);
  assert.ok(Math.abs(new Euler().setFromQuaternion(lens.quaternion,"YXZ").z)<1e-8);
});
test("Yukishiro's victory portrait takes the opposite shoulder and frames more of her outfit",()=>{
  const root=new Object3D(),head=new Object3D(),camera=new PerspectiveCamera();
  root.add(head);head.position.y=1.7;
  const model={root,rig:{head,id:"pyro_f"}},terrain={clip:(_point,_ray,d)=>d};
  for(const aspect of [1.6,.54]){
    placeHeroLens(camera,model,aspect,{kind:"sortie",age:35},terrain);
    const headAt=head.getWorldPosition(new Vector3()),intro=camera.position.clone().sub(headAt);
    placeHeroLens(camera,model,aspect,{kind:"victory"},terrain,aspect>1?.235:0);
    const victory=camera.position.clone().sub(headAt),face=headAt.clone().project(camera);
    assert.ok(intro.x<0 && victory.x>0 && victory.y>0);
    assert.ok(victory.length()>intro.length()*1.4);
    assert.ok(Math.abs(face.x)<.6 && face.y>0 && face.y<.6);
  }
});
test("sortie and awakening follow head height in widescreen and narrow seats",()=>{
  const root=new Object3D(),head=new Object3D(),lens=new PerspectiveCamera(),terrain=new ArenaTerrain();
  root.add(head);head.position.y=1.7;root.position.set(4,9,-3);root.rotation.y=-1.1;
  for(const kind of ["sortie","burst"]) for(const aspect of [16/9,8/9,.45]){
    lens.setViewOffset(1600,900,250,0,1600,900);
    assert.ok(placeHeroLens(lens,{root,rig:{head,id:"rin"}},aspect,{kind},terrain));
    assert.equal(lens.view.enabled,false);
    const anchor=head.getWorldPosition(new Vector3()),eye=lens.position.clone().sub(anchor);
    assert.ok(eye.length()<1.85 && eye.setY(0).normalize().dot(root.getWorldDirection(new Vector3()))>.9);
    assert.ok(Math.abs(anchor.project(lens).y)<.2);
    assert.ok(root.getWorldPosition(new Vector3()).project(lens).y < -1);
  }
});
test("a blocked portrait tries the other shoulder and preserves the chase camera in an enclosure",()=>{
  const root=new Object3D(),head=new Object3D(),lens=new PerspectiveCamera();
  root.add(head);head.position.y=1.7;
  const model={root,rig:{head,id:"meridian"}};
  for(const kind of ["sortie","burst","ultimate","victory"]){
    assert.ok(placeHeroLens(lens,model,1.7,{kind},{clip:(point,ray,max)=>ray.x<0?max:.2}));
    assert.ok(lens.position.x<0);
    if(kind==="victory") continue;
    const before=lens.matrixWorld.clone();
    assert.equal(placeHeroLens(lens,model,1.7,{kind},{clip:()=>.2}),false);
    assert.ok(lens.matrixWorld.equals(before));
  }
});
test("offline fighter streams replay the same compressed member without a permanent Blob URL",async()=>{
  const bytes=Buffer.alloc(180000);for(let i=0;i<bytes.length;i++)bytes[i]=i%239;
  globalThis.__AF_PACK__={"assets/unit.glb":gzipSync(bytes).toString("base64")};
  try{
    const {readAsset:read}=await import("../web/assets.js?offline-unit");
    for(let n=0;n<2;n++)assert.deepEqual(Buffer.from(await read("assets/unit.glb",{transfer(){}})),bytes);
    assert.ok(globalThis.__AF_PACK__["assets/unit.glb"]);
  }finally{delete globalThis.__AF_PACK__}
});

test("eight-slot mirror picks keep shared skin buffers until the final compact owner retires",()=>{
  const [eye] = faceLandmarks.rin;
  const source = new BufferGeometry().setAttribute("position",new Float32BufferAttribute(
    [...eye,eye[0],eye[1]+.01,eye[2],0,0,0],3));
  source.setIndex([0,1,2]);
  source.setAttribute("uv",new Float32BufferAttribute([0,0,1,1,.5,.5],2));
  const pair = [new Mesh(source),new Mesh(source)], releases=[];
  for (const mesh of pair) {
    assert.ok(bindHurtFace(mesh,"rin",true));
    mesh.geometry.addEventListener("dispose",({target})=>{
      assert.equal(target.index,source.index);
      assert.equal(target.attributes.uv,source.attributes.uv);
      releases.push(target);
    });
  }
  pair[0].geometry.dispose();pair[0].geometry.dispose();
  assert.equal(releases.length,0);
  pair[1].geometry.dispose();pair[1].geometry.dispose();
  assert.deepEqual(releases,pair.map(m=>m.geometry));
});

test("the face lens uses the current attached bind transform on the first world frame",async()=>{
  const {SkinnedMesh,Bone,Skeleton}=await import("three");
  const root=new Object3D(), mesh=new SkinnedMesh(), head=new Bone();
  root.add(mesh,head);head.position.y=1.6;root.updateMatrixWorld(true);
  mesh.bind(new Skeleton([head]));
  root.position.set(7,2,-14);root.rotation.y=1.1;
  const frame={center:new Vector3(0,1.6,.1),front:new Vector3(0,0,1)};
  const model={root,rig:{head,id:"rin"},portrait:{mesh,frame,index:0}};
  const camera=new PerspectiveCamera();
  assert.ok(placeHeroLens(camera,model,1.7,{kind:"sortie"},{clip:(_p,_q,d)=>d}));
  const face=root.localToWorld(frame.center.clone());
  // Compare with the same camera on an identity transform. The first attached
  // frame must translate and rotate with the fighter, including its eye offset.
  const identity=new PerspectiveCamera(),referenceHead=new Object3D(),referenceRoot=new Object3D();
  referenceRoot.add(referenceHead);referenceHead.position.copy(frame.center);
  placeHeroLens(identity,{root:referenceRoot,rig:{head:referenceHead,id:"rin"}},1.7,{kind:"sortie"},{clip:(_p,_q,d)=>d});
  assert.ok(camera.position.distanceTo(root.localToWorld(identity.position.clone()))<1e-6);
  assert.ok(Math.abs(face.project(camera).x)<.01);
});

test("portrait LOD belongs to the focused seat, and four seats share the middle budget",async()=>{
  const {bindMainLod}=await import("../web/main-lod.js");
  const geo=new BufferGeometry(), root=new Object3D(), mesh=new Mesh(geo);
  const ranges=[[0,600000],[600000,80000],[680000,30000],[710000,10000]];
  geo.userData.fighterRanges=ranges;
  const renderer={getCurrentViewport:v=>v.set(0,0,1920,1080),getPixelRatio:()=>1};
  const view={portraitSubject:root,splitCount:1},camera=new PerspectiveCamera(35,1,.1,100);
  camera.position.set(0,1,1);camera.updateMatrixWorld();
  bindMainLod(mesh,root,view);
  const draw=()=>{mesh.onBeforeRender(renderer,null,camera);return [geo.drawRange.start,geo.drawRange.count]};
  assert.deepEqual(draw(),ranges[0]);
  root.userData.nearPortrait=true;assert.deepEqual(draw(),ranges[1]);
  root.userData.nearPortrait=false;assert.deepEqual(draw(),ranges[0]);
  view.portraitSubject=null;assert.deepEqual(draw(),ranges[1]);
  view.portraitSubject=root;view.splitCount=4;assert.deepEqual(draw(),ranges[2]);
  mesh.onBeforeShadow();assert.equal(geo.drawRange.start,ranges[3][0]);mesh.onAfterShadow();
  assert.equal(geo.drawRange.start,ranges[2][0]);
});

test("all 16 native-source assets express actual triangle budgets in both tiers",async()=>{
  const {open}=await import("node:fs/promises");
  const nativeReplacements={
    ak_amiya:["Amiya_v2",2592878], eleanor:["Eleanor_v2",3137748], rin:["Rin_v2",1605856], sylvie:["sylvie_v2",4815292],
    meridian:["Silver_Meridian_20261128_texture",1477956],
    polearm_z:["queue_v2",3465102],suzune:["Suzune_v2",4232280],dual_k:["Volta_v2",947098],yura:["Yura_v2",3563988],
    mecha_s_human:["Lily_v2",2896406],knight_x:["Mareel",4235726],pyro_f:["Yuki_v2",2861678],
  };
  for(const [tier,caps] of [["standard",[600000,80000,30000,10000]],["high",[2300000,120000,40000,15000]]]){
    assert.equal(Object.keys(faceLandmarks).length,16);
    for(const id of Object.keys(faceLandmarks)){
      const path=id==="ak_amiya" ? "../assets/packages/arknights/fighters/ak_amiya/models/"+tier+"/ak_amiya.glb" : "../assets/fighters/"+tier+"/"+id+".glb";
      const file=await open(new URL(path,import.meta.url));
      try{
        const head=Buffer.alloc(20);await file.read(head,0,20,0);
        const json=Buffer.alloc(head.readUInt32LE(12));await file.read(json,0,json.length,20);
        const d=JSON.parse(json),counts=[0,0,0,0],meta=d.asset.extras;
        assert.match(meta.original.fbx,/\.fbx$/i);assert.match(meta.original.fbxCrc32,/^[a-f0-9]{8}$/);
        assert.equal(meta.tier,tier);
        if(id==="caster_a"){
          assert.match(meta.original.fbx,/Crystal_Veil_Sorceress_20261127/);
          assert.equal(meta.original.originalTriangles,4301650);
          assert.equal(meta.sculptedVertices,0);
          const wrist=d.nodes.find(n=>n.name==="RightHand");
          assert.ok(wrist.children.some(i=>d.nodes[i].name==="RightPalmGrip"));
          assert.ok(d.meshes[0].primitives[0].attributes._CAVITY!==undefined);
        }else if(nativeReplacements[id]){
          const [label,sourceCount]=nativeReplacements[id];
          assert.equal(meta.original.archive,"Meshy_AI_"+label+"_fbx.zip");
          assert.equal(meta.original.originalTriangles,sourceCount);
          assert.equal(meta.nativeFaceV2,true);
          if(id==="ak_amiya"){
            assert.equal(meta.original.fbxCrc32,"1b1a0ac1");
            assert.equal(meta.original.diffuseCrc32,"04e03690");
            assert.equal(meta.protectedHandTriangles,51654);
            assert.equal(meta.protectedHeadTriangles,406272);
          }
          if(id==="eleanor"){
            assert.match(meta.original.fbx,/Celestial_Scholar/);
            const material=d.materials[d.meshes[0].primitives[0].material];
            assert.equal(d.images[d.textures[material.normalTexture.index].source].name,"Celestial Scholar tangent normal");
            assert.equal(d.images[d.textures[material.pbrMetallicRoughness.metallicRoughnessTexture.index].source].name,"Celestial Scholar metal and roughness");
          }
          if(id==="dual_k" || id==="ak_amiya")assert.ok(Number.isSafeInteger(meta.sculptedVertices) && meta.sculptedVertices>0);
          else assert.equal(meta.sculptedVertices,0);
          assert.equal(meta.portraitJawV1,undefined);
          if(sourceCount<=caps[0])assert.equal(meta.triangles[0],sourceCount);
          // Some donors have a centimetre armature. Inverse bind pivots must still be in metres.
          const skin=d.skins[0], headIndex=skin.joints.findIndex(j=>d.nodes[j].name==="Head");
          assert.ok(headIndex>=0);
          const a=d.accessors[skin.inverseBindMatrices], view=d.bufferViews[a.bufferView];
          const matrix=Buffer.alloc(64), offset=28+json.length+(view.byteOffset??0)+(a.byteOffset??0)+64*headIndex;
          await file.read(matrix,0,matrix.length,offset);
          const bind=new Matrix4().fromArray(new Float32Array(matrix.buffer,matrix.byteOffset,16)).invert();
          assert.ok(Math.abs(bind.elements[13]-faceLandmarks[id][0][1])<.25,id+" head pivot");
        }else {
          assert.ok(meta.sculptedVertices>100);
        }
        for(const m of d.meshes)for(const p of m.primitives){
          const ranges=[d.accessors[p.indices],...p.extras.battleLodsV1];assert.equal(ranges.length,4);
          for(const [i,l] of ranges.entries())counts[i]+=l.count/3;
        }
        assert.deepEqual(counts,meta.triangles);
        assert.ok(Number.isSafeInteger(meta.original.originalTriangles) && meta.original.originalTriangles>0);
        assert.ok(counts.every((v,i)=>v>0 && v<=Math.min(caps[i],meta.original.originalTriangles)),id+" / "+tier);
      }finally{await file.close();}
    }
  }
});
