import * as T from "three";
import { shellGeometry } from "./anime-modeling.js";
import { gripArm } from "./arm-grip.js";
import { fingerPort, spectrumPorts, wingCrossRoll } from "./melody.js";
import { buildSpectrumSights, placeSpectrumSights, placeWingBlade } from "./melody-fx.js";

const smooth = T.MathUtils.smoothstep;
const rest = new T.Vector3(), port = new T.Vector3();
const portForward = new T.Vector3(0,0,1);
const sparAxis = new T.Vector3(0,1,0), span = new T.Vector3();
const bodyRotation = new T.Quaternion(), rootRotation = new T.Quaternion(), openRotation = new T.Quaternion();
const angles = new T.Euler();
const wingBank=new T.Quaternion();

export function buildSpectrumWings(root) {
  const glassBack = new T.MeshStandardMaterial({color:0xaedbfc, emissive:0x274565,
    metalness:.43, roughness:.24, transparent:true, opacity:.85, side:T.BackSide});
  const glassFront = glassBack.clone();
  glassFront.side = T.FrontSide;
  const frame = new T.MeshStandardMaterial({color:0x303854, metalness:.56, roughness:.33});
  const cyan = new T.MeshBasicMaterial({color:0x84fff5, toneMapped:false});
  const violet = new T.MeshBasicMaterial({color:0xd2adff, toneMapped:false});
  const foil = shellGeometry([[0,0,0,.048,.034],[.18,.012,0,.13,.042],
    [.34,.045,0,.14,.032],[.62,.075,0,.081,.018],[.97,.135,0,.002,.002]]);
  // Three draws transparent DoubleSide back then front. Identical bounds and
  // consecutive mesh IDs preserve that order without invalidating either material.
  function glassFoil() {
    const back = new T.Mesh(foil,glassBack);
    back.add(new T.Mesh(foil,glassFront));
    return back;
  }
  const seam = shellGeometry([[.08,0,0,.008,.007],[.25,.023,0,.013,.009],
    [.59,.069,0,.008,.005],[.91,.125,0,.001,.001]]);
  const collar = new T.TorusGeometry(.055,.012,6,16);
  const rail = new T.CylinderGeometry(.016,.024,.22,6);
  const spar=shellGeometry([[0,0,0,.052,.043],[.19,0,0,.086,.052],
    [.64,0,0,.056,.035],[1,0,0,.031,.026]]);
  const optics = new T.Group();
  root.add(optics);
  const mounts = spectrumPorts.slice(1).map(([x,y,z],i)=>{
    const side = Math.sign(x), high = i>1;
    const mount = new T.Group(), plume = new T.Group();
    const strut=new T.Mesh(spar,frame);
    optics.add(strut);
    mount.name = "PrismWing"+(i+1);
    optics.add(mount); mount.add(plume);
    const hull = glassFoil();
    const stripe = new T.Mesh(seam,high ? cyan : violet);
    plume.add(hull,stripe); stripe.position.z=.038;
    plume.scale.set(side,high ? 1.05 : .78,1);
    plume.rotation.set(-.75,0,-side*(high ? .55 : 1.45));
    const pinion=glassFoil();
    pinion.scale.set(.63,.76,.64);
    plume.add(pinion);
    for (const offset of [-.046,.046]) {
      const tube = new T.Mesh(rail,frame);
      tube.position.set(offset,0,-.085); tube.rotation.x=Math.PI/2;
      mount.add(tube);
    }
    mount.add(new T.Mesh(collar,high ? cyan : violet));
    return {mount, plume, pinion, strut, high, side, point:new T.Vector3(x,y,z)};
  });
  // A segmented targeting iris floats in front of the heart during full burst.
  const iris = new T.Group();
  for (let i=0;i<3;i++) {
    const arc = new T.Mesh(new T.TorusGeometry(.153,.009,6,12,1.64),i===1 ? violet : cyan);
    arc.rotation.z=i*2*Math.PI/3; iris.add(arc);
  }
  iris.position.fromArray(spectrumPorts[0]); optics.add(iris);
  return {mounts,iris,sights:buildSpectrumSights(root)};
}

export function placeSpectrumWings(cur,a,beams,world) {
  const {mounts,iris}=cur.spectrum, m=a.move;
  const full=m?.variant==="fullSpectrum", rails=m?.variant==="twinRail", roll=m?.travel?.roll;
  const blitz=m?.variant==="wingCrossBlitz";
  const ultimate=!!m?.ultimateName;
  const end=m ? m.startup_ticks+m.active_ticks : 0;
  const continued=ultimate && a.canceledMove?.nextStage===m;
  const opened=m ? (continued ? 1 : full ? .52*smooth(a.frame,0,6)+.48*smooth(a.frame,0,m.startup_ticks) : smooth(a.frame,0,m.startup_ticks))*
    (ultimate && m.nextStage ? 1 : 1-smooth(a.frame,end,end+12)) : 0;
  const charging=!a.stun && !a.down && !a.dead ? a.charge/60 : 0;
  const branch=m?.meleeBranch;
  const stroke=branch ? smooth(a.frame,m.startup_ticks*.46,m.startup_ticks+m.active_ticks*.25) : 0;
  cur.root.getWorldQuaternion(rootRotation).invert();
  bodyRotation.copy(rootRotation).multiply(cur.body.getWorldQuaternion(openRotation));
  if (blitz) wingBank.setFromAxisAngle(portForward,wingCrossRoll(m,a.frame));
  for (const [i,{mount,plume,pinion,strut,high,side,point}] of mounts.entries()) {
    const weight=full || ultimate || (rails && !high) ? opened : 0;
    const flare=Math.max(weight,blitz ? opened : rails ? .38*opened : 0,a.awake ? .24 : 0);
    plume.rotation.z=-side*(high ? .55+.48*flare : 1.45+.82*flare);
    pinion.visible=flare>.02;
    pinion.rotation.z=.75*flare;
    // The outside wing opens first on a side cut. Both fan out to load the
    // finisher, then fold as the sabers cross. Gun ports still use full extension.
    const sideCut=branch==="left" || branch==="right";
    const outside=side === (branch==="left" ? 1 : -1);
    const spread=branch==="finish" ? .72-.59*stroke : sideCut ? (outside ? .70 : .23)*stroke
      : branch==="back" ? .47*stroke : .32*(1-stroke);
    const extension=weight || (blitz ? opened : branch ? opened*spread : roll ? .44*opened : .13*charging);
    // Stowed feathers follow the body's roll. At full extension the simulation
    // owns each port, including the point where an adjacent wall stops a barrel.
    rest.set(side*(high ? .38 : .30), high ? 1.09 : .92, high ? -.30 : -.25);
    cur.root.worldToLocal(cur.body.localToWorld(rest));
    const beam=full && beams[i+1];
    if (beam) cur.root.worldToLocal(port.copy(beam.pos));
    // The collar tracks its skirt hinge, but gimbals out the pilot's forward
    // pitch so the four cutting edges stay spread across the flight path.
    else if (blitz) port.set(side*.24,high ? .22 : -.08,.10).applyQuaternion(wingBank).add(rest);
    else port.copy(point);
    mount.position.copy(rest).lerp(port,extension);
    // Telescope from the packed shoulder/hip hinge to the firing collar.
    span.subVectors(mount.position,rest);
    strut.visible=span.lengthSq()>.001;
    if (strut.visible) {
      strut.position.copy(rest);
      strut.scale.y=span.length();
      strut.quaternion.setFromUnitVectors(sparAxis,span.normalize());
    }
    mount.quaternion.copy(bodyRotation).multiply(openRotation.setFromEuler(
      angles.set(-1.18,side*.26,side*(high ? 2.07 : 2.4))));
    openRotation.identity();
    if (beam) openRotation.setFromUnitVectors(portForward,port.copy(beam.dir).applyQuaternion(rootRotation));
    mount.quaternion.slerp(openRotation,weight);
    if (blitz) mount.quaternion.slerp(wingBank,opened);
    placeWingBlade(mounts[i],blitz ? opened : 0,a.frame);
  }
  iris.visible=(!!full || ultimate) && opened>.01;
  if(iris.visible) {
    if(beams[0]) cur.root.worldToLocal(iris.position.copy(beams[0].pos));
    else iris.position.fromArray(spectrumPorts[0]);
    iris.scale.setScalar(opened*(1+.06*Math.sin(a.frame*.6)));
    iris.quaternion.identity();
    if (beams[0]) iris.quaternion.setFromUnitVectors(portForward,port.copy(beams[0].dir).applyQuaternion(rootRotation));
    iris.rotateZ(a.frame*.088);
  }
  placeSpectrumSights(cur,a,world,beams);
}

const fingertip = new T.Vector3(-.13614,.14384,.05926);
const tipAxis = fingertip.clone().normalize(), direction = new T.Vector3();
const handGoal = new T.Vector3(), indexRotation = new T.Quaternion(), parent = new T.Quaternion();

export function fingerPosition(cur,out) {
  return cur.rig.limbs[1].tip.localToWorld(out.copy(fingertip));
}

export function aimFinger(cur,a,point) {
  const m=a.move;
  if (!m || (m.variant!=="prismChord" && m.move_id!=="main_shot")) return;
  const strength=smooth(a.frame,0,m.startup_ticks)*
    (1-smooth(a.frame,m.startup_ticks+m.active_ticks,m.startup_ticks+m.active_ticks+9));
  if (!strength) return;
  handGoal.fromArray(fingerPort);
  direction.set(0,0,1);
  if (a.lock && a.hasAimPoint) {
    direction.copy(a.aimPoint); direction.y+=1;
    cur.root.worldToLocal(direction).sub(handGoal).normalize();
  }
  handGoal.addScaledVector(direction,-fingertip.length()*cur.model.scale.x);
  cur.root.getWorldQuaternion(rootRotation);
  gripArm(cur,0,handGoal,strength,rootRotation,point);
  const wrist=cur.rig.limbs[1].tip;
  wrist.parent.getWorldQuaternion(parent).invert();
  direction.applyQuaternion(rootRotation).applyQuaternion(parent).normalize();
  port.copy(tipAxis).applyQuaternion(wrist.quaternion);
  indexRotation.setFromUnitVectors(port,direction).multiply(wrist.quaternion);
  wrist.quaternion.slerp(indexRotation,strength);
}
