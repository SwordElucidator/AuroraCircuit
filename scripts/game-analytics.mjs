import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";

const day = 86400000;
export const validAnalyticsId = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
export const privacySignal = req => req.headers.dnt === "1" || req.headers["sec-gpc"] === "1";

export class GameAnalytics {
  constructor(path, catalog, clock = Date.now) {
    this.db = new DatabaseSync(path);
    this.clock = clock;
    this.fighters = new Set(catalog.packages.flatMap(p => p.fighters));
    this.stages = new Set(catalog.packages.flatMap(p => p.stages));
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, visitor TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY, mode TEXT NOT NULL, at INTEGER NOT NULL, seats INTEGER NOT NULL,
        stage TEXT NOT NULL, difficulty INTEGER, fighters TEXT NOT NULL, visitors TEXT NOT NULL,
        seconds INTEGER NOT NULL, status TEXT NOT NULL, winner INTEGER);
      CREATE TABLE IF NOT EXISTS tickets (
        id TEXT PRIMARY KEY, visitor TEXT NOT NULL, at INTEGER NOT NULL, seats INTEGER NOT NULL,
        fighter TEXT NOT NULL, status TEXT NOT NULL, wait INTEGER, game TEXT);
      CREATE INDEX IF NOT EXISTS visits_at ON visits(at);
      CREATE INDEX IF NOT EXISTS games_at ON games(at);
      CREATE INDEX IF NOT EXISTS tickets_at ON tickets(at);`);
    this.visit = this.db.prepare("INSERT OR IGNORE INTO visits VALUES(?,?,?)");
    this.visitReceipt = this.db.prepare("SELECT 1 FROM visits WHERE id=? AND visitor=?");
    this.saveGame = this.db.prepare(`INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET seconds=max(games.seconds,excluded.seconds),status=excluded.status,winner=excluded.winner
      WHERE games.mode=excluded.mode AND games.visitors=excluded.visitors AND games.fighters=excluded.fighters
        AND games.stage=excluded.stage AND games.difficulty IS excluded.difficulty AND games.status='active'`);
    this.queue = this.db.prepare("INSERT INTO tickets VALUES(?,?,?,?,?,'waiting',NULL,NULL)");
    this.changeTicket = this.db.prepare("UPDATE tickets SET status=?,wait=?,game=? WHERE id=? AND status IN ('waiting','found')");
    this.finish = this.db.prepare("UPDATE games SET status=?,seconds=?,winner=? WHERE id=? AND status='active'");
    this.prune();
    this.timer = setInterval(() => this.safe(() => this.prune()), day).unref();
  }
  safe(fn) {
    try { return fn(); }
    catch { if (!this.lastError || Date.now()-this.lastError>60000) { this.lastError=Date.now(); console.error("Game analytics storage unavailable"); } }
  }
  prune() {
    for (const table of ['visits','games','tickets'])
      this.db.prepare("DELETE FROM "+table+" WHERE at < ?").run(this.clock()-90*day);
  }
  hasVisit(id,visitor) { return Boolean(this.visitReceipt.get(id,visitor)); }
  ingest(e) {
    if (!e || !validAnalyticsId(e.id) || !validAnalyticsId(e.visitor)) return false;
    if (e.type === "visit") { this.visit.run(e.id,e.visitor,this.clock()); return true; }
    if (e.type !== "game" || !['solo','local'].includes(e.mode) || !Array.isArray(e.fighters) ||
        ![2,4].includes(e.fighters.length) || !e.fighters.every(f=>this.fighters.has(f) || f==='custom') ||
        !(this.stages.has(e.stage) || e.stage==='custom') || !Number.isInteger(e.seconds) || e.seconds<0 || e.seconds>3600 ||
        !['active','complete','left'].includes(e.status) ||
        (e.status==='complete' ? ![-1,0,1].includes(e.winner) : e.winner !== null) ||
        (e.mode==='solo' ? ![0,1,2,3,4].includes(e.difficulty) : e.difficulty!==null)) return false;
    this.saveGame.run(e.id,e.mode,this.clock(),e.fighters.length,e.stage,e.difficulty,JSON.stringify(e.fighters),
      JSON.stringify([e.visitor]),e.seconds,e.status,e.winner);
    return true;
  }
  enterQueue(visitor,count,fighter,id=randomUUID()) {
    if (!validAnalyticsId(visitor)) return;
    return this.safe(()=>{ this.queue.run(id,visitor,this.clock(),count,fighter); return id; });
  }
  ticket(id,status,wait,game=null) {
    if (id) this.safe(()=>this.changeTicket.run(status,Math.max(0,Math.round(wait/1000)),game,id));
  }
  onlineStart(room,id=randomUUID()) {
    if (!room.seats.some(p=>p.analyticsVisitor)) return;
    return this.safe(()=>{
      const people=room.seats.map(p=>p.analyticsVisitor || null);
      this.saveGame.run(id,room.matched?'match':'friend',this.clock(),people.length,room.stage,null,
        JSON.stringify(room.seats.map(p=>p.analyticsVisitor ? p.fighter : null)),JSON.stringify(people),0,'active',null);
      return id;
    });
  }
  withdraw(ticket,game,slot) {
    this.safe(()=>{
      if (ticket) this.db.prepare("DELETE FROM tickets WHERE id=?").run(ticket);
      if (!game) return;
      const row=this.db.prepare("SELECT visitors,fighters FROM games WHERE id=? AND status='active'").get(game);
      if (!row) return;
      const people=JSON.parse(row.visitors), fighters=JSON.parse(row.fighters);
      people[slot]=null; fighters[slot]=null;
      if (people.some(Boolean)) this.db.prepare("UPDATE games SET visitors=?,fighters=? WHERE id=?").run(JSON.stringify(people),JSON.stringify(fighters),game);
      else this.db.prepare("DELETE FROM games WHERE id=?").run(game);
    });
  }
  onlineEnd(id,status,seconds,winner=null) {
    if (id) this.safe(()=>this.finish.run(status,Math.max(0,Math.round(seconds)),winner,id));
  }
  close() { clearInterval(this.timer); this.db.close(); }
}

// Only fixed game dimensions reach storage. A global budget bounds writes without keeping IP addresses.
export function analyticsEndpoint(store,clock=Date.now) {
  let budget=600, last=clock(), inflight=0;
  return async (req,res,{allowReceipt=false}={})=>{
    res.setHeader("Cache-Control","no-store");
    const read = allowReceipt && req.method === "GET";
    if (!read && req.method!=="POST") { res.writeHead(405,{Allow:allowReceipt ? "GET, POST" : "POST"}).end(); return; }
    const origin=req.headers.origin;
    if ((!origin && !read) || (origin && origin!=="https://"+req.headers.host && origin!=="http://"+req.headers.host)) { res.writeHead(403).end(); return; }
    if (privacySignal(req)) { res.writeHead(204).end(); return; }
    if (!read && req.headers['content-type']?.split(';')[0]!=='application/json') { res.writeHead(415).end(); return; }
    const now=clock();
    budget=Math.min(600,budget+Math.max(0,now-last)*.02); last=now;
    if (budget<1 || inflight>=32) { res.writeHead(429).end(); return; }
    if (Number(req.headers['content-length'])>2048) { res.writeHead(413).end(); return; }
    budget--; inflight++;
    try {
      if (read) {
        const id=req.headers["x-visit-id"], visitor=req.headers["x-visitor-id"];
        if (!validAnalyticsId(id) || !validAnalyticsId(visitor)) { res.writeHead(400).end(); return; }
        const found=await store?.hasVisit(id,visitor);
        if (found!==true) { res.writeHead(found===false ? 404 : 503).end(); return; }
        res.writeHead(200,{"Content-Type":"application/json"}).end('{"received":true}');
        return;
      }
      const bytes=[]; let size=0;
      for await (const chunk of req) {
        size+=chunk.length;
        if (size>2048) { res.writeHead(413).end(); return; }
        bytes.push(chunk);
      }
      let event;
      try { event=JSON.parse(Buffer.concat(bytes).toString()); } catch { res.writeHead(400).end(); return; }
      const saved=await store?.ingest(event);
      res.writeHead(saved===undefined ? 503 : saved ? 204 : 400).end();
    } catch { if (!res.headersSent) res.writeHead(503).end(); }
    finally { inflight--; }
  };
}
