// Keep disk writes, retention and WAL checkpoints off the 60 Hz room thread.
import {Worker, isMainThread, parentPort, workerData} from "node:worker_threads";
import {randomUUID} from "node:crypto";
import {GameAnalytics, validAnalyticsId} from "./game-analytics.mjs";

export class AnalyticsWriter {
  constructor(path,catalog) {
    this.pending=new Map();
    this.sequence=0;
    this.worker=new Worker(new URL(import.meta.url),{workerData:{path,catalog}});
    this.worker.on("message",({seq,value})=>{
      this.pending.get(seq)?.(value);
      this.pending.delete(seq);
    });
    this.worker.on("error",()=>console.error("Game analytics worker unavailable"));
    this.worker.on("exit",()=>{
      this.closed=true;
      for (const done of this.pending.values()) done(undefined);
      this.pending.clear();
    });
    this.worker.unref();
  }
  post(method,args) {
    if (this.closed || this.pending.size>=1024) return;
    const seq=++this.sequence;
    return new Promise(resolve=>{
      this.pending.set(seq,resolve);
      try { this.worker.postMessage({seq,method,args}); }
      catch { this.pending.delete(seq); resolve(undefined); }
    });
  }
  ingest(event) { return this.post("ingest",[event]); }
  hasVisit(id,visitor) { return this.post("hasVisit",[id,visitor]); }
  enterQueue(visitor,count,fighter) {
    if (!validAnalyticsId(visitor)) return;
    const id=randomUUID();
    this.post("enterQueue",[visitor,count,fighter,id]);
    return id;
  }
  ticket(id,...args) { if (id) this.post("ticket",[id,...args]); }
  onlineStart(room) {
    if (!room.seats.some(p=>p.analyticsVisitor)) return;
    const id=randomUUID();
    const seats=room.seats.map(p=>({analyticsVisitor:p.analyticsVisitor || null,fighter:p.analyticsVisitor?p.fighter:null}));
    this.post("onlineStart",[{matched:room.matched,stage:room.stage,seats},id]);
    return id;
  }
  onlineEnd(id,...args) { if (id) this.post("onlineEnd",[id,...args]); }
  withdraw(ticket,game,slot) { if (ticket || game) this.post("withdraw",[ticket,game,slot]); }
  close() {
    if (!this.closed) { this.closed=true; this.worker.ref(); this.worker.postMessage({method:"close"}); }
  }
}

if (!isMainThread && workerData?.catalog) {
  const store=new GameAnalytics(workerData.path,workerData.catalog);
  parentPort.on("message",({seq,method,args})=>{
    if (method==="close") { store.close(); parentPort.close(); return; }
    const value=store.safe(()=>store[method](...args));
    parentPort.postMessage({seq,value});
  });
}
