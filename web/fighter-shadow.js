import {
  Color,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  Vector4,
} from "three";

const quad = new PlaneGeometry(2, 2);
quad.userData.reusable = true;
quad.userData.contactShadow = true;
const ankle = new Vector3(),
  head = new Vector3(),
  otherFoot = new Vector3();

function placeSole(target, foot, soleHeight, floor, strength) {
  const clearance = Math.max(0, foot.y - soleHeight - floor);
  target.set(foot.x, foot.z, strength * Math.max(0, 1 - clearance / .32));
}

export function buildShadow(sunDirection) {
  const shadow = new Mesh(
    quad,
    new ShaderMaterial({
      uniforms: {
        sunSlope:{value:sunDirection ? sunDirection.clone().multiplyScalar(-1/Math.max(.25,sunDirection.y)) : new Vector3()},
        tint: { value: new Color(0x263447) },
        opacity: { value: 0.32 },
        bounds: { value: new Vector4() },
        leftSole: { value: new Vector3() },
        rightSole: { value: new Vector3() },
        forward: { value: new Vector3() },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 offset;
      varying vec2 arenaXZ;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        offset = uv * 2.0 - 1.0;
        arenaXZ = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
      fragmentShader: `
      uniform vec3 tint,sunSlope;
      uniform float opacity;
      uniform vec4 bounds;
      uniform vec3 leftSole, rightSole, forward;
      varying vec2 offset;
      varying vec2 arenaXZ;
      float soleShadow(vec3 sole) {
        float lift = 1.-clamp(sole.z,0.,1.);
        vec2 delta = arenaXZ - sole.xy - sunSlope.xz * (.013+.22*lift);
        float along = clamp(dot(delta, forward.xz), -.045, .13);
        vec2 nearest = delta - along * forward.xz;
        float d=length(nearest);
        float penumbra=.025+.13*lift;
        float heel=1.-smoothstep(.040,.040+penumbra,d);
        float bounce=1.-smoothstep(.050,.17+.07*lift,d);
        return sole.z*(1.30*heel+.27*bounce);
      }
      void main() {
        if (any(lessThan(arenaXZ, bounds.xy)) || any(greaterThan(arenaXZ, bounds.zw))) discard;
        float radius2 = dot(offset, offset);
        float ink = 1.0 - smoothstep(.32, 1.0, radius2);
        float contact = max(soleShadow(leftSole), soleShadow(rightSole));
        ink *= 1.0 - .32 * max(leftSole.z, rightSole.z);
        ink += 1.65 * contact * (1.0 - smoothstep(.78, 1.0, radius2));
        gl_FragColor = vec4(tint, opacity * ink);
        #include <colorspace_fragment>
      }`,
    }),
  );
  shadow.rotation.order = "YXZ";
  shadow.rotation.x = -Math.PI / 2;
  return shadow;
}
export function placeShadow(shadow, rig, a, prone, surface, floor) {
  const y = surface?.max.y ?? floor;
  shadow.visible = !a.dead;
  shadow.position.set(a.pos.x, y + 0.012, a.pos.z);
  shadow.scale.set(0.72, 0.72, 1);
  shadow.rotation.y = 0;
  const { bounds, opacity, leftSole, rightSole, forward } = shadow.material.uniforms;
  const nearFloor = !a.dead && a.pos.y - y < .7 && prone < 1;
  if (prone || nearFloor) {
    rig.feet[0].getWorldPosition(ankle);
    rig.feet[1].getWorldPosition(otherFoot);
  }
  leftSole.value.z = rightSole.value.z = 0;
  if (nearFloor) {
    forward.value.copy(a.face);
    // Chloe's third and fourth detachable parts carry the right and left boot.
    if (!(a.partsAway & 8)) placeSole(leftSole.value, ankle, rig.soles, y, 1 - prone);
    if (!(a.partsAway & 4)) placeSole(rightSole.value, otherFoot, rig.soles, y, 1 - prone);
  }
  if (prone) {
    ankle.lerp(otherFoot, 0.5);
    rig.head.getWorldPosition(head);
    shadow.position.x += ((head.x + ankle.x) * 0.5 - a.pos.x) * prone;
    shadow.position.z += ((head.z + ankle.z) * 0.5 - a.pos.z) * prone;
    const dx = head.x - ankle.x,
      dz = head.z - ankle.z;
    shadow.rotation.y = Math.atan2(dx, dz);
    shadow.scale.set(
      0.72 - 0.27 * prone,
      0.72 + (Math.hypot(dx, dz) * 0.5 + 0.28 - 0.72) * prone,
      1,
    );
  }
  if (surface)
    bounds.value.set(
      surface.min.x,
      surface.min.z,
      surface.max.x,
      surface.max.z,
    );
  else bounds.value.set(-1e5, -1e5, 1e5, 1e5);
  opacity.value = (0.34 + 0.16 * prone) / (1 + 0.45 * Math.max(0, a.pos.y - y));
}
