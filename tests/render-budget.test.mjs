import test from "node:test";
import assert from "node:assert/strict";
import {preferences,save} from "../web/input.js";
import {fighterModels,rosterAssets} from "../web/match-loading.js";
import {DuelFrameBudget,backingRatio} from "../web/frame-budget.js";
import {compileCombatScene} from "../web/combat-warmup.js";
import {measureDuelBudget,verifyDuelBudget} from "../scripts/measure-duel-budget.mjs";

test("quality saves exactly three tiers and both lower tiers share standard models", t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const storage=new Map();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:key=>storage.get(key),setItem:(key,val)=>storage.set(key,val)}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,"localStorage",previous);else delete globalThis.localStorage;});
  assert.equal(preferences().quality,1);
  for(const quality of [.75,1,1.3,0,.8,1.2,5,"0.75",null]) {
    save({...preferences(),quality});
    assert.equal(preferences().quality,[.75,1,1.3].includes(quality) ? quality : 1);
  }
  assert.deepEqual(fighterModels("mecha_s",.75),fighterModels("mecha_s",1));
  assert.deepEqual([...rosterAssets(["melody","melody"],.75)],[...rosterAssets(["melody"],1)]);
  assert.notDeepEqual(fighterModels("rin",1.3),fighterModels("rin",.75));
});

test("native 60 Hz and isolated misses preserve resolution; sustained pressure and recovery are bounded",()=>{
  const b=new DuelFrameBudget(),advance=(n,ms)=>{for(let i=0;i<n;i++)b.sample(ms/1000);};
  for(let i=0;i<48;i++){advance(1,35);advance(5,16.7);}
  assert.equal(b.level,0);assert.equal(b.scale,1);
  advance(9,25);assert.equal(b.level,0);advance(1,25);assert.equal(b.level,1);assert.equal(b.scale,1);
  advance(30,25);assert.equal(b.scale,.94);
  advance(1500,31);assert.equal(b.level,4);assert.ok(b.scale>=.8);
  advance(119,16.7);assert.equal(b.level,4);advance(1,16.7);assert.equal(b.level,3);
  advance(360,16.7);assert.equal(b.level,0);assert.equal(b.scale,1);
  for(const q of [.75,1,1.3]) {
    const r=backingRatio(q,2,1920,1080,false), pixels=1920*1080*r*r;
    assert.ok(Math.abs(pixels-({.75:921600,1:1500000,1.3:2350000})[q])<.01);
  }
  assert.equal(backingRatio(.75,1,640,360,false),1);
});

test("four seat tiles meet their physical pixel budgets while a small canvas keeps its density",()=>{
  for(const [tier,tileWidth,tileHeight] of [[1.3,704,396],[1,640,360]]){
    const ratio=backingRatio(tier,2,1920,1080,true);
    assert.equal(Math.round(1920*ratio),2*tileWidth);
    assert.equal(Math.round(1080*ratio),2*tileHeight);
    assert.equal(backingRatio(tier,1,800,450,true),1);
  }
});

test("leaving the briefing stops polling a released shader program",async()=>{
  let current=true, queries=0;
  const gl={isContextLost:()=>false,getProgramParameter(){assert.ok(current);queries++;return false;}};
  const renderer={compile(){},getContext:()=>gl,extensions:{get:()=>({COMPLETION_STATUS_KHR:1})},info:{programs:[{program:{}}]}};
  const warming=compileCombatScene(renderer,{traverse(){}}, {},()=>current);
  current=false;
  assert.equal(await warming,false);assert.equal(queries,1);
});

test("an unlinked combat program reports its compiler log before reflection or drawing",async()=>{
  const gl={LINK_STATUS:1,isContextLost:()=>false,getProgramParameter:()=>false,
    getAttachedShaders:()=>[1,2],getShaderInfoLog:s=>s===2?"flesh: redefinition":"",
    getProgramInfoLog:()=>"Fragment shader is not compiled"};
  const renderer={compile(){},extensions:{get:()=>null},getContext:()=>gl,
    info:{programs:[{program:{},getUniforms(){assert.fail("Invalid program was reflected");}}]}};
  await assert.rejects(compileCombatScene(renderer,{traverse(){}},{},()=>true),/link failed[\s\S]+flesh: redefinition/);
});

test("loading resolves driver locations for every compiled program before combat",async()=>{
  for(const ext of [null,{COMPLETION_STATUS_KHR:1}]) {
    const reflected=[],details=[],defines={FIGHTER_ATLAS:1,FIGHTER_DETAIL:2};
    const mesh={material:{defines}},scene={traverse:cb=>cb(mesh)},camera={};
    const programs=[1,2].map(program=>({program,getUniforms:()=>reflected.push(program)}));
    const gl={isContextLost:()=>false,getProgramParameter:()=>true};
    const renderer={getContext:()=>gl,extensions:{get:()=>ext},info:{programs},
      compile(root,lens,target){
        assert.equal(lens,camera);
        if(root===mesh)assert.equal(target,scene);else assert.equal(root,scene);
        details.push(defines.FIGHTER_DETAIL);
      }};
    assert.equal(await compileCombatScene(renderer,scene,camera,()=>true),true);
    assert.deepEqual(reflected,[1,2]);assert.deepEqual(details,[0,1,2]);
  }
});

test("a real duel prewarms effects, skips alternate shadow draws, restores detail and disposes match resources",async()=>{
  verifyDuelBudget(await measureDuelBudget("polar_dock"));
});
