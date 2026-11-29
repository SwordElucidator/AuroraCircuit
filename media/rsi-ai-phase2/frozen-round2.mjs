import fs from "node:fs";
import {createHash} from "node:crypto";

const root=new URL("./round2-baseline/",import.meta.url);
const hashes=JSON.parse(fs.readFileSync(new URL("checksums.json",root)));
const cache=new Map();
function resolve(name){
  if(!Object.hasOwn(hashes,name))return new URL("../../web/"+name,import.meta.url).href;
  if(cache.has(name))return cache.get(name);
  const source=fs.readFileSync(new URL(name+".txt",root),"utf8");
  if(createHash("sha256").update(source).digest("hex")!==hashes[name])
    throw Error("Round 2 snapshot checksum mismatch: "+name);
  const rewritten=source.replace(/from\s+"\.\/([^"]+)"/g,(_,file)=>"from "+JSON.stringify(resolve(file)));
  const url="data:text/javascript;base64,"+Buffer.from(rewritten).toString("base64");
  cache.set(name,url);
  return url;
}
export const {Cpu}=await import(resolve("ai.js"));
