import assert from "node:assert/strict";
import test from "node:test";
import pkg from "../package.json" with {type:"json"};
import {auditExitCode,checks,fighters,main,stages} from "../scripts/audit-bilibili-feedback.mjs";

test("feedback audit entry covers the reference roster, maps and batches and fails closed without starting a browser",async()=>{
  assert.equal(pkg.scripts["audit:bilibili"],"node scripts/audit-bilibili-feedback.mjs");
  assert.deepEqual(fighters,["melody","rin","chloe","ak_amiya"]);
  assert.deepEqual(stages,["tidal_lock","lunar_velodrome","ak_chernobog"]);
  assert.deepEqual([...new Set(checks.map(c=>c.id.split(" ")[0]))],
    ["P0-1","P0-2","P0-3","P0-4","P0-5","P1-1","P1-2","P1-3","P1-4","P2-1"]);
  assert.deepEqual(checks.filter(c=>c.id.startsWith("P1-1")).map(c=>c.subject),fighters);
  assert.ok(checks.every(c=>typeof c.measure==="function"));
  const mobility=checks.find(c=>c.id.startsWith("P0-2"));
  let output;
  const write=s=>{output=s;};
  assert.equal(await main([mobility],write),0);
  assert.match(output,/惯性跳升\/距 .*m \| PASS/);
  const regression={...mobility,label:"negative control",measure:()=>assert.equal(1,2,"changed baseline")};
  assert.equal(await main([regression,{...regression,measure:()=>undefined},mobility],write),1);
  assert.match(output,/changed baseline[^\n]*\| FAIL/);
  assert.match(output,/missing measurement \| FAIL/);
  assert.match(output,/合计 1\/3 PASS$/);
  assert.equal(auditExitCode([]),1);
});
