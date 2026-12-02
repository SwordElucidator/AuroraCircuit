import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,MeshBasicMaterial,SkinnedMesh,Uint16BufferAttribute} from "three";

// The opaque scan folds back on itself and leaves literal holes below both
// shoulder frills. Sew a narrow backing behind the existing white scallops.
export function lineChloeCuffs(model){
  let source;
  model.traverse(o=>{if(!source && o.isSkinnedMesh && o.geometry.attributes.skinWeight)source=o;});
  if(!source)return;
  const {position,skinIndex,skinWeight}=source.geometry.attributes;
  const rows=[[188.8,226.3,233.3,.135],[190.5,224.9,234.1,.135],[192.4,224.8,234.4,.137],
    [195,224.7,235.1,.135],[197.4,224.8,235.1,.133],[199.2,225.4,234.3,.130],
    [201.4,226.6,233.6,.127],[203.6,228.3,232.8,.122],[205,229.3,232.2,.119]];
  const positions=[],weights=[],joints=[],colors=[],index=[];
  for(const side of [-1,1]){
    const start=positions.length/3;
    const candidates=[];
    for(let i=0;i<position.count;i++){
      const x=position.getX(i)*side,y=position.getY(i),z=position.getZ(i);
      if(x>.094 && x<.16 && y>1.32 && y<1.42 && z>.085)candidates.push(i);
    }
    if(!candidates.length)return;
    for(const [cy,lo,hi,depth] of rows)for(let col=0;col<4;col++){
      const u=col/3,x=side*(lo+(hi-lo)*u-200)*1.7/400,y=1.36-(cy-200)*1.7/400;
      const z=depth+.0015*Math.sin(u*Math.PI);
      let nearest=candidates[0],best=Infinity;
      for(const i of candidates){
        const d=(position.getX(i)-x)**2+(position.getY(i)-y)**2+(position.getZ(i)-z)**2;
        if(d<best){best=d;nearest=i;}
      }
      positions.push(x,y,z);
      for(let j=0;j<4;j++){weights.push(skinWeight.getComponent(nearest,j));joints.push(skinIndex.getComponent(nearest,j));}
      const fold=.62+.10*Math.sin(u*Math.PI)+.035*Math.cos((cy-190)*.66);
      colors.push(fold*.96,fold*.98,fold*1.08);
    }
    for(let j=0;j<rows.length-1;j++)for(let i=0;i<3;i++){
      const a=start+j*4+i;
      if(side===1)index.push(a,a+4,a+1,a+1,a+4,a+5);else index.push(a,a+1,a+4,a+1,a+5,a+4);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(positions,3));g.setAttribute("color",new Float32BufferAttribute(colors,3));
  g.setAttribute("skinIndex",new Uint16BufferAttribute(joints,4));g.setAttribute("skinWeight",new Float32BufferAttribute(weights,4));
  g.setIndex(index);g.computeVertexNormals();
  const mat=new MeshBasicMaterial({color:new Color(1,1,1),vertexColors:true,side:DoubleSide,toneMapped:false});
  const lining=new SkinnedMesh(g,mat);lining.name="Chloe sleeve lining";
  lining.position.copy(source.position);lining.quaternion.copy(source.quaternion);lining.scale.copy(source.scale);
  lining.bindMode=source.bindMode;lining.bind(source.skeleton,source.bindMatrix);
  lining.frustumCulled=false;source.parent.add(lining);
  return lining;
}
