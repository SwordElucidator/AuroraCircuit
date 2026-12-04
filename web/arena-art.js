import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {readAsset} from "./assets.js";
import {stageEntry} from "./stage-packages.js";
import {buildMondstadt} from "./mondstadt-art.js";
import {registerWallBatch} from "./camera-walls.js";
import {registerCoverSlot} from "./cover-art.js";
import { crossingPosts } from "./arena-structures.js";
import { fitSolidSkin } from "./arena-skin.js";
import {paintCourt,finishCover,rimProps,serviceMarkers} from "./district-courts.js";
import { districtSurface } from "./district-surfaces.js";
import { applyWeather, addAirVolumes, blossomFloor } from "./arena-weather.js";
import { finishDeck, finishLandmark, raceBoard } from "./district-finishes.js";
import { addAtmosphere } from "./arena-atmosphere.js";
import { arenaMatte } from "./arena-matte.js";
// Original scenery, batched by primitive. Decorative buildings stand outside the playable rim.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { lightDistrict } from "./arena-lighting.js";
import { paintDistrictDeck, districtCover, buildDistrict, serviceSkin, dockRoughness } from "./arena-districts.js";
import { campusThemes, paintCampusDeck, campusCover, campusSkin, campusGrain } from "./arena-campus-surfaces.js";
import { buildCampus } from "./arena-campus.js";
const TAU = Math.PI * 2;
const frontSidedShapes = new Set([
  "box", "casing", "panel", "bridgeDeck", "roof", "planterLid", "windows", "platform", "drum", "facade", "fieldWall", "deckShell",
]);
function random(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function deckTexture(stage, id, number, anisotropy = 4) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const g = canvas.getContext("2d");
  const scale = canvas.width / (stage.radius * 2);
  g.translate(canvas.width / 2, canvas.height / 2);
  g.scale(scale, scale);
  const paint = campusThemes[id] ? paintCampusDeck : paintDistrictDeck;
  const breakable=new Map(stage.breakableCover);
  const permanent=stage.cover.filter((_,i)=>!breakable.has(i));
  paint(g, {...stage,cover:permanent}, id, random(741 + number));
  paintCourt(g,stage.radius,id,random(291+number));
  // Bake narrow colored contact around cover and around each bridge support.
  g.save();
  g.shadowColor = "rgba(24,26,46,.58)";
  g.shadowBlur = scale * .74;
  g.fillStyle = "rgba(42,36,48,.45)";
  for (const [x,z,w,h] of permanent) g.fillRect(x-w*.5,z-h*.5,w,h);
  for (const layout of stage.crossings)
    for (const [x,z,w,d] of crossingPosts(id,layout)) g.fillRect(x-w/2,z-d/2,w,d);
  g.restore();
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}
// Split the large academy batches along actual world-space quadrants.
// Group static shoreline fixtures by bearing. A camera facing out to sea can
// then reject buildings and vegetation on the opposite side of the island.
function groupCoast(entries){
  const sectors=Array.from({length:8},()=>[]);
  for(const entry of entries){
    const m=entry[0].elements;
    const sector=Math.min(7,Math.floor((Math.atan2(m[14],m[12])+Math.PI)*4/Math.PI));
    sectors[sector].push(entry);
  }
  return sectors.filter(s=>s.length);
}
function groupQuadrants(entries) {
  const quadrants=[[],[],[],[]];
  for(const entry of entries){
    const m=entry[0].elements;
    quadrants[(m[12]<0?1:0)+(m[14]<0?2:0)].push(entry);
  }
  return quadrants.filter(group=>group.length);
}

export function buildPlayfieldCover(kit,id,stage) {
  const breakable=new Map(stage.breakableCover);
  for (const [index, entry] of stage.cover.entries()) {
    const [x,z,w,d,h] = entry;
    kit.solid(x,z,w,d,0,h,()=>{
      if (campusThemes[id]) campusCover(kit, id, entry);
      else districtCover(kit, id, entry, index);
      finishCover(kit,id,entry,index);
      if (breakable.has(index)) {
        // A stepped amber joint on both broad faces, sharing the wall's batch.
        const broadX=w>=d, span=Math.max(w,d), thickness=Math.min(.14,h*.05);
        const paintDepth=.001;
        for (const side of [-1,1]) {
          const X=x+(broadX ? 0 : side*(w/2+.20)), Z=z+(broadX ? side*(d/2+.20) : 0);
          for (const half of [-1,1]) {
            const offset=half*span*.17;
            kit.box(0xffad41,X+(broadX?offset:0),h*(.5+half*.10),Z+(broadX?0:offset),
              broadX?span*.34:paintDepth,thickness,broadX?paintDepth:span*.34);
          }
          kit.box(0xffad41,X,h*.5,Z,broadX?thickness:paintDepth,h*.2-thickness,broadX?paintDepth:thickness);
        }
      }
    },breakable.has(index) ? index : undefined);
  }
}
export function buildArena(view,id,s,number) {
  const ready=buildStageEnvironment(view,id,s,number), entry=stageEntry(s.id);
  if (!entry?.assets.landmark) return ready;
  const environment=view.environment;
  const landmark=readAsset(entry.folder+entry.assets.landmark)
    .then(bytes=>new GLTFLoader().parseAsync(bytes,""))
    .then(({scene})=>environment.add(scene));
  return Promise.all([ready,landmark]);
}
function buildStageEnvironment(view, id, s, number) {
  if (s.id==="gi_mondstadt") return buildMondstadt(view,id,s);
  const [, , , dark, paint] = s.palette,
    { environment: env } = view,
    r = s.radius;
  const campus = campusThemes[id];
  const districtTime={value:0};
  const ready = [lightDistrict(view, id, r, s.id ?? id)];
  const geos = {
    box: new T.BoxGeometry(1, 1, 1),
    casing: new RoundedBoxGeometry(1, 1, 1, 1, .018),
    platform: new T.CylinderGeometry(1, 1, 1, 128),
    drum: new T.CylinderGeometry(1, 1, 1, 32),
    cone: new T.ConeGeometry(1, 1, 8),
    facet: new T.OctahedronGeometry(1),
    hoop: new T.TorusGeometry(1, 0.065, 10, 64),
    dish: new T.SphereGeometry(1, 36, 12, 0, TAU, 0, 1.18),
  };
  const pieces = new Map(),
    tmp = new T.Object3D();
  geos.coverMark = new T.PlaneGeometry(1,1);
  geos.lamp = new T.BoxGeometry(1, 1, 1);
  geos.roof = new T.BoxGeometry(1, 1, 1);
  // Sample only the border colour on the thin fascia. The painted pattern belongs to the lid.
  const {normal, uv} = geos.roof.attributes;
  for (let i=0; i<uv.count; i++) if (normal.getY(i)<.9) uv.setXY(i,.005,.005);
  if (s.crossings.length) geos.bridgeDeck = geos.roof.clone();
  if (id === "verdant_vault") geos.planterLid = geos.roof.clone();
  if (campus) {
    geos.facade = new T.BoxGeometry(1, 1, 1);
    geos.sign = new T.PlaneGeometry(1, 1);
    if (id === "verdant_vault" || id === "tidal_lock") {
      const front = geos.facade.attributes, coast = id === "tidal_lock";
      for (let i=0;i<front.uv.count;i++) {
        if (Math.abs(front.normal.getX(i))<.9) continue;
        front.uv.setXY(i,(coast?.29:.25)+(coast?.53:.75)*front.uv.getX(i),
          coast?.13+.66*front.uv.getY(i):front.uv.getY(i));
      }
      geos.instrument = new T.PlaneGeometry(1, 1);
      geos.windows = new T.BoxGeometry(1,1,1);
      const uv = geos.windows.attributes.uv;
      for(let i=0;i<uv.count;i++)
        uv.setXY(i,(coast?.29:.25)+uv.getX(i)*(coast?.53:.75),coast?.13+uv.getY(i)*.66:uv.getY(i));
    }
    geos.fieldWall = new T.BoxGeometry(1, 1, 1);
  } else {
    geos.panel = new T.BoxGeometry(1, 1, 1);
    if (id === "cloud_harvest") {
      geos.taper = new T.CylinderGeometry(.56, 1, 1, 24);
    }
  }
  const bridgeOccluders=view.environment.userData.bridgeOccluders=[];
  const walls=view.cameraWalls=view.solids.map(box=>({box,slots:[],level:0}));
  const bridgeWalls=view.environment.userData.bridgeWalls=[];
  let buildingBridge=false, skin=null, coverIndex, wall;
  function put(shape, tint, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    if (!pieces.has(shape)) pieces.set(shape, []);
    tmp.position.set(x, y, z);
    tmp.scale.set(w, h, d);
    tmp.rotation.set(rx, ry, rz);
    tmp.updateMatrix();
    const matrix=tmp.matrix.clone();
    pieces.get(shape).push([matrix,tint,undefined,coverIndex,wall]);
    if (skin && !(shape==="facet" && (id==="verdant_vault" || id==="cloud_harvest"))) {
      const geo=geos[shape];
      if (!geo.boundingBox) geo.computeBoundingBox();
      skin.push({matrix,bounds:geo.boundingBox.clone().applyMatrix4(matrix)});
    }
    if(buildingBridge && shape!=="lamp"){bridgeOccluders.push(matrix);bridgeWalls.push(wall);}
  }
  const box = (...a) => put("box", ...a),
    drum = (...a) => put("drum", ...a);
  const kit = { box, drum, put, spar, geos, solid(x,z,w,d,bottom,h,build,index) {
    coverIndex=index;
    wall=walls.find(({box})=>box.min.x===x-w/2 && box.min.z===z-d/2 && box.min.y===bottom &&
      box.max.x===x+w/2 && box.max.z===z+d/2 && box.max.y===bottom+h);
    skin=[];
    try { build(); fitSolidSkin(skin,x,z,w,d,bottom,h); }
    finally { skin=null; coverIndex=undefined; wall=undefined; }
  }, groundClear(x,z,width,depth){
    return !s.cover.some(([cx,cz,w,d])=>Math.abs(x-cx)<(width+w)/2 && Math.abs(z-cz)<(depth+d)/2);
  }, mark(cell,...transform){
    put("coverMark",0xffffff,...transform);pieces.get("coverMark").at(-1)[2]=cell%8;
  }, bridge(build){
    buildingBridge=true;
    try{build();}finally{buildingBridge=false;}
  }};
  function spar(tint, x, y, z, X, Y, Z, width) {
    const a = new T.Vector3(x, y, z),
      b = new T.Vector3(X, Y, Z),
      dir = b.clone().sub(a);
    const rot = new T.Euler().setFromQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        dir.clone().normalize(),
      ),
    );
    box(
      tint,
      (x + X) / 2,
      (y + Y) / 2,
      (z + Z) / 2,
      width,
      dir.length(),
      width,
      rot.x,
      rot.y,
      rot.z,
    );
  }
  const anisotropy = Math.min((view.quality ?? 1.3) >= 2 ? 8 : 4, view.renderer?.capabilities?.getMaxAnisotropy?.() ?? 4);
  // Horizontal playing surface is flat, with the rim descending towards the outer landscape.
  const surface = new T.Mesh(
    new T.PlaneGeometry(2*r, 2*r),
    new T.MeshStandardMaterial({
      map: deckTexture(s, id, number, anisotropy),
      roughness: 0.94,
      envMapIntensity: id === "polar_dock" ? 2.25 : 1,
      roughnessMap: id === "polar_dock" ? dockRoughness(s) : null,
    }),
  );
  if (campus) {
    surface.material.normalMap = campusGrain(id, r);
    surface.material.normalMapType = T.ObjectSpaceNormalMap;
    surface.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        vec3 grain = texture2D(normalMap, vNormalMapUv).rgb;
        diffuseColor.rgb *= .84 + grain.b * .32;
      `).replace("#include <normal_fragment_maps>", `
        vec2 slope = (grain.rg - vec2(128./255.)) * .11;
        normal = normalize(normalMatrix * vec3(slope, 1.));
      `);
    };
  }
  if(id==="cloud_harvest")surface.material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 deckPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\ndeckPoint=position.xy;");
    shader.fragmentShader="varying vec2 deckPoint;\n"+shader.fragmentShader.replace("#include <map_fragment>",`
      #include <map_fragment>
      vec2 p=deckPoint;float grain=sin(p.x*9.2+.9*sin(p.y))*.5+.5*cos(dot(p,vec2(6.8,5.4)));
      float joints=min(abs(fract(p.x/5.)-.5),abs(fract(p.y/7.)-.5));
      diffuseColor.rgb*=.96+.056*grain/(1.+fwidth(grain))-.12*(1.-smoothstep(.001,.006+fwidth(joints),joints));
      diffuseColor.rgb+=vec3(.012,.025,.028)*smoothstep(10.,60.,length(p));
    `);};
  finishDeck(surface.material,id,r);
  applyWeather(surface.material,id,"deck",districtTime);
  districtSurface(surface.material,id,"deck",districtTime,r);
  surface.receiveShadow = true;
  surface.rotation.x = -Math.PI / 2;
  env.add(surface);
  if (id !== "tidal_lock") {
    // The painted deck is the only lid. Even a small gap above a second lid
    // collapses to the same depth at the height of the overhead camera.
    geos.deckShell = new T.PlaneGeometry(1, 1);
    const rim = (color, top, bottom, yaw) => put("deckShell", color,
      r*Math.sin(yaw), (top+bottom)/2, r*Math.cos(yaw), 2*r, top-bottom, 1, 0, yaw);
    for (const yaw of [0, Math.PI/2, Math.PI, -Math.PI/2]) {
      rim(dark, 0, -.29, yaw);
      rim(paint, -.29, -.47, yaw);
      rim(dark, -.47, -2.03, yaw);
    }
    put("deckShell", dark, 0, -2.03, 0, 2*r, 2*r, 1, Math.PI/2);
  }
  buildPlayfieldCover(kit,id,s);
  if(["verdant_vault","tidal_lock","lunar_velodrome"].includes(id))geos.pennant=new T.PlaneGeometry(1,1,9,2);
  rimProps(kit,id,r);
  if (campus) buildCampus(view, kit, id, s);
  else buildDistrict(view, kit, id, s);
  // Repeated scenery shares geometry/material and one draw call per shape.
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    side: T.DoubleSide,
  });
  // Closed structures cast from their back faces so broad roofs do not shadow themselves.
  mat.shadowSide = T.BackSide;
  const solid = mat.clone();
  solid.side = T.FrontSide;
  const multisampled = view.renderer.getContext().getContextAttributes().antialias;
  let facadeMap;
  for (const [shape, entries] of pieces) {
    const base = frontSidedShapes.has(shape) ? solid : mat;
    let material = base;
    if(shape==="coverMark")material=serviceMarkers(id);
    else if(shape==="fallenPetals")material=blossomFloor(districtTime);
    else if (shape === "scoreboard") material=raceBoard();
    else if (shape==="dome" || shape==="reflector" || (id==="prism_relay" && shape==="facet")){
      material=base.clone();
      material.metalness=shape==="reflector"?.67:.46;
      material.roughness=shape==="dome"?.20:.31;
      material.envMapIntensity=2.8;
      if(shape==="facet"){material.emissive.setHex(0x4fadb4);material.emissiveIntensity=.68;}
    }
    else if (shape === "lamp") material = new T.MeshBasicMaterial();
    else if (shape === "panel") {
      material = base.clone();
      material.map = serviceSkin(id === "cloud_harvest");
    } else if (shape === "facade" || shape === "windows") {
      if (!facadeMap) {
        facadeMap = new T.Texture();
        facadeMap.colorSpace = T.SRGBColorSpace;
        facadeMap.anisotropy = anisotropy;
        ready.push(new T.ImageLoader().loadAsync("assets/architecture/" + (s.id ?? id) + ".webp").then(image => {
          facadeMap.image = image;
          facadeMap.needsUpdate = true;
        }));
      }
      material = base.clone();
      material.map = facadeMap;
      if (shape === "windows") {
        material.roughness = .32;
        material.metalness = .18;
        material.envMapIntensity = 2.2;
      }
    } else if (["fieldWall", "roof", "bridgeDeck", "planterLid", "instrument", "sign", "clock", "seating", "mirror"].includes(shape)) {
      material = base.clone();
      material.map = campusSkin(id, shape);
      if (shape === "bridgeDeck" && id === "cloud_harvest") {
        material.roughness = .33;
        material.metalness = .24;
        material.envMapIntensity = 2.0;
      } else if (shape === "mirror") {
        material.roughness = .19;
        material.metalness = .68;
        material.envMapIntensity = 3.4;
      }
    } else if (geos[shape].hasAttribute("color")) {
      material = base.clone();
      material.vertexColors = true;
    }
    if (material.isMeshStandardMaterial && !material.metalness && material.roughness>=.55) material=arenaMatte(material,id,shape);
    finishLandmark(material,id,shape);
    applyWeather(material,id,shape,districtTime);
    districtSurface(material,id,shape,districtTime,r);
    // Each campus tree has twelve nearby crown instances. Keep conservative
    // per-tree bounds so each split camera submits only its visible canopies.
    const coastal=id==="tidal_lock" && entries.length>=20 && ["box","frond","drum","roof","cone","hull","lamp","casing","facet"].includes(shape);
    const groups = coastal ? groupCoast(entries) : shape === "blossom"
      ? Array.from({length: Math.ceil(entries.length / 12)}, (_, i) => entries.slice(i * 12, i * 12 + 12))
      : (id==="verdant_vault" && entries.length>70 && ["box","casing","facet","drum","platform","windows"].includes(shape))
        ? groupQuadrants(entries) : [entries];
    const hasWalls = entries.some(entry=>entry[4]);
    // Prepare the geometries before installing any group-specific instance attributes.
    const geometries = groups.map((_,i)=>hasWalls && i ? geos[shape].clone() : geos[shape]);
    for (const [groupIndex,group] of groups.entries()) {
      const geometry = geometries[groupIndex];
      const batch = new T.InstancedMesh(geometry, material, group.length);
      if (hasWalls) {
        batch.userData.cameraWalls=group.map(entry=>entry[4]);
        registerWallBatch(batch,batch.userData.cameraWalls,multisampled);
      }
      group.forEach(([matrix, tint,,index], i) => {
        batch.setMatrixAt(i, matrix);
        batch.setColorAt(i, new T.Color(tint));
        if (index!==undefined) {
          (batch.userData.coverIndices ??= new Map()).set(i,index);
          registerCoverSlot(view,index,batch,i,true);
        }
      });
      if(shape==="coverMark")batch.geometry.setAttribute("markerCell",new T.InstancedBufferAttribute(Float32Array.from(group,e=>e[2]),1));
      batch.castShadow = shape !== "lamp" && shape !== "platform" && shape !== "sign" && shape !== "clock";
      if (["instrument","hoop","fallenPetals","pennant","coverMark"].includes(shape)) batch.castShadow=false;
      if(geos[shape].userData.shadowVertices){
        // Keep the crown's shadow under the tree. Its individual blossom tufts
        // are smaller than the useful detail in the full-arena directional map.
        const count=geometry.userData.shadowVertices;
        batch.onBeforeShadow=()=>geometry.setDrawRange(0,count);
        batch.onAfterShadow=()=>geometry.setDrawRange(0,Infinity);
        const center=new T.Vector3(),vp=new T.Vector4();
        batch.onBeforeRender=(renderer,scene,camera)=>{
          let vertices=Infinity;
          const logicalH=renderer.getCurrentViewport(vp).w/Math.max(1,renderer.getPixelRatio());
          if(renderer.getScissorTest() && logicalH<=480){
            center.copy(batch.boundingSphere.center).applyMatrix4(camera.matrixWorldInverse);
            const pixels=batch.boundingSphere.radius*logicalH*camera.projectionMatrix.elements[5]/Math.max(.1,-center.z);
            if(pixels<98)vertices=count;
          }
          geometry.setDrawRange(0,vertices);
        };
      }
      batch.receiveShadow = shape !== "lamp";
      batch.userData.shape=shape;
      batch.matrixAutoUpdate = false;
      batch.computeBoundingSphere();
      env.add(batch);
    }
  }
  for (const [shape, geo] of Object.entries(geos))
    if (!pieces.has(shape)) geo.dispose();
  addAtmosphere(view,id,r);
  const tier=addAirVolumes(view,id,r,districtTime);
  const animate=env.userData.animate;
  env.userData.animate=frame=>{districtTime.value=frame/60;tier(view.splitCount??1,view.quality);animate?.(frame);};
  return Promise.all(ready);
}
