import { squareRim } from "./arena-collision.js";
import * as T from "three";
const climates={
 verdant_vault:[0xffb4cb,80,.095,.092],polar_dock:[0xc8dcff,105,.036,.050],
 tidal_lock:[0xfff5cf,50,.026,.028],cloud_harvest:[0xd5f5ff,75,.039,.047],
 solar_kiln:[0xffae65,83,.039,-.072],dune_array:[0xffcd8b,100,.042,.031],
 prism_relay:[0xccc3ff,84,.035,-.022],lunar_velodrome:[0xffd8bd,52,.032,.025]
};
export function addAtmosphere(view,id,radius){
 const [hue,count,width,speed]=climates[id];
 const positions=[],phases=[];
 for(let i=0;i<count;i++){
   const a=i*2.39996,d=radius*(.59+.37*Math.sin(i*1.8));
   if(id==="solar_kiln" && i%3===0){
     const tower=squareRim(radius+14,.18);
     positions.push(tower*Math.cos(.18)+1.35*Math.cos(a),26.+(i%5)*.32,tower*Math.sin(.18)+1.35*Math.sin(a));
   }else positions.push(d*Math.cos(a),0,d*Math.sin(a));
   phases.push(i*.617);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute("phase",new T.Float32BufferAttribute(phases,1));
 const u={time:{value:0},width:{value:width},speed:{value:speed},ink:{value:new T.Color(hue)},pixels:{value:720}};
 const material=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:u,
   vertexShader:`attribute float phase;uniform float time,width,speed,pixels;varying float spin;
     void main(){vec3 p=position;float f=phase+time*.23;
       p+=vec3(2.*sin(f),8.*(1.-fract(time*speed+phase)),1.2*cos(f*.77));
       ${id==="dune_array"?"p.y*=.22;p.x+=2.5*sin(time*.16+phase);":id==="cloud_harvest"?"p.x+=2.8*sin(f*.7);":""}
       vec4 eye=modelViewMatrix*vec4(p,1.);
       gl_Position=projectionMatrix*eye;gl_PointSize=clamp(width*pixels*projectionMatrix[1][1]/max(.2,-eye.z),1.,9.);
       spin=.42+.58*abs(sin(f*1.63));}`,
   fragmentShader:`uniform vec3 ink;varying float spin;
     void main(){vec2 p=gl_PointCoord*2.-1.;p.x+=p.y*.36;p.x/=spin;
       float alpha=.70*(1.-smoothstep(.48,1.,dot(p,p)));gl_FragColor=vec4(ink,alpha);
       #include <colorspace_fragment>
     }`});
 const cloud=new T.Points(geometry,material),vp=new T.Vector4();cloud.frustumCulled=false;
 cloud.onBeforeRender=r=>{u.pixels.value=r.getCurrentViewport(vp).w;};view.environment.add(cloud);
 const animate=view.environment.userData.animate;
 view.environment.userData.animate=frame=>{animate?.(frame);u.time.value=frame/60;};
}
