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
  const fullPixels=quality<1 ? 921600 : quality>1 ? 2350000 : 1500000;
  // Four independent views share the same depth and colour surface. Keep
  // close-ups at full density in small windows and bound their combined fill.
  const pixels=grid ? (quality>1 ? 1408*792 : 1280*720) : fullPixels;
  const maxDpr=quality<1 ? 1 : quality>1 ? 1.5 : 1.25;
  return Math.min(dpr,maxDpr,Math.sqrt(pixels/Math.max(1,width*height)))*scale;
}

// The portrait and battle cameras share a CSS viewport. Spend additional
// samples only while a directed single-seat lens is actually on the screen.
export function portraitBackingRatio(quality,dpr,width,height,scale=1) {
  if(quality<1 || dpr<=1)return backingRatio(quality,dpr,width,height,false,scale);
  const pixels=quality>1 ? 5000000 : 4000000;
  return Math.min(dpr,2,Math.sqrt(pixels/Math.max(1,width*height)))*scale;
}
