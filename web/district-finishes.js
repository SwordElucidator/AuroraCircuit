// Landmark-specific finishes. All lighting runs in linear space before fog.
import { CanvasTexture, Color, MeshBasicMaterial, RepeatWrapping, SRGBColorSpace } from "three";

function finish(material,key,fragment,vertex=""){
  const previous=material.onBeforeCompile,previousKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>previousKey+"-"+key;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.vertexShader="varying vec3 finishPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nfinishPoint=position;"+vertex);
    shader.fragmentShader="varying vec3 finishPoint;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",fragment+"\n#include <opaque_fragment>");
  };
}
// A mipmapped petal tile stays legible on a close tree and filters to pink
// canopy colour in the distance. Duplicate border sprays so the tile repeats.
function blossomPaint(){
  const canvas=document.createElement("canvas");canvas.width=canvas.height=256;
  const g=canvas.getContext("2d");g.fillStyle="#090909";g.fillRect(0,0,256,256);
  let seed=8227;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<155;i++){
    const x=random()*256,y=random()*256,r=2.2+random()*5.7,angle=random()*Math.PI*2;
    const shade=Math.round(82+random()*169);
    for(const ox of [-256,0,256])for(const oy of [-256,0,256]){
      if(x+ox < -10 || x+ox>266 || y+oy < -10 || y+oy>266)continue;
      g.save();g.translate(x+ox,y+oy);g.rotate(angle);g.fillStyle="rgb("+[shade,shade,shade].join(",")+")";
      for(let j=0;j<5;j++){
        g.rotate(Math.PI*2/5);g.beginPath();g.ellipse(0,-r*.66,r*.36,r*.61,0,0,Math.PI*2);g.fill();
      }
      g.fillStyle="#343434";g.fillRect(-.6,-.6,1.2,1.2);g.restore();
    }
  }
  const map=new CanvasTexture(canvas);map.wrapS=map.wrapT=RepeatWrapping;return map;
}
export function finishLandmark(material,stage,shape){
  if(stage==="verdant_vault" && shape==="blossom"){
    const petals=blossomPaint();
    material.addEventListener("dispose",()=>petals.dispose());
    finish(material,"petals",`
      float veins=sin(finishPoint.x*19.+finishPoint.y*15.)*sin(finishPoint.z*13.-finishPoint.y*5.);
      vec3 n=normalize(vNormal),eye=normalize(vViewPosition);
      float through=.55;
      #if NUM_DIR_LIGHTS > 0
        through=.25+.75*pow(max(0.,dot(-eye,directionalLights[0].direction)),2.);
      #endif
      float edge=pow(1.-abs(dot(n,eye)),1.4),crown=smoothstep(-.5,.7,finishPoint.y);
      outgoingLight*=vec3(1.05,.78,.91)*(.94+.08*veins);
      float sprays=texture2D(petalPaint,vPetalUV*vec2(4.,2.)).r;
      outgoingLight+=sprays*vec3(.48,.30,.32)*(.52+.48*crown);
      outgoingLight+=vec3(.63,.19,.24)*(.18+.82*through)*(.24+.76*edge)*(.55+.45*crown);
    `);
    const shade=material.onBeforeCompile;
    material.onBeforeCompile=function(shader,r){
      shade.call(this,shader,r);shader.uniforms.petalPaint={value:petals};
      shader.vertexShader="attribute vec2 petalCoord; varying vec2 vPetalUV;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPetalUV=petalCoord;");
      shader.fragmentShader="uniform sampler2D petalPaint; varying vec2 vPetalUV;\n"+shader.fragmentShader;
    };
  }else if(stage==="verdant_vault" && shape==="facade"){
    finish(material,"academy-walls",`outgoingLight+=diffuseColor.rgb*vec3(.14,.072,.023)*smoothstep(-.42,.43,finishPoint.y);`);
  }else if(stage==="dune_array" && shape==="reflector"){
    finish(material,"dish-panels",`
      float angle=atan(finishPoint.z,finishPoint.x);
      float rib=abs(fract(angle*2.54648+.5)-.5);
      float joint=1.-smoothstep(.009,.035+fwidth(rib),rib);
      float incidence=abs(dot(normal,normalize(vViewPosition)));
      outgoingLight=mix(outgoingLight*vec3(.88,.98,1.08),vec3(.20,.29,.32),joint*.68);
      outgoingLight+=vec3(.38,.38,.28)*pow(1.-incidence,2.);
      outgoingLight+=vec3(.055,.060,.054)*smoothstep(.48,.87,cos(angle-.7));
    `);
  }else if(stage==="dune_array" && shape==="platform"){
    finish(material,"wind-ripples",`
      float ripple=cos(surfacePoint.x*2.4+1.65*sin(surfacePoint.z*.63)+surfacePoint.z*1.1);
      float erosion=sin(surfacePoint.x*.32+surfacePoint.z*.12);
      outgoingLight*=.96+.068*ripple/(1.+fwidth(ripple))+.075*erosion;
      outgoingLight+=vec3(.13,.061,.018)*smoothstep(26.,90.,length(surfacePoint.xz));
    `);
  }else if(stage==="prism_relay" && shape==="dome"){
    finish(material,"dome-glazing",`
      vec3 p=normalize(finishPoint);
      vec2 cell=vec2(atan(p.z,p.x)*2.54648,acos(clamp(p.y,0.,1.))*3.82);
      vec2 seam=abs(fract(cell+.5)-.5);
      float frame=1.-smoothstep(.012,.038,min(seam.x,seam.y));
      float glancing=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.);
      outgoingLight=mix(outgoingLight*vec3(.38,.64,1.13)+vec3(.035,.072,.16)*(1.+glancing),vec3(.24,.28,.41),frame*.82);
      outgoingLight+=vec3(.23,.43,.68)*glancing*(1.-frame);
    `);
  }else if(stage==="cloud_harvest" && shape==="bluff"){
    finish(material,"cloud-bank",`
      float rolling=.14*sin(finishPoint.x*11.+finishPoint.z*4.)+.085*sin(finishPoint.z*19.);
      float mist=1.-smoothstep(-.56,-.04,finishPoint.y+rolling);
      outgoingLight=mix(outgoingLight,vec3(.65,.84,.98),.76*mist);
    `);
  }
}
export function finishDeck(material,stage,radius){
  if(stage==="dune_array"){
    finish(material,"quartz",`
      vec2 sand=finishPoint.xy*19.;vec2 grainCell=floor(sand);
      float fleck=fract(sin(dot(grainCell,vec2(17.73,43.11)))*4375.61);
      float close=1.-smoothstep(.22,.9,max(fwidth(sand.x),fwidth(sand.y)));
      #if NUM_DIR_LIGHTS > 0
        vec3 reflected=reflect(-normalize(vViewPosition),normal);
        float flash=smoothstep(.10,.96,dot(reflected,directionalLights[0].direction)+fleck*.63);
        vec2 crystal=fract(sand)-.5-.32*vec2(fract(fleck*19.)-.5,fract(fleck*73.)-.5);
        float footprint=max(fwidth(sand.x),fwidth(sand.y));
        float speck=(1.-smoothstep(.045,.16+min(.12,footprint),length(crystal)))/(1.+4.*footprint);
        outgoingLight+=vec3(.70,.47,.22)*smoothstep(.84,.99,fleck)*flash*close*speck;
      #endif
      outgoingLight+=vec3(.115,.046,.012)*smoothstep(22.,75.,length(finishPoint.xy));
    `);
  }else if(stage==="prism_relay" || stage==="lunar_velodrome"){
    const circuit=stage==="lunar_velodrome";
    finish(material,circuit?"race-lines":"astral-lines",circuit?`
      float radius=length(finishPoint.xy);
      float stripe=abs(fract((radius-${(radius-6).toFixed(1)}-.78)/1.6+.5)-.5);
      float paint=(1.-smoothstep(.026,.068+fwidth(stripe),stripe))*smoothstep(${radius-14}.,${radius-12}.,radius)*(1.-smoothstep(${radius-5}.,${radius-4}.,radius));
      outgoingLight+=vec3(.61,.62,.48)*paint;
    `:`
      float r=length(finishPoint.xy);
      float line=min(abs(r-12.),min(abs(r-22.),abs(r-36.)));
      outgoingLight+=vec3(.16,.48,.57)*(1.-smoothstep(.038,.12+fwidth(r),line));
    `);
  }
}
export function raceBoard(){
  const canvas=document.createElement("canvas");canvas.width=768;canvas.height=256;
  const ctx=canvas.getContext("2d");ctx.fillStyle="#142438";ctx.fillRect(0,0,768,256);
  ctx.fillStyle="#ffb871";ctx.fillRect(19,20,7,217);ctx.font="bold 31px monospace";
  ctx.fillText("LUNAR  /  TRACK TIMING",47,56);
  ctx.fillStyle="#bcfff2";ctx.font="bold 94px monospace";ctx.fillText("01:38.72",40,157);
  ctx.fillStyle="#f3ad80";ctx.font="bold 32px monospace";ctx.fillText("LAP 03 / 04     HEAT 02",46,218);
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  return new MeshBasicMaterial({map,color:new Color(1.35,1.35,1.35)});
}
