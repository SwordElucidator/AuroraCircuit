// Bind-space oval includes the chin, both eyes and the fringe in front of them.
// Lock the whole incident triangle, including coincident UV seam vertices.
import {headFrame} from "../web/head-region.js";

export function portraitLocks(id,xyz,indices) {
  const frame=headFrame(id),locked=new Uint8Array(xyz.length/3);
  if(!frame)return locked;
  const {center,across,up,front,width,height}=frame;
  for(let i=0;i<locked.length;i++){
    const x=xyz[3*i]-center.x,y=xyz[3*i+1]-center.y,z=xyz[3*i+2]-center.z;
    const side=(x*across.x+y*across.y+z*across.z)/width;
    const vertical=(x*up.x+y*up.y+z*up.z)/height;
    const depth=(x*front.x+y*front.y+z*front.z)/width;
    if(id==="sylvie" && xyz[3*i+1]>1.425 && Math.abs(xyz[3*i])<.205)locked[i]=1;
    if(id==="noel" && xyz[3*i+1]>1.48 && Math.abs(x)<.27)locked[i]=1;
    if((side/2.22)**2+((vertical+.12)/1.97)**2<1 && depth>-.96 && depth<1.55)locked[i]=1;
    // The cheek and the adjoining fringe are exposed in profile as the camera
    // passes the eye. Keep that narrow band continuous with the frontal oval.
    if(((Math.abs(side)-1.65)/.54)**2+((vertical+.18)/1.05)**2<1 &&
      depth>-1.52 && depth<.35)locked[i]=1;
  }
  // Topology repairs can leave unreferenced attribute records. Only incident
  // vertices belong to a drawable face.
  const core=locked.slice();
  locked.fill(0);
  for(let k=0;k<indices.length;k+=3){
    const a=indices[k],b=indices[k+1],c=indices[k+2];
    if(core[a]||core[b]||core[c])locked[a]=locked[b]=locked[c]=1;
  }
  return locked;
}
