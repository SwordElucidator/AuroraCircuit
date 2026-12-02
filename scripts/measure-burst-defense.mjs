import {pathToFileURL} from "node:url";
import {defenseWorld} from "./measure-defense.mjs";
import {flightStates,flightBatches} from "./flight-chain-cases.mjs";
import {burstActions,burstThreats,burstTimings,runBurstTrial} from "./burst-defense-cases.mjs";
export const burstStates=ids=>flightStates(ids).map(({id,form,awake})=>({id,form,meter:awake?1:.5}));
export function measureBurst(ids=flightBatches.flat()) {
  const rows=[];
  for(const state of burstStates(ids))for(const threat of burstThreats) {
    const first=runBurstTrial(defenseWorld(state.id),state,threat,"boost",1);
    rows.push(first);
    if (!first.activated)continue;
    for(const action of burstActions)for(const timing of burstTimings) {
      if(action==="boost" && timing===1)continue;
      rows.push(runBurstTrial(defenseWorld(state.id),state,threat,action,timing));
    }
  }
  return rows;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(measureBurst(process.argv.length>2?process.argv.slice(2):undefined)));
