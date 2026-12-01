import {createHash} from "node:crypto";
import {readFile, readdir, stat} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {stagesIn} from "../web/stage-packages.js";
import {loadOfficialPackages} from "../web/fighter-packages.js";

const root = new URL("../", import.meta.url);
const readJson = async path => JSON.parse(await readFile(new URL(path,root),"utf8"));
export const packages = await loadOfficialPackages(readJson);
// A training package ships blocks meant only for the training ground. Its
// stages stay available to the launcher through rawOfficialData, but it never
// reaches the online catalog: a real match must not be hosted on a blockout.
const competitive = packages.filter(pkg => !pkg.training);
export const rawOfficialData = {
  defaults:(await readJson("assets/game-data.json")).defaults,
  stages:stagesIn(packages),
  roster:Object.fromEntries(packages.flatMap(pkg=>pkg.entries.map(f=>[f.id,f.definition]))),
};
// Client and room service must run the same simulation, including compiled-in mechanics.
const engine = createHash("sha256");
for (const name of (await readdir(new URL("web/",root))).filter(name=>name.endsWith(".js")).sort()) {
  engine.update(name).update(await readFile(new URL("web/"+name,root)));
}
engine.update(JSON.stringify(rawOfficialData.defaults));
const rules = engine.digest("hex");
const manifests = [];
for (const pkg of competitive) {
  const hash = createHash("sha256").update(rules).update(JSON.stringify(pkg));
  for (const entry of [...pkg.entries,...pkg.stageEntries]) for (const file of new Set([...Object.values(entry.assets),...Object.values(entry.icons??{}),...Object.values(entry.altIcons??{})])) {
    const path = new URL(entry.folder+file,root);
    if (!(await stat(path)).isFile()) throw Error("Missing asset " + fileURLToPath(path));
    hash.update(file).update(await readFile(path));
  }
  manifests.push({id:pkg.id,name:pkg.name,version:pkg.version,digest:hash.digest("hex"),fighters:pkg.fighters,stages:pkg.stages});
}
export const officialCatalog = {revision:createHash("sha256").update(JSON.stringify(manifests)).digest("hex"), packages:manifests};
