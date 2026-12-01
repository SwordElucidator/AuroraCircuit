import {ANNOUNCEMENTS, LATEST_ANNOUNCEMENT, hasUnreadAnnouncement, shouldAutoOpenAnnouncement, markAnnouncementSeen} from "./announcements.js";
import {createGameAnalytics} from "./game-analytics.js";
import {chordKeys,chordLabels} from "./combo-chords.js";
import { t, fighterNames, fighterName, languages, setLanguage, preferredLanguage, currentLanguage } from "./i18n.js";
import { initUiSkin } from "./ui-skin.js";
import {fighterPalettes} from "./fighter-colors.js";
import {randomFighterPools, resolveFighter} from "./fighter-selection.js";
import {battleTelemetry,makeTeamHeader,energyPhase,lockPhase} from "./battle-hud.js";
import { skillRows, makeArmamentHud, skillResources, skillCombatInfo, hudGlyph } from "./armament-hud.js";
import { makeAttackRadar } from "./attack-radar.js";
import {loadOfficialPackages, mountPackages, checkOwnership} from "./fighter-packages.js";
import {stagesIn} from "./stage-packages.js";
import {installedPackages,changePackage,createExDefinition} from "./ex-packages.js";
import {packageLabel,addPackageFilters,showPackageManager} from "./package-menu.js";
import { assetUrl, setImportedAssets, enableAssetCache, preloadAssets } from "./assets.js";
import { makeHomePosters } from "./home-posters.js";
import { Match, prepare, redReticle, yellowLock } from "./combat.js";
import { frostSprinting } from "./locomotion.js";
import { SORTIE_READY_TICKS } from "./combat-pacing.js";
import { RoomClient, lobbyContents, fetchOfficialCatalog, matchProfile, recordLabel } from "./online.js";
import { placeHeroLens } from "./hero-portrait.js";
import { MatchLoading, rosterAssets } from "./match-loading.js";
import { featuredPilot, makeResultBoard } from "./result-board.js";
import { Cpu, levels } from "./ai.js";
import { View } from "./view.js";
import {
  Controls,
  preferences,
  save,
  defaults,
  names,
  keyLabel,
} from "./input.js";
import {bindableButton, bindPadButton, padBindings, padLabel, watchPadButtons} from "./pad-bindings.js";
import { AudioBus } from "./audio.js";
import { battleSong, songInfo } from "./battle-music.js";
import { battleBgmSelector, showMusicLibrary } from "./music-library.js";
import { directionLabels, travelDescription } from "./melee-branches.js";
import { directionalScores } from "./directional-choreography.js";
import { moodLabel } from "./suzune.js";
import { makeBurstCutIn } from "./burst-cutin.js";
import { createFinishShot } from "./finish-shot.js";
import {
  isTrainingMode, pinTrainingSeats, TRAINING_FIGHTER, TRAINING_STAGE,
} from "./training-mode.js";
import {
  dummyInput, createProbe, probeTick, createTrainingPanel, lockState,
  createBoxVisual, slotTable,
  loadTrainingSettings, saveTrainingSettings, meleeVolume,
  trainingDefaults, dummyModes, guardModes, slowChoices,
} from "./training.js";
const $ = (id) => document.getElementById(id);
// A dedicated training launcher opens this same page with ?mode=training. It
// keeps every match rule but pins the map, the seat and the entry screen.
const trainingOnly = isTrainingMode();
const cfg = preferences();
const invite = new URL(location.href).searchParams.get("room");
const inviteRoom = /^[0-9]{6}$/.test(invite) && location.protocol !== "file:";
let announcementStorage;
try { announcementStorage = window.localStorage; } catch { /* Storage can be disabled for this origin. */ }
let checkedAnnouncements = false, acknowledgedAnnouncement = false;
const usage = createGameAnalytics();
setLanguage(preferredLanguage(cfg.language, [navigator.language, ...(navigator.languages ?? [])]));
function localizeShell() {
  document.documentElement.lang = currentLanguage() === "zh" ? "zh-CN" : currentLanguage();
  document.title = currentLanguage() === "zh" ? "Aurora Circuit · 极光回路" : t("极光回路");
  for (const root of [document, $("load-meter").content]) {
    for (const node of root.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
    for (const node of root.querySelectorAll("[data-i18n-label]")) node.setAttribute("aria-label", t(node.dataset.i18nLabel));
  }
}
localizeShell();
await enableAssetCache();
const readGameJson = async path => {
  const response=await fetch(assetUrl(path));
  if (!response.ok) throw Error(path+" · "+response.status);
  return response.json();
};
const [official, legacyData] = await Promise.all([
  loadOfficialPackages(readGameJson),readGameJson("assets/game-data.json"),initUiSkin(),
]);
const officialData = prepare({defaults:legacyData.defaults,stages:stagesIn(official),
  roster:Object.fromEntries(official.flatMap(p=>p.entries.map(e=>[e.id,e.definition])))},{legacyRoster:false});
const builtCatalog = JSON.parse($("official-catalog")?.textContent || "null");
let packages=official, data=officialData, roster=Object.keys(data.roster), filterPackage="", stageFilter="";
let onlineData, onlinePicks, serverCatalog, catalogRequest=0;
let persistent=true, exPackages=[];
try { exPackages=await installedPackages(); } catch { persistent=false; }

const fighterProfiles = {
  ak_amiya: {title:"罗德岛术师", role:"中距离压制"},
  caster_a: {title:"冰晶术师", role:"远射支援"},
  dual_k: {title:"双刀剑士", role:"近战突击"},
  polearm_z: {title:"龙枪武者", role:"防反先锋"},
  mecha_s: {title:"蔷薇机甲", role:"换装全能"},
  knight_x: {title:"黑翼骑士", role:"强袭"},
  pyro_f: {title:"冰刃追击者", role:"控制"},
  chloe: {title:"鲸式机械女仆", role:"武装支援"},
  eleanor: {title:"星仪院首席", role:"阵地控制"},
  melody: {title:"星律试飞员", role:"射击机动"},
  rin: {title:"剑道少女", role:"高速近战"},
  suzune: {title:"猫咖吉他手", role:"干扰支援"},
  yura: {title:"月弧猫娘", role:"游击"},
  noel: {title:"高频折光试飞员", role:"机动截击"},
  sylvie: {title:"旧港高能风帆与护航防壁试验科首席护卫", role:"盾反突破"},
  meridian: {title:"潮汐观测所 · 子午测量官", role:"空间控场"},
};
const difficultyTints = ["#78efb2", "#73ccff", "#ffcd68", "#ff828e", "#cf99ff"];
const menu = $("menu");
menu.style.setProperty("--nebula", 'url("' + assetUrl("assets/skin/nebula.webp") + '")');
const logoUrl = assetUrl("assets/skin/arena-logo.webp");
const monogramUrl = assetUrl("assets/skin/arena-mark.png");
$("brand-logo").src = monogramUrl;
$("brand-icon").href = monogramUrl;
const setHomePostersActive = makeHomePosters($("home-posters"), $("poster-picker"));
menu.style.setProperty("--title-emblem", 'url("' + logoUrl + '")');
if (window.FontFace) {
  const face = new FontFace("Night Train UI", 'url("' + assetUrl("assets/skin/night-train.ttf") + '")', { weight: "100 900" });
  document.fonts.add(face);
  face.load().catch(() => document.fonts.delete(face));
}
const input = new Controls(cfg),
  audio = new AudioBus(cfg);
let net = null, seats = [0], watching = [], lastNetworkFrame = 0;
usage.onDisable(() => net?.send({type:"analyticsOff"}));
let matchChoice = roster[0];
let weaponPanels = [];
let healthPanels = [];
let radarPanels = [];
let partnerPanels = [];
let enemyScoreLines = [];
let telemetry, teamHeader, banners, hudRefs;
let burstHud, victoryScene;
let drawnCutIn = null;
let finishShot = null, finishResult = null;
// Training ground. `training` is non-null only while a training match is live;
// `trainingSettings` persists across matches and sessions.
let training = null;
const trainingSettings = loadTrainingSettings();
let screen = "",
  solo = true,
  // A training-only build starts already seated: Selene on the whitebox trial.
  ids = trainingOnly ? pinTrainingSeats(null, roster) : [roster[0], roster[1]],
  stage = trainingOnly && Object.hasOwn(data.stages, TRAINING_STAGE)
    ? TRAINING_STAGE : Object.keys(data.stages)[0],
  view,
  world,
  cpuBySeat = [],
  modalBack = null,
  token = 0,
  acc = 0,
  previous = performance.now(),
  focusIndex = 0,
  settingsFrom = "home",
  bindingSlot = 0,
  bindingDevice = "keyboard",
  capture = null;
function refreshLocalPackages(installed) {
  const oldEx=packages.filter(p=>!p.official && p.enabled);
  for (const pkg of oldEx) for (const id of pkg.fighters) {
    portraits.delete(id);
    delete fighterNames[id]; delete fighterProfiles[id]; delete fighterPalettes[id];
    for (const key of [id,id+"/alt"]) {audio.bankLoads.delete(key);audio.fighterBanks.delete(key);}
  }
  for (const pkg of oldEx) for (const id of pkg.stages ?? []) audio.tracks.delete("stages/"+id);
  const accepted=[...official];
  for (const pkg of installed) {
    // A new official release can reserve a code used by an older local package.
    // Keep the original ZIP available for export and removal.
    try { checkOwnership(pkg,accepted); accepted.push(pkg); }
    catch(error) { accepted.push({...pkg,enabled:false,conflict:error.message}); }
  }
  packages=accepted;
  const localRoster={...officialData.roster};
  for (const pkg of packages.filter(p=>!p.official && p.enabled)) for (const entry of pkg.entries) {
    const def=createExDefinition(entry,officialData.roster);
    localRoster[entry.id]=def;
    fighterProfiles[entry.id]=fighterProfiles[def.behaviorId];
    fighterPalettes[entry.id]=fighterPalettes[def.behaviorId];
    fighterNames[entry.id]=Array(4).fill(entry.name);
  }
  data={...officialData,roster:localRoster,stages:stagesIn(packages)}; roster=Object.keys(localRoster);
  mountPackages(packages); setImportedAssets(packages);
  if (!packages.some(p=>p.enabled && p.fighters.length && p.id===filterPackage)) filterPackage="";
  if (!packages.some(p=>p.enabled && p.stages?.length && p.id===stageFilter)) stageFilter="";
  if (!Object.hasOwn(data.stages,stage)) stage=Object.keys(data.stages)[0];
  for (let i=0;i<ids.length;i++) if (!localRoster[ids[i]]) ids[i]=null;
}
let packageDirty=false, refreshTicket=0, pickerSlot=0, managerBack=home, managerSeat=null;
const packageUpdates=typeof BroadcastChannel==="function" ? new BroadcastChannel("aurora-packages") : null;
function installLocalSnapshot() {
  view?.reset(); preloadAssets([]); ++portraitRequest; ++pickVoiceRequest;
  fighterArt.replaceChildren(); refreshLocalPackages(exPackages); packageDirty=false;
}
function showChangedRoster() {
  if (net || !["home","modes","packages","fighter","opponent","difficulty","stage"].includes(screen)) return;
  installLocalSnapshot();
  const order=solo && ids.length===4 ? [0,2,1,3] : ids.map((_,i)=>i);
  const invalid=order.find(i=>!ids[i]);
  if (screen==="packages") {
    if (invalid!==undefined && (managerBack===maps ||
        (managerSeat!==null && order.indexOf(invalid)<order.indexOf(managerSeat)))) {
      managerSeat=invalid; managerBack=()=>pick(invalid);
    }
    packageMenu(managerBack,managerSeat);
  } else if (["fighter","opponent"].includes(screen)) {
    pick(invalid!==undefined && order.indexOf(invalid)<order.indexOf(pickerSlot) ? invalid : pickerSlot);
  } else if (invalid!==undefined && ["difficulty","stage"].includes(screen)) pick(invalid);
  else if (screen==="stage") maps();
}
async function syncLocalPackages() {
  const ticket=++refreshTicket;
  const installed=await installedPackages();
  if (ticket!==refreshTicket) return;
  exPackages=installed; packageDirty=true; showChangedRoster();
}
if (packageUpdates) packageUpdates.onmessage=()=>{ if (persistent) syncLocalPackages().catch(console.warn); };
function packageMenu(back=home, seat=null) {
  managerBack=back; managerSeat=seat;
  title("packages","PACKAGES",t("内容包"),back);
  const page=$("page");
  const displayed=packages;
  showPackageManager(page,displayed,async(action,id,incoming)=>{
    if (persistent) {
      await changePackage(action,id,official,incoming,displayed.find(p=>!p.official && p.id===id)?.installation);
      packageUpdates?.postMessage(id);
      await syncLocalPackages(); return;
    } else {
      if (official.some(p=>p.id===id) && !(action==="remove" && exPackages.some(p=>p.id===id))) throw Error(t("官方包受保护"));
      const old=exPackages.find(p=>p.id===id);
      if (incoming) checkOwnership(incoming,[...official,...exPackages],action==="update");
      if (action==="enable" && old) checkOwnership(old,[...official,...exPackages],true);
      exPackages=exPackages.filter(p=>p.id!==id);
      if (incoming) exPackages.push({...incoming,enabled:old?.enabled??true});
      else if (old && action!=="remove") exPackages.push({...old,enabled:action==="enable"});
    }
    packageDirty=true; showChangedRoster();
  },persistent);
}
function btn(label, fn, sub = "", pic = "", cue = "ui_select") {
  const b = document.createElement("button");
  b.className = "row";
  b.innerHTML =
    (pic ? '<img class="portrait" alt="" src="' + assetUrl(pic) + '">' : "") +
    '<div class="col"><strong></strong><small></small></div><em>›</em>';
  b.querySelector("strong").textContent = label;
  b.querySelector("small").textContent = sub && label.toLowerCase() !== sub.toLowerCase() ? sub : "";
  b.addEventListener("pointermove", event => {
    if (event.pointerType === "mouse" && (event.movementX || event.movementY) && document.activeElement !== b)
      b.focus({ preventScroll: true });
  });
  b.onclick = () => {
    audio.activate();
    audio.interfaceCue(cue);
    fn();
  };
  return b;
}
function backdrop(path) {
  const art = $("art"), next = 'url("' + assetUrl(path) + '")';
  if (art.style.getPropertyValue("--art") === next) return;
  art.style.setProperty("--art", next);
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    art.getAnimations().forEach(animation => animation.cancel());
    art.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
  }
}
function menuArt(id, caption = true) {
  menu.style.setProperty("--pilot", fighterPalettes[id].accent);
  backdrop("assets/selection/" + id + ".webp");
  $("caption").className = "profile hide-small";
  $("caption").innerHTML = caption
    ? "<small>" +
      t(fighterProfiles[id].title) +
      "</small><strong>" +
      fighterName(id) +
      "</strong>"
    : "";
}
const fighterArt = $("fighter-art");
const wideSelection = window.matchMedia("(min-aspect-ratio: 4/3) and (min-height: 460px)");
let portraitRequest = 0;
const portraits = new Map();
function selectionPortrait(id) {
  if (!portraits.has(id)) {
    const image = new Image(1024,1536);
    image.alt = "";
    image.className = "cutout";
    image.dataset.fighter = id;
    image.src = assetUrl("assets/selection/full/" + id + ".webp");
    portraits.set(id,image);
  }
  return portraits.get(id);
}
async function showSelectionBanner(id) {
  if (!data.roster[id] || !wideSelection.matches || !["fighter","opponent"].includes(screen)) return;
  const image = new Image();
  image.src = assetUrl("assets/selection/" + id + ".webp");
  try { await image.decode(); } catch { return; }
  if (menu.dataset.preview !== id || !["fighter","opponent"].includes(screen)) return;
  menu.style.setProperty("--selection-banner", 'url("' + image.src + '")');
  menu.dataset.illustrated = "";
}
wideSelection.addEventListener("change", () => {
  if (wideSelection.matches && menu.dataset.preview) showSelectionBanner(menu.dataset.preview);
});
function setSelectionPalette(id) {
  const {accent,shadow,glow} = fighterPalettes[id] ?? {accent:"#a7eff5",shadow:"#111d35",glow:"#386778"};
  if (menu.dataset.preview !== id) {
    menu.dataset.preview = id;
    delete menu.dataset.illustrated;
    showSelectionBanner(id);
  }
  menu.style.setProperty("--pilot", accent);
  menu.style.setProperty("--sky-shadow", shadow);
  menu.style.setProperty("--sky-glow", glow);
}
async function showFighterArt(id) {
  const request = ++portraitRequest;
  if (id==="random" || id.startsWith("random-")) {
    fighterArt.replaceChildren();
    setSelectionPalette(id);
    return;
  }
  if (fighterArt.firstElementChild?.dataset.fighter === id) {
    setSelectionPalette(id);
    return;
  }
  const image = selectionPortrait(id);
  if (!fighterArt.firstElementChild) fighterArt.append(image);
  try {
    await image.decode();
  } catch {
    if (request !== portraitRequest) return;
    image.className = "portrait-fallback";
    image.src = assetUrl("assets/selection/cards/" + id + ".webp");
    try { await image.decode(); } catch { return; }
  }
  if (request !== portraitRequest || !["fighter","opponent"].includes(screen)) return;
  setSelectionPalette(id);
  fighterArt.replaceChildren(image);
}
function title(kind, head, sub = "", back = null) {
  if (!["fighter","opponent","difficulty","stage","queue","lobby","loading"].includes(kind))
    preloadAssets([]);
  finishShot = finishResult = null;
  if (fighterArt.parentElement !== menu) menu.append(fighterArt);
  if (view && screen === "end" && kind !== "loading") view.reset();
  victoryScene = null;
  screen = kind;
  if ($("caption").parentElement !== menu) menu.append($("caption"));
  document.body.dataset.screen = kind;
  setHomePostersActive(kind === "home");
  capture = null;
  input.clear(kind === "settings" && settingsFrom === "pause");
  $("menu").hidden = false;
  $("battle").hidden = true;
  delete $("page").dataset.outcome;
  $("page").className = kind === "home" ? "home" : "";
  $("page").scrollTop = 0;
  menu.style.removeProperty("--pilot");
  delete menu.dataset.preview;
  delete menu.dataset.illustrated;
  $("noticeShortcut").hidden = $("settingsShortcut").hidden = (["loading", "settings", "end","lobby","connecting"].includes(kind) || !!net);
  $("breadcrumb").textContent = sub || t("主菜单");
  $("location").textContent = t("极光回路");
  $("footHint").innerHTML =
    "<kbd>" + (["fighter", "opponent", "stage"].includes(kind) ? "← ↑ ↓ →" : "↑ ↓") +
    `</kbd> ${t("选择")}　 <kbd>Enter</kbd> ${t("确认")}` +
    (back ? `　 <kbd>Esc</kbd> ${t("返回")}` : "");
  $("page").innerHTML =
    (back ? `<button class="back">${t("← 返回")}</button>` : "") +
    (kind === "home"
      ? '<h1 lang="en"><img src="' + logoUrl + '" alt="Aurora Circuit"></h1>'
      : '<div class="rubric"></div><h2></h2>');
  if (kind !== "home") {
    $("page").querySelector(".rubric").textContent = head;
    $("page").querySelector("h2").textContent = sub;
  }
  if (back) $("page").querySelector(".back").onclick = () => {
    audio.interfaceCue("ui_back");
    back();
  };
  $("modal").hidden = true;
  modalBack = null;
}
function list(rows, grid = false, initial = 0) {
  const box = document.createElement("div");
  box.className = grid ? "grid-menu" : "menu-list";
  if (grid) {
    box.style.setProperty("--columns", rows.length);
    box.style.setProperty("--half-columns", Math.ceil(rows.length / 2));
  }
  $("page").append(box);
  for (const [i, row] of rows.entries()) {
    row.style.setProperty("--row-order", Math.min(i, 5));
    box.append(row);
    const sel = () => {
      if (box.querySelector(".selected") && !row.classList.contains("selected"))
        audio.interfaceCue("ui_focus");
      for (const b of box.children) b.classList.remove("selected");
      row.classList.add("selected");
      focusIndex = i;
    };
    row.addEventListener("focus", sel);
  }
  rows[initial]?.focus({ preventScroll: true });
  focusIndex = initial;
  return box;
}
function home() {
  usage.end();
  token++;
  net?.close(); net = null;
  unmountTraining();
  world = null;
  if (packageDirty) installLocalSnapshot();
  view?.reset();
  audio.endBattle();
  audio.setMusic("menu", {fadeMs:220});
  // The training launcher has exactly one destination. Skip the main menu so
  // the launcher cannot be used to reach anything else.
  if (trainingOnly) { solo = true; trainingSetup(); return; }
  title("home", "", t("极光回路"));
  $("caption").replaceChildren();
  const news = btn(t("更新公告"), () => openAnnouncements(news), "v" + LATEST_ANNOUNCEMENT.version + " · " + t("查看变更历史"));
  news.id = "homeAnnouncements";
  news.setAttribute("aria-haspopup", "dialog");
  const badge = document.createElement("b");
  badge.className = "notice-badge";
  badge.textContent = t("新版本");
  news.querySelector("strong").append(badge);
  list([
    btn(t("单人对战"), soloModes, t("1v1 / 2v2 电脑对战")),
    btn(t("本地对战"), localModes, t("双人 / 四人分屏")),
    btn(t("线上对战"), onlineModes, t("1v1 / 2v2 胜率匹配")),
    btn(t("训练场"), () => { solo = true; trainingSetup(); }, t("机体手感调试")),
    btn(t("内容包"),() => packageMenu(),t("角色与地图")),
    btn(t("BGM 库"), musicLibrary),
    news,
    btn(t("游戏设置"), () => settings("home"), t("SETTINGS")),
    btn(t("退出游戏"), standby, t("QUIT")),
  ]);
  refreshNoticeBadge();
  if (!checkedAnnouncements) {
    checkedAnnouncements = true;
    if (shouldAutoOpenAnnouncement({storage:announcementStorage, inviteRoom})) openAnnouncements(document.activeElement);
  }
}
function bgmOptions() {
  return {battleBgm:cfg.battleBgm, onBattleBgmChange(track) { cfg.battleBgm = track; save(cfg); }};
}
function musicLibrary() {
  title("music", t("SOUNDTRACK"), t("BGM 库"), home);
  showMusicLibrary($("page"), data.stages, audio, bgmOptions());
}
function chooseFormat(mode, count) {
  solo = mode === "solo";
  ids = Array.from({length:count}, (_,i) => ids[i] || roster[i]);
  pick(0);
}
function soloModes() {
  selectionPortrait(ids[0] ?? roster[0]);
  audio.setMusic("menu", {fadeMs:200});
  title("modes",t("SINGLE PLAYER"),t("单人对战"),home);
  list([
    btn(t("单人 1v1"), () => chooseFormat("solo", 2), t("你与一名 CPU 对手交战")),
    btn(t("单人 2v2"), () => chooseFormat("solo", 4), t("你和一名 CPU 队友迎战两名 CPU 对手")),
  ]);
}
function localModes() {
  selectionPortrait(ids[0] ?? roster[0]);
  audio.setMusic("menu", {fadeMs:200});
  title("modes",t("LOCAL VERSUS"),t("本地对战"),home);
  list([
    btn(t("本地双人 · 1v1"),()=>chooseFormat("local",2),t("左右分屏 · 每人独立视角")),
    btn(t("本地四人 · 2v2"),()=>chooseFormat("local",4),t("四格分屏 · P1、P3 对 P2、P4")),
  ]);
  $("page").insertAdjacentHTML("beforeend",`<p class="details">${t("四人局可用两套键盘键位和两只手柄（P3、P4），也可用四只手柄。设置中可为 P3、P4 绑定键盘。")}</p>`);
}
// ---------------------------------------------------------------- training

// Training is a normal solo match with the CPU seat replaced by a scripted
// dummy. The setup screen writes straight into trainingSettings; nothing here
// touches `cfg`, so a training session never edits real match preferences.
function trainingSetup() {
  // A training-only build pins both the seat and the map, so the setup screen
  // is a launcher rather than a menu: no fighter picker, no stage picker and
  // no way back into the rest of the game.
  if (trainingOnly) {
    solo = true;
    ids = pinTrainingSeats(ids, roster);
    if (Object.hasOwn(data.stages, TRAINING_STAGE)) stage = TRAINING_STAGE;
  }
  selectionPortrait(ids[0] ?? roster[0]);
  audio.setMusic("menu", { fadeMs: 200 });
  title("modes", t("TRAINING"), trainingOnly ? t("训练场 · 白盒") : t("训练场"), trainingOnly ? null : home);
  const page = $("page");
  const rows = [];

  const dummyLabels = {
    still: t("静止不动"),
    walk: t("前后移动"),
    jump: t("原地起跳"),
    random: t("随机乱动"),
    mirror: t("复读你的招式"),
  };
  const cycles = (key, values) => {
    const current = trainingSettings[key];
    trainingSettings[key] = values[(values.indexOf(current) + 1) % values.length];
    saveTrainingSettings(trainingSettings);
    audio.interfaceCue("ui_select");
    trainingSetup();
  };

  rows.push(btn(
    t("锁定靶标"), () => {
      trainingSettings.target = !trainingSettings.target;
      saveTrainingSettings(trainingSettings);
      trainingSetup();
    },
    trainingSettings.target ? t("开 · 始终锁定木桩") : t("关 · 不自动锁定"),
  ));
  rows.push(btn(
    t("木桩行为"), () => cycles("dummy", dummyModes),
    dummyLabels[trainingSettings.dummy], "", "ui_select",
  ));
  rows.push(btn(
    t("木桩耐久"), () => {
      trainingSettings.dummyHp = trainingSettings.dummyHp === "infinite" ? "normal" : "infinite";
      saveTrainingSettings(trainingSettings);
      trainingSetup();
    },
    trainingSettings.dummyHp === "infinite" ? t("无限 · 打不倒") : t("正常 · 会被击坠"),
  ));
  rows.push(btn(
    t("木桩防御"), () => cycles("guard", guardModes),
    trainingSettings.guard === "always" ? t("持续举盾 / 反击姿态") : t("不防御"),
  ));
  rows.push(btn(
    t("时间流速"), () => cycles("slow", slowChoices),
    trainingSettings.slow === 1 ? t("正常") : t("1/{0} 慢放", Math.round(1 / trainingSettings.slow)),
  ));
  const toggle = (key, label) => btn(label, () => {
    trainingSettings[key] = !trainingSettings[key];
    saveTrainingSettings(trainingSettings);
    trainingSetup();
  }, trainingSettings[key] ? t("开") : t("关"));
  rows.push(toggle("refill", t("补给不回血")));
  rows.push(toggle("regen", t("击坠立即复位")));
  rows.push(toggle("showFrames", t("帧数条")));
  rows.push(toggle("showTelemetry", t("数据读数")));
  rows.push(toggle("showInput", t("输入监视")));
  rows.push(toggle("showBoxes", t("判定框")));

  const grid = list(rows, false, 0);
  grid.classList.add("training-setup");

  const note = document.createElement("p");
  note.className = "details";
  note.textContent = trainingOnly
    ? t("训练场使用与正式对战完全相同的 60 Hz 战斗模拟。木桩只是一段脚本输入，不会改变机体数值。按 Esc 可随时打开调试菜单。本启动器只打开训练场：机体固定为塞雷妮，地图固定为白盒训练场。")
    : t("训练场使用与正式对战完全相同的 60 Hz 战斗模拟。木桩只是一段脚本输入，不会改变机体数值。按 Esc 可随时打开调试菜单。");

  const start = btn(t("进入训练场"), () => {
    ids = trainingOnly
      ? pinTrainingSeats(ids, roster)
      : [ids[0] ?? roster[0], roster.find(id => id !== (ids[0] ?? roster[0])) ?? roster[0]];
    launchTraining();
  }, trainingOnly
    ? t("{0} · 白盒训练场", fighterName(ids[0]))
    : t("选择机体后再开始"), "", "ui_ready");
  start.classList.add("training-start");

  if (trainingOnly) {
    // The launcher's whole job is one button. Put it above the switches so it
    // is visible without scrolling and Enter starts the session immediately.
    grid.before(start);
    start.after(note);
  } else {
    page.append(note, start);
  }
  start.focus({ preventScroll: true });
}

function launchTraining() {
  training = {
    probe: createProbe(),
    settings: trainingSettings,
    panel: null,
    boxes: null,
    lastInput: null,
    startedAt: performance.now(),
  };
  launch();
}

// The dummy is a scripted input for seat 1. Returning a plain input object keeps
// `Match` unaware that it is not a player.
function sampleTrainingDummy(actor) {
  if (!training) return {};
  return dummyInput(world, actor, training.settings);
}

// Top up resources and hold the lock on the dummy. Runs before each tick so the
// player can chain without waiting for a reload.
function prepareTrainingTick() {
  if (!training) return;
  const player = world.f[0];
  const dummy = world.f[1];
  if (training.settings.refill && player) {
    player.boost = Math.max(player.boost, player.def.boost_max);
    for (const [key, res] of Object.entries(player.ammo ?? {})) {
      if (res && res.n !== undefined && res.n < (player.kit[key]?.ammo_max ?? 0)) {
        res.n = player.kit[key].ammo_max;
        res.cd = 0;
        res.reload = 0;
      }
    }
  }
  if (!dummy) return;
  if (training.settings.dummyHp === "infinite") {
    // Top up before the KO check rather than after, so a lethal combo still
    // shows its damage number but never takes the dummy out of the fight.
    if (dummy.hp < dummy.def.hp_max) dummy.hp = dummy.def.hp_max;
    dummy.cost = Math.max(dummy.cost, dummy.def.cost);
  }
  // Lock target: the dummy is the only enemy, so keep the player's lock pinned
  // to it. `Match.tick` re-targets away from a helpless opponent, so this has to
  // be re-applied every frame rather than set once.
  if (training.settings.target && player) {
    player.lock = true;
    if (player.opponent !== dummy) {
      player.opponent = dummy;
      player.trackEpoch++;
    }
  }
  // Remember what the player just committed to, for mirror mode.
  if (training.settings.dummy === "mirror" && player?.move)
    dummy.trainingLastPlayerMove = player.move.move_id;
}

function playerName(i) {
  if (training && i === 1) return t("木桩");
  if (!solo || i === 0) return "P" + (i + 1);
  if (ids.length === 2) return "CPU";
  return i === 2 ? t("CPU 队友") : t("CPU 对手 {0}", i === 1 ? 1 : 2);
}
function teamName(i) { return i%2 ? t("红队") : t("蓝队"); }
function seatLabel(i) { return playerName(i) + (ids.length === 4 ? " · " + teamName(i) : ""); }

function queueMatch(count) {
  connectRoom({type:"queue",count,fighter:resolveFighter(matchChoice,onlinePicks)});
}
async function onlineModes() {
  title("online",t("ONLINE VERSUS"),t("线上对战"),home);
  if (location.protocol === "file:") {
    $("page").insertAdjacentHTML("beforeend",`<p class="details">${t("请输入联机版网址开始匹配，也可以打开好友发来的邀请链接。")}</p><form class="room-entry"><input type="url" required placeholder="https://…" aria-label="${t("服务器网址")}"><button class="minor">${t("打开联机版")}</button></form>`);
    const form = $("page").querySelector("form");
    form.onsubmit = e => {
      e.preventDefault(); const url = new URL(form.firstChild.value);
      if (["http:","https:"].includes(url.protocol)) location.assign(url.href);
    };
    form.firstChild.focus(); return;
  }
  if (!await readServerRoster("online",onlineModes)) return;
  const picker = document.createElement("label");
  picker.className = "match-picker";
  picker.innerHTML = `<img alt=""><b class="random-mark" aria-hidden="true" hidden>?</b><span>${t("出战角色")}<select aria-label="${t("出战角色")}" data-fighter-picker></select></span>`;
  const select = picker.querySelector("select");
  for (const id of Object.keys(onlineData.roster)) select.add(new Option(fighterName(id),id));
  for (const [id,pick] of onlinePicks) select.add(new Option(t(pick.label),id));
  select.value = matchChoice;
  const selectFighter = () => {
    matchChoice = select.value;
    setSelectionPalette(matchChoice);
    const random = onlinePicks.has(matchChoice);
    picker.firstChild.hidden = random;
    picker.querySelector(".random-mark").hidden = !random;
    if (!random) picker.firstChild.src = assetUrl("assets/selection/cards/"+matchChoice+".webp");
  };
  select.onchange = selectFighter; selectFighter(); $("page").append(picker);
  const counts = [2,4];
  const matches = counts.map(count => btn(count === 2 ? t("1v1 匹配") : t("2v2 匹配"),
    () => queueMatch(count),t("正在读取战绩…")));
  const friend = btn(t("好友房间"),privateRooms,t("创建房间或输入房间号"));
  list([...matches,friend]);
  matches.forEach(b=>{ b.disabled = true; });
  matchProfile().then(records => {
    if (!picker.isConnected) return;
    counts.forEach((count,i) => {
      matches[i].querySelector("small").textContent = recordLabel(records[count]);
      matches[i].disabled = false;
    });
    if (document.activeElement === document.body) matches[0].focus();
  }).catch(() => {
    if (!picker.isConnected) return;
    matches.forEach(b=>{ b.querySelector("small").textContent = t("战绩服务暂不可用"); });
    $("page").append(btn(t("重试连接"),onlineModes));
  });
}
function privateRooms() {
  title("private",t("PRIVATE ROOM"),t("好友房间"),onlineModes);
  list([
    btn(t("创建 1v1 房间"),()=>connectRoom({type:"create",count:2}),t("两名玩家")),
    btn(t("创建 2v2 房间"),()=>connectRoom({type:"create",count:4}),t("四名玩家 · P1、P3 对 P2、P4")),
  ]);
  $("page").insertAdjacentHTML("beforeend",`<form class="room-entry"><input inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="${t("六位房间号")}" aria-label="${t("六位房间号")}"><button class="minor">${t("加入房间")}</button></form>`);
  const form = $("page").querySelector("form");
  form.onsubmit = e => { e.preventDefault(); connectRoom({type:"join",code:form.firstChild.value.trim()}); };
}
function showLobby() {
  const choosingFighter = document.activeElement?.matches("select[data-fighter-picker]");
  audio.setMusic("menu", {fadeMs:200});
  title("lobby",t("ONLINE ROOM"),net.lobby.seats.length === 4 ? t("2v2 联机房间") : t("1v1 联机房间"),home);
  prepareRoster(net.lobby.seats.filter(seat => seat?.ready).map(seat => seat.fighter));
  setSelectionPalette(net.lobby.seats[net.slot].fighter);
  lobbyContents($("page"),net,onlineData,btn,home,onlinePicks);
  if (choosingFighter) $("page").querySelector("select[data-fighter-picker]:enabled")?.focus();
}
function leaveMatchmaking() { home(); onlineModes(); }
function showQueue(msg) {
  if (screen !== "queue") {
    const interrupted = screen === "loading";
    ++token;
    world = null;
    if (interrupted) view?.reset();
    audio.setMusic("menu");
    title("queue",t("MATCHMAKING"),msg.count === 2 ? t("正在匹配 1v1") : t("正在匹配 2v2"),leaveMatchmaking);
    prepareRoster([msg.fighter]);
    const panel = document.createElement("div");
    panel.className = "match-wait";
    panel.innerHTML = '<img alt=""><div><strong></strong><p></p><span></span></div>';
    panel.firstChild.src = assetUrl("assets/selection/cards/"+msg.fighter+".webp");
    panel.querySelector("strong").textContent = fighterName(msg.fighter);
    panel.querySelector("p").textContent = recordLabel(msg.record);
    $("page").append(panel);
    const hint = document.createElement("p"); hint.className="details";
    hint.textContent = interrupted ? t("有玩家未完成载入，已保留你的等待时间并重新匹配。") :
      t("找到足够玩家后自动出击。场次少时，匹配胜率会向 50% 校准。");
    $("page").append(hint);
    list([btn(t("取消匹配"),leaveMatchmaking)]);
  }
  const seconds = Math.floor(msg.waitMs/1000);
  $("page").querySelector(".match-wait span").textContent =
    t("已等待 {0}:{1}　·　匹配胜率差 ≤ {2} 个百分点", Math.floor(seconds/60), String(seconds%60).padStart(2,"0"), msg.window);
}
async function readServerRoster(expectedScreen,retry) {
  const sequence=++catalogRequest;
  const node=document.createElement("p"); node.className="details"; node.textContent=t("正在读取官方内容包…"); $("page").append(node);
  try {
    const catalog=await fetchOfficialCatalog(builtCatalog);
    if (sequence!==catalogRequest || screen!==expectedScreen || !node.isConnected) return false;
    serverCatalog=catalog;
    const allowed=catalog.packages.flatMap(pkg=>pkg.fighters);
    const allowedStages=catalog.packages.flatMap(pkg=>pkg.stages);
    onlineData={...officialData,roster:Object.fromEntries(allowed.map(id=>[id,officialData.roster[id]])),
      stages:Object.fromEntries(allowedStages.map(id=>[id,officialData.stages[id]]))};
    onlinePicks=randomFighterPools(onlineData.roster);
    if (!onlineData.roster[matchChoice] && !onlinePicks.has(matchChoice)) matchChoice=allowed[0];
    node.remove(); return true;
  } catch(error) {
    if (node.isConnected) { node.textContent=t(error.message); $("page").append(btn(t("重试连接"),retry)); }
    return false;
  }
}
async function connectRoom(request) {
  title("connecting",t("ONLINE ROOM"),request.type === "queue" ? t("正在加入匹配") : t("正在连接房间"),request.type === "queue" ? leaveMatchmaking : home);
  if (!await readServerRoster("connecting",()=>connectRoom(request))) return;
  if (request.type==="queue" && !onlineData.roster[request.fighter]) {onlineModes();return;}
  request={...request,catalogRevision:serverCatalog.revision};
  const disconnected = reason => {
    home(); onlineModes();
    dialog(t("联机连接已结束"),reason,[[t("返回联机菜单"),onlineModes]],onlineModes);
  };
  try {
    net = new RoomClient(request, msg => {
      if (msg.type === "error" && screen==="lobby") {showLobby(); const note=document.createElement("p");note.textContent=t(msg.reason);$("page").append(note);return;}
      if (msg.type === "queued") showQueue(msg);
      if (msg.type === "lobby" && ["connecting","lobby"].includes(screen)) showLobby();
      if (msg.type === "load") {
        if (!Object.hasOwn(onlineData.stages,msg.stage) || !Array.isArray(msg.ids) || msg.ids.some(id=>!Object.hasOwn(onlineData.roster,id))) { disconnected(t("官方内容包版本已变更，请刷新游戏。")); return; }
        solo = false; ids = msg.ids; stage = msg.stage; launch();
      }
      if (msg.type === "start" && world && screen === "loading") {
        resume(); render(0); playSortie();
      }
      if (msg.type === "frames" && world) {
        if (msg.first !== world.inputFrame+1) { disconnected(t("对战帧失去同步，请重新加入房间。")); return; }
        for (const frame of msg.frames) stepWorld(frame);
        lastNetworkFrame = performance.now();
      }
      if (msg.type === "result" && world) {
        const playFinish = finishShot && msg.forfeit == null && msg.winner === world.result;
        if (world.result === null) audio.event({type:"matchEnd", a:world.f[net.slot], frame:world.frame, winner:msg.winner});
        world.result = msg.winner;
        if (!msg.scorecard) msg.stats.forEach(([hp,cost],i) => { world.f[i].hp = hp; world.f[i].cost = cost; });
        if (net.matchCount) net.close();
        if (playFinish) {
          finishResult = msg;
          if (finishShot.done) results(msg);
        } else results(msg);
      }
    }, disconnected,usage.identity);
  } catch { disconnected(t("无法连接房间服务器，请从联机版网址进入。")); }
}
function standby() {
  dialog(
    t("已退出对战"),
    t("按下返回即可重新进入主菜单。"),
    [[t("返回主菜单"), home]],
    home,
  );
  audio.setMusic("menu", { paused: true });
}
let pickVoiceRequest = 0;
function prepareRoster(confirmed) {
  const paths = [...rosterAssets(confirmed, cfg.quality)];
  preloadAssets(paths.filter(path => !view?.cache.has(path)));
}
function pick(slot, previewId = ids[slot]) {
  pickerSlot=slot;
  const owners=new Map(packages.filter(p=>p.enabled).flatMap(p=>p.fighters.map(id=>[id,p])));
  const visible=roster.filter(id=>!filterPackage || owners.get(id).id===filterPackage);
  const randomPicks=randomFighterPools(Object.fromEntries(visible.map(id=>[id,data.roster[id]])));
  if (!visible.includes(previewId)) previewId=visible[0];
  if (screen !== "fighter" && screen !== "opponent") {
    audio.setMusic("select", {fadeMs:220});
    audio.operatorCue("select_fighter");
  }
  const order = solo && ids.length === 4 ? [0,2,1,3] : ids.map((_,i) => i);
  const index = order.indexOf(slot), previousSlot = order[index-1], nextSlot = order[index+1];
  prepareRoster(order.slice(0,index).map(seat => ids[seat]));
  const soloDuelOpponent = solo && ids.length === 2 && slot === 1;
  const teammate = solo && slot === 2;
  title(
    slot ? "opponent" : "fighter",
    !slot ? t("SELECT FIGHTER") : teammate ? t("PARTNER SELECT") : solo ? t("OPPONENT SELECT") : t("{0} SELECT", playerName(slot)),
    soloDuelOpponent ? t("选择对手") : t("选择 {0} 角色", solo ? playerName(slot) : seatLabel(slot)),
    index ? () => pick(previousSlot) : solo ? soloModes : localModes,
  );
  $("caption").replaceChildren();
  const page = $("page");
  page.append(fighterArt);
  setSelectionPalette(previewId);
  if (slot) {
    page.classList.add("opponent-menu");
    if (teammate) page.classList.add("teammate-menu");
    page.insertAdjacentHTML("beforeend",
      '<div class="locked-pilot"><img alt=""><div><small></small><strong></strong></div><i aria-hidden="true"></i></div>');
    const locked = page.querySelector(".locked-pilot");
    locked.querySelector("small").textContent = t("{0} · 已选角色", seatLabel(previousSlot));
    locked.querySelector("img").src = assetUrl("assets/selection/cards/" + ids[previousSlot] + ".webp");
    locked.querySelector("strong").textContent = fighterName(ids[previousSlot]);
    locked.querySelector("i").textContent = previousSlot % 2 === slot % 2 ? "+" : "VS";
    if(ids.length===4){
      for(const confirmed of order.slice(0,index-1)){
        const chip=document.createElement("img");chip.className="squad-chip";chip.src=assetUrl("assets/selection/cards/"+ids[confirmed]+".webp");
        chip.alt=seatLabel(confirmed)+" "+fighterName(ids[confirmed]);chip.dataset.team=confirmed%2;locked.append(chip);
      }
    }
  }
  let activeInfo;
  const guide = document.createElement("button");
  function preview(id,info) {
    showFighterArt(id);
    activeInfo?.removeAttribute("id");
    info.id = "stats";
    activeInfo = info;
    guide.disabled = randomPicks.has(id);
  }
  function confirm(choice) {
    const id = resolveFighter(choice, randomPicks);
    ids[slot] = id;
    const request = ++pickVoiceRequest;
    audio.prepareFighters([id]).then(() => {
      if (request === pickVoiceRequest && ["fighter","opponent","difficulty","stage"].includes(screen))
        audio.speak({def:data.roster[id], slot}, "select");
    });
    if (nextSlot !== undefined) pick(nextSlot);
    else if (solo) difficulty();
    else maps();
  }
  const rs = visible.map(id => {
    const d = data.roster[id],
      name = fighterName(id),
      b = btn(
        name,
        () => confirm(id),
        "COST " + d.cost,
        "assets/selection/cards/" + id + ".webp",
        "ui_ready",
      );
    const tag=document.createElement("span"), owner=owners.get(id);
    tag.className="fighter-package"; tag.textContent=packageLabel(owner);
    b.append(tag);
    if (currentLanguage() !== "en") {
      const callsign = document.createElement("span");
      callsign.className = "fighter-translation";
      callsign.lang = "en";
      callsign.textContent = fighterName(id, "en");
      b.querySelector("strong").after(callsign);
    }
    if (slot) b.dataset.side = playerName(slot);
    else b.style.setProperty("--tile", fighterPalettes[id].accent);
    const info = document.createElement("div");
    info.className = "pilot-info";
    info.dataset.fighter = id;
    info.innerHTML = '<small></small><strong></strong><div class="pilot-values"></div>';
    info.querySelector("small").textContent = t(fighterProfiles[id].title);
    info.querySelector("strong").textContent = fighterName(id);
    const values=info.querySelector(".pilot-values");
    const badge=document.createElement("b");badge.className="sortie-cost";badge.textContent=d.cost+" COST";values.append(badge);
    const role=document.createElement("span");role.textContent=t(fighterProfiles[id].role)+" · "+t(d.awaken_type.toUpperCase());values.append(role);
    for(const [label,n,key] of [["HP",d.hp_max,"hp_max"],["BOOST",d.boost_max,"boost_max"],[t("空速"),d.move_speed_air,"move_speed_air"]]){
      const stat=document.createElement("span");stat.className="pilot-attribute";
      stat.innerHTML="<small></small><b></b>";stat.firstChild.textContent=label;stat.lastChild.textContent=n;
      stat.style.setProperty("--fill",100*n/Math.max(...roster.map(k=>data.roster[k][key]))+"%");values.append(stat);
    }
    if (slot) {
      const side = document.createElement("span");
      side.className = "opponent-side";
      side.textContent = soloDuelOpponent ? t("CPU · 电脑对手") : seatLabel(slot);
      info.prepend(side);
    }
    page.append(info);
    b.addEventListener("focus", () => preview(id,info));
    return b;
  });
  const randomInfo = document.createElement("div");
  randomInfo.className = "pilot-info";
  randomInfo.innerHTML = "<strong></strong><small></small>";
  page.append(randomInfo);
  for (const [id,pool] of randomPicks) {
    const b = btn(t(pool.label), () => confirm(id), "", "", "ui_ready");
    b.classList.add("random-choice");
    b.dataset.choice = id;
    b.addEventListener("focus", () => {
      randomInfo.firstChild.textContent = t(pool.label);
      randomInfo.lastChild.textContent = t("从 {0} 名角色中抽选", pool.fighters.length);
      preview(id,randomInfo);
    });
    rs.push(b);
  }
  const grid = list(rs, true, visible.indexOf(previewId));
  grid.classList.add("fighter-grid");
  if (grid.scrollWidth > grid.clientWidth)
    grid.children[focusIndex].scrollIntoView({ block:"nearest", inline:"nearest" });
  if (slot) {
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", soloDuelOpponent ? t("可选电脑对手") : t("{0} 可选角色", seatLabel(slot)));
  }
  addPackageFilters(grid,packages,filterPackage,id=>{filterPackage=id;pick(slot,previewId);},
    ()=>packageMenu(()=>pick(slot,previewId),slot),"fighters");
  guide.className = "minor moves-button";
  guide.textContent = t("查看招式表");
  guide.onclick = () => {
    const candidate = activeInfo.dataset.fighter;
    moveGuide(candidate, () => pick(slot, candidate), false, solo ? 0 : slot);
  };
  page.append(guide);
}
function chordLegend(player,device) {
  const labels=chordKeys.map(k=>{
    const key=cfg.binds[player][k], pad=padLabel(cfg.padBinds[player][k]);
    if (device==="keyboard") return keyLabel(key);
    if (device==="gamepad" || !key) return pad;
    return keyLabel(key)+" · "+pad;
  });
  return t("A 主射（{0}） · B 格斗（{1}） · C 跳跃（{2}）",...labels);
}
function chordMoves() {
  return Object.entries(chordLabels).map(([key,chord])=>chord+" "+t(names[key])).join("　");
}
function moveGuide(id, back, alternate = false, player = 0) {
  const d = data.roster[id],
    set = alternate ? { ...d.moves, ...d.mecha } : d.moves;
  const rows = skillRows(d.behaviorId ?? id,alternate);
  function actionKey(k) {
    const action = k === "charge_shot" ? "main_shot" : k.startsWith("melee_") ? "melee" : k;
    const code = cfg.binds[player][action];
    const pad = padLabel(cfg.padBinds[player][action]);
    return (k === "charge_shot" ? t("长按 ") : "") + (code ? keyLabel(code) + " · " : "") + pad + (cfg.comboChords && chordLabels[action] ? " · "+chordLabels[action] : "");
  }
  const actions =
    alternate || d.has_mecha_form
      ? [
          [
            alternate ? t("查看人形") : t("查看机甲"),
            () => moveGuide(id, back, !alternate, player),
          ],
          [t("返回"), back],
        ]
      : [[t("返回"), back]];
  dialog(
    fighterName(id),
    t("倒地值累计到 100 即强制倒地。脱离受击后连续 120 帧未中招，倒地值和伤害补正清零。帧数依次为起手至出手、生效、收招。闪袭的第一项包含接近目标的时间，蓄射从蓄满松手时起算。按住主射 60 帧蓄满后，在其他任意招式中松开即可接 CS，格斗打空、派生中和觉醒技中也可以。其余武装按各自的取消窗接入，战斗中金边提示可接的武装。直取消接射击可继承原目标红锁，副射与特射的直射弹和照射按七成威力结算，觉醒中恢复全额。BD 可取消出招，Step 可取消接触格斗。快速后→前举盾，按住前维持。"),
    actions,
    back,
  );
  if (cfg.comboChords) {
    const legend=document.createElement("p");
    legend.textContent=chordLegend(player);
    $("modal").querySelector(".menu-list").before(legend);
  }
  const box = document.createElement("div");
  box.className = "movesheet";
  const listsBranches = ["ak_amiya","caster_a","polearm_z","knight_x","pyro_f","mecha_s","chloe","melody"].includes(id);
  const guideRows = rows.flatMap(([k,name]) => {
    const move = set[k], branch = move.branch;
    const base = [k,move.variant==="horizonVertical" ? t(move.name) : name,move];
    if (d.phantomKit && (k==="sub_shot" || k==="special_shot" || k==="special_melee")) {
      const boosted=k==="sub_shot" ? d.phantomKit[k].branch : d.phantomKit[k];
      return [base,[k,t("满帆 · {0}", t(boosted.name)),boosted]];
    }
    if (listsBranches && branch)
      return [base, ...[branch,...(move.extraBranches ?? [])].map(b => [k,t(b.name),b])];
    return branch?.variant === "orbitBlades" ? [base,[k,t(branch.name),branch]] : [base];
  });
  guideRows.forEach(([k,name,m]) => {
    const row = document.createElement("div");
    row.className = "setting";
    row.innerHTML =
      "<strong>" + hudGlyph(m.triggers_mecha_form_toggle ? "form" : k,m) +
      name +
      "</strong><kbd>" +
      (m.input === "back" ? t("后＋") : m.input === "side" ? t("横＋") : m.input === "front" ? t("前＋") : "") + actionKey(k) +
      "</kbd><small>" +
      m.startup_ticks +
      " / " +
      m.active_ticks +
      " / " +
      m.recovery_ticks +
      " F　" + skillCombatInfo(m) +
      "</small>";
    const resources = document.createElement("small");
    resources.className = "move-resources";
    resources.textContent = skillResources(m,d,alternate);
    if (m.note) resources.textContent += "　" + t(m.note);
    if (m.blast_ticks) resources.textContent += t("　命中或空爆后形成半径 {0} 米的爆风，掩体可以阻挡。", m.shockwave_radius_m);
    if (m.travel?.note) resources.textContent += "　" + t(m.travel.note);
    const b = m.branch || m.followup;
    if (b && b.variant !== "orbitBlades" && id !== "caster_a" && !(listsBranches && m.branch)) {
      resources.textContent += "　" + t(b.name) + " · " + t(b.note) +
        "（" + [b.startup_ticks,b.active_ticks,b.recovery_ticks].join(" / ") + " F）　" + skillCombatInfo(b);
    }
    row.append(resources);
    box.append(row);
    if (m.branches) {
      const branches = m.branches;
      const rig = d.has_mecha_form ? (alternate ? "mecha_s_mecha" : "mecha_s_human") : (d.behaviorId ?? id);
      const hint = document.createElement("small");
      hint.className = "move-resources";
      hint.textContent = t("方向＋格斗起手，也可在中立第一、二段命中时转入。单段命中即击倒。多段招式可点按格斗逐段追击，或按住打到收尾。");
      row.append(hint);
      for (const dir of Object.keys(directionLabels)) {
        const branch=branches[dir];
        const follow = document.createElement("div");
        follow.className = "setting";
        const title = document.createElement("strong"), keys = document.createElement("kbd");
        const note = document.createElement("small");
        note.className = "move-resources";
        title.textContent = t(branch.name);
        keys.textContent = t("{0}＋{1} · {2} 段", t(directionLabels[dir]), actionKey(k), branch.chainLength);
        const chain=[];
        for (let step=branch; step; step=step.nextMelee) chain.push(t(step.name));
        let link=chain.length>1 ? "　"+chain.join(" → ")+t("。") : "";
        if (branch.skillCancel) link += t("起手命中也可接 {0}「{1}」。", actionKey(branch.skillCancel), rows.find(r=>r[0]===branch.skillCancel)[1]);
        if (branch.cancel_window_end) link += t("起手取消 {0}–{1} F。", branch.cancel_window_start, branch.cancel_window_end-1);
        note.textContent = [branch.startup_ticks,branch.active_ticks,branch.recovery_ticks].join(" / ") +
          " F　" + t(directionalScores[rig][dir].cue) + t("。") + travelDescription(branch,t) + link;
        follow.append(title,keys,note);
        box.append(follow);
      }
    }
  });
  const ultimate = alternate ? d.mechaUltimate : d.ultimate;
  const finisher = document.createElement("div");
  finisher.className = "setting";
  const resourceNote = set.special_melee?.variant === "phantomLight"
    ? t("觉醒时补满引航灯枪与推进，满帆超载沿用当前的强化或散热计时。")
    : t("觉醒时补满弹药和 Boost，重置冷却。");
  finisher.innerHTML = "<strong>" + hudGlyph("awaken") + t(ultimate.ultimateName) + `</strong><kbd>${t("觉醒中 ·")} ` +
    actionKey("awaken") + `</kbd><small class='move-resources'>${t("半槽可觉醒，持续时间随蓄量增加。受击或倒地时，E 觉半槽即可脱身，F / S 觉需要满槽。脱身会解除硬直并弹开近敌。")}` + resourceNote + t("觉醒发动时全场时停，再次按下可发动一次觉醒技。") +
    t(ultimate.note) + "</small>";
  box.append(finisher);
  $("modal").querySelector(".menu-list").before(box);
}
function difficulty() {
  prepareRoster(ids);
  const teams = ids.length === 4;
  title("difficulty", t("DIFFICULTY"), t("选择难度"), () => pick(ids.length-1));
  menuArt(ids[1]);
  const details = document.createElement("p");
  details.className = "details";
  details.textContent = teams ? t("队友和两名对手使用同一 CPU 难度。") : t("对手　{0}", fighterName(ids[1]));
  const change = document.createElement("button");
  change.id = "change";
  change.className = "minor";
  change.textContent = teams ? t("更换 CPU 角色") : t("更换对手");
  change.onclick = () => pick(teams ? 2 : 1);
  details.append(change);
  $("page").append(details);
  list(
    levels.map((v, i) => {
      const row = btn(
        [t("简单"), t("普通"), t("困难"), t("专家"), t("噩梦")][i],
        () => {
          cfg.difficulty = i;
          save(cfg);
          maps();
        },
        t(v),
      );
      row.style.setProperty("--tile", difficultyTints[i]);
      row.addEventListener("focus", () => menu.style.setProperty("--pilot", difficultyTints[i]));
      return row;
    }),
    false,
    cfg.difficulty,
  );
}
function maps() {
  prepareRoster(ids);
  audio.setMusic("select", {fadeMs:220});
  if (screen!=="stage") audio.operatorCue("select_stage");
  if (audio.ctx) void audio.prepareFighters(ids).catch(() => {});
  title("stage", t("SELECT STAGE"), t("选择战场"), solo ? difficulty : () => pick(ids.length-1));
  $("page").classList.add("arena-menu");
  const mapPackages=packages.filter(p=>p.enabled && p.stages?.length);
  const owners=new Map(mapPackages.flatMap(p=>p.stages.map(id=>[id,p])));
  const visible=Object.keys(data.stages).filter(id=>!stageFilter || owners.get(id).id===stageFilter);
  const grid=list(
    visible.map((s) => {
      const arena = data.stages[s],
        preview = "assets/arena-previews/" + s + ".webp";
      const row = btn(
        t(arena.name),
        () => {
          stage = s;
          launch();
        },
        t(arena.brief),
        preview,
      );
      row.dataset.stage=s;
      const owner=owners.get(s), tag=document.createElement("span");
      tag.className="stage-package"; tag.textContent=packageLabel(owner);
      row.append(tag);
      const terrain=document.createElement("span");terrain.className="stage-terrain";
      terrain.innerHTML="<b></b><b></b>";
      terrain.firstChild.textContent="Ø "+arena.radius*2+" m";
      terrain.lastChild.textContent=t("{0} 掩体", arena.cover?.length||0);
      row.querySelector(".col").append(terrain);
      row.addEventListener("focus", () => {
        backdrop(preview);
        $("caption").className = "profile hide-small arena-caption";
        $("caption").innerHTML = "<small></small><strong></strong>";
        $("caption").querySelector("small").textContent =
          t("{0}　/　直径 {1} m　/　♫ {2}", arena.callSign, arena.radius * 2, t(songInfo(battleSong(s, cfg.battleBgm).track).title));
        $("caption").querySelector("strong").textContent = t(arena.name);
        $("art").append($("caption"));
      });
      return row;
    }),
    true,
    Math.max(0,visible.indexOf(stage)),
  );
  if(cfg.comboChords) {
    const hint=document.createElement("p");
    hint.className="details";
    hint.textContent=chordLegend(0)+"　"+chordMoves();
    $("page").append(hint);
  }
  addPackageFilters(grid,mapPackages,stageFilter,id=>{stageFilter=id;maps();},()=>packageMenu(maps),"stages");
}
function dialog(head, body, buttons, back = null) {
  input.clear(screen === "pause");
  capture = null;
  const node = $("modal");
  node.hidden = false;
  modalBack = back;
  node.innerHTML =
    '<section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><h2 id="dialog-title"></h2><p></p><div class="menu-list"></div></section>';
  node.querySelector("h2").textContent = head;
  node.querySelector("p").textContent = body;
  for (const [label, fn] of buttons)
    node.querySelector(".menu-list").append(btn(label, fn));
  node.querySelector("button")?.focus();
}
function refreshNoticeBadge() {
  const unread = !acknowledgedAnnouncement && hasUnreadAnnouncement(announcementStorage);
  for (const badge of document.querySelectorAll(".notice-badge,.notice-dot")) badge.hidden = !unread;
  $("noticeShortcut").ariaLabel = unread ? t("更新公告") + " · " + t("新版本") : t("更新公告");
}

function openAnnouncements(opener) {
  const modal = $("modal");
  if (!modal.hidden || net || ["fight", "pause", "finish", "loading", "end", "settings", "lobby", "connecting"].includes(screen)) return;

  function close() {
    markAnnouncementSeen(announcementStorage);
    acknowledgedAnnouncement = true;
    refreshNoticeBadge();
    modal.hidden = true;
    modalBack = null;
    modal.replaceChildren();
    opener?.focus({preventScroll:true});
  }
  dialog(t("更新公告"), "", [], close);
  const shell = modal.querySelector(".dialog");
  shell.classList.add("announcements");
  shell.querySelector("p").remove();
  const actions = shell.querySelector(".menu-list");
  actions.className = "notice-actions";
  const done = document.createElement("button");
  done.className = "notice-done";
  done.textContent = t("我知道了");
  done.onclick = close;
  actions.append(done);

  const layout = document.createElement("div");
  layout.className = "notice-layout";
  actions.before(layout);
  const history = document.createElement("div");
  history.className = "notice-history";
  history.setAttribute("role", "group");
  history.setAttribute("aria-label", t("版本历史"));
  const label = document.createElement("h3");
  label.textContent = t("版本历史");
  history.append(label);
  const content = document.createElement("article");
  content.className = "notice-content";
  content.lang = "zh-CN";
  content.tabIndex = 0;
  content.setAttribute("aria-labelledby", "notice-version-title");
  layout.append(history, content);
  function line(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function select(release, button) {
    for (const b of history.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === button));
    content.replaceChildren();
    const date = line(content, "time", "v" + release.version);
    date.dateTime = release.date;
    line(content, "h3", release.title).id = "notice-version-title";
    line(content, "p", release.summary).className = "notice-summary";
    if (currentLanguage() !== "zh") {
      line(content, "small", t("更新日志正文为中文。")).lang = currentLanguage();
    }
    for (const {category, items} of release.sections) {
      const section = document.createElement("section");
      content.append(section);
      line(section, "h4", category);
      const list = document.createElement("dl");
      section.append(list);
      for (const [heading, detail] of items) {
        line(list, "dt", heading);
        line(list, "dd", detail);
      }
    }
    content.scrollTop = 0;
  }
  for (const release of ANNOUNCEMENTS) {
    const button = line(history, "button", release.version);
    button.setAttribute("aria-pressed", "false");
    button.onclick = () => select(release, button);
    if (release === LATEST_ANNOUNCEMENT) {
      line(button, "span", t("最新"));
      select(release, button);
      button.focus({preventScroll:true});
    }
  }
}
$("noticeShortcut").onclick = () => openAnnouncements($("noticeShortcut"));
$("modal").addEventListener("click", event => {
  if (event.target === $("modal") && $("modal").querySelector(".announcements")) escape();
});
function fillLanguageSelect(select) {
  for (const [code, label] of Object.entries(languages)) {
    const option = new Option(label, code);
    option.lang = code;
    select.add(option);
  }
  select.value = currentLanguage();
}
function applyLanguage(code) {
  cfg.language = code;
  save(cfg);
  setLanguage(code);
  localizeShell();
  $("home-language").value = code;
}
function settings(from) {
  settingsFrom = from;
  const back = from === "pause" ? paused : from === "music" ? musicLibrary : home;
  title("settings", t("SETTINGS"), t("游戏设置"), back);
  menuArt("dual_k", false);
  const panel = document.createElement("div");
  panel.className = "settings";
  $("page").append(panel);
  panel.innerHTML = `<label class="setting"><span>${t("界面语言")}</span><select id="language"></select></label><h3>${t("声音与显示")}</h3>`;
  const language = $("language");
  fillLanguageSelect(language);
  language.onchange = () => {
    applyLanguage(language.value);
    if (from === "pause") {
      setupHud(true);
      burstHud.refreshLabels();
    }
    settings(from);
    $("language").focus({preventScroll:true});
  };
  for (const [k, label] of [
    ["master", t("总音量")],
    ["music", t("音乐")],
    ["sfx", t("音效")],
    ["dialogue", t("角色台词")],
    ["announcer", t("系统播报")],
  ]) {
    const l = document.createElement("label");
    l.className = "setting";
    l.innerHTML =
      "<span>" +
      label +
      '</span><input type="range" min="0" max="1" step=".05" aria-label="' +
      label +
      '"><output></output>';
    const slider = l.querySelector("input");
    slider.value = cfg[k];
    l.lastChild.textContent = Math.round(cfg[k] * 100) + "%";
    slider.oninput = () => {
      cfg[k] = +slider.value;
      audio.levels();
      l.lastChild.textContent = Math.round(cfg[k] * 100) + "%";
      save(cfg);
    };
    panel.append(l);
  }
  panel.insertAdjacentHTML(
    "beforeend",
    `<div class="setting"><label for="res">${t("Web 画质")}</label><select id="res"><option value="0.75">${t("流畅画质")}</option><option value="1">${t("默认画质")}</option><option value="1.3">${t("高画质")}</option></select></div><div class="setting"><span>${t("显示模式")}</span><button class="minor" id="full">${t("切换全屏")}</button></div><h3>${t("按键绑定")}</h3><label class="setting"><span>${t("EXVS 经典组合键")}</span><input type="checkbox" id="combo-chords"></label><div class="setting"><label for="bindDevice">${t("输入设备")}</label><select id="bindDevice"><option value="keyboard">${t("键盘")}</option><option value="gamepad">${t("手柄")}</option></select></div><div class="setting"><label for="bindPlayer">${t("玩家")}</label><select id="bindPlayer"><option value="0">P1</option><option value="1">P2</option></select></div><div class="bindings"></div>`,
  );
  const res = $("res").parentElement;
  res.insertAdjacentHTML("beforebegin", `<label class="setting"><span>${t("参与匿名游戏统计")}<small style="display:block">${t("记录访问、模式、游玩时长和胜负，可随时关闭。")}</small></span><input id="game-analytics" type="checkbox"></label>`);
  const analyticsToggle = $("game-analytics");
  analyticsToggle.checked = usage.enabled();
  analyticsToggle.disabled = !usage.available();
  analyticsToggle.onchange = () => usage.configure(analyticsToggle.checked);
  res.insertAdjacentHTML("beforebegin", `<label class="setting"><span>${t("近战特写镜头")}</span><input id="actionCamera" type="checkbox"></label>`);
  $("actionCamera").checked = cfg.actionCamera;
  $("actionCamera").onchange = () => {
    cfg.actionCamera = $("actionCamera").checked;
    save(cfg);
    view?.setActionCamera(cfg.actionCamera);
  };
  res.insertAdjacentHTML("beforebegin", `<label class="setting"><span>${t("镜头稳像")}</span><select id="motion-style"><option value="steady">${t("防晕眩稳像")}</option><option value="light">${t("轻度动感")}</option><option value="arcade">${t("街机动感")}</option></select></label>`);
  $("motion-style").value=cfg.motionStyle;
  $("motion-style").onchange=()=>{cfg.motionStyle=$("motion-style").value;save(cfg);if(view)view.motionStyle=cfg.motionStyle;};
  res.before(battleBgmSelector(bgmOptions()));
  $("res").value = cfg.quality;
  $("res").onchange = () => {
    cfg.quality = +$("res").value;
    save(cfg);
    if (view) view.setQuality(cfg.quality);
  };
  $("full").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      $("full").textContent = t("当前浏览器不支持全屏");
    }
  };
  for(const i of [2,3]) $("bindPlayer").add(new Option("P"+(i+1),i));
  $("bindPlayer").value = bindingSlot;
  $("bindDevice").value = bindingDevice;
  const toggle=$("combo-chords"), legend=document.createElement("p");
  toggle.checked=cfg.comboChords;
  legend.className="details";
  const grid = panel.querySelector(".bindings");
  grid.before(legend);
  toggle.onchange=()=>{ cfg.comboChords=toggle.checked; save(cfg); renderBindings(); };
  const reset = btn(t("恢复默认键位"), () => {
    if (bindingDevice === "gamepad") cfg.padBinds[bindingSlot] = padBindings();
    else cfg.binds = defaults.map(m => ({...m}));
    save(cfg);
    renderBindings();
  });
  panel.append(reset);
  $("bindDevice").onchange = () => {
    bindingDevice = $("bindDevice").value;
    renderBindings();
  };
  $("bindPlayer").onchange = () => {
    bindingSlot = +$("bindPlayer").value;
    renderBindings();
  };
  function renderBindings(focusKey) {
    capture = null;
    const gamepad = bindingDevice === "gamepad";
    const binds = (gamepad ? cfg.padBinds : cfg.binds)[bindingSlot];
    legend.hidden=!cfg.comboChords;
    legend.textContent=chordLegend(bindingSlot,bindingDevice)+"　"+t("组合键首尾相差最多 2 帧。长按 A 蓄力时可另按 B+C，松开 A 发射。");
    grid.replaceChildren();
    reset.querySelector("strong").textContent = gamepad ? t("恢复 P{0} 默认手柄键位", bindingSlot + 1) : t("恢复默认键位");
    for (const [key, value] of Object.entries(binds)) {
      const label = {jump_alt:t("上升 / 双击喷射（备用键）"), jump_alt2:t("上升 / 双击喷射（备用键 2）"), boost_alt:t("直接喷射（备用键）")}[key] ?? t(names[key]);
      const row = document.createElement("div");
      row.className = "setting";
      row.innerHTML = '<span></span><button type="button" class="binding"></button>';
      row.firstChild.textContent = label+(cfg.comboChords && chordLabels[key] ? " · "+chordLabels[key] : "");
      const button = row.lastChild;
      const valueLabel = gamepad ? padLabel(value) : keyLabel(value);
      button.textContent = valueLabel;
      button.setAttribute("aria-label", label + " · " + valueLabel);
      button.onclick = () => {
        if (gamepad) {
          editPadBinding(key, binds, () => renderBindings(key));
        } else {
          if (capture) capture.button.textContent = capture.original;
          capture = {k:key, button, original:valueLabel, done:() => renderBindings(key)};
          button.textContent = t("按新键 · Esc 取消");
        }
      };
      grid.append(row);
      if (key === focusKey) button.focus({preventScroll:true});
    }
  }
  renderBindings();
  panel.insertAdjacentHTML(
    "beforeend",
    `<p class="details">${t("锁定时，跑步和飞行随移动方向转身，攻击时回身瞄准。背向目标出招需要转身，移动中回身主射最多多用 9 帧。同方向连点两次发动 Step，跳跃键连点两次发动 BD。Step 起步时切一次诱导，下一帧起可按方向接 BD，两段分别耗气。普通 BD 靠位移躲弹。向锁定目标的反方向喷射会减速并多耗气。12 帧内依次按后、前可举盾，按住前消耗推进来维持，留意侧后方。BD 按住第二下可续推，松开再点接惯性跳。按住主射 1 秒蓄满 CS，受击或倒地时也能蓄力，恢复行动后松开发射。手柄左摇杆可移动，Options / Menu 暂停。双人局开局时，一只手柄控制 P2，两只依次控制 P1、P2。四人局两只手柄控制 P3、P4。")}</p>`,
  );
}
function editPadBinding(key, binds, done) {
  const select = document.createElement("select");
  const close = () => {
    $("modal").hidden = true;
    modalBack = null;
    done();
  };
  const assign = button => {
    bindPadButton(binds, key, button);
    save(cfg);
    close();
  };
  dialog("P" + (bindingSlot + 1) + " · " + t(names[key]),
    t("按一下手柄上的新键，或从列表选择。已占用的按键会与原键互换。按 Options / Menu 或 Esc 取消。"),
    [[t("应用"), () => assign(Number(select.value))], [t("取消"), close]], close);
  const pads = navigator.getGamepads?.() ?? [];
  const row = document.createElement("label");
  row.className = "setting";
  row.textContent = t("手柄按键");
  const count = Math.max(16, ...Array.from(pads, pad => pad?.buttons.length ?? 0));
  const choices = new Set(Array.from({length:count}, (_, i) => i));
  for (const i of Object.values(binds)) choices.add(i);
  for (const i of choices)
    if (bindableButton(i)) select.add(new Option(padLabel(i), i));
  select.value = String(binds[key]);
  row.append(select);
  $("modal").querySelector(".menu-list").before(row);
  capture = {readPad:watchPadButtons(pads), assign, cancel:close};
}
function paused() {
  if (screen === "finish") return;
  if (net) {
    input.clear();
    net.controls({});
    dialog(t("联机对战"), net.matchCount ? t("比赛仍在进行。中途退出或断线会判本队负。") : t("打开菜单时比赛继续进行。"), [
      [t("继续对战"), closeOnlineMenu], [net.matchCount ? t("退出对局（本队判负）") : t("离开房间"), home],
    ], closeOnlineMenu);
    if(cfg.comboChords) $("modal").querySelector("p").append("　"+chordMoves());
    return;
  }
  usage.pause();
  screen = "pause";
  document.body.dataset.screen = screen;
  for (const a of world.f) {
    a.lastJump = -Infinity;
    a.lastStick = null;
    a.queue.clear();
    a.held = {};
    a.chargeHeld = false;
    a.holdTicks = 0;
  }
  input.clear(true);
  setBattleMusic({ paused: true });
  $("menu").hidden = true;
  $("battle").hidden = false;
  if (training) { pausedTraining(); return; }
  dialog(
    t("战斗暂停"),
    t("双方的战斗帧、复活倒计时与弹药恢复均已暂停。")+(cfg.comboChords ? "　"+chordMoves() : ""),
    [
      [t("继续对战"), resume],
      [t("招式表"), () => moveGuide(ids[0], paused, !!world.f[0].form)],
      ...(!solo ? world.f.slice(1).map(a => [t("{0} 招式表", playerName(a.slot)), () => moveGuide(ids[a.slot], paused, !!a.form, a.slot)]) : []),
      [t("设置与键位"), () => settings("pause")],
      [t("重新对战"), launch],
      [t("返回首页"), home],
    ],
    resume,
  );
}
// Training pause doubles as the debug menu: every switch is reachable without
// leaving the fight, and changes apply on the next tick.
function pausedTraining() {
  // Re-entrant: the frame table and move guide both come back here, and title()
  // has swapped the menu back in by then.
  if (!training) { home(); return; }
  $("menu").hidden = true;
  $("battle").hidden = false;
  screen = document.body.dataset.screen = "pause";
  const s = training.settings;
  const cycle = (key, values) => {
    s[key] = values[(values.indexOf(s[key]) + 1) % values.length];
    saveTrainingSettings(s);
    pausedTraining();
  };
  const flip = (key) => {
    s[key] = !s[key];
    saveTrainingSettings(s);
    pausedTraining();
  };
  const dummyLabels = {
    still: t("静止不动"), walk: t("前后移动"), jump: t("原地起跳"),
    random: t("随机乱动"), mirror: t("复读你的招式"),
  };
  dialog(
    t("训练场调试"),
    t("战斗帧已暂停。改动立即生效，关闭菜单即继续。"),
    [
      [t("继续训练"), resume],
      [t("木桩：{0}", dummyLabels[s.dummy]), () => cycle("dummy", dummyModes)],
      [t("锁定靶标：{0}", s.target ? t("开") : t("关")), () => flip("target")],
      [t("木桩耐久：{0}", s.dummyHp === "infinite" ? t("无限") : t("正常")),
        () => cycle("dummyHp", ["infinite", "normal"])],
      [t("木桩防御：{0}", s.guard === "always" ? t("举盾") : t("不防御")),
        () => cycle("guard", guardModes)],
      [t("时间流速：{0}", s.slow === 1 ? t("正常") : t("1/{0} 慢放", Math.round(1 / s.slow))),
        () => cycle("slow", slowChoices)],
      [t("补给：{0}", s.refill ? t("开") : t("关")), () => flip("refill")],
      [t("帧数条：{0}", s.showFrames ? t("开") : t("关")), () => flip("showFrames")],
      [t("数据读数：{0}", s.showTelemetry ? t("开") : t("关")), () => flip("showTelemetry")],
      [t("输入监视：{0}", s.showInput ? t("开") : t("关")), () => flip("showInput")],
      [t("重置木桩"), resetDummy],
      [t("重置统计"), () => { training.probe = createProbe(); resume(); }],
      [t("招式表"), () => moveGuide(ids[0], pausedTraining, !!world.f[0].form)],
      [t("帧数据表"), trainingFrameTable],
      [t("设置与键位"), () => settings("pause")],
      // The dedicated launcher has nowhere else to go: home() itself returns to
      // this setup screen, so offering the row would be a dead end that reads
      // like an exit.
      ...(trainingOnly ? [] : [[t("返回首页"), () => { unmountTraining(); home(); }]]),
    ],
    resume,
  );
}

// Put the dummy back on its spawn point with a clean state. Useful after a
// knockdown chain that pushed it into a corner.
function resetDummy() {
  const dummy = world.f[1];
  if (dummy) {
    dummy.pos.copy(dummy.spawn);
    dummy.vel.set(0, 0, 0);
    dummy.hp = dummy.def.hp_max;
    dummy.cost = dummy.def.cost;
    dummy.respawnHp = dummy.def.hp_max;
    dummy.dead = 0;
    dummy.hot = false;
    dummy.land = 0;
    dummy.move = null;
    dummy.stun = dummy.down = dummy.stop = dummy.wake = 0;
    dummy.dv = 0;
    dummy.combo = dummy.comboDamage = 0;
    dummy.rate = 100;
    dummy.spawnGuard = 0;
    dummy.trackEpoch++;
    dummy.queue.clear();
  }
  const player = world.f[0];
  if (player) {
    player.awake = 0;
    player.spawnGuard = 0;
    player.queue.clear();
  }
  resume();
}

// Full frame data for the current fighter, as a scrollable table. This is the
// fastest way to see whether a move's numbers survived prepare()/pacing intact,
// because it prints the settled values the simulation actually runs on.
function trainingFrameTable() {
  const actor = world.f[0];
  const rows = slotTable(actor);
  title("modes", t("FRAME DATA"), t("帧数据表"), pausedTraining);
  const page = $("page");
  const table = document.createElement("table");
  table.className = "training-frames";
  table.innerHTML =
    "<thead><tr><th>" + t("招式") + "</th><th>" + t("伤害") + "</th><th>" + t("倒地") +
    "</th><th>" + t("发生") + "</th><th>" + t("判定") + "</th><th>" + t("硬直") +
    "</th><th>" + t("取消窗口") + "</th><th>" + t("总帧") + "</th></tr></thead>";
  const body = document.createElement("tbody");
  for (const row of rows) {
    const tr = document.createElement("tr");
    if (row.missing) {
      tr.innerHTML = "<td></td><td colspan=\"7\">—</td>";
      tr.firstChild.textContent = row.label;
    } else {
      const m = row.meter;
      const cells = [
        row.label,
        row.damage + (row.damageSuffix ?? ""),
        String(row.down),
        m.startup + "F",
        m.active + "F",
        m.recovery + "F",
        m.cancelFrom === null ? "—" : m.cancelFrom + "–" + m.cancelTo + "F",
        m.total + "F",
      ];
      for (const [i, text] of cells.entries()) {
        const td = document.createElement("td");
        td.textContent = text;
        if (i === 0) td.className = "tr-move";
        tr.append(td);
      }
      if (m.cancelFrom !== null) tr.dataset.cancel = "yes";
    }
    body.append(tr);
  }
  table.append(body);
  page.append(table);
  const back = btn(t("返回调试菜单"), pausedTraining);
  page.append(back);
  back.focus({ preventScroll: true });
}

function closeOnlineMenu() {
  $("modal").hidden = true; modalBack = null; input.clear();
}
function setBattleMusic(options) {
  return audio.setBattleMusic(stage, options);
}
function battleLabels() {
  $("location").textContent = t(data.stages[stage].name);
  const format = ids.length === 4 ? "2v2" : "1v1";
  $("breadcrumb").textContent = training
    ? t("训练场 · {0}", fighterName(ids[0]))
    : solo ? t("单人 {0} · {1}", format, t(levels[cfg.difficulty])) : (net ? t("线上 ") : t("本地 ")) + format;
  $("footHint").textContent = training
    ? t("方向双击 Step　·　后→前举盾　·　跳跃双击 BD　·　Esc 调试菜单")
    : t("方向双击 Step　·　后→前举盾　·　跳跃双击 BD，再点惯性跳　·　Esc 暂停");

  const pilotId=ids[seats[0]];
  $("sortie-banner").querySelector("small").textContent=data.stages[stage].callSign+"　/　"+t(fighterProfiles[pilotId].title);
  $("sortie-banner").querySelector("b").textContent=fighterName(pilotId);
}
function resume() {
  usage.resume();
  battleLabels();
  drawnCutIn = null;
  screen = "fight";
  document.body.dataset.screen = screen;
  $("noticeShortcut").hidden = $("settingsShortcut").hidden = !!net;
  $("modal").hidden = true;
  $("battle").hidden = false;
  $("menu").hidden = true;
  modalBack = null;
  input.clear(true);
  if (!net) for (const a of world.f) { a.chargeHeld = false; a.holdTicks = 0; }
  setBattleMusic();
  previous = performance.now();
}
function results(message) {
  audio.endBattle({keepTail:true});
  const outcome = world.result === -1 ? "draw" : world.f[seats[0]].team === world.result ? "victory" : "defeat";
  audio.setResultMusic(outcome);
  audio.operatorCue(outcome, {priority:6});
  const r = world.result,
    head = r === -1 ? "DRAW" : seats.length>1 ? "VICTORY" : outcome.toUpperCase();
  title(
    "end",
    t(head),
    r === -1
      ? t("平局")
      : t("{0}获胜", ids.length === 4 ? teamName(r) : !solo ? playerName(r) : r === 0 ? t("挑战") : t("对手")),
  );
  const scores = message?.scorecard ?? world.scorecard();
  const featured = featuredPilot(scores,r,seats[0]);
  $("battle").hidden = false;
  $("caption").replaceChildren();
  const tag = document.createElement("aside");
  tag.className = "victory-pilot";
  tag.innerHTML = "<small></small><strong></strong>";
  const pilot = data.roster[ids[featured]];
  tag.firstChild.textContent = (scores.find(row => row.slot === featured)?.mvp ? "MVP　/　" : "") + t(fighterProfiles[ids[featured]].title);
  tag.lastChild.textContent = fighterName(pilot.character_id);
  tag.style.setProperty("--accent",fighterPalettes[ids[featured]].accent);
  $("page").append(tag);
  const tableau = new Match(data,ids,data.stages[stage],view);
  tableau.result = r;
  for (const actor of tableau.f) actor.dead = actor.slot === featured ? 0 : 1;
  for (const fx of view.fx) fx.mesh.visible = false;
  victoryScene = {field:tableau, seat:featured, actors:tableau.f, ticks:0, victory:true,
    placeCamera(camera,aspect) {
      placeHeroLens(camera,view.models[featured],aspect,{kind:"victory"},view,aspect>1 ? .235 : 0);
    }};
  drawVictory(0);
  if (r !== -1) audio.speak(world.f[featured], world.f[featured].team === r ? "victory" : "defeat", {priority:6});
  const resultLabel = i => net && i === net.slot ? t("{0} · 你", seatLabel(i)) : seatLabel(i);
  $("page").dataset.outcome=head.toLowerCase();
  $("page").append(makeResultBoard(scores, world.f, resultLabel, r));
  let actions;
  if (net?.matchCount) {
    const summary = document.createElement("p"); summary.className = "details match-result";
    const reason = message.forfeit != null ? t("{0} 离开对局，所在队伍判负。 ", playerName(message.forfeit)) : "";
    summary.textContent = reason + (message.saved ? t("我的战绩　{0}", recordLabel(message.record)) : t("本局战绩保存失败。"));
    $("page").append(summary);
    const count = net.matchCount;
    actions = [btn(t("继续匹配"),() => { home(); queueMatch(count); }),
      btn(t("更换模式或角色"),leaveMatchmaking)];
  } else if (net) actions = [btn(t("返回房间"),showLobby,t("ROOM"))];
  else actions = [btn(t("再战一场"),launch,t("REMATCH")),btn(t("重新选人"),()=>pick(0),t("SELECT FIGHTER"))];
  list([
    ...actions,
    btn(t("主菜单"), home, t("MAIN MENU")),
  ]);
}
function drawVictory(dt) {
  const shot = victoryScene;
  shot.ticks += dt*60;
  const a = shot.actors[shot.seat];
  a.time = shot.ticks;
  const bearing = (shot.seat%2 ? -1 : 1) + (view.reducedMotion.matches ? 0 : .025*Math.sin(a.time/92));
  a.face.set(Math.sin(bearing),0,Math.cos(bearing));
  view.draw(shot.field,dt,[shot.seat],0,[],shot);
}

const paintBriefing = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
async function launch() {
  usage.end();
  prepareRoster(ids);
  const seq = ++token;
  audio.setBattleContext(stage, []);
  const musicReady = setBattleMusic({ paused: true, restart: true });
  title("loading", t("LOADING"), t("进入战场"));
  menuArt(ids[0], false);
  const versus = document.createElement("div");
  versus.className = "versus-pair";
  versus.classList.toggle("teams",ids.length===4);
  for (const team of [0,1]) {
    const side = document.createElement("section");
    side.className = "versus-side";
    side.dataset.team = team;
    ids.forEach((id,i) => {
      if (i % 2 !== team) return;
      const fighter = document.createElement("div");
      fighter.className = "versus-fighter";
      fighter.dataset.fighter = id;
      fighter.innerHTML = '<img alt=""><div><small></small><strong></strong><b></b></div>';
      fighter.firstChild.src = selectionPortrait(id).src;
      fighter.querySelector("small").textContent = seatLabel(i);
      fighter.querySelector("strong").textContent = fighterName(id);
      fighter.querySelector("b").textContent = data.roster[id].cost+" COST";
      side.append(fighter);
    });
    versus.append(side);
  }
  const mark = document.createElement("b");
  mark.className = "versus-mark";
  mark.textContent = "VS";
  versus.append(mark);
  const strip = document.createElement("div");
  strip.className = "versus-stage";
  strip.innerHTML='<img alt=""><div><small></small><strong></strong></div><span class="details"></span>';
  strip.firstChild.src=assetUrl("assets/arena-previews/"+stage+".webp");
  strip.querySelector("small").textContent=data.stages[stage].callSign;
  strip.querySelector("strong").textContent=t(data.stages[stage].name);
  const meter = $("load-meter").content.firstElementChild.cloneNode(true);
  $("page").append(versus,strip,meter);
  const phases = [t("核心资产与舞台"),t("读取阵容文件"),t("着色器与音轨预热")];
  const caption = meter.querySelector("strong"), count = meter.querySelector("output");
  const number = meter.querySelector("b"), bar = meter.querySelector("progress");
  const progress = new MatchLoading(({phase,percent,bytes,parsingModel}) => {
    if (seq !== token) return;
    meter.dataset.phase = phase;
    caption.textContent = t("阶段 {0}/3　{1}", phase, phase === 2 && parsingModel ? t("准备机体与贴图") : phases[phase-1]);
    count.textContent = (bytes/1e6).toFixed(1) + " MB";
    number.textContent = percent + "%";
    bar.value = percent;
  });
  try {
    await paintBriefing();
    if (seq !== token) return;
    view ??= new View($("viewport"));
    view.setActionCamera(cfg.actionCamera);
    view.motionStyle=cfg.motionStyle;
    view.setQuality(cfg.quality);
    const cutIn = makeBurstCutIn($("burst-cutin"), ids, data.roster, fighterPalettes, seatLabel);
    const matchData=net ? onlineData : data;
    await view.load(matchData, ids, stage, progress, async () => {
      await Promise.all([paintBriefing(), musicReady, audio.prepareFighters(ids), cutIn.ready]);
    });
    if (seq !== token) return;
    burstHud = cutIn;
    // Training has no clock: pass 0 so the only way out is a cost wipe, which
    // the training loop then clears so the fight never actually stops.
    world = new Match(matchData, ids, matchData.stages[stage], view,
      training ? { timeLimitTicks: 0 } : {});
    input.resetPads();
    cpuBySeat = world.f.map(a =>
      training ? null : solo && a.slot !== 0 ? new Cpu(cfg.difficulty) : null);
    // The training dummy replaces the CPU seat with a scripted input source, so
    // the match still runs the real 60 Hz rules with no AI in the loop.
    if (training) mountTrainingPanel();
    seats = net ? [net.slot] : solo ? [0] : world.f.map(a => a.slot);
    watching = world.f.map(a => a.slot);
    audio.setLocalSlots(seats);
    $("notice").textContent = "";
    view.sortieAt=world.frame;
    acc = 0;
    battleLabels();
    setupHud();
    // Upload the actual first pose and all viewport targets under the briefing.
    $("battle").hidden = false;
    render(0);
    progress.complete();
    await paintBriefing();
    if (seq !== token) return;
    if (net) {
      $("page").querySelector(".details").textContent = t("已载入，等待其他玩家进入战场…");
      $("page").append(btn(t("离开房间"),home));
      net.send({type:"loaded"});
      return;
    }
    usage.start({mode:solo?"solo":"local",
      fighters:ids.map(id=>Object.hasOwn(officialData.roster,id)?id:"custom"),
      stage:Object.hasOwn(officialData.stages,stage)?stage:"custom",difficulty:solo?cfg.difficulty:null});
    resume();
    render(0);
    playSortie();
  } catch (e) {
    if (seq !== token) return;
    view?.reset();
    console.error(e);
    if (net) { home(); dialog(t("战场载入失败"),e.message,[[t("返回联机菜单"),onlineModes]],onlineModes); return; }
    dialog(
      t("战场载入失败"),
      e.message,
      [
        [t("重试"), launch],
        [t("返回选图"), maps],
      ],
      maps,
    );
  }
}
function setupHud(keepTelemetry = false) {
  const hud = $("hud");
  hud.className = "layout-" + seats.length;
  hud.innerHTML = '<div class="clock"><span class="tiny">'+t("TIME")+'</span><strong id="clock"></strong></div>';
  healthPanels = []; weaponPanels = []; radarPanels = []; partnerPanels = []; enemyScoreLines = [];
  if (!keepTelemetry) telemetry = battleTelemetry();
  $("notice").replaceChildren();
  teamHeader=makeTeamHeader(hud,world);
  const sortieEl = $("sortie-banner");
  hudRefs = {
    clockEl: $("clock"),
    lastClock: -1,
    sortieEl,
    sortieBeatEl: sortieEl.lastElementChild,
    lastSortieHidden: sortieEl.hidden,
    lastSortieBeat: sortieEl.lastElementChild.textContent,
    seats: [],
  };
  banners=["command","burst","contact"].map(lane=>{
    const row=document.createElement("div");row.className="tactical-call";row.dataset.lane=lane;row.hidden=true;
    row.innerHTML="<strong></strong><small></small>";$("notice").append(row);return row;
  });
  const soloDuel = solo && ids.length === 2;
  const groups = soloDuel ? [[0,1]] : seats.map(i => [i]);
  groups.forEach((slots,index) => {
    const pane = document.createElement("div");
    pane.className = "battle-pane";
    const seat = seats[index];
    pane.dataset.seat = seat;
    pane.dataset.team = world.f[seat].team;
    hud.append(pane);
    let html = "";
    for (const i of slots) {
      const a = world.f[i], player = seatLabel(i), right = a.team === 1;
      const meter = `<div class="meter"><div class="combat-state" id="state${i}"></div>
        <div class="energy-rail"><div class="energy-read" aria-label="${t("推进")}">${hudGlyph("boost")}<div class="energy-track"><i id="boost${i}"></i></div><small id="resources${i}"></small></div>
        <div class="energy-read awakening" aria-label="${t("觉醒")}">${hudGlyph("awaken")}<div class="energy-track"><i id="awbar${i}"></i></div><small id="aw${i}"></small></div></div></div>`;
      html += `<div class="side ${right ? "right" : ""}">
        <img class="pilot-chip" alt="" src="${assetUrl("assets/selection/cards/"+ids[i]+".webp")}"><div class="hudname" data-fighter="${ids[i]}"><small>${player}</small> <span>${fighterName(a.def.character_id)}</span></div>
        <div class="track"><span class="damage-trail" aria-hidden="true"></span><i id="hpbar${i}"></i></div><div class="hudnum"><b id="hp${i}"></b><small>HP</small><em id="combo${i}"></em></div>
        ${i === seat ? "" : meter}</div>${i === seat ? meter : ""}`;
    }
    pane.innerHTML = html + '<div class="weps"></div><div class="combo-read" hidden><b></b><small></small></div><div class="reticle" hidden><span></span><i class="lock-teeth" aria-hidden="true"></i><i class="hit-brackets" aria-hidden="true"></i></div>';
    weaponPanels[seat] = makeArmamentHud(pane.querySelector(".weps"),world.f[seat],playerName(seat));
    const ret = pane.querySelector(".reticle");
    ret.id = index === 0 ? "reticle" : "reticle"+seat;
    radarPanels[seat] = makeAttackRadar(pane);
    if (ids.length === 4) {
      partnerPanels[seat] = makePartnerHud(pane, seat);
    }
    if (seats.length === 1 && !soloDuel) {
      const scores = document.createElement("div"); scores.className = "online-scores";
      for (const a of world.enemies(world.f[seat])) {
        const line = document.createElement("div"); line.id = "score"+a.slot;
        line.className="enemy-strip";line.dataset.team=a.team;line.dataset.fighter=ids[a.slot];
        line.innerHTML='<img alt=""><div><strong></strong><span></span><i><b></b></i></div><em></em>';
        line.querySelector("img").src=assetUrl("assets/selection/cards/"+ids[a.slot]+".webp");
        line.querySelector("strong").textContent=fighterName(a.def.character_id);
        scores.append(line);
        enemyScoreLines[a.slot] = {line,hp:line.querySelector("span"),bar:line.querySelector("b"),state:line.querySelector("em")};
      }
      pane.append(scores);
    }
    const comboEl = pane.querySelector(".combo-read");
    hudRefs.seats[index] = {
      pane, ret, retText: ret.firstElementChild, comboEl,
      lastAwake: false, lastWindup: false, lastPilot: "",
      lastRetHidden: ret.hidden, lastRetLeft: "", lastRetTop: "", lastRetColor: "",
      lastRetText: "", lastRetStunned: false, lastRetHit: "", lastRetConfirm: "",
      lastComboHidden: comboEl.hidden,
    };
    for (const i of slots) {
      const actor = world.f[i], hpbarEl = $("hpbar"+i), panel = hpbarEl.closest(".side");
      const boostEl = $("boost"+i), boostReadEl = boostEl.closest(".energy-read"), boostTrackEl = boostReadEl.querySelector(".energy-track");
      const awbarEl = $("awbar"+i), exReadEl = awbarEl.closest(".energy-read");
      healthPanels[i] = {
        panel, trail: panel.querySelector(".damage-trail"), hp: actor.hp, from: actor.hp, lostAt: -Infinity,
        hpbarEl, hpEl: $("hp"+i), comboEl: $("combo"+i), resourcesEl: $("resources"+i),
        boostEl, stateEl: $("state"+i), boostReadEl, boostTrackEl,
        exReadEl, awEl: $("aw"+i), awbarEl,
        lastTrail: "", lastImpact: "", lastHpFrac: "", lastHpBand: "", lastHpNum: -1,
        lastCombo: "", lastBoostText: -1, lastBoostFrac: "", lastState: "",
        lastAwText: "", lastAwFrac: "",
      };
    }
  });
  $("pause").setAttribute("aria-label", net ? t("联机菜单") : t("暂停"));
}
// Live debug overlay. Mounted once per training match and refreshed from
// render(); it reads only settled simulation state.
function mountTrainingPanel() {
  if (!training) return;
  training.panel?.dispose();
  training.panel = createTrainingPanel($("battle"));
  training.panel.root.hidden = false;
  // Hitbox visual is opt-in; building it costs one geometry pair, so it is
  // created lazily the first time the switch is on.
  if (training.settings.showBoxes) mountBoxVisual();
}

function mountBoxVisual() {
  if (!view || training?.boxes) return;
  createBoxVisual().then(boxes => {
    if (!training) { boxes.dispose(); return; }
    view.scene.add(boxes.object);
    training.boxes = boxes;
  });
}

function updateBoxVisual() {
  if (!training) return;
  if (!training.settings.showBoxes) {
    if (training.boxes) training.boxes.object.visible = false;
    return;
  }
  if (!training.boxes) { mountBoxVisual(); return; }
  const volumes = [];
  for (const actor of world.f) {
    const volume = meleeVolume(actor);
    if (volume) volumes.push(volume);
  }
  training.boxes.update(volumes);
}

function unmountTraining() {
  training?.panel?.dispose();
  training?.boxes?.dispose();
  training = null;
}

function switchPerspective(seat) {
  if (ids.length === 4 && world.frame >= SORTIE_READY_TICKS) {
    drawnCutIn = null;
    watching[seat] = watching[seat] === seat ? seat ^ 2 : seat;
    audio.setLocalSlots(seats, seats.map(i => watching[i]));
  }
}
function respawnCountdown(a) {
  const countdown = Math.ceil(a.dead / 60) + "s";
  return a.respawnHp < a.def.hp_max ? "COST OVER · " + a.respawnHp + " HP · " + countdown : t("复活 {0}", countdown);
}
function makePartnerHud(pane, seat) {
  const ally = world.f[seat ^ 2];
  const maxHp = ally.def.hp_max;
  const panel = document.createElement("section");
  panel.className = "partner-panel";
  panel.dataset.fighter = ally.def.character_id;
  panel.setAttribute("aria-label",t("队友 {0}", fighterName(ally.def.character_id)));
  panel.innerHTML = `<div class="partner-plate">
    <img class="partner-portrait" alt="">
    <div class="partner-head"><span>${t("队友")} <b></b></span><button type="button" class="view-toggle" aria-label="${t("队友视角")}" aria-pressed="false">
      <svg viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="1.5" y="3" width="11" height="10" rx="1.5"/><path d="m13 6 5-3v10l-5-3z"/></svg><span></span></button></div>
    <div class="partner-reading"><strong class="partner-name"></strong><span class="partner-hp"><b></b> HP</span></div>
    <div class="partner-gauge" role="meter" aria-label="${t("队友耐久")}" aria-valuemin="0"><i></i></div>
    <div class="partner-footer"><div class="partner-ex" role="meter" aria-label="${t("队友觉醒槽")}" aria-valuemin="0" aria-valuemax="100">EX<span><i></i></span></div>
      <span class="partner-status"></span><span class="wing-bearings"><i></i><em></em></span></div></div>`;
  panel.querySelector("img").src = assetUrl("assets/selection/cards/"+ids[ally.slot]+".webp");
  panel.querySelector(".partner-head b").textContent = solo ? "CPU" : playerName(ally.slot);
  panel.querySelector(".partner-name").textContent = fighterName(ally.def.character_id);
  const toggle = panel.querySelector(".view-toggle");
  const localSeat = net ? 0 : seat;
  toggle.onclick = () => switchPerspective(seat);
  const hp = panel.querySelector(".partner-hp b"), gauge = panel.querySelector(".partner-gauge");
  const status = panel.querySelector(".partner-status"), ex = panel.querySelector(".partner-ex");
  gauge.setAttribute("aria-valuemax",String(maxHp));
  pane.append(panel);
  const bearings=panel.querySelector(".wing-bearings"), arrows=["↑","↗","→","↘","↓","↙","←","↖"];
  let lastHp, lastEx, lastView, lastKey, lastButton;
  return function update(watched) {
    const dirs=view.cameras[seat]?.contacts;
    if(dirs){
      const friend=(watched?t("自"):t("友"))+(arrows[dirs[0]]??"×"), foe=t("副敌{0}{1}", arrows[dirs[1]]??"—", dirs[1]>=0?dirs[3]:"");
      if(bearings.firstChild.textContent!==friend)bearings.firstChild.textContent=friend;
      if(bearings.lastChild.textContent!==foe)bearings.lastChild.textContent=foe;
    }
    if (ally.hp !== lastHp) {
      lastHp = ally.hp;
      const fraction = ally.hp / maxHp;
      hp.textContent = ally.hp;
      gauge.setAttribute("aria-valuenow",String(ally.hp));
      gauge.firstElementChild.style.transform = "scaleX("+fraction+")";
      panel.dataset.health = !ally.hp ? "out" : fraction <= .25 ? "critical" : fraction <= .5 ? "low" : "high";
    }
    const charge = ally.awake ? 100 : Math.floor(100 * ally.aw / ally.def.awaken_max);
    if (charge !== lastEx) {
      lastEx = charge;
      ex.setAttribute("aria-valuenow",String(charge));
      ex.querySelector("i").style.transform = "scaleX("+charge/100+")";
    }
    const state = ally.dead ? respawnCountdown(ally) : ally.down ? t("倒地") : ally.wake ? t("起身保护") :
      ally.awake ? t("觉醒中") : moodLabel(ally,t) || (ally.aw >= ally.def.awaken_max ? t("觉醒就绪") : "");
    if (status.textContent !== state) status.textContent = state;
    const key = cfg.binds[localSeat].view, button = cfg.padBinds[localSeat].view;
    if (lastView !== watched || key !== lastKey || button !== lastButton) {
      lastView = watched;
      lastKey = key;
      lastButton = button;
      const hint = (key ? keyLabel(key) + " / " : "") + padLabel(button);
      toggle.setAttribute("aria-pressed",String(watched));
      toggle.title = (watched ? t("返回本人视角") : t("切换到队友视角")) + " · " + hint;
      toggle.lastElementChild.textContent = watched ? t("返回") : hint;
    }
  };
}
function render(dt) {
  const fraction = net ? Math.min(1,(performance.now()-lastNetworkFrame)*.06) : Math.min(1, acc * 60);
  const heroBurst = view.actionCameraEnabled && !view.reducedMotion.matches;
  burstHud.draw(world.burstCutIn, fraction, heroBurst, world.f);
  // Keep the rendered battle still as well (including particle trails and camera easing).
  if (world.burstCutIn && (!heroBurst || world.burstCutIn.remaining < 32) && drawnCutIn === world.burstCutIn &&
      view.w === view.canvas.clientWidth && view.h === view.canvas.clientHeight &&
      view.density === window.devicePixelRatio) return;
  drawnCutIn = world.burstCutIn;
  const alpha = world.burstCutIn ? 1 : fraction;
  const targets = view.draw(world, world.burstCutIn ? 0 : dt, seats, alpha, watching);
  const frame = world.frame + alpha;
  // A zero limit means no clock. Show "∞" rather than a huge number so the
  // training ground reads as unlimited at a glance.
  const limit = world.timeLimitTicks;
  const unlimited = !limit;
  const remaining = unlimited ? Infinity : Math.max(0, Math.ceil((limit - world.frame) / 60));
  if (hudRefs.lastClock !== remaining) {
    hudRefs.lastClock = remaining;
    hudRefs.clockEl.textContent = unlimited
      ? "∞"
      : Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0");
    hudRefs.clockEl.dataset.unlimited = String(unlimited);
  }
  teamHeader(frame, unlimited ? Infinity : remaining);
  const introHidden = world.frame>=82 || !!world.burstCutIn;
  if (hudRefs.lastSortieHidden !== introHidden) {
    hudRefs.lastSortieHidden = introHidden;
    hudRefs.sortieEl.hidden = introHidden;
  }
  const intro = hudRefs.sortieEl;
  const ready = world.frame < SORTIE_READY_TICKS;
  const opening = ready && !introHidden && view.actionCameraEnabled && !view.reducedMotion.matches;
  if (hudRefs.opening !== opening) {
    hudRefs.opening = opening;
    intro.dataset.portrait = String(opening);
  }
  if (!introHidden) {
    const shutter = view.reducedMotion.matches || !view.actionCameraEnabled ? 0 : .56*Math.max(0,1-Math.abs(world.frame-SORTIE_READY_TICKS)/5);
    if (shutter !== hudRefs.shutter) {
      hudRefs.shutter = shutter;
      intro.style.setProperty("--cut",shutter);
    }
  }
  const beat=t(ready ? "READY" : "SORTIE!");
  if(!introHidden && hudRefs.lastSortieBeat!==beat){
    hudRefs.lastSortieBeat=beat;
    hudRefs.sortieBeatEl.textContent=beat;
  }
  for(const el of banners){
    const entry=telemetry.visible(el.dataset.lane,frame);
    if(el.hidden!==!entry)el.hidden=!entry;
    if(entry && el.entry!==entry){el.entry=entry;el.firstChild.textContent=t(entry.label);el.lastChild.textContent=entry.fighter ? fighterName(entry.fighter) : entry.who;}
  }
  for (const [i, a] of world.f.entries()) {
    if (!healthPanels[i]) {
      const line = enemyScoreLines[i];
      if (line) {
        const viewer = world.f[watching[seats[0]]];
        const locked = viewer?.lock && viewer.opponent === a;
        const st = a.dead ? "down" : locked ? "locked" : "free";
        if (line.lastSt !== st) { line.lastSt = st; line.line.dataset.state = st; }
        const hpTxt = a.hp+" HP";
        if (line.lastHp !== hpTxt) { line.lastHp = hpTxt; line.hp.textContent = hpTxt; }
        const sTxt = a.dead ? respawnCountdown(a) : locked ? t("锁定") : t("敌机");
        if (line.lastTxt !== sTxt) { line.lastTxt = sTxt; line.state.textContent = sTxt; }
        const bTr = "scaleX("+a.hp/a.def.hp_max+")";
        if (line.lastBar !== bTr) { line.lastBar = bTr; line.bar.style.transform = bTr; }
        const tTxt = seatLabel(i)+" · "+a.cost+" COST "+moodLabel(a,t);
        if (line.lastTitle !== tTxt) { line.lastTitle = tTxt; line.line.title = tTxt; }
      }
      continue;
    }
    const hp = a.hp / a.def.hp_max;
    const health = healthPanels[i];
    // Hold the lost segment while the blow lands, then chase down to actual HP.
    const held = Math.max(0, 1 - Math.max(0, frame - health.lostAt - 9) / 21);
    let trailing = health.hp + (health.from - health.hp) * held * held;
    if (a.hp < health.hp) {
      health.from = trailing;
      health.lostAt = frame;
    } else if (a.hp > health.hp) {
      health.from = trailing = a.hp;
      health.lostAt = -Infinity;
    }
    health.hp = a.hp;
    const trailStr = "scaleX(" + (trailing / a.def.hp_max) + ")";
    if (health.lastTrail !== trailStr) {
      health.lastTrail = trailStr;
      health.trail.style.transform = trailStr;
    }
    const impact = view.models[i].impact;
    const accent = ((impact.accent || 0) * Math.max(0, 1 - (frame - impact.frame) / 14)).toFixed(3);
    if (health.lastImpact !== accent) {
      health.lastImpact = accent;
      health.panel.style.setProperty("--impact", accent);
    }
    const hpStr = "scaleX(" + hp + ")";
    if (health.lastHpFrac !== hpStr) {
      health.lastHpFrac = hpStr;
      health.hpbarEl.style.transform = hpStr;
    }
    const hpBand = hp > 0.5 ? "high" : hp > 0.25 ? "low" : "critical";
    if (health.lastHpBand !== hpBand) {
      health.lastHpBand = hpBand;
      health.hpbarEl.dataset.health = hpBand;
    }
    if (health.lastHpNum !== a.hp) {
      health.lastHpNum = a.hp;
      health.hpEl.textContent = a.hp;
    }

    const combo=a.combo || (a.down && impact.kind==="knockdown" && frame-impact.frame<60 ? impact.comboHits : 0);
    const comboTxt = combo > 1 ? t("{0} HIT", combo) : "";
    if (health.lastCombo !== comboTxt) {
      health.lastCombo = comboTxt;
      health.comboEl.textContent = comboTxt;
    }
    const motion = a.land
      ? t("落地硬直")
      : a.hot && a.mobility !== "shield" && a.mobility !== "shieldRecovery"
        ? t("过热")
        : a.stun || a.down
          ? ""
          : a.move
            ? a.frame < a.move.startup_ticks
              ? a.pivotFrames
                ? t("回身")
                : t("前摇")
              : a.frame < a.move.startup_ticks + a.move.active_ticks
                ? t("出招")
                : t("收招")
            : {
                step: "Step",
                stepBrake: t("Step 收步"),
                bd: frostSprinting(a) ? t("霜流潜行") : "BD",
                coast: t("BD 滑行"),
                inertiaJump: t("惯性跳"),
                shield: t("盾防"),
                shieldRecovery: t("收盾"),
              }[a.mobility] || "";
    // 气槽已改为 0-100 百分比制，且消耗是浮点（如 100/7），HUD 取整显示。
    const boostShown = Math.round(a.boost);
    if (health.lastBoostText !== boostShown) {
      health.lastBoostText = boostShown;
      health.resourcesEl.textContent = boostShown;
    }
    const boostStr = "scaleX(" + (a.boost / a.def.boost_max) + ")";
    if (health.lastBoostFrac !== boostStr) {
      health.lastBoostFrac = boostStr;
      health.boostEl.style.transform = boostStr;
    }
    const state = a.dead ? respawnCountdown(a) : a.cloak ? t("隐身 {0}s", (a.cloak/60).toFixed(1)) : a.wake ? t("起身保护")
      : a.down ? t("倒地") : a.stun ? t("硬直") : motion;
    const downMeter = a.dv && !a.dead ? t("倒地值 {0}", a.dv) : "";
    const finisherState = t(a.move?.ultimateName) || (a.available("ultimate") ? t("觉醒技就绪") : "");
    const formState = a.form ? t("机甲 {0}s", Math.ceil(a.form/60)) : "";
    const lyric=a.move?.variant==="resonanceDome" && !a.move.ultimateName ? t("「可是，我不会弹吉他。」") : "";
    const spatialState=a.def.character_id==="meridian" && !a.dead && !a.down
      ? a.syncTicks ? t("错拍 {0}s", Math.ceil(a.syncTicks/60)) : !a.intervalCooldown && !a.move && !a.stun ? t("静距面就绪") : "" : "";
    const stateTxt = [formState, state, lyric, finisherState, spatialState, downMeter, moodLabel(a,t)].filter(Boolean).join("　");
    if (health.lastState !== stateTxt) {
      health.lastState = stateTxt;
      health.stateEl.textContent = stateTxt;
    }
    const boost=health.boostReadEl, ex=health.exReadEl;
    const heat=a.hot?"hot":a.boost/a.def.boost_max<=.2?"low":"normal";
    if(boost.dataset.heat!==heat)boost.dataset.heat=heat;
    const landed=boost.landing && !a.land && a.ground && a.boost===a.def.boost_max;
    if(landed && !view.reducedMotion.matches)
      health.boostTrackEl.animate([{filter:"brightness(2.2)",boxShadow:"0 0 7px currentColor"},{filter:"brightness(1)",boxShadow:"0 0 0 transparent"}],260);
    boost.landing=!!a.land;
    const phase=energyPhase(a);if(ex.dataset.phase!==phase)ex.dataset.phase=phase;
    const awTxt=a.awake ? Math.ceil(a.awake/60)+"s" : phase==="full"?t("FULL"):phase==="half"?t("HALF"):Math.floor(100*a.aw/a.def.awaken_max)+"%";
    if (health.lastAwText !== awTxt) {
      health.lastAwText = awTxt;
      health.awEl.textContent = awTxt;
    }
    const awStr="scaleX("+(a.awake?a.awake/(a.burstDuration||a.def.awaken_duration_ticks):a.aw/a.def.awaken_max)+")";
    if (health.lastAwFrac !== awStr) {
      health.lastAwFrac = awStr;
      health.awbarEl.style.transform = awStr;
    }
  }
  seats.forEach((seat,index) => {
    const subject = watching[seat], a = world.f[subject], b = a.opponent;
    const seatDom = hudRefs.seats[index];
    const pane = seatDom.pane;
    weaponPanels[seat](world.f[seat]);
    radarPanels[seat](view.cameras[seat].attackAlerts);
    partnerPanels[seat]?.(subject !== seat);
    const awakened = !!a.awake && !a.dead;
    if (seatDom.lastAwake !== awakened) {
      seatDom.lastAwake = awakened;
      pane.classList.toggle("awakened", awakened);
    }
    const pilotId = a.def.character_id;
    if (seatDom.lastPilot !== pilotId) {
      seatDom.lastPilot = pilotId;
      pane.dataset.pilot = pilotId;
      pane.style.setProperty("--aura", fighterPalettes[pilotId].accent);
    }
    const windup = !!a.move?.ultimateName && a.frame < a.move.startup_ticks;
    if (seatDom.lastWindup !== windup) {
      seatDom.lastWindup = windup;
      pane.classList.toggle("burst-windup", windup);
    }
    const target = targets[index], ret = seatDom.ret, d = a.pos.distanceTo(b.pos);
    const retHidden = !a.lock || a.dead > 0 || b.dead > 0 || target.z > 1 || target.z < -1 ||
      Math.abs(target.x)>1 || Math.abs(target.y)>1;
    if (seatDom.lastRetHidden !== retHidden) {
      seatDom.lastRetHidden = retHidden;
      ret.hidden = retHidden;
    }
    if (!retHidden) {
      const rx = ((target.x * 0.5 + 0.5) * 100).toFixed(3) + "%";
      const ry = ((-target.y * 0.5 + 0.5) * 100).toFixed(3) + "%";
      if (seatDom.lastRetLeft !== rx) { seatDom.lastRetLeft = rx; ret.style.left = rx; }
      if (seatDom.lastRetTop !== ry) { seatDom.lastRetTop = ry; ret.style.top = ry; }
    }
    const phase=lockPhase(yellowLock(b),redReticle(a,b));
    ret.classList.toggle("lock-suppressed",!!b.move?.sustainedLockBreak);
    const switched=ret.dataset.target!==String(b.slot);
    if(ret.dataset.lock!==phase || switched){
      if(!view.reducedMotion.matches && !retHidden && (switched || phase==="engaged"))
        ret.animate([{scale:1.38},{scale:.87,offset:.58},{scale:1}],{duration:170});
      ret.dataset.lock=phase;ret.dataset.target=b.slot;
    }
    const read=telemetry.reads.get(seat),combo=seatDom.comboEl;
    const comboHidden = !read || frame-read.frame>68;
    if (seatDom.lastComboHidden !== comboHidden) {
      seatDom.lastComboHidden = comboHidden;
      combo.hidden = comboHidden;
    }
    if(!comboHidden && combo.lastRead!==read){
      combo.lastRead=read;combo.firstChild.textContent=t("{0} HIT · {1} DMG", read.hits, read.damage);
      combo.lastChild.textContent=t("补正 {0}%", read.rate);combo.dataset.scaled=read.rate<=60?"high":read.rate<100?"mid":"low";
    }
    const retColor = phase === "immune" ? "#ffe195" : phase === "engaged" ? "#ff7487" : "#99ebb5";
    if (seatDom.lastRetColor !== retColor) {
      seatDom.lastRetColor = retColor;
      ret.style.color = retColor;
    }
    const reaction = b.cloak ? t("隐身") : b.wake ? t("起身保护") : b.down ? t("倒地") : b.stun ? t("受击") : b.mobility === "shield" ? t("盾防") : moodLabel(b,t);
    const stunned = !!b.stun;
    if (seatDom.lastRetStunned !== stunned) {
      seatDom.lastRetStunned = stunned;
      ret.classList.toggle("target-stunned", stunned);
    }
    const hit = view.models[b.slot].impact;
    const retHit=b.mobility==="shield" && frame-b.shieldHitFrame<13?"guard":hit.finisher?"finish":hit.kind||"light";
    if (seatDom.lastRetHit !== retHit) {
      seatDom.lastRetHit = retHit;
      ret.dataset.hit = retHit;
    }
    const confirm = Math.max(0, 1 - (frame - hit.frame) / (hit.finisher ? 16 : 11));
    const confStr = (retHit==="guard"?Math.max(0,1-(frame-b.shieldHitFrame)/13):hit.attackerSlot===a.slot?confirm:0).toFixed(3);
    if (seatDom.lastRetConfirm !== confStr) {
      seatDom.lastRetConfirm = confStr;
      ret.style.setProperty("--confirm", confStr);
    }
    const retTxt = (ids.length === 4 ? playerName(b.slot)+" · " : "") + (reaction ? reaction + " · " : "") + Math.round(d) + " m";
    if (seatDom.lastRetText !== retTxt) {
      seatDom.lastRetText = retTxt;
      seatDom.retText.textContent = retTxt;
    }
  });
  if (training?.panel) {
    if (training.settings.showTelemetry) {
      training.panel.update({
        actor: world.f[0],
        probe: training.probe,
        settings: training.settings,
        inputState: training.lastInput,
        lock: lockState(world.f[0], world.f[1]),
      });
      training.panel.root.hidden = false;
    } else {
      training.panel.root.hidden = true;
    }
  }
  updateBoxVisual();

}

function playSortie() {
  if (!view.reducedMotion.matches)
    view.events(world.f.map(a=>({type:"respawn",a,pos:a.pos,frame:world.frame,radius:.86})));
  audio.interfaceCue("sortie");
  audio.operatorCue("ready_go", {priority:5});
  const cameras=seats.map(seat=>view.listenerFor(seat));
  const a = world.f[seats[0]];
  audio.event({type:"sortie",a,pos:a.pos,frame:world.frame},cameras);
}
function sampleSeat(seat) {
  const localCount = net || solo ? 1 : ids.length;
  const sample = input.get(net ? 0 : seat, localCount, view.cameraFor(seat),net ? Math.floor(performance.now()*.06) : undefined);
  if (world.frame < SORTIE_READY_TICKS) return {};
  if (sample.switchView) switchPerspective(seat);
  return sample;
}
function advance() {
  if (training) prepareTrainingTick();
  const inputs = world.f.map(a => {
    const cpu = cpuBySeat[a.slot];
    if (training && a.slot !== 0) return sampleTrainingDummy(a);
    if (!cpu) return sampleSeat(a.slot);
    if (world.frame < SORTIE_READY_TICKS) return {};
    return world.burstCutIn?.remaining ? {held:a.held} : cpu.sample(world, a);
  });
  input.endFrame();
  stepWorld(inputs);
  if (training) training.lastInput = inputs[0];
  if (world.result !== null && !finishShot) results();
}
function stepWorld(inputs) {
  if (world.result !== null) return;
  const holding = world.burstCutIn?.remaining > 0;
  if (!holding) view.captureMotion(world);
  world.tick(inputs);
  if (holding) return;
  view.events(world.events);
  audio.observeLocks(seats.map(seat => world.f[watching[seat]]), world.frame);
  audio.animateEffects(seats.map(seat=>view.listenerFor(seat)), world.f);
  for (const e of world.events) {
    audio.event(e);
    telemetry.observe(e,world.frame);
  }
  if (training) probeTick(training.probe, world, world.f[0], training.settings);
  if (world.result !== null) {
    // Training never ends on its own: a real result would freeze the loop, so
    // clear it and let the next tick continue from the current state.
    if (training) world.result = null;
    else startFinish();
  }
}
function startFinish() {
  if (!net) usage.end(world.result);
  finishShot = createFinishShot(world, watching[seats[0]] ?? seats[0], view.reducedMotion.matches);
  if (!finishShot) return;
  screen = document.body.dataset.screen = "finish";
  closeOnlineMenu();
  burstHud.draw(null, 0);
  audio.clearEffects({keepTail:true});
  $("finish-overlay").dataset.reason=finishShot.decisive?"ko":"timeout";
  $("finish-overlay").dataset.views = finishShot.seats.length;
  if (finishShot.decisive) {
    const {a, victim} = finishShot.decisive;
    const axis = finishShot.directions.get(victim.slot);
    $("finish-overlay").style.setProperty("--strike-angle",(axis.x >= 0 ? 155 : 25)+"deg");
    const pilot = actor => seatLabel(actor.slot) + " " + fighterName(actor.def.character_id);
    $("finish-title").textContent = t("FINISH");
    $("finish-credit").textContent = world.result === -1 ? t("双方同时击坠") :
      t("{0}　击坠　{1}", pilot(a), pilot(victim));
  } else {
    $("finish-title").textContent = t("TIME UP");
    $("finish-credit").textContent = t("时间到　·　双方停手");
  }
  previous = performance.now();
  drawFinish(0);
}
function drawFinish(dt) {
  const slowDelta = finishShot.advance(dt);
  $("finish-overlay").toggleAttribute("data-impact",finishShot.impactFrame && !view.reducedMotion.matches);
  $("finish-overlay").style.setProperty("--slash-in",view.reducedMotion.matches ? 1 : finishShot.slashProgress);
  view.draw(finishShot.field, slowDelta, finishShot.seats, 0, [], finishShot);
  if (finishShot.done && (!net || finishResult)) results(finishResult);
}
function buttons() {
  return [
    ...($("modal").hidden ? $("page") : $("modal")).querySelectorAll(
      "button:not(:disabled, [hidden]),select:enabled,input:enabled,.notice-content",
    ),
  ];
}
function nav(dir, vertical = false) {
  const all=buttons(), active=document.activeElement, index=all.indexOf(active);
  if (vertical && active?.classList.contains("notice-content")) {
    const previous = active.scrollTop;
    active.scrollTop += dir * Math.max(48, Math.floor(active.clientHeight * 0.65));
    if (active.scrollTop !== previous) return;
  }
  const grid=active?.closest(".grid-menu");
  if (vertical && grid?.classList.contains("fighter-grid")) {
    // COST picks start on a fresh row even when the last portrait row is incomplete.
    const ahead = [...grid.children].filter(row => (row.offsetTop-active.offsetTop)*dir > 0);
    if (ahead.length) {
      ahead.sort((a,b) => dir*(a.offsetTop-b.offsetTop) ||
        Math.abs(a.offsetLeft-active.offsetLeft)-Math.abs(b.offsetLeft-active.offsetLeft));
      ahead[0].focus();
      return;
    }
  } else if (vertical && grid) {
    const cols=getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const rows=[...grid.children], next=rows.indexOf(active)+dir*cols;
    if (next>=0 && next<rows.length) { rows[next].focus(); return; }
  }
  all[(index+dir+all.length)%all.length]?.focus();
}
function escape() {
  if (!$("modal").hidden) {
    modalBack?.();
    return;
  }
  if (screen === "fight") paused();
  else if (screen === "end") home();
  else $("page").querySelector(".back")?.click();
}
for (const gesture of ["pointerdown", "keydown"])
  document.addEventListener(gesture, () => audio.activate(), { once: true, capture: true });
document.addEventListener("keydown", (e) => {
  if (screen === "finish") return;
  if (capture?.readPad && e.code === "Escape") {
    e.preventDefault();
    capture.cancel();
    return;
  }
  if (capture && !capture.readPad) {
    e.preventDefault();
    if (e.code !== "Escape") {
      const binds = cfg.binds[bindingSlot],
        old = binds[capture.k];
      for (const side of cfg.binds)
        for (const k of Object.keys(side))
          if (side[k] === e.code) side[k] = old;
      binds[capture.k] = e.code;
      save(cfg);
    }
    capture.done();
    return;
  }
  if(e.code === "Tab" && !$("modal").hidden) {
    const options=buttons(), first=options[0],last=options.at(-1);
    if((e.shiftKey && document.activeElement===first)||(!e.shiftKey && document.activeElement===last)){
      e.preventDefault();(e.shiftKey?last:first)?.focus();
    }
    return;
  }
  if (e.code === "Escape") {
    e.preventDefault();
    if (!e.repeat) escape();
    return;
  }
  if (screen === "fight" && $("modal").hidden) {
    if (cfg.binds.some((b) => Object.values(b).includes(e.code))) {
      e.preventDefault();
      if (!e.repeat) input.down(e.code);
    }
    return;
  }
  if (e.target.matches("select,input")) return;
  if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.code)) {
    e.preventDefault();
    nav(["ArrowLeft", "ArrowUp"].includes(e.code) ? -1 : 1, ["ArrowUp","ArrowDown"].includes(e.code));
  }
});
addEventListener("keyup", (e) => input.up(e.code));
addEventListener("blur", () => {
  input.clear();
  if (screen === "fight" && $("modal").hidden) paused();
});
document.addEventListener("visibilitychange", () => {
  audio.setHidden(document.hidden);
  if (document.hidden && screen === "fight" && $("modal").hidden) paused();
});
$("pause").onclick = paused;
$("settingsShortcut").onclick = () => {
  if (screen === "fight") paused();
  settings(["pause", "music"].includes(screen) ? screen : "home");
};
document.querySelector(".wordmark").onclick = (e) => {
  e.preventDefault();
  if (screen === "fight") {
    paused();
    return;
  }
  if (screen !== "loading") home();
};
const touch = $("touch");
touch.innerHTML = "<div></div><div></div>";
for (const [i, group] of [
  ["up", "left", "down", "right"],
  [
    "main_shot",
    "sub_shot",
    "special_shot",
    "melee",
    "special_melee",
    "awaken",
    "jump",
    "boost",
    "lock",
  ],
].entries())
  for (const k of group) {
    const b = document.createElement("button");
    const direction=["up","left","down","right"].includes(k);
    b.innerHTML=hudGlyph(direction ? "arrow" : k);
    b.className = k;
    b.dataset.i18nLabel = names[k];
    b.setAttribute("aria-label", t(names[k]));
    b.onpointerdown = (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      input.touchDown(k);
    };
    b.onlostpointercapture = () => input.touchUp(k);
    touch.children[i].append(b);
  }
let padLast = {};
function loop(now) {
  const dt = Math.max(0, Math.min(0.1, (now - previous) / 1000));
  previous = now;
  requestAnimationFrame(loop);
  const pads = navigator.getGamepads?.() ?? [];
  const pad = Array.from(pads).find(Boolean),
    p = pad?.buttons || [],
    padNow = {
      ok: p[0]?.pressed,
      back: p[1]?.pressed,
      up: p[12]?.pressed || pad?.axes[1] < -0.7,
      down: p[13]?.pressed || pad?.axes[1] > 0.7,
      left: p[14]?.pressed || pad?.axes[0] < -0.7,
      right: p[15]?.pressed || pad?.axes[0] > 0.7,
      start: p[9]?.pressed,
    };
  if (capture) {
    const button = capture.readPad?.(pads);
    if (button === 9) capture.cancel();
    else if (button !== undefined) capture.assign(button);
    padLast = padNow;
    return;
  }
  if (screen === "finish") {
    if (!finishShot.done) drawFinish(dt);
  } else if (screen === "fight" && net) {
    if (padNow.start && !padLast.start) {
      if ($("modal").hidden) paused(); else closeOnlineMenu();
    }
    net.controls($("modal").hidden && !document.hidden ? sampleSeat(net.slot) : {});
    input.endFrame();
    render(dt);
    if (!$("modal").hidden && padNow.ok && !padLast.ok) document.activeElement?.click();
    if (!$("modal").hidden && padNow.down && !padLast.down) nav(1);
    if (!$("modal").hidden && padNow.up && !padLast.up) nav(-1);
  } else if (screen === "fight") {
    if (padNow.start && !padLast.start) paused();
    else {
      // Training runs the same fixed 60 Hz step; slow motion stretches wall
      // time before the accumulator instead of changing the tick length, so
      // frame data and buffers stay identical to a real match.
      const timeScale = training?.settings.slow ?? 1;
      acc += dt * timeScale;
      while (acc >= 1 / 60 && screen === "fight") {
        acc -= 1 / 60;
        advance();
      }
      if (screen === "fight") render(dt);
    }
  } else if (screen !== "loading") {
    if (screen === "end" && victoryScene && !document.hidden) drawVictory(dt);
    const selector = document.activeElement;
    const cycleSelector = selector?.matches("select[data-fighter-picker]") ||
      (screen === "settings" && (selector === $("bindDevice") || selector === $("bindPlayer") || selector === $("language")));
    const nextChoice = cycleSelector && ((padNow.right && !padLast.right) || (padNow.ok && !padLast.ok));
    const prevChoice = cycleSelector && padNow.left && !padLast.left;
    if (nextChoice || prevChoice) {
      selector.selectedIndex = (selector.selectedIndex + (prevChoice ? -1 : 1) + selector.length) % selector.length;
      selector.dispatchEvent(new Event("change"));
    } else if (padNow.up && !padLast.up) nav(-1,true);
    else if (padNow.down && !padLast.down) nav(1,true);
    else if (padNow.left && !padLast.left) nav(-1);
    else if (padNow.right && !padLast.right) nav(1);
    if (!cycleSelector && padNow.ok && !padLast.ok) document.activeElement?.click();
    if (padNow.back && !padLast.back) escape();
  }
  padLast = padNow;
}
const homeLanguage = $("home-language");
fillLanguageSelect(homeLanguage);
homeLanguage.onchange = () => {
  applyLanguage(homeLanguage.value);
  home();
  homeLanguage.focus({preventScroll:true});
};
refreshLocalPackages(exPackages);
home();
// A room invite outranks the menu, but never the training launcher: that page
// has no online path at all.
if (!trainingOnly && inviteRoom) connectRoom({type:"join",code:invite});
requestAnimationFrame(loop);
