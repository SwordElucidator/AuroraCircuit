import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match,prepare,v} from "../web/combat.js";
import {ArenaTerrain} from "../web/arena-terrain.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const forms=Object.values(data.roster).flatMap(d=>d.has_mecha_form?[[d,false],[d,true]]:[[d,false]]);
const stage={radius:100,P1Spawn:[0,0,0],EnemySpawn:[3,0,0],cover:[],crossings:[]};
function match(id,slot=0,armored=false,extra={}){
  const ids=Array(4).fill("rin");ids[slot]=id;
  const w=new Match(data,ids,{...stage,...extra}),a=w.f[slot],b=a.opponent;
  a.pos.set(0,0,0);b.pos.set(3,0,0);a.face.set(1,0,0);
  for(const p of w.f)if(p!==a&&p!==b)p.pos.set(70,0,70);
  if(armored)a.transform(true);
  return {w,a,b,tick(input={}){const ins=[];ins[slot]=input;w.tick(ins);}};
}
for(const [def,armored] of forms){
  test(def.character_id+(armored?" armored":"")+" windows and confirmed chains in all four seat orders",()=>{
    const inputs={neutral:{},front:{x:1},back:{x:-1},left:{z:-1},right:{z:1}};
    for(const slot of [0,1,2,3])for(const [name,axis] of Object.entries(inputs)){
      const {a,b,tick}=match(def.character_id,slot,armored);
      b.pos.x=name==="back" || name==="neutral" ? 2 : 5;
      tick({...axis,press:["melee"]});
      let touched=false,hits=0,lastMove=null;
      const expected=name==="neutral"?3:a.move.chainLength;
      for(let t=0;t<300&&!b.down;t++){
        if(touched)assert.ok(b.stun||b.stop,`${name} slot ${slot}: gap before hit ${hits+1}`);
        const confirmed=a.struckAt.has(b.slot) && a.move!==lastMove;
        if(confirmed){lastMove=a.move;hits++;touched=true;}
        tick(confirmed?{press:["melee"]}:{});
      }
      assert.ok(b.down && (name==="neutral" ? a.move?.move_id==="melee_3" : a.hitCount===expected),`${name} seat ${slot}: ${a.hitCount}/${expected}`);
    }
    const {a}=match(def.character_id,0,armored),seen=new Set();
    function visit(m){
      if(!m||seen.has(m))return;seen.add(m);
      if(m.cancel_window_end>0){
        assert.ok(m.cancel_window_start>m.startup_ticks,m.variant||m.move_id);
        assert.ok(m.cancel_window_end>m.cancel_window_start && m.cancel_window_end<=m.startup_ticks+m.active_ticks+m.recovery_ticks);
      }
      for(const n of [m.branch,m.followup,m.nextMelee,m.nextStage,m.onHitRush,...Object.values(m.branches??{}),...(m.extraBranches??[])])visit(n);
    }
    for(const m of [...Object.values(a.kit),a.ultimate])visit(m);
  });
}
test("S grants ranged links only after commitment, F grants shot-to-blade, E keeps neutral routes",()=>{
  for(const [id,button,grant] of [["melody","main_shot",true],["rin","melee",true],["suzune","melee",false]]){
    const {a,b,tick}=match(id);
    b.pos.x=9; // Beyond the universal close-range hit confirm.
    a.awaken();tick({releaseShot:true});
    const first=a.move,cmd=button==="main_shot"?{releaseShot:true}:{press:[button]};
    while(a.frame<first.startup_ticks+5){tick(cmd);assert.equal(a.move,first);assert.equal(a.canceledMove,null);}
    for(let n=0;n<8;n++)tick(cmd);
    assert.equal(a.canceledMove===first,grant);
    if(grant)assert.equal(a.move.move_id,button);
  }
});
test("freefall link keeps residual lateral motion, red lock and damage correction, then pays landing recovery",()=>{
  const {w,a,b,tick}=match("knight_x");a.pos.y=5;a.ground=false;a.vel.set(0,4,8);b.pos.x=13;
  tick({press:["sub_shot"]});
  while(!a.weaponCancelRoutes()?.includes("main_shot"))tick();
  tick({releaseShot:true});
  assert.equal(a.move,a.kit.main_shot);assert.ok(a.savedRedLock&&a.routedShot);
  assert.ok(a.vel.z>1 && a.vel.y<=0 && !a.ground);
  let landed=false;
  for(let t=0;t<100;t++){tick();if(w.events.some(e=>e.type==="land"&&e.a===a)){assert.ok(a.land>=8);landed=true;break;}}
  assert.ok(landed);
});
test("heavy knockdown carries the incoming heading, rebounds once and does not cross solid cover",()=>{
  const arena={...stage,cover:[[4,0,1,12,8]]},terrain=new ArenaTerrain().setStage(arena,"test");
  const w=new Match(data,["melody","rin"],arena,terrain),[a,b]=w.f;
  b.pos.x=1;b.dv=99;
  assert.ok(w.hit(a,b,a.kit.melee_3,"contact",v(1,0,.25)));
  assert.ok(b.vel.x>20 && b.vel.z>0 && b.vel.y>6);
  let bounce=0;
  for(let i=0;i<90;i++){
    w.tick();assert.ok(b.pos.x<=3.181);
    for(const e of w.events)if(e.type==="wallImpact"&&e.rebound){bounce++;assert.ok(b.vel.x<0&&b.vel.z>0);}
  }
  assert.equal(bounce,1);
});
test("E escapes hitstun or down at half meter, F and S need full meter",()=>{
  for (const id of ["suzune","melody","rin"]) for (const state of ["down","stun"]) {
    for (const ratio of [.49,.5,1]) {
      const {a,w,tick}=match(id);
      a[state]=24;a.aw=a.def.awaken_max*ratio;
      tick({press:["awaken"]});
      assert.equal(!!w.events.find(e=>e.type==="awaken" && e.escape),
        ratio===1 || (id==="suzune" && ratio===.5),id+" "+state+" "+ratio);
    }
  }
});
test("confirmed neutral I / II keep the defender locked through every directional follow-up in every seat",()=>{
  for (const [def,armored] of forms) for(let slot=0;slot<4;slot++) {
    for(const opener of ["melee","melee_2"]) for(const dir of ["front","back","left","right"]) {
      const {a,b,tick}=match(def.character_id,slot,armored);b.pos.x=2;
      let touched=false,branched=false,last=null,landed=false;
      tick({press:["melee"]});
      for(let t=0;t<180;t++){
        const ctx=[def.character_id,armored,slot,opener,dir,t].join("/");
        if(touched)assert.ok(b.stop||b.stun||b.down,ctx+" gap");
        const confirmed=a.confirmedMelee() && last!==a.move;
        if(confirmed){
          last=a.move;touched=true;
          if(a.move.meleeBranch===dir){landed=true;break;}
          const d=b.pos.clone().sub(a.pos).setY(0).normalize();
          const axis=dir==="front"?d:dir==="back"?d.negate():dir==="left"?v(d.z,0,-d.x):v(-d.z,0,d.x);
          if(a.move.move_id===opener)branched=true;
          tick({...(branched?{x:axis.x,z:axis.z}:{}),press:["melee"]});
        }else{
          if(branched && b.down && a.move?.meleeBranch===dir){landed=true;break;}
          tick();
        }
      }
      assert.ok(landed,[def.character_id,armored,slot,opener,dir].join("/"));
    }
  }
});
test("F uses a confirmed melee buffer before the neutral window but cannot confirm a whiff",()=>{
  for (const seat of [0,1,2,3]) {
    const {a,b,tick}=match("rin",seat);b.pos.x=2;a.awaken();tick({press:["melee"]});
    const opener=a.move;
    while(!a.confirmedMelee())tick();
    tick({x:-1,press:["melee"]});
    for(let i=0;i<40 && a.move===opener;i++)tick();
    assert.equal(a.move?.meleeBranch,"back");
    assert.ok(a.canceledFrame>=opener.startup_ticks+6 && a.canceledFrame<opener.cancel_window_start);
    const far=match("rin",seat);far.b.pos.x=65;far.a.awaken();far.tick({press:["melee"]});
    while(far.a.frame<far.a.move.startup_ticks+8)far.tick();
    assert.ok(!far.a.weaponCancelRoutes()?.includes("melee"));
  }
});
test("three BRs need two paid dashes across the firing line and hit one target three times",()=>{
  const {w,a,b,tick}=match("melody");b.pos.x=12;
  const releases=[],dashes=[],hits=[];
  for(let t=1;t<=120;t++){
    let cmd={};
    if(releases.length<3)cmd=releases.length>dashes.length?{z:1,press:["boost"]}:{releaseShot:true};
    tick(cmd);
    if(w.events.some(e=>e.a===a && e.type==="dash"))dashes.push(t);
    if(w.events.some(e=>e.a===a && e.type==="moveRelease"))releases.push(t);
    if(w.events.some(e=>e.a===b && e.type==="hit"))hits.push(t);
  }
  assert.deepEqual(releases,[8,30,52]);assert.deepEqual(dashes,[12,34]);assert.equal(hits.length,3);
});
test("rainbow step cancels a melee whiff but the new shot still pays its startup",()=>{
  const {a,b,w,tick}=match("melody");a.pos.y=b.pos.y=7;a.ground=b.ground=false;b.pos.x=45;
  tick({press:["melee"]});while(!a.moveSpent)tick();
  tick({z:1,press:["step"]});assert.ok(w.events.some(e=>e.type==="step"));
  let delay=0;
  do{tick({releaseShot:true});delay++;}while(delay<60 && !w.events.some(e=>e.a===a && e.type==="moveRelease"));
  assert.equal(delay,a.kit.main_shot.startup_ticks+10);
});
test("explicit hit-confirmed weapon links accept the buffered button in each attacker seat",t=>{
  let verified=0;
  for(const [def,armor] of forms){
    const {a:base}=match(def.character_id,0,armor);
    const candidates=[];
    function visit(m,path){
      if(!m || m.ultimateName)return;
      const routes=new Set([m.skillCancel,...(m.confirmedCancelRoutes??[]),...(m.bufferCancelRoutes?m.cancel_routes??[]:[])].filter(Boolean));
      if(m.cancel_window_end>0)for(const key of routes)candidates.push({m,path,key});
      for(const [key,b] of Object.entries(m.branches??{}))visit(b,path+"."+key);
      for(const [i,b] of (m.extraBranches??[]).entries())visit(b,path+".extra"+i);
      if(m.branch)visit(m.branch,path+".branch");
    }
    for(const [k,m] of Object.entries(base.kit))visit(m,k);
    for(const {m,path,key} of candidates){
      function attempt(seat,range){
        const {a,b,tick}=match(def.character_id,seat,armor);b.pos.x=range;
        if(!a.begin(m.move_id,m))return false;
        let buffered=false;
        for(let i=0;i<150 && a.move===m;i++){
          const confirmed=a.confirmedMelee();
          if(buffered && !(b.stun||b.stop))return false;
          const input=confirmed&&!buffered?(key==="main_shot"?{releaseShot:true}:{press:[key]}):{};
          buffered||=confirmed;tick(input);
        }
        return buffered && a.canceledMove===m && a.move?.move_id===key;
      }
      const range=[3,5,8,12,17,2,7,10,14,20].find(r=>attempt(0,r));
      assert.ok(range,def.character_id+"/"+path+"→"+key);
      for(const seat of [1,2,3])assert.ok(attempt(seat,range),def.character_id+"/"+path+"→"+key+" seat "+seat);
      verified+=4;
    }
  }
  t.diagnostic(verified+" seat/route combinations");
  assert.ok(verified>120);
});

test("non-down knockback follows the shot away from its source, decays after hitstop and slides against cover",()=>{
  for (const [id,key,delivery,min,max] of [
    ["melody","main_shot","shot",.25,.35],["polearm_z","charge_shot","shot",.45,.60],
    ["caster_a","special_shot","beam",.10,.20],["melody","melee","contact",0,0]
  ]) for(const sign of [-1,1]){
    const {w,a,b,tick}=match(id);const start=b.pos.clone(),m=a.kit[key];
    assert.ok(w.hit(a,b,m,delivery,v(sign,0,.3)));assert.ok(b.stun && !b.down);
    let speed=Math.hypot(b.vel.x,b.vel.z);
    for(let f=0;f<90 && (b.stop||b.stun);f++){
      const stopped=b.stop,position=b.pos.clone();tick();
      if(stopped)assert.ok(b.pos.equals(position));
      else{
        const next=Math.hypot(b.vel.x,b.vel.z);
        assert.ok(next<=speed+.00001);speed=next;
      }
    }
    const delta=b.pos.clone().sub(start);
    assert.ok(delta.length()>=min && delta.length()<=max);
    if(min)assert.ok(delta.normalize().dot(v(sign,0,.3).normalize())>.999);
  }
  const field={...stage,cover:[[4,0,1,8,6]]},terrain=new ArenaTerrain().setStage(field,"test");
  const w=new Match(data,["polearm_z","rin"],field,terrain),[a,b]=w.f;
  b.pos.x=3.13;w.hit(a,b,a.kit.charge_shot,"shot",v(1,0,.5));
  for(let i=0;i<55;i++){w.tick();assert.ok(b.pos.x<=3.181);assert.ok(!w.events.some(e=>e.type==="wallImpact"));}
  assert.ok(b.pos.z>.12);
});

test("6m freefall keeps inertia through recovery to landing under neutral and opposite stick",()=>{
  function fly(link,steer){
    const {w,a,tick}=match("knight_x");a.pos.y=6;a.ground=false;a.vel.set(0,5,9);
    const air=[];let linked=false;
    for(let frame=1;frame<120;frame++){
      const cmd=frame===1?{press:["sub_shot"]}:link && !linked?{releaseShot:true}:steer?{z:-1}:{};
      tick(cmd);
      linked ||= a.move?.move_id==="main_shot";
      if(w.events.some(e=>e.type==="land"&&e.a===a))return {frame,air,landing:a.land};
      if(linked)air.push({v:a.vel.z,state:a.mobility,y:a.vel.y});
    }
    assert.fail("no landing");
  }
  const natural=fly(false,false);
  for(const steer of [false,true]){
    const fall=fly(true,steer);
    assert.ok(natural.frame-fall.frame===17);
    assert.equal(fall.landing,natural.landing);assert.ok(fall.landing>=8 && fall.air.length>30);
    assert.ok(fall.air.every(a=>a.state==="freefall"));
    for(let i=1;i<fall.air.length;i++){
      const prev=fall.air[i-1],now=fall.air[i];
      assert.ok(now.v>prev.v*.99 && now.v<prev.v && now.y<prev.y);
    }
  }
});

test("blast interleaves loaded shooting slots but an empty magazine cannot spend another round",()=>{
  for(const [from,to] of [["sub_shot","sub_shot"],["sub_shot","special_shot"],["special_shot","sub_shot"]]){
    const {w,a,tick}=match("melody");a.awaken();let first,second;
    for(let i=1;i<120;i++){
      tick(i===1?{press:[from]}:first?{press:[to]}:{});
      const release=w.events.find(e=>e.a===a && e.type==="moveRelease");
      if(!release)continue;
      if(!first){first=i;assert.equal(release.move.move_id,from);}
      else{second=i;assert.equal(release.move.move_id,to);break;}
    }
    if(to==="sub_shot") assert.equal(second-first,26); // Full 16F sniper tell after the link.
    else assert.ok(second-first>=18 && second-first<=22);
    assert.equal(a.ammo[to].n,a.kit[to].ammo_max-(from===to?2:1));
  }
  const {a,w,tick}=match("melody");
  a.awaken();tick({press:["special_shot"]});
  let active=0;
  for(let i=0;i<125;i++){
    tick({press:["special_shot"]});
    if(w.events.some(e=>e.type==="moveRelease"&&e.a===a))active++;
  }
  assert.equal(active,1);assert.equal(a.ammo.special_shot.n,0);
});
