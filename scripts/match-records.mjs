import { createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const empty = () => ({wins:0, losses:0, draws:0});
const cookieName = "af_match_player";
function credential(req) {
  return req.headers.cookie?.split(";").map(c=>c.trim())
    .find(c=>c.startsWith(cookieName+"="))?.slice(cookieName.length+1);
}
const valid = token => typeof token === "string" && /^[0-9a-f]{64}$/.test(token);
const playerId = token => createHash("sha256").update(token).digest("hex");
export function requestPlayer(req) {
  const token = credential(req);
  return valid(token) ? playerId(token) : null;
}

export function acceptsGameOrigin(req) {
  const origin = req.headers.origin;
  return !origin || origin === "https://"+req.headers.host || origin === "http://"+req.headers.host ||
    origin === process.env.MATCH_FRONTEND_ORIGIN;
}

export function serveProfile(req,res,records) {
  if (req.method !== "POST") { res.writeHead(405,{Allow:"POST"}).end(); return; }
  const origin = req.headers.origin;
  if (!acceptsGameOrigin(req)) {
    res.writeHead(403).end(); return;
  }
  const saved = credential(req);
  const token = valid(saved) ? saved : randomBytes(32).toString("hex");
  const secure = req.socket.encrypted || req.headers["x-forwarded-proto"] === "https";
  if (origin && origin === process.env.MATCH_FRONTEND_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  res.writeHead(200, {
    "Content-Type":"application/json", "Cache-Control":"no-store",
    "Set-Cookie":cookieName+"="+token+"; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax"+(secure?"; Secure":""),
  });
  const id = playerId(token);
  res.end(JSON.stringify({2:records.get(id,2),4:records.get(id,4)}));
}

export class MatchRecords {
  constructor(file = ":memory:") {
    this.db = new DatabaseSync(file);
    this.db.exec(`CREATE TABLE IF NOT EXISTS records (
      player TEXT NOT NULL, seats INTEGER NOT NULL,
      wins INTEGER NOT NULL, losses INTEGER NOT NULL, draws INTEGER NOT NULL,
      PRIMARY KEY(player,seats))`);
    this.read = this.db.prepare("SELECT wins,losses,draws FROM records WHERE player=? AND seats=?");
    this.add = this.db.prepare(`INSERT INTO records VALUES(?,?,?,?,?)
      ON CONFLICT(player,seats) DO UPDATE SET wins=wins+excluded.wins,
      losses=losses+excluded.losses, draws=draws+excluded.draws`);
  }
  get(id,count) { return this.read.get(id,count) || empty(); }
  finish(ids,winner) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      ids.forEach((id,i) => {
        if (id === null) return; // CPU seat; keep the original slot for team scoring.
        this.add.run(id,ids.length, Number(winner === i%2), Number(winner >= 0 && winner !== i%2), Number(winner === -1));
      });
      this.db.exec("COMMIT");
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
  close() { this.db.close(); }
}
