import { t } from "./i18n.js";
const edges = ["front", "right", "rear", "left"];
const directions = ["前方", "右侧", "后方", "左侧"];

// Clockwise from the top of the viewport. The rendered lens can turn away
// from the fighter's facing during a cut-in or while the chase camera catches up.
function radarEdge(origin, source, lens) {
  const dx = source.x - origin.x, dz = source.z - origin.z;
  if (dx * dx + dz * dz < .0001) return source.y < origin.y ? 2 : 0;
  const basis = lens.matrixWorld.elements;
  const right = dx * basis[0] + dz * basis[2];
  const forward = dx * basis[2] - dz * basis[0];
  if (Math.abs(right) > Math.abs(forward)) return right > 0 ? 1 : 3;
  return forward >= 0 ? 0 : 2;
}

export function sampleAttackRadar(levels, fighters, subject, lens) {
  levels.fill(0);
  if (subject.dead || !subject.hp) return;
  for (const enemy of fighters) {
    if (enemy.team === subject.team || enemy.dead || !enemy.hp || enemy.cloak || !enemy.lock) continue;
    const move = enemy.move;
    const attacking = move && enemy.castOpponent?.slot === subject.slot &&
      enemy.frame < move.startup_ticks + move.active_ticks &&
      (move.damage > 0 || move.down_value > 0 || move.applies_stun_ticks > 0 || move.is_beam || move.funnel_count > 0);
    const level = attacking ? 2 : Number(enemy.opponent?.slot === subject.slot);
    if (!level) continue;
    const edge = radarEdge(subject.pos, enemy.pos, lens);
    levels[edge] = Math.max(levels[edge], level);
  }
}

export function makeAttackRadar(pane) {
  const radar = document.createElement("div");
  radar.className = "attack-radar";
  radar.setAttribute("role", "group");
  radar.setAttribute("aria-label", t("来袭方向"));
  const markers = edges.map(edge => {
    const marker = document.createElement("i");
    marker.className = "radar-edge " + edge;
    marker.setAttribute("role", "img");
    marker.hidden = true;
    radar.append(marker);
    return marker;
  });
  pane.append(radar);
  const previous = [0, 0, 0, 0];
  return levels => {
    for (let i = 0; i < markers.length; i++) {
      const level = levels[i];
      if (level === previous[i]) continue;
      previous[i] = level;
      const marker = markers[i];
      marker.hidden = !level;
      if (level) {
        marker.classList.toggle("attacking", level === 2);
        marker.setAttribute("aria-label", t(directions[i]) + (level === 2 ? t("来袭") : t("被锁定")));
      }
    }
  };
}

// Eight-way contacts use the final lens, including when observing a teammate.
export function sampleWingContacts(out,fighters,subject,lens){
  if(fighters.length!==4)return;
  const basis=lens.matrixWorld.elements;
  for(const a of fighters){
    if(a.slot===subject.slot || a.slot===subject.opponent?.slot)continue;
    const index=a.team===subject.team?0:1;
    if(a.dead || (!index?false:a.cloak)){out[index]=-1;continue;}
    const dx=a.pos.x-subject.pos.x,dz=a.pos.z-subject.pos.z;
    const angle=Math.atan2(dx*basis[0]+dz*basis[2],dx*basis[2]-dz*basis[0]);
    out[index]=(Math.round(angle/(Math.PI/4))+8)%8;
    out[index+2]=a.down||a.wake?t("保护"):a.awake?t("觉醒"):"";
  }
}
