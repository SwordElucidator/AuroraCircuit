import {packages,rawOfficialData,officialCatalog} from "./official-source.mjs";
import {stampCatalog} from "./official-packages.mjs";
import { packageFighter } from "./package-fighter.mjs";
import { versionedPage } from "./asset-versions.mjs";
import { build } from "esbuild";
import { cp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import {vocalTracks} from "../web/vocal-tracks.js";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  dist = new URL("../dist/", import.meta.url);
await mkdir(new URL("web/", dist), { recursive: true });
await build({
  absWorkingDir: root,
  entryPoints: ["web/main.js"],
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  minify: true,
  outfile: "dist/web/main.js",
});
let html = (
  await readFile(new URL("../index.html", import.meta.url), "utf8")
).replace(/<script type="importmap">[\s\S]*?<\/script>/, "");
if (process.env.MATCH_SERVER_ORIGIN) {
  const url = new URL(process.env.MATCH_SERVER_ORIGIN);
  if (url.protocol !== "https:" || url.origin !== process.env.MATCH_SERVER_ORIGIN)
    throw new Error("MATCH_SERVER_ORIGIN must be an HTTPS origin, e.g. https://room.acgame.net");
  html = html.replace("</head>", () => '<meta name="match-server-origin" content="' + url.origin + '">\n</head>');
}
for (const file of ["web/ui.css", "CHANGELOG.md", "web/announcements.js"]) {
  await cp(new URL("../" + file, import.meta.url), new URL(file, dist));
}
// dist is generated. Clear stale map files when upgrading an existing release.
await rm(new URL("assets/", dist), { recursive: true, force: true });
const legacyMapAudio = new Set(Object.values(vocalTracks).map(({track}) =>
  fileURLToPath(new URL("../assets/audio/"+track+".mp3",import.meta.url))));
for (const entry of [
  "game-data.json",
  "audio",
  "packages",
  "skin",
  "title",
  "vfx",
  "credits/VFX.md",
  "credits/Audio.md",
  "credits/Genshin.md",
  "credits/Night-Train-font.txt",
  "credits/Orbital-UI.md",
]) {
  await cp(
    new URL("../assets/" + entry, import.meta.url),
    new URL("assets/" + entry, dist),
    { recursive: true, dereference:true, filter: path => !legacyMapAudio.has(path) && !path.endsWith("/source") &&
      !path.endsWith("/skin/ui/skills") && !path.includes("/assets/audio/cast") && !/\/assets\/audio\/yura\.(wav|json)$/.test(path) },
  );
}
for (const pkg of packages) for (const entry of pkg.entries) {
  for (const model of new Set([entry.assets.standard,entry.assets.high].filter(Boolean)))
    await packageFighter(new URL(entry.folder+model,dist));
}
await writeFile(new URL("official-rules.json",dist),JSON.stringify({rawOfficialData,officialCatalog}));
await cp(new URL("../asset-worker.js", import.meta.url), new URL("asset-worker.js", dist));
await writeFile(new URL("index.html", dist), await versionedPage(stampCatalog(html), fileURLToPath(dist)));
await cp(
  new URL("../vendor/THREE-LICENSE.txt", import.meta.url),
  new URL("THREE-LICENSE.txt", dist),
);
console.log("Static web release ready in dist/");
