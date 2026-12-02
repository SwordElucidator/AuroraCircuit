import * as T from "three";
import { sayaSeatFrame } from "./rin.js";

// The sheath, hand and steel stay visible inside a moving, hollow flame.
// UV.x runs around the steel, UV.y runs from the guard to the tip.
export function buildBladeFire(crimson=false) {
  const geometry = new T.CylinderGeometry(1,1,1,16,36,true).translate(0,.5,0);
  const material = new T.ShaderMaterial({
    name:"IaiFlame", uniforms:{tick:{value:0},crimson:{value:Number(crimson)}}, transparent:true, depthWrite:false, side:T.DoubleSide,
    forceSinglePass:true,toneMapped:false,
    vertexShader:`
      uniform float tick;
      varying vec2 bladeUV;
      void main() {
        bladeUV = uv;
        float t = uv.y, angle = uv.x*6.2831853;
        float wave = .5+.5*sin(angle*3.+t*17.-tick*.48 + 1.2*sin(t*9.+angle+tick*.19));
        float root = smoothstep(0.,.12,t);
        float r = .025*(1.-t) + root*(.055+.12*wave)*(1.-pow(t,5.));
        vec3 p = vec3(.09*t*t+position.x*r, t*1.04, position.z*r);
        p.x -= wave*wave*root*(.14+.13*t);
        p.y += root*(.11*wave+.21*pow(t,4.));
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float tick, crimson;
      varying vec2 bladeUV;
      void main() {
        float a = bladeUV.x*6.2831853, t = bladeUV.y;
        float vein = .5+.5*sin(3.*a+16.*t-tick*.48 + 1.5*sin(9.*t+a+tick*.19));
        float heat = clamp(.98-.55*t-.57*vein,0.,1.);
        vec3 c = mix(vec3(.98,.045,.005),vec3(1.,.43,.014),smoothstep(.12,.58,heat));
        c = mix(c,vec3(1.,.96,.57),smoothstep(.48,.83,heat));
        c=mix(c,mix(vec3(.61,.001,.024),vec3(1.,.055,.008),vein)+vec3(.34,.18,.035)*pow(heat,3.),crimson);
        float tongues = .5+.5*sin(5.*a+24.*t-tick*.69+2.8*vein);
        float tear = smoothstep(-.12,.24,1.-t*(1.18+.32*vein)+.19*tongues);
        float seam = pow(max(0.,1.-abs(tongues-vein)),9.)*t;
        c=mix(vec3(.56,.008,.048),c,.43+.57*tongues);
        gl_FragColor=vec4(mix(c,vec3(1.,.78,.30),seam),(.73+.24*heat)*tear*(1.-smoothstep(.90,1.,t)));
        #include <colorspace_fragment>
      }`,
  });
  const fire = new T.Mesh(geometry,material);
  fire.visible = false;
  fire.position.y = .119;
  fire.frustumCulled = false;
  return fire;
}

// Local +Z follows the shot. The enamel lip on the solid crest sits just
// ahead of this sheet of torn ink. Each fork joins its parent brushstroke.
const sheet=new T.PlaneGeometry(1,1,56,8);
sheet.userData.reusable=true;
function inkMesh(name,geometry,uniforms,vertexShader,fragmentShader) {
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,
    side:T.DoubleSide,forceSinglePass:true,toneMapped:false,
  }));
  mesh.name=name;
  mesh.frustumCulled=false;
  return mesh;
}
export function sayaInk() {
  return inkMesh("SayaInk",sheet,{tick:{value:0}},`
    uniform float tick;
    varying vec2 brush;
    void main(){
      float x=uv.x*2.-1., t=uv.y, width=1.-x*x;
      float gust=sin(x*7.+tick*.21+t*3.);
      vec3 p=vec3(x*1.85, width*(.05+.34*t*gust+.1*sin(4.*t)),
        .68-.84*x*x-t*width*(1.35+.25*gust));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      brush=vec2(x,t);
    }`,`
    uniform float tick;
    varying vec2 brush;
    void main(){
      float x=brush.x, t=brush.y, gust=sin(x*12.-tick*.22);
      float fibres=.5+.5*sin(46.*t+4.*gust+2.*sin(x*21.+tick*.15));
      float spine=.22+.12*gust+.035*sin(x*37.);
      float fork=spine+.32*abs(fract(x*2.+.3)-.5);
      float wisps=exp(-50.*abs(t-spine))+exp(-66.*abs(t-fork));
      float crest=exp(-30.*t), tips=smoothstep(0.,.12,1.-x*x);
      float fade=tips*(1.-smoothstep(.42+.18*fibres,.98,t));
      vec3 dye=mix(vec3(.015,.035,.095),vec3(.17,.50,.76),fibres);
      dye=mix(dye,vec3(.86,.96,1.),clamp(crest+wisps,0.,1.));
      // Only the leading edge carries weight. Break up the ink behind it
      // so the strip of empty air behind the blade reads as a wake.
      gl_FragColor=vec4(dye,fade*min(1.,.09+.24*fibres+.42*wisps+crest));
      #include <colorspace_fragment>
    }`);
}

// Bake several tapering strips into one draw. UV.x measures distance along
// the stroke so the grains move on the combat clock, including during stops.
function strips(lanes,curve) {
  const xyz=[],uv=[],indices=[];
  for(let lane=0;lane<lanes;lane++){
    const first=xyz.length/3;
    for(let i=0;i<=40;i++){
      const t=i/40;
      for(const edge of [0,1]) {
        xyz.push(...curve(t,edge,lane));
        uv.push(t,edge);
      }
      const j=first+i*2;
      if(i) indices.push(j-2,j-1,j,j,j-1,j+1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.userData.reusable=true;
  return g;
}
const wake=strips(5,(t,e,i)=>{
  const span=Math.sin(Math.PI*t), side=i%2 ? -1 : 1;
  return [side*(.11+i*.055+.32*span+.11*Math.sin(6*t+i)),
    (i-2)*.12+.22*t*Math.sin(4*t+i)+e*(.03+.14*span)*(1-t),
    -(.18+2.8*t)*(1-i*.075)];
});
const crescent=strips(3,(t,e,i)=>{
  const angle=-1.32+3.47*t, radius=.54+.47*Math.sin(Math.PI*t)+i*.082;
  const r=radius+e*(.018+.13*Math.sin(Math.PI*t));
  return [.20*Math.sin(angle*1.7),Math.sin(angle)*r,Math.cos(angle)*r];
});
const deathLine=strips(2,(t,e,i)=>{
  const width=(i?.021:.076)*Math.sin(Math.PI*t)**.55;
  return [1.95*(t-.5),1.50*(t-.5)+(e-.5)*width,1.07+.15*Math.sin(t*Math.PI)+i*.009];
});
// Each insect has two pointed forewings and two rounder hindwings, in one draw.
const butterflies=strips(24,(t,e,lane)=>{
  const insect=Math.floor(lane/4), side=lane%2 ? 1 : -1, fore=lane%4<2;
  const spread=.77+.18*Math.sin(insect*2.7), lobe=Math.sin(Math.PI*t)**.65;
  const wing=spread*t*(fore?.30:.22);
  const chord=(fore?.18:.12)*lobe*(e*2-1);
  const sweep=(fore?.19:-.16)*t+chord;
  const bank=.43*Math.sin(insect*2.1), across=side*wing;
  return [Math.sin(insect*2.46)*(.23+insect*.10)+across*Math.cos(bank)-sweep*Math.sin(bank),
    .085*insect+across*Math.sin(bank)+sweep*Math.cos(bank)+.06*t,-insect*.51+sweep*.60];
});
const wingVertex=`
  varying vec2 brush;
  uniform float tick;
  void main(){
    brush=uv;
    vec3 p=position;
    p.z+=uv.x*.12*sin(tick*.55+position.z*2.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const wingFragment=`
  varying vec2 brush;
  uniform float opacity;
  void main(){
    float t=brush.x, v=brush.y;
    float rim=smoothstep(.76,.99,max(t,abs(2.*v-1.)));
    float veins=pow(abs(cos(v*10.+3.*t)),13.);
    vec3 dye=mix(vec3(.48,.13,.94),vec3(.99,.75,1.),t);
    dye=mix(dye,vec3(.095,.03,.29),max(.70*veins,rim));
    gl_FragColor=vec4(dye,opacity);
    #include <colorspace_fragment>
  }`;
const flakes=strips(13,(t,e,i)=>{
  const a=i*2.39996, d=.29+(i%5)*.13+t*.10;
  return [Math.cos(a)*d,(i%4)*.09+.17*Math.sin(a)+e*.024*Math.sin(t*Math.PI),
    Math.sin(a)*d+t*.06];
});
const inkVertex=`
  varying vec2 brush;
  void main(){brush=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const inkFragment=`
  uniform vec3 pigment,light;
  uniform float tick,opacity;
  varying vec2 brush;
  void main(){
    float t=brush.x, e=brush.y;
    float grain=.5+.5*sin(31.*t-1.1*tick+4.*e+2.*sin(t*14.-tick*.21));
    float ridge=smoothstep(.46,.88,e);
    float fade=sin(3.14159*t)*(.35+.65*grain);
    gl_FragColor=vec4(mix(pigment,light,max(ridge,.54*grain)),opacity*fade);
    #include <colorspace_fragment>
  }`;
function actorInk(fx,name,geometry,base,light,tick,alpha) {
  let mesh=fx[name];
  if(!mesh) {
    mesh=inkMesh(name,geometry,{tick:{value:0},opacity:{value:0},
      pigment:{value:new T.Color(base)},light:{value:new T.Color(light)}},inkVertex,inkFragment);
    fx.root.add(mesh); fx[name]=mesh;
  }
  mesh.visible=true;
  mesh.material.uniforms.tick.value=tick;
  mesh.material.uniforms.opacity.value=alpha;
  return mesh;
}
const clamp=t=>Math.max(0,Math.min(1,t));
export function placeRinInk(cur,a) {
  const m=a.move, fx=cur.skillFx, age=a.frame-m.startup_ticks;
  if (m.butterflyThrust && age>=-3 && age<m.active_ticks+7) {
    if (!fx.butterflies) {
      fx.butterflies=inkMesh("ButterflyThrust",butterflies,{tick:{value:0},opacity:{value:1}},wingVertex,wingFragment);
      fx.root.add(fx.butterflies);
    }
    const mesh=fx.butterflies;
    mesh.visible=true;
    mesh.position.y=.66;
    mesh.rotation.y=Math.atan2(a.launchDir.x,a.launchDir.z)-cur.root.rotation.y;
    mesh.scale.setScalar(.45+.65*clamp((age+3)/5));
    mesh.material.uniforms.tick.value=age;
    mesh.material.uniforms.opacity.value=clamp((age+4)/4)*(1-clamp((age-m.active_ticks)/7));
  }
  if(age<0) return;
  const t=clamp(age/m.active_ticks), recovery=age-m.active_ticks;
  if(recovery<0) {
    if(m.variant==="flameRush" || m.move_id==="special_shot") {
      const flame=m.variant==="flameRush";
      fx.wake.visible=false;
      const trail=actorInk(fx,flame?"EmberWake":"SlipRibbons",wake,
        flame?0xcf1f24:0x52689b,flame?0xffd679:0xcefbff,age,1);
      trail.rotation.y=Math.atan2(a.launchDir.x,a.launchDir.z)-cur.root.rotation.y;
      trail.position.y=flame?.83:.69;
      trail.scale.set(1,flame?1:.76,Math.sin(t*Math.PI)*.55+.55);
    }
    if(m.variant==="vaultCut" || m.variant==="reverseIai") {
      const vault=m.variant==="vaultCut";
      fx.wake.visible=false;
      const arc=actorInk(fx,vault?"VaultArc":"ReverseArc",vault?crescent:deathLine,
        vault?0xd87b21:0xd70b36,vault?0xffedac:0xffaebf,age,vault?1:1-t*t);
      arc.position.set(vault?-.15:0,vault?1.18:1.02,vault?.04:0);
      if (vault) {
        arc.rotation.set(1.25-2.4*t,-.27,.17);
        arc.scale.setScalar(1.19*(.75+.25*Math.sin(Math.PI*t)));
      } else {
        arc.rotation.y=Math.atan2(a.launchDir.x,a.launchDir.z)-cur.root.rotation.y;
        arc.scale.setScalar(.64+.62*clamp((age+1)/3));
      }
    }
    return;
  }
  if(m.move_id!=="melee_3" && m.variant!=="vaultCut") return;
  const seatAge=a.frame-sayaSeatFrame(m);
  const tFlick=recovery/Math.max(1,m.recovery_ticks-14);
  if(tFlick>0 && tFlick<1) {
    const scatter=actorInk(fx,"ChiburiEmbers",flakes,0xed632f,0xffe3aa,age,1-tFlick);
    cur.gear[0].group.localToWorld(scatter.position.set(0,.91,0));
    cur.root.worldToLocal(scatter.position);
    scatter.scale.setScalar(.15+1.1*tFlick);
    scatter.position.y-=.18*tFlick*tFlick;
  }
  if(Math.abs(seatAge)<=3) {
    const star=fx.glint, pulse=1-Math.abs(seatAge)/3;
    cur.rig.hips.localToWorld(star.position.set(.165,.124,.157));
    cur.root.worldToLocal(star.position);
    star.material.uniforms.tint.value.setHex(0xffe6ba);
    star.material.uniforms.size.value=.32+.52*pulse;
    star.material.uniforms.strength.value=pulse;
    star.visible=true;
  }
}

// The expanding lip and short branching fissures share one ground decal.
// View retires the instance through the same world-clock path as wave spray.
export function vaultCrater(e,ground) {
  const mesh=inkMesh("VaultCrater",sheet,{offTime:{value:0},lifetime:{value:19}},inkVertex,`
    uniform float offTime,lifetime;
    varying vec2 brush;
    void main(){
      vec2 p=brush*2.-1.;
      float r=length(p), a=atan(p.y,p.x+.00001), t=clamp(offTime/lifetime,0.,1.);
      float lip=.14+.80*(1.-pow(1.-t,3.));
      float scar=abs(sin(a*6.+.8*sin(r*16.+a)))*max(.08,r);
      float split=abs(sin(a*12.+r*6.))*r;
      float cracks=1.-smoothstep(.007,.033,min(scar,split+.014));
      float rim=exp(-44.*abs(r-lip-.014*sin(a*15.)));
      float ink=(1.-smoothstep(lip-.07,lip,r))*cracks;
      float fade=(ink*.85+rim)*(1.-t);
      if(fade<.02) discard;
      gl_FragColor=vec4(mix(vec3(.20,.055,.018),vec3(1.,.62,.12),rim+.3*ink),fade);
      #include <colorspace_fragment>
    }`);
  mesh.position.copy(e.pos); mesh.position.y=ground+.035;
  mesh.rotation.x=-Math.PI/2; mesh.scale.setScalar(4.1);
  return {mesh,releasedAt:e.frame};
}
