// An authored screen can span several material batches and auxiliary depth
// passes. Keep only its instance slots; all permanent scenery stays static.
import {Color,Matrix4} from "three";

const hidden=new Matrix4().makeScale(0,0,0);
const damaged=new Color(0xef652e), tint=new Color();

export function registerCoverSlot(view,index,batch,slot,tintable=false) {
  if (index===undefined) return;
  const slots=view.coverSlots;
  if (!slots.has(index)) slots.set(index,[]);
  const matrix=new Matrix4(), color=tintable ? new Color() : null;
  batch.getMatrixAt(slot,matrix);
  if (color) batch.getColorAt(slot,color);
  slots.get(index).push({batch,slot,matrix,color});
}

export function showCoverHealth(slots,fraction) {
  for (const {batch,slot,matrix,color} of slots ?? []) {
    if (!fraction || fraction===1) {
      batch.setMatrixAt(slot,fraction ? matrix : hidden);
      batch.instanceMatrix.needsUpdate=true;
    }
    if (color && fraction>0) {
      batch.setColorAt(slot,tint.copy(color).lerp(damaged,.88*(1-fraction)));
      batch.instanceColor.needsUpdate=true;
    }
  }
}
