import {stageTrack,stageEntry} from "./stage-packages.js";
import { vocalTracks } from "./vocal-tracks.js";
import { loopStarts } from "./music-loops.js";

function systemSong(track, title, scene, cover) {
  return {track, title, scene, cover, loop:loopStarts[track],
    category:"system", battleSelectable:false};
}

const catalog = [
  systemSong("menu", "星航待命", "主菜单", "assets/skin/duel.webp"),
  systemSong("select", "整备航线", "角色与战场选择", "assets/skin/nebula.webp"),
  ...Object.entries(vocalTracks).map(([stage, song]) => ({
    ...song, stage, loop:0, category:"battle", battleSelectable:true, cover:`assets/arena-previews/${stage}.webp`,
  })),
  systemSong("victory", "凯旋着陆", "胜利结算", "assets/skin/selene-home.webp"),
  systemSong("defeat", "余光未熄", "败北结算", "assets/skin/chloe-home.webp"),
];
const metadata = new Map(catalog.map(song => [song.track, song]));
export function musicCatalog() { return [...catalog]; }
export function battleSelectableTracks() { return catalog.filter(song => song.battleSelectable); }
export function songInfo(track) {
  if (track?.startsWith("stages/")) {
    const stage = stageEntry(track.slice(7));
    if (stage?.assets.music) return {title:stage.musicTitle ?? stage.name,track,loop:0};
  }
  return metadata.get(track);
}

export function battleSong(stage, preferredTrack = "auto") {
  const preferred = songInfo(preferredTrack);
  const track = preferred?.battleSelectable ? preferred.track : stageTrack(stage);
  return {track, entry:0};
}
