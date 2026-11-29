import {fighterEntry} from "./fighter-packages.js";
import { t, fighterName } from "./i18n.js";
import { assetUrl } from "./assets.js";
import { BURST_STOP_TICKS } from "./awakening.js";

// Eye positions on the transparent 1024 × 1536 pilot illustrations.
const eyes = {
  ak_amiya:[50,20],
  caster_a:[57,12], chloe:[55.6,21.7], dual_k:[59,12], eleanor:[60,12],
  knight_x:[62,13], mecha_s:[65,13], melody:[57,14], polearm_z:[56,13],
  meridian:[51,12.5],
  sylvie:[61,14.6],
  noel:[55,17.2], pyro_f:[54,14], rin:[65,15], suzune:[59,12], yura:[56,15],
};

// A cut-in occupies the remainder of the authored first strike windup.
export function finisherCardAge(actor) {
  return actor.move?.portraitCard && actor.move===actor.ultimate && actor.frame>=10 && actor.frame<actor.move.startup_ticks
    ? (actor.frame-10)/(actor.move.startup_ticks-10) : null;
}

export function makeBurstCutIn(layer, ids, roster, palettes, seatLabel) {
  layer.hidden = true;
  layer.replaceChildren();
  const images = [];
  const cards = ids.map((id, slot) => {
    const card = document.createElement("div");
    card.className = "burst-card";
    card.dataset.fighter = id;
    card.hidden = true;
    card.innerHTML = '<div class="burst-wedge"><div class="burst-rays"></div><i class="burst-seam" aria-hidden="true"></i></div>' +
      '<div class="burst-art"><img class="burst-pilot" alt=""></div>' +
      '<i class="burst-ions" aria-hidden="true"></i><div class="burst-caption"><small></small><strong></strong><b></b></div>';
    const {accent, glow, shadow} = palettes[id];
    card.style.setProperty("--burst-accent", accent);
    card.style.setProperty("--burst-glow", glow);
    card.style.setProperty("--burst-shadow", shadow);
    const [x,y] = eyes[id] ?? [50,17];
    card.style.setProperty("--eye-x", -x + "%");
    card.style.setProperty("--eye-y", -y + "%");
    const pilot = card.querySelector(".burst-pilot");
    pilot.src = assetUrl("assets/selection/full/" + id + ".webp");
    images.push(pilot.decode());
    if (roster[id].has_mecha_form) {
      const armour = new Image();
      armour.alt = "";
      armour.className = "burst-armour";
      const entry=fighterEntry(id);
      armour.src = assetUrl(entry ? entry.folder+(entry.assets.altArt ?? entry.assets.card) : "assets/selection/iron-angel-burst.webp");
      card.querySelector(".burst-art").prepend(armour);
      images.push(armour.decode());
    }
    layer.append(card);
    return card;
  });
  let shown = null;
  let finisher = null;
  function refreshLabels() {
    cards.forEach((card, slot) => {
      card.querySelector("small").textContent = seatLabel(slot) + "　/　" + fighterName(ids[slot]);
    });
    shown = null;
  }
  refreshLabels();
  return {
    refreshLabels,
    ready:Promise.all(images),
    draw(state, alpha, hero = false, actors = []) {
      if(!state){
        const first=actors.find(a=>finisherCardAge(a)!==null);
        if(first){
          const age=finisherCardAge(first);
          const active=actors.filter(a=>finisherCardAge(a)!==null);
          if(!finisher || active.length!==finisher.casts.length || active.some((a,i)=>a.slot!==finisher.casts[i].slot)){
            finisher={remaining:0,casts:active.map(a=>({slot:a.slot,mecha:false,full:a.burstDuration>=a.def.awaken_duration_ticks}))};
          }
          finisher.remaining=BURST_STOP_TICKS*(.67-.49*age);
          state=finisher;
          hero=false;
        }else finisher=null;
      }
      layer.classList.toggle("hero-flash", !!state && hero && BURST_STOP_TICKS-state.remaining<15);
      if (shown !== state) {
        shown = state;
        layer.hidden = !state;
        for (const card of cards) card.hidden = true;
        if (state) {
          layer.style.setProperty("--casts", state.casts.length);
          layer.style.setProperty("--ignition",palettes[ids[state.casts[0].slot]].accent);
          for (const {slot, mecha, full} of state.casts) {
            const card = cards[slot];
            card.classList.toggle("armoured", mecha);
            card.dataset.tier = full ? "full" : "half";
            card.querySelector("strong").textContent = full ? "OVERBURST" : "EX BURST";
            card.querySelector(".burst-caption b").textContent = full ? t("EX 全觉醒  /  FULL") : t("EX 半觉醒  /  HALF");
            card.hidden = false;
          }
        }
      }
      if (state) {
        // Scrub the paused CSS animations with the same ticks in local and online play.
        const phase = Math.min(1, (BURST_STOP_TICKS - state.remaining + alpha) / BURST_STOP_TICKS);
        layer.style.setProperty("--burst-delay", -phase + "s");
      }
    },
  };
}
