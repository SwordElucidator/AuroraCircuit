import * as T from "three";

// Mix both silhouettes on their existing GPU grain draw.
export const moonGrainMotif="(variation > .62 ? secondaryFamily : family)";

// Each suit owns its phase and impact clock. The four facets share that suit's material.
export function moonCrystalMaterial() {
  return new T.ShaderMaterial({
    name:"MoonCrystal", side:T.DoubleSide, vertexColors:true,
    uniforms:{tick:{value:0}, phase:{value:0}},
    vertexShader:`
      varying vec3 facet, eye, dye, blade;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        facet=normalMatrix*normal; eye=-p.xyz; dye=color; blade=position;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float tick, phase;
      varying vec3 facet, eye, dye, blade;
      void main() {
        vec3 n=normalize(facet), v=normalize(eye);
        float rim=pow(1.-abs(dot(n,v)),2.);
        float pearl=.5+.5*cos(4.2*blade.x-3.*blade.z+dot(n,v)*4.+tick*.028);
        float seam=pow(.5+.5*cos(8.*blade.x+4.*blade.z-tick*(.045+.09*phase)),8.);
        float bevel=smoothstep(.75,.97,dye.g);
        vec3 body=mix(vec3(.21,.105,.43),vec3(.68,.72,.91),pearl*.63+dye.g*.34);
        vec3 silver=mix(vec3(.78,.66,.98),vec3(.93,1.,1.),pearl);
        gl_FragColor=vec4(mix(body,silver,clamp(.7*bevel+.55*rim,0.,1.))+
          vec3(.57,.39,.83)*seam*(.16+.60*phase)+rim*bevel*vec3(.12,.22,.27),1.);
        #include <colorspace_fragment>
      }`
  });
}

export function lunarVeil() {
  // A shallow spherical cap. Its projected aperture is the combat ward disc.
  const geometry=new T.RingGeometry(0,1,64,9);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++) p.setZ(i,.24*(1-p.getX(i)**2-p.getY(i)**2));
  const material=new T.ShaderMaterial({
    name:"LunarFiligree", side:T.DoubleSide, forceSinglePass:true, transparent:true, depthWrite:false,
    uniforms:{tick:{value:0}, impactAge:{value:20}, impactPoint:{value:new T.Vector2()}},
    vertexShader:`
      varying vec2 disc;
      void main() {
        disc=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float tick, impactAge;
      uniform vec2 impactPoint;
      varying vec2 disc;
      float line(float d,float w) {return 1.-smoothstep(w,w+.013,abs(d));}
      float moon(vec2 p,float r) {
        return (1.-smoothstep(r-.008,r+.008,length(p)))*smoothstep(r-.012,r+.008,length(p-vec2(.57*r,.19*r)));
      }
      void main() {
        float r=length(disc), angle=atan(disc.y,disc.x)+tick*.011;
        float ring=max(line(r-.965,.012),max(line(r-.745,.006),line(r-.515,.004)));
        float cell=mod(angle+.3927,.785398)-.3927;
        vec2 glyph=r*vec2(cos(cell),sin(cell))-vec2(.85,0.);
        float sigil=max(moon(glyph,.071),moon(disc,.33));
        float lace=line(r-.63-.055*cos(8.*angle),.005);
        float age=clamp(impactAge/13.,0.,1.);
        float wave=line(length(disc-impactPoint)-1.65*age,.042)*(1.-age);
        float ink=max(ring,max(sigil,.69*lace));
        vec3 rgb=mix(vec3(.25,.14,.47),vec3(.81,.71,1.),ink)+vec3(.66,.87,1.)*wave;
        gl_FragColor=vec4(rgb,clamp(.095+.095*r*r+.59*ink+.74*wave,0.,.96));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name="LunarPhaseBarrier"; mesh.visible=false;
  return mesh;
}

// Two tapered strips bow away from the actual 3D segment and fold back into the bank.
export function moonWake(e,moons) {
  if (!moons) return null;
  const turn=e.type==="moonTurn";
  const sweep=e.move?.variant==="moonReturn" || e.move?.variant==="moonFinish";
  if (sweep && e.type==="moveRelease") moons.sweepOrigin.copy(e.pos);
  if (!turn && !(sweep && e.type==="hit")) return null;
  const actor=e.attacker ?? e.a, start=turn ? e.end : moons.sweepOrigin;
  const end=turn ? e.pos : actor.pos, path=end.clone().sub(start);
  if (path.lengthSq()<.012) return null;
  const right=new T.Vector3(path.z,0,-path.x);
  if (right.lengthSq()<.0001) right.copy(actor.face);
  right.normalize();
  const vertices=[], colors=[], triangles=[];
  for (const side of [-1,1]) {
    const base=vertices.length/3;
    for (let i=0;i<=20;i++) {
      const t=i/20, bow=Math.sin(Math.PI*t), spread=side*(.21+.48*bow);
      for (const edge of [-1,1]) {
        const width=bow*(side<0 ? .12 : .077)*edge;
        vertices.push(t*path.x+right.x*(spread+width), t*path.y+.94+side*.19+bow*(.44+width)+width,
          t*path.z+right.z*(spread+width));
        if(edge===1) colors.push(.93,.89,1); else colors.push(.39,.26,.70);
      }
      const k=base+2*i;
      if(i) triangles.push(k-2,k-1,k,k-1,k+1,k);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3)); geo.setIndex(triangles);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({side:T.DoubleSide,forceSinglePass:true,
    transparent:true,depthWrite:false,vertexColors:true,toneMapped:false}));
  mesh.name="CrescentPhantom"; mesh.position.copy(start);
  return {mesh,life:.30,duration:.30,fixedScale:true};
}

export const lunarPulseBurst={duration:.26,layers:[
  {shape:"ring",radius:1,alpha:.66,height:.72,color:0xc8befa},
  {shape:"crescent",radius:.94,alpha:.90,tilt:.14,spin:.77,color:0xf2e8ff},
  {shape:"crescent",radius:.87,alpha:.78,tilt:-.12,spin:-1.08,color:0xb290ee},
]};
