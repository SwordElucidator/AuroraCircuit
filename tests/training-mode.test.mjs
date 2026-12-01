import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {loadOfficialPackages} from "../web/fighter-packages.js";
import {stagesIn, checkStage} from "../web/stage-packages.js";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {Vector3} from "three";
import {
  isTrainingMode, pinTrainingSeats, trainingModeUrl,
  TRAINING_FIGHTER, TRAINING_STAGE,
} from "../web/training-mode.js";

const root = new URL("../", import.meta.url);
const readJson = async path => JSON.parse(await readFile(new URL(path, root), "utf8"));
const packages = await loadOfficialPackages(readJson);
const stages = stagesIn(packages);
const whitebox = stages[TRAINING_STAGE];

test("the training launcher is recognised from the query flag and from the served page meta", () => {
  assert.equal(isTrainingMode("?mode=training"), true);
  assert.equal(isTrainingMode("?mode=TRAINING"), false, "the flag is exact, not fuzzy");
  assert.equal(isTrainingMode(""), false);
  assert.equal(isTrainingMode("?room=123456"), false);
  // A static page relies on the flag; the launcher server also stamps a meta
  // tag so that editing the URL cannot leave the mode.
  const doc = {querySelector: selector => selector === 'meta[name="training-only"]' ? {} : null};
  assert.equal(isTrainingMode("", doc), true);
  assert.equal(isTrainingMode("?mode=training", {querySelector: () => null}), true);
});

test("a launcher link keeps only the mode flag so a re-opened URL cannot fall back to the full menu", () => {
  const url = trainingModeUrl("http://127.0.0.1:4175/?room=123456&mode=training#lobby");
  assert.equal(url, "http://127.0.0.1:4175/?mode=training");
  assert.equal(trainingModeUrl("not a url"), "not a url");
});

test("the pinned seat is Selene in both seats and never drifts off the roster", () => {
  const roster = Object.keys(Object.fromEntries(
    packages.flatMap(pkg => pkg.entries.map(entry => [entry.id, entry.definition]))));
  assert.ok(roster.includes(TRAINING_FIGHTER), "Selene must exist in the roster");
  assert.deepEqual(pinTrainingSeats(null, roster), [TRAINING_FIGHTER, TRAINING_FIGHTER]);
  // Whatever the caller passes, both seats are the one selectable fighter.
  for (const requested of [["rin", "dual_k"], ["chloe", "yura"], [], null]) {
    assert.deepEqual(pinTrainingSeats(requested, roster), [TRAINING_FIGHTER, TRAINING_FIGHTER]);
  }
  // A roster without Selene still returns a usable pair instead of throwing.
  assert.deepEqual(pinTrainingSeats(["rin"], ["rin"]), ["rin", "rin"]);
});

test("the whitebox stage is a legal stage: flat ground, spread spawns and real media", async () => {
  assert.ok(whitebox, "whitebox_trial must be present in the shipped packages");
  // checkStage validates the authored JSON, which does not carry the mount path.
  const {folder, ...definition} = whitebox;
  assert.doesNotThrow(() => checkStage(definition, TRAINING_STAGE));
  assert.equal(whitebox.theme, TRAINING_STAGE);
  assert.equal(whitebox.crossings.length, 0, "a blockout has no bridges to hide behind");
  // Everything the renderer needs is really on disk, not a zero byte placeholder.
  for (const [role, file] of Object.entries(whitebox.assets)) {
    const bytes = await readFile(new URL(whitebox.folder + file, root));
    assert.ok(bytes.length > 512, role + " must not be empty");
  }
});

test("the whitebox ground is perfectly flat and only its cover boxes have height", () => {
  const terrain = new ArenaTerrain().setStage(whitebox, TRAINING_STAGE);
  for (const [x, z] of [[0, 0], [12, 9], [-25, 30], [40, -40], [0, -55]]) {
    assert.equal(terrain.height(new Vector3(x, 6, z), new Vector3(x, 6, z)), 0, `y at ${x},${z}`);
  }
  // Cover still blocks and can be stood on, so the blockout is a usable arena.
  const [x, z, w, d, h] = whitebox.cover[0];
  assert.equal(terrain.height(new Vector3(x, 6, z), new Vector3(x, 6, z)), h);
  assert.ok(terrain.clip(new Vector3(x, 1, z - d - 2), new Vector3(0, 0, 1), 10) < 10);
});

test("the launcher scripts stay runnable by cmd.exe", async () => {
  // cmd.exe parses a .bat byte-wise and only splits lines on CRLF. A file
  // written with bare LF collapses into one long command and fails with a wall
  // of "is not recognized as an internal or external command" errors, and any
  // non-ASCII byte before the `chcp 65001` line is read in the console's OEM
  // code page. Both are silent authoring mistakes, so pin them here.
  for (const name of ["训练场.bat", "停止训练场.bat"]) {
    const bytes = await readFile(new URL(name, root));
    const text = bytes.toString("utf8");
    const bare = text.replaceAll("\r\n", "");
    assert.ok(!bare.includes("\n"), name + " has a bare LF line ending");
    assert.ok(!bytes.toString("latin1").includes("\n") || text.includes("\r\n"), name);
    const lines = text.split("\r\n");
    const chcp = lines.findIndex(line => /^\s*chcp\s+65001/i.test(line));
    assert.ok(chcp >= 0, name + " never switches to UTF-8");
    for (const line of lines.slice(0, chcp))
      assert.ok(/^[\x00-\x7f]*$/.test(line), name + " has non-ASCII before chcp: " + line);
  }
  // The launcher must actually ask the server for the training mode, and the
  // stop script must target the port that launcher binds.
  const start = await readFile(new URL("训练场.bat", root), "utf8");
  assert.match(start, /serve\.mjs/);
  assert.match(start, /--training/);
  const stop = await readFile(new URL("停止训练场.bat", root), "utf8");
  const port = start.match(/set "PORT=(\d+)"/)?.[1];
  assert.ok(port, "launcher does not declare a port");
  assert.ok(stop.includes('set "PORT=' + port + '"'), "stop script targets a different port");
});

test("a training package never reaches the competitive catalog", async () => {
  const {officialCatalog, rawOfficialData} = await import("../scripts/official-source.mjs");
  const competitive = officialCatalog.packages.flatMap(pkg => pkg.stages);
  assert.ok(!competitive.includes(TRAINING_STAGE), "the blockout must not be a PvP stage");
  // The launcher still has to be able to load it locally.
  assert.ok(Object.hasOwn(rawOfficialData.stages, TRAINING_STAGE));
});
