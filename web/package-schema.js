// A fighter code identifies the same pilot in saves, controls and wire messages.
const reserved = new Set(["random", "iron_angel", "mecha_s_human", "mecha_s_mecha", "moon", "skill-calls",
  "constructor", "prototype", ...Object.getOwnPropertyNames(Object.prototype)]);
export function checkCode(value, kind = "角色") {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_]{0,47}$/.test(value) || reserved.has(value))
    throw Error("无效的" + kind + "代号 · " + value);
  return value;
}
export function checkPath(value) {
  if (typeof value !== "string" || value.length > 256 ||
      !value.split("/").every(part => /^[\p{L}\p{N}_-][\p{L}\p{M}\p{N} ._-]*$/u.test(part) && !part.endsWith(".")))
    throw Error("无效的包内路径 · " + value);
  return value;
}
export function checkLabel(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 96 || /[<>&"\x00-\x1f]/.test(value))
    throw Error("无效的显示文字");
  return value;
}
export function checkManifest(pkg) {
  if (pkg?.format !== 1 || typeof pkg.id !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/.test(pkg.id) || reserved.has(pkg.id))
    throw Error("内容包清单无效");
  checkLabel(pkg.name); checkLabel(pkg.version);
  for (const [key,kind] of [["fighters","角色"],["stages","地图"]]) {
    const ids = pkg[key] === undefined ? [] : pkg[key];
    if (!Array.isArray(ids) || ids.length > 256) throw Error(kind+"清单无效");
    const seen = new Set();
    for (const id of ids) {
      checkCode(id,kind);
      if (seen.has(id)) throw Error("包内"+kind+"代号重复 · "+id);
      seen.add(id);
    }
  }
  if (!pkg.fighters?.length && !pkg.stages?.length) throw Error("内容包至少需要一个角色或一张地图");
}
export function checkOwnership(pkg, installed, updating = false) {
  checkManifest(pkg);
  for (const other of installed) {
    if (other.id === pkg.id) {
      if (updating && !other.official) continue;
      throw Error("包 ID 已占用 · " + pkg.id);
    }
    for (const [key,kind] of [["fighters","角色"],["stages","地图"]])
      for (const id of pkg[key] ?? []) if (other[key]?.includes(id))
        throw Error(kind+"代号 " + id + " 已属于 " + other.name + " (" + other.id + ")");
  }
}
