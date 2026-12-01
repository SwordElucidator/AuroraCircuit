import {chimeraSeed} from "./originium-art.js";
import {buildChimeraArray,placeChimeraArray} from "./chimera-array.js";
import {spatialCast} from "./meridian-fx.js";
import { placeSeleneCast } from "./selene-fx.js";
import { castSigil, gravityCane } from "./court-magic-art.js";
// All actor-attached tells sample the same fractional action frame as the skeleton.
// Released shock fronts instead belong to the world and survive the caster moving away.
import {
  BufferGeometry, CircleGeometry, Color, TorusGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh,
  LineBasicMaterial, LineSegments, MeshBasicMaterial, OctahedronGeometry, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from "three";
import { crimsonWings, energyWings, placeCrimsonCrescent } from "./seraphina-fx.js";
import { placeRinInk } from "./rin-vfx.js";
import { buildRibbon, traceEdge } from "./weapon-ribbon.js";
import { quaver, fretBurst } from "./cafe-music-fx.js";
import { fingerPosition } from "./melody-art.js";
import { beamOrigin, prismSightTarget, sniperLanes } from "./weapons.js";
import { CHARGE_TICKS } from "./combat.js";

const tau = Math.PI * 2;
const clamp = n => Math.max(0, Math.min(1, n));
const red = new Color(0xff2847), gold = new Color(0xffb64e);
const ice = new Color(0x8deaff), light = new Color(0xfff3ce);
const palette = new Color(), anchor = new Vector3(), source = new Vector3(), forward = new Vector3(0,0,1);
const blood = new Color(0xf34475);
const emotionJade=new Color(0x79e5ee), palmAmethyst=new Color(0x665064);

// Each strip is two-tone on either side of a bright ridge. Tapered ends keep
// the direction readable against both sunlit concrete and a dark sky.
function strokes(build) {
  const vertices = [], colors = [], indices = [];
  function stroke(count, path) {
    const start = vertices.length/3;
    for (let i=0; i<=count; i++) {
      const [x,y,z,dx,dy,dz] = path(i/count);
      const taper = .06 + .94*Math.sin(Math.PI*(i/count))**.64;
      for (const [width, shade] of [[-1,.34],[.24,1],[1,.72]]) {
        vertices.push(x+width*taper*dx, y+width*taper*dy, z+width*taper*dz);
        colors.push(shade,shade,shade);
      }
      const j = start + i*3;
      if (i) indices.push(j-3,j-2,j, j-2,j+1,j, j-2,j-1,j+1, j-1,j+2,j+1);
    }
  }
  build(stroke);
  const g = new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(vertices,3));
  g.setAttribute("color",new Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.userData.reusable = true;
  return g;
}
const guard = strokes(stroke => {
  // Two open halves of a buckler. The central opening frames the spear.
  for (const side of [-1,1]) for (const radius of [.64,.79]) {
    stroke(26,t => {
      const a = (t-.5)*2.65, x=side*Math.cos(a), y=Math.sin(a);
      return [radius*x,radius*y,.24*(1-y*y),.036*x,.036*y,0];
    });
  }
});
const vanes = strokes(stroke => {
  for (const side of [-1,1]) for (let i=0;i<3;i++) stroke(18,t => [
    side*(.20+.15*i+.40*Math.sin(Math.PI*t*.76)),
    .25-i*.23+.14*Math.sin(Math.PI*t),
    .18-t*(1.8-.29*i),side*.063,.045,0,
  ]);
});
const meteorPlume = strokes(stroke => {
  for(let i=0;i<6;i++) stroke(12,t=>{
    const a=tau*i/6+.23*t,r=.07+.38*t;
    return [r*Math.cos(a),r*Math.sin(a),.11-.88*t,.045*Math.cos(a),.045*Math.sin(a),0];
  });
  for (let lane=0; lane<4; lane++) stroke(24,t => {
    const angle=tau*lane/4+t*3, x=Math.cos(angle), y=Math.sin(angle);
    const radius=.07+.39*Math.sin(Math.PI*t);
    return [radius*x,radius*y,-t*(5.8-.7*(lane%2)),.12*x,.12*y,0];
  });
});
const seals = strokes(stroke => {
  for (let i=0;i<6;i++) stroke(24,t => {
    const a = tau*(i+t*.81)/6;
    return [.83*Math.cos(a),.12*Math.sin(3*a),.83*Math.sin(a),
      .044*Math.cos(a),.054,.044*Math.sin(a)];
  });
  for (let i=0;i<3;i++) stroke(24,t => {
    const a=tau*i/3 + 1.65*t, r=.47+.30*t;
    return [r*Math.cos(a),-.54+1.18*t,r*Math.sin(a),.042*Math.cos(a),.034,.042*Math.sin(a)];
  });
});
const binding = strokes(stroke => {
  // Irregular closed paths around the victim read as electricity at a distance.
  for (let i=0;i<3;i++) stroke(16,t => {
    const a = tau*t + i*1.81, corner=Math.round(t*16);
    const r = .51 + .12*Math.sin(corner*2.57+i);
    return [r*Math.cos(a),.36*i-.41+.17*Math.sin(a*2)+.12*Math.sin(corner*3.9),
      r*Math.sin(a),.026*Math.cos(a),.033,.026*Math.sin(a)];
  });
});
const pressureFront = strokes(stroke => {
  // Broken latitude bands travel with the shell. Leave open sightlines
  // between them for the defender's silhouette and the hit confirmation.
  for (const [height, count, width] of [[.035,3,.016],[.21,4,.009],[.46,3,.006]]) {
    for (let i=0;i<count;i++) stroke(32,t => {
      const a=tau*(i+.13+t*.88)/count+height*4;
      const y=height+.023*Math.sin(3*a), r=Math.sqrt(1-y*y);
      return [r*Math.cos(a),y,r*Math.sin(a),width*Math.cos(a),width*.8,width*Math.sin(a)];
    });
  }
  // Ember splinters peel up from the fractured rim as the front rises.
  for (let i=0;i<18;i++) stroke(6,t=>{
    const a=i*2.40+.08*t, r=.71+.16*t;
    return [r*Math.cos(a),.03+t*(.12+.14*(i%3)),r*Math.sin(a),
      .014*Math.sin(a),.007,-.014*Math.cos(a)];
  });
});
const perimeter = strokes(stroke => {
  for (let i=0;i<12;i++) stroke(16,t=>{
    const a=tau*(i+t*.84)/12, x=Math.cos(a), z=Math.sin(a);
    return [x,.014,z,.013*x,.011,.013*z];
  });
});
const frost = strokes(stroke => {
  for (let i=0;i<7;i++) stroke(8,t=>{
    const a=i*tau/7, r=.44+.11*t, x=Math.cos(a), z=Math.sin(a);
    return [r*x, -.63+i%3*.28+.50*t, r*z,.08*z,.04,-.08*x];
  });
});
const threads = strokes(stroke => {
  for (let i=0;i<3;i++) stroke(24,t=>{
    const a=i*tau/3+t*1.9, r=.13+.12*Math.sin(Math.PI*t);
    return [r*Math.cos(a),r*Math.sin(a),t,.033*Math.cos(a),.033*Math.sin(a),0];
  });
});
const sanguineThreads=strokes(stroke=>{
  for(let i=0;i<4;i++) stroke(28,t=>{
    const a=tau*(i/4+t*1.35), r=.045+.23*Math.sin(Math.PI*t);
    return [r*Math.cos(a),r*Math.sin(a),t,.045*Math.cos(a),.045*Math.sin(a),0];
  });
});
const veinColor=sanguineThreads.attributes.color;
for(let i=0;i<veinColor.count;i++) {
  const shade=veinColor.getX(i), gilded=i%3===1;
  veinColor.setXYZ(i,shade,gilded ? .51 : .014,gilded ? .16 : .065);
}
function ink(geometry) {
  const mesh = new Mesh(geometry,new MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,side:DoubleSide,toneMapped:false,
  }));
  mesh.material.forceSinglePass = true;
  mesh.renderOrder=3;
  return mesh;
}
const quad = new PlaneGeometry(1,1);
quad.userData.reusable=true;
const runeMaterial = new ShaderMaterial({
  side:DoubleSide, forceSinglePass:true, transparent:true, depthWrite:false, toneMapped:false,
  vertexShader:`
    varying vec2 rune;
    void main(){ rune=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader:`
    varying vec2 rune;
    void main(){
      vec2 p=rune;
      float r=length(p), a=atan(p.y,p.x+.00001);
      float sector=mod(a+.523599,1.047198)-.523599;
      float hex=r*cos(sector);
      float rims=min(abs(hex-.78),abs(hex-.66));
      float ticks=abs(sin(a*18.))*max(.07,r);
      float marks=max(ticks-.018,max(.70-r,r-.84));
      float star=max(abs(sin(3.*a))*.18,abs(r-.56)*.24);
      float line=min(rims,min(marks,min(abs(r-.51),star)));
      float ink=1.-smoothstep(.006,.024,line);
      float glow=.22*exp(-22.*abs(rims));
      if(ink+glow<.025) discard;
      gl_FragColor=vec4(mix(vec3(.30,.44,.93),vec3(.54,1.,.97),ink),min(1.,ink*.88+glow));
      #include <colorspace_fragment>
    }`,
});
runeMaterial.userData.reusable=true;
function runeMesh(parent) {
  const mesh=new Mesh(quad,runeMaterial);
  mesh.renderOrder=3;
  parent.add(mesh);
  return mesh;
}
function placePrismSights(cur,world,actor,m,frame) {
  const fx=cur.skillFx, count=m.prism_sight_count;
  if (!fx.sights) {
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(count*6,3));
    fx.sights=new LineSegments(geometry,new LineBasicMaterial({
      color:0x9cecf9, transparent:true, depthWrite:false, toneMapped:false,
    }));
    fx.sights.frustumCulled=false;
    fx.root.add(fx.sights);
  }
  const aim=prismSightTarget(world,actor,m), positions=fx.sights.geometry.attributes.position;
  for (let i=0;i<count;i++) {
    const angle=tau*i/count+frame*.025;
    source.set(1.4*Math.cos(angle),1.58+1.15*Math.sin(angle),.54);
    positions.setXYZ(2*i,source.x,source.y,source.z);
    cur.root.localToWorld(source);
    anchor.copy(aim).sub(source);
    const distance=anchor.length();
    anchor.normalize();
    source.addScaledVector(anchor,world.terrain.clip?.(source,anchor,distance) ?? distance);
    cur.root.worldToLocal(source);
    positions.setXYZ(2*i+1,source.x,source.y,source.z);
  }
  positions.needsUpdate=true;
  fx.sights.material.opacity=.24+.42*frame/m.startup_ticks;
  fx.sights.visible=true;
}
function placeSniperSight(cur,world,actor,m,emitter,mark) {
  const fx=cur.skillFx;
  const sightKey=mark ? "escortSight" : "sniperSight";
  let sight=fx[sightKey];
  if(!sight) {
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(12,3));
    sight=new LineSegments(geometry,new LineBasicMaterial({transparent:true,opacity:.82,depthWrite:false,toneMapped:false}));
    sight.frustumCulled=false;
    const glow=new MeshBasicMaterial({toneMapped:false});
    const bead=new SphereGeometry(.085,10,8);
    sight.add(new Mesh(bead,glow),new Mesh(bead,glow));
    fx.root.add(sight);fx[sightKey]=sight;
  }
  const lanes=sniperLanes(world,actor,m,emitter,mark);
  const points=sight.geometry.attributes.position;
  sight.material.color.set(m.supportShot ? 0x55fffc : 0xff9cba);
  sight.children[0].material.color.copy(sight.material.color);
  sight.children[1].visible=lanes.length>1;
  for(const [i,lane] of lanes.entries()) {
    cur.root.worldToLocal(lane.pos);cur.root.worldToLocal(lane.end);
    const progress=clamp(actor.frame/Math.max(1,m.startup_ticks));
    sight.children[i].scale.setScalar(3.4-1.8*progress);
    sight.children[i].position.copy(lane.pos);
    points.setXYZ(2*i,lane.pos.x,lane.pos.y,lane.pos.z);
    points.setXYZ(2*i+1,lane.end.x,lane.end.y,lane.end.z);
  }
  points.needsUpdate=true;
  sight.geometry.setDrawRange(0,2*lanes.length);
  sight.visible=true;
}
function lensStar() {
  const material = new ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{ tint:{value:new Color()}, strength:{value:1}, size:{value:1} },
    vertexShader:`
      uniform float size;
      varying vec2 local;
      void main() {
        local = uv * 2. - 1.;
        vec4 center = modelViewMatrix * vec4(0.,0.,0.,1.);
        float span = size * clamp(-center.z * .052, 1., 2.5);
        center.xy += position.xy * vec2(2.35,1.27) * span;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader:`
      varying vec2 local;
      uniform vec3 tint;
      uniform float strength;
      void main() {
        vec2 p = abs(local);
        float horizontal = exp(-p.y*66./max(.08,1.-p.x)) * (1.-smoothstep(.03,1.,p.x));
        float vertical = exp(-p.x*78./max(.08,1.-p.y)) * (1.-smoothstep(.03,.96,p.y));
        float diamond = 1.-smoothstep(.07,.23,p.x*1.65+p.y);
        float halo = exp(-length(p*vec2(1.85,1.))*6.);
        float star = max(horizontal,vertical);
        float alpha = strength*clamp(star + diamond + .74*halo,0.,1.);
        if(alpha < .012) discard;
        vec3 color = mix(tint*.70,tint,clamp(2.*halo+star,0.,1.));
        color = mix(color,vec3(1.,.97,.83),max(diamond,.17*star));
        gl_FragColor = vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new Mesh(quad,material);
  mesh.frustumCulled=false;
  mesh.renderOrder=4;
  return mesh;
}

export function buildSkillFx(id) {
  const root=new Group();
  const fx={root, glint:lensStar(), guard:ink(guard), wake:ink(vanes), seal:ink(seals), bind:ink(binding), frost:ink(frost), drain:ink(id==="knight_x" ? sanguineThreads : threads)};
  fx.emitters=[ink(seals),ink(seals)];
  root.add(fx.glint,fx.guard,fx.wake,fx.seal,fx.bind,fx.frost,fx.drain,...fx.emitters);
  root.visible=false;
  return fx;
}
function windowOpen(frame, start, end) {
  return end > 0 && Math.floor(frame) >= start && Math.floor(frame) <= end;
}
function paint(mesh, color, alpha) {
  mesh.material.color.copy(color);
  mesh.material.opacity=alpha;
  mesh.visible=true;
}
function lightHand(cur, glint, m, a) {
  // Casting hand for quick shots; the blade tip or barrel for a committed attack.
  const gear=cur.gear[0], barrel=cur.muzzles[0];
  if(m.variant==="fullSpectrum") cur.spectrum.iris.getWorldPosition(anchor);
  else if(cur.rig.id==="sylvie" && gear?.group.visible && (m.move_id==="main_shot" || m.move_id==="charge_shot"))
    gear.group.localToWorld(anchor.set(0,.71,0));
  else if(cur.rig.id==="caster_a" && gear?.group.visible)
    gear.group.localToWorld(anchor.set(0,1.12,0));
  else if(m.variant==="meteorKick") cur.rig.limbs[3].tip.getWorldPosition(anchor);
  else if(m.variant==="roseSnipe" && gear?.links) gear.links.at(-1).localToWorld(anchor.set(0,.31,0));
  else if(m.projectile_visual_style==="rose_rocket" && gear?.launcher) gear.launcher.localToWorld(anchor.set(0,0,1.04));
  else if(cur.rig.id==="melody" && (m.move_id==="main_shot" || m.variant==="prismChord")) fingerPosition(cur,anchor);
  else if(cur.rig.id==="eleanor") cur.rig.limbs[5].tip.getWorldPosition(anchor);
  else if(m.variant==="bindArray" || m.variant==="satellites") cur.rig.limbs[1].tip.getWorldPosition(anchor);
  else if (barrel && (m.is_beam || m.move_id.includes("shot")))
    barrel.getWorldPosition(anchor);
  else if (gear?.group.visible && gear.ribbon?.high && m.move_id !== "main_shot")
    gear.group.localToWorld(anchor.set(0,gear.ribbon.high,0));
  else cur.rig.limbs[1].tip.getWorldPosition(anchor);
  glint.position.copy(cur.root.worldToLocal(anchor));
}
function buildArtsField(root) {
  const group=new Group(), halo=new TorusGeometry(1,.033,8,52), gem=new OctahedronGeometry(1);
  const black=new MeshBasicMaterial({color:0x171020,toneMapped:false});
  const violet=new MeshBasicMaterial({color:0xce87ff,toneMapped:false});
  const white=new MeshBasicMaterial({color:0xffecff,toneMapped:false});
  const rings=[violet,white].map(mat=>new Mesh(halo,mat));
  const shards=Array.from({length:9},(_,i)=>new Mesh(gem,i%3===0 ? violet : black));
  const seed=chimeraSeed(), wings=[chimeraSeed(),chimeraSeed()];
  group.add(...rings,...shards,seed,...wings);
  root.add(group);
  return {group,rings,shards,seed,wings};
}
function placeArtsField(cur,a,actor) {
  const fx=cur.skillFx, m=a.move, age=a.time-actor.arts.flashAt;
  const charging=!!m?.chimeraCast && a.frame<m.startup_ticks;
  const flash=age>=0 && age<20;
  const support=a.time<actor.arts.chantUntil;
  if (!charging && !flash && !support) return;
  const field=fx.artsField ??= buildArtsField(fx.root);
  const {group,rings,shards,seed,wings}=field;
  const fan=charging ? m.variant==="chimeraFan" : flash && actor.arts.fanFlash;
  group.visible=true;
  const power=charging ? clamp((a.frame+2)/m.startup_ticks) : 1;
  const flare=flash && !charging ? 1-age/20 : 0;
  const casting=charging || flash;
  if (casting) {
    const crest=field.crest ??= buildChimeraArray(group);
    crest.root.visible=true;
    placeChimeraArray(crest,power,charging ? 0 : age/20,fan);
  } else if (field.crest) field.crest.root.visible=false;
  const hue=cur.palette.skillRim.value;
  if (casting) hue.set(.67,.09,.14,.22+.18*(charging ? power : flare));
  else hue.set(.22,.42,1,.48);
  // Chant grants the buff immediately. Its cast ring closes during recovery.
  const chantOnset=m?.variant==="tacticalChant" && support ? 1-clamp(a.frame/12) : 0;
  const ringSize=1.03+.06*Math.sin(a.time*.13)+.48*chantOnset;
  rings.forEach((ring,i)=>{
    ring.visible=!casting;
    ring.position.set(0,.97,0);
    ring.rotation.set(1.22+.44*i-chantOnset*.55,.20*Math.sin(a.time*.06),a.time*.05);
    ring.scale.setScalar(ringSize*(i?.77:1));
  });
  shards.forEach((shard,i)=>{
    shard.visible=!casting || i%3!==0;
    if (fan) {
      const lane=i%3-1, along=(1+Math.floor(i/3))*.15;
      const spread=charging ? power*.52 : .52+age*.045;
      shard.position.set(-.16+lane*(spread+along),1.31+.07*Math.sin(i*3),.46+along+(flash ? age*.035 : 0));
      shard.rotation.set(.36,lane*.32,-lane*.42);
      shard.scale.setScalar((charging ? .06*power : .08*flare));
      return;
    }
    const angle=i*tau/shards.length+a.time*(charging ? .12 : .036);
    const radius=charging ? 1.24-.64*power : flash ? .45+age*.098 : .83;
    shard.position.set(Math.cos(angle)*radius,1.08+Math.sin(angle)*(charging||flash ? radius : .39),
      charging ? .32+power*.41 : flash ? .40+.042*age : Math.sin(angle)*.62);
    shard.rotation.set(.36,angle,angle-.95);
    const size=casting ? .029+.021*(charging ? power : flare) : .072;
    shard.scale.set(size,size*(casting ? 2.35 : 3.4),size);
  });
  seed.visible=charging;
  seed.position.set(-.16,1.32,.56+.20*power);
  seed.rotation.set(.46,a.frame*.035,.54);
  seed.scale.setScalar(.075+.18*power);
  for(const [i,wing] of wings.entries()) {
    wing.visible=fan && charging;
    if(!wing.visible) continue;
    const side=i ? 1 : -1;
    wing.position.set(-.16+side*(.11+.24*power),1.33,.56+.11*power);
    wing.rotation.set(.30,side*(.30+.34*power),side*.64);
    wing.scale.setScalar(.055+.095*power);
  }
  if(fan && charging) {
    seed.position.set(-.16,1.32,.59+.13*power);
    seed.scale.setScalar(.075+.13*power);
  }
}
function placeAmiyaArts(cur,a,actor) {
  const fx=cur.skillFx, m=a.move;
  if (!fx.artsCrystals) {
    const geometry=new OctahedronGeometry(1);
    const material=new MeshBasicMaterial({color:0x79e5ee,toneMapped:false});
    fx.artsCrystals=Array.from({length:8},()=>{
      const shard=new Mesh(geometry,material);
      fx.root.add(shard);
      return shard;
    });
  }
  cur.rig.limbs[1].tip.getWorldPosition(anchor);
  cur.root.worldToLocal(anchor);
  const palm=m?.variant==="artsPalm" || m?.variant==="artsPush";
  const shade=palm ? 1-clamp((a.frame-m.startup_ticks)/7) : 0;
  fx.artsCrystals[0].material.color.copy(emotionJade).lerp(palmAmethyst,shade);
  fx.artsCrystals.forEach((shard,i)=>{
    const charging=(m?.variant==="spiritBurst" || m?.variant==="artsCrossfire") && a.frame<m.startup_ticks+(i<4?0:12);
    const flare=m?.variant==="emotionFlare" && i<5 && a.frame<m.startup_ticks+i*m.burst_interval_ticks;
    const ring=i<actor.arts.emotion && m?.variant!=="shadowSword";
    shard.visible=charging || flare || ring;
    if (flare) {
      const angle=i*tau/5+a.frame*.11;
      shard.position.copy(anchor);
      shard.position.x+=.17*Math.cos(angle);shard.position.y+=.17*Math.sin(angle);
      shard.position.z+=.035*i;
      shard.scale.set(.036,.095,.033);shard.rotation.z=angle-1.2;
    } else if (charging) {
      const side=i%2?1:-1, j=Math.floor(i/2);
      shard.position.set(side*(.44+.18*j),1.42+.14*(j%2),.14-.09*j);
      const remaining=m.startup_ticks+(i<4?0:12)-a.frame;
      shard.position.lerp(anchor,clamp(1-remaining/7));
      shard.scale.set(.06,.19,.043);
      shard.rotation.z=side*(.36+.12*j);
    } else if (ring) {
      const angle=a.time*.065+i*tau/3;
      shard.position.copy(anchor);
      shard.position.x+=.085*Math.cos(angle); shard.position.y+=.045;
      shard.position.z+=.085*Math.sin(angle);shard.scale.set(.023,.040,.023);
    }
  });
  placeArtsField(cur,a,actor);
  if (!m?.chimeraCast || a.frame<m.aim_commit_tick || a.frame>=m.startup_ticks || !actor.chimeraRay) return;
  if (!fx.chimeraSight) {
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(18,3));
    fx.chimeraSight=new LineSegments(geometry,new LineBasicMaterial({color:0xff9985,transparent:true,opacity:.84,toneMapped:false}));
    fx.chimeraSight.frustumCulled=false;fx.root.add(fx.chimeraSight);
  }
  const points=fx.chimeraSight.geometry.attributes.position;
  const ray=actor.chimeraRay, lanes=ray.fan ?? [ray];
  for (const [i,lane] of lanes.entries()) {
    cur.root.worldToLocal(anchor.copy(ray.pos));
    points.setXYZ(2*i,anchor.x,anchor.y,anchor.z);
    cur.root.worldToLocal(anchor.copy(lane.end));
    points.setXYZ(2*i+1,anchor.x,anchor.y,anchor.z);
  }
  fx.chimeraSight.geometry.setDrawRange(0,2*lanes.length);
  fx.chimeraSight.material.opacity=ray.fan ? .48 : .84;
  points.needsUpdate=true;fx.chimeraSight.visible=true;
}
// A dark mineral catches a sliver of light at its edge as the hand closes.
// Follow the actual palm so that the small tell survives the two-hand combo.
function placeArtsPalm(cur,a,age) {
  if (age>=3) return;
  const fx=cur.skillFx;
  if (!fx.palmTrace) {
    const group=new Group(), core=chimeraSeed();
    core.scale.set(.061,.088,.051);
    core.rotation.set(.35,.47,.32);
    const rim=new Mesh(new TorusGeometry(.101,.007,5,28,Math.PI*1.42),new MeshBasicMaterial({
      color:0xa07a96,transparent:true,opacity:.5,depthWrite:false,toneMapped:false}));
    rim.rotation.set(.44,.5,-.74);
    const mist=new Mesh(quad,new ShaderMaterial({
      transparent:true,depthWrite:false,toneMapped:false,
      uniforms:{phase:{value:0}},
      vertexShader:`
        varying vec2 p;
        void main() {
          p=2.*uv-1.;
          vec4 eye=modelViewMatrix*vec4(0.,0.,0.,1.);
          eye.xy+=position.xy*.39*length(modelViewMatrix[0].xyz);
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`
        varying vec2 p;
        uniform float phase;
        void main() {
          float r=length(p), a=atan(p.y,p.x);
          float fold=.56+.085*sin(3.*a+phase)+.047*cos(5.*a-phase);
          float shadow=.46*(1.-smoothstep(.20,.95,r));
          float vein=(1.-smoothstep(.012,.09,abs(r-fold)))*(.5+.5*cos(a+phase));
          float alpha=shadow+.28*vein;
          if(alpha<.01) discard;
          gl_FragColor=vec4(mix(vec3(.023,.013,.032),vec3(.17,.093,.15),vein),alpha);
          #include <colorspace_fragment>
        }`,
    }));
    group.add(mist,core,rim);
    fx.root.add(group);
    fx.palmTrace={group,rim,mist};
  }
  const {group,rim,mist}=fx.palmTrace, left=a.move.variant==="artsPalm";
  cur.rig.limbs[left ? 5 : 1].tip.localToWorld(anchor.set(0,-.045,.047));
  group.position.copy(cur.root.worldToLocal(anchor));
  const arc=clamp((a.frame+1)/Math.max(1,a.move.startup_ticks));
  const scale=(.36+.64*arc)*(age<0 ? 1 : 1-age/3);
  group.scale.setScalar(scale);
  group.rotation.set(.10,a.frame*.086,(left ? 1 : -1)*(.32+arc*.65));
  mist.material.uniforms.phase.value=a.frame*.105;
  rim.material.opacity=(.16+.34*arc)*scale;
  group.visible=true;
}
export function placeSkillFx(cur,a,state,world,actor=a) {
  const fx=cur.skillFx, m=a.move;
  for (const mesh of fx.root.children) mesh.visible=false;
  const rim=cur.palette.skillRim.value;
  rim.set(0,0,0,0);
  const paralyzed=a.stun && a.time < state.paralyzedUntil;
  const drainAge=a.time-state.drainAt;
  const draining=drainAge>=0 && drainAge<16;
  const priming=cur.parts && !m && !a.stun && !a.cloak && !a.partsAway && a.charge>CHARGE_TICKS*.4;
  const bit=cur.rig.id==="caster_a" && world?.weapons.find(s=>s.type==="funnel" && s.a===actor && (s.m.funnel_orbit_guard || s.m.wingArray));
  const wingMove=m && (m.ultimateName || m.is_beam || m.move_id==="special_melee" || m.variant==="crimsonStep" || m.swordStroke==="uppercut");
  const winged=cur.rig.id==="knight_x" && !a.cloak && (a.awake || wingMove);
  const shielding = a.mobility === "shield";
  fx.root.visible=!a.dead && !a.down && !!(actor.arts?.emotion || (actor.arts && (a.time<actor.arts.chantUntil || a.time-actor.arts.flashAt<20)) || cur.rig.id==="meridian" || a.mepeTicks || m || shielding || winged || bit || a.frozen || paralyzed || draining || a.broken || a.distracted || a.dispirited || priming);
  if (!fx.root.visible) return;
  if (actor.arts) placeAmiyaArts(cur,a,actor);
  if (cur.rig.id==="meridian") spatialCast(cur,a);
  if (cur.rig.id==="caster_a" && !a.stun) placeSeleneCast(cur,a);
  if (m?.swordStroke==="crescent") placeCrimsonCrescent(fx,a.frame,m);
  if (winged) {
    const diving=m?.variant==="crimsonDive" || m?.swordStroke==="uppercut";
    const wings=diving ? (fx.bloodWings ??= energyWings(fx.root)) : (fx.wings ??= crimsonWings(fx.root));
    if (diving) wings[0].material.uniforms.tick.value=a.frame;
    const charge=wingMove ? clamp((a.frame+1)/m.startup_ticks) : 0;
    const fade=wingMove ? 1-clamp((a.frame-m.startup_ticks-m.active_ticks)/m.recovery_ticks) : 0;
    const awakeningAge=a.def.awaken_duration_ticks*1.5-a.awake;
    const repose=a.awake ? clamp(a.awake/15)*(.69+.04*Math.cos(a.time*.063)+.27*clamp(1-awakeningAge/24)) : 0;
    const open=Math.max(repose,charge*fade);
    const span=diving ? 1.34 : m?.ultimateName ? 1.36 : m?.variant==="crimsonStep" ? .79 : 1;
    wings.forEach((wing,i)=>{
      const side=i ? 1 : -1;
      cur.rig.limbs[i*4].bone.getWorldPosition(wing.position);
      cur.root.worldToLocal(wing.position);
      wing.position.z-=.15;
      wing.rotation.set(-.18,side*(1-open)*1.10,side*(open-.43)*.25);
      wing.scale.set(side*span*open,span*open,span*open);
      wing.visible=open>.015;
    });
  }
  if (bit) {
    const orbit=fx.orbitRune ??= runeMesh(fx.root);
    orbit.visible=true;
    const wings=bit.m.wingArray;
    if (wings) {
      const yaw=Math.atan2(bit.wingAxis.x,bit.wingAxis.z)-cur.root.rotation.y;
      orbit.position.set(-.64*Math.sin(yaw),1.64,-.64*Math.cos(yaw));
      orbit.rotation.set(-.16,yaw,bit.age*.021,"YXZ");
      const end=wings.deploy+(bit.m.funnel_volley_count-1)*bit.m.funnel_volley_interval_ticks+
        (bit.m.funnel_count/2-1)*wings.pairGap+wings.fold;
      orbit.scale.setScalar(3.25*clamp(bit.age/wings.deploy)*clamp((end+1-bit.age)/wings.fold));
    } else {
      orbit.position.set(0,1.52,0);
      orbit.rotation.set(-Math.PI/2,0,-bit.age*.044,"XYZ");
      orbit.scale.setScalar(3.6*clamp(bit.age/bit.m.funnel_deploy_ticks)*clamp((bit.m.funnel_lifetime_ticks-bit.age)/12));
    }
  }
  if (a.distracted || a.dispirited) {
    if (!fx.moods) {
      fx.moods=[quaver(0xeb87a8),quaver(0x72d4be)];
      fx.root.add(...fx.moods);
    }
    [a.distracted,a.dispirited].forEach((ticks,i)=>{
      const note=fx.moods[i], phase=a.time*.047+i*Math.PI;
      note.visible=ticks>0;
      note.scale.setScalar(.36);
      note.position.set(Math.cos(phase)*.29,2.03+.09*Math.sin(phase),.22*Math.sin(phase));
    });
  }
  if (cur.rig.id==="suzune" && m && !a.stun) {
    fx.guitarEdge ??= {group:cur.rig.guitar,ribbon:buildRibbon(fx.root,"suzune",0)};
    traceEdge(cur,fx.guitarEdge,a);
    const rest=m.variant==="resonanceDome" && !m.ultimateName ? m.dome_windup_ticks : 0;
    const age=a.frame-m.startup_ticks-rest, duration=12;
    if (age>=0 && age<duration) {
      const ring=fx.fretBurst ??= fretBurst(fx.root);
      cur.rig.limbs[5].tip.getWorldPosition(ring.position);
      cur.root.worldToLocal(ring.position);
      ring.visible=true;
      ring.material.uniforms.clock.value=age/duration;
      ring.rotation.set(.25,age*.045,.3);
      ring.scale.setScalar(.13+.53*age/duration);
    }
  }
  if (cur.rig.id==="suzune" && m?.move_id.startsWith("melee") && !m.guitarBeat && !a.stun) {
    if (!fx.strum) {
      fx.strum=[quaver(0xdf85a2),quaver(0xffc578),quaver(0x75cabc)];
      fx.root.add(...fx.strum);
    }
    const age=a.frame-m.startup_ticks;
    for(const [i,note] of fx.strum.entries()) {
      const t=(age-i*1.4)/11;
      note.visible=t>=0 && t<=1;
      note.position.set((i-1)*(.11+t*.33),1.14+.22*Math.sin(t*Math.PI)+i*.11,.32+t*1.45);
      note.scale.setScalar(.38*(1-t*.65));
    }
  }
  if(priming || (m?.variant==="bindArray" && a.frame<m.startup_ticks)) {
    const power=priming ? a.charge/CHARGE_TICKS : 1;
    for (const [i,band] of fx.emitters.entries()) {
      cur.rig.limbs[i*4+1].tip.getWorldPosition(band.position);
      cur.root.worldToLocal(band.position);
      paint(band,ice,.52+.38*power);
      band.scale.setScalar(.14+.18*power);
      band.rotation.set(.32,a.time*.12*(i ? 1 : -1),0);
    }
  }
  if (draining) {
    source.copy(state.drainFrom);
    source.y+=1;
    cur.root.worldToLocal(source);
    anchor.set(0,1.16,.12).sub(source);
    const length=anchor.length(), t=drainAge/16;
    if (length>.05) {
      paint(fx.drain,cur.rig.id==="knight_x" ? light : blood,Math.sin(Math.PI*(.08+.92*t)));
      fx.drain.position.copy(source).addScaledVector(anchor,t*t);
      fx.drain.quaternion.setFromUnitVectors(forward,anchor.divideScalar(length));
      if (cur.rig.id==="knight_x") fx.drain.rotateZ(t*2.8);
      fx.drain.scale.set(1,1,length*(Math.min(1,t*2+.16)-t*t));
    }
  }
  if (a.broken) {
    paint(fx.wake,ice,.33*Math.min(1,a.broken/10));
    fx.wake.position.set(0,1,0);
    fx.wake.rotation.set(0,Math.PI,0);
    fx.wake.scale.set(.82,.75,.39);
  }
  if (a.frozen || paralyzed) {
    const frozen=a.frozen>0;
    const mark=frozen ? fx.frost : fx.bind;
    paint(mark,frozen || state.thunderBind ? ice : gold,.77);
    mark.position.set(0,1,0);
    mark.scale.setScalar(frozen ? .77 : 1);
    mark.rotation.set(frozen ? .42 : .08, a.time*(frozen ? .027 : .16), frozen ? -.22 : 0);
  }
  if (shielding && !cur.phantom) {
    if (!fx.shieldPane) {
      fx.shieldPane = new Mesh(new CircleGeometry(.91, 6, Math.PI / 2),
        new MeshBasicMaterial({color:0x8deaff, transparent:true, side:DoubleSide, depthWrite:false}));
      fx.shieldPane.position.set(0,1.08,.84);
      fx.shieldPane.scale.set(1.18,1.16,1);
      fx.root.add(fx.shieldPane);
    }
    fx.shieldPane.visible = true;
    const impact = clamp(1 - (world.frame - a.shieldHitFrame) / 9);
    fx.shieldPane.material.opacity = .13 + .35 * impact;
    paint(fx.guard,ice,1);
    fx.guard.position.set(0,1.08,.66);
    fx.guard.rotation.z=0;
    fx.guard.scale.set(1.25,1.34,1);
    rim.set(ice.r,ice.g,ice.b,.42);
  }
  const gun=actor.rushClones?.find(c=>c.snipeMark);
  if(world && gun) placeSniperSight(cur,world,actor,actor.kit.sub_shot,gun,gun.snipeMark);
  if (!m || a.stun) return;
  const f=a.frame, start=Math.max(1,m.startup_ticks), age=f-start;
  const active=age>=0 && age<m.active_ticks;
  const charge=clamp(f/start);
  if (!m.ultimateName && (m.variant==="artsPalm" || m.variant==="artsPush")) {
    placeArtsPalm(cur,a,age);
    return;
  }
  if (world && m.sniperSight && age<0) placeSniperSight(cur,world,actor,m);
  if (age<0 && !a.cloak && (m.is_beam || m.chimeraCast || m.projectile_visual_style==="rose_rocket")) {
    const count=m.is_beam ? (m.beam_count || 1) : 1;
    const ports=fx.chargePorts ??= [];
    for(let i=0;i<count;i++) {
      if (!ports[i]) {
        const ring=new Mesh(new TorusGeometry(1,.085,6,40),new MeshBasicMaterial({
          transparent:true,depthWrite:false,toneMapped:false,
        }));
        fx.root.add(ring);
        ports.push(ring);
      }
      const port=ports[i];
      if (m.variant==="fullSpectrum" && cur.spectrum) {
        const muzzle=i ? cur.spectrum.mounts[i-1].mount : cur.spectrum.iris;
        cur.root.worldToLocal(muzzle.getWorldPosition(port.position));
      } else if (m.is_beam && world) port.position.copy(cur.root.worldToLocal(beamOrigin(world,a,m,i)));
      else lightHand(cur,port,m,a);
      port.material.color.fromArray(m.visual_color).lerp(light,.36);
      port.material.opacity=.77+.21*charge;
      port.visible=true;
      const radius=(count>2 ? .31 : .58)*(1-.48*charge);
      // The sweep's broad horizontal aperture calls out the attack plane.
      port.scale.set(radius*(m.beam_sweep_deg ? 1.55 : 1),radius,.12);
    }
  }
  if (m.chimeraCast) return;
  if (cur.rig.id==="caster_a" && age<0 && (m.ultimateName || m.move_id==="charge_shot" ||
      m.move_id==="special_shot" || m.wingArray || m.variant==="frostOrbit" || m.variant==="flankBeams")) {
    const runes=fx.castRunes ??= [runeMesh(fx.root),runeMesh(fx.root)];
    const flank=m.variant==="flankBeams";
    for (let i=0;i<(flank ? 2 : 1);i++) {
      const rune=runes[i], staff=cur.gear[0]?.group;
      if (flank) rune.position.copy(cur.root.worldToLocal(beamOrigin(world,a,m,i)));
      else if (staff) rune.position.copy(cur.root.worldToLocal(staff.localToWorld(anchor.set(0,1.12,0))));
      else lightHand(cur,rune,m,a);
      rune.rotation.set(m.variant==="frostOrbit" ? -.76 : -.24,-.40,(i ? -1 : 1)*f*.054);
      rune.scale.setScalar((flank ? 1.1 : 1.6)*(.42+.58*charge));
      rune.visible=true;
    }
    if (!flank) runes[1].visible=false;
    if (m.prism_sight_count) placePrismSights(cur,world,actor,m,f);
  }
  const major=m.move_id==="special_shot" || m.move_id==="special_melee" ||
    m.move_id==="charge_shot" || m.move_id==="melee_3" || m.variant==="guardSnipe" ||
    m.variant==="roseSnipe" || m.variant==="meteorKick";
  const travel=m.directional_dash || m.rush_distance_m || m.travel?.approach;
  const redTell=major && (!m.directional_dash || m.dash_multi_hit);
  palette.fromArray(m.visual_color);
  const armored=windowOpen(f,m.super_armor_start_tick,m.super_armor_end_tick);
  const evasive=windowOpen(f,m.invincible_start_tick,m.invincible_end_tick);
  if (armored || evasive) {
    const hue=armored ? red : ice;
    rim.set(hue.r,hue.g,hue.b,armored ? .83 : .62);
  }
  if (m.variant==="courtWard") {
    const pulse=Math.max(0,1-(a.time-(a.wardPulseAt??-100))/12);
    const glow=age<0 ? .40+.55*charge : active ? .70 : .70*clamp(1-(age-m.active_ticks)/8);
    rim.set(1.9,1.04+.24*pulse,.12+.40*pulse,Math.min(1,glow+.32*pulse));
  }
  if (m.counter_stun_ticks && a.riposteAt===-Infinity &&
      windowOpen(f,m.counter_window_start,m.counter_window_end)) {
    paint(fx.guard,gold,.95);
    fx.guard.scale.setScalar(1);
    fx.guard.position.set(0,1.12,.38);
    fx.guard.rotation.z=.12;
  }
  if (travel && active) {
    const vx=a.vel.x,vz=a.vel.z;
    const yaw=Math.hypot(vx,vz)>.1 ? Math.atan2(vx,vz) : Math.atan2(a.launchDir.x,a.launchDir.z);
    const wings=m.variant==="wingWeave";
    paint(fx.wake,armored ? red : palette,.86);
    fx.wake.position.set(0,wings ? 1.21 : .79,0);
    fx.wake.rotation.y=yaw-Math.atan2(a.face.x,a.face.z);
    fx.wake.scale.set(wings ? 1.8 : .94,wings ? 1.4 : .88,.55+.70*clamp(Math.hypot(vx,vz)/24));
    if (m.variant==="meteorKick") {
      if (!fx.meteor) {
        fx.meteor=ink(meteorPlume);
        fx.root.add(fx.meteor);
      }
      lightHand(cur,fx.meteor,m,a);
      paint(fx.meteor,palette,.93);
      fx.meteor.rotation.set(-Math.atan2(a.vel.y,Math.max(1,Math.hypot(vx,vz))),
        fx.wake.rotation.y,age*.085,"YXZ");
      fx.meteor.scale.set(1,1,clamp((age+1)/3)*clamp(Math.hypot(vx,vz)/110));
    }
  }
  if (cur.rig.id==="rin") placeRinInk(cur,a);
  if (m.variant==="flankBeams" && age<0) {
    for (const [i,port] of fx.emitters.entries()) {
      port.position.copy(cur.root.worldToLocal(beamOrigin(world,a,m,i)));
      paint(port,palette,.52+.40*charge);
      port.scale.setScalar(.22+.43*charge);
      port.rotation.set(.95,f*.11,i ? -.6 : .6);
    }
  }
  const twinThrow=m.variant==="twinKunai";
  if ((m.variant==="orbitBlades" || twinThrow) && age<(twinThrow ? m.burst_interval_ticks : 2)) {
    // Mark the two wrists through the cross-fling, up to their staggered releases.
    for (const [i,port] of fx.emitters.entries()) {
      cur.rig.limbs[i*4+1].tip.getWorldPosition(anchor);
      port.position.copy(cur.root.worldToLocal(anchor));
      port.material.color.setHex(twinThrow ? (i ? 0xa99fea : 0xc9fbff) : (i ? 0xb68aff : 0x65f3ff));
      port.visible=age<i*(twinThrow ? m.burst_interval_ticks : 2);
      port.material.opacity=.32+.50*charge;
      port.scale.setScalar(.10+.16*charge);
      port.rotation.set(.88,0,(i ? -1 : 1)*f*.18);
    }
  }
  if (cur.rig.id==="eleanor" && !m.move_id.startsWith("melee") && age<(m.variant==="starBall" ? 31 : 7)) {
    if (!fx.courtSigil) { fx.courtSigil=castSigil(); fx.root.add(fx.courtSigil); }
    const sigil=fx.courtSigil;
    const since=age<0 ? 0 : m.variant==="starBall" ? age%12 : age;
    lightHand(cur,sigil,m,a);
    sigil.visible=true;
    sigil.material.uniforms.age.value=f;
    sigil.material.uniforms.flash.value=(.48+.49*charge)*(1-clamp(since/7));
    sigil.scale.setScalar(.18+.36*charge+.24*clamp(since/7));
    sigil.rotation.set(-.18,.25,0);
  }
  if (m.variant==="blackSun" && !m.ultimateName && age<17) {
    if (!fx.gravityCane) {fx.gravityCane=gravityCane();fx.root.add(fx.gravityCane);}
    const cane=fx.gravityCane;
    lightHand(cur,cane,m,a);
    cane.visible=true;
    cane.rotation.z=-.72*(1-clamp((f-start+8)/8));
    cane.scale.setScalar(Math.min(clamp(f/5),clamp((17-age)/6)));
  }
  if (m.variant==="starCrown" && age<6) {
    for(const [i,orbit] of fx.emitters.entries()) {
      paint(orbit,i ? gold : palette,(.38+.52*charge)*(1-clamp(age/6)));
      orbit.position.set(0,1.47,.48);
      orbit.scale.setScalar((i ? .90 : 1.46)*(.38+.62*charge));
      orbit.rotation.set(1.04+i*.73,.24*Math.sin(f*.07),f*(i ? .10 : -.065));
    }
  }
  if (((m.funnel_count && !m.funnel_orbit_guard) || m.triggers_mecha_form_toggle || m.places_trap ||
       m.cloak_ticks || ["pressure","satellites","bindArray","horizon"].includes(m.variant)) && (age<0 || active)) {
    const seal=fx.seal;
    paint(seal,m.variant==="pressure" ? gold : palette,.40+.48*charge);
    seal.position.set(0,m.places_trap || m.variant==="pressure" ? .24 : 1,0);
    seal.scale.setScalar((m.triggers_mecha_form_toggle ? 1.3 : 1)*(.65+.50*charge));
    seal.rotation.set(0,f*.075,0);
  }
  // One anticipatory flash, followed by a narrow release core. Its envelope
  // ends on interrupt, while a fired projectile retains its own muzzle flash.
  const tail=m.variant==="meteorKick" ? m.active_ticks : major ? 7 : 4;
  if (age >= tail || m.variant==="shadowSword" || (age>=0 && m.variant==="bindArray")) return;
  lightHand(cur,fx.glint,m,a);
  if (m.variant==="roseSnipe" && age>=-3 && age<6) {
    const bloom=fx.emitters[0];
    bloom.position.copy(fx.glint.position);
    paint(bloom,blood,.92*(1-clamp(age/6)));
    bloom.scale.setScalar(.19+.42*clamp((age+3)/7));
    bloom.rotation.set(1.22,0,f*.16);
  }
  const uniforms=fx.glint.material.uniforms;
  const buildup=age<0 ? .33+.67*charge : 1-age/tail;
  uniforms.tint.value.copy(redTell && cur.rig.id!=="meridian" ? red : palette);
  uniforms.size.value=(major ? 1.45 : .77)*(.49+.62*buildup);
  uniforms.strength.value=.35+.65*buildup;
  if (fx.castRunes?.[0].visible) {
    uniforms.tint.value.copy(ice);
    uniforms.size.value*=.60;
  }
  fx.glint.visible=true;
}

export function buildPressureWave(pos,radius,frame) {
  const mesh=ink(perimeter), front=ink(pressureFront);
  const etching=new Mesh(quad,new ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,uniforms:{age:{value:0}},
    vertexShader:`
      varying vec2 ground;
      void main(){
        ground=2.*uv-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float age;
      varying vec2 ground;
      void main(){
        float r=length(ground), a=atan(ground.y,ground.x+.00001);
        // Two staggered rows of scalloped scale edges inside the outer seal.
        float scallop=.055*abs(sin(a*12.));
        float scales=min(abs(r-.90+scallop),abs(r-.81+.055*abs(cos(a*12.))));
        float seal=1.-smoothstep(.005,.016,min(scales,abs(r-.974)));
        float lane=abs(sin(7.*a+1.1*sin(r*21.)+.37*sin(r*49.)))*r;
        float crack=(1.-smoothstep(.010,.035,lane))*smoothstep(.06,.28,r)*(1.-smoothstep(.70,.92,r));
        float reach=.19+.81*(1.-pow(1.-age,3.));
        float glow=crack*(1.-smoothstep(reach,reach+.06,r));
        float alpha=max(seal*.78,glow)*(1.-age);
        if(alpha<.01) discard;
        gl_FragColor=vec4(mix(vec3(.94,.18,.015),vec3(1.,.76,.23),max(seal,.65*glow)),alpha);
        #include <colorspace_fragment>
      }`,
  }));
  etching.rotation.x=-Math.PI/2;
  etching.scale.setScalar(2);
  mesh.add(etching);
  const shell=new Mesh(shockSphere,new ShaderMaterial({
    transparent:true, depthWrite:false, uniforms:{fade:{value:1}},
    vertexShader:`
      varying vec3 facing, eye, local;
      void main() {
        local=position;
        vec4 p=modelViewMatrix*vec4(position,1.);
        facing=normalMatrix*normal; eye=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 facing, eye, local;
      uniform float fade;
      void main() {
        float edge=1.-abs(dot(normalize(facing),normalize(eye)));
        float rim=smoothstep(.48,.98,edge);
        float wave=.46*local.y + .095*sin(9.*local.x+4.*local.z);
        float band=1.-smoothstep(.005,.034,abs(wave-.16));
        float opacity=(.045+.33*rim+.13*band)*fade;
        vec3 dye=mix(vec3(.82,.13,.014),vec3(1.,.72,.19),rim*rim);
        gl_FragColor=vec4(dye,opacity);
        #include <colorspace_fragment>
      }`,
  }));
  front.add(shell);
  mesh.add(front);
  mesh.material.color.copy(gold);
  front.material.color.copy(gold).lerp(light,.38);
  mesh.position.copy(pos);
  mesh.position.y+=.055;
  mesh.scale.setScalar(radius);
  return {mesh,front,shell,etching,frame};
}
const shockSphere=new SphereGeometry(1,48,24);
shockSphere.userData.reusable=true;
export function placePressureWave(fx,frame) {
  const t=clamp((frame-fx.frame)/19);
  const growth=1-(1-t)**3;
  fx.front.scale.setScalar(.19+.81*growth);
  fx.front.rotation.y=t*.22;
  fx.front.material.opacity=.92*(1-t*t);
  fx.mesh.material.opacity=.82*(1-t);
  fx.shell.material.uniforms.fade.value=1-t*t;
  fx.etching.material.uniforms.age.value=t;
  return t<1;
}
