// The sigil stays in the cast plane. Age and arming belong to one deployment,
// including when two Seraphinas have seals on screen at different ages.
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  Group, PlaneGeometry, ShaderMaterial, TorusGeometry, Vector3,
} from "three";
const sealPlane=new PlaneGeometry(2,2);
sealPlane.userData.reusable=true;
export function crimsonSigil() {
  const material=new ShaderMaterial({
    transparent:true, depthWrite:false, side:DoubleSide, forceSinglePass:true, toneMapped:false,
    uniforms:{age:{value:0}, armed:{value:0}, opacity:{value:1}},
    vertexShader:`
      varying vec2 seal;
      void main(){
        seal=2.*uv-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float age,armed,opacity;
      varying vec2 seal;
      float line(float d){ return 1.-smoothstep(.004,.017,abs(d)); }
      void main(){
        float r=length(seal), a=atan(seal.y,seal.x+.00001);
        float t=age*.024;
        // Pointed windows sit between two stationary borders. The rose turns inside.
        float sector=mod(a+.392699,.785398)-.392699;
        vec2 window=r*vec2(sin(sector),cos(sector));
        vec2 arch=vec2(abs(window.x),window.y-.70);
        float lancet=arch.y>0. ? length(arch+vec2(.092,0.))-.207 : arch.x-.115;
        float sill=max(abs(window.y-.60),abs(window.x)-.12);
        float rim=max(line(r-.90),line(r-.862)*.65);
        float windows=max(line(lancet)*smoothstep(.586,.60,window.y),line(sill));
        float mullion=line(arch.x)*smoothstep(.59,.61,window.y)*(1.-smoothstep(.71,.73,window.y));
        windows=max(windows,mullion*.78);
        float petal=mod(a+t+.523599,1.047198)-.523599;
        vec2 flower=r*vec2(sin(petal),cos(petal));
        float rose=max(line(length(flower-vec2(0.,.28))-.205),line(r-.10));
        float roseRim=line(r-.54)*(.38+.62*smoothstep(.05,.38,abs(sin(12.*(a+t)))));
        // Drifting, barbed feather silhouettes in the outer margin.
        float featherAngle=mod(a-t*.26+.52,1.047198)-.523599;
        vec2 p=vec2(featherAngle*8.,(r-.69-.045*sin(t+6.*a))*15.);
        float quill=p.y-.42*p.x*p.x;
        float feather=(1.-smoothstep(.03,.15,abs(quill)-.40*(1.-p.x*p.x)))
          *(.64+.36*cos(18.*p.x+7.*abs(quill)));
        float pulse=.78+.22*cos(2.*t);
        float ink=max(windows,max(rose,roseRim));
        float aura=exp(-24.*abs(r-.88))*.28+exp(-18.*abs(lancet))*.14;
        float alpha=(.34+.64*armed)*max(max(rim,ink),max(aura,.72*feather));
        if(alpha<.012) discard;
        vec3 col=mix(vec3(.14,.004,.026),vec3(.86,.022,.102),ink+aura);
        col=mix(col,vec3(1.,.68,.25),max(rim,rose)*(.45+.55*armed)*pulse);
        gl_FragColor=vec4(col,alpha*opacity);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new Mesh(sealPlane,material);
  mesh.name="GothicCrimsonSigil";
  return mesh;
}

// One folded leading edge and five overlapping pointed primaries form each wing.
// A narrow gold ridge separates the wine-red upper facet from the obsidian vane.
function wingGeometry() {
  const xyz=[], rgb=[], indices=[];
  const section=[[-1,0,0x160d20],[-.48,.24,0x401229],[.24,.72,0xbc2448],
    [.38,1,0xf9b869],[.47,.74,0x91243f],[1,0,0x2c1429]]
    .map(([lane,ridge,color])=>[lane,ridge,new Color(color)]);
  function blade(x,y,z,dx,dy,dz,width,arch) {
    const offset=xyz.length/3, span=Math.hypot(dx,dy);
    for(let i=0;i<=8;i++) {
      const t=i/8, bow=Math.sin(Math.PI*t);
      const w=width*(.035+bow*(1-.52*t));
      for(const [lane,ridge,color] of section) {
        xyz.push(x+dx*t-lane*w*dy/span,y+dy*t+arch*bow+lane*w*dx/span,z+dz*t+ridge*w*.47);
        rgb.push(color.r,color.g,color.b);
      }
      const prev=offset+(i-1)*section.length, row=prev+section.length;
      if(i) for(let j=0;j<section.length-1;j++)
        indices.push(prev+j,row+j,prev+j+1,prev+j+1,row+j,row+j+1);
    }
  }
  blade(0,0,0,1.52,.89,-.40,.18,.19);
  // Scalloped webs bridge the upper halves of the quills, leaving long free tips.
  const panels=[];
  for(let i=0;i<5;i++) {
    const t=i/5, x=.12+t*1.28, y=.09+t*.88, z=-.06-t*.32;
    const dx=.37+t*.76, dy=-.95+t*.78, dz=-.52-t*.28;
    blade(x,y,z,dx,dy,dz,.18-t*.049,.14);
    panels.push([[x,y,z-.027],[x+dx*.74,y+dy*.74+.09,z+dz*.74-.027]]);
  }
  const silk=new Color(0x45152e), shadow=new Color(0x210f25);
  for(let i=1;i<panels.length;i++) {
    const [root,tip]=panels[i-1], [next,end]=panels[i], k=xyz.length/3;
    xyz.push(...root,...tip,...next,...end,(tip[0]+end[0])*.5,(tip[1]+end[1])*.5+.16,(tip[2]+end[2])*.5);
    for(const c of [silk,shadow,silk,shadow,shadow]) rgb.push(c.r,c.g,c.b);
    indices.push(k,k+1,k+4,k,k+4,k+2,k+2,k+4,k+3);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new Float32BufferAttribute(rgb,3));
  g.setIndex(indices);
  g.userData.reusable=true;
  return g;
}
const wings=wingGeometry();
const membrane=new MeshBasicMaterial({
  vertexColors:true,transparent:true,opacity:.87,depthWrite:false,side:DoubleSide,forceSinglePass:true,toneMapped:false,
});
membrane.userData.reusable=true;
export function crimsonWings(parent) {
  return [-1,1].map(side=>{
    const wing=new Mesh(wings,membrane);
    wing.name=side<0 ? "RightCrimsonWing" : "LeftCrimsonWing";
    wing.renderOrder=2;
    parent.add(wing);
    return wing;
  });
}

// Local colour bands provide the metal facets and the gold rim. Each live
// cast owns its pulse/opacity; only the immutable buffers cross seat boundaries.
function enamel() {
  return new ShaderMaterial({
    vertexColors:true,transparent:true,side:DoubleSide,forceSinglePass:true,depthWrite:false,toneMapped:false,
    uniforms:{tick:{value:0},opacity:{value:1}},
    vertexShader:`
      varying vec3 dye;
      varying vec3 point;
      void main() {
        dye=color; point=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float tick,opacity;
      varying vec3 dye,point;
      void main() {
        float glint=pow(max(0.,cos(point.x*5.+point.y*3.+point.z*4.-tick*.32)),12.);
        gl_FragColor=vec4(dye*(.88+.36*glint)+vec3(.38,.16,.035)*glint,opacity);
        #include <colorspace_fragment>
      }`,
  });
}

const ruby=0xc71543, wine=0x490f32, brass=0xe7a04a, gold=0xffe2a0;
function facets(build) {
  const vertices=[],colors=[];
  build((a,b,c,hex)=>{
    vertices.push(...a,...b,...c);
    const tint=new Color(hex);
    for(let i=0;i<3;i++) colors.push(tint.r,tint.g,tint.b);
  });
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.userData.reusable=true;
  return geometry;
}

const halo=new TorusGeometry(.46,.023,6,48);
halo.setAttribute("color",new Float32BufferAttribute(Array.from(halo.attributes.position.array,(_,i)=>
  [1,.63,.17][i%3]),3));
halo.userData.reusable=true;

// A raised fuller, two bevels and swept crossguard remain readable in profile.
const greatblade=facets(tri=>{
  const rows=[[-.46,.042],[-.17,.055],[-.10,.16],[.12,.21],[.28,.15],[.99,.11],[1.48,.004]];
  for(const side of [-1,1]) for(let i=1;i<rows.length;i++) {
    const row=([z,w])=>[-1,-.72,-.10,.10,.72,1].map((x,j)=>
      [x*w,side*[0,.028,.072,.072,.028,0][j],z]);
    const a=row(rows[i-1]), b=row(rows[i]);
    for(const [j,dye] of [gold,wine,ruby,brass,gold].entries()) {
      tri(a[j],a[j+1],b[j],dye); tri(b[j],a[j+1],b[j+1],dye);
    }
  }
  // Three gilded arrow-shaped runes on either face of the garnet fuller.
  for (const face of [-1,1]) for (const z of [.28,.54,.80]) {
    const y=face*.074;
    for (const side of [-1,1]) {
      tri([0,y,z+.09],[side*.074,y,z-.018],[0,y,z+.012],gold);
      tri([0,y,z+.012],[side*.014,y,z-.018],[0,y,z-.074],brass);
    }
  }
  for(const side of [-1,1]) {
    const root=[0,0,-.21], crest=[side*.24,.065,-.10], tip=[side*.45,0,.08];
    tri(root,crest,tip,brass); tri(root,tip,[side*.21,-.04,-.16],gold);
  }
});
const bladeAxis=new Vector3(0,0,1);
export function runicSword(s) {
  const group=new Group(), mat=enamel();
  group.name="RunicGreatsword";
  group.add(new Mesh(greatblade,mat));
  if (s.type==="hoverSword") {
    const ring=new Mesh(halo,mat);
    ring.name="RunicHalo";
    ring.position.z=-.11;
    group.add(ring);
  }
  return group;
}
export function placeRunicSword(group,s) {
  group.position.copy(s.pos);
  group.quaternion.setFromUnitVectors(bladeAxis,s.dir);
  const ring=s.type==="hoverSword" && group.children[1];
  if (ring) {
    // Cant the tips out of the summoning circle before the straight launch.
    group.rotateX(-.82); group.rotateY((s.index-1)*.48);
    ring.rotation.y=.28*Math.sin(s.age*.16+s.index);
    ring.scale.setScalar(1.04+.12*Math.cos(s.age*.24));
  }
  group.children[0].material.uniforms.tick.value=s.age;
}

export function energyWings(parent) {
  const mat=enamel();
  return [-1,1].map(side=>{
    const mesh=new Mesh(wings,mat);
    mesh.name=side<0 ? "RightBloodMoonWing" : "LeftBloodMoonWing";
    parent.add(mesh);
    return mesh;
  });
}
const quill=facets(tri=>{
  const tail=[0,-.56,0], tip=[.19,.42,-.10], spine=[.035,.10,.06];
  tri(tail,[-.12,.06,0],spine,0x240d29); tri(spine,[-.12,.06,0],tip,wine);
  tri(tail,spine,tip,brass); tri(tail,tip,[.12,-.16,0],ruby);
});
const slash=facets(tri=>{
  for(let i=0;i<24;i++) {
    const row=t=>{
      const y=(t-.5)*3.7, bend=.28*Math.sin(t*Math.PI), width=.17*Math.sin(t*Math.PI);
      return [[bend-width,y,0],[bend,y,.035],[bend+width*.45,y,0]];
    };
    const a=row(i/24), b=row((i+1)/24);
    for(const [j,c] of [ruby,gold].entries()) {
      tri(a[j],a[j+1],b[j],c); tri(b[j],a[j+1],b[j+1],c);
    }
  }
});
const bloodRibbon=facets(tri=>{
  for(let i=0;i<36;i++) {
    const row=t=>{
      const phase=2*Math.PI*t, arch=Math.sin(Math.PI*t);
      const x=.24*Math.sin(phase*1.5)*arch, y=arch*(.29+.14*Math.cos(phase));
      return [[x-.10*arch,y,t],[x,y+.03*arch,t],[x+.04*arch,y,t]];
    };
    const a=row(i/36), b=row((i+1)/36);
    for(const [j,c] of [ruby,gold].entries()) {
      tri(a[j],a[j+1],b[j],c); tri(b[j],a[j+1],b[j+1],c);
    }
  }
});

function wingBurst(point,yaw,arrival) {
  const root=new Group(), pair=energyWings(root), material=pair[0].material;
  root.position.copy(point); root.position.y+=1.16; root.rotation.y=yaw;
  const feathers=[];
  for(let i=0;i<8;i++) {
    const feather=new Mesh(quill,material);
    root.add(feather); feathers.push(feather);
  }
  if (arrival) for (const side of [-1,1]) {
    const cut=new Mesh(slash,material);
    cut.name="CrossSlash"; cut.rotation.z=side*.90; cut.position.z=.62;
    root.add(cut);
  }
  return {root,pair,feathers,material};
}
export function seraphinaImpact(e,ground) {
  const a=e.attacker ?? e.a, m=e.move;
  if (a?.def?.character_id!=="knight_x" || !m || m.ultimateName) return;
  const mesh=new Group(), fx={mesh,crimson:true,frame:e.frame};
  if (e.type==="warp" && m.move_id==="special_melee") {
    mesh.name="CrimsonWingWarp";
    const yaw=Math.atan2(a.face.x,a.face.z);
    fx.ends=[wingBurst(e.pos,yaw,false),wingBurst(e.end,yaw,true)];
    mesh.add(...fx.ends.map(end=>end.root));
  } else if ((e.type==="wave" && m.variant==="crimsonDive") ||
             (e.type==="hit" && e.delivery==="contact" && m.swordStroke==="guillotine")) {
    mesh.name=m.swordStroke ? "GuillotineRune" : "BloodMoonShockwave";
    mesh.position.copy(e.pos);
    mesh.position.y=(m.swordStroke ? ground ?? e.pos.y : e.pos.y)+.07;
    fx.rune=crimsonSigil(); fx.rune.rotation.x=-Math.PI/2; mesh.add(fx.rune);
    fx.radius=e.radius ?? 2.15;
    if (m.swordStroke==="guillotine") {
      // The descending gold edge meets the floor seal below the contact.
      fx.vertical=new Mesh(slash,enamel()); fx.vertical.name="ExecutionEdge";
      fx.vertical.rotation.y=Math.atan2(a.face.x,a.face.z);
      fx.vertical.position.y=1.76+e.pos.y-mesh.position.y;
      mesh.add(fx.vertical);
    }
  } else if (e.type==="hit" && m.move_id==="special_melee" && e.damage>0 && m.lifesteal_pct) {
    mesh.name="CrimsonLifesteal";
    fx.source=e.pos.clone(); fx.source.y+=1;
    fx.caster=a;
    fx.thread=new Mesh(bloodRibbon,enamel()); mesh.add(fx.thread);
  } else return;
  sampleSeraphinaImpact(fx,e.frame);
  return fx;
}

const threadEnd=new Vector3();
export function sampleSeraphinaImpact(fx,frame) {
  const age=Math.max(0,frame-fx.frame), t=age/(fx.rune ? 25 : 19);
  if (t>=1) return false;
  const fade=Math.min(1,(1-t)*2.5);
  if (fx.ends) for(const {pair,feathers,material} of fx.ends) {
    const open=.38+.78*Math.sin(Math.min(1,t*2)*Math.PI/2);
    pair.forEach((wing,i)=>{
      const side=i ? 1 : -1;
      wing.rotation.set(-.15,side*(1-open),side*(.21+t*.30));
      wing.scale.set(side*open,open,open);
    });
    feathers.forEach((feather,i)=>{
      const side=i%2 ? 1 : -1, lane=Math.floor(i/2);
      feather.position.set(side*(.30+lane*.23+t*(1.0+lane*.36)),.29+lane*.22+t*(.75-lane*.28)-.82*t*t,-.14-t*.9);
      feather.rotation.set(.4*t,side*t,side*(.72+lane*.33+1.18*t));
      feather.scale.setScalar(.36+.06*lane);
    });
    material.uniforms.tick.value=age;
    material.uniforms.opacity.value=fade;
  }
  if (fx.rune) {
    const u=fx.rune.material.uniforms;
    fx.rune.scale.setScalar(fx.radius*(.24+.76*Math.sin(Math.min(1,t*1.8)*Math.PI/2))/.90);
    u.armed.value=1; u.age.value=age; u.opacity.value=fade;
  }
  if (fx.vertical) {
    fx.vertical.scale.set(1.5*(1-t),1-.38*t,1);
    fx.vertical.material.uniforms.tick.value=age;
    fx.vertical.material.uniforms.opacity.value=1-Math.min(1,t*1.6);
  }
  if (fx.thread) {
    threadEnd.copy(fx.caster.pos); threadEnd.y+=1.18;
    fx.mesh.position.lerpVectors(fx.source,threadEnd,t*t);
    threadEnd.sub(fx.mesh.position);
    const length=threadEnd.length();
    if (length>.001) fx.mesh.quaternion.setFromUnitVectors(bladeAxis,threadEnd.divideScalar(length));
    fx.thread.scale.z=length*Math.min(1,.30+4*t);
    fx.thread.material.uniforms.tick.value=age; fx.thread.material.uniforms.opacity.value=fade;
  }
  return true;
}

export const crimsonEngraving=`
  float lancet=abs(fract(strip.x*5.)-.5);
  float vein=1.-smoothstep(.008,.040,abs(strip.y-.62-.39*lancet));
  body=mix(body,core,vein*.76);
`;

// The lower edge sweeps a little behind the cutting lip. Both converge to a
// point at the ends, leaving the fighter visible inside the crescent.
const crescent=facets(tri=>{
  const row=t=>{
    const a=(t-.5)*Math.PI*1.16, width=Math.sin(Math.PI*t);
    return [2.32-.46*width,2.32-.12*width,2.32].map((r,i)=>
      [Math.sin(a)*r,.86+.30*Math.sin(a)+.06*i*width,Math.cos(a)*r]);
  };
  for(let i=0;i<40;i++) {
    const a=row(i/40), b=row((i+1)/40);
    for(const [j,c] of [ruby,gold].entries()) {
      tri(a[j],a[j+1],b[j],c); tri(b[j],a[j+1],b[j+1],c);
    }
  }
});
export function placeCrimsonCrescent(fx,frame,move) {
  const t=(frame-move.startup_ticks+3)/(move.active_ticks+3);
  if (t<0 || t>=1) return;
  if (!fx.crescent) {
    fx.crescent=new Mesh(crescent,enamel()); fx.crescent.name="CrimsonCrescent";
    fx.root.add(fx.crescent);
  }
  const arc=fx.crescent;
  arc.visible=true;
  arc.rotation.y=1.9-3.8*t;
  arc.scale.setScalar(.78+.22*Math.sin(Math.PI*t));
  arc.material.uniforms.tick.value=frame;
  arc.material.uniforms.opacity.value=.85*Math.sin(Math.PI*t);
}
