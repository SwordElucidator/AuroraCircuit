import { ui } from "./locales/ui.js";
import { moves } from "./locales/moves.js";
import { guide } from "./locales/guide.js";

export const languages = {zh:"简体中文", en:"English", ja:"日本語", ko:"한국어"};
// The fourth entry is needed only when the source text is not Chinese.
const columns = {en:0, ja:1, ko:2, zh:3};
const nameColumns = {zh:0, en:1, ja:2, ko:3};
let language = "zh";

export function preferredLanguage(saved, browserLanguages = []) {
  if (Object.hasOwn(languages, saved)) return saved;
  for (const tag of browserLanguages) {
    const base = String(tag).toLowerCase().split("-")[0];
    if (Object.hasOwn(languages, base)) return base;
  }
  return "zh";
}
export function setLanguage(value) {
  language = preferredLanguage(value);
}
export function currentLanguage() { return language; }

// Keys are the original display strings. Numbered arguments let each language
// place names, counts and controls in its own grammatical order.
export function t(key, ...args) {
  if (!key) return key;
  const text = (ui[key] ?? moves[key] ?? guide[key])?.[columns[language]] ?? key;
  return args.length ? text.replace(/\{(\d+)\}/g, (_, n) => args[n]) : text;
}

// Competition callsigns from prepare(), with local names and Japanese voice-script spellings.
export const fighterNames = {
  gi_lumine:["荧","Lumine","蛍","루미네"],
  ak_amiya:["阿米娅","Amiya","アーミヤ","아미야"],
  caster_a: ["塞雷妮", "Selene", "セレネ", "셀레네"],
  dual_k: ["沃尔塔", "Volta", "ヴォルタ", "볼타"],
  polearm_z: ["却月", "Queyue", "却月", "각월"],
  mecha_s: ["莉莉", "Lily", "リリー", "릴리"],
  knight_x: ["玛瑞尔", "Mareel", "マリール", "마릴"],
  pyro_f: ["雪代", "Yukishiro", "雪代", "유키시로"],
  chloe: ["大肥鱼", "DeepSeek", "ディープシーク", "딥시크"],
  eleanor: ["埃莉诺", "Eleanor", "エレノア", "엘리너"],
  melody: ["星律", "Melody", "メロディ", "멜로디"],
  rin: ["凛", "Rin", "凛", "린"],
  suzune: ["铃音", "Suzune", "鈴音", "스즈네"],
  yura: ["由良", "Yura", "由良", "유라"],
  noel: ["诺艾尔", "Noel", "ノエル", "노엘"],
  sylvie: ["希尔薇", "Sylvie", "シルヴィ", "실비"],
  meridian: ["衡司", "Meridian", "メリディアン", "메리디언"],
};
export function fighterName(id, locale = language) {
  return fighterNames[id]?.[nameColumns[locale]] ?? id;
}
