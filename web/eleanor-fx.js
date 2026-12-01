import { IcosahedronGeometry, OctahedronGeometry } from "three";
import { crystalGlow, enamel, metal, plasma } from "./projectile-surface.js";

const brass=0xd9973d, gold=0xffdf91, opal=0xd8aeff;
const tau=Math.PI*2;

// The opaque latitude and meridian rings orbit the opal. A separate inclined
// gimbal carries the luminous rim so its axis can precess during flight.
export function astralPearl(model) {
  const core=model.part(new IcosahedronGeometry(.54,1),opal,crystalGlow);
  model.contactVertexCount=core.attributes.position.count;
  model.hoop(.68,.061,0,brass,.90);
  model.hoop(.78,.035,0,gold,-.94).rotateZ(.58);
  for (const side of [-1,1]) {
    model.part(new OctahedronGeometry(.105).translate(side*.68,0,0),gold,metal);
    model.hoop(.46,.027,side*.32,0x7b4a93,0,tau,enamel);
  }
}
export function pearlGimbal(model) {
  model.hoop(.84,.023,0,gold,1.03);
  for (let i=0;i<4;i++)
    model.part(new OctahedronGeometry(.077).scale(.8,1.5,.8)
      .translate(0,.84,0).rotateZ(i*Math.PI/2).rotateX(1.03),0xffefb9,plasma);
}

// Eight peaked rays around the flight axis. Alternating their lengths keeps
// the cardinal points legible both head-on and between the two crown rings.
export function crownDart(model) {
  model.gem(.26,2.32,opal,8,crystalGlow);
  for (let i=0;i<8;i++) {
    const length=i%2 ? .69 : 1.08;
    model.part(new OctahedronGeometry(1).scale(.145,length*.53,.13)
      .translate(0,length*.47,-.11).rotateZ(i*tau/8),i%2 ? brass : gold,metal);
  }
  model.hoop(.72,.034,-.11,brass,.25);
  model.gem(.115,1.7,0xffefa9,4,plasma).translate(0,0,.30);
}
export function crownHalo(model) {
  model.hoop(.77,.021,-.11,0xffe9aa,.25);
  model.hoop(.40,.023,-.37,0xbe87ff,-.48);
}

export const foilEngraving = `
  vec2 cell=abs(vec2(fract(strip.x*5.)-.5,strip.y-.65));
  float sigil=1.-smoothstep(.26,.32,sqrt(cell.x)+sqrt(cell.y)*.72);
  float seam=1.-smoothstep(.008,.025,abs(strip.y-.65));
  body=mix(body,core,clamp(sigil+.48*seam,0.,1.));
  edge=smoothstep(.89,.97,strip.y);
`;
