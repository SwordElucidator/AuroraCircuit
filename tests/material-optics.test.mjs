import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
import {fighterPalette} from "../web/fighter-material.js";
import {fighterPalettes} from "../web/fighter-colors.js";
import {metalMatcap} from "../web/portrait-lighting.js";

test("each suit has a normalized pigment key and an independently animated emitter",()=>{
  for(const character_id of Object.keys(fighterPalettes)){
    const a=fighterPalette({character_id},"polar_dock"), b=fighterPalette({character_id},"tidal_lock");
    const [r,g,blue,floor]=a.circuitKey.value.toArray();
    assert.equal(Math.min(r,g,blue),0);assert.equal(Math.max(r,g,blue),1);
    assert.ok(floor>0 && floor<1);
    assert.deepEqual(a.circuit.value.toArray(),b.circuit.value.toArray());
    a.circuit.value.w=.95;assert.equal(b.circuit.value.w,1);
  }
});

test("the studio map separates the cool overhead strip, platinum edge and dark field",()=>{
  const {data,width}=metalMatcap().image;
  const rgb=(v)=>{const i=4*(width*Math.floor((v+1)*width/2)+width/2);return [...data.slice(i,i+3)];};
  const [shadow,sky,edge,floor]=[-.25,.32,.48,-.65].map(rgb);
  assert.ok(sky[2]>sky[0]+45 && edge.every(x=>x>210));
  assert.ok(shadow.every(x=>x<30) && floor[0]>shadow[0]+24 && floor[0]<sky[0]);
});

// On a black swatch any point-light colour must come from specular.
test("both WebGL contexts compile and separate pigment, clearcoat and point-light returns",
  {timeout:60000},async()=>{
    const executablePath=chromium.executablePath();
    const launch=existsSync(executablePath)?{executablePath}:{channel:"chrome"};
    const browser=await chromium.launch({...launch,headless:true});
    try{
      for(const backend of ["webgl2","webgl","webgl2-compact"]){
        const page=await browser.newPage(), errors=[];
        page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
        page.on("pageerror",e=>errors.push(e.message));
        await page.route("http://optics.test/**",async route=>{
          const file=new URL(route.request().url()).pathname;
          if(file==="/")return route.fulfill({contentType:"text/html",body:'<link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>'});
          await route.fulfill({contentType:"text/javascript",body:await readFile(new URL(".."+file,import.meta.url))});
        });
        await page.goto("http://optics.test/");
        const result=await page.evaluate(async backend=>{
          const legacy=backend==="webgl";
          const T=await import("three");
          const {dressEquipment,dressHuman,fighterPalette}=await import("/web/fighter-material.js");
          const canvas=document.createElement("canvas");
          const gl=canvas.getContext(legacy?"webgl":"webgl2",{antialias:false});
          const renderer=new T.WebGLRenderer({canvas,context:gl});
          if(backend==="webgl2-compact")renderer.capabilities.maxAttributes=8;
          renderer.setSize(40,40,false);
          const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.1,10);
          camera.position.z=2;
          const lamp=new T.PointLight(0xff1800,0,10);lamp.position.z=1.8;
          const sun=new T.DirectionalLight(0xffffff,.25);sun.position.set(2,2,.3);
          scene.add(lamp,sun,new T.HemisphereLight(0xffffff,0x222222,.5));
          const palette=fighterPalette({character_id:"caster_a"},"polar_dock");
          const pixel=()=>{
            renderer.render(scene,camera);
            const out=new Uint8Array(4);gl.readPixels(20,20,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);return [...out].slice(0,3);
          };
          function atlas(rgb,head,metal=0,leather=0){
            const g=new T.PlaneGeometry(1,1);
            const add=(key,bytes)=>g.setAttribute(key,new T.Uint8BufferAttribute(Array.from({length:4},()=>bytes).flat(),bytes.length,true));
            add("headRegion",[head,128,128,0]);add("hairShell",[128,128,255,0]);
            add("weave",[metal,0,leather,0]);add("cavity",[0]);
            const map=new T.DataTexture(new Uint8Array([...rgb,255]),1,1);map.needsUpdate=true;
            const mesh=new T.Mesh(g,new T.MeshBasicMaterial({map}));dressHuman(mesh,palette,1,"caster_a",{renderer,sun});
            scene.add(mesh);return mesh;
          }
          const cases={};
          for(const [name,rgb,head] of [["crystal",[73,184,180],0],["face",[73,184,180],255],["white",[244,244,244],0]]){
            const mesh=atlas(rgb,head);
            palette.circuit.value.w=0;const off=pixel();palette.circuit.value.w=1;const on=pixel();
            cases[name]={off,on,compact:!!mesh.material.defines.COMPACT_GARMENT};scene.remove(mesh);
          }
          for(const kind of ["metal","leather","tool"]){
            let mesh;
            if(kind==="tool"){
              mesh=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshToonMaterial({color:0}));
              dressEquipment(mesh,palette,null);scene.add(mesh);
            }else mesh=atlas([0,0,0],0,kind==="metal"?255:0,kind==="leather"?255:0);
            lamp.intensity=0;const off=pixel();lamp.intensity=25;const on=pixel();
            lamp.position.set(1.7,0,.35);const oblique=pixel();lamp.position.set(0,0,1.8);
            cases[kind]={off,on,oblique};scene.remove(mesh);
          }
          // Two identical white workshop materials differ only in their emitted
          // vertex pigment. Render the plain one first to exercise program reuse.
          const {armourWorkshop}=await import("/web/armour-surface.js");
          const panel=new T.Group(), channel=new T.Group(), workshop=armourWorkshop();
          for(const [group,glow] of [[panel,false],[channel,true]])
            workshop.oval(group,0x27dfed,[0,0,0],[.4,.4,.4],[0,0,0],glow);
          workshop.finish();lamp.intensity=0;scene.add(panel);dressEquipment(panel,palette,null);pixel();
          scene.remove(panel);scene.add(channel);dressEquipment(channel,palette,null);
          const luminous=pixel();
          const failure=renderer.info.programs.some(p=>!gl.getProgramParameter(p.program,gl.LINK_STATUS));
          return {cases,luminous,failure,error:gl.getError(),webgl2:renderer.capabilities.isWebGL2};
        },backend);
        assert.deepEqual(errors,[]);
        assert.equal(result.error,0);
        assert.equal(result.failure,false);
        assert.equal(result.webgl2,backend!=="webgl");
        assert.ok(result.luminous[2]>result.luminous[0]+55,"lamp should retain its authored cyan pigment");
        const {crystal,face,white,...surfaces}=result.cases;
        assert.equal(crystal.compact,backend!=="webgl2");assert.ok(crystal.on[2]>crystal.off[2]+15);
        assert.deepEqual(face.on,face.off);assert.deepEqual(white.on,white.off);
        for(const [kind,{off,on,oblique}] of Object.entries(surfaces)){
          assert.ok(on[0]>off[0]+16 && on[0]>oblique[0]+10,kind+" "+JSON.stringify({off,on,oblique}));
        }
        await page.close();
      }
    }finally{await browser.close();}
  });
