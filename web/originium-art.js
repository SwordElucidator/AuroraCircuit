// Pigment lives on the cut planes. Hard normals give a moving shard one broad
// reflection under the stage lights instead of a glow over its whole outline.
import {
  BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshPhongMaterial, Vector3
} from "three";

import {chimeraCell,chimeraPitch} from "./chimera-column.js";

const cell={};
const stone=new MeshPhongMaterial({vertexColors:true,specular:0x756b81,shininess:32});
stone.userData.reusable=true;
// Pale quartz faces keep their own light in the Chernobog shadows. The
// charcoal facets still take their reflections and colour from the stage.
const quartz=stone.clone();
quartz.userData.reusable=true;
quartz.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * smoothstep(.18,.72,max(vColor.r,vColor.b));");
  shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
    float facetFacing=abs(dot(normal,normalize(vViewPosition)));
    outgoingLight=mix(vec3(.043,.008,.08),outgoingLight,smoothstep(.12,.48,facetFacing));
    outgoingLight+=vec3(.58,.32,.72)*smoothstep(.64,.93,facetFacing);
    #include <opaque_fragment>`);
};
const filamentMaterial=new MeshBasicMaterial({color:0xd56560,toneMapped:false});
filamentMaterial.userData.reusable=true;
const pigment=new Color(), matrix=new Matrix4(), scale=new Vector3();
const cache=new Map();
const charcoal=[0x211e29,0x342e3e,0x181822,0x44404e,0x262532,0x37313f,0x282431,0x484052];

// Sections are counterclockwise around local +Z, the direction of flight.
function cutStone(rings,paint) {
  const positions=[],colors=[];
  function triangle(a,b,c,hex) {
    positions.push(...a,...b,...c);
    pigment.setHex(hex);
    for(let i=0;i<3;i++) colors.push(pigment.r,pigment.g,pigment.b);
  }
  const sides=rings[0].length;
  for(let row=1;row<rings.length;row++){
    const lower=rings[row-1], upper=rings[row];
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides, hex=paint(row,i);
      triangle(lower[i],lower[j],upper[j],hex);
      triangle(lower[i],upper[j],upper[i],hex);
    }
  }
  const base=rings[0],crown=rings.at(-1);
  for(let i=1;i<sides-1;i++){
    triangle(base[0],base[i+1],base[i],0x493f51);
    triangle(crown[0],crown[i],crown[i+1],i===2?0x3c3546:0x292632);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(positions,3));
  g.setAttribute("color",new Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  g.userData.reusable=true;
  return g;
}

function needleGeometry(length,width,ember=false,needle=false) {
  // A sheared break at the heel, a thin quartz inclusion, then a long cleaved point.
  const cross=[[1,0],[.48,.66],[-.39,.83],[-1,.12],[-.58,-.59],[.44,-.74]];
  const rings=[[-.48,.48,-.16],[-.32,.93,-.07],[-.285,.96,-.06],[-.11,1,0],[.52,.018,.40]]
    .map(([z,r,skew],row)=>cross.map(([x,y])=>[
      width*(r*x+skew),width*(r*y+.11*skew),
      length*(z+(row<3 ? .085*y+.025*x : 0))
    ]));
  // Alternating heel facets stay visible from the shooter's chase camera.
  // The long charcoal facets still mark the two edges of the narrow shard.
  return cutStone(rings,(row,face)=>needle && row===1 && face%2===0 ? 0xf4e4ff :
    row===2 && face<3 ? (ember ? 0xffac86 : 0xe5ffff)
    : !ember && row===4 && face%2===0 ? (face===2 ? 0xdac8e6 : 0x9c95b1) : ember && face===1 ? 0x91434f : charcoal[face]);
}

function blockGeometry(fan) {
  // Octagonal sections chamfer all twelve edges of the square. A stepped
  // mineral fault crosses three faces and returns into the black body.
  const square=[[-.73,-1],[.76,-1],[1,-.73],[1,.62],[.64,1],[-.76,1],[-1,.74],[-1,-.74]];
  const rings=[[-.50,.84],[-.39,1],[-.10,1],[-.059,.955],[-.035,1],[.38,1],[.50,.83]]
    .map(([z,r],row)=>square.map(([x,y])=>[x*r*.5,y*r*.5,z+(row>=2 && row<=4 ? .105*x+.055*y : 0)]));
  return cutStone(rings,(row,i)=>{
    if(row===3 && i>=2 && i<=6)return fan ? 0xff8c78 : 0xed5d53;
    if(row===1 || row===6)return i%3===0 ? 0x78677c : 0x514457;
    return charcoal[i];
  });
}
function geometry(kind) {
  if (!cache.has(kind)) {
    const g=kind==="block" || kind==="fanBlock" ? blockGeometry(kind==="fanBlock") :
      kind==="fanTip" ? needleGeometry(2.8,.50,true) :
      kind==="originiumLance" ? needleGeometry(5.9,.76) :
      kind==="originiumVolley" ? needleGeometry(3.6,.57) : needleGeometry(2.45,.32,false,true);
    cache.set(kind,g);
  }
  return cache.get(kind);
}

export const chimeraSolidGeometry=geometry;
export const chimeraSeed = () => new Mesh(geometry("block"),stone);
export function addOriginium(group,kind,shot) {
  if(kind!=="originiumSpear"){
    group.add(new Mesh(geometry(kind),quartz));
    return;
  }
  const reach=shot.m.projectile_range_m/(shot.modelScale ?? shot.radius);
  const fan=shot.m.variant==="chimeraFan";
  const pitch=chimeraPitch(reach,fan);
  const capacity=Math.ceil(reach/pitch)+1;
  const column=new InstancedMesh(geometry(fan ? "fanBlock" : "block"),stone,capacity);
  column.userData.fan=fan;
  column.instanceMatrix.setUsage(DynamicDrawUsage);
  column.userData.pitch=pitch;
  column.count=0;
  column.frustumCulled=false;
  if (fan) {
    const filament=new Mesh(geometry("block"),filamentMaterial);
    const tip=new Mesh(geometry("fanTip"),stone);
    column.add(filament,tip);
  }
  group.userData.chimeraColumn=column;
  group.add(column);
}

// The actual simulated tip owns the visible reach. Keep the rear fixed at the
// release point and grow only the leading cell, including on oblique fan casts.
export function placeChimeraColumn(column, distance) {
  const pitch=column.userData.pitch;
  const fan=column.userData.fan;
  if (fan) {
    const [filament,tip]=column.children;
    filament.scale.set(.053,.053,distance);
    filament.position.z=-distance*.5;
    const growth=Math.min(1,distance/2.8);
    tip.scale.setScalar(growth);
    tip.position.z=-.52*2.8*growth;
  }
  column.count=Math.min(column.instanceMatrix.count,Math.ceil(distance/pitch));
  for(let i=0;i<column.count;i++){
    const {width,angle,depth,z}=chimeraCell(cell,i,distance,pitch,fan);
    matrix.makeRotationZ(angle);
    matrix.scale(scale.set(width,width,depth));
    matrix.setPosition(0,0,z);
    column.setMatrixAt(i,matrix);
  }
  column.instanceMatrix.needsUpdate=true;
}
