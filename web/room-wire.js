// Version 1. Bit positions are part of the protocol, independent of UI key order.
export const frameFormat = 1;
const actions = [
  "left", "right", "up", "down", "jump", "boost", "lock",
  "main_shot", "sub_shot", "special_shot", "melee", "special_melee", "awaken",
];
const scale = 1024;
export const networkAxis = n => Math.round(Math.max(-1, Math.min(1, n || 0)) * scale) / scale;

// Quantize only at the originating controller. Scaling by a power of two also
// preserves unquantized coordinates from legacy players in mixed rooms.
export function packInput(input) {
  let held = 0;
  for (let i = 0; i < actions.length; i++) if (input.held?.[actions[i]]) held |= 1 << i;
  const x = (input.x || 0) * scale, z = (input.z || 0) * scale;
  if (!input.press?.length && !input.directionTaps?.length && !input.releaseShot &&
      !input.subAxis && !input.specialShotAxis && !input.specialMeleeAxis) return held || x || z ? [held, x, z] : 0;
  const edges = {};
  if (input.press?.length) edges.press = input.press;
  if(input.chord) {
    edges.chord=input.chord;
    if(input.chordFrom) edges.chordFrom=input.chordFrom;
    if(input.chordWait!==undefined) edges.chordWait=input.chordWait;
  }
  if (input.directionTaps?.length) edges.directionTaps = input.directionTaps;
  if (input.releaseShot) edges.releaseShot = true;
  if (input.releaseShot && input.primaryTaps) edges.primaryTaps=input.primaryTaps;
  if (input.lockView) edges.lockView = input.lockView;
  if (input.subAxis) edges.subAxis = input.subAxis;
  if (input.specialShotAxis) edges.specialShotAxis = input.specialShotAxis;
  if (input.specialMeleeAxis) edges.specialMeleeAxis = input.specialMeleeAxis;
  return [held, x, z, edges];
}

export function unpackInput(packet) {
  if (packet === 0) return {held:{}, x:0, z:0};
  if (!Array.isArray(packet) || packet.length < 3) return null;
  const [bits, x, z, edges] = packet;
  if (!Number.isInteger(bits) || bits < 0 || bits >= (1 << actions.length)) return null;
  const held = {};
  for (let i = 0; i < actions.length; i++) if (bits & (1 << i)) held[actions[i]] = true;
  return {held, x:Number.isFinite(x) ? x / scale : 0, z:Number.isFinite(z) ? z / scale : 0,
    press:edges?.press, directionTaps:edges?.directionTaps, releaseShot:edges?.releaseShot,
    ...(edges?.releaseShot && edges.primaryTaps && {primaryTaps:edges.primaryTaps}),
    ...(edges?.chord && {chord:edges.chord,chordFrom:edges.chordFrom,chordWait:edges.chordWait}),
    ...(edges?.lockView && {lockView:edges.lockView}),
    subAxis:edges?.subAxis, ...(edges?.specialShotAxis && {specialShotAxis:edges.specialShotAxis}), specialMeleeAxis:edges?.specialMeleeAxis};
}

export const packFrames = (first, frames) => [first, ...frames.map(frame => frame.map(packInput))];
export const unpackFrames = ([first, ...frames]) => ({
  type:"frames", first, frames:frames.map(frame => frame.map(unpackInput)),
});
