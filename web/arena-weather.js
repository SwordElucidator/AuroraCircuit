import { squareRimPoint } from "./arena-collision.js";
// One simulation clock per arena. Composed shader hooks share its uniform,
// so wind, lighting and the tide pause and replay with the match.
import * as T from "three";
import { cloudBankTexture } from "./cloud-bank.js";
const sunlit=new Set(["verdant_vault","cloud_harvest","tidal_lock","dune_array","solar_kiln"]);
export function weatherFinish(material,key,time,{position="",normal="",light="",declarations=""}) {
  const prior=material.onBeforeCompile,cache=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>cache+"-"+key;
  material.onBeforeCompile=function(s,r){
    prior.call(this,s,r);s.uniforms.districtTime=time;
    const shared=s.vertexShader.includes("varying vec3 weatherWorld, weatherLocal;");
    s.vertexShader=(shared?"":"uniform float districtTime; varying vec3 weatherWorld, weatherLocal;\n")+s.vertexShader
      .replace("#include <beginnormal_vertex>","#include <beginnormal_vertex>\n{"+normal+"}")
      .replace("#include <project_vertex>",`
        weatherLocal=transformed;
        #ifdef USE_INSTANCING
          weatherWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
        #else
          weatherWorld=(modelMatrix*vec4(transformed,1.)).xyz;
        #endif
        { ${position} }
        #include <project_vertex>`);
    s.fragmentShader=(shared?"":"uniform float districtTime;varying vec3 weatherWorld,weatherLocal;\n")+declarations+"\n"+s.fragmentShader
      .replace("#include <opaque_fragment>","{\n"+light+"\n}\n#include <opaque_fragment>");
  };
}
const cloudShade=`
  vec2 drift=weatherWorld.xz*.053+districtTime*vec2(.033,-.017);
  float mass=sin(drift.x+.66*sin(drift.y))+.65*cos(1.42*drift.y-.43*drift.x);
  float coverage=smoothstep(.18,1.34,mass);
  outgoingLight*=mix(vec3(1.10,1.060,1.01),vec3(.65,.75,.90),coverage);
  vec2 span=weatherWorld.xz-cameraPosition.xz;
  outgoingLight=mix(outgoingLight,airTint,smoothstep(1200.,10500.,dot(span,span))*.09);
`;
export function applyWeather(material,id,shape,time){
  if(!sunlit.has(id))return;
  if(shape==="deck" || ["facade","fieldWall","panel","casing","roof","bluff","platform"].includes(shape))
    weatherFinish(material,"outdoor-clouds",time,{light:cloudShade.replace("airTint",
      id==="solar_kiln"?"vec3(.68,.35,.25)":id==="dune_array"?"vec3(.72,.48,.37)":"vec3(.56,.71,.84)")});
}

const airStyles={
  verdant_vault:[0xffe7bf,.17],tidal_lock:[0xffedba,.32],polar_dock:[0xffc785,.30],
  solar_kiln:[0xffc998,.21],lunar_velodrome:[0xc7e2ff,.32],
  cloud_harvest:[0xe8f7ff,.72],dune_array:[0xf3b477,.19],prism_relay:[0xb8a7fd,.19]
};
// Each shaft is a camera-facing tapered strip in world space. Clip against
// opaque depth and fade looking down its axis. Multiple emitters share a draw.
export function addAirVolumes(view,id,r,time){
  const beams=[],fog=[];
  const polar=(radius,a,h)=>{
    const [x,z]=squareRimPoint(radius,a);
    return [x,h,z];
  };
  function beam(at,to,start,end,spin=0){beams.push([at,to,start,end,spin]);}
  if(id==="tidal_lock")beam([r+11,18.15,-14],[r-14,13,-37],.54,3.5,.105);
  const sunlight=id==="verdant_vault" || id==="solar_kiln";
  if(sunlight){
    const yaw=id==="solar_kiln"?.18:-.46;
    for(let i=0;i<3;i++){
      const p=polar(r+22,yaw+(i-1)*.115,52+3*i);
      beam(p,[p[0]-51+i*2,-4,p[2]+8+i*10],4.5+i*.9,8.5+i*1.7);
    }
  }
  if(id==="polar_dock"){
    for(const [x,z,yaw] of [[r+7,-23,1.48],[-7,r+13,.06],[-r-13,13,-1.62],[-12,-r-18,3.05]]){
      const at=[x+13*Math.cos(yaw),18,z-13*Math.sin(yaw)];
      beam(at,[at[0]*.73,-2,at[2]*.72],.30,3.1);
    }
    beam([r+30,-.1,-18],[r+18,-5,-29],.20,1.65);
  }
  if(id==="lunar_velodrome")for(const a of [.88,1.9,2.91,4.83,5.82])
    beam(polar(r+8-.38,a,16.2),polar(r-15,a+.09,.2),1.80,7.1);
  const banks={cloud_harvest:[32,23,9,-8],polar_dock:[11,10,2.0,-3.9],
    dune_array:[10,11,2.3,-.5],prism_relay:[9,10,2.5,.5]};
  if(banks[id]){
    const [count,width,height,elevation]=banks[id];
    for(let i=0;i<count;i++){
      const a=i*2.39996,dist=r+17+(i%3)*16;
      fog.push([polar(dist,a,elevation+(i%3-1)*height*.4),
        [width*(1.+.38*(i%3)),height*(.8+.14*(i%4)),a],0,0,0]);
    }
  }
  if(id==="cloud_harvest")for(let i=0;i<9;i++){
    const a=i*2.39996;
    fog.push([polar(r+23+(i%3)*12,a,1+(i%4)*1.4),[9+(i%3)*3,1.6,a],1,0,0]);
  }
  function mesh(items,bank){
    if(!items.length)return;
    const geo=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(2,2);
    geo.index=quad.index;geo.setAttribute("position",quad.attributes.position);
    const add=(name,cols,values)=>geo.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(values),cols));
    add("anchor",3,items.flatMap(x=>x[0]));add("otherEnd",3,items.flatMap(x=>x[1]));add("widthSpin",3,items.flatMap(x=>x.slice(2)));
    geo.instanceCount=items.length;const [ink,density]=airStyles[id];
    const cloud=bank && id==="cloud_harvest"?cloudBankTexture():null;
    const m=new T.ShaderMaterial({transparent:true,blending:bank?T.NormalBlending:T.AdditiveBlending,depthWrite:false,
      uniforms:{...(cloud && {cloudBank:{value:cloud}}),districtTime:time,hue:{value:new T.Color(ink)},opacity:{value:density}},
      vertexShader:`attribute vec3 anchor,otherEnd,widthSpin;uniform float districtTime;varying vec2 coord;varying float visibility;varying float ribbon;
        void main(){coord=position.xy;vec4 center=viewMatrix*vec4(anchor,1.);visibility=1.;ribbon=widthSpin.x;
        ${bank?`center.x+=position.x*otherEnd.x+1.9*sin(otherEnd.z+districtTime*.12);
          center.y+=position.y*otherEnd.y;coord.x+=.045*sin(districtTime*.14+otherEnd.z);`:`
          vec3 axis=otherEnd-anchor;float a=widthSpin.z*districtTime;
          axis.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*axis.xz;
          vec3 line=mat3(viewMatrix)*axis;vec2 side=line.xy/max(.0001,length(line.xy));
          float t=position.y*.5+.5;center.xyz+=line*t;
          center.xy+=vec2(side.y,-side.x)*position.x*mix(widthSpin.x,widthSpin.y,t);
          visibility=smoothstep(.06,.34,length(line.xy)/max(.01,length(line)));`}
        gl_Position=projectionMatrix*center;}`,
      fragmentShader:`${cloud?"uniform sampler2D cloudBank;":""}uniform float districtTime;uniform vec3 hue;uniform float opacity;varying vec2 coord;varying float visibility;varying float ribbon;
        void main(){vec3 colour=hue;
          ${cloud?`vec4 bank=texture2D(cloudBank,coord*.5+.5);
            float alpha=bank.a*.88;
            colour=mix(vec3(.29,.54,.71),vec3(1.,.945,.78),bank.r);
            if(ribbon>.5){float curl=coord.y-.42*sin(coord.x*2.8);
              alpha=.42*(1.-smoothstep(.015,.11,abs(curl)))*(1.-smoothstep(.12,.96,abs(coord.x)));colour=hue;}`:
          bank?`float shape=dot(coord*vec2(.89,1.17),coord*vec2(.89,1.17))+.15*sin(coord.x*9.+coord.y*1.8)+.07*sin(coord.x*16.);
          float alpha=1.-smoothstep(.15,1.,shape);
          if(ribbon>.5){float curve=coord.y-.42*sin(coord.x*2.8);
            alpha=(1.-smoothstep(.018,.13,abs(curve)))*(1.-smoothstep(.15,1.,abs(coord.x)))*.70;}`:sunlight?`float t=coord.y*.5+.5;
            float air=.81+.19*sin(coord.x*3.1+coord.y*2.2+districtTime*.15);
            float alpha=pow(max(0.,1.-abs(coord.x)),2.3)*smoothstep(0.,.32,t)*(1.-smoothstep(.43,1.,t))*air;`:`float t=coord.y*.5+.5;float alpha=(1.-smoothstep(.05,1.,abs(coord.x)))*smoothstep(0.,${id==="lunar_velodrome"?".15":".06"},t)*(1.-smoothstep(.40,1.,t));`}
          gl_FragColor=vec4(colour,opacity*alpha*visibility);
          #include <colorspace_fragment>
        }`});
    if(cloud)m.addEventListener("dispose",()=>cloud.dispose());
    const obj=new T.Mesh(geo,m);obj.name=bank?"DistrictMist":"DistrictShafts";obj.frustumCulled=false;
    obj.renderOrder=bank?1:2;view.environment.add(obj);return obj;
  }
  const mist=mesh(fog,true),shafts=mesh(beams,false);
  return (seats,quality)=>{if(mist)mist.visible=seats<3 && quality>=1;if(shafts)shafts.visible=seats<3 && quality>=1;};
}

// The decal uses one prefiltered tile for both canopy gaps and fallen petals.
// Its footprint is local to each actual tree, including trees on raised beds.
export function blossomFloor(time){
  const tile=document.createElement("canvas");tile.width=tile.height=128;
  const g=tile.getContext("2d");g.fillStyle="#000";g.fillRect(0,0,128,128);
  let seed=823;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<670;i++){
    const petal=i>430;g.fillStyle=petal?"#ff4a00":"#006a00";
    const x=rand()*128,y=rand()*128,size=petal?.8+rand():2.3+rand()*4;
    for(const dx of [-128,0,128])for(const dy of [-128,0,128]){
      g.beginPath();g.ellipse(x+dx,y+dy,size,size*.48,1.8*rand(),0,Math.PI*2);g.fill();
    }
  }
  const texture=new T.CanvasTexture(tile);texture.wrapS=texture.wrapT=T.RepeatWrapping;
  const mat=new T.ShaderMaterial({uniforms:{tile:{value:texture},districtTime:time},
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
    vertexShader:`varying vec2 local;void main(){local=position.xy;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D tile;uniform float districtTime;varying vec2 local;
      void main(){vec2 uv=local*1.8;
        float petals=texture2D(tile,uv).r;
        float shadow=texture2D(tile,uv+.014*vec2(cos(districtTime),sin(districtTime*.76))).g;
        float fade=1.-smoothstep(.27,.50,length(local));
        gl_FragColor=vec4(mix(vec3(.115,.08,.16),vec3(.92,.53,.65),petals),fade*max(shadow*.51,petals*.88));
        #include <colorspace_fragment>
      }`});
  mat.addEventListener("dispose",()=>texture.dispose());return mat;
}
