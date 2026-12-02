import {pathToFileURL} from "node:url";
import {Match} from "../web/combat.js";
import {arenas} from "../web/arena-layouts.js";
import {projectileDuel} from "./measure-projectiles.mjs";
import {flightBatches,flightStates} from "./flight-chain-cases.mjs";
import {defenseIds,beginDefense,caseName,defenseCases} from "./defense-cases.mjs";
const roster = {};
export function defenseWorld(id) {
  const ids=defenseIds(id);
  for (const key of ids) roster[key] ??= projectileDuel(key,20).f[0].def;
  const w=new Match({roster},ids,arenas.tidal_lock);
  for(let f=0;f<110;f++) w.tick();
  return w;
}
export function measureDefense(ids=flightBatches.flat(), {lowApproach=false}={}) {
  const cases=lowApproach ? defenseCases.filter(c=>c.kind==="meleeSwitch") : defenseCases;
  return flightStates(ids).map(state=>{
    const result={...state,cases:{}};
    for(const c of cases) {
      const w=defenseWorld(state.id),run=beginDefense(w,state,{...c,lowApproach});
      for(let f=0;f<run.limit;f++)run.step(input=>{
        if(lowApproach && input[0].press?.includes("lock")) {
          const a=w.f[0];
          Object.assign(run.metrics,{landingTicks:a.land,hitstop:a.stop,stun:a.stun,y:a.pos.y});
        }
        w.tick(input);
      });
      result.cases[caseName(c)]=run.metrics;
    }
    return result;
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const args=process.argv.slice(2), ids=args.filter(arg=>arg!=="--low-approach");
  console.log(JSON.stringify(measureDefense(ids.length?ids:undefined,{lowApproach:args.includes("--low-approach")}),null,2));
}
