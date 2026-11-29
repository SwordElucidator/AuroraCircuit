// The grip is the origin. Y runs to the tip and Z spans the broad face.
import {AdditiveBlending,BufferGeometry,DoubleSide,Float32BufferAttribute,Mesh,ShaderMaterial} from "three";

function geometry(positions,uv,indices) {
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(positions,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.userData.reusable=true;
  return g;
}

const bladeProfile=[[0,.045,.05],[.025,.075,.09],[.048,.40,.20],[.087,.32,.17],
  [.115,.36,.175],[.63,.275,.145],[.78,.21,.12],[1,0,0]];

function forgedBlade() {
  const positions=[],uv=[],indices=[];
  // Side-by-side facets meet at a sharp keel. The quillons use the same facets,
  // turned across the blade and swept forwards to leave an open fork at each end.
  function loft(rows,part,wing=0,offset=0) {
    for(const face of [-1,1]) {
      const base=positions.length/3;
      for(const [i,[axis,center,width,depth]] of rows.entries()) {
        for(const [u,h] of [[-1,0],[-.74,.42],[0,1],[.74,.42],[1,0]]) {
          const x=face*(depth*h+offset);
          if(wing) positions.push(x,.42*center+.50*u*width,.67*wing*axis);
          else positions.push(x,axis,center+u*width);
          uv.push(u,part);
        }
        const j=base+i*5;
        if(i) for(let k=j;k<j+4;k++) indices.push(k-5,k,k-4,k,k+1,k-4);
      }
    }
  }
  loft(bladeProfile.map(([y,w,d])=>[y,0,w,d]),0);
  for(const side of [-1,1]) {
    loft([[.035,.074,.026,.19],[.26,.061,.021,.16],[.45,.076,.016,.14],
      [.65,.108,.012,.10],[.89,.142,0,0]],1,side);
    loft([[.30,.069,.012,.12],[.45,.065,.010,.11],[.64,.073,.008,.07],[.79,.096,0,0]],1,side);
  }
  loft([[.015,0,0,0],[.033,0,.090,.055],[.058,0,0,0]],2,0,.165);
  return geometry(positions,uv,indices);
}

function edgeWidth(y) {
  const end=bladeProfile.findIndex(row=>row[0]>=y-1e-7);
  const [lo,a]=bladeProfile[end-1],[hi,b]=bladeProfile[end];
  return a+(b-a)*(y-lo)/(hi-lo);
}

function edgeRays() {
  const positions=[],uv=[],indices=[];
  for(const side of [-1,1]) for(const outer of [false,true]) {
    const base=positions.length/3,steps=32;
    for(let i=0;i<=steps;i++) {
      const t=i/steps,y=(outer ? .15 : .092)+(outer ? .69 : .908)*t;
      const edge=edgeWidth(y);
      const bow=Math.sin(Math.PI*t),gap=(outer ? .31 : .018)*bow*(1.4-.7*t);
      const width=(outer ? .043 : .22)*bow*(1.35-.6*t);
      for(const u of [0,1]) {
        positions.push(0,y,side*(edge+gap+width*u));
        uv.push(u,t);
      }
      const j=base+2*i;
      if(i) indices.push(j-2,j,j-1,j,j+1,j-1);
    }
  }
  return geometry(positions,uv,indices);
}

function bladeMotes() {
  const positions=[],uv=[],indices=[],sparks=[];
  function sprite(x,y,z,size,phase) {
    const base=positions.length/3;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      positions.push(x,y,z);uv.push(u,v);sparks.push(size,phase);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  // The largest glints catch the cut edges, the quillons and the point.
  sprite(0,.059,-.59,.064,.04);
  sprite(0,.059,.59,.076,.19);
  for(const [i,y] of [.14,.27,.43,.57,.72,.86].entries())
    sprite(.018,y,(i%2 ? -1 : 1)*edgeWidth(y),i%3 ? .067 : .085,.03*(i%3));
  sprite(0,1,0,.125,0);
  for(let i=0;i<17;i++) sprite(Math.cos(i*2.4),0,Math.sin(i*2.4),0,(i*.618034)%1);
  const g=geometry(positions,uv,indices);
  g.setAttribute("spark",new Float32BufferAttribute(sparks,2));
  return g;
}
const steel=forgedBlade(),rays=edgeRays(),dust=bladeMotes();
const vertexShader=`
  varying vec2 cut;varying float along,eyeDepth;
  void main(){vec4 eye=modelViewMatrix*vec4(position,1.);cut=uv;along=position.y;
    eyeDepth=-eye.z;gl_Position=projectionMatrix*eye;}
`;
export function radiantSteel() {
  const tick={value:0};
  const blade=new Mesh(steel,new ShaderMaterial({
    uniforms:{tick},side:DoubleSide,transparent:true,forceSinglePass:true,toneMapped:false,vertexShader,
    fragmentShader:`
      uniform float tick;varying vec2 cut;varying float along,eyeDepth;
      void main(){
        float r=abs(cut.x);
        vec3 amber=vec3(.30,.084,.004),gold=vec3(1.,.55,.026),ivory=vec3(1.,.97,.72);
        float sweep=abs(fract(along*1.02-tick*.043+.35+.10*cut.x+.5)-.5);
        float polish=1.-smoothstep(.015,.15,sweep);
        float light=smoothstep(-.035,.035,cut.x);
        vec3 color;
        if(cut.y<.5){
          vec3 face=mix(vec3(.77,.32,.012),vec3(1.,.74,.15),light);
          face=mix(face,ivory,polish*(.47+.33*light));
          face=mix(face,mix(gold,ivory,.43+.50*light),smoothstep(.70,.75,r));
          color=mix(mix(amber,gold,.25+.45*light),face,smoothstep(.18,.24,r));
          float inlay=1.-smoothstep(.012,.048,abs(r-.245));
          float chevron=abs(fract(along*12.5-.43*r)-.5);
          inlay=max(inlay,(1.-smoothstep(.012,.052,chevron))*(1.-smoothstep(.11,.18,r)));
          color=mix(color,mix(gold,ivory,.64),inlay);
          color=mix(color,ivory,smoothstep(.92,.985,r));
          color=mix(color,ivory,(1.-smoothstep(.009,.040,sweep))*(.52+.40*r));
        }else if(cut.y<1.5){
          color=mix(vec3(.22,.063,.012),gold,.18+.68*light);
          color=mix(color,ivory,max(1.-smoothstep(.06,.19,r),smoothstep(.79,.98,r)));
        }else color=mix(amber,ivory,.14+.44*light+.23*(1.-r)+.18*polish);
        // In a close chase view let the lock show through the projected guard.
        float clear=mix(.19+.30*smoothstep(.78,1.,r),1.,smoothstep(3.,10.,eyeDepth));
        gl_FragColor=vec4(color,clear);
        #include <colorspace_fragment>
      }`
  }));
  blade.add(new Mesh(rays,new ShaderMaterial({
    uniforms:{tick},vertexShader,transparent:true,blending:AdditiveBlending,depthWrite:false,
    side:DoubleSide,forceSinglePass:true,toneMapped:false,
    fragmentShader:`
      uniform float tick;varying vec2 cut;
      void main(){float u=cut.x,t=cut.y;
        float filament=exp(-18.*abs(u-.11-.045*sin(17.*t-tick*.15)));
        float pulse=.78+.22*sin(27.*t-tick*.29);
        float glow=(.63*pow(1.-u,2.)+filament*.78)*pulse*smoothstep(0.,.09,t);
        gl_FragColor=vec4(mix(vec3(1.,.48,.018),vec3(1.,.93,.55),filament),glow);
        #include <colorspace_fragment>
      }`
  })));
  const motes=new Mesh(dust,new ShaderMaterial({
    uniforms:{tick},transparent:true,blending:AdditiveBlending,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec2 spark;uniform float tick;varying vec2 point;varying float gleam;
      void main(){
        point=uv;
        float seed=spark.y,span=length(modelMatrix[1].xyz);
        vec3 p=position;
        float size;
        if(spark.x>0.){
          // The flash travels with the polish band, including through hitstop.
          float beat=.5+.5*cos(6.28318*(tick*.043-p.y*1.02-.35-seed));
          gleam=beat*beat*beat*beat;
          size=spark.x*(.24+.76*gleam);
          p.x*=sign(modelViewMatrix[0].z);
        }else{
          float t=fract(seed+tick*.020),radius=(.36+.83*(1.-t))*(.7+.4*seed);
          p=vec3(.43*p.x*radius,.04+.94*t,p.z*radius);
          gleam=sin(3.14159*t)*(.5+.5*cos(23.*seed+tick*.22));
          size=.005+.024*gleam;
        }
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float angle=.18+.60*sin(13.*seed+5.*p.y);
        vec2 corner=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(uv*vec2(.85,1.12));
        eye.xy+=corner*min(span*size,max(.01,-eye.z)*.15/projectionMatrix[1][1]);
        eye.z+=min(.03,span*.001);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 point;varying float gleam;
      void main(){
        vec2 p=abs(point);
        float ray=max(0.,1.-max(p.x,p.y)-min(p.x,p.y)*(5.+18.*max(p.x,p.y)));
        float diagonal=exp(-24.*abs(p.x-p.y))*(1.-smoothstep(.03,.36,p.x+p.y));
        float core=exp(-9.*length(p)),halo=exp(-5.*dot(p,p));
        float shine=min(1.,1.6*ray+.46*diagonal+core);
        gl_FragColor=vec4(mix(vec3(1.,.47,.014),vec3(1.,.98,.82),shine),
                          gleam*(shine+.31*halo)*(1.-smoothstep(.85,1.,length(p))));
        #include <colorspace_fragment>
      }`
  }));
  motes.frustumCulled=false;
  blade.add(motes);
  return blade;
}

// Local Z runs from the wielder's feet to the first ground contact. The floor
// fracture and the airborne slivers use the same clipped endpoints.
const seam=geometry([-1,0,0,1,0,0,-1,0,1,1,0,1],[0,0,1,0,0,1,1,1],[0,1,2,2,1,3]);
function cinders() {
  const positions=[],uv=[],indices=[];
  for(let i=0;i<38;i++) {
    const side=i%2 ? 1 : -1,lane=(i+.5)/38,seed=(i*.618034)%1;
    const base=positions.length/3;
    for(const [width,tip] of [[-1,0],[1,0],[0,1]]) {
      positions.push(side,lane,seed);uv.push(width,tip);
    }
    indices.push(base,base+1,base+2);
  }
  return geometry(positions,uv,indices);
}
const embers=cinders();
export function oathGroundImpact(e) {
  const dx=e.pos.x-e.a.pos.x,dz=e.pos.z-e.a.pos.z;
  const span=Math.hypot(dx,dz),breadth=e.move.bladeRadius,time={value:0};
  const field=new Mesh(seam,new ShaderMaterial({
    uniforms:{time},transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,toneMapped:false,
    vertexShader:`varying vec2 field;void main(){field=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform float time;varying vec2 field;
      float hash(float x){return fract(sin(x*41.7+2.24)*713.37);}
      float seamAt(float z){
        float k=z*16.;return mix(hash(floor(k)),hash(floor(k)+1.),fract(k))-.5;
      }
      void main(){
        float z=field.y,x=field.x*2.-1.,p=clamp(time*3.-(1.-z)*.5,0.,1.);
        float axis=seamAt(z)*.075, d=abs(x-axis);
        float cell=z*9.,arm=fract(cell),fork=sign(hash(floor(cell)+7.)-.5);
        float branch=abs(x-axis-fork*arm*(.17+.46*hash(floor(cell))));
        float veins=exp(-100.*branch)*(1.-arm)*smoothstep(0.,.12,arm);
        float core=exp(-135.*d),edge=exp(-28.*d);
        float halo=exp(-7.*d)*.38;
        float fade=(1.-smoothstep(.25,1.,time))*smoothstep(0.,.18,p)
                   *smoothstep(0.,.06,z)*(1.-smoothstep(.96,1.,z));
        float hot=max(core*1.2,veins*.69)*(1.-time);
        vec3 color=mix(vec3(.75,.094,.01),vec3(1.,.51,.045),edge);
        color=mix(color,vec3(1.,.98,.78),clamp(hot,0.,1.));
        gl_FragColor=vec4(color,fade*min(1.,core+edge+halo+veins));
        #include <colorspace_fragment>
      }`
  }));
  field.position.set(e.a.pos.x,e.pos.y+.055,e.a.pos.z);
  field.rotation.y=Math.atan2(dx,dz);
  field.scale.set(breadth,1,Math.max(.05,span));
  const shards=new Mesh(embers,new ShaderMaterial({
    uniforms:{time},transparent:true,blending:AdditiveBlending,depthWrite:false,
    side:DoubleSide,forceSinglePass:true,toneMapped:false,
    vertexShader:`
      uniform float time;varying float heat;
      void main(){
        float side=position.x,z=position.y,seed=position.z;
        float t=clamp((time-.17*(1.-z))*(1.45+.5*seed),0.,1.);
        float plume=sin(3.14159*t),width=.006+.016*seed;
        float x=side*(.015+t*(.14+.52*seed)+uv.y*.14*plume)+uv.x*width*plume;
        float y=plume*(.14+.86*z)*((.35+seed*1.3)+uv.y*(.8+3.9*seed));
        heat=plume*(.24+.64*uv.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(x,y,z+.02*t,1.);
      }`,
    fragmentShader:`
      varying float heat;
      void main(){gl_FragColor=vec4(mix(vec3(1.,.30,.015),vec3(1.,.98,.76),heat),min(1.,2.8*heat));
        #include <colorspace_fragment>
      }`
  }));
  // Both meshes are displaced in the shader. Cull against the whole strip.
  field.frustumCulled=false;shards.frustumCulled=false;
  field.add(shards);
  return {mesh:field,chloeSpark:true,born:e.frame,oathGroundTime:time};
}
