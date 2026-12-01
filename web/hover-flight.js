// Surface following applies to the carrier. Its fired shots still intersect
// the first cover surface normally. Asking for support from the previous
// altitude also keeps the passage under an elevated deck open.
export function hoverStep(terrain,pos,next,clearance,contact) {
  const delta=next.clone().sub(pos);
  const speed=delta.length();
  if(speed<.00001) return false;
  const surface=terrain.height?.(next,pos) ?? terrain.floorBase ?? 0;
  const heightError=surface+clearance-pos.y;
  // Ease out of a dive before the hull reaches the roof or ground plane.
  next.y=Math.max(next.y,pos.y+Math.min(speed,heightError*.40));
  delta.copy(next).sub(pos);
  const length=delta.length();
  if(length<.00001) return false;
  delta.divideScalar(length);
  const margin=.06;
  const clear=terrain.clip?.(pos,delta,length+margin,contact) ?? length+margin;
  pos.addScaledVector(delta,Math.max(0,Math.min(length,clear-margin)));
  return clear<length+margin-.001;
}
