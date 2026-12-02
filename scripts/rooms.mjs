import {privacySignal,validAnalyticsId} from "./game-analytics.mjs";
import {chordActions} from "../web/combo-chords.js";
import { randomInt } from "node:crypto";
import {rawOfficialData, officialCatalog} from "./official-packages.mjs";
import { WebSocketServer, WebSocket } from "ws";
import { Match, prepare } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { SORTIE_READY_TICKS } from "../web/combat-pacing.js";
import { MatchRecords, requestPlayer, acceptsGameOrigin } from "./match-records.mjs";
import { arrangeSeats, findGroup, findTimedOutGroup, matchScore, windowAt } from "./matchmaking.mjs";
import { names } from "../web/input.js";
import { frameFormat, packFrames, packInput, unpackInput } from "../web/room-wire.js";

const frameMs = 1000 / 60;
const data = prepare(rawOfficialData,{legacyRoster:false});
const fighters = officialCatalog.packages.flatMap(pkg=>pkg.fighters), stages=officialCatalog.packages.flatMap(pkg=>pkg.stages);
if (!fighters.length || new Set(fighters).size!==fighters.length || fighters.some(id=>!Object.hasOwn(data.roster,id)))
  throw Error("Invalid official PvP roster");
if (!stages.length || new Set(stages).size!==stages.length || stages.some(id=>!Object.hasOwn(rawOfficialData.stages,id)))
  throw Error("Invalid official PvP stages");
const actions = new Set(Object.keys(names).filter(name => name !== "view"));
const pressActions = new Set([...actions,"step","shield"]);
const axes = value => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
function cleanInput(raw) {
  const held = {};
  for (const name of actions) if (raw.held?.[name] === true) held[name] = true;
  const press = Array.isArray(raw.press) ? raw.press.slice(0,16).filter(k => pressActions.has(k)) : [];
  const taps = Array.isArray(raw.directionTaps) ? raw.directionTaps.slice(0,8) : [];
  const directionTaps = taps.filter(t => typeof t?.id === "string" && /^(up|down|left|right|pad[0-7])$/.test(t.id))
    .map(t => ({id:t.id, x:axes(t.x), z:axes(t.z)}));
  const chord = (key, axis) => axis && press.includes(key) ? {x:axes(axis.x),z:axes(axis.z)} : undefined;
  const gesture=Number.isInteger(raw.chord) && raw.chord>=1 && raw.chord<=7 && press.includes(chordActions[raw.chord]) ? raw.chord : 0;
  return {held,press,directionTaps,...(raw.lockView && press.includes("lock") && {lockView:{x:axes(raw.lockView.x),z:axes(raw.lockView.z)}}),...(gesture && {chord:gesture,
    chordFrom:[1,2,3,4,5,6].includes(raw.chordFrom) && raw.chordFrom!==gesture && (raw.chordFrom&gesture)===raw.chordFrom ? raw.chordFrom : undefined,
    chordWait:[0,1].includes(raw.chordWait) ? raw.chordWait : undefined}),subAxis:chord("sub_shot",raw.subAxis),
    specialShotAxis:chord("special_shot",raw.specialShotAxis),
    specialMeleeAxis:chord("special_melee",raw.specialMeleeAxis),
    releaseShot:raw.releaseShot === true,
    ...(raw.releaseShot===true && [1,2,3].includes(raw.primaryTaps) && {primaryTaps:raw.primaryTaps}),
    x:axes(raw.x), z:axes(raw.z)};
}
function sendText(peer, text) {
  if (peer.ws.readyState !== WebSocket.OPEN) return;
  if (peer.ws.bufferedAmount > 256 * 1024) { peer.ws.terminate(); return; }
  peer.ws.send(text);
}
const send = (peer, packet) => sendText(peer, JSON.stringify(packet));
function broadcast(room, packet) {
  const text = JSON.stringify(packet);
  for (const peer of room.seats) if (peer?.ws) sendText(peer, text);
}
function broadcastFrames(room, frames) {
  const first = room.world.inputFrame - frames.length + 1;
  let legacy, compact;
  for (const peer of room.seats) {
    if (peer.cpu) continue;
    const text = peer.compact ? (compact ??= JSON.stringify(packFrames(first, frames))) :
      (legacy ??= JSON.stringify({type:"frames", first, frames}));
    sendText(peer, text);
  }
}
function sendSeat(peer) {
  send(peer, {type:"seat", slot:peer.slot, ...(peer.compact && {frameFormat})});
}
function resultPacket(world, winner) {
  const scorecard = world.scorecard(winner);
  // Already-open clients read remaining HP and COST from these pairs.
  return {type:"result", winner, scorecard, stats:scorecard.map(row => [row.hp, row.cost])};
}
function lobby(room) {
  broadcast(room, {type:"lobby", code:room.code, stage:room.stage,
    seats:room.seats.map(p => p && {fighter:p.fighter, ready:p.ready})});
}
function endRoom(rooms, room, reason) {
  rooms.delete(room.code);
  broadcast(room, {type:"ended", reason});
  for (const p of room.seats) if (p?.ws) { p.room = null; p.ws.close(1000); }
}
function nextInput(peer, now, ready) {
  if (now - peer.lastInput > 2000) peer.input = {};
  const input = peer.input;
  peer.input = {held:input.held, x:input.x, z:input.z};
  // Consume taps during READY. Held controls can start on the first live tick.
  return ready ? {} : input;
}
export function attachRooms(server, records = new MatchRecords(), analytics) {
  const rooms = new Map();
  const queues = new Map([[2,new Set()],[4,new Set()]]);
  const activePlayers = new Map();
  let sequence = 0, nextSearch = 0;
  const epoch = performance.now();
  const tickAt = now => Math.floor((now - epoch) / frameMs);

  function newRoom(count, matched) {
    let code;
    do { code = String(randomInt(100000,1000000)); } while (rooms.has(code));
    const stage = matched ? stages[randomInt(stages.length)] : stages[0];
    const room = {code, seats:Array(count).fill(null), phase:"lobby", stage, matched};
    rooms.set(code,room);
    return room;
  }
  function loadRoom(room,now) {
    room.phase = "loading"; room.deadline = now+120000;
    for (const p of room.seats) { p.loaded = Boolean(p.cpu); p.input = {}; }
    const cpuSlots = room.seats.flatMap((p,i) => p.cpu ? [i] : []);
    broadcast(room,{type:"load",ids:room.seats.map(p=>p.fighter),stage:room.stage,cpuSlots});
  }
  function queueStatus(ticket,now) {
    send(ticket.peer,{type:"queued",count:ticket.count,waitMs:Math.max(0,now-ticket.since),
      window:windowAt(now-ticket.since)/100,record:ticket.record,fighter:ticket.peer.fighter});
  }
  function releaseTicket(peer,reason="cancelled") {
    if (!peer.ticket) return;
    analytics?.ticket(peer.ticket.measure,reason,performance.now()-peer.ticket.since);
    queues.get(peer.ticket.count).delete(peer.ticket);
    activePlayers.delete(peer.player);
    peer.ticket = null;
  }
  function matchQueues(now) {
    for (const [count,queue] of queues) {
      while (queue.size) {
        const waiting = [...queue];
        const group = findGroup(waiting,count,now) ?? findTimedOutGroup(waiting,count,now);
        if (!group) break;
        const room = newRoom(count,true);
        room.seats = arrangeSeats(group,randomInt(2),count).map((ticket,slot) => {
          if (!ticket) return {cpu:new Cpu(), fighter:fighters[randomInt(fighters.length)]};
          queue.delete(ticket);
          const peer = ticket.peer;
          ticket.found=now-ticket.since;
          analytics?.ticket(ticket.measure,"found",ticket.found);
          peer.room = room; peer.slot = slot;
          sendSeat(peer);
          return peer;
        });
        loadRoom(room,now);
      }
      for (const ticket of queue) queueStatus(ticket,now);
    }
  }
  function cancelLoad(room,departed) {
    rooms.delete(room.code);
    const now = performance.now();
    for (const peer of room.seats) {
      if (peer.cpu) continue;
      peer.room = null;
      if (peer.ws.readyState === WebSocket.OPEN && peer !== departed && (departed || peer.loaded)) {
        analytics?.ticket(peer.ticket.measure,"waiting",now-peer.ticket.since);
        queues.get(peer.ticket.count).add(peer.ticket);
        queueStatus(peer.ticket,now);
      } else {
        releaseTicket(peer,"load_failed");
        send(peer,{type:"ended",reason:"战场载入超时，请重新匹配。"});
        peer.ws.close();
      }
    }
  }
  function finishMatch(room,winner,forfeit = null) {
    rooms.delete(room.code);
    analytics?.onlineEnd(room.measure,forfeit===null?"complete":"forfeit",(performance.now()-room.started)/1000,winner);
    let saved = true;
    try { records.finish(room.seats.map(peer=>peer.cpu ? null : peer.player),winner); }
    catch (err) { saved = false; console.error("Match record write failed",err.message); }
    const result = resultPacket(room.world, winner);
    for (const peer of room.seats) {
      if (peer.cpu) continue;
      send(peer,{...result,forfeit,saved,
        record:peer.ticket && (saved ? records.get(peer.player,room.seats.length) : peer.ticket.record)});
      releaseTicket(peer);
      peer.room = null;
      peer.ws.close();
    }
  }
  const sockets = new WebSocketServer({noServer:true, maxPayload:4096, perMessageDeflate:false});
  server.on("upgrade", (req, socket, head) => {
    if (req.url !== "/match" || !acceptsGameOrigin(req) || sockets.clients.size >= 256) { socket.destroy(); return; }
    sockets.handleUpgrade(req, socket, head, ws => sockets.emit("connection", ws, req));
  });
  sockets.on("connection", (ws,req) => {
    const peer = {ws, player:requestPlayer(req), ticket:null, room:null, alive:true, lastInput:0, input:{}, ready:false, loaded:false};
    const timeout = setTimeout(() => { if (!peer.room) ws.close(1000); }, 15000);
    let budget = 180, lastMessage = performance.now();
    ws.on("error", () => ws.terminate());
    ws.on("pong", () => { peer.alive = true; });
    ws.on("message", bytes => {
      const now = performance.now();
      budget = Math.min(180, budget + (now-lastMessage)*.12) - 1;
      lastMessage = now;
      if (budget < 0) { ws.close(1008); return; }
      let msg;
      try { msg = JSON.parse(bytes); } catch { ws.close(1007); return; }
      let room = peer.room;
      if (peer.compact && room?.phase === "fight" && (msg === 0 || Array.isArray(msg))) {
        msg = {type:"input", input:unpackInput(msg)};
      }
      if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
      if (msg.type==="analyticsOff") {
        analytics?.withdraw(peer.ticket?.measure,room?.measure,peer.slot);
        peer.analyticsVisitor=null;
        peer.analyticsBlocked=true;
        return;
      }
      if (!room) {
        if (peer.ticket) return;
        if (msg.catalogRevision !== officialCatalog.revision) {
          send(peer,{type:"ended",reason:"官方内容包版本已变更，请刷新游戏。"}); ws.close(1000); return;
        }
        peer.compact = msg.frameFormat === frameFormat;
        peer.analyticsVisitor=!peer.analyticsBlocked && !privacySignal(req) && validAnalyticsId(msg.analyticsVisitor) ? msg.analyticsVisitor : null;
        if (msg.type==="queue" && !fighters.includes(msg.fighter)) {
          send(peer,{type:"ended",reason:"该角色不在官方名单中。"}); ws.close(1000); return;
        }
        if (msg.type === "queue" && queues.has(msg.count)) {
          if (!peer.player || activePlayers.has(peer.player)) {
            send(peer,{type:"ended",reason:peer.player ? "你已经在另一个页面匹配或对战。" : "需要允许本站 Cookie 才能保存匹配战绩。"});
            ws.close(); return;
          }
          clearTimeout(timeout);
          const record = records.get(peer.player,msg.count);
          peer.fighter = msg.fighter;
          peer.ticket = {peer,count:msg.count,since:now,order:sequence++,record,score:matchScore(record)};
          peer.ticket.measure=analytics?.enterQueue(peer.analyticsVisitor,msg.count,msg.fighter);
          activePlayers.set(peer.player,peer);
          queues.get(msg.count).add(peer.ticket);
          queueStatus(peer.ticket,now);
          return;
        }
        if (msg.type === "create" && [2,4].includes(msg.count)) room = newRoom(msg.count,false);
        else if (msg.type === "join") room = rooms.get(msg.code);
        if (!room || room.matched || room.phase !== "lobby" || !room.seats.includes(null)) {
          send(peer,{type:"ended",reason:"房间不存在、已满或已开战。请核对房间号。"});
          ws.close(1000); return;
        }
        clearTimeout(timeout);
        peer.room = room;
        peer.slot = room.seats.indexOf(null);
        peer.fighter = fighters[peer.slot % fighters.length];
        room.seats[peer.slot] = peer;
        sendSeat(peer);
        lobby(room); return;
      }
      if (room.phase === "lobby") {
        if (msg.type === "pick") {
          if (!fighters.includes(msg.fighter)) {send(peer,{type:"error",reason:"该角色不在官方名单中。"});return;}
          peer.fighter = msg.fighter; peer.ready = false;
        } else if (msg.type === "stage" && peer.slot === 0) {
          if (!stages.includes(msg.stage)) {send(peer,{type:"error",reason:"该地图不在官方名单中。"});return;}
          room.stage = msg.stage;
          for (const p of room.seats) if (p) p.ready = false;
        } else if (msg.type === "ready") peer.ready = msg.ready === true;
        else return;
        lobby(room);
        if (room.seats.every(p => p?.ready)) loadRoom(room,now);
      } else if (room.phase === "loading" && msg.type === "loaded") {
        peer.loaded = true;
        if (room.seats.every(p => p.loaded)) {
          const stage = data.stages[room.stage];
          room.world = new Match(data,room.seats.map(p => p.fighter),stage);
          room.started=now;
          room.measure=analytics?.onlineStart(room);
          for (const p of room.seats) if (p.ticket) analytics?.ticket(p.ticket.measure,"started",p.ticket.found,room.measure);
          room.phase = "fight"; room.nextTick = tickAt(now) + 1;
          broadcast(room,{type:"start"});
        }
      } else if (room.phase === "fight" && msg.type === "input" && msg.input && typeof msg.input === "object") {
        const input = cleanInput(msg.input);
        if (!input.press.includes("sub_shot")) input.subAxis = peer.input.subAxis;
        if (!input.press.includes("lock") && peer.input.lockView) input.lockView=peer.input.lockView;
        if (!input.press.includes("special_shot")) input.specialShotAxis = peer.input.specialShotAxis;
        if (!input.press.includes("special_melee")) input.specialMeleeAxis = peer.input.specialMeleeAxis;
        // Several packets can arrive in one server frame. Keep every brief button edge once.
        let previous=peer.input.press || [];
        if (input.chordFrom && peer.input.chord===input.chordFrom) {
          const index=previous.lastIndexOf(chordActions[input.chordFrom]);
          if (index>=0) previous=previous.toSpliced(index,1);
          input.chordFrom=peer.input.chordFrom;
        } else if (!input.chord && peer.input.chord) {
          input.chord=peer.input.chord;
          input.chordFrom=peer.input.chordFrom;
          input.chordWait=peer.input.chordWait;
        }
        input.press = [...previous, ...input.press].slice(-16);
        if (!input.press.includes("sub_shot")) delete input.subAxis;
        if (!input.press.includes("special_shot")) delete input.specialShotAxis;
        if (!input.press.includes("special_melee")) delete input.specialMeleeAxis;
        input.directionTaps = [...(peer.input.directionTaps || []), ...input.directionTaps].slice(-8);
        if (peer.input.primaryTaps || input.primaryTaps)
          input.primaryTaps=Math.min(3,(peer.input.primaryTaps ?? Number(!!peer.input.releaseShot))+
            (input.primaryTaps ?? Number(input.releaseShot)));
        input.releaseShot ||= !!peer.input.releaseShot;
        peer.input = input; peer.lastInput = now;
      }
    });
    ws.on("close", () => {
      clearTimeout(timeout);
      const room = peer.room;
      if (!room) { releaseTicket(peer); return; }
      if (room.matched) {
        if (room.phase === "fight") finishMatch(room,1-peer.slot%2,peer.slot);
        else cancelLoad(room,peer);
        return;
      }
      if (room.phase==="fight") analytics?.onlineEnd(room.measure,"left",(performance.now()-room.started)/1000);
      room.seats[peer.slot] = null;
      if (peer.slot === 0 || room.phase !== "lobby") endRoom(rooms,room,`P${peer.slot+1} 已离开，房间已关闭。`);
      else lobby(room);
    });
    ws.peer = peer;
  });
  // A 16 ms interval misses some 16.67 ms deadlines and then waits a full
  // extra interval. Wake at the next absolute frame boundary instead.
  let timer;
  function tickRooms() {
    const now = performance.now();
    const due = tickAt(now);
    if (now >= nextSearch) { matchQueues(now); nextSearch = now+1000; }
    for (const room of rooms.values()) {
      if (room.phase === "loading" && now > room.deadline) {
        if (room.matched) cancelLoad(room,null);
        else endRoom(rooms,room,"等待载入超时，请重新建房。");
        continue;
      }
      if (room.phase !== "fight") continue;
      const frames = [];
      while (due >= room.nextTick && frames.length < 6 && room.world.result === null) {
        const ready = room.world.frame < SORTIE_READY_TICKS;
        const inputs = room.seats.map((p,slot) => {
          if (!p.cpu) return nextInput(p,now,ready);
          // Apply simultaneous held edges in the same order as the compact clients.
          return ready ? {} : unpackInput(packInput(p.cpu.sample(room.world,room.world.f[slot])));
        });
        room.world.tick(inputs); frames.push(inputs);
        room.nextTick++;
      }
      if (frames.length) broadcastFrames(room,frames);
      if (room.world.result !== null) {
        if (room.matched) { finishMatch(room,room.world.result); continue; }
        analytics?.onlineEnd(room.measure,"complete",(now-room.started)/1000,room.world.result);
        broadcast(room,resultPacket(room.world, room.world.result));
        room.world = null; room.phase = "lobby";
        for (const p of room.seats) p.ready = false;
        lobby(room);
      }
    }
    const delay = epoch + (due + 1) * frameMs - performance.now();
    timer = setTimeout(tickRooms, Math.max(1, Math.ceil(delay))).unref();
  }
  tickRooms();
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.peer.alive) { ws.terminate(); continue; }
      ws.peer.alive = false; ws.ping();
    }
  },15000).unref();
  server.once("close", () => { clearTimeout(timer); clearInterval(heartbeat); sockets.close(); records.close(); });
}
