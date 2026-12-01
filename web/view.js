import {CoverDebris} from "./cover-debris.js";
import {showCoverHealth} from "./cover-art.js";
import {armorModel} from "./fighter-packages.js";
import {spatialBurst,sampleSpatialBurst} from "./meridian-fx.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import {buildPhantomGear,placePhantomGear} from "./sylvie-gear.js";
import {fighterPalettes} from "./fighter-colors.js";
import {buildGuardField,placeGuardField} from "./guard-field.js";
import {HitstunCamera, steadyLens} from "./steady-lens.js";
import { cleaverImpact, placeCleaverImpact } from "./chloe-fx.js";
import { cleaverGlow } from "./chloe.js";
import { cacheCoastShadow } from "./arena-shadow-visibility.js";
import { sampleAttackRadar,sampleWingContacts } from "./attack-radar.js";
import { loadBlastField } from "./atomic-blast-art.js";
import { installEmissiveGlow, awakeningWake, placeAwakeningWake } from "./emissive-glow.js";
import { loadFighterLods, bindMainLod, shareLodHistory } from "./main-lod.js";
import { installBlastPass } from "./blast-pass.js";
import { bakeCavity } from "./cavity.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneRig } from "three/addons/utils/SkeletonUtils.js";
import { v, redReticle } from "./combat.js";
import { alignCannons, mountIronAngel, placeIronLights } from "./rose-mecha.js";
import { buildCafeGuitar } from "./cafe-guitar.js";
import { moonWake } from "./yura-fx.js";
import { moonArray, poseMoonArray } from "./moon-blades.js";
import { buildSpectrumWings, placeSpectrumWings } from "./melody-art.js";
import { wingCrossImpact, sampleWingCrossImpact } from "./melody-fx.js";
import { chloeParts, chloeArmament, placeChloeArmament } from "./chloe-art.js";
import {buildZoomGear,placeZoomGear} from "./noel-gear.js";
import {buildRushArt,placeRushArt} from "./noel-rush-art.js";
import {captureMepeEcho} from "./guard-field.js";
import { buildGear, placeGear } from "./held-gear.js";
import { placeSpearFx, dragonImpact, advanceDragonImpact } from "./longyan-fx.js";
import { buildCostume } from "./costume-art.js";
import { weaponArt, placeWeapon, attackCue, showCue } from "./weapon-art.js";
import { vaultCrater } from "./rin-vfx.js";
import { kaidenFlash, tickKaidenFlash } from "./kaiden-fx.js";
import { buildEventBurst, fatalShatter, kaidenWake, tickEventBurst } from "./event-burst.js";
import { thunderBurst } from "./thunder-wave-art.js";
import { motionFor, contactMove } from "./move-style.js";
import { placeLilyPose, retireLilyPose, lilyBurst, advanceLilyBurst } from "./lily-wings-fx.js";
import { rigFor, poseFighter } from "./choreography.js";
import { buildPlumes, placePlumes } from "./boost-plume.js";
import {
  applyMobilityLens, buildMobilityFx, placeMobilityFx, recordStep,
  sampleMobilityLens, startMobilityFx,
} from "./mobility-fx.js";
import {
  anchorImpact,
  applyImpactKick,
  buildImpact,
  placeImpact,
  triggerImpact,
} from "./hit-impact.js";
import { portraitAnchor, placeHeroLens } from "./hero-portrait.js";
import { heroBeat, actionSubject, aimLock, clipCameraEye, placeChaseEye, slideChaseEye, createActionCamera, ensureTargetVisible, limitBattlePitch, needsSteadyChase, sampleActionCamera, resetActionCamera, applyActionCamera, targetInFrame } from "./action-camera.js";
import { buildArena } from "./arena-art.js";
import {collectSamplers, filterSamplers, loadDistrictReflection, reflectDistrict, sizeDistrictShadow} from "./arena-lighting.js";
import {DuelFrameBudget,backingRatio} from "./frame-budget.js";
import {combatWarmup,compileCombatScene} from "./combat-warmup.js";
import { buildShadow, placeShadow } from "./fighter-shadow.js";
import { combatLights } from "./combat-lights.js";
import { applyHeightFog } from "./height-fog.js";
import { prepareShadowLod } from "./shadow-lod.js";
import { FighterMotion } from "./fighter-motion.js";
import { seraphinaImpact, sampleSeraphinaImpact } from "./seraphina-fx.js";
import { courtBurst, foilTipGlint, advanceCourtBurst } from "./court-magic.js";
import { yukinoBurst, placeYukinoBurst, frostSprintDepth, placeFrostStream } from "./yukino-fx.js";
import { seleneBurst, placeSeleneBurst } from "./selene-fx.js";
import { placeGuitarBeat } from "./cafe-music-fx.js";
import { buildSkillFx, placeSkillFx, buildPressureWave, placePressureWave } from "./skill-fx.js";
import { dressArmour, dressEquipment, dressHuman, fighterPalette, fighterTint } from "./fighter-material.js";
import { bindHurtFace, faceOnHit, painWeight, expressionPose, poseHurtFace } from "./hurt-face.js";
import { prepareLegacySkinning } from "./legacy-skinning.js";
import { ArenaTerrain } from "./arena-terrain.js";
import { readAsset } from "./assets.js";
import { rosterAssets, fighterModels, fighterUrl, evictInactive } from "./match-loading.js";
import { releaseFringe } from "./portrait-lighting.js";
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
  texLoader = new T.TextureLoader();
const color = (m) => new T.Color().fromArray(m || [0.55, 0.9, 1]);
function glow(geometry, tint, opacity = 0.85) {
  return new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      color: tint,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
    }),
  );
}
const blinkStreak = new T.OctahedronGeometry(1);
blinkStreak.userData.reusable = true;
const tracerTube = new T.CylinderGeometry(1, .68, 1, 12);
tracerTube.userData.reusable = true;
const tracerAxis = new T.Vector3(0,1,0);
const clearChaseGoal = v(), chaseTravel = v();
const chaseLine = v(), chaseRight = v(), chaseGoal = v(), chaseAim = v(), chaseFocus = v(), lockChest = v(), chaseRay = v();
function behindCover(focus, fighter, clip) {
  chaseRay.copy(fighter.pos);
  chaseRay.y += 1;
  chaseRay.sub(focus);
  const distance = chaseRay.length();
  return distance > .001 && clip(focus, chaseRay.divideScalar(distance), distance) < distance;
}
// Both lenses are unparented. Object3D.copy also clones animations and userData.
function copyChaseLens(lens, camera) {
  lens.position.copy(camera.position);
  lens.quaternion.copy(camera.quaternion);
  lens.up.copy(camera.up);
  lens.fov = camera.fov;
  lens.aspect = camera.aspect;
  lens.zoom = camera.zoom;
  lens.near = camera.near;
  lens.far = camera.far;
  lens.filmGauge = camera.filmGauge;
  lens.filmOffset = camera.filmOffset;
  lens.view = camera.view;
  lens.layers.mask = camera.layers.mask;
  lens.projectionMatrix.copy(camera.projectionMatrix);
  lens.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  lens.updateMatrixWorld();
  return lens;
}
function dispose(root) {
  const seen = new Set();
  root.traverse((n) => {
    if (n.isInstancedMesh) n.dispose();
    if (n.isSkinnedMesh) n.skeleton.dispose();
    for (const item of [n.geometry, n.customDepthMaterial, ...[].concat(n.material || [])]) {
      if (!item || item.userData?.reusable || item.userData?.cachedAsset || seen.has(item) || (n.isSprite && item === n.geometry))
        continue;
      seen.add(item);
      for (const val of Object.values(item))
        if (val?.isTexture && val !== root.userData.districtReflection && !val.userData.sharedFx && !val.userData.cachedAsset) val.dispose();
      item.dispose();
    }
  });
  root.userData.districtReflection?.dispose();
}
function disposeAsset(asset) {
  if (!asset?.scene) return;
  const seen = new Set();
  const images = new Set();
  asset.scene.traverse(n => {
    n.skeleton?.dispose();
    for (const item of [n.geometry, ...[].concat(n.material || [])]) {
      if (!item || seen.has(item)) continue;
      seen.add(item);
      item.userData?.disposePortraitPages?.();
      for (const val of Object.values(item))
        if (val?.isTexture && !val.userData?.sharedFx && !seen.has(val)) {
          seen.add(val); images.add(val.image); val.dispose();
        }
      item.dispose();
    }
  });
  for (const image of images) image?.close?.();
}
// Sprite quads and textures belong to Three or the scene. Detached Chloe limbs
// also borrow the live skin's geometry. Materials on released effects are owned.
export function disposeTransient(root,retain) {
  root.removeFromParent();
  const seen=new Set();
  root.traverse(node=>{
    const geometry=node.isSprite || node.userData.borrowedGeometry ? null : node.geometry;
    for (const item of [geometry,...[].concat(node.material ?? [])]) {
      if (!item || item.userData.reusable || seen.has(item)) continue;
      seen.add(item);
      if(!retain?.(item))item.dispose();
    }
    if (node.isInstancedMesh) node.dispose();
  });
}
// Each View owns one copy of each FX template, including Three's sprite quad.
// Effects attached to a posed fighter can join the same cache after loading.
class MatchScene extends T.Scene {
  constructor(geometries) {
    super();
    this.geometries=geometries;
  }
  adoptGeometry(root) {
    root.traverse(node=>{
      const g=node.geometry;
      if (!g || (!node.isSprite && !g.userData.reusable) || g.userData.contactShadow || g.userData.matchOwned) return;
      let local=this.geometries.get(g);
      if (!local) {
        local=g.clone();
        local.userData={...g.userData,reusable:true,matchOwned:true};
        this.geometries.set(g,local);
      }
      node.geometry=local;
    });
  }
  add(...objects) {
    for (const root of objects) this.adoptGeometry(root);
    return super.add(...objects);
  }
}
export class View extends ArenaTerrain {
  constructor(canvas) {
    super();
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      stencil: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.setQuality(1);
    this.camera = new T.PerspectiveCamera(46, 1, 0.12, 650);
    this.renderCamera = this.camera.clone();
    this.actionCameraEnabled = true;
    this.motionStyle = "steady";
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.sprites = new Map();
    this.spriteLoads=new Map();
    this.cache = new Map();
    this.warmEffects = new Map();
    this.activeAssetUrls = new Set();
    this.canvas = canvas;
    this.generation = 0;
    this.reset();
  }
  setActionCamera(enabled) {
    this.actionCameraEnabled = enabled;
    if (!enabled) for (const seat of this.cameras) {
      if (seat?.actionCam) resetActionCamera(seat.actionCam);
    }
  }
  setQuality(quality) {
    this.quality = quality;
    this.frameBudget=new DuelFrameBudget();
    this.lastSplitShadow=null;
    filterSamplers(this.samplers,quality);
    this.w = 0;
    this.budgetSeats = 0;
    sizeDistrictShadow(this);
  }
  reset(active = new Set()) {
    this.generation++;
    this.activeAssetUrls = active;
    this.frameBudget=new DuelFrameBudget();
    filterSamplers(this.samplers,1);
    this.samplers=null;
    if(this.warmTemplates) disposeTransient(this.warmTemplates);
    this.warmTemplates=null;
    this.retainEffect ??= item => {
      // r160 registers one disposal listener after first use. Materials with
      // additional owner callbacks must release their resources immediately.
      const simpleShader = item.isShaderMaterial && item._listeners?.dispose?.length === 1 && !item.uniforms?.fire;
      if (!simpleShader && !item.isMeshBasicMaterial && !item.isSpriteMaterial) return false;
      const program = this.renderer.properties.get(item).currentProgram;
      if (!program || this.warmEffects.has(program) || this.warmEffects.size >= 64) return false;
      this.warmEffects.set(program, item);
      return true;
    };
    this.effectWidth=0;this.lastSplitShadow=null;
    this.releaseGlow?.();this.releaseGlow=null;
    this.releaseBlastPass?.();this.releaseBlastPass=null;
    this.sun?.shadow.dispose();
    this.renderer.shadowMap.enabled = false;
    if (this.scene) {
      dispose(this.scene);
      for (const geometry of this.sharedGeometry.values()) geometry.dispose();
    }
    this.sharedGeometry = new Map();
    for (const material of this.warmEffects.values()) material.dispose();
    this.warmEffects.clear();
    this.renderer.renderLists.dispose();
    for (const url of this.cache.keys()) {
      if (!active.has(url)) releaseFringe(url.split("/").pop().slice(0,-4));
    }
    evictInactive(this.cache, active, disposeAsset);
    this.updateCombatLights = null;
    this.victory = null;
    this.sortieAt = undefined;
    this.scene = new MatchScene(this.sharedGeometry);
    this.scene.background = new T.Color(0x8ca6be);
    this.scene.fog = new T.FogExp2(0xa9bdd0, 0.006);
    this.floorBase = 0;
    this.models = [];
    this.motion = [];
    this.solids = [];
    this.breakableCover.clear();
    this.coverDebris=null;
    this.coverSlots=new Map();
    this.fx = [];
    this.tracers = []; this.tracerBatch=null;
    this.freeTracers=[];
    this.visual = new Map();
    this.visibleWeapons=new Set();
    this.poseActors=[];
    this.portraits=new Map();
    this.beats=new Map();
    this.cameras = [];
    this.cameraMatch = null;
    this.environment = new T.Group();
    this.scene.add(this.environment);
    this.sun = new T.DirectionalLight(0xffefd4, 2);
    this.sun.position.set(-1, 2, 0.6);
    this.hemisphere = new T.HemisphereLight(0xefedff, 0xab9caa, 2);
    this.scene.add(this.sun, this.hemisphere);
  }
  dispose() {
    this.reset();
    for (const material of this.warmEffects?.values() ?? []) material.dispose();
    this.warmEffects?.clear();
    for (const texture of this.sprites.values()) texture.dispose();
    this.sprites.clear();
    this.spriteLoads.clear();
    for (const pending of this.cache.values()) pending.then(disposeAsset).catch(() => {});
    this.cache.clear();
    this.renderer.dispose();
  }
  gltf(url, progress) {
    if (this.cache.has(url)) {
      const entry = this.cache.get(url);
      this.cache.delete(url);
      this.cache.set(url, entry);
      return entry;
    }
    const raw = readAsset(url,progress).then(async bytes => {
      if (!MeshoptDecoder.supported) {
        const fallback = await import("../node_modules/meshoptimizer/meshopt_decoder_reference.js");
        loader.setMeshoptDecoder(fallback.MeshoptDecoder);
      }
      return loader.parseAsync(bytes, "assets/fighters/");
    });
    const pending = (armorModel(url)
      ? raw
      : loadFighterLods(raw, url.startsWith("ex/"))
    ).then(asset => {
      asset.scene.updateMatrixWorld(true);
      const bounds = new T.Box3().setFromObject(asset.scene, true);
      const scale = armorModel(url)
        ? 1.7 / (asset.scene.getObjectByName("Head").getWorldPosition(v()).y - bounds.min.y)
        : 1.9 / Math.max(0.1, bounds.max.y - bounds.min.y);
      asset.userData ??= {};
      asset.userData.fitScale = scale;
      asset.userData.fitMinY = bounds.min.y;
      asset.scene.traverse(n => {
        if (n.geometry) n.geometry.userData.cachedAsset = true;
        for (const mat of [].concat(n.material || [])) {
          if (!mat) continue;
          mat.userData.cachedAsset = true;
          for (const val of Object.values(mat))
            if (val?.isTexture) val.userData.cachedAsset = true;
        }
      });
      return asset;
    }).catch(err => {
      if (this.cache.get(url) === pending) this.cache.delete(url);
      throw err;
    });
    this.cache.set(url, pending);
    return pending;
  }
  async fighter(id, definition, reflection = null, modelPath) {
    const custom = id === "mecha_s_mecha";
    const asset = await this.gltf(modelPath ?? fighterUrl(custom ? "iron_angel" : id, this.quality));
    const model = cloneRig(asset.scene),
      root = new T.Group(),
      body = new T.Group();
    root.add(body);
    const palette = fighterPalette(definition,this.districtId);
    const anisotropy = Math.min(this.quality > 1 ? 8 : 4, this.renderer.capabilities.getMaxAnisotropy());
    const detail = custom ? {
      near: model.getObjectByName("IronAngel"), far: model.getObjectByName("IronAngelDistant"),
    } : null;
    if (detail) {
      dressArmour(detail.near, palette, anisotropy);
      bakeCavity(detail.far.geometry);
      detail.far.material = detail.near.material;
      detail.far.skeleton = detail.near.skeleton;
      detail.far.visible = false;
    }
    const faceMeshes = [];
    const caps=this.renderer.capabilities;
    const compactFace=!caps.isWebGL2 && caps.maxAttributes<16;
    const skeletons = new Set();
    model.updateMatrixWorld(true);
    model.traverse((n) => {
      if (n.isMesh) {
        // A conservative bind-space envelope includes poses, jumps and attacks.
        // The frustum applies the object's current world transform for every seat.
        if(id==="chloe")n.frustumCulled=false; // Detached parts travel independently.
        else if(n.isSkinnedMesh){
          // The raw GLTF positions can be centimetres wide before skinning.
          // Measure the bound pose once so close-up frusta include the torso.
          n.computeBoundingSphere();
          n.boundingSphere.radius*=1.45;
          n.frustumCulled=true;
        }
        if (!custom && !definition.behaviorId) dressHuman(n, palette, anisotropy, id, this);
        if (!definition.behaviorId && bindHurtFace(n,id,compactFace)) faceMeshes.push(n);
        if (!bindMainLod(n,root,this)) prepareShadowLod(n);
        if (n.isSkinnedMesh && !skeletons.has(n.skeleton)) {
          const skeleton = n.skeleton, update = skeleton.update.bind(skeleton);
          let lastPose = -1;
          skeletons.add(skeleton);
          skeleton.update = () => {
            if (this.inPoseRender && lastPose === this.poseSerial) return;
            update();
            lastPose = this.poseSerial;
          };
        }
      }
    });
    const fit = asset.userData;
    if (fit?.fitScale !== undefined) {
      model.scale.multiplyScalar(fit.fitScale);
      model.position.y -= fit.fitMinY * fit.fitScale;
    } else {
      const bounds = new T.Box3().setFromObject(model, true);
      // Size the chassis at visor height. Extended fins can project beyond the human silhouette.
      const scale = custom
        ? 1.7 /
          (model.getObjectByName("Head").getWorldPosition(v()).y - bounds.min.y)
        : 1.9 / Math.max(0.1, bounds.max.y - bounds.min.y);
      model.scale.multiplyScalar(scale);
      model.position.y -= bounds.min.y * scale;
    }
    body.add(model);
    const gear = buildGear(root, model, id);
    if (!custom) buildCostume(model, id);
    dressEquipment(model, palette, reflection);
    const gearPalette=id==="chloe" ? {...palette,veil:{value:0}} : palette;
    for (const [index,{group,armour}] of gear.entries()) {
      const silver=id==="dual_k" && index===0;
      dressEquipment(group,silver ? {...gearPalette,nightForm:{value:0}} : gearPalette,reflection);
      if (armour) dressEquipment(armour,gearPalette,reflection);
    }
    const cue = attackCue();
    const skillFx = buildSkillFx(id);
    root.add(cue, skillFx.root);
    const muzzles = custom ? mountIronAngel(model) : [];
    for (const part of [model, ...gear.flatMap(item => item.armour ? [item.group,item.armour] : [item.group])]) {
      part.traverse(n => {
        if (n.isMesh && !n.material?.transparent) n.castShadow = n.receiveShadow = true;
      });
    }
    if (!this.renderer.capabilities.isWebGL2) prepareLegacySkinning(model);
    const rig = rigFor(model, id, custom ? [] : asset.animations);
    if (id==="suzune") rig.guitar=buildCafeGuitar(rig);
    const plumes = buildPlumes(
      root,
      custom ? rig.binders.map((b) => b.userData.outlet) : rig.feet,
      custom ? 0xff334c : 0xffffff,
    );
    const zoomGear=id==="noel" ? buildZoomGear(root,model) : null;
    return {
      root,
      body,
      scene:this.scene,
      model,
      cue,
      skillFx,
      rig,
      plumes,
      gear,
      muzzles,
      moons: id === "yura" ? moonArray(root) : null,
      phantom:id==="sylvie" ? buildPhantomGear(root,model) : null,
      zoomGear,
      rushArt:zoomGear ? buildRushArt(root,model,!caps.isWebGL2,zoomGear) : null,
      spectrum: id === "melody" ? buildSpectrumWings(root) : null,
      parts: id === "chloe" ? chloeParts(model) : null,
      gearVeil: gearPalette.veil,
      palette,
      circuitMount:id==="caster_a"?model.getObjectByName("SpineCostumeMount"):
        id==="dual_k"?model.getObjectByName("HipsCostumeMount"):null,
      faceMeshes, portrait:portraitAnchor(id,faceMeshes,rig),
      auraDye:new T.Color(fighterPalettes[definition.character_id].accent).offsetHSL(0,.22,-.16),
      awakeningWake:awakeningWake(root),
      detail,
    };
  }
  setStage(stage,id) {
    this.coverDebris?.clearBursts();
    for (const slots of this.coverSlots.values()) showCoverHealth(slots,1);
    this.lastSplitShadow=null;
    if (this.sun) this.sun.shadow.needsUpdate=true;
    return super.setStage(stage,id);
  }
  async load(data, ids, id, progress, prepareAudio) {
    const active = rosterAssets(ids, this.quality);
    this.reset(active);
    const gen = this.generation, current = () => this.generation === gen;
    const s = data.stages[id], theme = s.theme ?? id;
    this.districtId = theme;
    this.setStage(s, theme);
    await Promise.all([
      this.renderer.capabilities.isWebGL2 ? loadBlastField() : null,
      loadDistrictReflection(this.scene, id),
      buildArena(this, theme, s, Object.keys(data.stages).indexOf(id) + 1),
    ].map(async work => {
      await work;
      if (current()) progress?.stageReady();
    }));
    if (!current()) return false;
    // Layer 1 contains the district and dressed characters. Foreground combat
    // sprites stay on layer 0 even when they cross a portrait's near plane.
    this.scene.traverse(node => node.layers.enable(1));
    const missing = [...active].filter(url => !this.cache.has(url));
    progress?.models(missing);
    // Limit simultaneous decoded images, vertex streams and rig construction.
    for (const url of missing) {
      await this.gltf(url,progress);
      if (!current()) return false;
    }
    const reflection = this.scene.userData.districtReflection;
    for (const cid of ids) {
      const definition = data.roster[cid], rig = definition.behaviorId ?? cid;
      const [model,alternate] = fighterModels(cid,this.quality);
      const a = await this.fighter(rig === "mecha_s" ? "mecha_s_human" : rig,definition,reflection,model);
      if (!current()) { dispose(a.root); return false; }
      a.model.traverse(node => node.layers.enable(1));
      this.models.push(a);
      this.scene.add(a.root);
      if (alternate) {
        const alt = await this.fighter("mecha_s_mecha",definition,reflection,alternate);
        if (!current()) { dispose(alt.root); return false; }
        alt.model.traverse(node => node.layers.enable(1));
        a.alt = alt;
      }
      a.impact = buildImpact();
      a.guardField=buildGuardField(a,a.alt);this.scene.add(a.guardField.root,a.guardField.echo);
      a.mobilityFx = buildMobilityFx(this.sprite("flare_01", 0xafe5ff));
      this.scene.add(a.impact.root, a.impact.groundMark, a.mobilityFx.root);
      if (a.alt) this.scene.add(a.alt.root);
      a.shadow = buildShadow(this.sun.position.clone().normalize());
      this.scene.add(a.shadow);
    }
    progress?.warmup();
    if (prepareAudio) await prepareAudio();
    if (!current()) return false;
    progress?.publish(1/3);
    reflectDistrict(this.scene, reflection);
    applyHeightFog(this.environment,this.sun);
    this.updateCombatLights = combatLights(this.scene);
    this.scene.traverse(node => { if (node.isLight) node.layers.enable(1); });
    this.releaseBlastPass=installBlastPass(this);
    this.releaseGlow=installEmissiveGlow(this);
    cacheCoastShadow(this);
    this.samplers=collectSamplers(this.scene);
    filterSamplers(this.samplers,this.quality);
    if (this.breakableCover.size) {
      this.coverDebris=new CoverDebris(this.breakableCover.size);
      this.scene.add(this.coverDebris);
    }
    const samples=combatWarmup(this,ids.map(cid=>data.roster[cid]));
    this.scene.add(samples);
    await Promise.all(this.spriteLoads.values());
    if (!current()) return false;
    for(const map of this.sprites.values()) if(map.image) this.renderer.initTexture(map);
    this.camera.position.set(0, 4, -10);
    this.camera.lookAt(0, 1, 0);
    this.camera.updateMatrixWorld();
    if (!await compileCombatScene(this.renderer,this.scene,this.camera,current)) return false;
    samples.removeFromParent();
    this.warmTemplates=samples;
    progress?.publish(2/3);
    return true;
  }
  sprite(name, tint) {
    if (!this.sprites.has(name)) {
      let map;
      const ready=new Promise(resolve=>{
        map=texLoader.load("assets/vfx/"+name+".webp",()=>resolve(),undefined,()=>resolve());
      });
      this.spriteLoads.set(name,ready);
      map.colorSpace=T.SRGBColorSpace;
      map.userData.sharedFx = true;
      this.sprites.set(name, map);
    }
    return new T.Sprite(
      new T.SpriteMaterial({
        map: this.sprites.get(name),
        color: tint,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
  }
  events(events) {
    for (const e of events) {
      if(e.type==="coverHit" || e.type==="coverBreak") {
        if(!this.setCoverHp(e.coverIndex,e.hp)) continue;
        showCoverHealth(this.coverSlots.get(e.coverIndex),e.hp/e.maxHp);
        if(!e.hp) {
          this.lastSplitShadow=null;
          if(this.sun) this.sun.shadow.needsUpdate=true;
          this.coverDebris.start(e);
        }
        continue;
      }
      if(e.a?.def?.character_id==="noel" && ((e.move?.ultimateName && e.type==="moveRelease") ||
         (e.a.mepeTicks && ["dash","step","moveRelease"].includes(e.type) && e.move?.variant!=="mepe"))) {
        const cur=this.models[e.a.slot];
        if(cur?.motionEcho) {
          const mesh=captureMepeEcho(cur,e.pos ?? e.a.pos);
          this.scene.add(mesh);this.fx.push({mesh,life:.38,duration:.75,fixedScale:true});
        }
      }
      if(e.type==="cleaverGround" || (e.type==="hit" && e.move?.variant==="horizonVertical" && e.delivery==="contact")) {
        const burst=cleaverImpact(e);
        this.scene.add(burst.mesh); this.fx.push(burst);
      }
      const spatial=spatialBurst(e);
      if(spatial){this.scene.add(spatial.mesh);this.fx.push(spatial);}
      const lily=lilyBurst(e);
      if (lily) {
        this.scene.add(lily.mesh); this.fx.push(lily);
        if (e.type==="fire") continue;
      }
      const ground=e.type==="hit" && e.move?.swordStroke==="guillotine" ? this.height?.(e.pos,e.pos) : undefined;
      const crimson=seraphinaImpact(e,ground);
      if (crimson) {
        this.scene.add(crimson.mesh); this.fx.push(crimson);
        if (e.type==="wave") continue;
      }
      const seal=courtBurst(e,this);
      if (seal) { this.scene.add(seal.mesh); this.fx.push(seal); }
      const ice=yukinoBurst(e);
      if (ice) { this.scene.add(ice.mesh); this.fx.push(ice); }
      if (e.type==="fire" && e.move?.variant==="frostFanVault") continue;
      const frost=seleneBurst(e);
      if (frost) { this.scene.add(frost.mesh); this.fx.push(frost); }
      const cross=wingCrossImpact(e);
      if (cross) { this.scene.add(cross.mesh); this.fx.push(cross); }
      if (e.type==="active" && e.move?.prismVolley) continue;
      const flash=kaidenFlash(e);
      if (flash) { this.scene.add(flash.mesh); this.fx.push(flash); }
      if (e.type==="fire" && e.move?.variant==="mirageBackflip") continue;
      const rupture=dragonImpact(e);
      if (rupture) {
        this.scene.add(rupture.mesh); this.fx.push(rupture);
        if (e.type==="wave") continue;
      }
      const wake=kaidenWake(e);
      if (wake) {
        this.scene.add(wake.mesh);
        this.fx.push(wake);
      }
      const phantom=moonWake(e,this.models?.[(e.attacker ?? e.a)?.slot]?.moons);
      if (phantom) { this.scene.add(phantom.mesh); this.fx.push(phantom); }
      if (e.type === "moonTurn") continue;

      if (e.type === "tracer") {
        const end=e.end;
        const path = (this.tracerPath ??= v()).subVectors(end,e.pos), length = path.length();
        if (length < .01) continue;
        const matrix = this.tracerPose ??= new T.Object3D();
        matrix.position.copy(e.pos).lerp(end,.5);
        matrix.quaternion.setFromUnitVectors(tracerAxis,path.divideScalar(length));
        const width=e.radius ?? (e.move?.variant==="spiritThrust" ? .12 : e.move?.variant==="mirrorReturn" ? .23 : e.move?.variant==="twinRail" ? .145 : .095);
        matrix.scale.set(width,length,width);matrix.updateMatrix();
        const tracer=this.freeTracers.pop() ?? {matrix:new T.Matrix4(),color:new T.Color()};
        tracer.matrix.copy(matrix.matrix); tracer.color.set(e.tint ?? 0xff5797); tracer.life=.22;
        this.tracers.push(tracer);
        continue;
      }
      if (e.move?.projectile_visual_style === "thunder_wave" &&
          (e.type === "fire" || e.type === "wall" || e.type === "hit")) {
        const burst = thunderBurst(e);
        this.scene.add(burst.mesh);
        this.fx.push(burst);
        if (e.type !== "hit") continue;
      }
      if (e.type==="hit" && e.move?.variant==="vaultCut" && e.attacker?.def?.character_id==="rin") {
        const ground=this.height(e.pos,e.pos);
        if (e.pos.y-ground<1.2) {
          const crater=vaultCrater(e,ground);
          this.scene.add(crater.mesh);
          this.fx.push(crater);
        }
      }
      const model=this.models?.[e.a?.slot];
      if (e.type === "dash" || e.type === "step") {
        if (model?.mobilityFx) startMobilityFx(model.mobilityFx,e);
        if (!this.reducedMotion?.matches && (this.splitCount<4 || e.type==="dash")){
          const shock=buildEventBurst({...e,type:"sonicRing",direction:e.a.impulse,radius:.86});
          this.scene.add(shock.mesh);this.fx.push(shock);
        }
        continue;
      }
      if (model?.mobilityFx && ["warp", "ko", "respawn", "form"].includes(e.type))
        model.mobilityFx.kind = null;
      if(e.type==="shieldBlock" && model?.guardField) {
        model.guardField.hit=e.frame;
        const sparks=buildEventBurst({...e,type:"deflect",direction:e.a.face,radius:1});
        sparks.mesh.position.copy(e.pos);this.scene.add(sparks.mesh);this.fx.push(sparks);
        continue;
      }
      if(e.type==="wardImpact" || e.type==="shieldBlock") {
        const flash=this.sprite("muzzle_05",color(e.color));
        flash.position.copy(e.pos);flash.scale.setScalar(1.7);
        this.scene.add(flash);this.fx.push({mesh:flash,life:.16,fixedScale:true});
        continue;
      }
      if (e.type === "wave" && e.move?.blast_ticks) continue; // Its expanding front is drawn by the live blast.
      if (e.type === "wave" && (e.move?.variant === "pressure" || e.move?.impactFx==="dragonFinisher")) {
        const wave = buildPressureWave(e.pos,e.radius,e.frame);
        const floor=this.height(e.pos,e.pos);
        wave.etching.position.y=(floor-e.pos.y)/e.radius;
        this.scene.add(wave.mesh);
        this.fx.push(wave);
        if (e.move.impactFx==="dragonFinisher") {
          const eruption=buildEventBurst(e);
          eruption.mesh.position.y=floor+.06;
          this.scene.add(eruption.mesh);
          this.fx.push(eruption);
        }
        continue;
      }
      if (e.type === "warp" && e.end) {
        const path = e.end.clone().sub(e.pos), length = path.length();
        if (length > .4 && e.move?.travel?.forwardBlink) {
          path.divideScalar(length);
          for (const side of [-1,1]) {
            const mesh = glow(blinkStreak, color(e.color));
            mesh.position.copy(e.pos).lerp(e.end,.5);
            mesh.position.x += side * path.z * .23;
            mesh.position.z -= side * path.x * .23;
            mesh.position.y += 1 + side * .16;
            mesh.quaternion.setFromUnitVectors(v(0,0,1),path);
            mesh.scale.set(.052,.09,length*.5);
            this.scene.add(mesh);
            this.fx.push({ mesh, life: .18, fixedScale: true });
          }
        }
        if (crimson || ice || e.move?.travel?.forwardBlink) continue;
      }
      if (e.move?.variant==="chimeraFan" && (e.type==="hit" || e.type==="wall")) {
        const fracture=buildEventBurst({...e,type:"chimeraFracture",radius:e.type==="wall" ? .76 : 1.12});
        if (e.type==="wall") fracture.mesh.position.copy(e.pos);
        this.scene.add(fracture.mesh);this.fx.push(fracture);
        if (e.type==="wall") continue;
      }
      if (e.type === "hit" || e.type === "counter") {
        if (e.shatter && !ice) {
          const nova=buildEventBurst(e);
          this.scene.add(nova.mesh);
          this.fx.push(nova);
        }
        const victim=e.victim || e.a, base=this.models?.[victim?.slot], fx=base?.impact;
        if (base) base.faceHit=faceOnHit(base.faceHit,e.kind,victim.time);
        const ticks = e.type === "counter" ? e.move?.counter_stun_ticks : e.move?.applies_stun_ticks;
        if (base && ticks && victim.stun) {
          base.paralyzedUntil=Math.max(base.paralyzedUntil ?? -Infinity, victim.time+ticks);
          base.thunderBind=e.move?.projectile_visual_style==="thunder_wave";
        }
        if (e.healed>0) {
          const caster=this.models[e.attacker.slot];
          if (caster && e.attacker.time >= (caster.drainAt ?? -Infinity)+16) {
            (caster.drainFrom ??= v()).copy(e.pos);
            caster.drainAt=e.attacker.time;
          }
        }
        if (fx) {
          triggerImpact(fx,e,e.frame);
          if (fx.frame===e.frame) this.scene.adoptGeometry?.(fx.root);
          if(fx.frame===e.frame && fx.accent>=.54){
            const support=this.supportAt?.(victim.pos,victim.pos),floor=support?.max.y??this.floorBase;
            if(victim.pos.y-floor<1.1){
              fx.markFrame=e.frame;fx.groundMark.position.set(victim.pos.x,floor+.025,victim.pos.z);
              fx.groundMark.material.color.copy(fx.pieces[0].material.color);
            }
          }
        }
        if (e.kind==="armor" && fx?.frame===e.frame) {
          const clang=buildEventBurst(e);
          this.scene.add(clang.mesh);this.fx.push(clang);
        }
        if (e.type === "hit") continue;
      }
      if (e.type==="respawn" || e.type==="ko" || e.type==="awaken") {
        const base=model;
        if (base) base.paralyzedUntil=base.drainAt=-Infinity;
        if (base && (e.type!=="awaken" || e.escape)) base.faceHit=null;
      }
      if (e.type === "fire" || e.type === "wall") {
        const mesh=this.sprite(e.type==="fire" ? "muzzle_05" : "scratch_01",color(e.color));
        mesh.position.copy(e.pos);
        mesh.rotation.x=1.47;
        this.scene.add(mesh);
        this.fx.push({mesh,life:.32,max:e.radius || 1.5});
        continue;
      }
      if (e.type==="active" && !(e.move?.directional_dash || e.move?.funnel_count)) continue;
      const burst=buildEventBurst(e);
      if (burst) {
        this.scene.add(burst.mesh);
        this.fx.push(burst);
      }
    }
  }
  updateEffects(frame,dt,alpha) {
    this.coverDebris?.advance(dt);
    if (!this.fx.length) return;
    this.fx = this.fx.filter((f) => {
      if (f.spatial) {
        if(sampleSpatialBurst(f,frame+alpha)) return true;
      } else if (f.chloeSpark) {
        if(placeCleaverImpact(f,frame+alpha)) return true;
      } else if (f.lily) {
        if (advanceLilyBurst(f,frame+alpha)) return true;
      } else if (f.court) {
        if (advanceCourtBurst(f,frame+alpha)) return true;
      } else if (f.crimson) {
        if (sampleSeraphinaImpact(f,frame+alpha)) return true;
      } else if (f.yukino) {
        if (placeYukinoBurst(f,frame+alpha)) return true;
      } else if (f.wingCross) {
        if (sampleWingCrossImpact(f,frame+alpha)) return true;
      } else if (f.seleneBurst) {
        if (placeSeleneBurst(f,frame+alpha)) return true;
      } else if (f.kaiden) {
        if (tickKaidenFlash(f,dt)) return true;
      } else if (f.dragon) {
        if (advanceDragonImpact(f,frame+alpha)) return true;
      } else if (f.style) {
        // Fatal shards follow presentation seconds through the initial pose hold.
        const delta=f.finish ? f.finish.elapsed-f.sampledAt : dt;
        if(f.finish)f.sampledAt=f.finish.elapsed;
        if (tickEventBurst(f,delta)) return true;

      } else if (f.releasedAt !== undefined) {
        const u=f.mesh.material.uniforms;
        u.offTime.value=frame-f.releasedAt+alpha;
        if (u.offTime.value < u.lifetime.value) return true;
      } else if (f.front) {
        if (placePressureWave(f,frame+alpha)) return true;
      } else if ((f.life-=dt)>0) {
        if (!f.fixedScale) f.mesh.scale.setScalar((1 - f.life / 0.34) * f.max + 0.05);
        f.mesh.material.opacity = f.life / (f.duration ?? 0.32);
        return true;
      }
      disposeTransient(f.mesh,this.retainEffect);
      return false;
    });
  }
  captureMotion(w) {
    for (const a of w.f) {
      recordStep(this.models[a.slot].mobilityFx, a, w.frame);
      if (this.motion[a.slot]) this.motion[a.slot].capture(a, a.move?.is_beam
        ? w.weapons.filter(s=>s.type==="beam" && s.a===a && s.m.variant!=="flankBeams") : []);
      else this.motion[a.slot] = new FighterMotion(a);
    }
  }
  cameraFor(slot) {
    return this.cameras[slot]?.camera || this.camera;
  }
  listenerFor(slot) {
    return this.cameras[slot]?.listener || this.cameraFor(slot);
  }
  draw(w, dt, seats = [0], alpha = 1, watching = [], finish = null, frameInterval = dt) {
    if (!Array.isArray(seats)) seats = seats ? w.f.map(a => a.slot) : [0];
    if (this.cameraMatch !== w) {
      // A replay or rematch can reuse this view without reloading the scenery.
      const state=w.terrain?.breakableCover;
      if (w.terrain?.layout===this.layout && state?.size &&
          [...state].some(([index,c])=>c.hp!==this.breakableCover.get(index)?.hp)) {
        this.setStage(this.layout,this.theme);
        for (const [index,c] of state)
          if (this.setCoverHp(index,c.hp)) showCoverHealth(this.coverSlots.get(index),c.hp/c.maxHp);
      }
      this.cameraMatch = w;
      this.frameBudget=new DuelFrameBudget();
      this.lastSplitShadow=null;
      for (const state of this.cameras) if (state) state.subject = -1;
    }
    const W = this.canvas.clientWidth,
      H = this.canvas.clientHeight;
    const density = window.devicePixelRatio || 1;
    const duel=seats.length===1 && w.f.length===2;
    if (duel && !finish && this.quality>=1) this.frameBudget.sample(frameInterval);
    const scale=duel ? this.frameBudget.scale : 1;
    const budgetSeats = seats.length >= 4 ? 4 : 1;
    if (W !== this.w || H !== this.h || density !== this.density || budgetSeats !== this.budgetSeats || scale!==this.renderScale) {
      this.w = W;
      this.h = H;
      this.density = density;
      this.budgetSeats = budgetSeats;
      // Calibrate backing density and total pixel budget so Retina displays stay
      // crisp with hardware MSAA without paying 4+ megapixel fillrate overhead.
      this.renderScale=scale;
      this.renderer.setPixelRatio(backingRatio(this.quality,density,W,H,seats.length>=4,scale));
      this.renderer.setSize(W, H, false);
    }
    const poseFrame = w.frame + (finish?.ticks ?? 0);
    const frame = poseFrame + alpha;
    this.scene.userData.presentationTime=frame/60;
    const circuitPulse=this.reducedMotion.matches?1:1+.045*Math.sin(frame*.048);
    const actors=finish?.actors ?? this.poseActors;
    if (!finish?.actors) {
      actors.length=w.f.length;
      for(const a of w.f) actors[a.slot]=this.motion[a.slot]?.sample(a,alpha,w.events.some(e=>e.type==="warp" && e.a===a)) ?? a;
    }
    const portraits=this.portraits, beats=this.beats;
    portraits.clear(); beats.clear();
    if (!finish && this.actionCameraEnabled && !this.reducedMotion.matches) {
      for (const seat of seats) {
        const actor = actors[watching[seat] ?? seat];
        const cast = w.burstCutIn?.casts.find(c => c.slot === actor.slot) ?? w.burstCutIn?.casts[0];
        const subject = cast ? actors[cast.slot] : actor;
        const beat = heroBeat(subject,frame,this.sortieAt,w.burstCutIn,false);
        if (beat) { portraits.set(seat,{slot:subject.slot,beat}); beats.set(subject.slot,beat); }
      }
    }
    actors.forEach((a, i) => {
      const base = this.models[i];
      if (!base) return;
      const cur = a.form && base.alt ? base.alt : base;
      base.root.visible = cur === base && !a.dead;
      if (base.alt) base.alt.root.visible = cur === base.alt && !a.dead;
      cur.root.position.copy(a.pos);
      const hitAge=frame-base.impact.frame;
      if (!finish && a.stop && hitAge>=0 && hitAge<10 && !this.reducedMotion.matches) {
        cur.root.position.addScaledVector(base.impact.direction,.048*(base.impact.accent || 0)*Math.exp(-.29*hitAge)*Math.cos(hitAge*2.65));
      }
      cur.root.rotation.y = Math.atan2(a.face.x, a.face.z);
      const beams = a.move?.is_beam
        ? w.weapons.filter((s) => s.type === "beam" && s.a === w.f[i] && s.m.variant !== "flankBeams")
        : [];
      const icePilot=cur.rig.id==="pyro_f";
      if(icePilot) cur.body.scale.y=1;
      const beat = finish?.victory && i === seats[0] ? {kind:"victory",light:1,age:finish.ticks}
        : beats.get(i);
      cur.paralyzedUntil=base.paralyzedUntil;
      const prone = poseFighter(cur, a, beams, beat);
      const submerged=icePilot ? frostSprintDepth(a) : 0;
      if(icePilot) {
        cur.body.scale.y=1-.94*submerged;
        cur.body.visible=submerged<.98;
        placeFrostStream(cur,a,submerged);
      }

      // The original atlas already defines the eyes and mouth. Hero shots hold
      // that expression for their short camera beat; ordinary play can blink.
      const expression = expressionPose(a,Boolean(beat || finish?.victory));
      cur.palette.portraitLight.value = beat?.light ?? 0;
      poseHurtFace(cur.faceMeshes,beat ? 0 : painWeight(base.faceHit,a.time),expression);
      placeShadow(
        base.shadow,
        cur.rig,
        a,
        prone,
        this.supportAt(a.pos, a.pos),
        this.floorBase,
      );
      if (this.sun.castShadow) base.shadow.material.uniforms.opacity.value *= .48;
      anchorImpact(base.impact, cur);
      alignCannons(cur.muzzles, beams, a);
      if (cur.parts) {
        cur.palette.veilPhase.value=a.time*.42;
        cur.parts.forEach((mesh,i)=>{ mesh.visible=!(a.partsAway & (1<<i)); });
        cur.horizon=w.weapons.find(s=>s.type==="horizon" && s.a===w.f[i]);
        cur.swordArm=w.weapons.find(s=>s.swordDir && s.a===w.f[i]);

        base.shadow.visible=!a.dead && !a.cloak;
        const swordCloaked=!!a.cloak && !cur.swordArm;
        if (cur.cloaked!==!!a.cloak || cur.swordCloaked!==swordCloaked) {
          cur.cloaked=!!a.cloak;
          cur.swordCloaked=swordCloaked;
          for(const [obj,hidden] of [[cur.model,cur.cloaked],[cur.gear[0].group,swordCloaked]])
            obj.traverse(n=>{if(n.isMesh && !n.material.transparent) n.castShadow=!hidden;});
        }
      }
      if (cur.moons) poseMoonArray(cur,a);
      if (cur.spectrum) placeSpectrumWings(cur,a,beams,w);
      if (cur.rig.id==="dual_k") cur.silverAway=w.weapons.some(s=>s.swordOwner===w.f[i]);
      placeGear(cur, a, prone);
      if (submerged>=.98) for (const gear of cur.gear) gear.group.visible=false;
      if(cur.phantom) placePhantomGear(cur,a);
      if(cur.zoomGear) placeZoomGear(cur,a);
      if(cur.rushArt) placeRushArt(cur.rushArt,cur,a);
      if (cur.rig.id==="eleanor") {
        const tip=foilTipGlint(cur,a,poseFrame);
        if (tip) { this.scene.add(tip.mesh); this.fx.push(tip); }
      }
      if (base.alt) {
        retireLilyPose(cur===base ? base.alt : base,disposeTransient);
        placeLilyPose(cur,a,disposeTransient);
      }
      if (cur.rig.id==="polearm_z") placeSpearFx(cur,a,this.scene,disposeTransient);
      cur.palette.circuit.value.w=circuitPulse;
      cur.auraTime=a.time;
      cur.glowAwake=!!a.awake&&!a.cloak&&!a.dead;
      const shadowSword=a.move?.variant==="shadowSword";
      const redGlow=shadowSword ? 1 : cleaverGlow(a);
      placeAwakeningWake(cur,frame,seats.length,this.reducedMotion.matches,redGlow);
      if(shadowSword) cur.awakeningWake.material.opacity*=.28;
      if(a.move?.variant==="meridianNull") cur.awakeningWake.visible=false;
      placeGuardField(base.guardField,cur,a,frame,seats.length,this.reducedMotion.matches);
      placePlumes(cur, a);
      placeMobilityFx(base.mobilityFx, a, frame - 1);
      showCue(
        cur.cue,
        a,
        a.move ? motionFor(cur.rig.id, a.move) : null,
        contactMove(a.move) && cur.rig.id!=="suzune",
        shadowSword || cur.gear.some(g=>g.ribbon?.mesh.visible) || cur.moons?.trails.some(t=>t.ribbon.mesh.visible),
      );
      const fxChildren=cur.skillFx.root.children.length;
      placeSkillFx(cur,a,base,w,w.f[i]);
      if (cur.rig.id==="suzune") {
        const dome=w.weapons.find(s=>s.type==="resonanceDome" && s.a===w.f[i] && !s.m.ultimateName);
        placeGuitarBeat(cur,a,disposeTransient,dome);
      }
      if (cur.skillFx.root.children.length!==fxChildren) this.scene.adoptGeometry(cur.skillFx.root);
      const rim=cur.palette.skillRim.value;
      if (cur.rig.id==="mecha_s_mecha") {
        const ignition=placeIronLights(cur,a);
        if (ignition>0 || rim.w<.2) {
          const dye=cur.palette.ironEmission.value;
          rim.set(dye.r,dye.g,dye.b,.29+.65*ignition);
        }
      }
      if (cur.glowAwake && rim.w<.65)rim.set(cur.auraDye.r,cur.auraDye.g,cur.auraDye.b,.94);
      const armor=base.impact.kind==="armor" && hitAge>=0 && hitAge<10;
      if(armor)rim.set(1.9,.92,.035,1-hitAge/14);
      else if (a.flash && hitAge<3 && hitAge>=0)rim.set(2.25,2.08,1.92,1);
      const glint = a.flash
        ? Math.max(0, 1 - (frame - base.impact.frame) / (armor ? 9 : 3.1))
        : 0;
      fighterTint(cur.palette, a, base.impact, glint*(base.impact.tintStrength ?? 1),shadowSword ? .34 : redGlow);
      if (beat) {
        cur.palette.stateTint.value.w *= .15;
        cur.palette.skillRim.value.w *= .28;
      }
    });
    if (finish?.decisive && !finish.shards && !this.reducedMotion.matches) {
      const victim=finish.decisive.victim,base=this.models[victim.slot];
      const cur=victim.form && base.alt ? base.alt : base;
      const burst=buildEventBurst({type:"fatal",pos:victim.pos,radius:1.34},fatalShatter);
      cur.rig.chest.getWorldPosition(burst.mesh.position);
      burst.finish=finish;burst.sampledAt=0;
      this.scene.add(burst.mesh);this.fx.push(burst);finish.shards=burst;
    }
    if (finish?.breaking) {
      for (const {victim} of finish.kills) {
        const burst = buildEventBurst({type:"finishBreak", pos:victim.pos, radius:2.6});
        const base = this.models[victim.slot], cur = victim.form && base.alt ? base.alt : base;
        cur.rig.chest.getWorldPosition(burst.mesh.position);
        finish.ignite(burst.mesh.position);
        const fire = this.sprite("flare_01", 0xffcf87);
        fire.position.copy(burst.mesh.position);
        fire.scale.setScalar(7.2);
        this.scene.add(burst.mesh, fire);
        this.fx.push(burst, {mesh:fire, life:.19, duration:.19, fixedScale:true});
      }
    }
    const visible=this.visibleWeapons;
    visible.clear();
    const weapons = w.weapons;
    for (const s of weapons) {
      if (s.type === "pending" || s.type === "starScore") continue;
      const bolt = finish?.bolts?.get(s);
      if (bolt?.expired) continue;
      visible.add(s);
      let obj = this.visual.get(s);
      if (!obj) {
        obj = s.type==="limb" || s.type==="horizon" ? chloeArmament(s,this.models[s.a.slot]) : weaponArt(s,this.floorBase);
        if (s.type === "bolt" && s.m.arc_overlay_texture && !s.m.arc_visual) {
          const seal = this.sprite("yin_yang", color(s.m.visual_color));
          seal.scale.setScalar(0.92);
          obj.add(seal);
        }
        reflectDistrict(obj, this.scene.userData.districtReflection);
        this.scene.add(obj);
        this.visual.set(s, obj);
      }
      if(s.type==="limb" || s.type==="horizon") placeChloeArmament(obj,s,this.models[s.a.slot]);
      else placeWeapon(obj, bolt ?? s);
    }
    for (const [k, obj] of this.visual)
      if (!visible.has(k)) {
        const dust=obj.userData.particles;
        if (dust) {
          this.scene.attach(dust);
          this.fx.push({mesh:dust, releasedAt:poseFrame});
        }
        // Each orbit owns its jet materials. Retire those with the blade wake.
        disposeTransient(obj,k.m?.variant==="orbitCut" ? undefined : this.retainEffect);
        this.visual.delete(k);
      }
    this.updateEffects(poseFrame,dt,alpha);
    if (this.tracers.length || this.tracerBatch) {
      if(!this.tracerBatch || this.tracers.length>this.tracerBatch.instanceMatrix.count) {
        if(this.tracerBatch){this.tracerBatch.removeFromParent();this.tracerBatch.dispose();this.tracerBatch.geometry.dispose();this.tracerBatch.material.dispose();}
        const geometry=tracerTube.clone(),capacity=Math.max(32,this.tracers.length*2);
        delete geometry.userData.reusable;
        geometry.setAttribute("fade",new T.InstancedBufferAttribute(new Float32Array(capacity),1));
        const material=new T.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false});
        material.onBeforeCompile=s=>{
          s.vertexShader="attribute float fade; varying float vFade;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvFade=fade;");
          s.fragmentShader="varying float vFade;\n"+s.fragmentShader.replace("#include <opaque_fragment>","diffuseColor.a*=vFade;\n#include <opaque_fragment>");};
        this.tracerBatch=new T.InstancedMesh(geometry,material,capacity);this.tracerBatch.frustumCulled=false;this.scene.add(this.tracerBatch);
      }
      const batch=this.tracerBatch,fade=batch.geometry.attributes.fade;
      let active=0;
      for(const tracer of this.tracers) {
        if((tracer.life-=dt)>0) this.tracers[active++]=tracer;
        else this.freeTracers.push(tracer);
      }
      this.tracers.length=active;batch.count=active;batch.visible=active>0;
      this.tracers.forEach((s,i)=>{batch.setMatrixAt(i,s.matrix);batch.setColorAt(i,s.color);fade.setX(i,s.life/.22);});
      batch.instanceMatrix.needsUpdate=true;if(batch.instanceColor)batch.instanceColor.needsUpdate=true;fade.needsUpdate=true;
    }
    this.poseSerial = (this.poseSerial ?? 0) + 1;
    this.updateCombatLights?.(w,this.models,poseFrame,weapons);
    this.splitCount=seats.length;
    this.environment.userData.animate?.(frame);
    const split = seats.length > 1, grid = seats.length === 4;
    const stacked = finish && seats.length === 2 && H > W;
    const cols = split && !stacked ? 2 : 1, rows = grid || stacked ? 2 : 1;
    // Allocate from the largest physical seat before rendering any seat. Each
    // camera fills the same target, so sampling stays in normalized [0,1] UV.
    const ratio=this.renderer.getPixelRatio();
    const tileW=Math.ceil(Math.ceil(W/cols)*ratio),tileH=Math.ceil(Math.ceil(H/rows)*ratio);
    if(this.effectWidth!==tileW || this.effectHeight!==tileH || this.effectSeats!==seats.length){
      this.scene.userData.resizeVolume?.(tileW,tileH);
      this.scene.userData.resizeGlow?.(tileW,tileH,seats.length);
      this.effectWidth=tileW;this.effectHeight=tileH;this.effectSeats=seats.length;
    }
    this.renderer.setScissorTest(split);
    const reducedShadow = grid && this.quality <= 1.3;
    if(this.reducedShadow!==reducedShadow){
      this.reducedShadow=reducedShadow;
      sizeDistrictShadow(this);
    }
    const cadence=reducedShadow ? 3 : duel && (this.quality<1 || this.frameBudget.level>0) ? 2 : 1;
    const old=this.lastSplitShadow;
    const shadowClock=reducedShadow ? w.frame : this.poseSerial;
    const updateShadow=cadence===1 || !old || !this.sun.shadow.map || this.sun.shadow.needsUpdate ||
      w.frame<old.frame || shadowClock-old.sample>=cadence || actors.some((a,i)=>!old.poses[i] ||
        a.pos.distanceToSquared(old.poses[i])>(reducedShadow ? .0225 : 4) || a.form!==old.forms[i] || a.dead!==old.dead[i]);
    if (cadence>1 && updateShadow) {
      const state=this.lastSplitShadow ??= {poses:[],forms:[],dead:[]};
      state.frame=w.frame; state.sample=shadowClock;
      actors.forEach((a,i)=>{
        (state.poses[i] ??= v()).copy(a.pos); state.forms[i]=a.form; state.dead[i]=a.dead;
      });
    } else if (cadence===1) this.lastSplitShadow=null;
    this.inPoseRender = split;
    const targets = seats.map((seat, index) => {
      const col = index % cols, row = Math.floor(index / cols);
      const x = Math.floor(W * col / cols), top = Math.floor(H * row / rows);
      const width = Math.floor(W * (col + 1) / cols) - x;
      const bottom = Math.floor(H * (row + 1) / rows), height = bottom - top;
      this.renderer.setViewport(x, H - bottom, width, height);
      this.renderer.setScissor(x, H - bottom, width, height);
      this.renderer.shadowMap.autoUpdate = index === 0 && updateShadow;
      this.scene.matrixWorldAutoUpdate = index === 0;
      this.reusingPose = index > 0;
      const state = this.cameras[seat] ??= {
        slot: seat, camera: index === 0 ? this.camera : this.camera.clone(),
        heading: v(), look: v(), subject: -1, mobilityLens: new T.Vector2(),
      };
      const subject = watching[seat] ?? seat;
      const a = actors[subject], b = actors[a.opponent.slot];
      const snap = state.subject !== subject;
      state.subject = subject;
      for (const fighter of actors) {
        const model = this.models[fighter.slot];
        if (model.parts) {
          model.palette.veil.value = fighter.cloak ? (fighter.team === a.team ? .72 : .94) : 0;
          model.gearVeil.value = model.swordArm ? 0 : model.palette.veil.value;
        }
      }
      if (finish) {
        const lens = this.renderCamera;
        const base = this.models[a.slot], cur = a.form && base.alt ? base.alt : base;
        finish.placeCamera(lens, width / Math.max(1, height), this, this.reducedMotion.matches,
          cur.rig.chest.getWorldPosition(chaseFocus), a.slot);
        this.renderFighters(lens, height, frame);
        shareLodHistory(lens,state.camera);
        this.portraitSubject = finish.victory ? cur.root : null;
        try { this.renderer.render(this.scene, lens); }
        finally { this.portraitSubject = null; }
        return;
      }
      // Ready and EX freeze own a separate presentation pass before control
      // resumes. The live combat lens and its target tracking remain independent.
      const still = portraits.get(seat);
      if (still && (still.beat.kind === "sortie" || still.beat.kind === "burst")) {
        const pilot = this.models[still.slot];
        const form = actors[still.slot].form && pilot.alt ? pilot.alt : pilot;
        const lens = this.renderCamera;
        if (placeHeroLens(lens,form,width/Math.max(1,height),still.beat,this)) {
          state.subject = -1;
          return this.renderSeat(state,a,b,actors,height,frame,lens,form,pilot.phantom?.plate);
        }
      }
      // Use the HUD's simulation lock. Interpolated fighter proxies have different
      // identities from the cast target used by saved locks and weapon-specific ranges.
      const pilot = w.f[subject];
      return this.drawPerspective(state, a, b, dt, frame, width, height, snap, actors, portraits.get(seat),
        redReticle(pilot, pilot.opponent));
    });
    this.inPoseRender = false;
    this.reusingPose = false;
    this.scene.matrixWorldAutoUpdate = true;
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, W, H);
    return targets;
  }
  placeChaseCamera(state, a, target, chest, dt, frame, aspect, snap, locked, focus, clip, redLock) {
    const {camera, heading, look, hitView} = state;
    if (hitView.held) {
      camera.position.copy(a.pos).add(hitView.eye);
      clipCameraEye(camera.position, focus, clip);
      look.copy(a.pos).add(hitView.aim);
      camera.quaternion.copy(hitView.rotation);
      return;
    }
    // Cover can shorten the camera boom, but the lock still supplies its bearing.
    if (locked) {
      const line = chaseLine.subVectors(target,a.pos).setY(0);
      if (line.lengthSq() > .35 ** 2)
        heading.copy(line.normalize());
      else if (snap) heading.copy(a.face);
    }
    if (!heading.lengthSq() || (snap && !locked)) heading.copy(a.face);
    const q = heading,
      right = chaseRight.set(-q.z, 0, q.x);
    const goal = chaseGoal, aim = chaseAim;
    const horizGap = Math.hypot(target.x - a.pos.x, target.z - a.pos.z);
    const dy = locked ? target.y - focus.y : 0;
    // Leave room for both fighters at a steep red lock without tilting past the pitch limits.
    const halfFov = T.MathUtils.degToRad(camera.fov * .46);
    const normalBack = Math.max(aspect < 1 ? 6.9 : 5.5, Math.min(52, Math.abs(dy)*1.5),
      redLock ? Math.abs(dy)/Math.tan(halfFov) - horizGap*.7 : 0);
    const formation = a.move?.variant==="mepe" ? 1-T.MathUtils.smoothstep(a.frame-a.move.startup_ticks,18,36) : 0;
    const formationBack = Math.min(18,1.8+5.7/(Math.max(.56,aspect)*Math.tan(halfFov)));
    const back = normalBack + formation*Math.max(0,formationBack-normalBack);
    goal
        .copy(a.pos)
        .addScaledVector(q, -back)
        .addScaledVector(right, (aspect < 1 ? 1.1 : 2.25)*(1-.84*formation)).y += 2.55+.7*formation;
    if (locked && a.move?.ultimateName && a.def.character_id==="knight_x" &&
        this.actionCameraEnabled!==false && !this.reducedMotion.matches) {
      // See past the wings to the locked opponent during Mareel's sword summon.
      const clearance = 1-T.MathUtils.smoothstep(horizGap,6,14);
      goal.addScaledVector(right,2.3*clearance).addScaledVector(q,-.8*clearance);
      goal.y += 1.8*clearance;
    }
    if (this.sortieAt!==undefined && frame-this.sortieAt<82 && !this.reducedMotion.matches) {
      const intro=1-T.MathUtils.smoothstep(frame-this.sortieAt,0,82);goal.addScaledVector(q,-1.7*intro);goal.y+=.74*intro;
    }
    const lastAnchor = state.chaseAnchor ??= focus.clone();
    chaseTravel.subVectors(focus,lastAnchor).setY(0);
    chaseTravel.multiplyScalar(snap || dt<=0 ? 0 : .18/dt).clampLength(0,3);
    lastAnchor.copy(focus);
    placeChaseEye(goal, focus, snap ? null : camera.position, locked ? target : null, clip,chaseTravel);
    clearChaseGoal.copy(goal);
    const k = snap ? 1 : 1 - Math.exp(-dt * 10);
    if (locked && !snap) {
      // Orbit from the previous tracking point. An optical correction at the
      // edge of the lock window should not also swing the boom on the next frame.
      const pivot = target;
      const curYaw = Math.atan2(camera.position.x-look.x, camera.position.z-look.z);
      const dx = goal.x - pivot.x, dz = goal.z - pivot.z;
      const delta = Math.atan2(dx,dz) - curYaw;
      const turn = Math.atan2(Math.sin(delta),Math.cos(delta));
      const maxTurn = 150 * Math.PI / 180 * dt;
      const yaw = curYaw + T.MathUtils.clamp(turn*k, -maxTurn, maxTurn);
      const radius = T.MathUtils.lerp(Math.hypot(camera.position.x-pivot.x,camera.position.z-pivot.z),Math.hypot(dx,dz),k);
      goal.set(pivot.x+Math.sin(yaw)*radius, T.MathUtils.lerp(camera.position.y,goal.y,k), pivot.z+Math.cos(yaw)*radius);
      camera.position.add(goal.sub(camera.position).clampLength(0,32*dt));
    } else {
      camera.position.lerp(goal, k);
    }
    slideChaseEye(camera.position,focus,clearChaseGoal,clip);
    if (locked) {
      look.copy(target);
      aimLock(camera,chest,look,focus,clip,redLock);
    } else {
      const reach = Math.max(3, Math.min(12, focus.distanceTo(target) * .58));
      aim.copy(a.pos).addScaledVector(q, reach);
      aim.y = 1.45 + a.pos.y;
      look.lerp(aim, k);
      camera.lookAt(look);
    }
    limitBattlePitch(camera);
  }
  drawPerspective(state, a, b, dt, frame, W, H, snap, actors, portrait, selectedRed = redReticle(a,b)) {
    const {camera, look} = state;
    const hitView = state.hitView ??= new HitstunCamera();
    const switched = snap || hitView.targetSlot !== b.slot;
    snap = hitView.update(a, b.slot, snap);
    const aspect = W / Math.max(1, H);
    if (camera.aspect !== aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    const clip = this.clipCamera ??= this.clip.bind(this);
    const focus = chaseFocus.copy(a.pos);
    focus.y += 1;
    const shot = actionSubject(a,b,actors,this.models,frame);
    const switchedFromCastTarget = a.move && a.castOpponent && a.castOpponent.slot !== b.slot;
    const locked = !!(a.lock && !b.dead && !a.dead && !hitView.held);
    const redLock = locked && selectedRed;
    shot.locked = locked;
    const contactSeat = shot.contact && !switchedFromCastTarget && (state.slot === undefined || state.slot === a.slot);
    // Reacquire aim on the first recovery frame. A nearby opponent can cross
    // the pilot during stagger and still be in front of the held camera.
    const snapEye = snap && (switched || !locked || (a.pos.distanceToSquared(b.pos) > camera.position.distanceToSquared(focus)
      && !targetInFrame(camera,b)));
    lockChest.copy(b.pos).y += 1;
    const target = state.lockFocus ??= v();
    if (snap || !locked || !state.trackingLock) target.copy(lockChest);
    else {
      // Filter opponent motion before it drives either the orbit or the aim.
      // The final lens enforces the framing limit without dragging the boom.
      target.lerp(lockChest, -Math.expm1(-dt*7));
      // Let lateral motion play out on screen, but keep up with a rush
      // towards the eye before the opponent can cross the near plane.
      const ray = chaseRay.subVectors(lockChest,camera.position);
      const distance = ray.length();
      if (distance > .001) {
        ray.divideScalar(distance);
        const depthLag = chaseLine.subVectors(target,lockChest).dot(ray);
        const limit = .1*distance;
        target.addScaledVector(ray, T.MathUtils.clamp(depthLag,-limit,limit)-depthLag);
      }
    }
    state.trackingLock = locked;
    this.placeChaseCamera(state,a,target,lockChest,dt,frame,aspect,snapEye,locked,focus,clip,redLock);
    camera.updateMatrixWorld();
    let lens = camera;
    const actionCam = state.actionCam ??= createActionCamera();
    const reduced = this.reducedMotion.matches;
    this.actionCameraEnabled ??= true;
    shot.suppressed = switchedFromCastTarget || ((a.move || actionCam.weight > 0) && behindCover(focus, shot.partner, clip));
    const action = sampleActionCamera(state, a, b, dt, frame, snap, actors, this, shot);
    if (!reduced && !needsSteadyChase(state,a,this.models[a.slot].impact,frame)) {
      const movingLens = sampleMobilityLens(state.mobilityLens, camera, a, dt, snap, this.motionStyle);
      let strongest = 0, strike;
      for (const model of this.models) {
        const fx = model.impact, age = frame - fx.frame;
        if (fx.attackerSlot !== a.slot || age < 0 || age >= 13) continue;
        const force = fx.accent * Math.exp(-age*.44);
        if (force > strongest) { strongest = force; strike = fx; }
      }
      if (action || movingLens || strike) {
        lens = copyChaseLens(this.renderCamera, camera);
        if (action) applyActionCamera(lens, actionCam);
        if (movingLens) applyMobilityLens(lens, state.mobilityLens);
        if (strike) {
          applyImpactKick(lens,strike,frame);
          if (action) lens.position.y = Math.max(actionCam.floor,lens.position.y);
        }
        lens.updateMatrixWorld();
      }
    } else state.mobilityLens.set(0, 0);
    const sacredSword = a.def.character_id==="sylvie" && a.move?.ultimateName && a.move.meleeBranch==="finish";
    const guardTarget = action && contactSeat ? shot.partner : b;
    const guard = {
      anchor: focus, aim: action ? actionCam.aim : look,
      actor: a, target: guardTarget, locked,
      clip, floor: action ? actionCam.floor : Math.max(this.floorBase ?? 0, Math.min(a.pos.y, guardTarget.pos.y)) + .55,
      safeX: sacredSword ? .28 : .78, safeY: sacredSword ? .48 : .74,
    };
    if (snap || reduced || !locked || !this.actionCameraEnabled) state.returningFromShot = false;
    if (locked && !action) {
      // The boom can ease and clip. Aim from the final eye every frame so
      // the reticle stays inside the framing limit even as the eye returns.
      if (state.returningFromShot) {
        // The target gets the lens immediately. Move the eye out of the last
        // close-up at a bounded speed, including when the next move starts.
        if (lens === camera) lens = copyChaseLens(this.renderCamera,camera);
        const step = chaseLine.subVectors(lens.position,state.shotEye);
        state.returningFromShot = step.lengthSq() > .0025;
        if (state.returningFromShot)
          lens.position.copy(state.shotEye).add(step.multiplyScalar(-Math.expm1(-dt*12)).clampLength(0,24*dt));
      }
      if (lens !== camera) {
        clipCameraEye(lens.position, focus, clip);
        aimLock(lens,lockChest,look,focus,clip,redLock);
        lens.updateMatrixWorld();
      }
    } else if (!hitView.held && this.motionStyle && this.motionStyle !== "arcade" && !reduced) {
      if (lens === camera) lens = copyChaseLens(this.renderCamera, camera);
      steadyLens(state,lens,camera,dt,snap,this.motionStyle,guard);
    } else {
      if (state.steadyPose) state.steadyPose.mode = null;
      if (lens !== camera && clipCameraEye(lens.position, focus, clip)) {
        lens.lookAt(guard.aim);
        lens.updateMatrixWorld();
      }
      if (this.motionStyle && locked && !targetInFrame(lens, guardTarget, guard.safeX, guard.safeY)) {
        if (lens === camera) lens = copyChaseLens(this.renderCamera, camera);
        ensureTargetVisible(lens, a, guardTarget, {...guard, maxRoll: reduced ? 0 : 3.5 * Math.PI / 180});
      }
    }
    limitBattlePitch(lens);
    if (locked && !action && state.steadyPose) {
      // A rehit may re-enter the shot during its return. Start from the lens
      // actually displayed on this seat, even when the control eye is elsewhere.
      state.steadyPose.mode = reduced ? null : this.motionStyle;
      state.steadyPose.rotation.copy(lens.quaternion);
      state.steadyPose.shift.subVectors(lens.position,camera.position);
    }
    if (action) state.returningFromShot = locked && guardTarget.slot === b.slot;
    if (state.returningFromShot) (state.shotEye ??= v()).copy(lens.position);
    if (!hitView.held) hitView.remember(action ? camera : lens, look, a.pos);
    let portraitModel = null;
    if (portrait && !locked && !hitView.held) {
      const subject = actors[portrait.slot], base = this.models[portrait.slot];
      const featured = subject.form && base.alt ? base.alt : base;
      if (placeHeroLens(this.renderCamera,featured,aspect,portrait.beat,this)) {
        lens = this.renderCamera;
        portraitModel = featured;
      }
    }
    return this.renderSeat(state,a,b,actors,H,frame,lens,portraitModel,
      portraitModel && this.models[portrait.slot].phantom?.plate,
      portraitModel?.rig.id==="ak_amiya" && portrait.beat.kind==="ultimate" && portraitModel.gear[0].group);
  }
  renderSeat(state,a,b,actors,H,frame,lens,portraitModel,closePlate,heroWeapon) {
    const camera = state.camera;
    this.renderFighters(lens, H, frame);
    shareLodHistory(lens,camera);
    if (actors) {
      sampleAttackRadar(state.attackAlerts ??= [0,0,0,0],actors,a,lens);
      sampleWingContacts(state.contacts ??= [-1,-1,"",""],actors,a,lens);
    }
    const closeUp = Boolean(portraitModel);
    if (closePlate) closePlate.layers.disable(1);
    if (heroWeapon) heroWeapon.traverse(node=>node.layers.enable(1));
    if (closeUp) lens.layers.set(1);
    this.portraitSubject = portraitModel?.root;
    try { this.renderer.render(this.scene, lens); }
    finally {
      this.portraitSubject = null;
      if (closeUp) lens.layers.mask = camera.layers.mask;
      if (closePlate) closePlate.layers.enable(1);
      if (heroWeapon) heroWeapon.traverse(node=>node.layers.disable(1));
    }
    // Close-ups reuse one camera across viewports. Capture the pose the renderer used for this seat.
    const listener = state.listener ??= {position:v(), matrixWorld:new T.Matrix4()};
    listener.position.setFromMatrixPosition(lens.matrixWorld);
    listener.matrixWorld.copy(lens.matrixWorld);
    return b.pos.clone().add(v(0, 1, 0)).project(lens);
  }
  renderFighters(lens, H, frame) {
    for (const model of this.models) {
      const armour = model.alt;
      if (armour?.root.visible) {
        const {near, far} = armour.detail;
        const depth = -armour.rig.chest.getWorldPosition(chaseAim).applyMatrix4(lens.matrixWorldInverse).z;
        // A 2.1 m suit in logical viewport pixels. Separate thresholds avoid flickering at the boundary.
        const pixels = 1.05 * H * lens.projectionMatrix.elements[5] / Math.max(.01, depth);
        near.visible = this.splitCount !== 4 && pixels > (near.visible ? 96 : 125);
        far.visible = !near.visible;
      }
      placeImpact(model.impact, frame, lens, Math.max(1, H));
      if (this.reusingPose && model.impact.root.visible) model.impact.root.updateMatrixWorld(true);
    }
  }
}
