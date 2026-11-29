import {Color, PerspectiveCamera, Scene, Vector3} from "three";
import {Match} from "../web/combat.js";
import {kaidenFlash,tickKaidenFlash} from "../web/kaiden-fx.js";
import {disposeTransient} from "../web/view.js";
import {placeWeapon,weaponArt} from "../web/weapon-art.js";

const stage={radius:80,P1Spawn:[0,0,0],EnemySpawn:[0,0,14]};
const inputs={
  "Blink arrival":{press:["special_melee"]},
  "Mirage launch":{z:-1,press:["special_melee"]},
  "Cross crescents":{x:1,press:["special_shot"]},
  "Scissor finish":{z:1,held:{melee:true}},
};

// Isolate the owned effects and projectile bodies on the same real renderer
// used by the arena. Exercise each seat, then sample only after retirement.
export function kaidenMirrorPasses(renderer,data,capture) {
  const readings=[], tiles=new Set();
  const scene=new Scene(), camera=new PerspectiveCamera(36,1.6,.12,100);
  scene.background=new Color(0x203349);
  for(let pass=0;pass<3;pass++) {
    const seen=new Set();
    for(const [name,input] of Object.entries(inputs)) for(const seat of [0,1]) {
      const w=new Match(data,["dual_k","dual_k"],stage), a=w.f[seat], b=w.f[1-seat];
      a.pos.set(0,0,0); b.pos.set(0,0,name==="Scissor finish" ? 4 : 14);
      a.face.set(0,0,1); b.face.set(0,0,-1);
      const fx=[], bolts=new Map();
      for(let tick=0;tick<240;tick++) {
        const buttons=tick===0 || (input.held && a.hitCount<4) ? input : {};
        w.tick(seat ? [{},buttons] : [buttons,{}]);
        let fresh;
        for(const e of w.events) {
          const flash=kaidenFlash(e);
          if(!flash) continue;
          fx.push(flash); scene.add(flash.mesh); fresh=flash;
          seen.add(seat+"/"+flash.mesh.name);
          if(e.move.meleeBranch==="finish") seen.add(seat+"/Scissor finish");
        }
        for(const shot of w.weapons.filter(s=>s.type==="bolt")) {
          if(!bolts.has(shot)) {
            const obj=weaponArt(shot);
            if(!obj.children[0]?.isMesh || !obj.children[1]?.isMesh) throw Error("Missing crescent body or rim");
            bolts.set(shot,obj); scene.add(obj);
            seen.add(seat+"/"+shot.m.variant);
          }
          placeWeapon(bolts.get(shot),shot);
        }
        for(const [shot,obj] of bolts) if(!w.weapons.includes(shot)) {
          disposeTransient(obj); bolts.delete(shot);
        }
        for(let i=fx.length-1;i>=0;i--) if(!tickKaidenFlash(fx[i],1/60)) {
          disposeTransient(fx[i].mesh); fx.splice(i,1);
        }
        if(!fx.length && !bolts.size) continue;
        const bolt=bolts.keys().next().value;
        const focus=(fresh?.mesh.position ?? bolt?.pos ?? b.pos).clone();
        const label=fresh?.mesh.name || (bolt?.m.variant==="crossCrescent" && bolt.age===4 ? "Cross crescents" : null);
        const blink=label==="Blink arrival";
        if(blink) {
          const ghosts=fresh.mesh.children.filter(child=>child.name==="Phantom");
          focus.addScaledVector(ghosts[0].position,.5);
        }
        focus.y+=fresh ? 1 : 0;
        camera.position.copy(focus).add(blink ? new Vector3(15,4,2) : new Vector3(3.2,1.9,5.4));
        camera.lookAt(focus);
        if(fresh || tick%4===0 || label) renderer.render(scene,camera);
        if(label && capture && !tiles.has(label)) {
          tiles.add(label); capture(label,tick);
        }
      }
      if(fx.length || bolts.size || scene.children.length) throw Error("Kaiden effects did not retire");
    }
    for(const seat of [0,1]) for(const motif of ["Blink arrival","Rush slash","Twin-sword star-cross",
      "Mirage launch","crossCrescent","mirageBackflip","Scissor finish"])
      if(!seen.has(seat+"/"+motif)) throw Error("Missing mirror effect "+seat+"/"+motif);
    renderer.getContext().finish();
    readings.push({...renderer.info.memory,programs:renderer.info.programs.length});
  }
  if(!readings.every(r=>JSON.stringify(r)===JSON.stringify(readings[0])))
    throw Error("Kaiden GPU counts changed after retirement "+JSON.stringify(readings));
  return readings;
}

export async function captureKaiden(w,step,take) {
  const [a,b]=w.f;
  const wait=(predicate,label)=>{
    for(let i=0;i<850;i++) { if(predicate()) return; step(); }
    throw Error("Kaiden showcase missed "+label);
  };
  function lineup(gap,key) {
    wait(()=>w.f.every(f=>!f.move && !f.stop && !f.land && !f.down && !f.wake && !f.stun && !f.dv) &&
      !w.weapons.length && a.available(key),key);
    a.pos.set(0,0,0); b.pos.set(0,0,gap);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    for(const f of w.f) f.vel.set(0,0,0);
  }
  lineup(13,"special_melee"); step(inputs["Blink arrival"]);
  wait(()=>w.events.some(e=>e.type==="warp"),"blink");
  await take("Blink · phantom trail","trail");
  wait(()=>w.events.some(e=>e.type==="hit" && e.move.rushFinish),"final thrust");
  await take("Sixteen cuts · final thrust","live");
  lineup(13,"special_shot"); step(inputs["Cross crescents"]);
  wait(()=>w.weapons.some(s=>s.type==="bolt" && s.age===4),"crossing lanes");
  await take("Cross crescents · lateral cut","wide");
  lineup(9,"special_melee"); step(inputs["Mirage launch"]);
  wait(()=>w.events.some(e=>e.type==="fire"),"vault apex");
  await take("Mirage · inverted launch","wide");
  for(const [dir,axis] of Object.entries({front:{z:1},left:{x:1},right:{x:-1},back:{z:-1}})) {
    lineup(dir==="back" ? 2 : 4,"melee");
    step({...axis,held:{melee:true}});
    wait(()=>a.struckAt.size>0,"route "+dir);
    await take(a.move.name,"pose");
    if(dir==="front") {
      for(let i=0;i<140 && a.move?.meleeBranch!=="finish";i++) step({held:{melee:true}});
      wait(()=>a.move?.meleeBranch==="finish" && a.struckAt.size>0,"scissor");
      await take("回轨双突 · confirmed cross","live");
    }
  }
}
