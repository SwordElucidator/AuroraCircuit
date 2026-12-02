import test from "node:test";
import assert from "node:assert/strict";
import {PortraitGpuBudget} from "../web/portrait-gpu-budget.js";
import {portraitPages} from "../web/portrait-pages.js";
import {BufferAttribute,BufferGeometry} from "three";

test("portrait feedback reduces load and recovers only through sustained spare time",()=>{
  const budget=new PortraitGpuBudget({getExtension:()=>null});
  assert.equal(budget.start(),false);
  for(let i=0;i<100;i++)budget.observe(8);
  assert.equal(budget.scale,.625);
  for(let i=0;i<8;i++)budget.observe(1);
  assert.equal(budget.scale,.625);
  for(let i=0;i<400;i++)budget.observe(1);
  assert.equal(budget.scale,1);
});

test("a compact animated face remaps all expression targets with the base positions",()=>{
  const g=new BufferGeometry();
  const attr=values=>new BufferAttribute(new Float32Array(values),3);
  g.setAttribute("position",attr([1,0,0,2,0,0,3,0,0,4,0,0]));
  g.setIndex([3,2,0,3,0,1]);
  g.morphTargetsRelative=true;
  g.morphAttributes.position=[attr([.5,0,0,1,0,0,1.5,0,0,2,0,0])];
  const [still,face]=portraitPages(g,32,[[0,3],[3,3]],[false,true]);
  assert.deepEqual(still.geometry.morphAttributes,{});
  assert.ok(face.geometry.morphTargetsRelative);
  assert.deepEqual([...face.geometry.morphAttributes.position[0].array],[2,0,0,.5,0,0,1,0,0]);
  assert.deepEqual([...face.geometry.attributes.position.array],[4,0,0,1,0,0,2,0,0]);
});

test("portrait GPU queries yield to other profilers and release disjoint samples",()=>{
  const timer={TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2},pending=new Set();
  let active=null,available=false,disjoint=false;
  const gl={CURRENT_QUERY:3,QUERY_RESULT_AVAILABLE:4,QUERY_RESULT:5,
    getExtension:()=>timer,getParameter:()=>disjoint,getQuery:()=>active,
    createQuery:()=>{const q={};pending.add(q);return q;},
    beginQuery:(_,q)=>{assert.equal(active,null);active=q;},endQuery:()=>{active=null;},
    getQueryParameter:(_,key)=>{if(key===4)return available;assert.ok(available);return 8000000;},
    deleteQuery:q=>{assert.ok(pending.delete(q));}
  };
  const budget=new PortraitGpuBudget(gl);
  active={};assert.equal(budget.start(),false);
  active=null;for(let i=0;i<4;i++){assert.ok(budget.start());budget.end();}
  assert.equal(budget.start(),false);
  available=true;assert.ok(budget.start());budget.end();
  assert.ok(budget.scale<1);
  disjoint=true;assert.equal(budget.start(),false);
  budget.dispose();assert.equal(pending.size,0);
});
