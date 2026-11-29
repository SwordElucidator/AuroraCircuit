// Deterministic keyboard and renderer check using the running development server.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const entry=process.env.COMBAT_URL || "http://127.0.0.1:4174/";
const output=process.argv[2];
const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--mute-audio"]});
try {
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  // Only the test page gets a manual clock and fixture setup. advance() still
  // samples Controls, moves the fighters, dispatches weapon effects and draws the HUD.
  await p.route("**/web/main.js*",async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace(/requestAnimationFrame\(loop\);\s*$/,"")+ `
      window.combatQA={
        async start(pilot="melody"){
          solo=true;ids=[pilot,'rin'];stage='tidal_lock';await launch();
          if(screen!=='fight')throw Error('Failed to load arena: '+screen);
          cpuBySeat[1]={sample:()=>({})};
          const [a,b]=world.f;
          const bearing=b.pos.clone().sub(a.pos).setY(0).normalize();
          // The outer straight of the quay leaves the standard chase camera clear of containers.
          a.pos.set(-8,0,-39);b.pos.copy(a.pos).addScaledVector(bearing,14);a.face.copy(bearing);
          for(let i=0;i<90;i++){advance();if(i%6===0){acc=1/60;render(.1);}}
          return {hp:b.hp,stage,viewport:[$('viewport').width,$('viewport').height]};
        },
        lift(){
          const a=world.f[0];a.pos.y=6;a.ground=false;a.vel.set(0,5,9);
        },
        state(){
          const [a,b]=world.f;
          return {t:world.frame,ground:a.ground,land:a.land,mode:a.mobility,xz:Math.hypot(a.vel.x,a.vel.z),
            y:a.pos.y,move:a.move?.move_id,target:b.pos.toArray(),hp:b.hp};
        },
        ticks(n){
          const rows=[];
          for(let i=0;i<n;i++){
            advance();acc=1/60;render(1/60);
            for(const e of world.events)if(['moveRelease','dash','hit','down','land'].includes(e.type)){
              const r=$('reticle');rows.push({t:world.frame,type:e.type,slot:e.a.slot,move:e.move?.move_id,
                target:world.f[0].opponent.slot,targetPos:world.f[1].pos.toArray(),hp:world.f[1].hp,reticle:!r.hidden,lock:r.dataset.lock,
                confirm:Number(r.style.getPropertyValue('--confirm')),label:r.firstElementChild.textContent});
            }
          }
          return rows;
        }
      };`;
    await route.fulfill({response,body});
  });
  await p.goto(entry);await p.waitForFunction(()=>!!window.combatQA);
  const setup=await p.evaluate(()=>combatQA.start());
  const events=[];
  async function ticks(n){events.push(...await p.evaluate(n=>combatQA.ticks(n),n));}
  const shots=()=>events.filter(e=>e.type==="moveRelease"&&e.move==="main_shot");
  const dashes=()=>events.filter(e=>e.type==="dash");
  const hits=()=>events.filter(e=>e.type==="hit");
  async function until(condition,limit=60){
    for(let i=0;i<limit && !condition();i++)await ticks(1);
    assert.ok(condition(),"timed out: "+JSON.stringify(events));
  }
  async function shot(){
    await p.keyboard.down("j");await ticks(1);await p.keyboard.up("j");
  }
  await shot();await until(()=>shots().length===1);
  for(let i=1;i<=2;i++){
    await ticks(3);
    await p.keyboard.down("d");await p.keyboard.down("Comma");await ticks(1);
    await p.keyboard.up("Comma");await until(()=>dashes().length===i);await p.keyboard.up("d");
    await ticks(5);await shot();await until(()=>shots().length===i+1);
  }
  await until(()=>hits().length===3);
  if(output)await p.screenshot({path:output+"/1b实机命中.png"});
  const releases=shots().map(e=>e.t),intervals=releases.slice(1).map((t,i)=>t-releases[i]);
  assert.deepEqual(intervals,[28,28]);
  assert.ok(hits().every((e,i)=>e.reticle && e.confirm>0 && (i===2 || e.lock==="engaged")));
  assert.ok(hits()[0].hp<setup.hp && hits()[2].hp<hits()[1].hp && hits()[1].hp<hits()[0].hp);
  await p.evaluate(()=>combatQA.start("knight_x"));
  await p.evaluate(()=>combatQA.lift());
  await p.keyboard.down("o");await ticks(1);await p.keyboard.up("o");
  await ticks(6);await shot();
  const air=[];
  for(let i=0;i<95;i++){
    const row=await p.evaluate(()=>combatQA.state());
    air.push(row);
    if(row.land)break;
    await ticks(1);
  }
  const from=air.findIndex(s=>s.mode==="freefall");
  assert.ok(from>=0 && air.at(-1).land>=8);
  assert.ok(air.slice(from,-1).every(s=>s.mode==="freefall"));
  assert.deepEqual(errors,[]);
  const result={...setup,releases,intervals,events,drop:air,errors};
  console.log(JSON.stringify({releases,intervals,hitHP:hits().slice(0,3).map(e=>e.hp),airFrames:air.length-from-1,errors}));
  if(output)await fs.writeFile(output+"/1b实机输入.json",JSON.stringify(result,null,2)+"\n");

} finally {await browser.close();}
