// Measure real releases, including travel, motion gates, cooldown and spent parts.
import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
test("all 16 loaded kits separate natural, BD, linked and S-burst release intervals",()=>{
  const file=fileURLToPath(new URL("../scripts/measure-combat.mjs",import.meta.url));
  const q=JSON.parse(execFileSync(process.execPath,[file],{encoding:"utf8",maxBuffer:2**21}));
  assert.equal(q.timing.length,16);
  function interval(trial,min,max,key,form){
    if(min===18 && form==="melody" && key==="sub_shot") min=max=26;
    assert.equal(trial.move,key,form);
    assert.ok(trial.interval>=min && trial.interval<=max,form+" "+key+" "+trial.interval);
  }
  let burstLinks=0,detached=0;
  for(const r of q.timing){
    if(r.form==="eleanor"){
      interval(r.natural,56,56,"main_shot",r.form);
      interval(r.zunda,31,31,"main_shot",r.form);
    }else if(r.form==="sylvie"){
      interval(r.natural,37,37,"main_shot",r.form);
      interval(r.zunda,23,23,"main_shot",r.form);
    }else{
      interval(r.natural,45,49,"main_shot",r.form);
      const primary=q.arms.find(m=>m.form===r.form && m.path==="main_shot");
      if(primary.type==="rifle") interval(r.zunda,21,23,"main_shot",r.form);
      else if(primary.type==="vulcan") interval(r.zunda,25,25,"main_shot",r.form);
      else interval(r.zunda,23,24,"main_shot",r.form);
    }
    assert.ok(r.zunda.dashAt>r.zunda.release[0]);
    interval(r.link,20,30,"sub_shot",r.form);assert.ok(r.link.routed,r.form);
    assert.equal(r.unlinked.routed,false,r.form);
    if(r.form==="sylvie") assert.equal(r.unlinked.interval,42);
    else assert.ok(r.unlinked.interval>=42,r.form);
    if(r.form==="chloe"){assert.equal(r.special.routed,false);assert.ok(r.special.interval>r.natural.interval);}
    else{interval(r.special,20,30,"special_shot",r.form);assert.ok(r.special.routed,r.form);}
    for(const {source,to,trial} of r.blastWeapons){
      if(r.form==="chloe" && source!==to){
        assert.equal(trial.routed,false);detached++;
      }else{
        interval(trial,18,22,to,r.form);assert.equal(trial.routed,true);burstLinks++;
      }
    }
    if(r.blast){
      for(const [mode,key] of [["natural","main_shot"],["link","sub_shot"],["special","special_shot"]]){
        if(mode==="special" && r.form==="chloe")continue;
        interval(r.blast[mode],18,22,key,r.form);assert.ok(r.blast[mode].routed,r.form);
      }
    }
  }
  assert.equal(burstLinks,27);assert.equal(detached,2);
});
