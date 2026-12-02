import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera,Sprite} from "three";
import {Controls,defaults} from "../web/input.js";
import {packInput,unpackInput} from "../web/room-wire.js";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";
import {duelGroups,forms} from "../scripts/measure-melee-duels.mjs";
import {buildMobilityFx,startMobilityFx,placeMobilityFx,recordStep} from "../web/mobility-fx.js";

function runKeys({id="noel",form="base",comboChords=true,setup,keys,interrupt}){
  const w=projectileDuel(id,24),[a]=w.f;
  const input=new Controls({binds:defaults,comboChords}),camera=new PerspectiveCamera();
  if(form==="armor")a.transform(true);
  if(form==="sail")a.phantomTicks=360;
  if(a.arts)a.arts.emotion=3;
  setup?.(a);
  const moves=[];
  for(let f=0;f<210;f++){
    keys(f,input);
    interrupt?.(f,w,a);
    const sample=unpackInput(packInput(input.get(0,1,camera)));
    w.tick([sample,{}]);input.endFrame();
    for(const e of w.events)if(e.a===a && e.type==="moveRelease")moves.push([f+1,e.move.move_id]);
  }
  return moves;
}
function tap(input,key){input.down(key);input.up(key);}
test("three physical J releases survive startup, natural recovery and the compact input format",()=>{
  for(const id of duelGroups.flat())for(const form of forms(id))for(const comboChords of [false,true])
    for(const gap of [0,6,12,24]){
      const moves=runKeys({id,form,comboChords,keys(f,input){
        for(let i=0;i<3;i++)if(f===i*gap)tap(input,"KeyJ");
      }});
      assert.deepEqual(moves.map(m=>m[1]),Array(3).fill("main_shot"),[id,form,comboChords,gap].join("/"));
    }
});
test("repeated physical taps respect stock, true hit interrupts, and the next weapon choice",()=>{
  const triple=(f,i)=>{if(!f)for(let n=0;n<3;n++)tap(i,"KeyJ");};
  const rifle=m=>m[1]==="main_shot";
  assert.deepEqual(runKeys({keys:triple}),[[8,"main_shot"],[55,"main_shot"],[102,"main_shot"]]);
  assert.equal(runKeys({keys:triple,setup:a=>{a.ammo.main_shot.n=1;}}).filter(rifle).length,1);
  assert.equal(runKeys({keys:triple,interrupt(f,w,a){
    if(f===12){const enemy=w.f[1];w.hit(enemy,a,enemy.kit.main_shot,"shot");}
  }}).filter(rifle).length,1);
  assert.equal(runKeys({keys(f,i){triple(f,i);if(f===16)tap(i,"KeyO");}}).filter(rifle).length,1);
  const hold=runKeys({keys(f,i){if(f<95)i.down("KeyJ");if(f===95)i.up("KeyJ");}});
  assert.deepEqual(hold.map(m=>m[1]),["charge_shot"]);
});
test("Step separates warm and cool bands while reduced motion omits the take-off flash",()=>{
  const w=projectileDuel("noel",24),[a]=w.f,fx=buildMobilityFx(new Sprite());
  w.tick([{press:["step"],x:1}]);
  startMobilityFx(fx,w.events.find(e=>e.type==="step"));
  for(let i=0;i<3;i++){recordStep(fx,a,w.frame);w.tick();}
  placeMobilityFx(fx,a,w.frame);assert.ok(fx.sweep.visible && fx.glint.visible);
  const c=fx.sweep.geometry.attributes.color, i=3*9+1;
  assert.ok(c.getY(i)>c.getX(i) && c.getX(i+3)>c.getZ(i+3) && c.getZ(i+6)>c.getY(i+6));
  placeMobilityFx(fx,a,w.frame,true);assert.ok(fx.sweep.visible && !fx.glint.visible);
});
