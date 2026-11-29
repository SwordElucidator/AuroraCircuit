import { t, fighterName } from "./i18n.js";
import { assetUrl } from "./assets.js";

// Contribution is the player’s share of actual team damage.
export function resultRating(score,scores) {
  const total=scores.filter(row=>row.team===score.team).reduce((sum,row)=>sum+row.damage,0);
  const share=total ? score.damage/total : 0;
  return {share,grade:score.mvp ? "S" : score.damage && (share>=.5 || score.kills>0) ? "A" : "B"};
}

export function featuredPilot(scores, winner, focus) {
  const eligible = scores.filter(row => winner === -1 || row.team === winner);
  return (eligible.find(row => row.mvp) ?? eligible.find(row => row.slot === focus) ?? eligible[0])?.slot ?? focus;
}

export function makeResultBoard(scores, fighters, seatLabel, winner) {
  const teams = fighters.length === 4;
  const columns = [["kills", t("击坠")], ["damage", t("伤害")], ["deaths", t("死亡")]];
  if (teams) columns.splice(1, 0, ["assists", t("助攻")]);
  columns.push(["hp", t("剩余 HP")], ["cost", t("剩余 COST")]);

  const board = document.createElement("section");
  board.className = "result-board";
  const table = document.createElement("table");
  table.setAttribute("aria-label", t("本局战绩"));
  const header = table.createTHead().insertRow();
  for (const [key, label] of [["fighter", t("出战角色")], ...columns]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.dataset.stat = key;
    th.textContent = label;
    header.append(th);
  }

  const damageTotal=scores.reduce((sum,row)=>sum+row.damage,0);
  const body = table.createTBody();
  const sharedMvp = scores.filter(row => row.mvp).length > 1;
  for (const score of [...scores].sort((a,b) => a.team - b.team || a.slot - b.slot)) {
    const fighter = fighters[score.slot];
    const {share,grade}=resultRating(score,scores);
    const line = body.insertRow();
    line.className = "result-line" + (score.team === winner ? " winner" : "");
    line.dataset.team = score.team;
    const pilot = document.createElement("th");
    pilot.scope = "row";
    pilot.innerHTML = '<div class="result-pilot"><img alt=""><div><span></span><strong></strong><small class="result-reserves"></small></div></div>';
    pilot.firstElementChild.dataset.fighter = fighter.def.character_id;
    pilot.querySelector("img").src = assetUrl("assets/selection/cards/" + fighter.def.character_id + ".webp");
    pilot.querySelector("span").textContent = seatLabel(score.slot);
    pilot.querySelector("strong").textContent = fighterName(fighter.def.character_id);
    pilot.querySelector("small").textContent = score.hp + " HP · " + score.cost + " COST";
    if (score.mvp) {
      const badge = document.createElement("b");
      badge.className = "result-mvp";
      badge.textContent = sharedMvp ? t("并列 MVP") : "MVP";
      pilot.querySelector("span").after(badge);
    }
    const rank=document.createElement("em");
    rank.className="result-rank";rank.dataset.grade=grade;rank.textContent=grade;rank.title=t("本局评价 {0}", grade);
    pilot.querySelector("strong").append(rank);
    line.append(pilot);
    for (const [key] of columns) {
      const cell = line.insertCell();
      cell.dataset.stat = key;
      if (key==="damage" || key==="kills") {
        const number=document.createElement("span");
        number.className="result-tally";
        number.textContent=score[key];
        number.style.setProperty("--stat-end",score[key]);
        cell.append(number);
      } else cell.textContent=score[key];
      if (key==="damage") {
        const meter=document.createElement("i");
        meter.className="damage-share";
        const fraction=teams ? share : damageTotal ? score.damage/damageTotal : 0;
        meter.style.setProperty("--share",fraction);
        meter.title=t("{0}伤害占比 {1}%", teams?t("队内"):t("全场"), Math.round(fraction*100));
        cell.append(meter);
      }
    }
  }
  const mvps=scores.filter(s=>s.mvp);
  if(mvps.length){
    const feature=document.createElement("div");feature.className="mvp-focus";
    for(const row of mvps){
      const pilot=fighters[row.slot].def,card=document.createElement("div");
      card.dataset.fighter=pilot.character_id;
      card.innerHTML='<img alt=""><div><small></small><strong></strong><span></span></div><b>S</b>';
      card.firstChild.src=assetUrl("assets/selection/cards/"+pilot.character_id+".webp");
      card.querySelector("small").textContent=(mvps.length>1?t("并列 MVP"):"MVP")+" · "+seatLabel(row.slot);
      card.querySelector("strong").textContent=fighterName(pilot.character_id);
      card.querySelector("span").textContent=t("{0} DMG · {1} 击坠", row.damage, row.kills);
      feature.append(card);
    }
    board.append(feature);
  }
  board.append(table);
  if (!mvps.length) {
    const note = document.createElement("p");
    note.className = "result-note";
    note.textContent = t("本局无 MVP，参评角色均未造成伤害。");
    board.append(note);
  }
  return board;
}
