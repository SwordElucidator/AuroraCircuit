// All simultaneous collapses share two GPU draws. Each slot is used at most
// once per round; a rematch reuses the same instance buffers and materials.
import {Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute,
  InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D} from "three";
import {mistSkirt} from "./event-burst.js";

const fragments=16, duration=.68;
const concrete=[0xe0cfb2,0xaa8d75,0x939397,0xceaa7a], transform=new Object3D();

function fracturedSlab() {
  const geo=new CylinderGeometry(.44,.64,1,5);
  const points=geo.attributes.position;
  for(let i=0;i<points.count;i++) {
    const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
    if(y>0) points.setXYZ(i,x+.19,y+.38*x,z-.12);
  }
  geo.computeVertexNormals();
  return geo;
}

export class CoverDebris extends Group {
  constructor(capacity) {
    super();
    this.active=[];
    this.rubble=new InstancedMesh(fracturedSlab(),new MeshLambertMaterial({flatShading:true}),capacity*fragments);
    for(let i=0;i<this.rubble.count;i++) this.rubble.setColorAt(i,new Color(concrete[i%4]));
    const skirt=mistSkirt();
    const fade=new InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(DynamicDrawUsage);
    skirt.setAttribute("dustFade",fade);
    const dust=new MeshBasicMaterial({color:0xd0b89e,vertexColors:true,transparent:true,
      depthWrite:false,side:DoubleSide,forceSinglePass:true});
    dust.onBeforeCompile=shader=>{
      shader.vertexShader="attribute float dustFade; varying float vDustFade;\n"+shader.vertexShader
        .replace("#include <begin_vertex>","#include <begin_vertex>\n vDustFade=dustFade;");
      shader.fragmentShader="varying float vDustFade;\n"+shader.fragmentShader
        .replace("#include <color_fragment>","#include <color_fragment>\n diffuseColor.a*=vDustFade;");
    };
    this.dust=new InstancedMesh(skirt,dust,capacity);
    for(const batch of [this.rubble,this.dust]){
      batch.instanceMatrix.setUsage(DynamicDrawUsage);
      batch.frustumCulled=false;
      this.add(batch);
    }
    this.clearBursts();
  }
  clearBursts() {
    this.active.length=0;
    this.rubble.count=this.dust.count=0;
    this.visible=false;
  }
  start({pos,size,coverIndex}) {
    this.active.push({pos,size,angle:coverIndex*2.39996,age:0});
    this.visible=true;
  }
  advance(dt) {
    if(!this.visible) return;
    const fade=this.dust.geometry.attributes.dustFade;
    let chunks=0,clouds=0;
    for(let j=this.active.length-1;j>=0;j--){
      const burst=this.active[j], {pos,size,angle}=burst;
      burst.age+=dt;
      const t=burst.age/duration;
      if(t>=1){this.active.splice(j,1);continue;}
      const shrink=Math.min(1,(1-t)*3), spread=.65+.84*t;
      for(let i=0;i<fragments;i++) {
        const a=angle+i*2.39996, u=.30+.19*(i%4);
        const height=(.12+.19*(i%5))*(1-t)+1.6*t*(1-t);
        const scale=shrink*(.45+.15*(i%3));
        transform.scale.set(size.x*(.15+.05*(i%3))*scale,size.y*(.10+.05*(i%4))*scale,size.z*.19*scale);
        transform.position.set(pos.x+Math.cos(a)*size.x*u*spread,
          pos.y-size.y/2+Math.max(transform.scale.y/2,size.y*height),pos.z+Math.sin(a)*size.z*u*spread);
        transform.rotation.set(a*.57+t*(i%4-1),a+t,(i%3-1)*(.48+2*t));
        transform.updateMatrix();this.rubble.setMatrixAt(chunks++,transform.matrix);
      }
      transform.position.set(pos.x,pos.y-size.y/2+.02,pos.z);
      transform.rotation.set(0,0,0);
      transform.scale.set(size.x*(.35+.44*t),size.y*(.5+.65*t),size.z*(.35+.44*t));
      transform.updateMatrix();this.dust.setMatrixAt(clouds,transform.matrix);
      fade.setX(clouds++,.68*(1-t)*(1-t));
    }
    this.rubble.count=chunks;this.dust.count=clouds;this.visible=clouds>0;
    this.rubble.instanceMatrix.needsUpdate=true;
    this.dust.instanceMatrix.needsUpdate=true;
    fade.needsUpdate=true;
  }
}
