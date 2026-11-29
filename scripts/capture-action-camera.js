import { Vector3 } from "three";

// Measure the posed skin vertices against the lens that actually drew the frame.
export function skinFrustum(model, lens, detached=false) {
  const point=new Vector3();
  let vertices=0, outside=0, maxXY=0;
  model.traverseVisible(mesh=>{
    if (!(detached ? mesh.userData.borrowedGeometry : mesh.isSkinnedMesh)) return;
    const g=mesh.geometry, range=g.drawRange, ids=g.index;
    const end=Math.min(range.start+range.count,ids?.count ?? g.attributes.position.count);
    const seen=new Uint8Array(g.attributes.position.count);
    for(let i=range.start;i<end;i++) {
      const j=ids ? ids.getX(i) : i;
      if(seen[j]) continue;
      seen[j]=1;
      mesh.getVertexPosition(j,point).applyMatrix4(mesh.matrixWorld).project(lens);
      vertices++;
      const xy=Math.max(Math.abs(point.x),Math.abs(point.y));
      maxXY=Math.max(maxXY,xy);
      if(!(xy<=1 && Math.abs(point.z)<=1)) outside++;
    }
  });
  return {vertices,outside,maxXY};
}

// Runs inside Chrome before the character portrait harness installs its studio
// lens. Both images in a pair come from View.draw at the same simulation tick.
export async function captureCameraPairs(form, view, world, step, snapshot, tiles) {
  const [a,b] = world.f;
  function until(label, predicate) {
    for (let i=0; i<600; i++) {
      if (predicate()) return;
      step();
    }
    throw Error(form+" did not reach "+label+" (tick "+world.frame+")");
  }
  function cast(key, gap) {
    until("recovery", () => !a.move && !b.move && !a.stop && !a.land &&
      !b.stun && !b.stop && !b.down && !b.wake && !world.weapons.length);
    a.pos.set(0,0,-gap/2); b.pos.set(0,0,gap/2);
    a.vel.set(0,0,0); b.vel.set(0,0,0);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    for (let i=0; i<24; i++) step();
    if (key === "ultimate") a.awaken();
    if (!a.begin(key)) throw Error("Cannot start "+form+" "+key);
  }
  function casterDraws(label) {
    const model = view.models[a.slot].model;
    const {opaque} = view.renderer.renderLists.get(view.scene,0);
    const draws = opaque.filter(({object}) => {
      if (!object.isSkinnedMesh) return false;
      for (let parent=object; parent; parent=parent.parent) if (parent === model) return true;
      return false;
    }).length;
    if (!draws) throw Error(form+" body was culled in "+label);
    return draws;
  }
  async function pair(label, mode, beat = 0) {
    if (mode === "clashCloseup" || mode === "rushOrbit") {
      const move = a.move;
      // Photograph the developing close-up during the confirmed exchange.
      until(label, () => a.move === move && a.struckAt.has(b.slot) &&
        view.cameras[0].actionCam.mode === mode && view.cameras[0].actionCam.weight >= .65);
    }
    const seat = view.cameras[0], c = seat.actionCam;
    if (c.mode !== mode || c.beat !== beat || c.weight <= 0) {
      throw Error(form+" "+label+" expected "+mode+"/"+beat+" got "+c.mode+"/"+c.beat);
    }
    // Keep the live filter for the next beat. The chase take borrows the same
    // controls, pose and impact kick and advances neither clock.
    await snapshot(label+" · "+mode, a.move.move_id);
    const dynamic = tiles.pop();
    Object.assign(dynamic,{lens:"action", mode, beat, weight:c.weight, casterDraws:casterDraws(label), fov:view.renderCamera.fov});
    view.cameras[0] = {...seat, actionCam:undefined};
    try {
      view.setActionCamera(false);
      await snapshot(label+" · Chase", a.move.move_id);
      Object.assign(tiles.at(-1),{lens:"chase",fov:seat.camera.fov,casterDraws:casterDraws(label+" chase")});
    } finally {
      view.cameras[0] = seat;
      view.setActionCamera(true);
    }
    tiles.push(dynamic);
  }

  if (form === "dual_k") {
    cast("special_melee", 5);
    until("twin rush", () => a.move?.variant === "twinRush" && a.frame >= a.move.startup_ticks+36 && a.stop && a.struckAt.has(b.slot));
    await pair("星轨十六连", "rushOrbit");
  } else if (form === "polearm_z") {
    cast("sub_shot", 2.4);
    if (!b.begin("melee")) throw Error("Cannot start incoming strike");
    until("riposte", () => Number.isFinite(a.riposteAt) && a.time-a.riposteAt >= 5);
    await pair("防反", "parrySnap");
    cast("special_melee", 3.5);
    until("lance contact", () => a.stop && a.struckAt.has(b.slot));
    await pair("霸体突刺", "clashCloseup");
  } else if (form === "knight_x" || form === "pyro_f") {
    cast(form === "knight_x" ? "melee_3" : "special_melee", 2.4);
    until("blade contact", () => a.stop && a.struckAt.has(b.slot));
    await pair(form === "knight_x" ? "格斗第三段" : "冰封斩", "clashCloseup");
  } else if (form === "yura") {
    cast("special_melee", 4);
    until("moon thrust contact", () => a.move?.variant === "moonPass" && a.struckAt.has(b.slot));
    await pair("月弧折返", "rushOrbit");
    return;
  }
  cast("ultimate", form === "caster_a" ? 6 : 3.5);
  const opener = a.move, name = opener.ultimateName;
  if (form==="suzune") {
    for (const [beat,numeral] of [[1,"Ⅰ"],[2,"Ⅱ"]]) {
      until("encore contact",()=>view.cameras[0].actionCam.beat===beat && a.encoreCast.beat===beat);
      await pair(name+" "+numeral,"finisherCutin",beat);
    }
    return;
  }
  if (form !== "polearm_z") {
    until("wind-up", () => a.move === opener && a.frame >= Math.min(15,opener.startup_ticks-1));
    await pair(name+" Ⅰ", "finisherCutin", 1);
  }
  if (form === "pyro_f") return;
  if (form === "polearm_z") {
    until("pillar", () => a.stop && a.struckAt.has(b.slot));
    for (let i=0; i<4; i++) step();
  } else if (form === "dual_k") {
    until("crescent release", () => a.move === opener.nextStage.nextStage &&
      a.frame >= a.move.startup_ticks+6);
  } else {
    until("release", () => a.move?.ultimateName === name && a.move !== opener &&
      a.frame >= a.move.startup_ticks+1 && (!a.move.is_beam || world.weapons.some(s => s.type === "beam" && s.a === a)));
  }
  await pair(name+" Ⅱ", "finisherCutin", 2);
}
