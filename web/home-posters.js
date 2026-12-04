import { t } from "./i18n.js";
import { assetUrl } from "./assets.js";

const dwell = 14000;

export function makeHomePosters(gallery, picker) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const upright = matchMedia("(orientation: portrait)");
  const paintings = new Map();
  const title = document.createElement("span");
  title.className = "poster-name";
  picker.append(title);

  let current = 0, requested = 0, request = 0, timer;
  let active = false, visited = false, paused = false;
  const slides = [...gallery.querySelectorAll(".home-poster")].map((element, index) => {
    const { poster: key, title: name } = element.dataset;
    const frame = document.createElement("div");
    frame.className = "poster-frame";
    const surface = document.createElement("div");
    surface.className = "poster-surface";
    const light = document.createElement("i");
    light.className = "poster-light";
    surface.append(light);
    frame.append(surface);
    element.prepend(frame);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "poster-choice";

    button.onclick = () => { paused = true; void select(index); };
    picker.append(button);
    return {key, name, element, surface, light, button};
  });
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "poster-toggle";
  toggle.onclick = () => { paused = !paused; sync(); };
  picker.append(toggle);
  picker.addEventListener("keydown", event => {
    const index = slides.findIndex(slide => slide.button === event.target);
    if (index < 0 || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + slides.length) % slides.length;
    slides[next].button.focus();
    slides[next].button.click();
  });

  function sync() {
    clearTimeout(timer);
    const visible = active && !document.hidden;
    toggle.hidden = motion.matches;
    toggle.dataset.paused = String(paused);
    toggle.title = toggle.ariaLabel = paused ? t("恢复海报轮换") : t("暂停海报轮换");
    if (visible && !paused && !motion.matches)
      timer = setTimeout(() => void select((requested + 1) % slides.length), dwell);
  }
  function markCurrent() {
    title.textContent = t(slides[current].name);
    slides.forEach(({element, button}, index) => {
      button.title = button.ariaLabel = t("查看海报 · {0}", t(slides[index].name));
      element.classList.toggle("current", index === current);
      button.setAttribute("aria-pressed", String(index === current));
    });
  }
  function loadPainting(key) {
    if (!paintings.has(key)) {
      const image = new Image();
      image.alt = "";
      image.className = "poster-painting";
      image.src = assetUrl("assets/skin/poster-" + key + ".webp");
      paintings.set(key, image.decode().then(() => image).catch(error => {
        paintings.delete(key);
        throw error;
      }));
    }
    return paintings.get(key);
  }
  async function select(index) {
    clearTimeout(timer);
    const ticket = ++request;
    requested = index;
    const {surface, light, key} = slides[index];
    const asset = upright.matches ? key + "-portrait" : key;
    let image;
    try {
      image = await loadPainting(asset);
    } catch {
      if (ticket === request) sync();
      return;
    }
    if (!active || ticket !== request) return;
    if (surface.firstElementChild !== image) surface.replaceChildren(image, light);
    current = index;
    markCurrent();
    sync();
  }
  document.addEventListener("visibilitychange", sync);
  motion.addEventListener("change", sync);
  upright.addEventListener("change", () => { if (active) void select(requested); });
  markCurrent();
  async function preloadFirst() {
    const {key, surface, light} = slides[0];
    let portrait, image;
    do {
      portrait = upright.matches;
      image = await loadPainting(portrait ? key + "-portrait" : key);
    } while (portrait !== upright.matches);
    surface.replaceChildren(image, light);
  }
  function setActive(onHome) {
    if (onHome) markCurrent();
    if (active === onHome) {
      if (onHome) sync();
      return;
    }
    active = onHome;
    picker.hidden = !active;
    if (active) {
      const advance = visited && !paused && !motion.matches;
      visited = true;
      void select(advance ? (current + 1) % slides.length : current);
    } else {
      ++request;
      sync();
    }
  }
  return {preloadFirst, setActive};
}
