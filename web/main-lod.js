import {BufferAttribute, Vector3, Vector4} from "three";

// Each tier is self-contained. The GLB index accessor is the portrait, and its
// three battle buffer views address only vertices present in that same GLB.
export async function loadFighterLods(pending, optional = false) {
  const asset = await pending, jobs = [];
  asset.scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry, {battleLodsV1} = g.userData;
    if (optional && !battleLodsV1) return;
    if (battleLodsV1?.length !== 3) throw Error("Missing fighter battle geometry");
    for (const name of ["weave","cavity"]) {
      if (g.hasAttribute("_"+name)) {
        g.setAttribute(name,g.getAttribute("_"+name));
        g.deleteAttribute("_"+name);
      }
    }
    jobs.push(Promise.all(battleLodsV1.map(level => asset.parser.getDependency("bufferView",level.bufferView)))
      .then(buffers => {
        const original = g.index.array, Type = original.constructor;
        const index = new Type(original.length + battleLodsV1.reduce((n,l) => n+l.count,0));
        const ranges = [[0,original.length]];
        index.set(original);
        let offset = original.length;
        for (const [i,buffer] of buffers.entries()) {
          const level = battleLodsV1[i], values = level.componentType === 5123 ? new Uint16Array(buffer) : new Uint32Array(buffer);
          if (values.length !== level.count) throw Error("Invalid fighter battle indices");
          ranges.push([offset,values.length]); index.set(values,offset); offset+=values.length;
        }
        g.userData.fighterRanges = ranges;
        g.setIndex(new BufferAttribute(index,1));
        g.setDrawRange(...ranges[2]);
      }));
  });
  await Promise.all(jobs);
  return asset;
}

const center = new Vector3(), viewport = new Vector4(), cameraHistory = new WeakMap();
export function shareLodHistory(lens,seatCamera) { cameraHistory.set(lens,seatCamera); }

export function bindMainLod(mesh,root,view) {
  const g=mesh.geometry, ranges=g.userData.fighterRanges;
  if (!ranges) return false;
  const history=new WeakMap();
  let last=2;
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    center.setFromMatrixPosition(root.matrixWorld); center.y+=.95;
    const depth=-center.applyMatrix4(camera.matrixWorldInverse).z;
    const viewportHeight=renderer.getCurrentViewport(viewport).w/Math.max(1,renderer.getPixelRatio());
    const height=.95*viewportHeight*camera.projectionMatrix.elements[5]/Math.max(.1,depth);
    mesh.userData.screenHeight=height;
    const key=cameraHistory.get(camera)??camera, prior=history.get(key)??2;
    const split=view.splitCount===4;
    if (view.portraitSubject===root && !split) last=0;
    else {
      last=depth<=0 ? 3 : height>(prior===1?176:202) ? 1 : height>(prior===3?116:96) ? 2 : 3;
      if(split) last=Math.max(2,last);
      history.set(key,last);
    }
    g.setDrawRange(...ranges[last]);
  };
  mesh.onBeforeShadow=()=>g.setDrawRange(...ranges[3]);
  mesh.onAfterShadow=()=>g.setDrawRange(...ranges[last]);
  return true;
}
