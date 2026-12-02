import {TouchStick} from "./touch-stick.js";
import {ChordButtons,chordKeys,chordWindow} from "./combo-chords.js";
import { t } from "./i18n.js";
import {padBindings, padDefaults} from "./pad-bindings.js";

export const names = {
  left: "左移",
  right: "右移",
  up: "前进",
  down: "后退",
  jump: "上升 / 双击喷射",
  boost: "直接喷射 / BD 取消",
  lock: "切换锁定目标",
  view: "本人 / 队友视角",
  main_shot: "主射 / 蓄力",
  sub_shot: "副射",
  special_shot: "特殊射击",
  melee: "格斗 / 派生",
  special_melee: "特殊格斗",
  awaken: "觉醒／觉醒技",
};
export const defaults = [
  {
    left: "KeyA",
    right: "KeyD",
    up: "KeyW",
    down: "KeyS",
    jump: "Space",
    jump_alt: "KeyN",
    jump_alt2: "",
    boost: "Comma",
    boost_alt: "Period",
    lock: "KeyL",
    view: "KeyE",
    main_shot: "KeyJ",
    sub_shot: "KeyO",
    special_shot: "KeyK",
    melee: "KeyI",
    special_melee: "KeyU",
    awaken: "KeyP",
  },
  {
    left: "ArrowLeft",
    right: "ArrowRight",
    up: "ArrowUp",
    down: "ArrowDown",
    jump: "Numpad5",
    boost: "Numpad6",
    lock: "Numpad4",
    view: "Numpad0",
    main_shot: "Numpad1",
    sub_shot: "Numpad7",
    special_shot: "Numpad3",
    melee: "Numpad2",
    special_melee: "Numpad8",
    awaken: "NumpadDecimal",
  },
];
// Extra seats use gamepads by default and can also be bound to spare keys.
for (let i = 2; i < 4; i++)
  defaults.push(Object.fromEntries(Object.keys(names).map(key => [key, ""])));
export function keyLabel(k) {
  if (k === "Comma") return ",";
  if (k === "Period") return ".";
  if (k === "Semicolon") return ";";
  if (k === "BracketLeft") return "[";
  if (k === "Space") return t("空格");
  return k ? k.replace(/^Key|^Arrow|^Digit/, "").replace("Numpad", "Num ") : t("未绑定");
}
export function padFor(slot, count, pads) {
  const first = count === 4 && pads.length <= 2 ? 2 : Math.max(0, count - pads.length);
  return pads[slot - first];
}
const jumpBindings = ["jump", "jump_alt", "jump_alt2"];
const sharedButtons = [jumpBindings, ["boost", "boost_alt"]];
const aliases = {jump_alt: "jump", jump_alt2: "jump", boost_alt: "boost"};
const padActions = Object.keys(padDefaults).filter(action => !["left","right","up","down"].includes(action));
export class Controls {
  constructor(settings) {
    this.settings = settings;
    this.resetPads();
    this.clear();
  }
  resetPads() {
    this.padSeats = new Map();
  }
  gamepadFor(slot,count,pads) {
    const connected = pads.map((pad,i) => pad.index ?? i);
    for (const id of this.padSeats.keys())
      if (!connected.includes(id)) this.padSeats.delete(id);
    const priority = count === 4 ? [2,3,1,0] : count === 2 ? [1,0] : [0];
    const occupied = new Set(this.padSeats.values());
    for (const [i,id] of connected.entries()) {
      if (this.padSeats.has(id)) continue;
      const preferred = priority.find(seat => padFor(seat,count,pads) === pads[i]);
      const seat = preferred !== undefined && !occupied.has(preferred)
        ? preferred : priority.find(seat => !occupied.has(seat));
      if (seat !== undefined) { this.padSeats.set(id,seat); occupied.add(seat); }
    }
    return pads[connected.findIndex(id=>this.padSeats.get(id)===slot)];
  }
  clear(keepMain = false) {
    const priorSeats = keepMain ? this.chordSeats : null;
    const firing = keepMain ? this.settings.binds.map(b => b.main_shot).filter(k => this.keys.has(k)) : [];
    this.keys = new Set(firing);
    this.taps = [];
    this.chordDirections = new Map();
    this.lockHeld = [];
    this.releases = new Map();
    this.touch = new Set();
    this.touchOwners = new Map();
    this.touchStick = new TouchStick();
    this.resetStickView?.();
    this.touchPress = [];
    this.touchReleased = 0;
    this.padDirection = Array(4).fill(null);
    this.viewHeld = [];
    this.sampleFrame=0;
    this.chordSeats=this.settings.binds.map((_,slot)=>{
      const buttons=new ChordButtons(), pad=priorSeats?.[slot].pad ?? 0;
      buttons.down=this.keyboardChord(slot)|pad;
      buttons.used=(priorSeats?.[slot].buttons.used ?? 0)&buttons.down;
      return {buttons,changes:[],pad};
    });
  }
  touchDown(action, pointer = action) {
    if (this.touchOwners.has(pointer)) return;
    this.touchOwners.set(pointer,action);
    if (this.touch.has(action)) return;
    this.touch.add(action);
    this.touchPress.push(action);
    if (action==="sub_shot" || action==="special_shot" || action==="special_melee") {
      const down=k=>this.touch.has(k) || this.keys.has(this.settings.binds[0][k]);
      const x=Number(down("right"))-Number(down("left"))+this.touchStick.x;
      const z=Number(down("up"))-Number(down("down"))+this.touchStick.z;
      const n=Math.hypot(x,z);
      if(n) this.chordDirections.set("touch:"+action,[x/n,z/n]);
    }
  }
  touchUp(action, pointer = action) {
    if (this.touchOwners.get(pointer)!==action) return;
    this.touchOwners.delete(pointer);
    if ([...this.touchOwners.values()].includes(action)) return;
    if(this.touch.delete(action) && action==="main_shot") this.touchReleased++;
  }
  keyboardChord(slot) {
    const b=this.settings.binds[slot];
    return Number(this.keys.has(b.main_shot)) | Number(this.keys.has(b.melee))*2 |
      Number(jumpBindings.some(k=>b[k] && this.keys.has(b[k])))*4;
  }
  recordChordKeys(code) {
    if (this.settings.comboChords===false) return;
    for (const [slot,b] of this.settings.binds.entries()) {
      if (![b.main_shot,b.melee,...jumpBindings.map(k=>b[k])].includes(code)) continue;
      const x=Number(this.keys.has(b.right))-Number(this.keys.has(b.left));
      const z=Number(this.keys.has(b.up))-Number(this.keys.has(b.down));
      this.chordSeats[slot].changes.push({mask:this.keyboardChord(slot),x,z});
    }
  }
  down(k) {
    if (!k || this.keys.has(k)) return;
    for (const [slot,b] of this.settings.binds.entries()) {
      if (k !== b.sub_shot && k !== b.special_shot && k !== b.special_melee) continue;
      const x = Number(this.keys.has(b.right)) - Number(this.keys.has(b.left));
      const z = Number(this.keys.has(b.up)) - Number(this.keys.has(b.down));
      const length = Math.hypot(x,z);
      const chordKey = slot + ":" + k;
      if (length) this.chordDirections.set(chordKey,[x/length,z/length]);
      else this.chordDirections.delete(chordKey);
    }
    const binds = this.settings.binds[0];
    const group = sharedButtons.find(buttons => buttons.some(action => binds[action] === k));
    // Changing fingers on one held action is still a single press.
    if (!group?.some(action => this.keys.has(binds[action]))) this.taps.push(k);
    this.keys.add(k);
    this.recordChordKeys(k);
  }
  up(k) {
    if (this.keys.delete(k)) {
      this.releases.set(k,(this.releases.get(k) ?? 0)+1);
      this.recordChordKeys(k);
    }
  }
  endFrame() {
    this.sampleFrame++;
    for (const seat of this.chordSeats) seat.changes.length=0;
    this.taps.length = 0;
    this.touchPress.length=0;
    this.touchStick.taps.length=0;
    this.touchReleased=0;
    this.chordDirections.clear();
    this.releases.clear();
  }
  get(slot, count, camera, frame=this.sampleFrame) {
    const binds = this.settings.binds[slot],
      held = {},
      press = this.taps
        .map((code) => Object.keys(binds).find((k) => binds[k] === code))
        .filter(Boolean)
        .map(k => aliases[k] ?? k);
    for (const [binding, code] of Object.entries(binds)) {
      const action = aliases[binding] ?? binding;
      held[action] ||= this.keys.has(code) || (slot === 0 && this.touch.has(action));
    }
    let x = +held.right - +held.left,
      z = +held.up - +held.down;
    const pads = Array.from(navigator.getGamepads?.() || []).filter(Boolean);
    const pad = this.gamepadFor(slot, count === true ? 2 : count || 1, pads);
    let stick = null, padMask=0, padX=0, padZ=0;
    if (pad) {
      const on = (i) => !!pad.buttons[i]?.pressed;
      const buttons = this.settings.padBinds?.[slot] ?? padDefaults;
      for (const action of padActions) held[action] ||= on(buttons[action]);
      const px = (pad.axes[0] || 0) + Number(on(buttons.right)) - Number(on(buttons.left));
      const pz = -(pad.axes[1] || 0) + Number(on(buttons.up)) - Number(on(buttons.down));
      padMask=Number(on(buttons.main_shot)) | Number(on(buttons.melee))*2 | Number(on(buttons.jump))*4;
      const radius=Math.hypot(px,pz);
      if (radius >= .35) {
        padX=px/radius; padZ=pz/radius;
        x+=padX; z+=padZ;
      }
      if (radius > .55) {
        const angle=Math.atan2(pz,px), previous=this.padDirection[slot];
        const diff=angle-previous*Math.PI/4;
        stick=previous!==null && Math.abs(Math.atan2(Math.sin(diff),Math.cos(diff)))<=34.5*Math.PI/180
          ? previous : (Math.round(angle*4/Math.PI)+8)%8;
      }
      if (stick === 2) held.up = true;
    }
    const magnitude=Math.hypot(x,z);
    if (magnitude >= .35) { x/=magnitude; z/=magnitude; }
    else { x=0; z=0; }
    if (slot===0) {
      x+=this.touchStick.x; z+=this.touchStick.z;
      const limit=Math.max(1,Math.hypot(x,z));
      x/=limit; z/=limit;
      held.up ||= this.touchStick.sector===2 || this.touch.has("shield");
    }
    const forward = camera
      .getWorldDirection(camera.position.clone())
      .setY(0)
      .normalize();
    const tap = (id, x, z) => ({
      id,
      x: -x * forward.z + z * forward.x,
      z: x * forward.x + z * forward.z,
    });
    const directions = {
      left: [-1, 0],
      right: [1, 0],
      up: [0, 1],
      down: [0, -1],
    };
    const touchPress=slot===0 ? this.touchPress : [];
    const directionTaps = [...press,...touchPress]
      .filter((k) => directions[k])
      .map((k) => tap(k, ...directions[k]));
    if (slot===0) for (const edge of this.touchStick.taps) directionTaps.push(tap(edge.id,edge.x,edge.z));
    if (stick !== null && stick !== this.padDirection[slot]) {
      directionTaps.push(tap("pad" + stick, padX, padZ));
    }
    this.padDirection[slot] = stick;
    const switchView = press.includes("view") || (held.view && !this.viewHeld[slot]);
    this.viewHeld[slot] = held.view;
    // Preserve a short weapon chord even if the direction is released before the tick.
    const chordAxis = action => {
      const chord = this.chordDirections.get(slot + ":" + binds[action]) ??
        (slot===0 && this.chordDirections.get("touch:"+action));
      if (!chord) return;
      const {x,z} = tap(action,...chord);
      return {x,z};
    };
    const sample={
      switchView,directionTaps,
      subAxis:chordAxis("sub_shot"),specialShotAxis:chordAxis("special_shot"),specialMeleeAxis:chordAxis("special_melee"),
      held,press,releaseShot:this.releases.has(binds.main_shot),
      x: x * -forward.z + z * forward.x,
      z: x * forward.x + z * forward.z,
    };
    let primaryTaps=this.releases.get(binds.main_shot) ?? 0;
    if (this.settings.comboChords!==false) {
      const seat=this.chordSeats[slot], buttons=seat.buttons;
      const out={press:[],pending:new Map(),releaseShot:false,previous:buttons.prefix};
      const captured=(dx,dz)=>{
        const n=Math.hypot(dx,dz);
        if(n<.35) return {x:0,z:0};
        const {x,z}=tap("",dx/n,dz/n);
        return {x,z};
      };
      for(const change of seat.changes) {
        buttons.sample(change.mask|padMask,frame,captured(change.x+padX,change.z+padZ),out);
      }
      seat.changes.length=0;
      seat.pad=padMask;
      const mask=this.keyboardChord(slot)|padMask;
      buttons.sample(mask,frame,{x:sample.x,z:sample.z},out);
      sample.press=[...press.filter(k=>!chordKeys.includes(k)),...out.press.filter(Boolean)];
      sample.releaseShot=out.releaseShot;
      primaryTaps=out.primaryTaps ?? 0;
      if(out.chord) {
        sample.chord=out.chord;
        if(out.from) sample.chordFrom=out.from;
        if(out.remaining<chordWindow) sample.chordWait=out.remaining;
      }
      if(out.chord===3) sample.subAxis=out.axis;
      if(out.chord===5) sample.specialShotAxis=out.axis;
      if(out.chord===6) sample.specialMeleeAxis=out.axis;
      for(let i=0;i<3;i++) if(buttons.used&(1<<i)) held[chordKeys[i]]=slot===0 && this.touch.has(chordKeys[i]);
    } else {
      const seat=this.chordSeats[slot];
      if ((seat.pad&1) && !(padMask&1) && !held.main_shot) {
        sample.releaseShot=true;
        primaryTaps=Math.max(1,primaryTaps);
      }
      seat.pad=padMask;
    }
    if(touchPress.length) sample.press=[...sample.press,...touchPress];
    if (slot===0 && (this.touch.has("main_shot") || this.touchReleased)) {
      const physicalMain=(this.keyboardChord(slot)|padMask)&1;
      const muted=this.settings.comboChords!==false && (this.chordSeats[slot].buttons.used&1);
      primaryTaps=(this.touch.has("main_shot") ? 0 : primaryTaps)+
        ((!physicalMain || muted) ? this.touchReleased : 0);
      sample.releaseShot=primaryTaps>0;
    }
    if (sample.releaseShot) sample.primaryTaps=Math.min(3,primaryTaps);
    const lockEdge = sample.press.includes("lock") || (held.lock && !this.lockHeld[slot]);
    this.lockHeld[slot] = !!held.lock;
    if (lockEdge) {
      if (!sample.press.includes("lock")) sample.press.push("lock");
      sample.lockView = {x:forward.x,z:forward.z};
    }
    return sample;
  }
}
const oldP1 = {
  jump: "Space", boost: "KeyL", lock: "KeyQ", main_shot: "KeyI",
  sub_shot: "KeyU", melee: "KeyJ", special_melee: "KeyO",
};
const shiftedCombatKeys = {
  lock: "Semicolon", main_shot: "KeyK", sub_shot: "KeyP", special_shot: "KeyL",
  melee: "KeyO", special_melee: "KeyI", awaken: "BracketLeft",
};
function migrateP1(binds, before, after) {
  const p1 = binds[0];
  const moving = new Set(Object.keys(before).filter(action => p1[action] === before[action]));
  const reserved = new Set(binds.flatMap((seat, i) => Object.entries(seat)
    .filter(([action]) => i !== 0 || !moving.has(action)).map(([, code]) => code)));
  // A custom binding can block a chain: if comma belongs to P2, boost keeps L.
  let blocked;
  do {
    blocked = false;
    for (const action of moving) {
      if (!reserved.has(after[action])) continue;
      reserved.add(p1[action]);
      moving.delete(action);
      blocked = true;
    }
  } while (blocked);
  for (const action of moving) p1[action] = after[action];
}
const base = () => ({
  bindingVersion: 6,
  padBindingVersion: 2,
  binds: defaults.map((m) => ({ ...m })),
  padBinds: defaults.map(() => padBindings()),
  master: 0.8,
  music: 0.40,
  sfx: 0.75,
  dialogue: .9,
  announcer: .85,
  actionCamera: true,
  comboChords: true,
  motionStyle: "steady",
  battleBgm: "auto",
  quality: 1,
  difficulty: 1,
});
export function preferences() {
  const s = base();
  try {
    const raw = JSON.parse(
      localStorage.getItem("anime-fighters-web.1") || "{}",
    );
    if (typeof raw.language === "string") s.language = raw.language;
    const version = Array.isArray(raw.binds) ? raw.bindingVersion ?? 1 : s.bindingVersion;
    s.padBinds = s.padBinds.map((_, i) => padBindings(raw.padBinds?.[i], (raw.padBindingVersion ?? 1) < 2));
    const p1 = s.binds[0];
    const available = code => !s.binds.some(seat => Object.values(seat).includes(code));
    if (version === 5) Object.assign(p1, {jump_alt: "Comma", jump_alt2: "KeyN", boost: "KeyM"});
    if (version < 5) Object.assign(p1, {jump: "KeyM", jump_alt: "Space", jump_alt2: "Comma", boost: "Period", boost_alt: ""});
    if (version === 4) Object.assign(p1, shiftedCombatKeys, {jump: "Comma", jump_alt2: ""});
    if (version < 3) Object.assign(p1, {jump_alt2: "", boost: "Comma"});
    if (version < 2) Object.assign(p1, oldP1);
    for (const key of ["master", "music", "sfx", "dialogue", "announcer", "quality", "difficulty"])
      if (Number.isFinite(raw[key])) s[key] = raw[key];
    s.quality = [0.75,1,1.3].includes(s.quality) ? s.quality : 1;
    if (["steady","light","arcade"].includes(raw.motionStyle)) s.motionStyle = raw.motionStyle;
    if (typeof raw.comboChords === "boolean") s.comboChords=raw.comboChords;
    if (typeof raw.actionCamera === "boolean") s.actionCamera = raw.actionCamera;
    if (typeof raw.battleBgm === "string") s.battleBgm = raw.battleBgm;
    for (let i = 0; i < defaults.length; i++)
      for (const k of Object.keys(defaults[i]))
        if (typeof raw.binds?.[i]?.[k] === "string")
          s.binds[i][k] = raw.binds[i][k];
    // Old profiles may already use the new camera shortcut for a combat action.
    for (const [i, binds] of s.binds.entries()) {
      if (raw.binds?.[i]?.view !== undefined || !binds.view) continue;
      if (s.binds.some((side,j) => Object.entries(side).some(([action,key]) =>
          (j !== i || action !== "view") && key === binds.view))) binds.view = "";
    }
    if (version < 2) migrateP1(s.binds, oldP1, {...defaults[0], jump: "KeyM", boost: "Comma"});
    if (version < 3 && p1.boost === "Comma" && available("Period")) {
      p1.boost = "Period";
    }
    if (version < 6) {
      if (version === 4) migrateP1(s.binds, shiftedCombatKeys, defaults[0]);
      // Keep custom jump keys in order, promoting Space for either former default layout.
      const jumps = jumpBindings.map(action => p1[action]).filter(key => key && key !== "KeyM" && key !== "Comma");
      for (const action of jumpBindings) p1[action] = "";
      const unique = [...new Set(jumps.filter(available))];
      if (["KeyM", "Comma", "Space"].includes(raw.binds[0]?.jump ?? "KeyM") && unique.includes("Space")) {
        unique.splice(unique.indexOf("Space"), 1);
        unique.unshift("Space");
      }
      if (version < 5) {
        for (const key of ["Space", "KeyN"]) {
          if (unique.length < jumpBindings.length && !unique.includes(key) && available(key)) unique.push(key);
        }
      }
      jumpBindings.forEach((action, i) => { p1[action] = unique[i] ?? ""; });
      const boosts = [p1.boost, p1.boost_alt].filter(key => key && key !== "KeyM");
      if (available("Comma")) {
        if (boosts.length < 2) {
          if (p1.boost === "KeyM" || p1.boost === "Period") boosts.unshift("Comma");
          else boosts.push("Comma");
        } else if (p1.boost_alt === "Period") {
          boosts[1] = "Comma";
        }
      }
      [p1.boost = "", p1.boost_alt = ""] = boosts;
      save(s);
    }
  } catch {}
  return s;
}
export function save(s) {
  try {
    localStorage.setItem("anime-fighters-web.1", JSON.stringify(s));
  } catch {}
}
