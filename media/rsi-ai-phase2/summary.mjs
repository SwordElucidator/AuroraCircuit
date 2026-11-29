import fs from "node:fs";
export function summarize(games) {
  const total={},rates={},angles=[0,0,0,0,0,0],damage={front:0,rear:0},first={front:0,rear:0};
  let minutes=0,maxSwitch=0,maxStall=0;
  for(const g of games){
    minutes+=g.frames*g.rows.length/3600;
    for(const j of g.firstKO)if(j!==null && g.rows.length===4)first[g.rows[j].role]++;
    for(const r of g.rows){
      for(const [k,n] of Object.entries(r))if(typeof n==="number")total[k]=(total[k]||0)+n;
      maxSwitch=Math.max(maxSwitch,r.switches*3600/g.frames);maxStall=Math.max(maxStall,r.longestStall);
      r.angles.forEach((n,i)=>angles[i]+=n);if(r.role!=="solo")damage[r.role]+=r.damageTaken;
    }
  }
  const round=n=>Math.round(n*100)/100;
  for(const k of ["jump","jumpBD","chainBD","zunda","links","fall","step","stepBreak","shield","oh","switches","awaken"])rates[k]=round(total[k]/minutes);
  return {minutes:round(minutes),blocked:round(100*total.blocked/total.releases),land:round(100*total.landingHits/total.hits),rates,first,damage,angles,maxSwitch:round(maxSwitch),maxStall,total};
}
if(import.meta.url===new URL("file:"+process.argv[1]).href){
  for(const file of process.argv.slice(2)){
    const games=JSON.parse(fs.readFileSync(file));
    if(games[0].newTeam==null){
      console.log(summarize(games));
      continue;
    }
    for(const size of [2,4]){
      const group=games.filter(g=>g.ids.length===size);
      const wins=group.filter(g=>g.newTeam===g.winner).length;
      console.log(size===2?"1v1":"2v2",wins+"/"+group.length);
    }
  }
}
