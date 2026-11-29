// Sample the three octaves in the same advected space. Hardware interpolates all
// channels together; no dependent texture address is needed in the ray loop.
import { writeFile } from "node:fs/promises";
const size=64,period=8,field=new Uint8Array(period**3),bytes=new Uint8Array(size**3*4);
let seed=2903;
for(let i=0;i<field.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;field[i]=seed>>>24;}
function noise(x,y,z){
 const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
 const smooth=v=>v*v*(3-2*v);
 const a=smooth(x-ix),b=smooth(y-iy),c=smooth(z-iz);
 let value=0;
 for(let k=0;k<2;k++)for(let j=0;j<2;j++)for(let i=0;i<2;i++)
   value+=field[(((iz+k)&7)*8+((iy+j)&7))*8+((ix+i)&7)]*(i?a:1-a)*(j?b:1-b)*(k?c:1-c);
 return value/255;
}
for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 const a=x/8,b=y/8,c=z/8,i=4*((z*size+y)*size+x);
 const roll=noise(a+.6,b+4,c+7);
 const ex=a*2+2*roll+1,ey=b*2+roll-.9,ez=c*2-roll+4;
 bytes[i]=Math.round(255*roll);bytes[i+1]=Math.round(255*noise(ex,ey,ez));
 bytes[i+2]=Math.round(255*noise(ex*2+5,ey*2+.4,ez*2+1));bytes[i+3]=255;
}
await writeFile(new URL("../assets/vfx/blast-volume.bin",import.meta.url),bytes);
