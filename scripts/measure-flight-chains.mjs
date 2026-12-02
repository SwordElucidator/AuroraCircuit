import {pathToFileURL} from "node:url";
import {projectileDuel} from "./measure-projectiles.mjs";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {arenas} from "../web/arena-layouts.js";
import {boostDashCost,stepCost} from "../web/locomotion.js";
import {duration,flightBatches,flightInputs,flightSample,flightStates,placeFlight} from "./flight-chain-cases.mjs";
export const rounded = n => Math.round(n*1000)/1000;
function trial(state, scene) {
  const w = projectileDuel(state.id,25,new ArenaTerrain().setStage(arenas.tidal_lock,"tidal_lock"));
  placeFlight(w,state,scene);
  return w;
}
export function traceFlight(state,scene) {
  const w = trial(state,scene),rows=[flightSample(w,0)];
  for (let f=1;f<=duration[scene];f++) {
    w.tick(flightInputs(scene,f,w.f[0]));
    rows.push(flightSample(w,f));
  }
  return rows;
}
export function summarizeFlight(rows,scene) {
  const event = type => rows.filter(r=>r.f && r.ev.includes(type));
  const land=event("land")[0], refill=event("boostRecover")[0], step=event("step"), dash=event("dash");
  if (scene==="chain") {
    const cut=step[0], prior=rows[cut?.f-1], touch=land?.f;
    return {bd:dash[0]?.f,melee:prior?.move,step:cut?.f,epochCut:cut?.epoch-prior?.epoch,
      trackedBefore:prior?.bolts.some(b=>b.locked) ?? false,cutLive:prior?.bolts.some(b=>b.locked) && cut.bolts.some(b=>!b.locked && b.epoch<cut.epoch),
      reBD:dash[1]?.f,jump:event("inertiaJump")[0]?.f,initial:rows[0].gas,fuel:land?.gas,
      touch,roof:land?.y,edge:land ? rounded(Math.min(land.x-7,19-land.x,land.z+32.5,-27.5-land.z)) : null,
      lag:land?.land,refill:refill?.f,next:step[1]?.f,lands:event("land").length,hpLost:rows[0].hp-rows.at(-1).hp};
  }
  if (scene==="wall") {
    const contact = rows.filter(r=>Math.abs(r.x+24.18)<.002 && r.z>=-17 && r.z<=-7);
    return {contact:contact.length,slide:contact.length?rounded(contact.at(-1).z-contact[0].z):0,
      reversals:rows.filter((r,i)=>i && r.z<rows[i-1].z-1e-5).length,
      stalls:contact.filter(r=>Math.abs(rows[r.f-1].z-r.z)<.0001).length,
      penetrations:rows.filter(r=>r.y<5.21 && r.x < -24.18-.002 && r.z>=-16.99 && r.z<=-7.01).length,
      cleared:rows.some(r=>r.z>-6.68)};
  }
  if (scene==="dodge") {
    const turns = [13,65].map((start,i) => {
      const end = rows.slice(start,i===0?65:117).find(r =>
        (i ? r.v[0] : -r.v[0]) / Math.hypot(r.v[0],r.v[2]) >= Math.cos(Math.PI/12));
      return end ? end.f-start+1 : null;
    });
    const volleys=rows.filter((r,i)=>i && r.bolts.length>rows[i-1].bolts.length);
    return {turns,volleys:volleys.map(r=>r.f),closest:rounded(Math.min(...rows.flatMap(r=>r.bolts.map(b=>b.gap)))),
      hpLost:rows[0].hp-rows.at(-1).hp,finalFuel:rows.at(-1).gas};
  }
  if (scene==="edge") return {touch:land?.f,roof:land?.y,step:step[0]?.f,lag:land?.land,refill:refill?.f,
    lands:event("land").length, outside:land ? rounded(-32.5-land.z) : null};
  if (scene==="threshold") return {initial:rows[0].gas,afterHold:rows[25].gas,hot:rows[25].hot,
    afterRelease:rows[30].gas,afterNextHold:rows[34].gas,bd:dash[0]?.f ?? null};
  if (scene==="release") {
    const air=rows.slice(61,land?.f);
    return {height60:rounded(rows[60].y-rows[0].y),fuel:rows[60].gas,
      peak:rounded(Math.max(...air.map(r=>r.y))-rows[0].y),touch:land?.f,roof:land?.y,
      lag:land?.land,refill:refill?.f,reaccelerations:air.filter((r,i)=>i && r.v[1]>air[i-1].v[1]+.001).length};
  }
  const hot=event("overheat")[0];
  return {height30:rounded(rows[30].y-rows[0].y),height60:rounded(rows[60].y-rows[0].y),
    gas30:rows[30].gas,gas60:rows[60].gas,hot:hot?.f,peak:rounded(Math.max(...rows.map(r=>r.y))-rows[0].y),
    touch:land?.f,lag:land?.land,roof:land?.y,refill:refill?.f,
    riseReversals:rows.filter((r,i)=>i && hot && r.f<=hot.f && r.y<rows[i-1].y-.0001).length};
}
// Independent airborne inputs. Neutral for one tick between physical jump taps.
export function thresholdCases(state) {
  const results=[];
  for (const key of ["boost","step","doubleJump","heldDoubleJump"]) {
    const sample=trial(state,"dodge").f[0], capacity=sample.def.boost_max;
    const price=key==="step"?stepCost(sample):boostDashCost(sample,{x:1});
    for (const gas of new Set([.1,.15,.2].map(n=>Math.floor(capacity*n)).concat([price-1,price,price+1]))) {
      const w=trial(state,"dodge"),[a]=w.f;
      a.boost=gas;
      const physical=key==="doubleJump" || key==="heldDoubleJump";
      if (physical) { w.tick([{press:["jump"],held:{jump:key==="heldDoubleJump"}}]); w.tick(); }
      const afterFirstTap=a.boost;
      let action=null, afterPress, red;
      for(let f=1;f<=14;f++) {
        w.tick([{x:1,press:f===1 ? [physical?"jump":key] : [],held:physical?{jump:true}:{}}]);
        if (f===1) {afterPress=a.boost;red=a.hot;}
        if (!action && w.events.some(e=>e.a===a && e.type===(key==="step"?"step":"dash"))) action=f;
      }
      results.push({key,price,gas,afterFirstTap,action,afterPress,red,afterHold:a.boost,hotAfterHold:a.hot});
    }
  }
  return results;
}
export function measureChains(ids=flightBatches.flat()) {
  return flightStates(ids).map(state => ({...state,...Object.fromEntries(Object.keys(duration)
    .map(scene=>[scene,summarizeFlight(traceFlight(state,scene),scene)])),thresholds:thresholdCases(state)}));
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(measureChains(process.argv.length>2?process.argv.slice(2):undefined),null,2));
}
