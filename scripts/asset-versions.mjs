import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

export const devRevision = file => "dev-" + file.size + "-" + Math.trunc(file.mtimeMs * 1000);
export async function contentRevision(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("base64url");
}

// Release keys describe the packaged bytes, after mesh compression. In dev,
// stat the assets so opening the menu never has to hash the authoring models.
export async function versionedPage(html, root, development = false) {
  const versions = {};
  async function visit(directory) {
    for (const entry of await readdir(directory, {withFileTypes:true})) {
      const file = join(directory, entry.name);
      if (entry.isDirectory()) { if (entry.name==="source") continue; await visit(file); continue; }
      if (!entry.isFile() || !/\.(glb|webp|png|mp3|wav|ttf|bin|json)$/.test(entry.name)) continue;
      const key = relative(root, file).split(sep).join("/");
      if (/^assets\/fighters\/[^/]+$/.test(key) && key !== "assets/fighters/iron_angel.glb") continue;
      versions[key] = development ? devRevision(await stat(file)) : await contentRevision(file);
    }
  }
  await visit(join(root, "assets"));
  const json = JSON.stringify(versions).replaceAll("<", "\\u003c");
  return html.replace("</head>", () => '<script type="application/json" id="asset-versions">' + json + '</script>\n</head>');
}
