import {fighterEntry} from "./fighter-packages.js";
import { assetUrl } from "./assets.js";

export const UI_SKIN_KEYS = [
  "mode-solo",
  "mode-local",
  "mode-online",
  "vs-emblem",
  "outcome-victory",
  "outcome-defeat",
  "outcome-draw",
  "rank-s",
  "rank-a",
  "rank-b",
  "ex-crest",
  "reticle-search",
  "reticle-engaged",
  "reticle-immune",
];

const SKILL_SLOTS = [
  "main_shot",
  "charge_shot",
  "sub_shot",
  "special_shot",
  "melee",
  "special_melee",
];

const warmedKits = new Set();

function decodeAsset(href) {
  if (typeof Image === "undefined") return Promise.resolve();
  const img = new Image();
  img.src = href;
  return typeof img.decode === "function" ? img.decode().catch(() => {}) : Promise.resolve();
}

export function initUiSkin() {
  if (typeof document === "undefined") return Promise.resolve();
  const style = document.documentElement.style;
  return Promise.all(
    UI_SKIN_KEYS.map((key) => {
      const href = assetUrl("assets/skin/ui/" + key + ".webp");
      style.setProperty("--ui-" + key, 'url("' + href + '")');
      if (key.startsWith("mode-")) {
        const image = new Image();
        image.src = href;
        return image.decode();
      }
    }),
  );
}

export function skillIconUrl(characterId, alternate, slot) {
  const entry=fighterEntry(characterId);
  const own=(alternate ? entry?.altIcons : entry?.icons)?.[slot];
  if (own) return assetUrl(entry.folder+own);
  if (entry?.combat?.style) characterId=entry.combat.style==="transform" ? "mecha_s" : "pyro_f";
  const kit = characterId === "mecha_s" && alternate ? "mecha_s_alt" : characterId;
  return assetUrl("assets/skin/ui/skills/" + kit + "-" + slot + ".webp");
}

export function preloadSkillIcons(characterId, alternate) {
  if (typeof Image === "undefined") return;
  const kit = characterId === "mecha_s" && alternate ? "mecha_s_alt" : characterId;
  if (warmedKits.has(kit)) return;
  warmedKits.add(kit);
  for (const slot of SKILL_SLOTS) {
    decodeAsset(skillIconUrl(characterId,alternate,slot));
  }
}
