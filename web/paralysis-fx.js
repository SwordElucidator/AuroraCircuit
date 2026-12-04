import {BufferGeometry,DoubleSide,Float32BufferAttribute,Mesh,ShaderMaterial,Vector3} from "three";

// The three 16-segment rings use the original bind silhouette. The shader
// shades the ribbons and the small flare on each ring in the same draw.
function dischargeGeometry() {
  const positions=[],directions=[],uv=[],lanes=[],indices=[];
  function ribbon(points,width,phase) {
    const offset=positions.length/3;
    for(let i=0;i<points.length;i++){
      const point=points[i],t=i/(points.length-1);
      const tangent=new Vector3().subVectors(points[Math.min(i+1,points.length-1)],points[Math.max(i-1,0)]).normalize();
      for(const side of [-1,1]){
        positions.push(point.x,point.y,point.z);directions.push(tangent.x,tangent.y,tangent.z);
        uv.push(t,side);lanes.push(width,phase);
      }
      const j=offset+i*2;
      if(i) indices.push(j-2,j-1,j,j,j-1,j+1);
    }
  }
  function junction(point,phase) {
    const j=positions.length/3;
    for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
      positions.push(point.x,point.y,point.z);directions.push(0,1,0);
      uv.push(x,y);lanes.push(-.13,phase);
    }
    indices.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  for(let ring=0;ring<3;ring++){
    const points=[];
    for(let knot=0;knot<=16;knot++){
      const theta=Math.PI*2*knot/16+ring*1.81;
      const radius=.51+.12*Math.sin(knot*2.57+ring);
      const height=.36*ring-.41+.17*Math.sin(theta*2)+.12*Math.sin(knot*3.9);
      points.push(new Vector3(radius*Math.cos(theta),height,radius*Math.sin(theta)));
    }
    ribbon(points,.115,ring/3);
    junction(points[4+ring*3],ring/3);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(positions,3));
  g.setAttribute("pathDirection",new Float32BufferAttribute(directions,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));
  g.setAttribute("lane",new Float32BufferAttribute(lanes,2));g.setIndex(indices);
  g.computeBoundingSphere();g.boundingSphere.radius+=.3;
  g.userData.reusable=true;
  return g;
}
const geometry=dischargeGeometry();

export function buildParalysis() {
  const material=new ShaderMaterial({
    transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,toneMapped:false,extensions:{derivatives:true},
    uniforms:{tick:{value:0},cold:{value:0},strength:{value:1}},
    vertexShader:`
      attribute vec3 pathDirection;
      attribute vec2 lane;
      uniform float tick;
      varying vec2 strip;
      varying float current,node;
      void main(){
        strip=uv;
        current=.5+.5*cos(6.2832*(uv.x-lane.y-.036*tick));
        vec4 eye=modelViewMatrix*vec4(position,1.);
        vec3 dir=mat3(modelViewMatrix)*pathDirection;
        vec2 perpendicular=vec2(-dir.y,dir.x)/max(.05,length(dir.xy));
        float taper=.06+.94*pow(max(0.,sin(3.14159*uv.x)),.64);
        float distanceScale=clamp(-eye.z*.052,1.,2.25);
        node=step(lane.x,0.);
        if(node>.5){
          current=smoothstep(.45,.98,.5+.5*cos(6.2832*(lane.y+.029*tick)));
          eye.xy+=uv*(-lane.x)*distanceScale*(.40+.60*current);
        }else{
          eye.xy+=perpendicular*(uv.y*lane.x*taper*(.70+.40*current)*distanceScale);
        }
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float cold,strength;
      varying vec2 strip;
      varying float current,node;
      void main(){
        float r=abs(strip.y), aa=clamp(fwidth(strip.y)*.40,.025,.21);
        float filament=abs(strip.y-.14*sin(strip.x*28.)*sin(3.14159*strip.x));
        float halo=1.-smoothstep(.22,1.,r);
        float casing=1.-smoothstep(.34-aa,.34+aa,r);
        float band=1.-smoothstep(.235-aa,.235+aa,filament);
        float core=1.-smoothstep(.085-aa,.085+aa,filament);
        vec3 rim=mix(vec3(.98,.28,.018),vec3(.18,.24,1.),cold);
        vec3 ink=mix(vec3(.23,.043,.009),vec3(.055,.018,.27),cold);
        vec3 charge=mix(vec3(1.,.57,.045),vec3(.055,.74,1.),cold);
        vec3 tip=mix(vec3(1.,.95,.63),vec3(.84,1.,1.),cold);
        vec3 rgb=mix(rim,ink,casing);
        rgb=mix(rgb,charge,band);
        rgb=mix(rgb,tip,core*(.63+.37*current));
        float alpha=max(.52*halo*halo,max(casing,band))*strength*(.52+.48*current);
        if(node>.5){
          vec2 d=abs(strip);
          float glint=exp(-9.*length(d))+exp(-21.*min(d.x,d.y)-3.8*max(d.x,d.y));
          rgb=mix(charge,tip,min(1.,glint));
          alpha=min(1.,glint)*strength*current;
        }
        gl_FragColor=vec4(rgb,alpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new Mesh(geometry,material);mesh.renderOrder=3;
  mesh.position.y=1;
  mesh.rotation.x=.08;
  return mesh;
}

export function placeParalysis(mesh,time,age,remaining,cold,reducedMotion) {
  const u=mesh.material.uniforms;
  u.tick.value=reducedMotion ? 0 : age;
  u.cold.value=cold ? 1 : 0;
  u.strength.value=Math.min(1,.19+remaining*.14);
  mesh.rotation.y=reducedMotion ? 0 : time*.16;
  mesh.visible=true;
}
