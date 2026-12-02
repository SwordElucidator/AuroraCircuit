// The visible wall and its glow/depth proxies use the same per-instance fade.
// Collision, damage tint and shadow casters keep their original geometry.
import {BackSide, Box3, DoubleSide, DynamicDrawUsage, FrontSide, InstancedBufferAttribute, Ray, Vector3} from "three";

const sight = new Ray(), hit = new Vector3(), bounds = new Box3();
const pilot = new Vector3(), target = new Vector3();
const patched = new WeakSet();

export function registerWallBatch(batch, owners, multisampled=false) {
  if (!owners.some(Boolean)) return;
  const fade = new InstancedBufferAttribute(new Float32Array(batch.instanceMatrix.count),1);
  fade.setUsage(DynamicDrawUsage);
  batch.geometry.setAttribute("cameraWallFade",fade);
  owners.forEach((wall,i) => { if (wall) wall.slots.push({fade,i}); });

  const material = batch.material;
  if (patched.has(material)) return;
  patched.add(material);
  // A camera inside a closed building sees the interior side of its facade.
  const revealInterior = material.side === FrontSide && !material.transparent;
  if (revealInterior) {
    material.side = DoubleSide;
    material.shadowSide ??= BackSide;
  }
  const sampleCoverage = multisampled && !material.transparent && !material.isShaderMaterial;
  if (sampleCoverage) material.alphaToCoverage = true;
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key+"-camera-wall-"+Number(revealInterior)+Number(sampleCoverage);
  material.defaultAttributeValues = {...material.defaultAttributeValues,cameraWallFade:[0]};
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this,shader,renderer);
    const main = /void\s+main\s*\(\s*\)\s*\{/;
    shader.vertexShader = "attribute float cameraWallFade; varying float wallFade;\n"+
      shader.vertexShader.replace(main,"$&\nwallFade=cameraWallFade;");
    // Keep layered panels on the same coverage mask so the wall cannot build
    // back up to opaque over the fighters. Offscreen depth passes are single-sample.
    const coverage = sampleCoverage ? "" : `
      if (wallFade > 0.) {
        vec2 lo = mod(floor(gl_FragCoord.xy),2.);
        vec2 hi = mod(floor(gl_FragCoord.xy*.5),2.);
        float bayer = 4.*(2.*abs(lo.x-lo.y)+lo.y) + 2.*abs(hi.x-hi.y)+hi.y;
        if ((bayer+.5)/16. < wallFade) discard;
      }`;
    const cull = revealInterior ? "if (!gl_FrontFacing && wallFade == 0.) discard;" : "";
    shader.fragmentShader = "varying float wallFade;\n"+shader.fragmentShader.replace(main,"$&\n"+cull+coverage);
    if (sampleCoverage) shader.fragmentShader = shader.fragmentShader.replace("#include <dithering_fragment>",
      "#include <dithering_fragment>\n gl_FragColor.a *= 1. - wallFade;");
  };
}

function obstructs(box, eye, chest) {
  if (box.containsPoint(eye)) return true;
  sight.origin.copy(eye);
  sight.direction.subVectors(chest,eye);
  const length = sight.direction.length();
  if (length < .001) return false;
  sight.direction.divideScalar(length);
  return sight.intersectBox(box,hit) !== null && hit.distanceToSquared(eye) < length*length;
}

// The inner margin covers a torso grazing the corner. The outer margin starts
// fading before contact and keeps the edge from flickering on alternate ticks.
export function frameCameraWalls(walls,state,lens,a,b,frame) {
  if (!walls) return;
  const active = !!(a && b);
  const last = state.wallFrame;
  const release = Math.exp(-16 * Math.max(0,frame-(last ?? frame))/60);
  state.wallFrame=frame;
  const history = state.wallFades ??= new Float32Array(walls.length);
  if (frame < last) history.fill(0);
  if (active) {
    pilot.copy(a.pos).y+=1;
    target.copy(b.pos).y+=1;
  }
  for (let i=0;i<walls.length;i++) {
    const wall=walls[i], eye=lens.position;
    let amount=0;
    if (active) {
      bounds.copy(wall.box).expandByScalar(.38);
      if (obstructs(bounds,eye,pilot) || obstructs(bounds,eye,target)) amount=.5;
      else {
        bounds.expandByScalar(.48);
        if (obstructs(bounds,eye,pilot) || obstructs(bounds,eye,target)) amount=.25;
      }
      // Clear an intervening wall immediately, then ease it back into view.
      amount=Math.max(amount,history[i]*release);
      if (amount<.03) amount=0;
    }
    history[i]=amount;
    const level=Math.round(amount*16)/16;
    if (wall.level===level) continue;
    wall.level=level;
    for (const {fade,i:slot} of wall.slots) {
      fade.setX(slot,level);
      fade.needsUpdate=true;
    }
  }
}
