// Local bind-space corrections measured on the front and three-quarter clay renders.
// Values are in metres. The support ends below the painted lower lip.
import {headFrame} from "../web/head-region.js";
const shapes={
  melody:   {chin:1.33, lift:.0023, width:.0018},
  polearm_z:{chin:1.55, lift:.0041, width:.0025},
  dual_k:   {chin:1.49, lift:.0021, width:.0016},
};
const smooth=(x,lo,hi)=>{const t=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));return t*t*(3-2*t);};
export function softenJaw(id,xyz,normals) {
  const shape=shapes[id];
  if(!shape)return 0;
  const {center,across,up,front,width,height}=headFrame(id);
  function field(x,y,z){
    const s=x/width,t=-y/height,d=z/width;
    const influence=smooth(t,1.085,shape.chin)*(1-smooth(t,shape.chin+.03,shape.chin+.44))
      *(1-smooth(Math.abs(s),.57,1.48))*smooth(d,-1.85,-.82)*(1-smooth(d,.35,.78));
    return [influence*shape.width*Math.tanh(s*2.6),influence*shape.lift*Math.exp(-1.15*s*s)];
  }
  let changed=0;
  for(let i=0;i<xyz.length;i+=3){
    const px=xyz[i]-center.x,py=xyz[i+1]-center.y,pz=xyz[i+2]-center.z;
    const dot=v=>v.x*px+v.y*py+v.z*pz;
    const x=dot(across),y=dot(up),z=dot(front);
    if(y> -height*1.085 || y< -height*(shape.chin+.44) || Math.abs(x)>width*1.48)continue;
    const [dx,dy]=field(x,y,z);
    if(!dx&&!dy)continue;
    // Inverse transpose of the local displacement Jacobian preserves authored normals.
    const eps=.00002,fx=field(x+eps,y,z),fy=field(x,y+eps,z),fz=field(x,y,z+eps);
    const a=1+(fx[0]-dx)/eps,b=(fy[0]-dx)/eps,c=(fz[0]-dx)/eps;
    const d=(fx[1]-dy)/eps,e=1+(fy[1]-dy)/eps,f=(fz[1]-dy)/eps;
    const nDot=v=>v.x*normals[i]+v.y*normals[i+1]+v.z*normals[i+2];
    const nx=nDot(across),ny=nDot(up),nz=nDot(front),det=a*e-b*d;
    const sx=(e*nx-d*ny)/det,sy=(a*ny-b*nx)/det,sz=nz-c*sx-f*sy;
    const len=Math.hypot(sx,sy,sz);
    for(const [k,axis] of ['x','y','z'].entries()){
      xyz[i+k]+=across[axis]*dx+up[axis]*dy;
      normals[i+k]=(across[axis]*sx+up[axis]*sy+front[axis]*sz)/len;
    }
    changed++;
  }
  return changed;
}
