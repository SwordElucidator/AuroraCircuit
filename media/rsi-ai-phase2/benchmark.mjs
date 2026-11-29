// node media/rsi-ai-phase2/benchmark.mjs MODE [output.json] [--movement]
import fs from "node:fs";
import {createHash} from "node:crypto";
import {Cpu as Frozen} from "./frozen.mjs";
import {verifiedFreeze} from "./freeze.mjs";
import {Cpu as Round2} from "./frozen-round2.mjs";
import {Cpu} from "../../web/ai.js";
import {Match,prepare} from "../../web/combat.js";
import {burstLink} from "../../web/ranged-rules.js";
import {contactMove} from "../../web/move-style.js";
import {ArenaTerrain} from "../../web/arena-terrain.js";
import {visibleFrom} from "../../web/weapons.js";
const data=prepare(JSON.parse(fs.readFileSync(new URL("../../assets/game-data.json",import.meta.url))));
const fixtures=JSON.parse(fs.readFileSync(new URL("./fixtures.json",import.meta.url)));
const pairs=JSON.parse(fs.readFileSync(new URL("./mirror-fixtures.json",import.meta.url)));
const seeded=s=>()=>((s=(Math.imul(1664525,s)+1013904223)>>>0)/4294967296);
const chest=a=>a.pos.clone().setY(a.pos.y+1);
const roles={rin:5,dual_k:6,yura:8,knight_x:10,polearm_z:12,mecha_s:14,suzune:17,chloe:19,eleanor:21,melody:22,pyro_f:23,caster_a:26};
const mode=process.argv[2]||"current";
const batches=["mirror","validation","holdout","blind","blind2","round2"];
if(!["baseline","current","round2-self",...batches].includes(mode))throw Error("Unknown benchmark mode: "+mode);
const freeze=mode==="blind2"?verifiedFreeze():null;
const movement=process.argv.includes("--movement");
function simulate(q,newTeam=null){
  const {ids,stage,seed}=q,arena=data.stages[stage],w=new Match(data,ids,arena,new ArenaTerrain().setStage(arena,stage));
  const opponent=mode==="round2" ? Round2 : Frozen;
  const minds=ids.map((_,j)=>{
    const Controller=mode==="round2-self"?Round2:mode==="baseline" || (newTeam!==null && j%2!==newTeam)?opponent:Cpu;
    return new Controller(4,seeded(seed+j*97));
  });
  const rows=ids.map((id,j)=>({id,seat:j,role:"solo",forms:{},releases:0,blocked:0,hits:0,landingHits:0,
    jump:0,jumpBD:0,chainBD:0,zunda:0,links:0,fall:0,step:0,stepBreak:0,shield:0,oh:0,switches:0,voluntary:0,
    quickReturn:0,manualQuickReturn:0,maxSwitchesInMinute:0,damageTaken:0,dealt:{},ko:0,cuts:0,meleeCuts:0,combosOnMate:0,meleesOnMate:0,awaken:0,F:0,S:0,E:0,exclusiveF:0,exclusiveS:0,ultimate:0,ultimateHit:0,
    skills:{},blockedSkills:{},sharedAngles:[0,0,0,0,0,0],angles:[0,0,0,0,0,0],longestStall:0}));
  if(ids.length===4)for(const team of w.teams){
    const [front,rear]=[...team].sort((a,b)=>roles[a.def.character_id]-roles[b.def.character_id]||b.def.cost-a.def.cost||a.slot-b.slot);
    rows[front.slot].role="front";rows[rear.slot].role="rear";
  }
  const hist=ids.map(()=>({dash:-999,jump:-999,main:-999,lastRelease:"",lastSwitch:-999,lastSlot:-1,
    ult:0,hitUlt:-1,stall:0,point:null,blockedSeat:-1,attack:new Map(),lockTimes:[]}));
  // Observe the accepted transition before the engine replaces its source.
  // Count it only if the destination subsequently releases its payload.
  for(const a of w.f){
    const begin=a.begin.bind(a);
    a.begin=(key,selected,axis,link)=>{
      const prior=a.move,type=a.awake && a.def.awaken_type;
      const burst=link && prior && (type==="blast" || type==="assault");
      const authored=burst && a.authoredWeaponRoutes()?.includes(key);
      const confirmed=burst && a.confirmedMelee(),stock=burst && a.ammo[key]?.cd>0;
      const ok=begin(key,selected,axis,link);
      if(ok)hist[a.slot].extension=burst && burstLink(type,prior,a.move,confirmed) &&
        (!authored || (type==="blast" && stock)) ? a.move : null;
      return ok;
    };
  }
  if(movement)for(const r of rows)Object.assign(r,{stepToShot:0,stepToDash:0,shieldEntries:0});
  const firstKO=[null,null];
  // One episode per uninterrupted hostile combo on the teammate. A second
  // hit/branch of the same sequence does not create a second opportunity.
  function continuingCombo(b,partner){
    if(!partner || !b.move || b.stun || b.down || partner.down || !partner.hp ||
        !(partner.stun || partner.stop) || b.castOpponent!==partner ||
        hist[partner.slot].lastAttacker!==b.slot)return false;
    const recent=hist[b.slot].attack.get(partner.slot);
    if(recent===undefined || w.frame-recent>65)return false;
    const m=b.move,melee=contactMove(m);
    if(!(melee || m.damage>0 || m.beam_damage_per_tick>0 || m.funnel_count && m.funnel_shot_damage>0))return false;
    // A confirmed melee can chain after its active frames even when its
    // weapon-to-weapon route list is empty (ordinary N→NN and directional branches).
    const branch=melee && b.frame<m.cancel_window_end && b.confirmedMelee() &&
      (m.nextMelee || b.bufferedBranch || !m.meleeBranch && ["melee","melee_2"].includes(m.move_id));
    return !!(b.frame<m.startup_ticks+m.active_ticks || branch || b.weaponCancelRoutes()?.length || b.canLinkMelee());
  }
  function observeCombo(a,b){
    const h=hist[a.slot],r=rows[a.slot];
    if(h.comboSource!==b.slot){h.comboSource=b.slot;h.seenMelee=false;r.combosOnMate++;}
    if(contactMove(b.move) && !h.seenMelee){h.seenMelee=true;r.meleesOnMate++;}
  }
  // Observe at contact. Post-tick state alone loses timing on the last frame
  // of a landing or when the victim is interrupted earlier in seat order.
  const hit=w.hit.bind(w);
  w.hit=(a,b,m,delivery,...rest)=>{
    const landing=b.land>0, attack=b.move,partner=w.teams[a.team].find(p=>p!==a);
    const cut=continuingCombo(b,partner);
    if(cut)observeCombo(a,b);
    const accepted=hit(a,b,m,delivery,...rest);
    if(accepted){
      const row=rows[a.slot];row.hits++;if(landing)row.landingHits++;
      if(cut && !b.move && (b.stun||b.down)){row.cuts++;if(contactMove(attack))row.meleeCuts++;}
      hist[b.slot].lastAttacker=a.slot;
      hist[a.slot].attack.set(b.slot,w.frame);
      if(m.ultimateName && hist[a.slot].ult && hist[a.slot].hitUlt!==hist[a.slot].ult){
        row.ultimateHit++;hist[a.slot].hitUlt=hist[a.slot].ult;
      }
    }
    return accepted;
  };
  const emit=w.emit.bind(w);
  w.emit=(type,a,extra)=>{
    if(type==="moveRelease"){
      const row=rows[a.slot],h=hist[a.slot],m=extra.move,to=a.castOpponent||a.opponent;
      if(movement && h.afterStep!=null){
        if(w.frame-h.afterStep<=40 && ["main_shot","sub_shot"].includes(m.move_id))row.stepToShot++;
        h.afterStep=null;
      }
      row.releases++;
      if(!visibleFrom(w,chest(a),chest(to))){
        row.blocked++;
        const reason=(m.variant||m.move_id)+(a.land?"/land":"")+(m.ultimateName?"/ult":"");
        row.blockedSkills[reason]=(row.blockedSkills[reason]||0)+1;
      }
      const name=m.variant||m.meleeBranch||m.move_id;row.skills[name]=(row.skills[name]||0)+1;
      const form=a.form?"armor":"base";row.forms[form]=(row.forms[form]||0)+1;
      if(m.move_id==="main_shot"){
        if(h.lastRelease==="main_shot" && h.dash>h.main && w.frame-h.main<=65)row.zunda++;
        h.main=w.frame;
      }
      h.lastRelease=m.move_id;
      if(h.extension===m){
        if(a.def.awaken_type==="blast")row.exclusiveS++;else row.exclusiveF++;
        h.extension=null;
      }
      const prior=a.canceledMove;
      if(prior && !m.ultimateName && !prior.ultimateName){
        if(prior.move_id==="main_shot" && ["sub_shot","special_shot"].includes(m.move_id))row.links++;
        if(a.awake && a.def.awaken_type==="blast" && prior.move_id.endsWith("_shot") && m.move_id.endsWith("_shot"))row.S++;
        if(a.awake && a.def.awaken_type==="assault" && contactMove(m) && (prior.move_id.endsWith("_shot")||contactMove(prior)))row.F++;
      }
    }
    if(type==="ultimate"){rows[a.slot].ultimate++;hist[a.slot].ult++;}
    if(type==="awaken"){rows[a.slot].awaken++;if(extra.escape && a.def.awaken_type==="extend")rows[a.slot].E++;}
    return emit(type,a,extra);
  };
  while(w.result===null){
    if(w.burstCutIn?.remaining){w.tick(w.f.map(a=>({held:a.held})));continue;}
    if(ids.length===4)for(const a of w.f){
      const partner=w.teams[a.team].find(p=>p!==a);
      const attacker=w.f[hist[partner.slot].lastAttacker];
      if(attacker && continuingCombo(attacker,partner))observeCombo(a,attacker);
      else hist[a.slot].comboSource=null;
    }
    const before=w.f.map(a=>({target:a.opponent.slot,motion:a.mobility}));
    const inputs=w.f.map((a,j)=>minds[j].sample(w,a));
    const guided=inputs.map((c,j)=>c.press?.includes("step") || c.held?.step ?
      w.weapons.filter(s=>s.b===w.f[j] && s.locked && s.targetEpoch===s.b.trackEpoch &&
        ["bolt","beam","funnel","limb"].includes(s.type) && s.pos.distanceTo(s.b.pos)<18) : []);
    w.tick(inputs);
    for(const e of w.events){
      const j=e.a.slot,r=rows[j],h=hist[j],t=w.frame;
      if(e.type==="dash"){
        if(movement && h.afterStep!=null){
          if(t-h.afterStep<=40)r.stepToDash++;
          h.afterStep=null;
        }
        if(t-h.jump<=48 && h.jump>h.dash)r.jumpBD++;if(t-h.dash<=28)r.chainBD++;h.dash=t;
      }
      if(e.type==="inertiaJump"){r.jump++;h.jump=t;}
      if(e.type==="step"){if(movement)h.afterStep=t;r.step++;if(guided[j].some(s=>s.b.trackEpoch!==s.targetEpoch))r.stepBreak++;}
      if(e.type==="shieldBlock")r.shield++;
      if(e.type==="overheat")r.oh++;
      if(e.type==="hit"){
        r.damageTaken+=e.hpLost;
        const dealt=rows[e.attacker.slot].dealt,key=e.move.variant||e.move.meleeBranch||e.move.move_id;
        dealt[key]=(dealt[key]||0)+e.hpLost;
      }
      if(e.type==="ko"){r.ko++;firstKO[e.a.team]??=j;}
    }
    for(const a of w.f){
      const j=a.slot,r=rows[j],h=hist[j],b=a.opponent;
      if(movement && a.mobility==="shield" && before[j].motion!=="shield")r.shieldEntries++;
      if(movement && (a.down || a.stun || a.dead || a.land))h.afterStep=null;
      if(a.mobility==="freefall" && before[j].motion!=="freefall")r.fall++;
      if(b.slot!==before[j].target){
        r.switches++;if(inputs[j].press?.includes("lock"))r.voluntary++;
        h.lockTimes=h.lockTimes.filter(t=>w.frame-t<3600);h.lockTimes.push(w.frame);
        r.maxSwitchesInMinute=Math.max(r.maxSwitchesInMinute,h.lockTimes.length);
        if(h.lastSlot===b.slot && w.frame-h.lastSwitch<=24){r.quickReturn++;if(inputs[j].press?.includes("lock"))r.manualQuickReturn++;}
        h.lastSwitch=w.frame;h.lastSlot=before[j].target;
      }
      if(w.frame%30)continue;
      const mate=w.teams[a.team].find(p=>p!==a);
      if(r.role==="rear" && a.hp && mate?.hp && b.hp && !b.dead){
        const u=a.pos.clone().sub(b.pos).setY(0),v=mate.pos.clone().sub(b.pos).setY(0);
        if(u.lengthSq()>.01 && v.lengthSq()>.01){
          const bin=Math.min(5,Math.floor(u.angleTo(v)*180/Math.PI/30));r.angles[bin]++;
          if(mate.opponent===b)r.sharedAngles[bin]++;
        }
      }
      if(!a.dead && !a.down && !a.stun && !a.stop && !a.land && !a.move && !visibleFrom(w,chest(a),chest(b))){
        if(h.point && h.blockedSeat===b.slot && h.point.distanceTo(a.pos)<1)h.stall+=30;
        else{h.point=a.pos.clone();h.stall=0;}
        h.blockedSeat=b.slot;r.longestStall=Math.max(r.longestStall,h.stall);
      }else {h.point=null;h.stall=0;}
    }
  }
  return {...q,...(newTeam!==null && {newTeam}),frames:w.frame,winner:w.result,firstKO,rows};
}
const list=[];
if(batches.includes(mode)){
  for(const pair of pairs){
    let q=pair;
    if(mode==="validation")q={...pair,seed:pair.seed+20261126};
    if(mode==="holdout")q={...pair,seed:createHash("sha256").update("nightmare/blind/v1/"+pair.seed).digest().readUInt32LE(0)};
    if(mode==="blind")q={...pair,seed:createHash("sha256").update("nightmare/final-independent/"+pair.seed).digest().readUInt32LE(0)};
    if(mode==="blind2" || mode==="round2")q={...pair,seed:createHash("sha256")
      .update("nightmare/rsi-2b/"+mode+"/"+(freeze?freeze+"/":"")+pair.seed).digest().readUInt32LE(0)};
    for(const side of [0,1])list.push(simulate(q,side));
  }
}else for(const q of fixtures)list.push(simulate(q));
fs.writeFileSync(process.argv[3]||new URL("./"+mode+".json",import.meta.url),JSON.stringify(list,null,2)+"\n");
