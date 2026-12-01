// First-party measurements. Never delay navigation or retain a network backlog between visits.
const enabledKey = "acgame.stats.enabled";
const browserKey = "acgame.stats.browser";
const lifetime = 30*86400000;

export function createGameAnalytics(env=window) {
  const {document, navigator} = env;
  const available = /^https?:$/.test(env.location.protocol) && !!env.crypto?.randomUUID;
  const signal = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || env.doNotTrack === "1";
  let game=null, running=null, elapsed=0, visit=null, visitor=null, blocked=false, timer=null;
  let onDisable=()=>{};
  function enabled() {
    try { return available && !blocked && !signal() && env.localStorage.getItem(enabledKey)!=="off"; }
    catch { return false; }
  }
  function identity() {
    if (!enabled()) return null;
    try {
      const stored=JSON.parse(env.localStorage.getItem(browserKey)||"null");
      if (stored?.until>Date.now() && typeof stored.id==="string") return stored.id;
      const id=env.crypto.randomUUID();
      env.localStorage.setItem(browserKey,JSON.stringify({id,until:Date.now()+lifetime}));
      return id;
    } catch { return null; }
  }
  function send(payload, retry=true) {
    if (!enabled()) return;
    try {
      env.fetch("/api/game-analytics",{method:"POST",credentials:"omit",referrerPolicy:"no-referrer",keepalive:true,
        headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)})
        .then(r=>{ if (!r.ok && r.status>=500) throw Error(); })
        .catch(()=>{ if (retry && enabled() && identity()===payload.visitor) env.setTimeout(()=>{if (identity()===payload.visitor) send(payload,false);},2000); });
    } catch { /* The game is playable without networking. */ }
  }
  function recordVisit() {
    const id=identity();
    if (id && (!visit || visitor!==id)) {
      visitor=id; visit=env.crypto.randomUUID();
      send({type:"visit",id:visit,visitor});
    }
  }
  function stopClock() {
    if (running!==null) elapsed+=Math.max(0,env.performance.now()-running);
    running=null;
  }
  function snapshot(status="active",winner=null) {
    if (!game) return;
    const duration=elapsed+(running===null?0:Math.max(0,env.performance.now()-running));
    send({...game,seconds:Math.min(3600,Math.floor(duration/1000)),status,winner});
  }
  function discard() {
    if (timer!==null) env.clearInterval(timer);
    timer=null; game=null; elapsed=0; running=null;
  }
  function disable() {
    discard(); visitor=null; visit=null;
    try { env.localStorage.removeItem(browserKey); } catch {}
    onDisable();
  }
  function end(winner=null) {
    if (game) { stopClock(); snapshot(winner===null?"left":"complete",winner); discard(); }
  }
  const api={
    enabled, available:()=>available && !signal(),
    configure(value) {
      blocked=!value;
      try { env.localStorage.setItem(enabledKey,value?"on":"off"); } catch {}
      if (enabled()) recordVisit(); else disable();
    },
    onDisable(fn) { onDisable=fn; },
    identity,
    start({mode,fighters,stage,difficulty}) {
      end(); recordVisit();
      if (!enabled() || !visitor) return;
      game={type:"game",id:env.crypto.randomUUID(),visitor,mode,fighters,stage,difficulty};
      snapshot();
      if (!document.hidden) running=env.performance.now();
      timer=env.setInterval(()=>{ if (running!==null) snapshot(); },30000);
    },
    pause() { if (game && running!==null) { stopClock(); snapshot(); } },
    resume() { if (game && running===null && !document.hidden) running=env.performance.now(); },
    end,
  };
  if (available) {
    env.addEventListener("storage",e=>{
      if (e.key===enabledKey || e.key===null) {
        blocked=false;
        if (!enabled()) disable(); else recordVisit();
      }
    });
    document.addEventListener("visibilitychange",()=>{
      if (document.hidden) api.pause(); else if (!game) recordVisit();
    });
    env.addEventListener("pagehide",e=>{ if (e.persisted) api.pause(); else end(); });
    recordVisit();
  }
  return api;
}
