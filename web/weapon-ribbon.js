import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  DoubleSide,
  DynamicDrawUsage,
  Color,
  Vector3,
} from "three";
import { crimsonEngraving } from "./seraphina-fx.js";
import { contactMove } from "./move-style.js";
import { musicEngraving } from "./cafe-music-fx.js";
import { frostRibbonEngraving } from "./selene-fx.js";
import { kunaiEngraving } from "./yukino-fx.js";
import { foilEngraving } from "./eleanor-fx.js";
import { chloeSwordLength } from "./chloe.js";
import { spectrumRibbonFragment } from "./melody-fx.js";

const hilt = new Vector3(),
  point = new Vector3(),
  local = new Vector3(), white = new Color(0xfff8e6);
const sizes = {
  gi_lumine:[.09,.94],
  ak_amiya:[1.10,2.275],
  sylvie:[.15,1.24],
  meridian:[.015,.29],
  noel:[.10,1.12],
  yura:[.16,.96],
  rin: [.09,1.10],
  melody: [.09,1.32],
  eleanor: [.07,1.98],
  chloe: [.12,chloeSwordLength],
  caster_a: [0.84, 1.49],
  dual_k: [0.4, 1.3],
  polearm_z: [0.86, 1.78],
  knight_x: [0.43, 1.92],
  pyro_f: [.19, .78],
  mecha_s_human: [0, 0],
};

function style(core,mid,ink,frequency,erosion) { return {core,mid,ink,frequency,erosion}; }
const rose = style(0xfff3ed,0xf265a4,0x761f50,14,.30);
export const ribbonStyles = {
  gi_lumine:style(0xfff2c4,0xebc579,0x74664b,15,.28),
  ak_amiya:{...style(0xffbc77,0xe54722,0x713340,11,.66),
    engraving:"alpha*=.64*smoothstep(.20,.95,strip.y)*(1.-smoothstep(.16,.90,strip.x));"},
  caster_a:{...style(0xe9ffff,0x60ffef,0x182863,17,.27),engraving:frostRibbonEngraving},
  dual_k:style(0xf0fcff,0x71e8ff,0x38248c,26,.43),
  polearm_z:style(0xffe690,0xe74823,0x8d1231,16,.24),
  mecha_s:rose, mecha_s_human:rose, mecha_s_mecha:rose,
  knight_x:{...style(0xffe9ad,0xe42052,0x340f33,11,.41),engraving:crimsonEngraving},
  pyro_f:{...style(0xf7ffff,0x77cfff,0x273a72,21,.36),engraving:kunaiEngraving},
  chloe:style(0xe4fff6,0x46dfbd,0x0e6290,20,.30),
  eleanor:{...style(0xfff6ca,0xeaae50,0x513272,12,.20),engraving:foilEngraving},
  melody:style(0xf3ffff,0x64f4ff,0x924bf6,16,.27),
  rin:style(0xfff1cc,0xff855a,0x85273c,19,.46),
  suzune:{...style(0xfff3db,0xf186af,0x398f83,15,.22),engraving:musicEngraving},
  sylvie:style(0xf3fff3,0x52ffb5,0x227c5a,14,.35),
  meridian:style(0xf3ffff,0x85bfff,0x49356b,7,.19),
  noel:style(0xf6ffff,0x71edff,0xfaafd8,13,.32),
  yura:style(0xfaf2ff,0xc195ee,0x47377e,11,.38),
};
const fallbackStyle=style(0xf0fcff,0x78bcff,0x5433ab,23,.48);
const ribbonMaterials = new Map();
export function ribbonMaterial(id) {
  const profile = ribbonStyles[id] ?? fallbackStyle;
  if (ribbonMaterials.has(profile)) return ribbonMaterials.get(profile);
  const mat = new ShaderMaterial({
    side:DoubleSide, forceSinglePass:true, transparent:true, depthWrite:false,
    vertexColors:true, toneMapped:false,
    defines:profile===rose ? {ROSE_EDGE:1} : id==="knight_x" ? {CRIMSON_EDGE:1} : id==="pyro_f" ? {FROST_EDGE:1} : id==="chloe" ? {CYBER_EDGE:1} : {},
    uniforms:{
      core:{value:new Color(profile.core)}, mid:{value:new Color(profile.mid)}, ink:{value:new Color(profile.ink)},
      bladeDye:{value:id === "dual_k" ? 1 : 0}, frequency:{value:profile.frequency}, erosion:{value:profile.erosion},
    },
    vertexShader:`
      varying vec4 dye;
      varying vec2 strip;
      void main(){ dye=color; strip=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`
      uniform vec3 core,mid,ink;
      uniform float frequency,erosion,bladeDye;
      varying vec4 dye;
      varying vec2 strip;
      void main(){
        float edge=smoothstep(.83,.98,strip.y);
        float comb=.5+.5*cos(strip.y*frequency*6.283+strip.x*8.+1.8*sin(strip.x*7.));
        float streak=smoothstep(.30,.85,comb);
        float alpha=dye.a*(1.-erosion*strip.x*(1.-streak));
        vec3 body=mix(ink,mix(dye.rgb,mid,.54),smoothstep(.09,.65,strip.y));
        body=mix(body,dye.rgb*(.52+.48*strip.y),bladeDye);
        #ifdef CRIMSON_EDGE
          body=mix(ink,mid,.32+.68*streak);
          edge=smoothstep(.89,.98,strip.y);
        #endif
        #ifdef FROST_EDGE
          body=mix(mid,ink,(1.-smoothstep(.12,.73,strip.y))*(.48+.52*streak));
          edge=smoothstep(.91,.975,strip.y);
        #endif
        #ifdef CYBER_EDGE
          float tooth=abs(fract(strip.x*8.)-.5);
          float filament=1.-smoothstep(.008,.036,abs(strip.y-.58-.18*tooth));
          body=mix(ink,mid,.19+.81*strip.y)+filament*core;
          edge=smoothstep(.93,.99,strip.y);
        #endif
        ${id==="melody" ? spectrumRibbonFragment : ""}
        #ifdef ROSE_EDGE
          float thorn=abs(fract(strip.x*7.)-.5)*2.;
          float vine=smoothstep(.025,.080,abs(strip.y-.60-.19*thorn));
          body=mix(core,mix(ink,mid,.30+.70*strip.y),vine);
          alpha*=smoothstep(.05,.32,strip.y+.15*thorn);
        #endif
        ${profile.engraving ?? ""}
        vec3 rgb=mix(body,core,edge)+.16*streak*strip.y;
        gl_FragColor=vec4(rgb,alpha);
        #include <colorspace_fragment>
      }`
  });
  mat.userData.reusable=true;
  ribbonMaterials.set(profile,mat);
  return mat;
}

export function buildRibbon(root, id, index) {
  const capacity=id==="polearm_z" ? 32 : 16;
  const geometry = new BufferGeometry();
  const position = new Float32BufferAttribute(capacity * 9, 3);
  const colour = new Float32BufferAttribute(capacity * 12, 4);
  geometry.setAttribute("position", position.setUsage(DynamicDrawUsage));
  geometry.setAttribute("color", colour.setUsage(DynamicDrawUsage));
  const triangles = [];
  for (let i = 0; i < capacity - 1; i++) {
    const a = 3 * i;
    for (const j of [a,a+1]) triangles.push(j,j+1,j+3, j+1,j+4,j+3);
  }
  geometry.setIndex(triangles);
  geometry.setDrawRange(0, 0);
  const uv = new Float32BufferAttribute(capacity*6,2);
  geometry.setAttribute("uv",uv.setUsage(DynamicDrawUsage));
  const mesh = new Mesh(geometry,ribbonMaterial(id));
  mesh.name = "WeaponEdgeRibbon";
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 2;
  root.add(mesh);
  return {
    mesh,
    low: sizes[id]?.[0] ?? .08,
    high: index && id==="pyro_f" ? .63 : index && id === "dual_k" ? 1.17 : (sizes[id]?.[1] ?? 1),
    samples: Array.from({ length: capacity }, () => ({ time: 0, base: new Vector3(), tip: new Vector3() })),
    count: 0,
    head: 0,
    bearing: new Vector3(),
    tint: new Color(),
    edge: new Color(),
  };
}

// Sample the outer part of the actual cutting edge in world space. Resampling
// a frozen combat clock replaces its newest sample; it never grows another strip.
export function traceEdge(cur, gear, a) {
  const trail = gear.ribbon,
    capacity = trail.samples.length,
    remote = cur.swordArm,
    m = remote ? remote.cutMove : a.move,
    time = remote ? remote.age : a.time,
    frame = remote ? remote.age : a.frame,
    anchor = remote ? remote.pos : a.pos,
    mesh = trail.mesh;
  mesh.visible = false;
  if (
    !gear.group.visible ||
    (m?.variant==="shadowSword" && frame<m.startup_ticks-1) ||
    (remote ? remote.phase !== "slash" :
      (!contactMove(m) && m?.variant!=="dragonVaultSlam") || frame < m.startup_ticks * 0.42 ||
      frame > m.startup_ticks + m.active_ticks + 3 || a.stun || a.down) ||
    a.dead
  ) {
    trail.count = 0;
    return;
  }
  if (cur.rig?.id==="suzune") {
    // Fan out from the picking wrist across the soundboard, following its real stroke.
    cur.rig.limbs[1].tip.getWorldPosition(hilt);
    gear.group.localToWorld(point.set(-.34,.08,.74));
  } else if (gear.links) {
    gear.links.at(-3).getWorldPosition(hilt);
    gear.links.at(-1).localToWorld(point.set(0, 0.31, 0));
  } else if (m.variant==="reverseIai" && gear.blade) {
    gear.group.localToWorld(hilt.set(0,trail.low,0));
    gear.blade.localToWorld(point.set(0,.98,0));
  } else {
    const branch=cur.rig?.id==="dual_k" && m.meleeBranch;
    const flare=branch==="finish" ? .42 : branch==="front" ? .30 : 0;
    gear.group.localToWorld(hilt.set(0, trail.low-flare, 0));
    gear.group.localToWorld(point.set(m.variant==="shadowSword" ? .182 : 0, trail.high+flare, 0));
  }
  const previous = trail.samples[trail.head],
    dt = time - previous.time;
  if (
    (m.teleport_strike && a.frame >= m.startup_ticks && trail.frame < m.startup_ticks) ||
    trail.move !== m ||
    dt < 0 ||
    dt > 2.1 ||
    frame < trail.frame ||
    anchor.distanceToSquared(trail.bearing) > 2.25
  )
    trail.count = 0;
  if (!trail.count || dt > 0.001) {
    trail.head = (trail.head + 1) % capacity;
    trail.count = Math.min(capacity, trail.count + 1);
  }
  const current = trail.samples[trail.head];
  current.base.copy(hilt);
  current.tip.copy(point);
  current.time = time;
  trail.move = m;
  trail.frame = frame;
  trail.bearing.copy(anchor);
  if (trail.count < 2) return;
  const { position, color, uv } = mesh.geometry.attributes;
  trail.tint.fromArray(m.visual_color);
  if(cur.rig?.id==="dual_k") trail.tint.set(gear===cur.gear[1] ? 0xab66ff : 0x36eeff);
  if(cur.rig?.id==="melody") trail.tint.set(gear===cur.gear[1] ? 0xbd93ff : 0x77faff);
  if(cur.rig?.id==="pyro_f") trail.tint.set(gear===cur.gear[1] ? 0xb1a7ff : 0x72e4ff);
  trail.edge.copy(trail.tint).lerp(white,.75);
  const longCross=cur.rig?.id==="dual_k" && (m.meleeBranch==="finish" || m.meleeBranch==="front");
  const lifetime = m.swordStroke ? 10 : m.lilyBeat==="lasso" || m.whipSweepDeg ? 9 : m.spearStroke==="wheel" ? capacity : longCross ? 8 : m.travel?.swordPass ? 9 : m.variant==="twinRush" ? 4 : m.move_id === "melee_3" || m.move_id === "special_melee" ? 6 : 4.5;
  let used = 0,
    travel = 0;
  for (let i = 0; i < trail.count; i++) {
    const sample = trail.samples[(trail.head - i + capacity) % capacity],
      age = (time - sample.time) / lifetime;
    if (age >= 1) break;
    travel = Math.max(travel, sample.tip.distanceToSquared(point));
    const alpha = (1 - age) ** 1.6;
    for (let edge = 0; edge < 3; edge++) {
      local.lerpVectors(sample.base,sample.tip,edge === 0 ? 0 : edge === 1 ? .83 : 1);
      if (longCross && m.meleeBranch==="front") {
        // Flare the older end of each streak outwards from the piercing point.
        local.addScaledVector(a.face,-age*.52);
        local.x+=a.face.z*(gear===cur.gear[1] ? 1 : -1)*age*.37*edge;
        local.z-=a.face.x*(gear===cur.gear[1] ? 1 : -1)*age*.37*edge;
      }
      cur.root.worldToLocal(local);
      const j = 3 * i + edge;
      uv.setXY(j,age,edge===2 ? 1 : edge*.83);
      position.setXYZ(j, local.x, local.y, local.z);
      const c=edge===2 ? trail.edge : trail.tint;
      color.setXYZW(j, c.r,c.g,c.b,alpha*(edge===0 ? .035 : edge===1 ? .66 : .95));
    }
    used++;
  }
  if (used < 2 || travel < 0.0009) return;
  position.needsUpdate = color.needsUpdate = uv.needsUpdate = true;
  mesh.geometry.setDrawRange(0, (used - 1) * 12);
  mesh.visible = true;
}
