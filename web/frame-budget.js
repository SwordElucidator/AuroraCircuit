// Presentation only. Reduce shadow work first, then resize in infrequent
// steps so reallocating the canvas and post-process targets cannot itself hitch.
export class DuelFrameBudget {
  level=0;
  slow=0;
  spare=0;

  sample(seconds) {
    if (!(seconds>0 && seconds<=.1)) {
      this.slow=this.spare=0;
      return;
    }
    this.slow=seconds>.0195 ? this.slow+1 : 0;
    this.spare=seconds<=.0173 ? this.spare+1 : 0;
    if (this.slow>=(this.level ? 30 : 10)) {
      this.level=Math.min(4,this.level+1);
      this.slow=0;
    } else if (this.spare>=120) {
      this.level=Math.max(0,this.level-1);
      this.spare=0;
    }
  }
  get scale() { return 1-.06*Math.max(0,this.level-1); }
}

export function backingRatio(quality,dpr,width,height,grid,scale=1) {
  const pixels=quality<1 ? 921600 : quality>1 ? (grid ? 2073600 : 2350000) : 1500000;
  const maxDpr=quality<1 ? 1 : quality>1 ? 1.5 : 1.25;
  return Math.min(dpr,maxDpr,Math.sqrt(pixels/Math.max(1,width*height)))*scale;
}
