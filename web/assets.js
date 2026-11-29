import { DefaultLoadingManager } from "three";
import { gunzipSync } from "three/addons/libs/fflate.module.js";
import {packagePath} from "./fighter-packages.js";
let importedBlobs = new Map();
const blobUrls = new Map();
export function setImportedAssets(packages) {
  const next = new Map();
  for (const pkg of packages) if (pkg.enabled && !pkg.official)
    for (const [key,blob] of Object.entries(pkg.blobs)) next.set("ex/"+pkg.id+"/"+key,blob);
  for (const [key,url] of blobUrls) if (next.get(key)!==importedBlobs.get(key)) {
    URL.revokeObjectURL(url);
    blobUrls.delete(key);
  }
  importedBlobs=next;
}
const packed = globalThis.__AF_PACK__,
  urls = new Map();
const versionsElement = globalThis.document?.getElementById?.("asset-versions");
const versions = versionsElement && JSON.parse(versionsElement.textContent);

export async function enableAssetCache() {
  if (!versions || packed) return;
  let workers, timer, onChange;
  try {
    workers = navigator.serviceWorker;
    if (!workers) return;
    const script = new URL("asset-worker.js", document.baseURI).href;
    const controlled = () => workers.controller?.scriptURL === script;
    const registered = workers.register(script);
    if (controlled()) { void registered.catch(() => {}); return; }
    // Never strand the menu if registration is blocked or another worker owns
    // this page. The first visit usually gets control before any assets load.
    const claimed = new Promise(resolve => {
      onChange = () => { if (controlled()) resolve(); };
      workers.addEventListener("controllerchange", onChange);
      onChange();
    });
    await Promise.race([
      Promise.all([registered, claimed]),
      new Promise(resolve => { timer = setTimeout(resolve, 1500); }),
    ]);
  } catch { /* Plain HTTP and restricted browsers use normal HTTP caching. */ }
  finally {
    clearTimeout(timer);
    if (onChange) workers.removeEventListener("controllerchange", onChange);
  }
}
const mime = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  glb: "model/gltf-binary",
  webp: "image/webp",
  png: "image/png",
  ttf: "font/ttf",
  fbx: "application/octet-stream",
  json: "application/json",
};
export function assetUrl(path) {
  path = packagePath(path);
  if (importedBlobs.has(path)) {
    if (!blobUrls.has(path)) blobUrls.set(path,URL.createObjectURL(importedBlobs.get(path)));
    return blobUrls.get(path);
  }
  const key = path.replace(/^.*?assets\//, "assets/");
  if (urls.has(key)) return urls.get(key);
  if (!packed || !Object.hasOwn(packed, key)) {
    const url = new URL(path, document.baseURI);
    if (versions && Object.hasOwn(versions, key)) url.searchParams.set("v", versions[key]);
    return url.href;
  }
  const raw = atob(packed[key]),
    bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const url = URL.createObjectURL(
    new Blob([gunzipSync(bytes)], {
      type: mime[key.split(".").pop()] || "application/octet-stream",
    }),
  );
  urls.set(key, url);
  delete packed[key];
  return url;
}
DefaultLoadingManager.setURLModifier(assetUrl);

// GLBs contain their original atlas images. Count decoded asset-file bytes
// for both network responses and the offline package's local Blob responses.
function packedResponse(source) {
  // Retain the compressed package member for rematches. A permanent Blob URL
  // for every visited 4K rig would keep every inflated GLB alive on the CPU.
  if (typeof DecompressionStream !== "function") {
    const data = gunzipSync(Uint8Array.from(atob(source), c => c.charCodeAt(0)));
    return new Response(data,{headers:{"content-length":String(data.length)}});
  }
  const tail = atob(source.slice(-12));
  const size = Array.from(tail.slice(-4)).reduce((n,c,i) => n+c.charCodeAt(0)*256**i,0);
  let offset = 0;
  const compressed = new ReadableStream({
    pull(controller) {
      if (offset >= source.length) { controller.close(); return; }
      const next = source.slice(offset,offset+65536);
      offset += next.length;
      const raw = atob(next), chunk = new Uint8Array(raw.length);
      for (let i=0;i<raw.length;i++) chunk[i]=raw.charCodeAt(i);
      controller.enqueue(chunk);
    }
  });
  return new Response(compressed.pipeThrough(new DecompressionStream("gzip")),
    {headers:{"content-length":String(size)}});
}

const staged = new Map();
let backgroundTask;

// One speculative transfer at a time. Only confirmed seats own raw buffers.
// Rendering takes ownership on read and still decodes one rig at a time.
export function preloadAssets(paths) {
  if (packed) return;
  const selected = new Set(paths);
  for (const [path, job] of staged) {
    if (selected.has(path)) continue;
    staged.delete(path);
    job.controller?.abort();
  }
  for (const path of selected) if (!staged.has(path)) staged.set(path, {});
  pumpPreload();
}

function startTransfer(path, job) {
  job.controller = new AbortController();
  const progress = {transfer(...args) {
    job.last = args;
    job.progress?.transfer(...args);
  }};
  job.promise = loadBytes(path, progress, false, job.controller.signal).catch(error => {
    if (staged.get(path) === job) staged.delete(path);
    throw error;
  });
  return job.promise;
}

function pumpPreload() {
  if (backgroundTask) return;
  for (const [path, job] of staged) {
    if (job.promise) continue;
    backgroundTask = startTransfer(path, job).catch(() => {}).finally(() => {
      backgroundTask = null;
      pumpPreload();
    });
    break;
  }
}

export async function readAsset(path, progress, optional = false) {
  progress?.transfer(path, 0, 0, false);
  const job = staged.get(path);
  if (!job) return loadBytes(path, progress, optional);
  staged.delete(path);
  job.progress = progress;
  if (job.last) progress?.transfer(...job.last);
  if (!job.promise) return startTransfer(path, job);
  try { return await job.promise; }
  catch { return loadBytes(path, progress, optional); }
}

async function loadBytes(path, progress, optional, signal) {
  const resolved = packagePath(path);
  const response = packed && Object.hasOwn(packed,resolved)
    ? packedResponse(packed[resolved]) : await fetch(assetUrl(path), {signal});
  if (optional && response.status === 404) {
    progress?.transfer(path, 0, 0, true);
    return null;
  }
  if (!response.ok) throw new Error(path + " · HTTP " + response.status);
  if (!progress || !response.body) {
    const data = await response.arrayBuffer();
    progress?.transfer(path, data.byteLength, data.byteLength, true);
    return data;
  }
  const total = response.headers.get("content-encoding") ? 0 : Number(response.headers.get("content-length"));
  const buffer = total > 0 ? new Uint8Array(total) : null;
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (buffer) buffer.set(value, size);
      else chunks.push(value);
      size += value.length;
      progress.transfer(path, size, total, false);
    }
  } finally { reader.releaseLock(); }
  progress.transfer(path, size, size, true);
  if (buffer) return size === total ? buffer.buffer : buffer.buffer.slice(0,size);
  return new Blob(chunks).arrayBuffer();
}
