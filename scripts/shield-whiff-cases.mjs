import {dispatch} from "../web/weapons.js";
export function startWhiffTrial(w,bearing,distance,action) {
  const [a,b,ally,d]=w.f;
  const rad=bearing*Math.PI/180;
  a.pos.set(-8,0,-39);b.pos.set(a.pos.x+Math.sin(rad)*distance,0,a.pos.z+Math.cos(rad)*distance);
  d.pos.set(-8,0,-22);ally.pos.set(-26,0,-48);
  a.opponent=d;b.opponent=a;a.face.set(0,0,1);b.face.copy(a.pos).sub(b.pos).normalize();
  const r={bearing,distance,action,start:null,hit:null,block:null,cut:null,hpLost:0};let f=0,shot;
  function step(tick) {
    f++;let p={};
    if(f===1) {
      p={directionTaps:[{id:"down",x:0,z:-1},{id:"up",x:0,z:1}]};
      dispatch(w,b,a,b.kit.main_shot);
      shot=w.weapons.find(s=>s.type==="bolt" && s.b===a && s.locked);
      if(!shot)throw Error("expected tracking rifle");
    }
    if(f===2 && action!=="wait")p={x:-1,press:[action]};
    tick([p,{},{},{}]);
    for(const e of w.events.filter(e=>e.a===a)) {
      if(e.type==="hit")r.hit??=f;
      if(e.type==="shieldBlock")r.block??=f;
      if(e.type==="step" || e.type==="dash")r.start??=f;
    }
    if(!shot.locked)r.cut??=f;
    r.hpLost=a.def.hp_max-a.hp;
    return {f,mode:a.mobility,gas:a.boost,...r};
  }
  return {r,step};
}
