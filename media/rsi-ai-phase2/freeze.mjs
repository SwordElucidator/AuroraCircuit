// Bind unseen seeds to a specific controller, rules, observer and fixture list.
import fs from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";

const root=new URL("../../",import.meta.url);
const manifest=new URL("round2b-freeze.json",import.meta.url);
const sha256=bytes=>createHash("sha256").update(bytes).digest("hex");
function snapshot(){
  const files=["assets/game-data.json","web/ai.js","web/combat.js","web/combat-pacing.js",
    "web/ranged-rules.js","web/locomotion.js","web/weapons.js",
    ...fs.readdirSync(new URL("web/",root)).filter(p=>p.startsWith("nightmare-") && p.endsWith(".js")).map(p=>"web/"+p),
    ...["benchmark.mjs","freeze.mjs","fixtures.json","mirror-fixtures.json","frozen.mjs","frozen-round2.mjs"].map(p=>"media/rsi-ai-phase2/"+p)];
  const hashes=Object.fromEntries(files.sort().map(name=>[name,sha256(fs.readFileSync(new URL(name,root)))]));
  return {sha256:sha256(JSON.stringify(hashes)),files:hashes};
}
export function verifiedFreeze(){
  const recorded=JSON.parse(fs.readFileSync(manifest,"utf8"));
  const actual=snapshot();
  if(actual.sha256!==recorded.sha256)throw Error("Round 2b inputs differ from the recorded freeze");
  return actual.sha256;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(fs.existsSync(manifest))console.log(verifiedFreeze());
  else {
    const state=snapshot();
    fs.writeFileSync(manifest,JSON.stringify(state,null,2)+"\n",{flag:"wx"});
    console.log(state.sha256);
  }
}
