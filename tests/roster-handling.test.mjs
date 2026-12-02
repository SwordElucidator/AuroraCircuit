import test from "node:test";
import assert from "node:assert/strict";
import {batches,variants,measureFighter} from "../scripts/measure-roster-handling.mjs";

for(const [i,ids] of batches.entries()) test("official handling batch "+(i+1)+": "+ids.join(", "),()=>{
  for(const id of ids) for(const form of variants(id)) {
    const row=measureFighter(id,form);
    for(const [key,weapon] of Object.entries(row.kit)) {
      for(const [mode,trial] of Object.entries(weapon.transitions)) {
        const label=[id,form,key,mode].join("/");
        assert.deepEqual(trial.accepted,[[0,mode==="landingBD"?4:11]],label);
        if(mode==="landingBD") {
          const events=trial.first.movement.map(e=>e[1]);
          assert.deepEqual(events.slice(0,2),["boostRecover","dash"],label);
          assert.equal(events.filter(e=>e==="dash").length,1,label);
        }
      }
    }
    const {angles}=row.kit.main_shot;
    if(form==="chant") {
      assert.ok(angles[0].planted && angles[145].planted);
    } else {
      for(const side of [-1,1]){
        assert.equal(angles[side*145].turn,0,id);
        assert.ok(angles[side*145].drift>5,id);
        assert.ok(angles[side*146].turn>0 && angles[side*146].turn<=5,id);
        assert.equal(angles[side*146].drift,0,id);
      }
    }
    if(id==="noel") {
      const precision=row.kit.sub_shot.angles;
      assert.equal(precision[110].turn,0);
      assert.equal(precision[-111].turn,5);
    }
    if(["meridian","sylvie","noel","melody","rin","suzune","polearm_z","dual_k","knight_x","yura"].includes(id) && form==="base") {
      assert.deepEqual(row.confirm.hits.map(h=>h[1]),["light","light","knockdown"],id);
      assert.equal(row.confirm.shots.length,3,id);
      assert.equal(row.confirm.defenderSteps.length,0,id);
    }
    if(id==="meridian" || id==="chloe") {
      const remote=row.kit[id==="meridian" ? "sub_shot" : "special_shot"];
      assert.equal(remote.angles[160].turn,0,id);
    }
    assert.equal(row.bd.length,3,id);
  }
});
