import { Uint8BufferAttribute } from "three";

const hemisphere = [[.72,0],[0,.72],[-.72,0],[0,-.72],[0,0]];

// Probe the bind-pose surface on a padded 64³ grid. A short ray can leave the
// surface and hit another fold or lock. The padded border represents open air.
export function bakeCavity(geometry) {
  if (geometry.hasAttribute("cavity")) return;
  const {position, normal}=geometry.attributes;
  const values=new Uint8Array(position.count);
  const encoded=geometry.userData.cavityPairsV1;
  if (typeof encoded==="string" && encoded.length===4*Math.ceil(Math.ceil(values.length/2)/3)) {
    const pairs=atob(encoded);
    if(pairs.length===Math.ceil(values.length/2)) {
      for(let i=0;i<values.length;i++) values[i]=51*((pairs.charCodeAt(i>>1) >> ((i&1)*4)) & 15);
      geometry.setAttribute("cavity",new Uint8BufferAttribute(values,1,true));
      return;
    }
  }
  if (normal) {
    geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox;
    const scale=48/(Math.max(max.x-min.x,max.y-min.y,max.z-min.z)||1);
    const occupied=new Uint8Array(64**3), points=new Float32Array(position.count*3);
    const index=(x,y,z)=>(Math.floor(x)+8)*4096+(Math.floor(y)+8)*64+Math.floor(z)+8;
    for (let i=0;i<position.count;i++) {
      const k=i*3;
      points[k]=(position.getX(i)-min.x)*scale;
      points[k+1]=(position.getY(i)-min.y)*scale;
      points[k+2]=(position.getZ(i)-min.z)*scale;
      occupied[index(points[k],points[k+1],points[k+2])]=1;
    }
    for (let i=0;i<position.count;i++) {
      const k=i*3, x=points[k],y=points[k+1],z=points[k+2];
      const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i);
      const horizontal=Math.hypot(nx,nz);
      const tx=horizontal>.001?nz/horizontal:1, tz=horizontal>.001?-nx/horizontal:0;
      let blocked=0;
      for (const [u,v] of hemisphere) {
        const dx=nx+u*tx+v*ny*tz, dy=ny+v*(nz*tx-nx*tz), dz=nz+u*tz-v*ny*tx;
        if (occupied[index(x+2.1*dx,y+2.1*dy,z+2.1*dz)] ||
            occupied[index(x+3.6*dx,y+3.6*dy,z+3.6*dz)]) blocked++;
      }
      values[i]=blocked*51;
    }
  }
  geometry.setAttribute("cavity",new Uint8BufferAttribute(values,1,true));
}
