import {Vector3} from "three";

// Frame, depth, across, up. For attack, depth is a fraction of the profile zoom
// and the other axes are percentages of half the viewport height. For receive,
// all three axes are centimetres of camera travel; positive depth backs away.
// Signed lateral travel follows the blade's world-space sweep on each seat.
const styles={
  shot:{
    attack:[[0,1,0,0],[1,1,0,0],[2,.20,0,0],[4,0,0,0]],
    receive:[[0,1,0,0],[1,2,0,0],[3,0,0,0]],
  },
  drive:{
    attack:[[0,.65,0,0],[1,1,0,0],[2,1,0,0],[6,0,0,0]],
    receive:[[0,3,0,0],[2,19,0,0],[3,15,0,0],[6,0,0,0]],
  },
  beam:{
    attack:[[0,.25,0,0],[1,.72,0,0],[2,1,0,0],[3.4,1,0,0],[5,0,0,0]],
    receive:[[0,.8,0,0],[2,4.5,0,0],[3.4,4.5,0,0],[5,0,0,0]],
  },
  blast:{
    attack:[[0,.42,0,0],[2,1,0,1.4],[4,-.21,0,-.65],[6,.12,0,.20],[8,0,0,0]],
    receive:[[0,5,0,2],[2,36,0,10],[4,-8,0,-4],[6,3,0,1],[8,0,0,0]],
  },
  pulse:{
    attack:[[0,-.52,0,0],[1,-.52,0,0],[3,1,0,0],[6,0,0,0]],
    receive:[[0,-4,0,0],[1,-4,0,0],[3,18,0,0],[6,0,0,0]],
  },
  jab:{
    attack:[[0,1,0,.45],[1,1,0,.83],[2,-.14,0,-.25],[4,0,0,0]],
    receive:[[0,2.5,0,.8],[1,8,0,2.5],[2,-1.4,0,-.7],[4,0,0,0]],
  },
  cut:{
    attack:[[0,.45,-.5,0],[1,1,.9,0],[2,.58,1.65,0],[4,0,0,0]],
    receive:[[0,1,-1,0],[1,2,4.5,0],[2,2,12,0],[4,0,0,0]],
  },
  thrust:{
    attack:[[0,.4,0,0],[1,1,0,0],[2.5,1,0,0],[3.5,.08,0,0],[5,0,0,0]],
    receive:[[0,1,0,0],[1,16,0,0],[2.5,16,0,0],[3.5,1,0,0],[5,0,0,0]],
  },
  heavy:{
    attack:[[0,.7,-.55,.3],[1,1,.75,.7],[3,.82,3.8,.25],[5,.2,.85,-.45],[8,0,0,0]],
    receive:[[0,5,-2,1],[1,9,5,2],[3,19,25,-1],[5,4,6,-2],[8,0,0,0]],
  },
  smash:{
    attack:[[0,1,0,1.2],[1,1,0,1.2],[3,.88,0,.85],[5,-.22,0,-.8],[8,0,0,0]],
    receive:[[0,9,0,2.5],[1,31,0,7],[3,27,0,5],[5,-4,0,-2.5],[8,0,0,0]],
  },
  slam:{
    attack:[[0,.58,0,.55],[1,1,0,-2.8],[2,.88,0,-4.6],[4,.30,0,1.15],[8,0,0,0]],
    receive:[[0,4,0,2],[1,8,0,-13],[2,14,0,-25],[4,4,0,8],[8,0,0,0]],
  },
};

const sweep=new Vector3();
export function sampleImpactCamera(fx,frame,role,lens,out) {
  const keys=styles[fx.profile]?.[role],age=frame-(fx.lensFrame ?? fx.frame);
  if (!keys || !fx.confirmed || fx.kickMuted || fx.kind==="armor" || fx.fireCut ||
      !(age>=0 && age<keys[keys.length-1][0])) return false;
  let i=1;
  while (i<keys.length-1 && age>keys[i][0]) i++;
  const a=keys[i-1],b=keys[i],t=(age-a[0])/(b[0]-a[0]);
  out.set(a[2]+(b[2]-a[2])*t,a[3]+(b[3]-a[3])*t,a[1]+(b[1]-a[1])*t);
  if (out.x) {
    if (fx.bladeSweep?.lengthSq()) sweep.copy(fx.bladeSweep);
    else sweep.set(fx.direction.z,0,-fx.direction.x);
    out.x*=sweep.transformDirection(lens.matrixWorldInverse).x;
  }
  return true;
}
