// The cutting bevel and burning spine share measured blade sections. The last
// few centimetres are bare steel, so the point survives both portrait and chase views.
import {BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshPhongMaterial,
  ShaderMaterial, MathUtils} from "three";

const sections=[
  // height, sweep, half width, ridge depth, measured from the grip in metres
  [.095,0,.061,.014], [.24,.003,.079,.019], [.77,.016,.075,.018],
  [1.34,.052,.068,.016], [1.86,.102,.057,.013], [2.06,.135,.047,.010], [2.275,.182,0,0],
];

function forgedBlade(uniforms) {
  const p=[],colors=[],uv=[];
  const planes=[[-1,0],[-.79,.64],[-.39,1],[.42,.74],[.84,.34],[1,0]];
  const facets=[0x515966,0x526071,0x788b9c,0xb3c4ce,0xebf1f2].map(h=>new Color(h));
  function corner(section,edge,face) {
    const [y,x,w,d]=section, [offset,z]=planes[edge];
    return [x+w*offset,y,face*d*z,offset];
  }
  for (let j=1;j<sections.length;j++) for(const face of [-1,1]) for(let k=0;k<5;k++) {
    const a=corner(sections[j-1],k,face),b=corner(sections[j-1],k+1,face);
    const c=corner(sections[j],k,face),d=corner(sections[j],k+1,face);
    // Make the tip a single cutting plane on each bevel.
    const last=j===sections.length-1;
    const vertices=face>0 ? (last?[a,b,c]:[a,b,c,b,d,c]) : (last?[a,c,b]:[a,c,b,b,c,d]);
    for(const [x,y,z,offset] of vertices) {
      p.push(x,y,z);uv.push(offset,y);colors.push(...facets[k]);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));
  g.setAttribute("color",new Float32BufferAttribute(colors,3));g.computeVertexNormals();
  const steel=new MeshPhongMaterial({vertexColors:true,specular:0xb3c1c9,shininess:52});
  steel.onBeforeCompile=shader=>{
    shader.uniforms.yingClock=uniforms.clock;
    shader.uniforms.yingHeat=uniforms.heat;
    shader.uniforms.yingStroke=uniforms.stroke;
    shader.vertexShader="varying vec2 steelUV;\n"+shader.vertexShader
      .replace("#include <begin_vertex>","#include <begin_vertex>\n steelUV=uv;");
    shader.fragmentShader="varying vec2 steelUV; uniform float yingClock,yingHeat,yingStroke;\n"+shader.fragmentShader
      .replace("#include <opaque_fragment>",`
        float boundary=.46+.045*sin(steelUV.y*19.)+.028*sin(steelUV.y*48.+.4);
        float temper=1.-smoothstep(.008,.043,abs(steelUV.x-boundary));
        float bevel=smoothstep(.76,.98,steelUV.x);
        outgoingLight+=vec3(.036,.042,.048)*temper+vec3(.20,.24,.26)*bevel;
        // Ember channels curl over both cheeks. Keep the cutting bevel and point cold.
        float y=steelUV.y,x=steelUV.x;
        float flow=y*12.-yingClock*4.;
        float ripple=sin(flow+.6*sin(y*21.))+.45*sin(y*32.+yingClock*3.);
        float pulse=.56+.26*sin(flow*.64)+.18*sin(flow*1.72+.7);
        float spine=-.79+.13*ripple;
        float vein=abs(x-spine);
        float diffuse=1.-smoothstep(.03,.50,vein);
        float seam=1.-smoothstep(.012,.095,vein);
        float fork=abs(x-spine-.23-.14*sin(flow*.74+.3));
        float branch=(1.-smoothstep(.012,.068,fork))*smoothstep(.36,.72,pulse);
        float reach=smoothstep(.11,.25,y)*(1.-smoothstep(1.99,2.23,y));
        float power=yingHeat*reach*(.78+.32*yingStroke);
        outgoingLight+=power*(vec3(.69,.046,.007)*diffuse*(.55+.45*pulse)
           + vec3(1.30,.32,.035)*(seam*(.30+.70*pulse)+branch*.75));
        #include <opaque_fragment>`);
  };
  const mesh=new Mesh(g,steel);
  mesh.name="YingxiaoSteel";
  return mesh;
}

function spineAt(t) {
  const y=MathUtils.lerp(sections[0][0],sections.at(-1)[0],t);
  let j=1;
  while(j<sections.length-1 && sections[j][0]<y)j++;
  const hi=sections[j],lo=sections[j-1];
  const f=(y-lo[0])/(hi[0]-lo[0]);
  return [MathUtils.lerp(lo[1]-lo[2],hi[1]-hi[2],f),y,0];
}

function flameGeometry() {
  const points=[],coords=[],lanes=[],indices=[];
  function vertex(p,u,v,lane) {points.push(...p);coords.push(u,v);lanes.push(lane);}
  // Two sloping sheets meet on the spine and open slightly in depth,
  // keeping the flame legible when the sword turns edge-on.
  for(const side of [-1,1]) {
    const base=lanes.length;
    for(let i=0;i<=80;i++) {
      const t=i/80,p=spineAt(t);
      for(const v of [0,1])vertex(p,t,v,side);
      const n=base+i*2;
      if(i)indices.push(n-2,n-1,n,n-1,n+1,n);
    }
  }
  // Four independent flecks detach during the cut. They share the flame draw.
  for(let i=0;i<4;i++) {
    const n=lanes.length,p=spineAt(.30+i*.16);
    for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]])vertex(p,x,y,i+2);
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(points,3));
  g.setAttribute("uv",new Float32BufferAttribute(coords,2));
  g.setAttribute("lane",new Float32BufferAttribute(lanes,1));
  g.setIndex(indices);
  return g;
}

export function buildYingxiao(group) {
  const uniforms={clock:{value:0},stroke:{value:0},heat:{value:0}};
  group.add(forgedBlade(uniforms));
  const fire=new Mesh(flameGeometry(),new ShaderMaterial({
    name:"YingxiaoEdgeHeat",side:DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,
    uniforms,
    vertexShader:`
      uniform float clock,stroke;
      attribute float lane;
      varying vec2 st;
      varying float fleck,life;
      void main(){
        st=uv; vec3 p=position;
        fleck=step(1.5,lane); life=1.;
        if(fleck>.5){
          float t=fract(clock*(3.1+.37*lane)+lane*.724);
          life=smoothstep(0.,.13,t)*(1.-smoothstep(.24,.90,t))*stroke;
          p+=vec3(-.036-t*(.085+.014*lane),t*(.048+.012*lane),.031*sin(lane*4.9+t*3.));
          vec4 eye=modelViewMatrix*vec4(p,1.);
          eye.xy+=vec2(uv.x*.005-uv.y*.005,uv.y*.012)*life;
          gl_Position=projectionMatrix*eye;
        }else{
          float v=uv.y,thin=sin(3.14159*uv.x);
          p.x+=.018*thin-v*(.070+.100*stroke)*(.62+.38*thin);
          p.y+=v*v*(.035+.071*stroke)*thin;
          p.z+=lane*(.014+v*(.013+.034*stroke))*(.3+.7*thin);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }
      }`,
    fragmentShader:`
      uniform float clock,stroke,heat;
      varying vec2 st;
      varying float fleck,life;
      float hash(float x){return fract(sin(x*37.17+9.2)*1295.47);}
      float noise(float x){float i=floor(x),f=fract(x);return mix(hash(i),hash(i+1.),f*f*(3.-2.*f));}
      void main(){
        float alpha; vec3 color;
        if(fleck>.5){
          alpha=life*(1.-smoothstep(.12,1.,length(st)));
          color=mix(vec3(.60,.029,.009),vec3(1.,.46,.12),life);
        }else{
          float t=st.x,v=st.y;
          float warp=noise(t*6.-clock*1.35);
          float stream=t*28.-clock*4.5+warp*2.5-v*1.6;
          float body=noise(stream),grain=noise(2.67*stream+v*2.+clock*.91);
          float tongue=.14+.53*body*body+.20*grain+.11*warp;
          float thickness=(.65+.35*stroke)*tongue;
          float tongueBody=1.-smoothstep(thickness*.52,thickness+.14,v);
          float root=(1.-smoothstep(.025,.22,v))*(.43+.57*grain);
          float reach=smoothstep(.011,.065,t)*(1.-smoothstep(.84,.985,t));
          color=mix(vec3(.37,.006,.017),vec3(1.,.085,.012),tongueBody*(.53+.47*body));
          color=mix(color,vec3(1.,.55,.15),root*(.42+.46*body));
          alpha=reach*tongueBody*(.51+.33*root);
        }
        alpha*=heat;
        if(alpha<.009)discard;
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
  }));
  fire.name="YingxiaoSpineFlame"; fire.frustumCulled=false;group.add(fire);
  return fire;
}

export function placeYingxiao(fire,a) {
  const m=a.move;
  const u=fire.material.uniforms;
  fire.visible=m?.variant==="shadowSword" && !a.dead && !a.down && !a.stun;
  if(!fire.visible){u.stroke.value=0;u.heat.value=0;return;}
  const f=a.frame, age=f-m.startup_ticks, smooth=MathUtils.smoothstep;
  const cut=smooth(age,-1,1)*(1-smooth(age,m.active_ticks-1,m.active_ticks+3));
  const release=1-smooth(age,m.active_ticks,m.active_ticks+8);
  u.clock.value=a.time/60; u.stroke.value=cut;
  u.heat.value=(m.swordBeat===1?smooth(f,1,11):1)*release;
  fire.visible=u.heat.value>.003;
}
