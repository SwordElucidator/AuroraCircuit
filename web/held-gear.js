import {chargedCleaver} from "./chloe-fx.js";
import {sacredBladeBearing} from "./sylvie.js";
import {buildBuster} from "./sylvie-gear.js";
// Hand attachments use fighter-space metres so all human skins share the grip scale.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildRibbon, traceEdge } from "./weapon-ribbon.js";
import { scoreFor, sequenceAt, vaultGripWeight } from "./skill-choreography.js";
import { actionPhase, contactMove } from "./move-style.js";
import { whipAngle } from "./lily.js";
import { chiburiAmount, drawAmount, fireCutAge, fireCutFollow, rinSayaGrip, rinSayaMouth, thunderDraw, thunderSweep } from "./rin.js";
import { buildBladeFire } from "./rin-vfx.js";
import { buildYingxiao, placeYingxiao } from "./yingxiao.js";
import { radiantSteel } from "./oath-blade.js";
import { bladeGeometry, shellGeometry, cel } from "./anime-modeling.js";
import { armourWorkshop } from "./armour-surface.js";
import { chloeDockBlend } from "./chloe-art.js";
import { cleaverBearing } from "./chloe.js";
const up = new T.Vector3(0, 1, 0),
  tip = new T.Vector3(),
  offhand = new T.Vector3(),
  pivot = new T.Vector3(),
  ori = new T.Quaternion();
const restAxis = new T.Vector3(), linkAxis = new T.Vector3(), linkSpace = new T.Quaternion();
// Resting whip links form a vertical, gravity-loaded return curve outside the
// sword arm. Directions are in fighter space, independent of wrist bone roll.
const drape = [[-.42,-.86,.27],[-.38,-.90,.03],[-.31,-.85,-.31],
  [-.22,-.62,-.68],[-.12,-.31,-.91],[0,.20,-.98],[.10,.66,-.73],
  [.15,.90,-.38],[.18,.98,-.08]].map(p=>new T.Vector3(...p).normalize());
// Shaft paths use the head of the staff as the striking end. The hand
// remains fixed at the grip even when its forearm crosses the sternum.
const staffCuts = {
  main_shot: [[-.27,.90,.18],[-.47,.59,.65]],
  charge_shot: [[.61,.74,.16],[-.89,.39,.20]],
  auroraLance: [[-.70,.43,-.57],[.01,.07,1]],
  crystalLances: [[-.31,.88,-.14],[-.05,.09,.99]],
  frostOrbit: [[.86,.41,.30],[-.70,.66,.26]],
  flankBeams: [[.59,.73,.24],[-.76,.52,.38]],
  special_shot: [[-.35,.93,.08],[.08,.21,.97]],
  melee: [[-.82,.55,-.12], [.51,.19,.84]],
  melee_2: [[.59,.35,.73], [-.72,.11,.69]],
  melee_3: [[-.19,.96,-.22], [.12,-.18,.98]],
};
const shaftWind = new T.Vector3(), shaftFinish = new T.Vector3();
function staffCut(axis,m,frame) {
  const path = staffCuts[m?.variant] ?? staffCuts[m?.move_id];
  if (!path) return;
  const phase = actionPhase(m,frame);
  shaftWind.fromArray(path[0]).lerp(shaftFinish.fromArray(path[1]),phase.strike).normalize();
  if (m.variant === "frostOrbit") {
    const arc = Math.sin(Math.PI * phase.strike);
    shaftWind.z += .72 * arc;
    shaftWind.normalize();
  }
  axis.lerp(shaftWind,phase.weight).normalize();
}
// Sword tip bearings in hand-side space. A blade follows the cut past
// contact, while a thrust keeps the point on the target line.
const edgeLine = {
  rest:[.53,-.30,.79], guard:[-.29,.85,.44], check:[.16,.63,.78], cover:[-.62,.61,.50],
  chamber:[-.34,.75,.56], draw:[.72,.35,-.64], back:[.96,.12,-.27], cross:[-.72,-.04,.69],
  open:[.86,.11,.50], cut:[-.26,-.45,.85], high:[.18,.94,-.28], rise:[.22,.85,.47],
  lead:[.10,.16,.98], stab:[0,.02,1], flick:[.63,.11,.77], across:[-.74,.32,.59],
  cast:[.16,.76,.64], fan:[.86,.45,.24], sweep:[.90,-.28,.34], fold:[-.31,.65,.69],
  balance:[.79,-.40,-.46], staff:[.23,.91,.35], low:[.56,-.58,.60], reach:[-.12,.12,.98],
};
const edgeDirection = new T.Vector3(), edgeTarget = new T.Vector3();
const edgeYaw = new T.Vector3(0,1,0);
function guideEdge(axis,id,hand,actor,grip,root) {
  const m=actor.move, score=m && scoreFor(id,m);
  if (!score) return;
  const phase=actionPhase(m,actor.frame);
  if (id==="rin" && m.projectile_visual_style==="thunder_wave") {
    // Both release a level wave. Only the ultimate brings the steel up
    // outside the face. The ordinary draw stays on the belt line.
    const sweep=thunderSweep(m,actor.frame), arc=-1.12+2.40*sweep;
    const elevation=thunderDraw(m) ? 1.08-1.16*sweep : -.14+.20*sweep;
    edgeDirection.set(Math.sin(arc),elevation,Math.cos(arc)).normalize();
    axis.lerp(edgeDirection,Math.max(phase.weight,drawAmount(actor))).normalize();
    return;
  }
  const timing=sequenceAt(score,m,actor.frame,phase,actor.flightBlend,id,actor.travelSide,actor);
  const keys=(timing.handKeys || score.hands)[hand];
  edgeDirection.fromArray(edgeLine[keys[0]]).lerp(edgeTarget.fromArray(edgeLine[keys[1]]),timing.wrist)
    .lerp(edgeTarget.fromArray(edgeLine[keys[2]]),timing.exit);
  if (m.swordStroke) {
    const vertical=m.swordStroke!=="crescent";
    const swing=m.swordStroke==="guillotine" ? 1.95-3.02*timing.wrist :
      m.swordStroke==="uppercut" ? -1.14+3.06*timing.wrist : -1.72+3.54*timing.wrist;
    edgeDirection.set(vertical ? .04 : Math.sin(swing),vertical ? Math.sin(swing) : .12,Math.cos(swing));
    axis.lerp(edgeDirection,phase.weight).normalize();
    return;
  }
  if (id==="dual_k" && m.meleeBranch==="back") {
    // Trail both points below and behind the wrists, then snap them upward.
    edgeDirection.lerp(edgeTarget.set(.34,-.85,-.58),1-timing.wrist);
  }
  edgeDirection.x *= hand ? 1 : -1;
  edgeDirection.applyAxisAngle(edgeYaw,.48*(timing.hipYaw+timing.chestYaw)+timing.airTurn+(timing.spinYaw || 0));
  axis.lerp(edgeDirection.normalize(),phase.weight*.82).normalize();
  if (id==="rin" && m.variant==="flameRush") {
    axis.lerp(edgeTarget.set(.91,-.25,.39).normalize(),fireCutFollow(fireCutAge(actor))).normalize();
  }
  const contact=timing.bladeContact?.[hand] ?? (hand ? timing.leftContact : timing.rightContact);
  if(contact) {
    edgeTarget.set(0,0,1.25);
    const victim=actor.castOpponent || actor.opponent;
    if(victim) root.worldToLocal(edgeTarget.copy(victim.pos));
    edgeTarget.y+=hand ? 1.12 : .98;
    if (m.foilStroke==="triple") {
      // Low, high, centre. Each extended point takes a different fencing line.
      const beat=Math.min(2,Math.floor(3*Math.max(0,actor.frame-m.startup_ticks)/m.active_ticks));
      edgeTarget.y+=beat===0 ? -.32 : beat===1 ? .36 : 0;
      edgeTarget.x+=beat===1 ? .22 : -.11;
    }
    edgeTarget.x+=hand ? .11 : -.11;
    edgeTarget.sub(grip);
    if (m.foilStroke==="triple") {
      edgeTarget.z=Math.max(1.2,edgeTarget.z);
      edgeTarget.y=T.MathUtils.clamp(edgeTarget.y,-.40,.58);
    }
    edgeTarget.normalize();
    axis.lerp(edgeTarget,contact).normalize();
  }
}
// Angular paths, rather than interpolated endpoints, keep a full revolution
// on the staff while its grip stays seated in the animated wrist.
function seleneShaft(axis,actor,gear,root,index) {
  const m=actor.move, frame=actor.frame;
  if (!m?.meleeBranch) {
    staffCut(axis,m,frame);
    if (actor.hasAimPoint && actor.lock && (m?.move_id==="main_shot" || m?.move_id==="charge_shot")) {
      shaftFinish.copy(actor.aimPoint).add(up);
      root.worldToLocal(shaftFinish).sub(gear.position).normalize();
      const phase=actionPhase(m,frame);
      axis.lerp(shaftFinish,phase.weight*phase.strike).normalize();
    }
    return;
  }
  guideEdge(axis,"caster_a",index,actor,gear.position,root);
  if (!m.staffBeat) return;
  const lead=m.startup_ticks*.35, age=frame-m.startup_ticks;
  const t=T.MathUtils.smoothstep(age,-lead,m.active_ticks);
  const theta=t*Math.PI*2;
  if (m.staffBeat==="crossSpin") shaftWind.set(-Math.cos(theta),.45*Math.sin(theta)+.12,Math.sin(theta));
  else if (m.staffBeat==="astrolabe")
    shaftWind.set(-Math.cos(theta)*.78,-.56+1.63*t,.35+.66*Math.sin(theta));
  else if (m.staffBeat==="vault") {
    // Plant the crystal just ahead of the front foot, then sweep it up as the grip leaves the plant.
    const unplant=T.MathUtils.smoothstep(age,2,m.active_ticks);
    shaftWind.set(-.16,-1+1.66*unplant,.34+.58*Math.sin(Math.PI*t)).normalize();
    if (actor.staffPlant) {
      root.worldToLocal(shaftFinish.copy(actor.staffPlant));
      shaftWind.lerp(shaftFinish.sub(gear.position).normalize(),vaultGripWeight(actor));
    }
  } else {
    const drop=T.MathUtils.smoothstep(age,-4,m.impactTick);
    shaftWind.set(-.15,.96-1.68*drop,-.24+1.06*drop);
  }
  axis.lerp(shaftWind.normalize(),actionPhase(m,frame).weight).normalize();
}
const ink = 0x273148,
  brass = 0xd9aa65,
  silver = 0xdcebf5;
function mount(g, geo, color, x, y, z, glow = 0.035) {
  const part = new T.Mesh(geo, cel(color, !!geo.attributes.color, glow));
  part.userData.rigidMount=true;
  part.position.set(x, y, z);
  g.add(part);
  return part;
}
function rod(g, c, y, len, r1, r2 = r1) {
  return mount(g, new T.CylinderGeometry(r1, r2, len, 28), c, 0, y, 0);
}
function fin(g, c, x, y, z, h, w, curve, tilt = 0) {
  const m = mount(g, bladeGeometry(h, w, curve), c, x, y, z);
  m.rotation.z = tilt;
  return m;
}
function hilt(g, w, tint) {
  rod(g, ink, -0.078, 0.26, 0.028, 0.033);
  for (const y of [-0.205, -0.15, -0.09, -0.03, 0.05])
    rod(g, brass, y, 0.014, 0.035);
  for (const k of [-1, 1])
    fin(
      g,
      brass,
      k * 0.025,
      0.045,
      0,
      w * 2.25,
      w * 0.32,
      k * w * 0.3,
      -k * 1.05,
    );
  mount(
    g,
    shellGeometry([
      [-0.3, 0, 0, 0.006, 0.008],
      [-0.245, 0, 0, 0.044, 0.034],
      [-0.207, 0, 0, 0.028, 0.02],
    ]),
    tint,
    0,
    0,
    0,
  );
}
function sword(g, len, w, sweep, tint, accent) {
  hilt(g, w, accent);
  fin(g, tint, 0, 0.07, 0, len, w, sweep);
  // A raised coloured fuller follows the base of the steel, visible from either side.
  for (const z of [-1, 1])
    fin(
      g,
      accent,
      -w * 0.14,
      0.085,
      z * w * 0.2,
      len * 0.69,
      w * 0.17,
      sweep * 0.32,
    );
}

function silverSword(group) {
  sword(group,1.25,.074,.2,0xdaefff,0x43729d);
}

function rinHilt(group) {
  rod(group, 0x202131, -.022, .22, .023);
  for (let i=0; i<6; i++) rod(group, 0x494654, -.111+i*.031, .009, .025);
  rod(group, brass, -.137, .018, .026);
  rod(group, 0xa98752, .088, .018, .064).scale.z = .79;
  rod(group, brass, .108, .035, .029);
}

function fitRinScabbard(socket) {
  socket.position.fromArray(rinSayaGrip);
  const axis = new T.Vector3().fromArray(rinSayaMouth).sub(socket.position).normalize();
  socket.quaternion.setFromUnitVectors(up, axis);
  // The lacquered case traces the curve of the drawn blade and stays on the belt.
  mount(socket, shellGeometry([
    [.119,0,0,.043,.015], [.23,0,0,.044,.015], [.77,.028,0,.037,.014],
    [1.09,.079,0,.024,.012], [1.11,.081,0,.014,.010],
  ]), ink, 0, 0, 0);
  rod(socket, brass, .129, .021, .046).scale.z = .37;
  batchMount(socket);
  const grip = new T.Group();
  grip.name = "SheathedGrip";
  rinHilt(grip);
  batchMount(grip);
  socket.add(grip);
  return grip;
}

// The detached blade has the same hilt, fuller and tip as the right-hand mesh.
let flyingSword;
export function flyingSilverSword() {
  if (!flyingSword) {
    const group=new T.Group();
    silverSword(group);
    batchMount(group);
    flyingSword=group.children[0];
    // Keep the silver fuller readable under the blue flight glow.
    flyingSword.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ndiffuseColor.rgb*=vec3(.28,.66,1.);totalEmissiveRadiance+=vec3(.12,.58,1.3)*diffuseColor.rgb;");
    };
    flyingSword.geometry.userData.reusable=true;
    flyingSword.material.userData.reusable=true;
  }
  return flyingSword.clone();
}

function weaponSignature(id, g) {
  const { panel, seam, oval, plate, finish } = armourWorkshop();
  let tassel;
  if (id === "caster_a") {
    // An open, off-axis astrolabe and a four-point star around the staff crystal.
    const arc = Array.from({length:17},(_,i)=>{
      const a=(-.29+i*.097)*Math.PI;
      return [.220*Math.cos(a),1.12+.227*Math.sin(a),.044*Math.cos(a)];
    });
    seam(g,brass,arc,.013);
    for (const s of [-1,1])
      plate(g,silver,[[0,1.184,.043],[s*.034,1.145,.044],[s*.105,1.123,.043],
        [s*.033,1.111,.043],[0,1.062,.043]],.009);
  } else if (id === "polearm_z") {
    // Red horsehair falling from the brass throat, swept towards the rear.
    tassel = new T.Group();
    tassel.position.y=.88;
    g.add(tassel);
    for (const s of [-1,1]) {
      panel(tassel,s<0?0xa43531:0xbe5638,[[-.36,s*.130,-.066,.004,.005],[-.27,s*.120,-.074,.034,.014],
        [-.12,s*.062,-.042,.045,.019],[0,s*.026,-.024,.041,.022]]);
      seam(tassel,brass,[[s*.025,.01,-.040],[s*.039,-.025,-.048],[s*.061,-.078,-.055]],.006);
    }
  } else if (id === "mecha_s_human") {
    // Protective cage around the fist. The rose pommel repeats the dress clasp.
    seam(g,brass,[[.015,-.204,0],[.094,-.153,.015],[.108,-.040,.018],[.077,.055,.011],[.017,.090,0]],.009);
    for (let i=0;i<5;i++){
      const a=2*Math.PI*i/5;
      oval(g,i%2?0xc34d69:0x9e2b50,[.018*Math.cos(a),-.227+.018*Math.sin(a),.014],
        [.022,.012,.009],[0,0,a+.64]);
    }
    oval(g,brass,[0,-.227,.023],[.008,.008,.006]);
  }
  finish();
  return tassel;
}
// Bake only the fixed metalwork on each mount. Individual whip links, the
// drawing blade and its fire keep their original animated transforms.
function batchMount(parent, movingBlade) {
  const parts=parent.children.filter(p=>p.userData.rigidMount && p!==movingBlade);
  if (parts.length<2) return;
  const pigment=new T.Color();
  const geometries=parts.map(part=>{
    part.updateMatrix();
    const g=part.geometry.applyMatrix4(part.matrix), count=g.attributes.position.count;
    const original=g.attributes.color, rgb=new Float32Array(count*3), emission=new Float32Array(count*3);
    const mat=part.material, glow=mat.emissive.clone().multiplyScalar(mat.emissiveIntensity);
    for(let i=0;i<count;i++){
      if (original) pigment.fromBufferAttribute(original,i).multiply(mat.color);
      else pigment.copy(mat.color);
      pigment.toArray(rgb,i*3);
      glow.toArray(emission,i*3);
    }
    g.deleteAttribute("uv");
    g.setAttribute("color",new T.BufferAttribute(rgb,3));
    g.setAttribute("gearEmission",new T.BufferAttribute(emission,3));
    return g;
  });
  const mat=cel(0xffffff,true,0);
  mat.defines.BAKED_WEAPON=1;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader="attribute vec3 gearEmission; varying vec3 vGearEmission;\n"+
      shader.vertexShader.replace("#include <color_vertex>","#include <color_vertex>\nvGearEmission=gearEmission;");
    shader.fragmentShader="varying vec3 vGearEmission;\n"+
      shader.fragmentShader.replace("#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vGearEmission;");
  };
  parent.add(new T.Mesh(mergeGeometries(geometries),mat));
  for(const part of parts){part.removeFromParent();part.geometry.dispose();part.material.dispose();}
}

function buildLilyGuns(root,gear) {
  const armour=new T.Group(), launcher=new T.Group(), shield=new T.Group(), scope=new T.Group();
  root.add(armour); armour.add(launcher,shield); gear.group.add(scope);
  armour.visible=scope.visible=false;
  const ivory=0xe6e2ce, slate=0x424958, red=0x9f3444;
  // Long shoulder tube, flared muzzle collar and recessed bore.
  const barrel=(color,z,length,r1,r2=r1)=>
    mount(launcher,new T.CylinderGeometry(r1,r2,length,20).rotateX(Math.PI/2),color,0,0,z);
  barrel(slate,-.09,1.40,.145,.19);
  barrel(ivory,-.39,.61,.194,.22);
  barrel(ivory,.34,.67,.15,.174);
  barrel(slate,.61,.12,.17);
  barrel(ivory,.84,.35,.23,.16);
  barrel(ink,1.024,.022,.174);
  mount(launcher,new T.BoxGeometry(.205,.21,.42),red,0,-.14,-.31);
  // The split radiator banks run almost the full height of the shield.
  mount(shield,shellGeometry([[-.77,0,0,.18,.045],[-.63,0,0,.37,.085],
    [.28,0,0,.39,.10],[.58,0,0,.28,.085],[.68,0,0,.14,.045]]),ivory,0,0,0);
  for (const side of [-1,1]) {
    mount(shield,new T.BoxGeometry(.19,.82,.034),slate,side*.155,-.045,.095);
    for(let i=0;i<6;i++)
      mount(shield,new T.BoxGeometry(.162,.043,.041),0xb4bfbc,side*.155,-.35+i*.123,.115);
  }
  mount(shield,new T.BoxGeometry(.10,.92,.058),red,0,-.035,.122);
  // The whip locks along local +Y. The stock and green optical unit sit above the grip.
  mount(scope,new T.BoxGeometry(.115,.63,.125),slate,0,.24,-.043);
  mount(scope,new T.BoxGeometry(.125,.27,.15),ivory,0,-.19,-.042);
  mount(scope,new T.BoxGeometry(.127,.29,.099),slate,0,.23,-.15);
  mount(scope,new T.CylinderGeometry(.046,.046,.018,12),0x42ffae,0,.385,-.15,.9);
  for (const part of [launcher,shield,scope]) batchMount(part);
  Object.assign(gear,{armour,launcher,shield,scope});
}

export function buildGear(root, model, id) {
  const tools = [];
  const add = (hand) => {
    const group = new T.Group();
    root.add(group);
    tools.push({
      group,
      hand: model.getObjectByName(hand + "Hand"),
      fore: model.getObjectByName(hand + "ForeArm"),
    });
    return group;
  };
  if (id === "gi_lumine") {
    const blade=model.getObjectByName("StarSword");
    blade.traverse(n=>{
      if(!n.isMesh)return;
      const source=n.material;
      n.material=new T.MeshToonMaterial({map:source.map,color:source.color,side:source.side});
    });
    const grip=add("Right");
    grip.add(blade);
    blade.position.set(0,0,0);
    blade.scale.setScalar(1.15);
    tools[0].ribbon=buildRibbon(root,id,0);
    return tools;
  }
  if (id === "meridian") return tools;
  if (id === "sylvie") {
    const hilt=add("Right"); tools[0].flame=buildBuster(hilt);
    tools[0].palm=model.getObjectByName("RightPalmGrip");
  } else if (id === "noel") {
    const g=add("Right");
    rod(g,0xdeeaf4,-.016,.24,.030);
    for(const y of [-.115,-.065,.055,.10])rod(g,0x424e70,y,.018,.035);
    rod(g,0x8eefff,.11,.045,.05);
    for(const [radius,color,opacity] of [[.042,0x6ae4ff,.61],[.022,0xeeffff,1]]){
      const blade=new T.Mesh(new T.ConeGeometry(radius,1.10,12),
        new T.MeshBasicMaterial({color,opacity,transparent:opacity<1,depthWrite:opacity===1,toneMapped:false}));
      blade.position.y=.685;g.add(blade);
    }
  } else if (id === "ak_amiya") {
    const hand=add("Right");
    hilt(hand,.083,0x815440);
    tools[0].fire=buildYingxiao(hand);
  } else if (id === "rin") {
    const g = add("Right");
    tools[0].sheathed = model.getObjectByName("SheathedGrip") ?? fitRinScabbard(model.getObjectByName("RinSayaMount"));
    rinHilt(g);
    tools[0].blade = fin(g, silver, 0, .119, 0, .98, .040, .081);
    tools[0].fire = buildBladeFire();
    g.add(tools[0].fire);
  } else if (id === "dual_k") {
    silverSword(add("Right"));
    sword(add("Left"), 1.12, 0.068, -0.16, 0xc4c8ff, 0x514486);
  } else if (id === "polearm_z") {
    const g = add("Right");
    rod(g, 0x613e49, 0, 1.83, 0.025, 0.037);
    for (const y of [-0.84, -0.57, 0.1, 0.63, 0.85])
      rod(g, brass, y, 0.045, 0.044);
    fin(g, 0xffdfa0, 0, 0.86, 0, 0.95, 0.124, 0.16);
    fin(g, 0xce553b, -0.04, 0.85, 0, 0.51, 0.068, -0.2, 0.18);
    fin(g, silver, 0.018, 0.89, 0.026, 0.69, 0.023, 0.075);
    fin(g, brass, 0, -0.9, 0, 0.26, 0.048, -0.025, Math.PI);
  } else if (id === "caster_a") {
    const g = add("Right");
    tools[0].palm = model.getObjectByName("RightPalmGrip");
    rod(g, 0x61738e, 0.16, 1.46, 0.025, 0.03);
    rod(g, brass, 0.79, 0.12, 0.053, 0.038);
    for (const k of [-1, 1]) {
      fin(g, brass, k * 0.075, 0.78, 0, 0.54, 0.052, k * 0.13, -k * 0.12);
      fin(g, silver, k * 0.13, 0.96, 0.01, 0.45, 0.038, -k * 0.08, k * 0.18);
    }
    fin(g, 0x7ce9ff, 0, 0.9, 0, 0.61, 0.088, 0.035);
    mount(g, new T.TorusGeometry(0.153, 0.013, 8, 48), brass, 0, 1.07, 0);
  } else if (id === "melody") {
    for (const [side,tint] of [["Right",0x68fff5],["Left",0xd3adff]]) {
      const g=add(side);
      sword(g,1.28,.066,.055,tint,0x3c5370);
      mount(g,new T.TorusGeometry(.085,.012,6,20),tint,0,.10,0).rotation.x=Math.PI/2;
    }
  } else if (id === "eleanor") {
    const g=add("Left");
    for(const [length,radius,tint] of [[1.94,.074,0xe6a6ff],[1.86,.043,0xfff1ce]]) {
      const line=new T.Mesh(new T.ConeGeometry(radius,length,12),
        new T.MeshBasicMaterial({color:tint,toneMapped:false,transparent:radius>.05,opacity:radius>.05?.48:1,depthWrite:radius<.05}));
      line.position.y=.055+length/2; g.add(line);
    }
    mount(g,new T.TorusGeometry(.126,.014,8,40),brass,0,.08,0).rotation.x=Math.PI/2;
  } else if (id === "chloe") {
    const g = add("Right");
    sword(g, 2.55, .21, .10, 0xb7dbea, 0x245781);
    for (const k of [-1,1]) {
      fin(g, 0x365074, k*.15, .10, 0, .44, .068, k*.09, -k*.42);
      fin(g, 0x74eafa, -.015, .29, k*.045, 1.74, .035, .055);
    }
  } else if (id === "knight_x") {
    const g = add("Right");
    sword(g, 1.85, 0.16, 0.045, 0xffefce, 0x872746);
    mount(g,new T.SphereGeometry(1,6,3),0xd82c54,0,.104,0,.23).scale.set(.055,.083,.053);
    for (const k of [-1, 1])
      fin(g, silver, k * 0.074, 0.12, 0, 0.4, 0.042, k * 0.05, -k * 0.15);
  } else if (id === "pyro_f") {
    for (const [hand,length,tint] of [["Right",.78,0xa2e6ff],["Left",.63,0xc4caff]]) {
      const g=add(hand);
      tools.at(-1).palm=model.getObjectByName(hand+"PalmGrip");
      rod(g,ink,-.04,.24,.029);
      for (const y of [-.13,-.07,-.01,.05]) rod(g,0x6978a4,y,.016,.033);
      mount(g,new T.TorusGeometry(.060,.016,7,18),silver,0,-.207,0);
      mount(g,shellGeometry([[.065,0,0,.027,.021],[.18,0,0,.100,.039],
        [.32,0,0,.088,.031],[length,0,0,.001,.001]]),tint,0,0,0);
      fin(g,0xedffff,.018,.18,.022,length*.61,.019,-.016);
    }
  } else if (id === "mecha_s_human") {
    const g = add("Right");
    hilt(g, 0.075, 0xbb4770);
    for (const k of [-1, 1])
      fin(
        g,
        k > 0 ? 0xf9e5ea : 0xdd829c,
        k * 0.035,
        0.06,
        0,
        0.34,
        0.056,
        k * 0.092,
        -k * 0.13,
      );
    const links = [];
    let parent = g;
    for (let i = 0; i < 9; i++) {
      const link = new T.Group();
      link.position.y = i === 0 ? 0.13 : 0.175;
      parent.add(link);
      links.push(link);
      const width = 0.034 - i * 0.0022;
      rod(link, 0xaa577f, 0.082, 0.18, width * 0.58, width);
      fin(
        link,
        i % 2 ? 0xf1a4c5 : 0xdfdae9,
        0,
        0.006,
        0,
        i === 8 ? 0.31 : 0.167,
        width * (i === 8 ? 1.8 : 1.22),
        (i % 2 ? 1 : -1) * width * 1.3,
      );
      parent = link;
    }
    tools[0].links = links;
  }
  if (["caster_a","mecha_s_human","polearm_z"].includes(id))
    tools[0].tassel=weaponSignature(id,tools[0].group);
  if (id === "mecha_s_human") {
    for (const part of tools[0].group.children) part.position.y += .045;
    buildLilyGuns(root,tools[0]);
  }
  for (const [i,gear] of tools.entries()) {
    batchMount(gear.group,gear.blade);
    for(const link of gear.links ?? []) batchMount(link);
    gear.ribbon=buildRibbon(root,id,i);
  }
  return tools;
}
export function placeGear(cur, a, prone = 0) {
  const id = cur.rig.id,
    m = a.move;
  for (const [index,gear] of cur.gear.entries()) {
    const { group, hand, fore, links } = gear;
    if (gear.tassel) {
      const speed=Math.min(1,Math.hypot(a.vel.x,a.vel.z)/14);
      const phase=m && actionPhase(m,a.frame);
      const flick=phase ? phase.weight*Math.sin(Math.PI*phase.strike) : 0;
      gear.tassel.rotation.set(.05*Math.sin(a.time*.15)-.46*speed-.32*flick,0,
        (.04+.13*speed)*Math.sin(a.time*.19)+.23*flick);
    }
    let show =
      id !== "dual_k" ||
      (m
        ? m.weapon_default_visible
        : a.awake
          ? a.def.weapon_visible_in_awaken
          : a.def.weapon_visible_in_locomotion);
    for (const ev of m?.weapon_frame_events || [])
      if (ev.tick <= a.frame) show = ev.action === "draw";
    if (id==="dual_k" && index===0 && (cur.silverAway || m?.variant==="nightfallCut")) show=false;
    if(id==="ak_amiya") {
      show=m?.variant==="shadowSword";
      placeYingxiao(gear.fire,a);
    }
    if(id==="noel") show=m?.move_id!=="main_shot";
    if(id==="melody") show=m?.variant==="phaseSaber";
    if (gear.armour) {
      const heavy=m?.projectile_visual_style==="rose_rocket";
      gear.armour.visible=!!heavy;
      gear.scope.visible=m?.variant==="roseSnipe";
      if (heavy) {
        show=false;
        cur.root.worldToLocal(cur.rig.chest.getWorldPosition(gear.launcher.position));
        gear.launcher.position.add(restAxis.set(-.34,.17,-.02));
        const kick=Math.max(0,1-Math.abs(a.frame-m.startup_ticks-2)/4);
        gear.launcher.position.z-=kick*.135;
        const mark=a.aimPoint;
        gear.launcher.rotation.x=a.lock && a.hasAimPoint ? -Math.atan2(mark.y-a.pos.y-.43,Math.hypot(mark.x-a.pos.x,mark.z-a.pos.z)) : 0;
        cur.root.worldToLocal(cur.rig.limbs[5].tip.getWorldPosition(gear.shield.position));
        gear.shield.position.add(restAxis.set(.07,.00,.085));
        gear.shield.rotation.set(-.11,.23,-.08);
      }
    }
    if (id === "rin") {
      const exposed = drawAmount(a);
      show = exposed > .04;
      gear.sheathed.visible = !show;
      gear.blade.scale.y = exposed*(m?.variant==="reverseIai" ? .52 : 1);
      const heat = m?.variant === "flameRush" ? exposed * Math.min(1,
        Math.max(0,(a.frame-m.super_armor_start_tick+1)/4),
        Math.max(0,(m.startup_ticks+m.active_ticks+6-a.frame)/6)) : 0;
      gear.fire.visible = heat > .01;
      if (gear.fire.visible) {
        gear.fire.scale.set(heat,exposed,heat);
        gear.fire.material.uniforms.tick.value = a.frame;
      }
    }
    if(id==="eleanor") {
      show=m?.variant==="lightFoil" || m?.variant==="starLungeRiposte";
      if(show) {
        const phase=actionPhase(m,a.frame);
        group.scale.set(1,Math.max(.03,phase.weight),1);
      }
    }
    group.visible = !!show;
    if (!show) { traceEdge(cur,gear,a); continue; }
    cur.root.getWorldQuaternion(ori).invert();
    cur.root.worldToLocal((gear.palm ?? hand).getWorldPosition(pivot));
    group.position.copy(pivot);
    if (id === "polearm_z" && cur.poleAxis) tip.copy(cur.poleAxis);
    else {
      hand
        .getWorldPosition(tip)
        .sub(fore.getWorldPosition(offhand))
        .normalize()
        .applyQuaternion(ori);
      tip.y +=
        (1 - prone) *
        (id === "caster_a" ? 1.55 : id === "polearm_z" ? 1.22 : 0.49);
      tip.y *= 1 - prone;
      tip.normalize();
    }
    if(id==="eleanor") guideEdge(tip,id,1,a,group.position,cur.root);
    if(id==="chloe") tip.set(-.37,.48,-.79).normalize();
    const transition = a.poseTransition;
    const retain = transition ? 1-T.MathUtils.smoothstep(a.time-transition.from.time,0,transition.duration) : 0;
    if (id === "gi_lumine" || id === "sylvie" || id === "rin" || id === "melody" || id === "dual_k" || id === "knight_x" || id === "pyro_f" || id === "chloe") {
      restAxis.copy(tip);
      guideEdge(tip,id,index,a,group.position,cur.root);
      if (retain) {
        guideEdge(restAxis,id,index,transition.from,group.position,cur.root);
        tip.lerp(restAxis,retain).normalize();
      }
    }
    if (id === "caster_a") {
      restAxis.copy(tip);
      seleneShaft(tip,a,group,cur.root,index);
      if (retain) {
        seleneShaft(restAxis,transition.from,group,cur.root,index);
        tip.lerp(restAxis,retain).normalize();
      }
    }
    if (cur.beamWeight && index===0) {
      edgeTarget.copy(cur.beamBearing).applyQuaternion(cur.root.getWorldQuaternion(ori).invert());
      tip.lerp(edgeTarget,cur.beamWeight).normalize();
    }
    if (id === "rin") {
      if (m?.butterflyThrust) {
        const reach=T.MathUtils.smoothstep(a.frame,m.startup_ticks-3,m.startup_ticks+1);
        tip.lerp(edgeTarget.set(.015,.065,1).normalize(),reach).normalize();
      } else if (m?.variant==="reverseIai") {
        const cut=T.MathUtils.smoothstep(a.frame,m.startup_ticks-3,m.startup_ticks+1);
        tip.set(.68-1.31*cut,-.76+.98*cut,-.49).normalize();
      }
      const flick=chiburiAmount(a);
      tip.lerp(edgeTarget.set(-.78,-.53,.33),flick).normalize();
      if (!cur.poseHeld) {
        // The four curled fingers span local Z. Align their opening to the hilt.
        hand.parent.getWorldQuaternion(ori).invert();
        edgeTarget.copy(tip).applyQuaternion(cur.root.getWorldQuaternion(linkSpace)).applyQuaternion(ori);
        restAxis.set(0,0,1).applyQuaternion(hand.quaternion);
        hand.quaternion.premultiply(ori.setFromUnitVectors(restAxis,edgeTarget));
      }
    }
    if(cur.swordArm) {
      const arm=cur.swordArm;
      cur.root.worldToLocal(edgeTarget.copy(arm.pos));
      const dock=arm.dockBlend ?? (arm.phase==="return" ? chloeDockBlend(edgeTarget.distanceTo(pivot)) : 0);
      group.position.lerp(edgeTarget,1-dock);
      restAxis.copy(arm.swordDir).applyQuaternion(cur.root.getWorldQuaternion(ori).invert());
      tip.lerp(restAxis,1-dock).normalize();
    } else if(id==="chloe" && (a.partsAway & 1)) {
      // Rocket Relay stows the blade while the arm is on its straight attack run.
      cur.root.worldToLocal(cur.rig.chest.getWorldPosition(group.position));
      group.position.add(restAxis.set(-.16,.03,-.18));
      tip.set(-.58,.59,-.48).normalize();
    } else if(cur.horizon) {
      tip.copy(cur.horizon.dir).applyQuaternion(cur.root.getWorldQuaternion(ori).invert());
    } else if(id==="sylvie" && m?.meleeBranch==="finish") {
      tip.lerp(sacredBladeBearing(m,a.frame,edgeTarget),actionPhase(m,a.frame).weight).normalize();
    } else if(m?.variant==="horizon" || m?.variant==="horizonVertical") {
      const raising=a.frame<m.startup_ticks && !m.ultimateName;
      const grip=actionPhase(m,a.frame).weight;
      tip.lerp(cleaverBearing(m,a.frame,edgeTarget),raising ? Math.max(grip,.91*T.MathUtils.smoothstep(a.frame,0,1.5)) : grip).normalize();
    }
    if (id === "ak_amiya" && m?.variant === "shadowSword" && m.swordBeat === 1 && a.frame < m.startup_ticks) {
      // Present the burning edge outside the face, then carry it into the lunge.
      const draw = 1 - T.MathUtils.smoothstep(a.frame, 10, m.startup_ticks);
      tip.lerp(edgeTarget.set(-.86,.34,-.29).normalize(), draw).normalize();
    }
    group.quaternion.setFromUnitVectors(up, tip);
    if (id==="chloe" && !index) {
      const drawing=!a.stun && !a.down && !a.dead && !a.cloak && !(a.partsAway&1) &&
        (m?.variant==="horizon" || m?.variant==="horizonVertical") && !m.ultimateName && a.frame<m.startup_ticks;
      if (drawing) {
        if (!gear.windupBlade) {
          gear.windupBlade=chargedCleaver();
          cur.scene?.adoptGeometry?.(gear.windupBlade);
          group.add(gear.windupBlade);
        }
        // The warning and steel share the grip, axis and interpolation, including reverse sweep.
        const charge=a.frame/m.startup_ticks;
        gear.windupBlade.visible=a.frame>0;
        gear.windupBlade.material.opacity=.92*Math.min(1,a.frame);
        gear.windupBlade.scale.set(.64+.21*charge,2.90+1.45*charge,1);
      } else if (gear.windupBlade) gear.windupBlade.visible=false;
    }
    if (m?.radiantBlade && a.frame<m.startup_ticks) {
      if (!gear.oathLight) {
        gear.oathLight=radiantSteel();
        cur.scene?.adoptGeometry?.(gear.oathLight);
        group.add(gear.oathLight);
      }
      const charge=T.MathUtils.smoothstep(a.frame,1,m.startup_ticks);
      gear.oathLight.visible=true;
      gear.oathLight.scale.set(.7,.9+7.5*charge,.28+1.12*charge);
      gear.oathLight.material.uniforms.tick.value=a.frame;
    } else if (gear.oathLight) gear.oathLight.visible=false;
    if (links) {
      if (m?.meleeBranch) guideEdge(tip,id,index,a,group.position,cur.root);
      const phase = m?.move_id.startsWith("melee") || m?.whipSweepDeg
        ? actionPhase(m, a.frame)
        : null;
      let reach = phase ? phase.weight * (0.2 + 0.8 * phase.strike) : 0;
      const clock = phase ? a.frame : (a.down ? a.reactionAt : a.time) * 0.25;
      let hang = (1-prone) * (1-(m ? actionPhase(m,a.frame).weight : 0));
      if (retain) {
        const prev = transition.from;
        const last = prev.move && actionPhase(prev.move,prev.frame);
        const extension = last && contactMove(prev.move) && prev.move.move_id.startsWith("melee")
          ? last.weight * (.2+.8*last.strike) : 0;
        reach = T.MathUtils.lerp(reach,extension,retain);
        hang = T.MathUtils.lerp(hang,1-(last?.weight ?? 0),retain);
      }
      // Seat the grip inside the palm. During an attack its axis returns to
      // the forearm-driven swing; at rest the tip hangs below the hand.
      restAxis.set(-.39,-.84,.39).normalize();
      tip.lerp(restAxis,hang).normalize();
      const sight = m?.variant==="roseSnipe" ? actionPhase(m,a.frame).weight : 0;
      if (sight) {
        const mark=a.aimPoint;
        const pitch=a.lock && a.hasAimPoint ? T.MathUtils.clamp(Math.atan2(mark.y-a.pos.y,Math.hypot(mark.x-a.pos.x,mark.z-a.pos.z)),-Math.PI/6,Math.PI/6) : 0;
        tip.lerp(restAxis.set(0,Math.sin(pitch),Math.cos(pitch)),sight).normalize();
      }
      if (m?.whipSweepDeg || m?.lilyBeat==="lasso" || m?.lilyBeat==="crack") {
        const t=T.MathUtils.clamp((a.frame-m.startup_ticks)/m.active_ticks,0,1);
        const angle=m.whipSweepDeg ? whipAngle(m,a.frame,a.travelSide) : m.lilyBeat==="lasso" ? 2*Math.PI*t : .20;
        const lift=m.lilyBeat==="crack" ? 1.35-2.25*T.MathUtils.smoothstep(a.frame,m.startup_ticks-4,m.startup_ticks+m.impactTick)
          : m.lilyBeat==="lasso" ? .65 : .18*Math.cos(Math.PI*t);
        tip.lerp(restAxis.set(Math.sin(angle),lift,Math.cos(angle)).normalize(),phase.weight).normalize();
      }
      group.quaternion.setFromUnitVectors(up,tip);
      linkSpace.copy(group.quaternion);
      for (const [i, link] of links.entries()) {
        const wave = Math.sin(clock * 0.24 - i * 0.72);
        // The wave leaves the wrist before reaching the end of the lash.
        const lash = phase ? actionPhase(m,Math.max(0,a.frame-i*.24)).strike : 0;
        const delayed = phase ? reach*(.66+.34*lash) : reach;
        const plane = m?.meleeBranch;
        const coil = plane === "left" ? .34 : plane === "right" ? -.24 : 0;
        link.rotation.set(
          (1 - delayed) * 0.085 + delayed * wave * (plane === "finish" ? .35 : .19),
          delayed * coil * wave,
          (1 - delayed) * (0.49 + 0.04 * wave) + delayed * (wave * 0.15 + coil),
        );
        if (sight) {
          link.rotation.z *= 1-sight;
          link.rotation.x *= 1-sight;
        }
        if (hang > 0) {
          linkAxis.copy(drape[i]);
          linkAxis.z -= (a.flightBlend*.30 + a.gaitSpeed*.14) * (i+1)/links.length;
          linkAxis.x += .025 * wave;
          linkAxis.normalize().applyQuaternion(ori.copy(linkSpace).invert());
          link.quaternion.slerp(ori.setFromUnitVectors(up,linkAxis),hang);
        }
        linkSpace.multiply(link.quaternion);
      }
    }
    traceEdge(cur,gear,a);
  }
}
