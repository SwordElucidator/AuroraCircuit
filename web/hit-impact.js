import {bladeBeat,contactStroke} from "./impact-timing.js";
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  RingGeometry,
  Vector3,
} from "three";

const theme = (spread,ring,glow) => ({spread,ring,glow});
export const impactThemes = {
  phantom:theme(.82,0x2ef2a4,0xffdb90),
  refraction:theme(.79,0x6ae4ff,0xffb3df),
  ice:theme(.88,0xc9f9ff,0xb1a3ff), electric:theme(.64,0x7c8aff,0xb4f7ff),
  dragon:theme(1.07,0xff9d29,0xffdd71), crimson:theme(.90,0xffcd7e,0xffdca0),
  frost:theme(.91,0x9e9dff,0xbfddff), rose:theme(1.12,0xfe64a1,0xffb2d3),
  cyber:theme(.58,0x28ded1,0xafffea), astral:theme(1.18,0xe4aa4e,0xffddff),
  spectrum:theme(1.04,0x9d70ff,0x9cfaff), flame:theme(1.27,0xff5b37,0xffc87a),
  music:theme(1.38,0xf29dcf,0x9cffd9), lunar:theme(.70,0xb48df0,0xe8d7ff),
};
export const characterElements = {
  caster_a:"ice", dual_k:"electric", polearm_z:"dragon", knight_x:"crimson",
  pyro_f:"frost", mecha_s:"rose", chloe:"cyber", eleanor:"astral", melody:"spectrum",
  sylvie:"phantom",
  meridian:"refraction",
  noel:"refraction", rin:"flame", suzune:"music", yura:"lunar",
};
const styleElements = {
  thunder_wave:"electric", saya_wave:"flame", cafe_note:"music", astral_pearl:"astral",
  lunar_claw:"lunar", lunar_pair:"lunar", twin_blade_lightning:"electric",
};
// Paired gold edges and white-hot cores. The longer rays run along the strike.
const rays = [
  [0.1, 1.1],
  [0.71, 0.51],
  [1.42, 0.8],
  [2.15, 0.45],
  [2.85, 0.75],
  [3.44, 0.48],
  [4.34, 0.85],
  [5.42, 0.64],
];
function rayGeometry(scattered) {
  const vertices = [],
    colors = [];
  for (const [angle, length] of rays) {
    const x = Math.cos(angle),
      y = Math.sin(angle);
    const start = scattered ? length * 0.63 : 0;
    const end = scattered ? length * 1.42 : length;
    const width = scattered ? 0.024 : 0.079;
    const waist = start + (end - start) * 0.27;
    for (const [offset, halfWidth, intensity] of [
      [start, 0, 1],
      [waist, width, 0.66],
      [end, 0, 0.22],
      [start, 0, 1],
      [end, 0, 0.22],
      [waist, -width, 0.95],
    ]) {
      vertices.push(x * offset - y * halfWidth, y * offset + x * halfWidth, 0);
      colors.push(1, intensity, intensity * intensity * 0.78);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.userData.reusable = true;
  return geometry;
}
const flare = rayGeometry(false),
  flecks = rayGeometry(true);
// Asymmetric double-edged cut, with a white ridge and two coloured slivers.
const slashTrace=new BufferGeometry();
slashTrace.setAttribute("position",new Float32BufferAttribute([
  -1.85,-.10,0, -.13,.16,0, 1.52,.29,0, -1.85,-.10,0, 1.52,.29,0, .13,-.07,0,
  -.95,-.29,0, -.05,-.23,0, .96,-.08,0, -.97,.12,0, -.33,.22,0, 1.85,.49,0,
],3));
slashTrace.setAttribute("color",new Float32BufferAttribute([
  .2,.55,1, 1,1,1, .95,.8,.42, .04,.38,.81, 1,.94,.66, 1,1,1,
  .04,.42,.77, .75,1,1, .35,.64,1, .81,.57,.09, 1,1,.93, 1,.77,.30,
],3));
slashTrace.userData.reusable=true;
const collar = new RingGeometry(.86,1,48);
collar.userData.reusable = true;
const contactGlint=new RingGeometry(0,1,4,4);
const glintColors=[];
for(const shade of [0xffffff,0xffffff,0xfff4bd,0xe8af60,0x583754]){
  const c=new Color(shade);
  for(let i=0;i<5;i++) glintColors.push(c.r,c.g,c.b);
}
contactGlint.setAttribute("color",new Float32BufferAttribute(glintColors,3));
contactGlint.userData.reusable=true;
// Vertex alpha adds the diffuse light on both sides of the sharp outer ring
// in the same indexed draw. The ground mark and kick rings keep their hard edges.
const shockRing = new RingGeometry(.38,1.16,48,5);
const ringColors = [], radialAlpha=[0,.075,.16,.22,.91,0];
for (const alpha of radialAlpha) for (let i=0;i<=48;i++) ringColors.push(1,1,1,alpha);
shockRing.setAttribute("color",new Float32BufferAttribute(ringColors,4));
shockRing.userData.reusable=true;
// A blood-red inner glow and a gilt rim use the same draw as the shock front.
// Thin coloured crest and a dark inner penumbra stay legible on pale floors.
function strikeFront(){
  const xyz=[],rgba=[],indices=[];
  const bands=[[.66,.07,.10,.21,0],[.82,.09,.16,.27,.38],[.925,.28,.36,.54,.64],
    [.956,1,.91,.68,1],[.981,1,1,1,1],[1.014,.54,.84,1,.38],[1.05,.2,.44,1,0]];
  for(const [j,[radius,r,g,b,alpha]] of bands.entries())for(let i=0;i<=64;i++){
    const angle=i*Math.PI/32;
    xyz.push(radius*Math.cos(angle),radius*Math.sin(angle),0);
    rgba.push(r,g,b,alpha*(.84+.16*Math.cos(2*angle)));
    const n=j*65+i;
    if(i && j)indices.push(n-66,n-65,n,n-66,n,n-1);
  }
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(xyz,3));
  geo.setAttribute("color",new Float32BufferAttribute(rgba,4));geo.setIndex(indices);
  geo.userData.reusable=true;return geo;
}
const strikeWave=strikeFront();
const bloodRing=shockRing.clone(), bands=bloodRing.attributes.color;
for(let i=0;i<bands.count;i++) {
  const outer=Math.floor(i/49)>=4;
  bands.setXYZ(i,1,outer ? .77 : .022,outer ? .56 : .093);
}
const quill=new BufferGeometry();
quill.setAttribute("position",new Float32BufferAttribute([
  -1,-.28,0, -.27,.69,0, .90,.35,0,
  -1,-.28,0, .90,.35,0, -.12,-.06,0,
  -.72,-.19,0, .50,.23,0, .02,-.47,0,
  -.46,-.06,0, -.16,-.46,0, -.90,-.36,0,
],3));
quill.userData.reusable=true;
const featherDyes=[0x46152f,0x992444,0xbd3150].map(color=>new Color(color));
const splinter = new BufferGeometry();
splinter.setAttribute("position", new Float32BufferAttribute([
  -1, 0, 0, 0, -.68, 0, .08, 0, 0, -1, 0, 0, .08, 0, 0, 0, .68, 0,
], 3));
splinter.userData.reusable = true;
const iceShard = new BufferGeometry();
iceShard.setAttribute("position",new Float32BufferAttribute([
  -1,-.10,0, -.12,-.74,0, 1,.23,0, -1,-.10,0, 1,.23,0, -.32,.82,0,
],3));
iceShard.userData.reusable=true;
const emberShard=new BufferGeometry();
emberShard.setAttribute("position",new Float32BufferAttribute([
  -1,0,0,-.42,-.58,0,.85,.27,0, -1,0,0,.85,.27,0,-.21,.78,0,
],3));
emberShard.userData.reusable=true;
const emberRed=new Color(0xf56821);
// A stepped lightning sliver, instanced along the incoming cut.
const boltShard = new BufferGeometry();
boltShard.setAttribute("position",new Float32BufferAttribute([
  -1,-.65,0,-.36,.80,0,-.28,.16,0, -1,-.65,0,-.28,.16,0,-.48,-.24,0,
  -.36,.80,0,.03,.24,0,-.28,.16,0, -.28,.16,0,.03,.24,0,.56,1.12,0,
],3));
boltShard.userData.reusable=true;
const cyan=new Color(0x4aefff), violet=new Color(0xae74ff);
const shardTransform = new Object3D();
const white = new Color(0xffffff),
  amber = new Color(0xff982d);
const towardsCamera = new Vector3(),
  screenDirection = new Vector3();
const themeNeutral=theme(1,0xffc68a,0xffe8c8);
const ringNormal = new Vector3(0,0,1);
const leftShoulder = new Vector3(),
  chest = new Vector3();
// One accent per burst, while individually timed melee contacts keep their beat.
export function impactAccent(e, since) {
  if (e.shatter) return 1;
  const finish = e.kind === "knockdown" || e.type === "counter" || e.move?.move_id === "melee_3";
  if (!finish && since >= 0 &&
      (e.delivery === "beam" && since < 12 || e.delivery === "shot" && since < 8)) return 0;
  if (finish) return 1;
  if (e.kind === "armor") return .21;
  if (e.move?.variant==="twinRush") return e.move.hitstop_ticks_override>1 ? .54 : .32;
  return e.delivery === "contact" ? Math.min(.94,.78+.05*bladeBeat(e.move)) : e.kind === "heavy" ? .59 : .34;
}
export function buildImpact() {
  const root = new Group();
  const pieces = [flare, flare, flecks, shockRing].map((geo, i) => {
    const mesh = new Mesh(
      geo,
      new MeshBasicMaterial({
        vertexColors: i !== 1,
        side: DoubleSide, forceSinglePass:true,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    mesh.renderOrder = i === 3 ? 4 : 5 + i;
    root.add(mesh);
    return mesh;
  });
  root.visible = false;
  const sparks = new InstancedMesh(splinter, new MeshBasicMaterial({
    side: DoubleSide, forceSinglePass:true, transparent: true, depthWrite: false, toneMapped: false,
  }), 14);
  sparks.frustumCulled = false;
  // Compile the instanced-colour shader in the briefing, before the first hit.
  sparks.setColorAt(0,white);
  sparks.renderOrder = 8;
  root.add(sparks);
  const contact=new Mesh(contactGlint,new MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,
  }));
  contact.visible=false;contact.renderOrder=9;root.add(contact);
  const groundMark=new Mesh(collar,new MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false}));
  groundMark.visible=false;groundMark.rotation.x=-Math.PI/2;
  return {
    groundMark,markFrame:-Infinity,contact,
    root,
    pieces,
    sparks,
    at: new Vector3(),
    direction: new Vector3(),
    bladeSweep: new Vector3(),
    frame: -Infinity,
  };
}
export function triggerImpact(fx, e, frame) {
  const mainContact=e.type==="hit" && e.move?.move_id==="main_shot" && (e.delivery==="shot" || e.delivery==="beam");
  const changedShooter=mainContact && e.attacker?.slot!==fx.attackerSlot;
  const accent = impactAccent(e, changedShooter ? Infinity : frame - fx.frame);
  if (!accent) return;
  fx.element=styleElements[e.move?.projectile_visual_style] ?? characterElements[e.attacker?.def?.character_id];
  fx.theme=impactThemes[fx.element] ?? themeNeutral;
  fx.dualBlade=e.attacker?.def?.character_id==="dual_k";
  fx.shatter=!!e.shatter;
  fx.pieces[3].geometry=fx.element==="crimson" ? bloodRing : shockRing;
  fx.sparks.geometry=fx.element==="crimson" ? quill : fx.dualBlade ? boltShard : fx.element==="dragon" ? emberShard :
    (fx.shatter || (fx.element==="ice" && e.move)) ? iceShard : splinter;
  if (fx.dualBlade && !fx.secondCollar) {
    fx.secondCollar=new Mesh(shockRing,fx.pieces[3].material.clone());
    fx.secondCollar.material.color.copy(cyan);
    fx.secondCollar.renderOrder=4;
    fx.root.add(fx.secondCollar);
  }
  if (fx.secondCollar) fx.secondCollar.visible=fx.dualBlade;
  fx.kickMuted=false;
  fx.accent = accent;
  fx.frame = frame;
  fx.kind = e.kind;
  fx.attackerSlot = e.attacker?.slot;
  fx.delivery = e.delivery;
  fx.move = e.move;
  fx.mainContact=mainContact;
  fx.comboHits=e.comboHits || 0;
  fx.direction.copy(e.direction);
  fx.at.copy(e.contactPoint || e.impactPos || e.pos);
  fx.needsAnchor = !e.contactPoint;
  fx.size = { armor: 0.56, light: .98, heavy: 1.38, knockdown: 1.62 }[e.kind];
  fx.duration = e.kind === "knockdown" ? 17 : e.kind === "armor" ? 8 : 13;
  fx.tintStrength=1;
  if(e.move?.variant==="twinRush" && e.kind!=="knockdown") {
    fx.size*=.49+.32*accent;
    fx.duration=7;
    fx.tintStrength=.37;
  }
  fx.meteor = e.move?.variant === "meteorKick" && e.kind === "knockdown";
  if (fx.meteor) {
    fx.size = 1.85;
    fx.duration = 23;
    if (!fx.kickRings) {
      fx.kickRings = [0xffb569,0x81f3c5].map(color => {
        const ring = new Mesh(collar,new MeshBasicMaterial({
          color,side:DoubleSide,transparent:true,depthWrite:false,toneMapped:false,
        }));
        ring.renderOrder = 5;
        fx.root.add(ring);
        return ring;
      });
    }
  }
  fx.slash = !fx.meteor && (e.delivery === "contact" || e.type === "counter");
  fx.stroke=fx.slash ? contactStroke(e.move) : null;
  fx.pieces[0].geometry=fx.slash ? slashTrace : flare;
  if(fx.slash && fx.element!=="crimson")fx.pieces[3].geometry=strikeWave;
  fx.finisher = accent === 1;
  fx.sparks.count = fx.finisher ? 14 : fx.slash ? 10 : e.kind === "armor" ? 3 : e.kind==="heavy" ? 9 : 7;
  fx.twist = 0.16 + (frame % 3) * 0.19;
  fx.bladeSweep.set(0,0,0);
  if (e.move?.travel?.swordPass) {
    const axis=e.attacker.launchDir, returning=e.move.move_id==="melee_2";
    const side=returning ? -1 : 1;
    const lift=returning ? .96 : e.move.move_id==="melee_3" ? .04 : -.46;
    fx.bladeSweep.set(axis.z*side+.28*axis.x,lift,-axis.x*side+.28*axis.z).normalize();
    fx.twist=0;
  }
  if (fx.element==="cyber" && fx.slash) {
    fx.bladeSweep.set(e.direction.z,.16,-e.direction.x).normalize();
    fx.twist=0;
  }
  if (fx.stroke==="slam") {
    fx.bladeSweep.copy(e.direction).setY(-1.25).normalize();
    fx.twist=0;
  } else if (fx.stroke==="thrust") {
    fx.bladeSweep.copy(e.direction);
    fx.twist=0;
  } else if (fx.slash && !fx.bladeSweep.lengthSq() && e.move?.meleeBranch) {
    const sign=e.move.meleeBranch==="right" ? -1 : 1;
    fx.bladeSweep.set(sign*e.direction.z,.30,-sign*e.direction.x).normalize();
    fx.twist=0;
  }
  const tint = fx.pieces[0].material.color;
  if (e.type === "counter") tint.setHex(0xffed9a);
  else if (e.kind === "armor") tint.setHex(0xffad36);
  else if (e.color) tint.fromArray(e.color).lerp(white, 0.47);
  else tint.copy(amber);
  fx.pieces[2].material.color.copy(tint).lerp(fx.pieces[1].material.color.setHex(fx.theme.glow),.32);
  fx.pieces[3].material.color.setHex(fx.theme.ring).lerp(tint,.16);
  if(e.type==="counter") {
    fx.pieces[1].material.color.setHex(0xc8fff6);
    fx.pieces[3].material.color.setHex(0x1bb6aa);
  }
  for (let i = 0; i < fx.sparks.count; i++) {
    const color=fx.element==="dragon" && i%3===0 ? emberRed : i%3===0 ? white :
      i%3===1 ? fx.pieces[3].material.color : fx.element==="dragon" ? fx.pieces[1].material.color : tint;
    fx.sparks.setColorAt(i, fx.element==="crimson" ? featherDyes[i%3] : fx.dualBlade ? (i%2 ? violet : cyan) : color);
  }
  fx.sparks.instanceColor.needsUpdate = true;
}
// Only the rendered camera receives this envelope. Camera-relative movement
// and the normal follow filter continue to use the unperturbed gameplay camera.
export function applyImpactKick(camera, fx, frame, strength=1) {
  const age = frame - fx.frame;
  if (fx.kickMuted || !fx.accent || age < 0 || age >= 13) return;
  // One forward impulse with a critically damped return. No lateral or angular kick.
  const t = age * .55;
  const pulse = strength * fx.accent * (1+t) * Math.exp(-t) * (1-age/13);
  camera.translateZ(-(fx.meteor ? .105 : fx.finisher ? .075 : .042)*pulse);
}
// Sample the posed torso once so a side hit actually touches the tilted model.
// Sparks remain in world space after contact, even if the target falls away.
export function anchorImpact(fx, cur) {
  if (!fx.needsAnchor) return;
  fx.needsAnchor = false;
  cur.rig.limbs[0].bone.getWorldPosition(chest);
  cur.rig.limbs[4].bone.getWorldPosition(leftShoulder);
  chest.lerp(leftShoulder, 0.5).sub(cur.root.position);
  fx.at.add(chest).addScaledVector(fx.direction, -0.16);
  fx.at.y -= 0.075;
}
export function placeImpact(fx, frame, camera, height, receiving = false) {
  const markAge=frame-fx.markFrame;
  fx.groundMark.visible=markAge>=0 && markAge<16;
  if(fx.groundMark.visible){
    const t=markAge/16;fx.groundMark.scale.setScalar(.20+.91*(1-(1-t)**2));fx.groundMark.material.opacity=.46*(1-t)**2;
  }
  const age = frame - fx.frame;
  fx.root.visible = Number.isFinite(age) && age >= 0 && age < fx.duration;
  if (!fx.root.visible) return;
  const t = age / fx.duration;
  const depth = towardsCamera
    .copy(fx.at)
    .applyMatrix4(camera.matrixWorldInverse).z;
  const metresPerPixel =
    (-2 * depth * Math.tan((camera.fov * Math.PI) / 360)) / height;
  // A distant spark must clear the reticle. In the victim's view keep the
  // flash tight enough to see the shoulder react behind it.
  const floorPixels = Math.max(15, Math.min(42, height*.038));
  let size = fx.size * Math.max(1, Math.min(4, floorPixels * metresPerPixel));
  if (receiving && metresPerPixel>0)
    size=Math.min(size, height*(fx.finisher ? .10 : .065)*metresPerPixel);
  // Offset slightly toward the viewer to keep the contact visible on dense
  // armor. Depth testing still lets intervening map geometry hide the sparks.
  towardsCamera.copy(camera.position).sub(fx.at).normalize();
  fx.root.position.copy(fx.at).addScaledVector(towardsCamera, 0.36);
  fx.root.quaternion.copy(camera.quaternion);
  screenDirection
    .copy(fx.bladeSweep.lengthSq() ? fx.bladeSweep : fx.direction)
    .transformDirection(camera.matrixWorldInverse);
  // Waves propagate along the kick in world space even in split-screen.
  if (fx.kickRings) for (const [i,wave] of fx.kickRings.entries()) {
    const delay=i*3, phase=(age-delay)/(fx.duration-delay);
    wave.visible=fx.meteor && phase>=0;
    if (!wave.visible) continue;
    const spread=1-(1-phase)**2;
    wave.quaternion.setFromUnitVectors(ringNormal,screenDirection);
    wave.position.copy(screenDirection).multiplyScalar(.12+spread*(i ? 3.4 : 1.8));
    wave.scale.setScalar((i ? .72 : 1)*size*(.27+1.53*spread));
    wave.material.opacity=.85*(1-phase)**1.6;
  }
  const angle = Math.atan2(screenDirection.y, screenDirection.x) + fx.twist;
  fx.contact.visible=fx.mainContact && age<7;
  if(fx.contact.visible){
    const fade=1-age/7;
    const radius=Math.max(.14,Math.min(.62,7*metresPerPixel));
    fx.contact.scale.set(radius*(.70+.30*fade),radius*(.90+.38*fade),1);
    fx.contact.material.opacity=fade;
  }
  const [edge, core, shards, ring] = fx.pieces;
  edge.rotation.z = angle;
  core.rotation.z = angle + (fx.slash ? 0.24 : 0);
  shards.rotation.z = angle + 0.18;
  const lightRound=fx.kind==="light" && fx.delivery==="shot";
  const impulse=1+(lightRound ? .65 : .48)*Math.max(0,1-age/(lightRound ? 2 : 3));
  const flareSize = impulse * size * (0.93 + 0.17 * Math.sin(Math.PI * t));
  edge.scale.set(
    flareSize * (fx.slash ? 1.82 : 1.48),
    flareSize * (fx.slash ? 0.58 : 1),
    1,
  );
  core.scale.set(flareSize * (fx.slash ? 1.23 : 0.78), flareSize * 0.6, 1);
  edge.material.opacity = Math.max(0, 1 - t * 1.9);
  core.material.opacity = Math.max(0, 1 - (receiving ? age/2 : t*2.6));
  shards.scale.setScalar(size * (0.52 + 1.04 * t));
  shards.material.opacity = (1 - t) * Math.min(1, 0.32 + t * 4);
  const spread = size*(.53+1.52*(1-(1-t)**3));
  ring.scale.set(spread*(fx.slash ? 1.22 : 1),spread*(fx.slash ? .84 : 1),1);
  ring.rotation.z = fx.slash ? angle-.70 : angle;
  ring.material.opacity = Math.min(1,fx.accent*1.54)*(1-t)**1.7;
  if (fx.element==="dragon") {
    ring.scale.multiplyScalar(1.26);
    ring.material.opacity=fx.accent*(1-t)**1.24;
  }
  if (!fx.finisher) ring.material.opacity *= fx.slash ? .42 : .58;
  if (fx.secondCollar?.visible) {
    fx.secondCollar.rotation.z=angle-.50;
    fx.secondCollar.scale.set(.77*spread,.43*spread,1);
    fx.secondCollar.material.opacity=fx.accent*(1-t)**3;
  }
  // A narrow slash sheds metal along the cut. A blunt or ranged hit throws
  // a wider cone. These instance transforms are sampled on the combat clock.
  const fan = (fx.stroke==="thrust" ? .32 : fx.stroke==="slam" ? 1.42 : fx.slash ? .88 : 2.18)*fx.theme.spread;
  const travel = 1 - (1 - t)**2;
  for (let i = 0; i < fx.sparks.count; i++) {
    const lane = (i * .618034 + fx.twist) % 1;
    const direction = fx.shatter ? angle+(i%2)*Math.PI+(2*lane-1)*.68 :
      angle + (2 * lane - 1) * fan + (i % 4 === 0 ? Math.PI : 0);
    const speed = .6 + (i * .381966) % 1;
    const distance = size * speed * (.53 + travel * (fx.finisher ? 2.75 : 2.05)) * (fx.dualBlade ? 1.45 : 1);
    const dx = Math.cos(direction), dy = Math.sin(direction);
    shardTransform.position.set(dx * distance, dy * distance - size * .42*t*t, .008*i);
    shardTransform.rotation.z = Math.atan2(dy*(1-t)-.40*t, dx*(1-t));
    shardTransform.scale.set(size*(.20+.24*speed)*(1-.64*t), size*(fx.dualBlade ? .068 : .018+.014*speed), 1);
    if (fx.element==="crimson") shardTransform.scale.y=size*.105*(1-.55*t);
    if (fx.element==="ice" || fx.shatter) shardTransform.scale.y=size*(.055+.025*speed)*(1-.56*t);
    if (fx.element==="dragon") shardTransform.scale.y=size*.074*(1-.65*t);
    shardTransform.updateMatrix();
    fx.sparks.setMatrixAt(i, shardTransform.matrix);
  }
  fx.sparks.instanceMatrix.needsUpdate = true;
  fx.sparks.material.opacity = (1-t)**.72 * Math.min(1, t*9+.87);
}
