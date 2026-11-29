import {fighterEntry} from "./fighter-packages.js";
// Each phase owns one third of the bar. Transfers with an unknown length
// contribute their bytes immediately and their progress at EOF.
export class MatchLoading {
  constructor(update) {
    this.update = update;
    this.phase = 1;
    this.stageTasks = 0;
    this.files = new Map();
    this.publish(0);
  }
  publish(fraction) {
    const rows = [...this.files.values()];
    this.update({
      phase: this.phase,
      parsingModel: this.parsingModel,
      percent: Math.floor((this.phase - 1 + fraction) * 100 / 3),
      bytes: rows.reduce((n, file) => n + file.bytes, 0),
    });
  }
  stageReady() { this.publish(++this.stageTasks / 3); }
  models(paths) {
    this.phase = 2;
    this.parsingModel = !paths.length;
    this.files = new Map(paths.map(path => [path, {bytes:0, fraction:0}]));
    this.publish(paths.length ? 0 : 1);
  }
  transfer(path, bytes, total, done) {
    const file = this.files.get(path);
    if (!file) return;
    this.parsingModel = done;
    file.bytes = bytes;
    file.fraction = done ? 1 : total ? Math.min(.99, bytes / total) : 0;
    this.publish([...this.files.values()].reduce((sum, row) => sum + row.fraction, 0) / this.files.size);
  }
  warmup() { this.phase = 3; this.publish(0); }
  complete() { this.publish(1); }
}

export function fighterUrl(name, quality = 1) {
  const folder = name === "iron_angel" ? "" : quality > 1 ? "high/" : "standard/";
  return "assets/fighters/" + folder + name + ".glb";
}

export function fighterModels(id, quality = 1) {
  const entry = fighterEntry(id);
  if (entry) {
    const main = entry.folder+(quality>1 ? entry.assets.high || entry.assets.standard : entry.assets.standard);
    return entry.assets.altModel ? [main,entry.folder+entry.assets.altModel] : [main];
  }
  return (id === "mecha_s" ? ["mecha_s_human","iron_angel"] : [id]).map(name=>fighterUrl(name,quality));
}
export function rosterAssets(ids, quality = 1) {
  return new Set(ids.flatMap(id=>fighterModels(id,quality)));
}

export function evictInactive(cache, active, release) {
  for (const [key, pending] of cache) {
    if (active.has(key)) continue;
    cache.delete(key);
    pending.then(release, () => {});
  }
}

