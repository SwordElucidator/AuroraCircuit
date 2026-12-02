import { t, fighterName } from "./i18n.js";
import { frameFormat, networkAxis, packInput, unpackFrames } from "./room-wire.js";
import { resolveFighter } from "./fighter-selection.js";

function roomReason(reason) {
  const player = /^(P[1-4]) 已离开，房间已关闭。$/.exec(reason);
  return player ? t("{0} 已离开，房间已关闭。", player[1]) : t(reason);
}

function roomEndpoint(path) {
  const origin = document.querySelector('meta[name="match-server-origin"]')?.content || location.origin;
  return new URL(path, origin);
}

export async function fetchOfficialCatalog(local) {
  let res;
  try { res=await fetch(roomEndpoint("/api/official-packages"),{cache:"no-store",signal:AbortSignal.timeout(10000)}); }
  catch { throw Error("读取官方内容包失败"); }
  if (!res.ok) throw Error("读取官方内容包失败");
  const catalog=await res.json();
  const known=new Map(local?.packages.map(p=>[p.id,p]));
  const seen=new Set();
  if (!catalog.revision || !Array.isArray(catalog.packages) || !catalog.packages.length ||
      catalog.packages.some(p=>{
        const installed=known.get(p.id);
        if (!installed || seen.has(p.id) || installed.digest!==p.digest || installed.version!==p.version ||
            JSON.stringify(installed.fighters)!==JSON.stringify(p.fighters) ||
            !Array.isArray(p.stages) || JSON.stringify(installed.stages)!==JSON.stringify(p.stages)) return true;
        seen.add(p.id); return false;
      })) throw Error("官方内容包版本已变更，请刷新游戏。");
  if (!catalog.packages.some(p=>p.fighters.length) || !catalog.packages.some(p=>p.stages.length))
    throw Error("官方内容包版本已变更，请刷新游戏。");
  return catalog;
}
export async function matchProfile() {
  async function load() {
    const response = await fetch(roomEndpoint("/api/match-profile"),{method:"POST",credentials:"include",signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw new Error(t("无法读取匹配战绩"));
    return response.json();
  }
  // Serialize first-time cookie issuance when multiple same-origin tabs open together.
  return navigator.locks ? navigator.locks.request("af-match-profile",load) : load();
}
export function recordLabel({wins,losses,draws}) {
  const decisive = wins+losses;
  if (!decisive && !draws) return t("暂无战绩");
  const rate = decisive ? Math.round(100*wins/decisive)+"%" : "—";
  return t("胜率 {0} · {1} 胜 {2} 负 {3} 平", rate, wins, losses, draws);
}

// One socket owns one seat. Closing the UI invalidates all callbacks from it.
export class RoomClient {
  constructor(request, receive, disconnected, analyticsIdentity) {
    this.slot = 0;
    this.matchCount = request.type === "queue" ? request.count : 0;
    this.lastSent = -Infinity;
    const endpoint = roomEndpoint("/match");
    endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
    this.socket = new WebSocket(endpoint);
    const ws = this.socket;
    ws.onopen = () => {
      const visitor=analyticsIdentity?.();
      this.send({...request,frameFormat,...(visitor && {analyticsVisitor:visitor})});
    };
    ws.onmessage = ({data}) => {
      const packet = JSON.parse(data);
      const msg = Array.isArray(packet) ? unpackFrames(packet) : packet;
      clearTimeout(this.timeout);
      if (msg.type === "seat") {
        this.slot = msg.slot;
        this.compact = msg.frameFormat === frameFormat;
      }
      else if (msg.type === "lobby") this.lobby = msg;
      if (msg.type === "ended") disconnected(roomReason(msg.reason));
      else receive(msg);
    };
    ws.onclose = () => disconnected(t("与房间服务器的连接已断开，请重新进入。"));
    this.timeout = setTimeout(() => {
      disconnected(t("房间服务器未响应，请检查地址后重试。"));
    },12000);
  }
  send(msg) {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(msg));
  }
  controls(sample) {
    const held = Object.fromEntries(Object.entries(sample.held || {}).filter(([k,v]) => k !== "view" && v));
    const input = {x:this.compact ? networkAxis(sample.x) : sample.x || 0,
      z:this.compact ? networkAxis(sample.z) : sample.z || 0, held};
    const stable = JSON.stringify(input);
    if (sample.chord) {
      input.chord=sample.chord;
      if(sample.chordFrom) input.chordFrom=sample.chordFrom;
      if(sample.chordWait!==undefined) input.chordWait=sample.chordWait;
    }
    input.press = (sample.press || []).filter(k => k !== "view");
    if (sample.lockView) input.lockView = sample.lockView;
    if (sample.subAxis) input.subAxis = sample.subAxis;
    if (sample.specialShotAxis) input.specialShotAxis = sample.specialShotAxis;
    if (sample.specialMeleeAxis) input.specialMeleeAxis = sample.specialMeleeAxis;
    input.directionTaps = sample.directionTaps || [];
    input.releaseShot = !!sample.releaseShot;
    if (input.releaseShot && sample.primaryTaps) input.primaryTaps=sample.primaryTaps;
    const now = performance.now();
    if (stable === this.lastState && !input.press.length && !input.releaseShot &&
        !input.directionTaps.length && now-this.lastSent < 750) return;
    // High-refresh screens can change their camera-relative stick vector every draw.
    if (now-this.lastSent < 1000/60 && !input.press.length && !input.directionTaps.length &&
        !input.releaseShot && this.lastHeld === JSON.stringify(held)) return;
    this.send(this.compact ? packInput(input) : {type:"input",input});
    this.lastState = stable; this.lastHeld = JSON.stringify(held); this.lastSent = now;
  }
  close() {
    clearTimeout(this.timeout);
    this.socket.onopen = this.socket.onmessage = this.socket.onclose = null;
    this.socket.close();
  }
}

export function lobbyContents(page, net, data, button, leave, randomPicks) {
  const room = net.lobby, self = room.seats[net.slot], team = room.seats.length === 4;
  const section = document.createElement("section");
  section.className = "room-panel";
  section.innerHTML = `<div class="room-code"><div><small>${t("房间号")}</small><strong></strong></div><button class="minor">${t("复制邀请链接")}</button></div><div class="room-seats"></div><div class="room-options"></div>`;
  page.append(section);
  section.querySelector("strong").textContent = room.code;
  const copy = section.querySelector("button");
  copy.onclick = async () => {
    const url = new URL(location.href); url.searchParams.set("room",room.code);
    try { await navigator.clipboard.writeText(url.href); copy.textContent = t("已复制"); }
    catch { window.prompt(t("复制邀请链接"),url.href); }
  };
  room.seats.forEach((seat,i) => {
    const row = document.createElement("div"); row.className = "room-seat";
    row.dataset.team = i%2;
    for (const text of [`P${i+1}${team ? (i%2 ? t(" · 红队") : t(" · 蓝队")) : ""}`,
      seat ? fighterName(seat.fighter) : t("等待加入"),
      seat ? [i === net.slot ? t("你") : "", i === 0 ? t("房主") : "", seat.ready ? t("已准备") : t("选人中")].filter(Boolean).join(" · ") : ""]) {
      const label = document.createElement("span"); label.textContent = text; row.append(label);
    }
    section.querySelector(".room-seats").append(row);
  });
  function select(label, items, selected, changed, disabled) {
    const l = document.createElement("label"); l.textContent = label;
    const control = document.createElement("select"); control.setAttribute("aria-label",label);
    for (const [id,name] of items) control.add(new Option(name,id));
    control.value = selected; control.disabled = disabled;
    control.onchange = () => changed(control.value);
    l.append(control); section.querySelector(".room-options").append(l);
    return control;
  }
  const fighters = Object.keys(data.roster).map(id=>[id,fighterName(id)]);
  for (const [id,pick] of randomPicks) fighters.push([id,t(pick.label)]);
  const picker = select(t("我的角色"),fighters,net.randomChoice ?? self.fighter,choice=>{
    net.randomChoice = randomPicks.has(choice) ? choice : null;
    if (!net.randomChoice) net.send({type:"pick",fighter:choice});
  },self.ready);
  picker.dataset.fighterPicker = "";
  select(t("战场"),Object.entries(data.stages).map(([id,s])=>[id,t(s.name)]),room.stage,
    stage=>net.send({type:"stage",stage}),net.slot !== 0 || self.ready);
  const actions = document.createElement("div"); actions.className = "menu-list";
  actions.append(button(self.ready ? t("取消准备") : t("准备出击"),()=>{
    if (!self.ready && net.randomChoice) {
      net.send({type:"pick",fighter:resolveFighter(net.randomChoice,randomPicks)});
      net.randomChoice = null;
    }
    net.send({type:"ready",ready:!self.ready});
  }),
    button(t("离开房间"),leave));
  section.append(actions);
  actions.firstChild.focus({preventScroll:true});
}
