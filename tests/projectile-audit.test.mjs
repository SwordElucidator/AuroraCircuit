import test from "node:test";
import assert from "node:assert/strict";
import {auditProjectiles,measureProjectile,projectileCasts} from "../scripts/measure-projectiles.mjs";
const casts=projectileCasts();
const key=c=>[c.id,c.form,c.path].join("/");
const byKey=new Map(casts.map(c=>[key(c),c]));

test("all official kits and their secondary forms have a measured 15/25/35 m flight budget",()=>{
  const rows=auditProjectiles(),ids=new Set(rows.map(r=>r.id));
  assert.equal(ids.size,17);
  assert.ok(rows.some(r=>r.form==="armor") && rows.some(r=>r.form==="sail") && rows.some(r=>r.form==="chant"));
  const fastRounds=new Map(Object.entries({
    travelerIceLance:78,travelerLightning:92,spiritThrust:55,meridianRecoil:81,guardSnipe:100,vsbrPair:126,zoomLauncher:96,twinRail:100,
    artsNeedle:145,chimera:132,chimeraFan:132
  }));
  for(const r of rows) {
    for(const trial of r.trials) for(const p of trial.payloads){
      assert.ok(p.fire>=1 && p.volleys.every((f,i,all)=>i===0 || f>all[i-1]),key(r));
      if(p.speed===null) {assert.ok(["roseSnipe","mirrorReturn"].includes(p.key));continue;}
      const cap=p.key==="artsNeedle" && r.form!=="chant" ? 52 : fastRounds.get(p.key) ?? 50;
      assert.ok(p.maxSpeed>0 && p.maxSpeed<=cap,key(r)+" exceeds "+cap);
      if(p.maxSpeed>81) {
        assert.equal(p.turn,0,key(r));
        // The escort has its own pre-fire sight on the separate clone clock.
        if(trial.variant!=="mepe") assert.ok(trial.commit>0 && trial.commit<p.fire,key(r));
      }
    }
  }
  for(const [name,arrival] of Object.entries({
    "ak_amiya/base/main_shot":[24,36,47],"ak_amiya/chant/main_shot":[11,15,19],
    "caster_a/base/sub_shot":[37,50,63],"pyro_f/base/special_shot.branch":[35,49,62],
    "melody/base/sub_shot":[24,30,36],"mecha_s/base/special_melee":[21,21,21],
    "noel/base/ultimate.next.next":[24,31,37],"eleanor/counter/sub_shot":[24,24,24]
  })){
    assert.deepEqual(rows.find(r=>key(r)===name)?.trials.map(t=>t.hit),arrival,name);
  }
  const front=rows.find(r=>r.id==="meridian" && r.path==="special_shot");
  assert.ok(front.trials[0].hit && front.trials.slice(1).every(t=>!t.hit));
  const mirror=rows.find(r=>r.form==="counter");
  assert.equal(mirror.trials[1].commit,1);
  assert.equal(mirror.trials[1].hit-mirror.trials[1].trigger+1,16);
  assert.equal(mirror.walk.damage,0);
});
test("25 m barrages have a reproducible zero-damage response after deployment",()=>{
  for(const [name,input] of Object.entries({
    "caster_a/base/special_melee":"step","caster_a/base/sub_shot":"step","melody/base/charge_shot":"step",
    "pyro_f/base/special_shot.branch":"step","chloe/base/special_shot":"step",
    "ak_amiya/base/charge_shot":"step","ak_amiya/base/special_shot":"step","ak_amiya/base/special_shot.branch":"step",
    "mecha_s/armor/charge_shot.branch":"step","knight_x/base/special_shot.branch":"step",
    "eleanor/base/special_melee.branch":"step","suzune/base/sub_shot":"step","sylvie/sail/special_melee":"shield"
  })){
    const c=byKey.get(name);
    assert.ok(measureProjectile(c,25).damage>0,name+" stationary control");
    const trial=measureProjectile(c,25,input);
    assert.ok(trial.evaded,name+" did not receive "+input);
    assert.equal(trial.damage,0,name+" projectile damage");
  }
});
test("walking either way at 25 m clears every committed direct sniper, including the chant and both Chimera patterns",()=>{
  for(const c of casts.filter(c=>c.move.sniperSight || c.move.chimeraCast || c.form==="chant")){
    const standing=measureProjectile(c,25);
    assert.ok(standing.hit && standing.damage>0,key(c)+" stationary control");
    assert.ok(standing.release>=(c.form==="chant"?6:16));
    assert.ok(standing.commit>0 && standing.release-standing.commit>=(c.form==="chant"?3:7));
    assert.ok(standing.payloads.every(p=>p.turn===0),key(c));
    for(const side of ["walk","walkLeft"]) assert.equal(measureProjectile(c,25,side).totalDamage,0,key(c)+" "+side);
  }
});
