import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {loadOfficialPackages} from "../web/fighter-packages.js";
import test from "node:test";
import {prepare} from "../web/combat.js";
import {skillRows} from "../web/armament-hud.js";
import {directionalScores} from "../web/directional-choreography.js";
import {fighterName, fighterNames, languages, preferredLanguage, setLanguage, t} from "../web/i18n.js";
import {guide} from "../web/locales/guide.js";
import {moves} from "../web/locales/moves.js";
import {ui} from "../web/locales/ui.js";
import {vocalTracks} from "../web/vocal-tracks.js";

const json=async path=>JSON.parse(await readFile(new URL("../"+path,import.meta.url)));
const packages=await loadOfficialPackages(json);
const data=prepare({defaults:(await json("assets/game-data.json")).defaults,
  roster:Object.fromEntries(packages.flatMap(p=>p.entries.map(f=>[f.id,f.definition]))),
  stages:Object.fromEntries(packages.flatMap(p=>p.stageEntries.map(s=>[s.id,s])))},{legacyRoster:false});
const catalog = {...ui, ...moves, ...guide};

test("explicit language wins, browser regions resolve in order, unknown languages fall back", () => {
  assert.equal(preferredLanguage("ko", ["ja-JP"]), "ko");
  assert.equal(preferredLanguage("obsolete", ["de-DE", "ja-JP", "en-US"]), "ja");
  assert.equal(preferredLanguage(undefined, ["EN-gb"]), "en");
  assert.equal(preferredLanguage(null, ["zh-TW"]), "zh");
  assert.equal(preferredLanguage(null, ["fr-CA"]), "zh");
});

test("all playable IDs retain the authored English competition callsign in every locale", () => {
  assert.deepEqual(Object.keys(fighterNames).sort(), Object.keys(data.roster).sort());
  for (const [id, fighter] of Object.entries(data.roster)) {
    const [english, chinese] = fighter.display_name.split(" · ");
    assert.equal(fighterName(id, "en"), english);
    if (chinese) assert.equal(fighterName(id, "zh"), chinese);
    for (const locale of Object.keys(languages)) assert.ok(fighterName(id,locale));
  }
  assert.equal(fighterName("suzune","ja"), "鈴音");
  assert.equal(fighterName("chloe","ja"), "ディープシーク");
  assert.equal(fighterName("pyro_f","ko"), "유키시로");
});

test("all localized templates preserve the source arguments, including reordered parameters", () => {
  const fields = text => [...text.matchAll(/\{(\d+)\}/g)].map(match => match[1]).sort();
  for (const [key, translations] of Object.entries(catalog)) {
    assert.ok(translations.length === 3 || translations.length === 4, key);
    for (const value of translations) {
      assert.ok(value.trim(), key);
      assert.deepEqual(fields(value), fields(key), key);
    }
  }
  try {
    setLanguage("en");
    assert.equal(t("起手向{0}横移 {1} 米，可错开迎面弹道。{2}", "left", 4, "Next."),
      "Strafe 4 m left on startup to evade incoming fire. Next.");
  } finally { setLanguage("zh"); }
});

test("all eight vocal titles follow the interface language and retain the original Japanese titles", () => {
  try {
    for (const [locale, script] of [["zh", /\p{Script=Han}/u], ["en", /[A-Za-z]/], ["ja", /[ぁ-ヿ]/u], ["ko", /\p{Script=Hangul}/u]]) {
      setLanguage(locale);
      const songs = Object.values(vocalTracks);
      assert.equal(new Set(songs.map(song => t(song.title))).size, 8);
      for (const {title} of songs) {
        assert.match(t(title), script);
        if (locale === "ja") assert.equal(t(title), title);
        else assert.notEqual(t(title), title);
      }
    }
    setLanguage("zh");
    assert.equal(t("SOUNDTRACK"), "游戏原声");
    assert.equal(t("{0} HIT", 3), "3 连击");
  } finally { setLanguage("zh"); }
});

test("stage text, weapon guides, form changes and directional branches have complete translations", () => {
  const seen = new Set();
  function checkDefinition(node) {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === "string" && ["name","note","hudName","ultimateName"].includes(key))
        assert.ok(Object.hasOwn(catalog, value), value);
      else checkDefinition(value);
    }
  }
  for (const stage of Object.values(data.stages)) {
    assert.ok(ui[stage.name], stage.name);
    assert.ok(ui[stage.brief], stage.brief);
  }
  for (const moveset of Object.values(directionalScores)) {
    for (const [direction, move] of Object.entries(moveset))
      if (direction !== "finish") assert.ok(guide[move.cue], move.cue);
  }
  try {
    setLanguage("en");
    for (const [id, fighter] of Object.entries(data.roster)) {
      checkDefinition(fighter);
      for (const alternate of fighter.has_mecha_form ? [false,true] : [false])
        for (const [, label] of skillRows(id, alternate)) assert.doesNotMatch(label, /\p{Script=Han}/u);
    }
  } finally { setLanguage("zh"); }
});
