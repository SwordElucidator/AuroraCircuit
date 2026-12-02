import {pathToFileURL} from "node:url";
import {defenseWorld} from "./measure-defense.mjs";
import {flightStates,flightBatches} from "./flight-chain-cases.mjs";
import {measureEdgeState} from "./mobility-edge-cases.mjs";

export function measureEdges(ids=flightBatches.flat()) {
  const result={lock:[],expiry:[],travel:[],rear:[]};
  for (const state of flightStates(ids)) {
    const measured=measureEdgeState(()=>defenseWorld(state.id),state);
    result.lock.push(...measured.lock);
    result.expiry.push(...measured.expiry);
    result.travel.push(...measured.travel);
    result.rear.push(...measured.rear);
  }
  return result;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(measureEdges(process.argv.length>2?process.argv.slice(2):undefined)));
