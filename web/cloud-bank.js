// Bake the rounded sunward faces once. Each cloud card then needs one filtered read.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from "three";

export function cloudBankTexture() {
  const width=256,height=128,bytes=new Uint8Array(width*height*4);
  // Centers and radii in card space. The low, wide shelf joins the taller turrets.
  const puffs=[[-.56,-.16,.35,.43],[-.31,.02,.34,.58],[-.06,.16,.33,.63],
    [.26,.01,.35,.55],[.52,-.14,.36,.37],[.01,-.23,.66,.39]];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x+.5)*2/width-1,v=(y+.5)*2/height-1;
    const scallop=.033*Math.sin(u*25+v*9)+.018*Math.sin(u*43-v*18);
    let cloud=0,light=0;
    for(const [cx,cy,rx,ry] of puffs){
      const dx=(u-cx)/rx,dy=(v-cy-scallop)/ry;
      const cap=1-dx*dx-dy*dy;
      if(cap<=0)continue;
      const z=Math.sqrt(cap),opacity=Math.min(1,cap*3.4);
      const face=Math.max(0,-.31*dx+.81*dy+.42*z);
      light=Math.max(light,opacity*(.24+.68*face+.08*z));
      cloud=Math.max(cloud,opacity);
    }
    const i=(y*width+x)*4;
    bytes[i]=Math.round(255*light);bytes[i+3]=Math.round(255*cloud);
  }
  const texture=new DataTexture(bytes,width,height);
  texture.generateMipmaps=true;texture.minFilter=LinearMipmapLinearFilter;texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
