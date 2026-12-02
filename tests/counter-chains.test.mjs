import test from "node:test";
import assert from "node:assert/strict";
import {duelGroups,forms} from "../scripts/measure-melee-duels.mjs";
import {chainCases,chainPassed,counterMatchups,runChain} from "../scripts/measure-counter-chains.mjs";
for(const [i,group] of duelGroups.entries()){
  test("contested guard counters, cancels, crossfire and burst recovery, batch "+(i+1),()=>{
    for(const id of group)for(const form of forms(id)){
      const offsets=new Map();
      for(const opt of chainCases(id,form)){
        const z=runChain(id,opt);
        assert.ok(chainPassed(opt,z),id+" "+JSON.stringify(opt)+" "+JSON.stringify({hits:z.hits,moves:z.moves,starts:z.starts,steps:z.steps}));
        if(opt.mode==="chain" && opt.action==="main_shot")
          assert.ok(z.hits.some(hit=>hit[1]===0 && hit[2]===1 && hit[3]===opt.action),id+" rifle follow-up");
        if(opt.mode==="guard" && opt.tap>12 && opt.escape!=="none"){
          const slot=opt.reverse?1:0, edges=opt.escape==="step"?z.steps:z.shields;
          assert.equal(edges.find(edge=>edge[1]===slot)?.[0]-z.blocks[0][0],31,id+" first escape after a missed counter");
        }
        if(opt.mode!=="offset")continue;
        const key=[opt.slowForm,opt.offset].join("/");
        const outcome=z.hits.map(([t,slot,,,kind,,hp])=>[t,opt.reverse?1-slot:slot,kind,hp])
          .sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
        if(opt.reverse)assert.deepEqual(outcome,offsets.get(key),id+" mirrored "+key);
        else offsets.set(key,outcome);
        if(opt.slowForm==="armor" && opt.offset===4){
          // Rin passes the outer shoulder. The other three fast forms actually hit armor.
          const expected=id==="rin"?[[18,1,"heavy",60]]:[[18,0,"armor",64],[18,1,"heavy",60]];
          assert.deepEqual(outcome,expected,id+" simultaneous contact with armor");
        }
      }
    }
  });
}

test("every defender's last counter beats each attacker's first Step, shield and passive guard",()=>{
  for(const id of duelGroups.flat())for(const form of forms(id)){
    for(const opt of counterMatchups(form))assert.ok(chainPassed(opt,runChain(id,opt)),id+" "+JSON.stringify(opt));
  }
});
