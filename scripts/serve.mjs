import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import { contentRevision, devRevision, versionedPage } from "./asset-versions.mjs";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {officialCatalog,stampCatalog} from "./official-packages.mjs";
import {acceptsGameOrigin} from "./match-records.mjs";
import { MatchRecords, serveProfile } from "./match-records.mjs";
import {analyticsEndpoint} from "./game-analytics.mjs";
import {AnalyticsWriter} from "./analytics-writer.mjs";
// rooms.mjs is imported lazily (see the bottom of this file): the training
// launcher never loads the room service at all.
const release = process.argv.includes("--release");
// --training is the training-ground launcher: the same static build, but the
// page it serves is pinned to training and the room service is not attached, so
// there is no path to a real match from that port.
const trainingOnly = process.argv.includes("--training");
const dataDir = resolve(process.env.MATCH_DATA_DIR || fileURLToPath(new URL("../.match-data/",import.meta.url)));
// A training launcher keeps no match history, so it never creates the record
// store either.
let records = null, analytics = null, ingestAnalytics = null;
if (!trainingOnly) {
  await mkdir(dataDir,{recursive:true});
  records = new MatchRecords(resolve(dataDir,"records.sqlite"));
  try { analytics=new AnalyticsWriter(resolve(dataDir,"analytics.sqlite"),officialCatalog); }
  catch { console.error("Game analytics disabled: storage unavailable"); }
  ingestAnalytics=analyticsEndpoint(analytics);
}
const host = process.env.HOST || (release ? "0.0.0.0" : "127.0.0.1");
const root = fileURLToPath(new URL(release ? "../dist/" : "../", import.meta.url)),
  port = Number(process.env.PORT || 4174);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".webp": "image/webp",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".glb": "model/gltf-binary",
};
const releaseRevisions = new Map();
function assetRevision(path, file) {
  const stamp = devRevision(file);
  if (!release) return stamp;
  if (releaseRevisions.get(path)?.stamp !== stamp)
    releaseRevisions.set(path, {stamp, digest:contentRevision(path).catch(error => {
      if (releaseRevisions.get(path)?.stamp === stamp) releaseRevisions.delete(path);
      throw error;
    })});
  return releaseRevisions.get(path).digest;
}
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost"),
      name = decodeURIComponent(url.pathname),
      path = resolve(root, "." + (name === "/" ? "/index.html" : name));
    if (name === "/api/game-analytics") { if (!ingestAnalytics) { res.writeHead(404).end(); return; } await ingestAnalytics(req,res); return; }
    if (name === "/api/official-packages") {
      if (req.method !== "GET") { res.writeHead(405,{Allow:"GET"}).end(); return; }
      if (!acceptsGameOrigin(req)) { res.writeHead(403).end(); return; }
      if (req.headers.origin) res.setHeader("Access-Control-Allow-Origin",req.headers.origin);
      res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store",Vary:"Origin"});
      res.end(JSON.stringify(officialCatalog)); return;
    }
    if (name === "/api/match-profile") {
      if (trainingOnly) { res.writeHead(404).end(); return; }
      serveProfile(req,res,records); return;
    }
    if (!path.startsWith(resolve(root) + sep) || path === dataDir || path.startsWith(dataDir+sep) ||
        name.split("/").includes(".match-data")) throw Error();
    const f = await stat(path);
    if (!f.isFile()) throw Error();
    // The training launcher serves the same page with the mode pinned in the
    // document, so the pin survives URL edits and deep links alike.
    if (trainingOnly && path === resolve(root, "index.html")) {
      const source = await readFile(path, "utf8");
      const html = (release ? source : await versionedPage(stampCatalog(source), root, true))
        .replace("</head>", () => '<meta name="training-only" content="1">\n</head>');
      res.writeHead(200, {"Content-Type": types[".html"], "Cache-Control": "no-store"});
      res.end(req.method === "HEAD" ? undefined : html);
      return;
    }
    if (!release && path === resolve(root, "index.html")) {
      const html = await versionedPage(stampCatalog(await readFile(path, "utf8")), root, true);
      res.writeHead(200, {"Content-Type": types[".html"], "Cache-Control": "no-store"});
      res.end(req.method === "HEAD" ? undefined : html);
      return;
    }
    const revision = url.searchParams.get("v");
    const versioned = name.startsWith("/assets/") && revision;
    if (versioned && revision !== await assetRevision(path, f)) {
      res.writeHead(409, {"Cache-Control": "no-store"});
      res.end("Asset changed. Reload the page.");
      return;
    }
    const etag = `W/"${f.size}-${Math.trunc(f.mtimeMs)}"`;
    const headers = {
      "Content-Type": types[extname(path)] || "application/octet-stream",
      "Content-Length": f.size,
      "ETag": etag,
      "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "no-cache",
    };
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { "ETag": etag, "Cache-Control": headers["Cache-Control"] });
      res.end();
      return;
    }
    res.writeHead(200, headers);
    if (req.method === "HEAD") res.end();
    else
      createReadStream(path)
        .on("error", () => res.destroy())
        .pipe(res);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
});
if (trainingOnly) {
  server.listen(port, host, () => console.log(
    `Aurora Circuit training launcher ready on http://${host}:${server.address().port}`));
} else {
  const { attachRooms } = await import("./rooms.mjs");
  attachRooms(server,records,analytics);
  server.once("close",()=>analytics?.close());
  server.listen(port, host, () => console.log(
    `Aurora Circuit ready on http://${host}:${server.address().port}`));
}
