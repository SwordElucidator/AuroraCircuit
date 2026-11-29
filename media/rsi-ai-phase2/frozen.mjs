// Keep both original modules byte-identical on disk. Resolve their imports
// against the same live 1b engine used by the challenger.
import fs from "node:fs";
import {createHash} from "node:crypto";
const codeURL=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
function load(file,digest,tactics){
  const s=fs.readFileSync(new URL("./baseline/"+file+".txt",import.meta.url),"utf8");
  if(createHash("sha256").update(s).digest("hex")!==digest)throw Error("Frozen AI checksum: "+file);
  return codeURL(s.replace(/from "(\.\/[^"]+)"/g,(_,path)=>
    "from "+JSON.stringify(path==="./nightmare-tactics.js"?tactics:new URL("../../web/"+path,import.meta.url).href)));
}
const tactics=load("nightmare-tactics.js","1d29f60444800235b70c8109b19fe927108a63ef1f6e1db901f795a4e4fdffff");
export const {Cpu}=await import(load("ai.js","0c5de69ea52146088a4b5c0a1a3660890a4c1091f7d63cd5d2f374fc36ad37ea",tactics));
