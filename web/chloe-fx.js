import * as T from "three";
import { bladeGeometry, shellGeometry } from "./anime-modeling.js";
import { oathGroundImpact } from "./oath-blade.js";

const edge = bladeGeometry(1,.44,.03);
const bevel = shellGeometry([[0,.19,0,.045,.042],[.09,.38,0,.064,.062],
  [.38,.37,0,.055,.070],[.66,.29,0,.048,.055],[.84,.19,0,.035,.039],[1,.03,0,.001,.001]]);
// The wash bows behind the cutting edge and closes at its clipped endpoint.
const wash = shellGeometry([[0,0,0,.12,.04],[.22,-.28,0,.59,.06],
  [.58,-.79,0,.96,.07],[.84,-.66,0,.79,.04],[1,.03,0,.003,.002]]);
for(const shape of [edge,bevel,wash]) shape.userData.reusable=true;

function cleaverLayer(shape,layer,clock,vertical) {
  const material=new T.ShaderMaterial({
    uniforms:{tick:clock,layer:{value:layer},vertical:{value:+vertical}}, vertexColors:true,
    side:T.DoubleSide,forceSinglePass:true,transparent:layer!==0,depthWrite:layer===0,toneMapped:false,
    vertexShader:`
      varying vec3 blade;
      varying float facet;
      void main(){
        blade=position; facet=color.r;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 blade;
      varying float facet;
      uniform float tick,layer,vertical;
      void main(){
        float tooth=abs(fract(blade.y*24.-tick*.055)-.5)*2.;
        float filament=1.-smoothstep(.009,.052,abs(blade.x-.035-.066*tooth));
        float scan=.5+.5*sin(blade.y*127.-tick*.74+blade.x*9.);
        vec3 dye=mix(vec3(.018,.12,.42),vec3(.09,.69,.96),facet*(.46+.54*scan));
        float alpha=1.;
        if(layer<.5) dye+=filament*vec3(.50,.95,1.);
        else if(layer<1.5) { dye=mix(vec3(.21,.83,1.),vec3(.91,1.,1.),tooth); alpha=.94; }
        else { dye=mix(vec3(.10,.21,.84),vec3(.04,.9,1.),scan); alpha=.09+.19*scan*facet; }
        dye=mix(dye,vec3(dye.r,dye.g*1.25+.08,dye.b*.83),vertical);
        gl_FragColor=vec4(dye,alpha);
        #include <colorspace_fragment>
      }`
  });
  return new T.Mesh(shape,material);
}

// Two bright bevels leave the middle open so the steel and hands stay visible.
export function chargedCleaver() {
  const shape=new T.Shape();
  shape.moveTo(0,0); shape.lineTo(-.48,.20); shape.lineTo(-.38,.79);
  shape.lineTo(0,1); shape.lineTo(.48,.65); shape.lineTo(.42,.14); shape.closePath();
  const inner=new T.Path();
  inner.moveTo(0,.09); inner.lineTo(.27,.20); inner.lineTo(.32,.64);
  inner.lineTo(0,.90); inner.lineTo(-.23,.74); inner.lineTo(-.30,.25); inner.closePath();
  shape.holes.push(inner);
  const geometry=new T.ShapeGeometry(shape), vertices=geometry.attributes.position, colors=[];
  const bright=new T.Color(0xc7ffff), dark=new T.Color(0x199ed4);
  for(let i=0;i<vertices.count;i++) colors.push(...(vertices.getX(i)<0 ? dark : bright).toArray());
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  return new T.Mesh(geometry,new T.MeshBasicMaterial({
    vertexColors:true,side:T.DoubleSide,transparent:true,opacity:.92,depthWrite:false,toneMapped:false,
  }));
}

export function horizonBlade(vertical) {
  const group=new T.Group(), clock=group.userData.tick={value:0};
  group.add(cleaverLayer(edge,0,clock,vertical),cleaverLayer(wash,2,clock,vertical),cleaverLayer(bevel,1,clock,vertical));
  if(vertical) addBladeWake(group);
  return group;
}

// Six clipped blade segments define a curved strip. Positions are world space,
// so a moving hilt cannot drag older sections of the wake through cover.
const strip=new T.PlaneGeometry(1,1,5,1);
strip.userData.reusable=true;
export function addBladeWake(group,golden=false) {
  const samples=()=>({value:Array.from({length:6},()=>new T.Vector3())});
  const mat=new T.ShaderMaterial({
    uniforms:{hilt:samples(),tip:samples(),historyScale:{value:1}},defines:golden ? {OATH_WAKE:1} : {},transparent:true,depthWrite:false,
    blending:golden ? T.AdditiveBlending : T.NormalBlending,
    side:T.DoubleSide,forceSinglePass:true,toneMapped:false,
    vertexShader:`
      uniform vec3 hilt[6],tip[6];
      varying vec2 coord;
      void main(){
        coord=uv;
        int i=int(uv.x*5.+.5);
        vec3 p=mix(hilt[i],tip[i],mix(.18,1.,uv.y));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      #ifdef OATH_WAKE
        uniform float historyScale;
      #endif
      varying vec2 coord;
      void main(){
      #ifdef OATH_WAKE
        float r=coord.y,age=min(1.,coord.x*historyScale);
        float rim=exp(-85.*abs(r-.968+.025*age));
        float arc=exp(-64.*abs(r-.81+.075*age*age));
        float hair=exp(-115.*abs(r-.62+.10*age));
        float veil=.19*exp(-7.*abs(r-.88))*(1.-age);
        float lines=rim+.67*arc+.48*hair;
        vec3 color=mix(vec3(1.,.30,.025),vec3(1.,.95,.72),clamp(lines,0.,1.));
        gl_FragColor=vec4(color,(veil+lines)*(1.-smoothstep(.03,1.,age)));
      #else
        float lip=smoothstep(.83,.98,coord.y);
        float ribs=pow(.5+.5*cos(53.*coord.y),12.);
        vec3 color=mix(vec3(.025,.58,.71),vec3(.66,1.,.93),max(lip,ribs*.6));
        gl_FragColor=vec4(color,(1.-coord.x)*(.09+lip*.62+ribs*.19));
      #endif
        #include <colorspace_fragment>
      }`
  });
  const wake=group.userData.wake=new T.Mesh(strip,mat);
  wake.frustumCulled=false;
  group.add(wake);
}
export function placeBladeWake(group,s) {
  const wake=group.userData.wake, samples=s.trail;
  wake.visible=!!samples?.length;
  if(!wake.visible) return;
  const u=wake.material.uniforms;
  u.historyScale.value=5/Math.max(1,samples.length-1);
  for(let i=0;i<6;i++) {
    const point=samples[Math.min(i,samples.length-1)];
    u.hilt.value[i].copy(point.hilt);
    u.tip.value[i].copy(point.tip);
  }
}

// Flat shards fan out from the first floor contact or a confirmed victim.
function sparkFan() {
  const vertices=[];
  for(let i=0;i<18;i++) {
    const angle=i*2.39996, x=Math.sin(angle), z=Math.cos(angle);
    const r=.55+.66*Math.abs(Math.sin(i*5.3)), rise=.16+.64*(i%4)/3;
    vertices.push(.2*x,0,.2*z, r*x,rise,r*z, .75*r*x+.045*z,rise*.68,.75*r*z-.045*x);
  }
  const shape=new T.BufferGeometry();
  shape.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  shape.userData.reusable=true;
  return shape;
}
const sparks=sparkFan();
export function cleaverImpact(e) {
  if(e.type==="cleaverGround" && e.move?.radiantBlade) return oathGroundImpact(e);
  const mesh=new T.Mesh(sparks,new T.ShaderMaterial({
    uniforms:{fade:{value:1},golden:{value:Number(!!e.move?.radiantBlade)}},side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`varying float h;
      void main(){h=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float fade,golden; varying float h;
      void main(){gl_FragColor=vec4(mix(mix(vec3(.11,.98,.79),vec3(1.,.58,.025),golden),vec3(1.,1.,.86),h),fade);
        #include <colorspace_fragment>
      }`
  }));
  mesh.position.copy(e.pos);
  mesh.position.y+=e.type==="hit" ? .95 : .025;
  return {mesh,chloeSpark:true,born:e.frame,impactRadius:e.type==="cleaverGround" ? e.move?.bladeRadius : undefined};
}
export function placeCleaverImpact(f,frame) {
  if(f.oathGroundTime) {
    f.oathGroundTime.value=T.MathUtils.clamp((frame-f.born)/30,0,1);
    return f.oathGroundTime.value<1;
  }
  const t=Math.max(0,(frame-f.born)/14);
  if(t>=1) return false;
  const spread=f.impactRadius ? f.impactRadius*(.23+.77*t) : .35+2*t;
  f.mesh.scale.set(spread,.35+2*t,spread);
  f.mesh.material.uniforms.fade.value=1-t;
  return true;
}
