import test from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {readFileSync} from "node:fs";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {meadowHeight} from "../web/mondstadt-ground.js";
import {projectileClearance} from "../web/projectile-contact.js";
import capture from "../scripts/capture-character-rsi.cjs";

const dir={front:{z:1},back:{z:-1},side:{x:1},neutral:{}};
const cases=[
  ["main_shot","neutral","水纹剑","hydro",12],["charge_shot","neutral","水纹剑·喷发激流","hydro",12],
  ["sub_shot","neutral","风涡剑","wind",8],["sub_shot","front","风息激荡","wind",12],
  ["sub_shot","side","星陨剑","geo",12],["sub_shot","back","岩潮叠嶂","geo",3],
  ["special_shot","neutral","雷影剑","electro",6],["special_shot","front","雷轰电转","electro",12],
  ["special_shot","side","草缘剑","dendro",5],["special_shot","back","偃草若化","dendro",12],
  ["special_melee","neutral","聚冰成锋","cryo",12],["special_melee","side","冰雾剑·栗烈寒星","cryo",12],
  ["special_melee","front","流火剑","pyro",5],["special_melee","back","灼火燎原","pyro",12],
];
test("traveler light flows on stationary surfaces in darkness and stays behind cover in both WebGL modes",async()=>{
  await capture.withBrowser(async(browser,url)=>{
    const page=await browser.newPage();
    try {
      await page.goto(url);
      for(const legacy of [false,true]){
        const failures=await page.evaluate(async legacy=>{
          const [T,{elementArt,placeElementArt}]=await Promise.all([import("three"),import("/web/lumine-art.js")]);
          const canvas=document.createElement("canvas");
          const gl=canvas.getContext(legacy?"webgl":"webgl2",{antialias:false});
          if(!gl)throw Error("No requested WebGL context");
          const r=new T.WebGLRenderer({canvas,context:gl}),size=96;
          const failures=[],room=new T.Scene(),cam=new T.OrthographicCamera(-2,2,2,-2,.1,20);
          cam.position.z=6;r.setSize(size,size,false);
          r.debug.onShaderError=(ctx,program)=>failures.push(ctx.getProgramInfoLog(program));
          const snap=()=>{
            r.render(room,cam);
            const out=new Uint8Array(size*size*4);
            gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,out);
            return out;
          };
          const wall=new T.Mesh(new T.BoxGeometry(6,6,.25),new T.MeshBasicMaterial({color:0x192035}));
          wall.position.z=3;room.add(wall);
          const covered=snap();wall.visible=false;
          const forms=[..."hydro wind geo electro dendro cryo pyro".split(" ").map(element=>[element,"bolt"]),["wind","gravityWell"],["dendro","gravityWell"]];
          for(const [element,type] of forms){
            const s={type,m:{element,field_windup:8,field_radius_m:1},dir:new T.Vector3(1,0,0),pos:new T.Vector3(),radius:.8,floorY:0};
            const obj=elementArt(s);room.add(obj);
            const body=obj.children[0],extra=obj.children[1];
            const fixedFrame=age=>{
              placeElementArt(obj,{...s,age});
              obj.quaternion.identity();body.rotation.set(0,0,0);
              if(type==="bolt")obj.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),s.dir);
              extra.visible=false;return snap();
            };
            const a=fixedFrame(8),b=fixedFrame(16),again=fixedFrame(8);
            let lit=0,moving=0;
            for(let i=0;i<a.length;i+=4){
              if(Math.max(a[i],a[i+1],a[i+2])>185) lit++;
              if(Math.max(...[0,1,2].map(j=>Math.abs(a[i+j]-b[i+j])))>12) moving++;
            }
            if(lit<5||moving<5||!again.every((v,i)=>v===a[i]))failures.push([element,type,lit,moving]);
            extra.visible=true;wall.visible=true;
            if(!snap().every((v,i)=>v===covered[i]))failures.push(element+" visible through cover");
            wall.visible=false;room.remove(obj);
          }
          wall.geometry.dispose();wall.material.dispose();
          if(gl.getError())failures.push("GL error");
          r.dispose();r.forceContextLoss();return failures;
        },legacy);
        assert.deepEqual(failures,[],legacy?"WebGL1":"WebGL2");
      }
    } finally {await page.close();}
  });
});
test("Lumine's loaded model uses illustrated skin, hair, costume and mounted sword surfaces",async()=>{
  await capture.withBrowser(async(browser,url)=>{
    const page=await browser.newPage();
    try {
      await page.goto(url);
      const materials=await page.evaluate(async()=>{
        const [{View},{loadOfficialPackages,mountPackages}]=await Promise.all([import("/web/view.js"),import("/web/fighter-packages.js")]);
        const packs=await loadOfficialPackages(async path=>(await fetch(path)).json());
        mountPackages(packs);
        const entry=packs.flatMap(p=>p.entries).find(f=>f.id==="gi_lumine");
        const canvas=document.body.appendChild(document.createElement("canvas")),view=new View(canvas);
        try {
          const pilot=await view.fighter(entry.id,entry.definition,null,entry.folder+entry.assets.standard);
          const result=[];
          for(const root of [pilot.model,pilot.gear[0].group])root.traverse(mesh=>{
            if(!mesh.isMesh || !mesh.material.map)return;
            const {headRegion,hairShell,weave}=mesh.geometry.attributes;
            const region=mesh.geometry.userData.illustrationRegion;
            const has=(attr,component)=>attr && attr.array.some((v,i)=>i%attr.itemSize===component && v>192);
            result.push({region:region??"sword",toon:!!mesh.material.isMeshToonMaterial,atlas:!!mesh.material.defines.FIGHTER_ATLAS,
              mask:region==="face" ? has(headRegion,3) : region==="hair" ? has(hairShell,3) :
                region==="outfit" ? !!weave && !!mesh.material.defines.BODY_COMPLEXION : true});
          });
          return result;
        } finally {view.dispose();canvas.remove();}
      });
      assert.deepEqual(new Set(materials.map(m=>m.region)),new Set(["face","hair","outfit","sword"]));
      assert.ok(materials.every(m=>m.toon && m.mask && m.atlas===(m.region!=="sword")));
    } finally {await page.close();}
  });
});
test("all fourteen elemental techniques can be selected by match input and damage a target",()=>{
  const elements=new Map();
  for(const [key,input,name,element,range] of cases){
    const w=projectileDuel("gi_lumine",range),[a,b]=w.f;
    const initial=b.hp,ammo=a.ammo[key].n;
    if(key==="charge_shot" || key==="main_shot"){
      const held=key==="charge_shot"?60:1;
      for(let i=0;i<held;i++) w.tick([{held:{main_shot:true}}]);
      w.tick([{releaseShot:true}]);
    } else w.tick([{...dir[input],press:[key]}]);
    assert.equal(a.move?.name,name,key+" "+input);
    assert.equal(a.move.element,element);
    for(let i=0;i<a.kit[key].startup_ticks+12;i++) w.tick();
    if(a.kit[key].ammo_max) assert.equal(a.ammo[key].n,ammo-1,name);
    for(let i=0;i<130;i++) w.tick();
    assert.ok(b.hp<initial,name+" failed to hit");
    elements.set(element,(elements.get(element)??0)+1);
  }
  assert.deepEqual([...elements.values()],Array(7).fill(2));
});
test("both start lines stay level, while the grass banks raise pilots and intercept fire",()=>{
  const stage=JSON.parse(readFileSync(new URL("../assets/packages/arknights/stages/gi_mondstadt/stage.json",import.meta.url)));
  const terrain=new ArenaTerrain().setStage(stage,stage.id);
  for(const spawn of [stage.P1Spawn,stage.EnemySpawn]){
    for(const dz of [-2.4,0,2.4]){
      const p=new Vector3(...spawn);p.z+=dz;assert.equal(terrain.height(p,p),0);
    }
  }
  const hill=new Vector3(-10,0,-16);assert.equal(terrain.height(hill,hill),2.5);
  const start=new Vector3(-10,1,-1),aim=new Vector3(0,0,-1);
  const hit=projectileClearance(terrain,start,aim,14,.15);
  assert.ok(hit>3 && hit<13);
  assert.ok(Math.abs(meadowHeight(-10,-1-hit)-.85)<.01);
});

test("Lumine's third independent primary crosses the same knockdown threshold as rifle peers",()=>{
  for (const id of ["gi_lumine","noel","sylvie","melody","knight_x"]) {
    const w=projectileDuel(id,12),[a,b]=w.f;
    let hp=b.hp;
    const hits=[];
    for(let frame=0;frame<160 && !b.down;frame++) {
      w.tick([{releaseShot:true}]);
      if(b.hp<hp){hits.push({stun:b.stun,down:b.down,dv:b.dv});hp=b.hp;}
    }
    assert.equal(hits.length,3,id);
    assert.deepEqual(hits.slice(0,2).map(h=>[h.stun,h.down]),[[42,0],[42,0]],id);
    assert.ok(hits[2].down>0,id);
    if(id==="gi_lumine")assert.deepEqual(hits.slice(0,2).map(h=>h.dv),[35,70]);
    assert.equal(a.ammo.main_shot.n,a.kit.main_shot.ammo_max-3,id);
  }
});
test("wind and lotus fields release the victim between pulses and carry no caster hitstop",()=>{
  for(const [key,direction] of [["sub_shot","front"],["special_shot","back"]]){
    const w=projectileDuel("gi_lumine",12),[a,b]=w.f;
    w.tick([{...dir[direction],press:[key]}]);let hp=b.hp,hit=0,free=false;
    for(let i=0;i<125;i++){
      w.tick();
      if(b.hp<hp){if(hit++)assert.ok(free,key);free=false;hp=b.hp;assert.equal(a.stop,0);assert.ok(b.stun<=9);}
      else if(hit && !b.stun && !b.stop)free=true;
    }
    assert.ok(hit>=3,key);
  }
});
test("a missed or guarded water shot spends ammo without contributing knockdown",()=>{
  for (const block of [false,true]){
    const w=projectileDuel("gi_lumine",block?12:65),[a,b]=w.f;
    const shield={directionTaps:[{id:"down",x:0,z:1},{id:"up",x:0,z:-1}]};
    w.tick([{releaseShot:true},block?shield:{}]);let blocks=0;
    for(let frame=0;frame<95;frame++){
      w.tick([{},block?{held:{up:true}}:{}]);
      blocks+=w.events.filter(e=>e.type==="shieldBlock").length;
    }
    assert.equal(b.hp,b.def.hp_max);assert.equal(b.dv,0);
    assert.equal(a.ammo.main_shot.n,a.kit.main_shot.ammo_max-1);
    if(block)assert.ok(blocks);
  }
});
