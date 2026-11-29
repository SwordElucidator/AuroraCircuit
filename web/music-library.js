import { t } from "./i18n.js";
import { assetUrl } from "./assets.js";

import { battleSelectableTracks, musicCatalog, songInfo } from "./battle-music.js";

export function battleBgmSelector({battleBgm, onBattleBgmChange}) {
  const label = document.createElement("label");
  label.className = "setting battle-bgm";
  label.innerHTML = `<span>${t("对战 BGM 偏好")}</span><select id="battleBgm"></select>`;
  const select = label.querySelector("select");
  select.add(new Option(t("跟随战场"), "auto"));
  for (const {track, title} of battleSelectableTracks()) select.add(new Option(t(title), track));
  select.value = songInfo(battleBgm)?.battleSelectable ? battleBgm : "auto";
  select.onchange = () => onBattleBgmChange(select.value);
  return label;
}

export function showMusicLibrary(page, stages, audio, opts = {
  battleBgm:audio.settings.battleBgm, onBattleBgmChange:track => { audio.settings.battleBgm = track; },
}) {
  const tracks = musicCatalog();
  const library = document.createElement("div");
  library.className = "music-library";
  library.innerHTML = `
    <div class="music-controls"><section class="music-player" aria-label="${t("试听播放器")}">
      <img class="music-cover" alt="">
      <div class="music-player-info">
        <div class="music-status" role="status"></div>
        <h3></h3><p></p>
        <button class="music-toggle"></button>
      </div>
    </section></div>
    <section class="music-catalog" aria-label="${t("曲目列表")}">
      <div class="music-filters" role="group" aria-label="${t("曲目分类")}"></div>
      <div class="music-tracks"></div>
    </section>`;
  page.append(library);
  library.querySelector(".music-controls").append(battleBgmSelector(opts));
  const cover = library.querySelector(".music-cover");
  const status = library.querySelector(".music-status");
  const toggle = library.querySelector(".music-toggle");
  const filters = library.querySelector(".music-filters");
  const list = library.querySelector(".music-tracks");
  let request = 0, state, selected;

  function scene(id) { const song = songInfo(id); return t(stages[song.stage]?.name ?? song.scene); }
  function name(id) { return t(songInfo(id).title); }

  function setState(next) {
    state = next;
    const id = selected;
    const canPause = state === "playing" || state === "loading";
    const action = canPause ? t("暂停") : state === "error" ? t("重试") : t("继续播放");
    status.textContent = { playing: t("正在播放"), paused: t("已暂停"), loading: t("正在载入"), error: t("暂时无法播放") }[state];
    toggle.textContent = action;
    toggle.setAttribute("aria-label", action + "《" + name(id) + "》");
    for (const row of list.children) {
      const active = row.dataset.track === id;
      row.setAttribute("aria-current", String(active));
      row.dataset.pause = String(active && canPause);
      row.setAttribute("aria-label", (active ? action : t("播放")) + "《" + name(row.dataset.track) + "》 · " + scene(row.dataset.track));
    }
  }

  async function select(id, paused) {
    const revision = ++request;
    selected = id;
    const ready = audio.setMusic(id, { paused, fadeMs:180 });
    cover.src = assetUrl(songInfo(id).cover);
    library.querySelector("h3").textContent = name(id);
    library.querySelector(".music-player-info p").textContent = scene(id);
    setState(paused ? "paused" : audio.playing?.track === id ? "playing" : "loading");
    await ready;
    if (!paused && revision === request && library.isConnected)
      setState(audio.playing?.track === id || audio.hidden ? "playing" : "error");
  }

  function audition(id) {
    audio.activate();
    audio.interfaceCue("ui_select");
    select(id, id === audio.track && (state === "playing" || state === "loading"));
  }
  toggle.onclick = () => audition(selected);

  for (const {track:id} of tracks) {
    const row = document.createElement("button");
    row.className = "music-track";
    row.dataset.track = id;
    row.innerHTML = '<span class="music-icon" aria-hidden="true"></span><strong></strong><small></small>';
    row.querySelector("strong").textContent = name(id);
    row.querySelector("small").textContent = scene(id);
    row.onclick = () => audition(id);
    list.append(row);
  }
  for (const [category, label] of [["all", t("全部 BGM")], ["battle", t("对战演唱曲")], ["system", t("系统音乐")]]) {
    const button = document.createElement("button");
    button.textContent = label;
    const count = document.createElement("small");
    count.textContent = tracks.filter(song => category === "all" || song.category === category).length;
    button.append(count);
    button.setAttribute("aria-pressed", String(category === "all"));
    button.onclick = () => {
      for (const filter of filters.children) filter.setAttribute("aria-pressed", String(filter === button));
      for (const row of list.children)
        row.hidden = category !== "all" && songInfo(row.dataset.track).category !== category;
      audio.interfaceCue("ui_select");
    };
    filters.append(button);
  }
  select(audio.track, audio.paused);
  filters.firstElementChild.focus({ preventScroll: true });
}
