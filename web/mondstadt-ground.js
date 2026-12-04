// Compact grass banks leave the east–west path and all four spawn lanes level.
const banks = [[-10,-16,19,13,2.5],[10,16,19,13,2.5],[-31,18,14,17,3.2],[31,-18,14,17,3.2]];
export function meadowHeight(x,z) {
  let height=0;
  for (const [cx,cz,w,d,h] of banks) {
    const t=1-((x-cx)/w)**2-((z-cz)/d)**2;
    if(t>0) height+=h*t*t;
  }
  return height;
}

// Sweep a ray along the same height field used by the render mesh and fighters.
export function meadowClearance(p,dir,limit,bottomOffset=0) {
  if (Math.min(p.y,p.y+dir.y*limit)-bottomOffset>4 || !Number.isFinite(limit)) return limit;
  const above=t=>p.y+t*dir.y-bottomOffset-meadowHeight(p.x+t*dir.x,p.z+t*dir.z);
  if(above(0)<-.002) return 0;
  let before=0;
  for(let end=Math.min(1,limit);end>before;end=Math.min(end+1,limit)) {
    if(above(end)<-.002) {
      let lo=before,hi=end;
      for(let i=0;i<9;i++) {const mid=(lo+hi)/2;if(above(mid)<0) hi=mid;else lo=mid;}
      return hi;
    }
    before=end;
  }
  return limit;
}
