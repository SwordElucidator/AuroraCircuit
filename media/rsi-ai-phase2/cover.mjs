// Geometry regression: stage solids, four cardinal approaches for each authored cover.
import fs from "node:fs";
import {Match,prepare} from "../../web/combat.js";
import {Cpu} from "../../web/ai.js";
import {ArenaTerrain} from "../../web/arena-terrain.js";
import {visibleFrom} from "../../web/weapons.js";
const data=prepare(JSON.parse(fs.readFileSync(new URL("../../assets/game-data.json",import.meta.url))));
export function coverTrials(){
  const result=[];
  for(const [id,stage] of Object.entries(data.stages)){
    const terrain=new ArenaTerrain().setStage(stage,id);
    const usable=(x,z)=>Math.hypot(x,z)<stage.radius-1 && !terrain.solids.some(b=>b.min.y<1.85 && b.max.y>.15 &&
      x>b.min.x-.65 && x<b.max.x+.65 && z>b.min.z-.65 && z<b.max.z+.65);
    for(const [index,[x,z,width,depth]] of stage.cover.entries())for(const sign of [-1,1])for(const [dx,dz] of [[1,0],[0,1]]){
      const axis=dx?"x":"z";
      let setup;
      for(const shift of [0,-.25,.25]){
        if(setup)continue;
        const offset=(dx?width:depth)/2+2.5,lateral=shift*(dx?depth:width);
        const p=[x+sign*dx*offset+dz*lateral,0,z+sign*dz*offset+dx*lateral];
        const q=[x-sign*dx*offset+dz*lateral,0,z-sign*dz*offset+dx*lateral];
        if(usable(p[0],p[2])&&usable(q[0],q[2]))setup={...stage,P1Spawn:p,EnemySpawn:q};
      }
      if(!setup){result.push({id,index,axis,sign,skipped:"no valid ground approach"});continue;}
      const w=new Match(data,["melody","rin"],setup,terrain),[a,b]=w.f,cpu=new Cpu(4,()=>.61);
      const lane=()=>visibleFrom(w,a.pos.clone().setY(a.pos.y+1),b.pos.clone().setY(b.pos.y+1));
      if(lane()){result.push({id,index,axis,sign,skipped:"below chest line"});continue;}
      let open=0,attack=0;
      while(w.frame<660 && !attack){
        w.tick([cpu.sample(w,a)]);
        if(lane()){
          open||=w.frame;
          if(w.events.some(e=>e.a===a && e.type==="moveRelease"))attack=w.frame;
        }
      }
      result.push({id,index,axis,sign,open,attack});
    }
  }
  return result;
}
if(process.argv[1] && new URL(import.meta.url).pathname===process.argv[1]){
  const rows=coverTrials();fs.writeFileSync(process.argv[2]||new URL("./cover.json",import.meta.url),JSON.stringify(rows,null,2)+"\n");
  console.log(rows.length,"approaches,",rows.filter(r=>!r.skipped && !r.attack).length,"stalls,",rows.filter(r=>r.skipped).length,"geometrically inapplicable");
}
