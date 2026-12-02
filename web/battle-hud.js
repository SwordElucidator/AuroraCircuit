import { t } from "./i18n.js";
const callouts = {
  awaken:["burst","EX BURST!"], ultimate:["burst","BURST ATTACK"], costOver:["command","COST OVER!"],
  killConfirm:["command","TARGET DOWN!"], hurryUp:["command","HURRY UP!"], counter:["contact","COUNTER!"],
  shieldBlock:["contact","SHIELD GUARD!"], form:["contact","FORM CHANGE"], respawn:["command","SORTIE"],
};
export function costTrail(state,cost,frame) {
  const delayed=state.hp+(state.from-state.hp)*(1-Math.min(1,Math.max(0,(frame-state.at-12)/36)))**2;
  if(cost!==state.hp){state.from=cost<state.hp?delayed:cost;state.at=frame;state.hp=cost;}
  return Math.max(cost,delayed);
}
export function battleTelemetry(){
  const lanes=new Map(), chains=new Map(), reads=new Map();
  const mainShotHits=[];
  let first=true;
  function observe(e,frame){
    let call=callouts[e.type];
    if(e.type==="hit" || e.type==="burn" || (e.type==="counter" && e.comboHits)){
      const victim=(e.victim??e.a).slot,owner=e.attacker.slot;
      if(e.type==="hit" && e.move?.move_id==="main_shot" && (e.delivery==="shot" || e.delivery==="beam"))
        (mainShotHits[owner]??=[])[victim]=frame;
      const previous=chains.get(victim);
      const damage=(e.comboHits>1 && previous?.hits===e.comboHits-1 ? previous.damage : 0)+(e.hpLost??e.damage);
      const hit={damage:e.comboDamage??damage,hits:e.comboHits,rate:e.correction??100,frame,kind:e.kind};
      chains.set(victim,hit);reads.set(owner,hit);
      if(first){call=["contact","FIRST STRIKE"];first=false;}
    }
    if(!call)return;
    const [lane,label]=call;
    const speaker=e.type==="hit"?e.attacker:e.a;
    const entry={label,fighter:e.type==="hurryUp"?null:speaker?.def?.character_id,who:e.type==="hurryUp"?"":speaker?.def?.display_name||"",frame};
    const queue=lanes.get(lane)||[];
    if(queue.at(-1)?.label===label && queue.at(-1)?.who===entry.who && frame-queue.at(-1).received<30)return;
    entry.received=frame;
    while(queue.length && frame-queue[0].frame>72)queue.shift();
    if(queue.length===3)queue.pop();
    entry.frame=Math.max(frame,(queue.at(-1)?.frame??-Infinity)+73);
    queue.push(entry);lanes.set(lane,queue);
  }
  function visible(lane,frame){
    const q=lanes.get(lane);
    while(q?.length && frame-q[0].frame>72)q.shift();
    return q?.[0]?.frame<=frame?q[0]:undefined;
  }
  return {observe,visible,reads,mainShotFrame:(owner,victim)=>mainShotHits[owner]?.[victim]??-Infinity};
}
export function makeTeamHeader(hud,world){
  const bar=document.createElement("div");bar.className="team-header";
  const clock=hud.querySelector(".clock");bar.append(clock);hud.prepend(bar);
  const sides=world.teams.map((team,id)=>{
    const el=document.createElement("div");el.className="team-cost";el.dataset.team=id;
    el.innerHTML='<div class="team-caption"><span></span><b></b></div><div class="team-track" role="meter" aria-valuemin="0" aria-valuemax="6000"><i></i><em></em></div>';
    el.querySelector("span").textContent=id?t("红队"):t("蓝队");
    const gauge=el.lastChild;gauge.setAttribute("aria-label",id?t("红队战力"):t("蓝队战力"));bar.append(el);
    return {team,el,gauge,value:el.querySelector("b"),trail:{hp:6000,from:6000,at:-1000}};
  });
  return (frame,seconds)=>{
    const urgency=seconds<=10?"critical":seconds<=30?"low":"normal";
    if(bar.dataset.time!==urgency)bar.dataset.time=urgency;
    for(const {team,el,gauge,value,trail} of sides){
      const cost=team[0].cost, delayed=costTrail(trail,cost,frame);
      if(value.textContent!==String(cost)){
        value.textContent=cost;gauge.setAttribute("aria-valuenow",String(cost));
        gauge.lastChild.style.transform="scaleX("+cost/6000+")";
      }
      gauge.firstChild.style.transform="scaleX("+delayed/6000+")";
      const warning=team.some(a=>(a.dead || a.spawnGuard) && a.respawnHp>0 && a.respawnHp<a.def.hp_max)?"over":cost<=2000?"low":"normal";
      if(el.dataset.warning!==warning)el.dataset.warning=warning;
    }
  };
}
export function energyPhase(a){
  return a.awake?"active":a.aw>=a.def.awaken_max?"full":a.aw>=a.def.awaken_max*.5?"half":"charging";
}
export function lockPhase(yellow,red){return yellow?"immune":red?"engaged":"search";}
