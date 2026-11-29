import {
  Color, ConeGeometry, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Shape,
  ShapeGeometry, SkinnedMesh, Vector3,
} from "three";
import { prepareLegacySkinning } from "./legacy-skinning.js";
import { rushClonesPresent } from "./noel-rush.js";
import { MEPE_TICKS, vsbrPorts } from "./noel.js";

const relative = new Matrix4(), inverse = new Matrix4(), position = new Vector3();
const tints = [0xffcced, 0xb6faff, 0xffd8f0, 0xaeedff];

function heartGeometry() {
  const shape = new Shape();
  shape.moveTo(0,-.10);
  shape.bezierCurveTo(-.04,-.05,-.18,.035,-.105,.11);
  shape.bezierCurveTo(-.065,.15,-.017,.12,0,.078);
  shape.bezierCurveTo(.044,.16,.13,.145,.132,.074);
  shape.bezierCurveTo(.139,.015,.045,-.063,0,-.10);
  return new ShapeGeometry(shape,6);
}

export function buildRushArt(root, model, legacy, gear) {
  // Noel's single body mesh contains her twin tails, ears and costume atlas.
  const source = model.getObjectByProperty("isSkinnedMesh",true);
  const group = new Group();
  group.name = "NoelRushClones";
  group.visible = false;
  root.add(group);
  const heart = heartGeometry();
  const bladeShape = new ConeGeometry(.035,1.1,6).translate(0,.62,0);
  const nearWhite = new MeshBasicMaterial({color:0xe3fcff,toneMapped:false});
  const far = source.geometry.userData.fighterRanges?.at(-1);
  const clones = tints.map((tint,i) => {
    const pivot = new Group();
    group.add(pivot);
    const material = new MeshLambertMaterial({map:source.material.map,color:tint,emissive:tint,emissiveIntensity:.10,
      transparent:true,opacity:.84,side:DoubleSide,forceSinglePass:true,alphaTest:.08});
    const body = new SkinnedMesh(source.geometry,material);
    body.bind(source.skeleton,source.bindMatrix);
    body.morphTargetInfluences = source.morphTargetInfluences;
    body.bindMode = "detached";
    body.matrixAutoUpdate = false;
    body.frustumCulled = false;
    body.onBeforeRender = () => {
      // Skin in the owner's coordinates, then let each pivot translate that pose.
      body.bindMatrixInverse.copy(source.bindMatrixInverse);
      if (far) source.geometry.setDrawRange(...far);
    };
    const blade = new Mesh(bladeShape,nearWhite);
    const badge = new Mesh(heart,new MeshBasicMaterial({
      color:new Color(i % 2 ? 0x95faff : 0xff95ce),side:DoubleSide,toneMapped:false,
    }));
    pivot.add(body,blade,badge);
    return {pivot,body,blade,badge};
  });
  const guns=new Group();
  for (const [i,frame] of gear.frames.entries()) {
    const swivel=frame.swivel.clone();
    const [side,height,reach]=vsbrPorts[i];
    swivel.position.set(side,height,reach-1);
    guns.add(swivel);
  }
  const shield=gear.shield.clone(), spin=gear.spin.clone();
  shield.position.set(0,1,.35);
  shield.scale.setScalar(1.35);
  spin.position.set(0,1,.88);
  clones[0].pivot.add(spin);
  clones[2].pivot.add(shield);
  clones[3].pivot.add(guns);
  if (legacy) prepareLegacySkinning(group);
  return {group,source,clones,guns,shield,spin};
}

export function placeRushArt(art,cur,actor) {
  const {group,source,clones,guns,shield,spin} = art;
  group.visible = rushClonesPresent(actor);
  if (!group.visible) return;
  cur.root.updateMatrixWorld(true);
  inverse.copy(cur.root.matrixWorld).invert();
  relative.multiplyMatrices(inverse,source.matrixWorld);
  const age = actor.mepeTicks ? MEPE_TICKS-actor.mepeTicks+actor.kit.special_melee.startup_ticks : actor.frame;
  const fade = Math.min(1,age/4);
  for (const clone of clones) clone.pivot.visible=false;
  guns.visible=shield.visible=spin.visible=false;
  for (const lane of actor.rushClones) {
    const i=lane.index,clone=clones[i];
    clone.pivot.visible=true;
    clone.pivot.position.copy(position.copy(lane.pos).applyMatrix4(inverse));
    clone.pivot.rotation.y=lane.escort ? Math.atan2(lane.face.x,lane.face.z)-cur.root.rotation.y : 0;
    clone.body.matrix.copy(relative);
    clone.body.material.opacity = .84 * fade;
    clone.blade.position.copy(cur.gear[0].group.position);
    clone.blade.quaternion.copy(cur.gear[0].group.quaternion);
    clone.badge.position.set(Math.sign(lane.lane)*.35,1.99+.11*Math.sin(age*.21+i),0);
    clone.badge.rotation.y = .32*Math.sin(age*.13+i);
    clone.badge.scale.setScalar(fade);
    clone.blade.visible = fade>.34 && (!lane.escort || lane.role==="spin");
    if (!lane.escort) continue;
    if (lane.role==="gun") guns.visible=true;
    if (lane.role==="guard") shield.visible=true;
    if (lane.role==="spin" && lane.move) {
      spin.visible=true;
      spin.rotation.z=lane.frame*1.93;
      spin.scale.setScalar(Math.min(1,lane.frame/lane.move.startup_ticks));
    }
  }
}
