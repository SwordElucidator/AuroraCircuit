// Each polygon carries its own flight vector. Both seats borrow the same
// vertex buffers while each live effect owns its clock and material.
import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { frostSprinting } from "./locomotion.js";
import { bindCrystalSky, crystalSky } from "./ice-crystal.js";

export const kunaiEngraving = `
  float facet=abs(fract(strip.x*5.+strip.y*.8)-.5);
  float glint=1.-smoothstep(.012,.068,abs(strip.y-.68-.30*facet));
  body=mix(body,dye.rgb,.38)+core*.65*glint;
  edge=smoothstep(.86,.975,strip.y);
`;

const shapes=new Map(), tau=2*Math.PI;
const pale=0xd5fcff, blue=0x639bde, indigo=0x545ab6, white=0xf1ffff;
const polar=(angle,r,z=0)=>[Math.cos(angle)*r,Math.sin(angle)*r,z];

function geometry(kind) {
  if (shapes.has(kind)) return shapes.get(kind);
  const positions=[], colors=[], flights=[], delays=[], tint=new Color();
  function triangle(a,b,c,color,flight,delay=0) {
    positions.push(...a,...b,...c);
    tint.set(color);
    for (let i=0;i<3;i++) {
      colors.push(tint.r,tint.g,tint.b);
      flights.push(...flight);
      delays.push(delay);
    }
  }
  function sliver(a,b,width,color,flight,delay=0) {
    const dx=b[0]-a[0], dy=b[1]-a[1], length=Math.hypot(dx,dy);
    const mid=a.map((n,i)=>n*.45+b[i]*.55);
    const ex=-dy*width/length, ey=dx*width/length;
    const left=[mid[0]+ex,mid[1]+ey,mid[2]], right=[mid[0]-ex,mid[1]-ey,mid[2]];
    triangle(a,b,left,color,flight,delay);
    triangle(a,right,b,white,flight,delay);
  }
  if (kind==="mirror" || kind==="snowflake") {
    for (let i=0;i<6;i++) {
      const angle=tau*i/6+Math.PI/6, next=angle+tau/6, radius=1.04;
      const flight=polar((angle+next)/2,.87,i%2 ? .36 : -.25);
      if (kind==="mirror") {
        const a=polar(angle,radius), b=polar(next,radius), seam=polar(angle+.69,.57,.14);
        const innerA=polar(angle,.50,.08), innerB=polar(next,.50,.08);
        triangle(innerA,a,seam,i%2 ? blue : indigo,flight);
        triangle(a,b,seam,i%2 ? pale : blue,flight);
        triangle(seam,b,innerB,i%2 ? indigo : blue,flight);
        triangle(innerA,seam,innerB,blue,flight);
        sliver(innerA,innerB,.016,pale,flight);
        sliver(a,b,.026,white,flight);
      } else {
        sliver(polar(angle,.08,.18),polar(angle,1.42,.18),.031,pale,flight);
        for (const sign of [-1,1]) {
          const stem=polar(angle,.72,.19), tip=polar(angle+sign*.27,1.09,.19);
          sliver(stem,tip,.022,pale,flight);
        }
      }
    }
  } else if (kind==="blossom") {
    for (let i=0;i<5;i++) {
      const axis=tau*i/5+Math.PI/2, flight=polar(axis,.66,.24);
      const root=polar(axis,.05), fold=polar(axis,.79,.18);
      for (const side of [-1,1]) {
        const hip=polar(axis+side*.46,.72), lip=polar(axis+side*.20,1.30,.14);
        const notch=polar(axis,1.13,.19);
        triangle(root,hip,fold,side<0 ? 0xb6abed : 0xf5cceb,flight);
        triangle(hip,lip,fold,side<0 ? 0xe4c5f7 : 0xffe5f4,flight);
        triangle(fold,lip,notch,pale,flight);
        sliver(hip,lip,.015,white,flight);
      }
    }
  } else if (kind==="cuts") {
    for (const [i,angle] of [.70,-.74,.12].entries()) {
      const width=i===2 ? .063 : .095, half=i===2 ? 1.52 : 1.32;
      sliver(polar(angle,-half,i*.05),polar(angle,half,i*.05),width,
        i===1 ? 0x9eabff : 0x90efff,[0,0,0],i*.16);
    }
  } else {
    const wake=kind==="wake", count=wake ? 6 : 17;
    for (let i=0;i<count;i++) {
      const angle=i*2.39996, r=wake ? .18+i*.025 : .21+(i%3)*.11;
      const x=r*Math.cos(angle), z=r*Math.sin(angle);
      const length=(wake ? .28 : .68)*(1+(i%4)*.14), w=length*.17;
      const root=[x,.02,z], tip=[x+length*.65*Math.cos(angle),length,z+length*.65*Math.sin(angle)];
      const ridge=[x+w,length*.30,z+w], left=[x-w,length*.25,z], far=[x,length*.38,z-w];
      const flight=[x*(wake ? .7 : 2.3),wake ? .06 : .25+i%3*.12,z*(wake ? .7 : 2.3)];
      triangle(root,left,ridge,indigo,flight);
      triangle(left,tip,ridge,pale,flight);
      triangle(ridge,tip,far,blue,flight);
      triangle(root,ridge,far,blue,flight);
    }
  }
  const g=new BufferGeometry();
  for (const [key,values,n] of [["position",positions,3],["color",colors,3],["flight",flights,3],["delay",delays,1]])
    g.setAttribute(key,new Float32BufferAttribute(values,n));
  if (["blossom","shatter","wake"].includes(kind)) g.computeVertexNormals();
  g.userData.reusable=true;
  shapes.set(kind,g);
  return g;
}

function layer(parent,kind,name,glazed=false) {
  const cut=kind==="cuts";
  const material=new ShaderMaterial({
    side:DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,vertexColors:true,
    defines:glazed ? {GLAZED_ICE:1} : {},
    uniforms:{progress:{value:0},cut:{value:cut ? 1 : 0},opacity:{value:kind==="mirror" ? .71 : .96},
      ...(glazed && {skyMap:{value:null},skyYaw:{value:0},hasSky:{value:0}})},
    vertexShader:`
      attribute vec3 flight;
      attribute float delay;
      uniform float progress,cut;
      varying vec3 pigment;
      varying float alpha;
      #ifdef GLAZED_ICE
        varying vec3 facing,normalEye;
      #endif
      void main(){
        float age=progress-delay;
        float split=smoothstep(.10,1.,age);
        vec3 p=position*mix(.84,1.,smoothstep(0.,.14,age))+flight*split;
        p.y-=dot(flight,flight)*split*split*.24;
        p.xy*=mix(1.,smoothstep(-.03,.09,age),cut);
        alpha=mix(1.-smoothstep(.36,1.,age),step(0.,age)*(1.-smoothstep(.14,.54,age)),cut);
        pigment=color;
        // Face the cut marks toward each seat while retaining world size,
        // perspective and depth testing at the point of actual contact.
        vec4 eye=modelViewMatrix*vec4(p,1.);
        #ifdef GLAZED_ICE
          facing=-eye.xyz;normalEye=normalMatrix*normal;
        #endif
        if(cut>.5) eye=modelViewMatrix*vec4(0.,0.,0.,1.)+vec4(p,0.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float opacity;
      varying vec3 pigment;
      varying float alpha;
      #ifdef GLAZED_ICE
        #include <common>
        ${crystalSky}
        varying vec3 facing,normalEye;
      #endif
      void main(){
        gl_FragColor=vec4(pigment,opacity*alpha);
        #ifdef GLAZED_ICE
          vec3 e=normalize(facing),n=normalize(normalEye);
          if(dot(e,n)<0.) n=-n;
          float rim=pow(1.-max(0.,dot(e,n)),2.);
          vec3 env=sky(reflect(-e,n));
          gl_FragColor=vec4(pigment*(.58+.48*rim)+env*.36+rim*vec3(.39,.57,.67),
            alpha*(.52+.40*rim));
        #endif
        #include <colorspace_fragment>
      }`,
  });
  if(glazed) material.onBeforeRender=(_renderer,scene)=>bindCrystalSky(material,scene);
  const mesh=new Mesh(geometry(kind),material);
  mesh.name=name;
  mesh.frustumCulled=false;
  mesh.renderOrder=3;
  parent.add(mesh);
  return mesh;
}
function mirror(parent) {
  const plate=layer(parent,"mirror","prism");
  layer(plate,"snowflake","snowflake");
  return plate;
}

const frostSheet=new PlaneGeometry(2,2);
frostSheet.userData.reusable=true;
// Concentric scimitar blades rotate around the storm's flight axis; the
// central opening and the staggered depth keep its direction readable.
function snowWheel() {
  if (shapes.has("wheel")) return shapes.get("wheel");
  const xyz=[],uv=[],indices=[];
  for(let blade=0;blade<15;blade++) {
    const base=xyz.length/3,ring=Math.floor(blade/5);
    for(let i=0;i<=32;i++) {
      const t=i/32, angle=blade*tau/5+ring*.56+t*(1.05+.20*ring);
      const width=.12*Math.sin(Math.PI*t)**.7;
      // Raised ridge and narrow cutting bevels reflect different parts of the sky.
      for(const [edge,relief] of [[-1,0],[-.77,.29],[.18,.67],[.83,.24],[1,0]]) {
        const r=.52+.20*ring+.13*Math.sin(t*Math.PI)+edge*width;
        xyz.push(Math.cos(angle)*r,Math.sin(angle)*r,(ring-1)*.38+.31*t+width*(edge*.35+relief));
        uv.push(t,(edge+1)/2);
      }
      const k=base+i*5;
      if(i) for(let j=k;j<k+4;j++) indices.push(j-5,j-4,j,j,j-4,j+1);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  const beveled=g.toNonIndexed();
  beveled.computeVertexNormals();beveled.userData.reusable=true;shapes.set("wheel",beveled);
  return beveled;
}
function frostGlass(stream=false) {
  const material=new ShaderMaterial({defines:stream ? {FROST_STREAM:1} : {},side:DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{skyMap:{value:null},skyYaw:{value:0},hasSky:{value:0},tick:{value:0},opacity:{value:1}},
    vertexShader:`varying vec2 v;varying vec3 eye,nView;
      void main(){v=uv;vec4 pos=modelViewMatrix*vec4(position,1.);
        eye=-pos.xyz;nView=normalMatrix*normal;gl_Position=projectionMatrix*pos;}`,
    fragmentShader:`
      #include <common>
      ${crystalSky}
      uniform float tick,opacity;
      varying vec2 v;varying vec3 eye,nView;
      void main(){
        vec3 e=normalize(eye),n=normalize(nView);
        float edge,caustic,mask=1.,facet=.5;
        #ifdef FROST_STREAM
          vec2 p=2.*v-1.;
          float r=length(p);
          mask=1.-smoothstep(.80,1.,r);
          if(mask<.005) discard;
          vec2 tile=vec2(3.8*p.x+1.7*p.y,4.4*p.y+tick*.036);
          vec2 q=fract(tile);float diagonal=q.x+q.y-1.;
          float cut=min(min(min(q.x,1.-q.x),min(q.y,1.-q.y)),.70*abs(diagonal));
          facet=fract(sin(dot(floor(tile),vec2(17.2,51.7))+step(0.,diagonal)*3.8)*127.5);
          float wave=14.*r+3.*p.y-tick*.21+.65*sin(5.*p.x-tick*.08);
          vec2 grad=(p/max(r,.04))*cos(wave)*.32+vec2(.12*cos(9.*p.y-tick*.1),.15*cos(7.*p.x+wave*.36));
          grad+=vec2(facet-.5,.5-fract(facet*7.))*.48;
          n=normalize(n+(viewMatrix*vec4(grad.x,0.,grad.y,0.)).xyz);
          float fracture=exp(-55.*cut)*(.24+.61*facet);
          edge=max(fracture,exp(-21.*abs(r-.78-.025*sin(13.*p.y-tick*.16))));
          caustic=pow(.5+.5*cos(wave),10.)*(.30+.54*facet);
        #else
          edge=max(1.-smoothstep(0.,.11,min(v.y,1.-v.y)),exp(-37.*abs(v.y-.59)));
          facet=smoothstep(.13,.17,v.y)*(1.-smoothstep(.58,.61,v.y));
          caustic=pow(.5+.5*cos(10.*v.x+4.*v.y-tick*.13),13.)*(.26+.74*edge);
        #endif
        if(dot(n,e)<0.) n=-n;
        vec3 reflected=sky(reflect(-e,n)), transmitted=sky(refract(-e,n,1./1.31));
        float fresnel=pow(1.-clamp(dot(n,e),0.,1.),3.);
        vec3 key=normalize((viewMatrix*vec4(.34,.86,-.38,0.)).xyz);
        float glint=pow(max(0.,dot(n,normalize(key+e))),43.);
        vec3 ice=mix(transmitted*vec3(.49,.83,1.),reflected,.25+.69*fresnel);
        ice+=mix(vec3(.025,.11,.29),vec3(.14,.51,.71),facet)+(.55+.65*fresnel)*edge*vec3(.52,.92,1.);
        ice+=caustic*vec3(.62,.94,1.)+glint*vec3(1.,.96,.89);
        float alpha=(.26+.18*facet+.25*fresnel+.40*edge+.38*caustic+.35*glint)*mask*opacity;
        gl_FragColor=vec4(ice,clamp(alpha,0.,.95));
      #include <colorspace_fragment>
    }`});
  material.onBeforeRender=(_renderer,scene)=>bindCrystalSky(material,scene);
  return material;
}

// Small camera-facing glints stay attached to individual facets as they turn.
function frostGlints(stream,uniforms) {
  const key=stream ? "streamGlints" : "wheelGlints";
  if(!shapes.has(key)) {
    const xyz=[],uv=[],indices=[],count=stream ? 13 : 18;
    for(let i=0;i<count;i++) {
      const angle=i*2.39996,r=.57+.38*(i%5)/4;
      const blade=i%15,ring=Math.floor(blade/5),t=.22+.58*((i*7)%11)/10;
      const bearing=blade*tau/5+ring*.56+t*(1.05+.20*ring);
      const ridge=.52+.20*ring+.13*Math.sin(Math.PI*t);
      const pos=stream ? [Math.cos(angle)*r*.75,.07+(i%4)*.035,-.55+1.43*r*Math.sin(angle)]
        : [Math.cos(bearing)*ridge,Math.sin(bearing)*ridge,(ring-1)*.38+.31*t+.045];
      for(const corner of [[-1,-1],[1,-1],[1,1],[-1,1]]) {xyz.push(...pos);uv.push(...corner);}
      const j=i*4;indices.push(j,j+1,j+2,j,j+2,j+3);
    }
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(xyz,3));g.setAttribute("uv",new Float32BufferAttribute(uv,2));
    g.setIndex(indices);g.userData.reusable=true;shapes.set(key,g);
  }
  const mat=new ShaderMaterial({uniforms,blending:AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`uniform float tick;varying vec2 point;varying float flash;
      void main(){point=uv;float seed=dot(position,vec3(7.3,4.7,9.2));
        flash=pow(.5+.5*cos(seed*3.+tick*.105),6.);
        vec4 center=modelViewMatrix*vec4(position,1.);
        center.xy+=uv*(.045+.145*flash)*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*center;}`,
    fragmentShader:`uniform float opacity;varying vec2 point;varying float flash;
      void main(){vec2 p=abs(point);float ray=exp(-18.*min(p.x,p.y))*(1.-smoothstep(.05,1.,max(p.x,p.y)));
        float core=exp(-11.*length(p));gl_FragColor=vec4(mix(vec3(.34,.84,1.),vec3(1.),core+ray*.68),opacity*flash*(ray+core));
        #include <colorspace_fragment>
      }`});
  const glints=new Mesh(shapes.get(key),mat);
  glints.renderOrder=5;
  return glints;
}
export function frostWheelArt() {
  const mesh=new Mesh(snowWheel(),frostGlass());
  mesh.add(frostGlints(false,mesh.material.uniforms));
  return mesh;
}
export function frostSprintDepth(a) {
  if (a.move || a.dead || a.down || a.stun) return 0;
  if (frostSprinting(a)) return Math.min(1,a.motionFrame/4);
  return a.ground && a.mobility==="coast" ? Math.max(0,1-a.motionFrame/5) : 0;
}
export function placeFrostStream(cur,a,depth) {
  if (!depth) {if(cur.frostStream) cur.frostStream.visible=false; return;}
  if(!cur.frostStream) {
    const mat=frostGlass(true);
    const root=new Group(), surface=new Mesh(frostSheet,mat);
    surface.rotation.x=-Math.PI/2;surface.position.z=-.59;surface.scale.set(.80,1.60,1);
    root.add(surface,frostGlints(true,mat.uniforms));cur.scene?.adoptGeometry?.(root);
    cur.root.add(root);cur.frostStream=root;
  }
  const stream=cur.frostStream;
  stream.visible=true;stream.position.y=.065;
  stream.rotation.y=Math.atan2(a.vel.x,a.vel.z)-cur.root.rotation.y;
  const u=stream.children[0].material.uniforms;
  u.tick.value=a.time;u.opacity.value=depth;
}

export function yukinoBurst(e) {
  const m=e.move;
  if ((e.attacker ?? e.a)?.def?.character_id!=="pyro_f" || (!m && e.type!=="frostSprintWake")) return null;
  let mesh, ticks=20;
  if (e.type==="frostSprintWake") {
    mesh=new Group();mesh.position.copy(e.pos);mesh.position.y+=.035;
    layer(mesh,"wake","Frost stream spray",true).scale.set(1.3,.72,1.3);ticks=16;
  } else if (e.type==="frostBloom") {
    mesh=new Group();mesh.position.copy(e.pos);
    const petals=layer(mesh,"blossom","Terminal snow blossom",true);
    petals.rotation.set(-Math.PI*.29,Math.atan2(e.dir.x,e.dir.z),0,"YXZ");
    petals.scale.setScalar(e.radius/1.30);
    const flake=layer(mesh,"snowflake","Frost crown");
    flake.rotation.x=-Math.PI/2;flake.scale.setScalar(e.radius/1.42);
    layer(mesh,"shatter","Petal spray",true).scale.setScalar(1.20);ticks=24;
  } else if (e.type==="warp" && m.travel?.directionalBlink && e.end) {
    mesh=new Group(); mesh.name="FrostMirrorPortals";
    mesh.position.copy(e.end); mesh.position.y++;
    const entry=mirror(mesh), exit=mirror(mesh);
    entry.position.subVectors(e.pos,e.end);
    const angle=Math.atan2(e.end.x-e.pos.x,e.end.z-e.pos.z);
    entry.rotation.set(.12,angle,-.20); exit.rotation.set(-.12,angle,.24);
    ticks=24;
  } else if (e.type==="hit" && e.delivery==="contact" && m.travel?.directionalBlink) {
    mesh=new Group(); mesh.name="IaidoTripleCut";
    mesh.position.copy(e.pos); mesh.position.y++;
    layer(mesh,"cuts","iaido"); ticks=18;
  } else if (e.type==="fire" && m.variant==="frostFanVault" && e.index===0) {
    mesh=new Group(); mesh.name="VaultMirror";
    mesh.position.copy(e.pos);
    mesh.rotation.y=Math.atan2(e.a.face.x,e.a.face.z);
    mirror(mesh).rotation.set(-1.03,.1,.18);
  } else if (e.type==="frostWake" && m.variant==="frostSlideCut") {
    mesh=new Group(); mesh.name="SlideIceWake";
    mesh.position.copy(e.pos); mesh.rotation.y=Math.atan2(e.a.face.x,e.a.face.z);
    layer(mesh,"wake","skateShards"); ticks=18;
  } else if (e.type==="hit" && e.shatter && m.meleeBranch==="finish") {
    mesh=new Group(); mesh.name="FrozenDiveShatter";
    mesh.position.copy(e.pos);
    const shards=layer(mesh,"shatter","diamonds");
    shards.scale.setScalar(1.55); ticks=27;
  } else return null;
  return {mesh,yukino:true,born:e.frame,ticks};
}

export function placeYukinoBurst(f,frame) {
  const t=Math.max(0,(frame-f.born)/f.ticks);
  if (t>=1) return false;
  f.mesh.traverse(n=>{ if (n.isMesh) n.material.uniforms.progress.value=t; });
  return true;
}
