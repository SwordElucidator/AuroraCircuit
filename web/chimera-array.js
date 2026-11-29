// A fractured, double-sided Originium crest. It can be read from either seat
// and stays open around the caster's face when seen from the chase camera.
import {BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial} from "three";

function surface(vertices, colors, translucent=false) {
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  return new Mesh(geometry,new MeshBasicMaterial({vertexColors:true,side:DoubleSide,
    transparent:translucent,depthWrite:!translucent,forceSinglePass:true,toneMapped:false}));
}

function crestWing(side) {
  const vertices=[],colors=[],ink=new Color();
  function triangle(a,b,c,tint) {
    vertices.push(...a,...b,...c);ink.setHex(tint);
    for(let i=0;i<3;i++) colors.push(ink.r,ink.g,ink.b);
  }
  function quad(a,b,c,d,tint) {triangle(a,b,c,tint);triangle(a,c,d,tint);}
  // A cut bar has dark flanks, a bevel and an inset red seam on both faces.
  function bar(x,y,ex,ey,width,z,thickness,seam=true) {
    const dx=ex-x,dy=ey-y,length=Math.hypot(dx,dy);
    function point(t,w,depth) {
      return [side*(x+t*dx-w*dy/length),y+t*dy+w*dx/length,z+depth];
    }
    const half=width*.5;
    for(const face of [-1,1]){
      const h=face*thickness*.5;
      quad(point(0,-half,h*.69),point(.028,-half*.78,h),point(.976,-half*.78,h),point(1,-half,h*.69),0x5b3745);
      quad(point(.028,-half*.78,h),point(.975,-half*.78,h),point(.996,half*.74,h),point(.056,half*.74,h),y<1.5?0x342334:0x252734);
      quad(point(.056,half*.74,h),point(.996,half*.74,h),point(.98,half,h*.68),point(.043,half,h*.68),0x495063);
      if(seam){
        const top=h+face*.0016;
        quad(point(.13,-half*.77,top),point(.71,-half*.77,top),point(.66,-half*.55,top),point(.17,-half*.58,top),0xde3b42);
        triangle(point(.77,-half*.77,top),point(.94,-half*.77,top),point(.80,-half*.52,top),0xff875e);
      }
    }
    for(const edge of [-1,1]){
      const w=edge*half;
      quad(point(0,w,-thickness*.35),point(1,w,-thickness*.35),point(1,w,thickness*.35),point(0,w,thickness*.35),0x26212e);
    }
    quad(point(.98,-half,-thickness*.34),point(.98,half,-thickness*.34),point(.98,half,thickness*.34),point(.98,-half,thickness*.34),0x79303c);
  }
  // Offset the three pointed arches in depth. Leave breaks in the return
  // strokes, like the interrupted channels on the lower half of the crest.
  for(let i=0;i<3;i++) {
    const r=1.30-.28*i, peak=3.28-.30*i, z=-.13*i;
    const width=.26-i*.042;
    bar(.015,peak,r*.65,peak-r*.65,width,z,.16);
    bar(r*.69,peak-r*.69,r,peak-r,width,z,.16);
    bar(r,peak-r,r*.69,peak-r*1.31,.15-i*.015,z,.13);
    bar(r*.64,peak-r*1.36,r*.40,peak-r*1.60,.14-i*.014,z,.13);
    if(i===1)bar(r*.35,peak-r*1.65,.025,peak-r*1.98,.10,z,.10);
  }
  bar(.47,1.57,.74,1.30,.12,.08,.13);
  bar(.74,1.30,1.18,1.74,.12,.08,.13);
  // Unequal crown splinters and chipped infill break the repeated arches.
  triangle([side*.04,3.34,-.12],[side*.16,3.15,-.12],[side*(side<0?.14:.09),side<0?3.75:3.52,-.20],0x272432);
  triangle([side*.26,3.16,-.14],[side*.48,2.93,-.15],[side*.36,3.39,-.20],0x40323d);
  triangle([side*.94,1.91,.01],[side*1.18,2.19,.01],[side*.98,1.72,.02],0x853640);
  triangle([side*.55,1.65,.06],[side*.82,1.43,.06],[side*.73,1.40,.06],0xbf4346);
  bar(.78,2.67,.83,2.94,.065,-.22,.10);
  bar(1.35,.05,1.38,.83,.21,.03,.23);
  bar(.95,.04,.98,.42,.12,.19,.18);
  return surface(vertices,colors);
}

function smokeWing(side) {
  const vertices=[],colors=[],inks=[new Color(0x323341),new Color(0x818494),new Color(0x5b5669)];
  // Three tapered, folded wisps sweep along the outside edge of the crest.
  for(let j=0;j<3;j++){
    const prev=[];
    for(let i=0;i<=22;i++){
      const t=i/22, flare=Math.sin(Math.PI*t), wave=Math.sin((t*2.4+j*.34)*Math.PI);
      const x=side*(.58+.18*j+(.81+.14*j)*t+.15*wave*flare);
      const y=.06+(1.44+.23*j)*t+.12*Math.sin(t*Math.PI*2+j*.3);
      const z=.16-.12*j-.27*t+.20*Math.sin(t*4+j*.55);
      const width=(.078+.028*j)*Math.max(0,flare)**.74;
      const row=[[x-side*width,y,z],[x,y+.026*flare,z+.075*flare],[x+side*width,y+.075*flare,z]];
      if(i) for(let k=0;k<2;k++) {
        vertices.push(...prev[k],...row[k],...prev[k+1],...row[k],...row[k+1],...prev[k+1]);
        const c=inks[(k+j)%3];for(let n=0;n<6;n++)colors.push(c.r,c.g,c.b);
      }
      prev.splice(0,prev.length,...row);
    }
  }
  return surface(vertices,colors,true);
}

export function buildChimeraArray(parent) {
  const root=new Group();
  root.position.z=-.68;
  const wings=[-1,1].map(side=>{
    const wing=new Group(),smoke=smokeWing(side);
    wing.add(crestWing(side),smoke);root.add(wing);
    return {side,wing,smoke};
  });
  root.visible=false;parent.add(root);
  return {root,wings};
}

export function placeChimeraArray(array,charge,release,fan) {
  const opened=charge*charge*(3-2*charge);
  const close=release*release;
  array.root.scale.set(.60+.40*opened+.12*release,(.32+.68*opened)*(1-close),1);
  for(const {side,wing,smoke} of array.wings) {
    wing.rotation.y=side*(.27*(1-opened)+(fan ? .16+.46*release : -.11*release));
    wing.position.x=side*((fan ? .15 : .04)*opened+.24*release);
    wing.position.y=-.04*release;
    smoke.rotation.z=-side*(.12*opened+.19*release);
    smoke.material.opacity=(.13+.31*opened)*(1-close);
  }
}
