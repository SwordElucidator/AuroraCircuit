import {elementArt,placeElementArt} from "./lumine-art.js";
import {bindBeamArt,placeBindBeam} from "./chloe-art.js";
import {placeChimeraColumn} from "./originium-art.js";
import {meridianPayload,placeMeridianPayload} from "./meridian-fx.js";
import { buildPrismSight, placePrismSight, starBead } from "./selene-fx.js";
import { flyingSilverSword } from "./held-gear.js";
import { crimsonSigil, runicSword, placeRunicSword } from "./seraphina-fx.js";
import { decoyAura, iceCrystal } from "./ice-crystal.js";
import { frostWheelArt } from "./yukino-fx.js";
import { cafeArt, placeCafeArt } from "./cafe-music-fx.js";
import { courtArt, placeCourtArt } from "./court-magic-art.js";
// Local +Z is the flight axis. Visible cores use alpha blending so they remain
// legible in daylight. Only the thin outer light uses additive blending.
import * as T from "three";
import { buildAtomicBlast, placeAtomicBlast } from "./atomic-blast-art.js";
import { cel } from "./anime-modeling.js";
import { particleFamilies, sampleShotParticles, shotParticles } from "./shot-particles.js";
import { projectileModel } from "./projectile-models.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { beamMaterial, beamDyes } from "./projectile-beam.js";
import { buildThunderWave, placeThunderWave } from "./thunder-wave-art.js";
// A tapered ribbon gives a slash a narrow tip and a fading, curved tail.
function slashRibbon() {
  const vertices = [],
    indices = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40,
      a = (0.1 + t * 1.34) * Math.PI,
      width = 0.16 * Math.sin(Math.PI * t) ** 0.7;
    for (const radius of [1 - width, 1])
      vertices.push(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    const k = 2 * i;
    if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  return g;
}
const orb = new T.SphereGeometry(1, 16, 10),
  crystal = new T.OctahedronGeometry(1),
  ring = new T.TorusGeometry(1, 0.065, 7, 40),
  beamTube = new T.CylinderGeometry(1,1,1,32,1,true),
  angelTube = new T.CylinderGeometry(1,1,1,24,2,true),
  trail = slashRibbon();
for (const g of [
  orb,
  crystal,
  ring,
  beamTube,
  angelTube,
  trail,
])
  g.userData.reusable = true;
// Bake each end into one draw. Both emitters keep their thickness as the
// simulated beam changes length against moving targets and cover.
const beamEnds = new Map();
function beamEndGeometry(rings, corona, character) {
  const hex=character==="caster_a", dragon=character==="polearm_z";
  const gothic=character==="knight_x";
  const key = corona ? "corona" : gothic ? "gothic" : dragon ? "dragonCrest" : hex ? "hex" : rings;
  if (beamEnds.has(key)) return beamEnds.get(key);
  const parts = [orb.clone().scale(.33,.27,.33)];
  for (let i=0; i<rings; i++) {
    const radius = corona ? 1.18 : 1.03+.15*i;
    const hoop = new T.TorusGeometry(radius,hex ? .048 : .035,5,hex ? 6 : 32).rotateX(Math.PI/2);
    if (hex) hoop.rotateY(i*Math.PI/6);
    parts.push(hoop.translate(0,corona ? 0 : .33*i,0));
  }
  if (corona) for (let i=0; i<8; i++) {
    const vane = new T.SphereGeometry(1,4,3).scale(.37,.06,.055).translate(1.02,0,0);
    parts.push(vane.rotateY(i*Math.PI/4));
  }
  if (gothic) for(let i=0;i<8;i++) {
    // Eight lancet windows stand between the two muzzle rings.
    const arch=new T.TorusGeometry(.25,.028,4,4).scale(.67,1.20,1)
      .translate(0,1.03,0).rotateZ(i*Math.PI/4).rotateX(Math.PI/2);
    parts.push(arch);
  }
  if (dragon) for (let i=0;i<6;i++) {
    const angle=i*Math.PI/3;
    const crest=new T.TorusGeometry(.27,.057,5,12,Math.PI*1.30)
      .rotateZ(-.68).translate(1.18,.02,0).rotateX(Math.PI/2).rotateY(angle);
    const horn=new T.ConeGeometry(.088,.52,5).rotateZ(-.72)
      .translate(1.37,.11,.03).rotateX(Math.PI/2).rotateY(angle);
    parts.push(crest,horn);
  }
  const g = mergeGeometries(parts);
  g.userData.reusable = true;
  beamEnds.set(key,g);
  return g;
}
const forward = new T.Vector3(0, 0, 1);
function part(
  group,
  geometry,
  color,
  x,
  y,
  z,
  sx,
  sy,
  sz,
  alpha = 1,
  add = false,
) {
  const material =
    alpha === 1
      ? cel(color, !!geometry.attributes.color, 0.17)
      : new T.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: alpha,
          depthWrite: false,
          blending: add ? T.AdditiveBlending : T.NormalBlending,
          side: T.DoubleSide,
        });
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  group.add(m);
  return m;
}
export function payloadShape(m) {
  const art = m.projectile_visual_style || "";
  if (m.variant==="satellitePulse") return "telemetryDart";
  if (m.variant==="overheadPulse") return "prismSlug";
  if (m.arc_visual) return "crescent";
  if (art.includes("katana")) return "blade";
  if (art === "cafe_note") return m.variant==="minorChord" ? "sixteenths" : "quaver";
  if (art === "saya_wave") return "crescent";
  if (art.includes("rose_petal")) return "rose";
  if (art === "rose_rocket") return "rocket";
  if (art === "dragon_snipe") return "snipe";
  if (art.includes("missile")) return "missile";
  if (art.includes("vulcan")) return "round";
  if (art.includes("ice_orb") || art === "astral_pearl") return "orb";
  if (art === "twin_blade_flash_streak") return "flashCrescent";
  if (art === "twin_blade_lightning") return "lightning";
  if (art.includes("holy_")) return "sword";
  if (art==="frost_kunai") return "forkedKunai";
  if (art==="frost_shard_bolt") return "kunai";
  return "lance";
}
const cafePayload = s => s.type==="cafeStage" || s.type==="resonanceDome" || s.type==="duetPick";
export function weaponArt(s, floor = 0) {
  if (["bolt","gravityWell"].includes(s.type) && s.m?.element) return elementArt(s);
  if(s.type==="mirrorReturn") {
    const sight=new T.Group();
    const line=new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3(0,0,1)]);
    sight.add(new T.Line(line,new T.LineBasicMaterial({color:0xffdf70,toneMapped:false})));
    return sight;
  }
  if(s.type==="beamTail" && s.volley) return bindBeamArt();
  if (s.type==="repulseFront" || (s.type==="gravityWell" && s.m.variant==="meridianWell") || (s.type==="bolt" && s.m.variant==="meridianPoint")) return meridianPayload(s);
  if (s.type==="frostTempest") return frostWheelArt();
  if (s.m.projectile_visual_style==="star_bead") {
    return starBead(s.index);
  }
  if (s.swordOwner) {
    const group=new T.Group(), blade=flyingSilverSword();
    blade.rotation.x=Math.PI/2;
    blade.scale.setScalar(1.4);
    blade.position.z=-.84;
    const dust=shotParticles(s,new T.Color(0x49abff),[0x268aff,11,.65,.58,-1.8,
      particleFamilies.ice,{edgeColor:0x4383ff,secondaryFamily:particleFamilies.stars}]);
    group.userData.particles=dust;
    group.add(blade,dust);
    group.userData.solidParts=[blade];
    return group;
  }
  if (s.m.variant==="runicSwordSalvo") {
    return runicSword(s);
  }
  if (s.type==="frostDecoy") {
    const group=new T.Group(), aura=decoyAura();
    group.add(iceCrystal("frostDecoy"),aura);
    group.userData.aura=aura;
    return group;
  }
  if (s.type === "blast") return buildAtomicBlast(floor);
  if (s.type === "bolt" && s.m.projectile_visual_style === "thunder_wave") return buildThunderWave(s);
  if (cafePayload(s)) return cafeArt(s);
  if(s.type==="ward" || s.type==="gravityWell") return courtArt(s);
  const group = new T.Group(),
    m = s.m,
    tint = m.variant === "fullSpectrum"
      ? new T.Color(s.index===0 ? 0x82feff : s.index<3 ? 0x984cfd : 0x06a8e6)
      : new T.Color().fromArray(
        s.type!=="beam" && s.type!=="beamTail" && s.index % 2 && m.burst_alt_visual_color[3]
          ? m.burst_alt_visual_color : m.visual_color,
      );
  // Use the resource hue on the opaque silhouette and a paler centre.
  const core = tint.clone().lerp(new T.Color(0xffffff), 0.66);
  const add = (g, c, x, y, z, sx, sy, sz, opacity, glow) =>
    part(group, g, c, x, y, z, sx, sy, sz, opacity, glow);
  if (s.type === "beam" || s.type === "beamTail") {
    const characterId=s.a?.def?.character_id;
    const shaft = new T.Mesh(characterId==="mecha_s" || characterId==="meridian" ? angelTube : beamTube,beamMaterial(tint,characterId));
    if (m.variant==="fullSpectrum") shaft.material.uniforms.dye.value.copy(tint);
    group.add(shaft);
    group.userData.beam = shaft;
    const character=s.a?.def?.character_id, profile = beamDyes[character];
    group.userData.muzzleRings = add(beamEndGeometry(profile?.muzzleRings ?? 2,false,character),
      character==="knight_x" ? 0xffca80 : character==="polearm_z" ? 0xffcf65 : shaft.material.uniforms.dye.value,0,-.5,0,1,1,1,.78);
    group.userData.impactCorona = add(beamEndGeometry(1,true),
      shaft.material.uniforms.edge.value,0,.5,0,1,1,1,.79);
    for (const end of [group.userData.muzzleRings,group.userData.impactCorona]) {
      end.material.forceSinglePass=true;
      end.material.toneMapped=false;
    }
    if(m.variant==="giltRay") {
      const gilt=new T.MeshBasicMaterial({color:0xfff0b0,toneMapped:false});
      const seal=new T.Group(); group.add(seal); seal.position.y=-.5;
      const face=part(seal,ring,tint,0,0,0,.45,.45,.45,.92);face.rotation.x=Math.PI/2;
      for(let i=0;i<6;i++) {
        const angle=i*Math.PI/3, glint=new T.Mesh(crystal,gilt);
        glint.position.set(.44*Math.cos(angle),0,.44*Math.sin(angle));
        glint.scale.set(.045,.035,.045);seal.add(glint);
      }
      group.userData.giltSeal=seal;
    }
    if (m.variant === "flankBeams") {
      const emitter = new T.Group();
      projectileModel(emitter,{...s,type:"funnel"},tint);
      emitter.children[0].rotation.x=-Math.PI/2;
      group.add(emitter);
      group.userData.emitter = emitter;
    }
  } else if (s.type === "wardCharge") {
    const boundary=add(ring,tint,0,0,0,1,1,.3,.45);
    boundary.rotation.x=Math.PI/2;
  } else if (s.type === "trap") {
    group.add(crimsonSigil());
  } else if (s.type === "funnel") {
    projectileModel(group,s,tint);
    if (m.prismVolley) {
      group.userData.sight=buildPrismSight();
      group.add(group.userData.sight);
    }
  } else {
    group.userData.shape = payloadShape(m);
    projectileModel(group,s,tint);
  }
  return group;
}
export function placeWeapon(obj, s) {
  if (obj.userData.element) return placeElementArt(obj,s);
  if(s.type==="mirrorReturn") {
    obj.position.copy(s.pos);obj.quaternion.setFromUnitVectors(forward,s.dir);
    obj.children[0].scale.z=s.length;
    return;
  }
  if(s.type==="beamTail" && s.volley) {
    obj.position.copy(s.pos);
    obj.quaternion.setFromUnitVectors(forward,s.dir);
    placeBindBeam(obj,s.length,s.age);
    return;
  }
  if (s.type==="repulseFront" || (s.type==="gravityWell" && s.m.variant==="meridianWell") || (s.type==="bolt" && s.m.variant==="meridianPoint")) return placeMeridianPayload(obj,s);
  if (s.type==="frostTempest") {
    obj.material.uniforms.tick.value=s.age;
    obj.position.copy(s.pos);
    obj.quaternion.setFromUnitVectors(forward,s.dir);obj.rotateZ(s.age*.16);
    obj.scale.setScalar(s.modelScale ?? s.radius);
    return;
  }
  if (s.m.projectile_visual_style==="star_bead") {
    obj.position.copy(s.pos);
    obj.scale.setScalar(s.modelScale ?? s.radius);
    return;
  }
  if (s.swordOwner) {
    obj.position.copy(s.pos);
    obj.quaternion.setFromUnitVectors(forward,s.dir);
    obj.rotateZ(s.age*.14);
    sampleShotParticles(obj.userData.particles,s);
    return;
  }
  if (s.m.variant==="runicSwordSalvo") {
    placeRunicSword(obj,s);
    return;
  }
  if (s.type === "blast") { placeAtomicBlast(obj,s); return; }
  if (s.type === "bolt" && s.m.projectile_visual_style === "thunder_wave") {placeThunderWave(obj,s);return;}
  if (cafePayload(s)) { placeCafeArt(obj,s); return; }
  if(s.type==="ward" || s.type==="gravityWell") {placeCourtArt(obj,s);return;}
  obj.position.copy(s.pos);
  if (s.type==="frostDecoy") {
    obj.rotation.y=Math.atan2(s.dir.x,s.dir.z);
    const aura=obj.userData.aura;
    aura.position.y=.045;
    aura.rotation.y=s.age*.043;
    aura.scale.setScalar(s.age < s.armTicks ? .50+.40*s.age/s.armTicks : .94+.045*Math.sin(s.age*.14));
    return;
  }
  if (obj.children[0]?.material?.defines?.SELENE_AURORA) obj.userData.crystalAge=s.age;
  if (s.type === "beam" || s.type === "beamTail") {
    obj.position.addScaledVector(s.dir, s.length / 2);
    obj.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP, s.dir);
    obj.scale.set(s.radius, s.length, s.radius);
    const length = Math.max(.001,s.length);
    obj.userData.beam.material.uniforms.age.value=s.age;
    obj.userData.beam.material.uniforms.span.value=s.length;
    if (obj.userData.giltSeal) {
      obj.userData.giltSeal.scale.set(1/s.radius,1/length,1/s.radius);
      obj.userData.giltSeal.rotation.y=s.age*.045;
    }
    const {muzzleRings,impactCorona} = obj.userData;
    muzzleRings.visible=s.type!=="beamTail";
    if(obj.userData.emitter) obj.userData.emitter.visible=muzzleRings.visible;
    const pulse = 1+.09*Math.sin(s.age*.62);
    const angel = s.a?.def?.character_id==="mecha_s";
    const spatial=s.m.variant==="meridianNull";
    const iris = spatial ? Math.min(s.radius,.53) : angel ? Math.min(s.radius,.105) : s.radius;
    muzzleRings.scale.set(pulse*iris/s.radius,iris/length,pulse*iris/s.radius);
    if (s.a?.def?.character_id==="caster_a") muzzleRings.rotation.y=s.age*.047;
    if (s.a?.def?.character_id==="knight_x") muzzleRings.rotation.y=s.age*.045;
    if (s.a?.def?.character_id==="polearm_z") muzzleRings.rotation.y=-s.age*.068;
    const corona = spatial ? Math.min(s.radius,1.20) : angel ? Math.min(s.radius,.46) : s.radius;
    impactCorona.scale.set(corona/s.radius/pulse,corona/length,corona/s.radius/pulse);
    impactCorona.rotation.y=s.age*.06;
    // Counter the non-uniform segment scale before aligning the crystal along the ray.
    if (obj.userData.emitter) {
      obj.userData.emitter.userData.crystalAge=s.age;
      obj.userData.emitter.position.y=-.5;
      obj.userData.emitter.scale.set(.56/s.radius,.56/length,.56/s.radius);
    }
  } else if (s.type === "wardCharge") {
    obj.position.y+=.1;
    obj.scale.setScalar(s.m.shockwave_radius_m);
    const charge=1-Math.max(0,s.dueFrame-s.a.frame)/s.m.wardChargeTicks;
    obj.children[0].material.opacity=.35+.45*charge;
  } else if (s.type === "trap") {
    obj.rotation.x=-Math.PI/2;
    obj.position.y+=.06;
    obj.scale.setScalar(s.modelScale ?? s.radius);
    const uniforms=obj.children[0].material.uniforms;
    uniforms.age.value=s.age;
    uniforms.armed.value=Number(s.age >= s.m.trap_arm_ticks);
  } else if (s.type === "funnel") {
    if (obj.userData.sight) {
      obj.quaternion.setFromUnitVectors(forward,s.dir);
      placePrismSight(obj.userData.sight,s);
    } else if (s.m.funnel_free_roam) obj.rotation.y = s.age * 0.035;
    else {
      obj.quaternion.setFromUnitVectors(forward,s.dir);
      obj.rotateZ(s.age*.035);
      const flash = Math.max(0, 1 - (s.age - 1 - (s.lastFiredAt ?? -Infinity))/6);
      obj.scale.setScalar(1 + .3*flash);
      if (s.m.wingArray) obj.position.addScaledVector(s.dir,-.21*flash);
    }
  } else {
    obj.quaternion.setFromUnitVectors(forward, s.dir);
    obj.scale.setScalar(s.modelScale ?? s.radius);
    if (obj.userData.chimeraColumn) placeChimeraColumn(obj.userData.chimeraColumn,s.pos.distanceTo(s.chimeraOrigin)/(s.modelScale ?? s.radius));
    if (s.m.variant==="artsNeedle") obj.rotateZ(.35+s.age*.10);
    if (s.m.crossedBlades) obj.rotateZ(s.index ? -.72 : .72);
    if (s.m.projectile_visual_style === "saya_wave") {
      obj.rotateZ(.13);
      obj.userData.sayaInk.material.uniforms.tick.value=s.age;
    }
    if (s.m.projectile_visual_style==="cafe_note")
      for (const mesh of obj.children.slice(0,2)) mesh.rotation.z=.12;
    if (obj.userData.shape === "blade") obj.rotateZ(s.age * 0.51);
    if (s.m.projectile_visual_style==="astral_pearl") obj.children[1].rotation.z=s.age*.092;
    if (s.m.projectile_visual_style==="crown_star") obj.rotateZ(s.age*.068);
    if (obj.userData.shape === "orb") obj.rotateZ(s.age * .035);
    if (obj.userData.shape === "forkedKunai") obj.rotateZ((s.index ? -1 : 1)*s.age*.41);
    if (s.m.projectile_visual_style === "frost_shard_bolt_big") obj.rotateZ(s.age*.057);
    if (obj.userData.particles) sampleShotParticles(obj.userData.particles,s);
  }
}
export function attackCue() {
  const g = new T.Group();
  part(g, trail, 0xffffff, 0, 0, 0, 1, 1, 1, 0.72);
  part(g, crystal, 0xffffff, 0, 0, 0, 1, 1, 1, 0.82);
  part(g, ring, 0xffffff, 0, 0, 0, 1, 1, 1, 0.78);
  return g;
}
export function showCue(cue, a, style, contact, hasEdge = false) {
  const m = a.move;
  cue.visible = !!m && !a.dead && !a.down && !a.stun;
  if (!cue.visible) return;
  const [arc, tip, circle] = cue.children,
    start = Math.max(1, m.startup_ticks),
    age = a.frame - start,
    active = age >= 0 && age < m.active_ticks;
  // Beams and scoped weapons show the tell on their actual ports in placeSkillFx.
  const charging = age<0 && m.move_id==="charge_shot" && !m.is_beam && !m.sniperSight &&
    m.variant!=="pressure" && m.variant!=="bindArray";
  const thrust = ["punch", "jab", "hammer", "thrust"].includes(style);
  arc.visible = contact && active && !thrust && !hasEdge;
  tip.visible = contact && active && thrust && !hasEdge;
  circle.visible = charging && m.variant!=="meridianNull" && a.def?.character_id !== "caster_a";
  const tint = new T.Color().fromArray(m.visual_color);
  for (const item of cue.children) item.material.color.copy(tint);
  const reach = m.melee_hitbox_forward_m || 2.5,
    fraction = Math.max(0, age) / Math.max(1, m.active_ticks - 1);
  const period = m.melee_rehit_interval_ticks,
    sweep = period ? (age % period) / period : fraction;
  arc.position.set(0, 1.05, reach * 0.58);
  arc.rotation.set(
    Math.PI * 0.5 + (0.5 - sweep) * 0.58,
    0,
    (style === "reverse" ? -1 : 1) * (0.27 + sweep * 2.2),
  );
  arc.scale.setScalar(Math.min(reach, m.melee_hitbox_radius_m || 3) * 0.91);
  arc.material.opacity = 0.68 - 0.44 * sweep;
  tip.position.set(0, 1.04, reach * 0.68);
  tip.scale.set(0.19, 0.18, reach * 0.7);
  circle.position.set(0, 1.15, 0.52);
  circle.rotation.z = a.frame * 0.096;
  circle.scale.setScalar(
    .24 + .44 * Math.min(1, a.frame / start),
  );
}
