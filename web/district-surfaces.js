// Optical finishes are attached to landmark batches. Geometry stays shared.
import { weatherFinish } from "./arena-weather.js";

const sails={
  position:`float flutter=sin(districtTime*1.17+weatherWorld.x*.13+weatherLocal.y*4.);
    transformed.z+=.13*flutter*clamp(weatherLocal.x,0.,1.);`,
  light:`float back=1.-abs(dot(normalize(vViewPosition),normal));
    outgoingLight+=vec3(.28,.19,.075)*(.3+.7*back)*clamp(weatherLocal.y+.32,0.,1.);`
};
const flag={
  position:`float loose=clamp(weatherLocal.x+.5,0.,1.);
    transformed.z+=loose*(.16*sin(4.*loose-districtTime*2.2+weatherWorld.z*.1)+.043*sin(9.*loose-districtTime*2.9));`,
  light:`float band=1.-smoothstep(.018,.045,abs(abs(weatherLocal.y)-.37));
    float diamond=abs(weatherLocal.x+.15)+abs(weatherLocal.y);
    float emblem=1.-smoothstep(.024,.055,abs(diamond-.18));
    outgoingLight=mix(outgoingLight,vec3(.94,.81,.53),.84*max(band,emblem));`
};
const academy={
  deck:{light:`float sunward=smoothstep(.45,1.1,dot(outgoingLight,vec3(.3,.6,.1)));
    outgoingLight*=mix(vec3(.985,1.018,1.00),vec3(1.035,1.028,.975),sunward);`},
  blossom:{position:`transformed.x+=.028*sin(weatherWorld.z*.16+districtTime*1.15)*(.6+weatherLocal.y);
    transformed.z+=.016*cos(weatherWorld.x*.23+districtTime*.85);`},
  windows:{light:`vec2 cell=fract(vMapUv*vec2(13.,6.));float glass=smoothstep(.012,.09,diffuseColor.b-diffuseColor.r+.04)*(1.-smoothstep(.19,.48,diffuseColor.r));
    vec3 v=normalize(vViewPosition);vec2 back=cell+v.xy*.19;
    float jamb=smoothstep(.02,.11,min(min(back.x,back.y),min(1.-back.x,1.-back.y)));
    outgoingLight=mix(outgoingLight,vec3(.055,.095,.15)+vec3(.18,.15,.095)*jamb*(.55+.45*cell.y),glass*.65);
    outgoingLight+=glass*vec3(.095,.16,.19)*smoothstep(.62,1.,cell.y+.18*v.x);`},
  clock:{light:`float r=length(weatherLocal.xy);
    float brass=smoothstep(.39,.435,r)*(1.-smoothstep(.485,.5,r));
    outgoingLight+=brass*vec3(.70,.44,.15)*(.36+.64*smoothstep(-.18,.25,weatherLocal.y));`},
  pennant:flag
};
const sandRoot=`float bank=.78+.32*sin(weatherWorld.x*.67+weatherWorld.z*.29)+.23*cos(weatherWorld.z*.86);
  float drift=1.-smoothstep(.0,1.0,weatherWorld.y-bank);
  outgoingLight=mix(outgoingLight,vec3(.61,.329,.156)*(.93+.07*sin(weatherWorld.x*5.+weatherWorld.z)),.65*drift);`;
const desert={
  lamp:{light:`outgoingLight*=1.+.50*smoothstep(5.,7.,weatherWorld.y)*pow(max(0.,cos(districtTime*2.4)),8.);`},
  mesa:{light:`float band=.5+.5*sin(weatherWorld.y*2.7+1.3*sin(weatherWorld.x*.26));
    outgoingLight*=mix(vec3(.78,.69,.84),vec3(1.19,1.04,.88),band); `+sandRoot},
  fieldWall:{light:sandRoot},facade:{light:sandRoot},
  reflector:{light:`float sweep=cos(atan(weatherLocal.z,weatherLocal.x)-districtTime*.24);
    outgoingLight+=vec3(.21,.17,.095)*smoothstep(.97,.997,sweep)*(1.-smoothstep(.94,1.,length(weatherLocal.xz)));`},
  deck:{light:`float crest=sin(weatherWorld.x*.51+weatherWorld.z*.24+.82*sin(weatherWorld.z*.18));
    float dust=sin(weatherWorld.z*1.7+weatherWorld.x*.35-districtTime*.7+.65*crest);
    outgoingLight+=vec3(.077,.040,.008)*smoothstep(.57,.91,crest)*(.56+.44*smoothstep(.64,.94,dust));
    float wind=sin(weatherWorld.x*4.1+2.*sin(weatherWorld.z*.7)+weatherWorld.z);
    float aa=1.-smoothstep(.32,1.4,fwidth(wind));outgoingLight*=1.+.047*aa*wind;
    float crystal=sin(weatherWorld.x*91.+weatherWorld.z*33.)*sin(weatherWorld.z*76.);
    outgoingLight+=vec3(.19,.13,.06)*smoothstep(.93,.99,crystal)*aa*(1.-smoothstep(.18,.55,fwidth(weatherWorld.x)*90.));`}
};
const maritime={
  sail:sails,pennant:flag,pierPlank:{light:`float grain=sin(weatherLocal.z*46.+sin(weatherLocal.x*6.));
    float gap=abs(fract(weatherWorld.x*1.95+weatherWorld.z*.42)-.5);
    outgoingLight*=.92+.045*grain-.24*(1.-smoothstep(.014,.052+fwidth(gap),gap));`}
};
const wind={
  lamp:{light:`float beacon=smoothstep(12.,16.,weatherWorld.y);outgoingLight*=1.+.8*beacon*pow(max(0.,cos(districtTime*2.4)),8.);`},
  solar:{light:`vec2 cell=abs(fract(weatherLocal.xz*vec2(17.,9.)+.5)-.5);
    float trace=1.-smoothstep(.018,.062+fwidth(cell.x),min(cell.x,cell.y));
    float angle=1.-abs(dot(normalize(vViewPosition),normal));
    outgoingLight=mix(outgoingLight*vec3(.70,.78,1.24)+vec3(.03,.024,.11)*angle,vec3(.18,.28,.40),trace*.78);`},
  deck:{light:`float mark=abs(abs(weatherWorld.z+.08*weatherWorld.x)-2.9);
    float tread=(1.-smoothstep(.12,.26,mark))*(.4+.6*smoothstep(-.5,.7,sin(weatherWorld.x*1.8)));
    outgoingLight*=1.-.22*tread*(1.-smoothstep(16.,39.,abs(weatherWorld.x)));`}
};
const harbor={
  deck:{light:`vec2 p=weatherWorld.xz;float wetMask=sin(p.x*.26+.5*sin(p.y*.40))+.69*cos(p.y*.42+p.x*.09);
    float pool=smoothstep(.13,.48,wetMask);
    vec3 eye=normalize(vViewPosition);float angle=pow(1.-abs(dot(normal,eye)),2.);
    float ripple=sin(p.y*4.1+p.x*1.1+districtTime*1.65);
    float aurora=.5+.5*cos(p.y*.065+2.4*sin(p.x*.08)+ripple*.10+districtTime*.06);
    float lamp=pow(max(0.,cos(p.x*.32+p.y*.085+ripple*.075)),28.);
    vec3 reflection=mix(vec3(.027,.058,.102),vec3(.060,.39,.31),aurora*aurora)+lamp*vec3(.81,.39,.10);
    outgoingLight=mix(outgoingLight,outgoingLight*.54+reflection*(.31+.79*angle),pool*.83);`},
  panel:{light:`float rust=sin(weatherLocal.x*53.+sin(weatherLocal.z*31.));
    float streak=smoothstep(.72,.97,rust)*(1.-smoothstep(-.32,.42,weatherLocal.y));
    outgoingLight=mix(outgoingLight,vec3(.24,.095,.047),.19*streak);
    float chip=1.-smoothstep(.005,.020,abs(abs(weatherLocal.y)-.49));
    outgoingLight+=chip*vec3(.17,.16,.13)*smoothstep(-.3,.6,rust);`}
};
const kiln={
  mirror:{light:`vec2 q=weatherLocal.xy;
    float frame=smoothstep(.47,.49,max(abs(q.x),abs(q.y)));
    float sky=clamp(.5+.56*q.y+.4*normalize(vViewPosition).x,0.,1.);
    float sun=exp2(-70.*pow(q.y+.19*q.x-.09,2.));
    outgoingLight=mix(outgoingLight*.65+mix(vec3(.14,.071,.13),vec3(.79,.37,.12),sky)*.46+sun*vec3(.48,.23,.061),vec3(.26,.26,.27),frame*.96);`},
  lamp:{light:`float tower=smoothstep(24.,26.,weatherWorld.y);
    outgoingLight+=vec3(.74,.28,.037)*tower*(.67+.33*sin(districtTime*2.3+weatherWorld.y));`},
  fieldWall:{light:`float slit=abs(fract(weatherWorld.y*2.5)-.5);
    float vent=1.-smoothstep(.035,.074+fwidth(slit),slit);
    outgoingLight+=vec3(.40,.12,.021)*vent*smoothstep(.18,.33,abs(weatherLocal.x))*(1.-smoothstep(.22,.4,abs(weatherLocal.y)));`}
};
const orbit=`float angle=districtTime*.13;float pitch=.10*sin(districtTime*.17);
  transformed.xy=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch))*transformed.xy;
  transformed.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*transformed.xz;`;
const prism={
  dome:{light:`vec3 ray=reflect(-normalize(vViewPosition),normal);
    float nebula=pow(max(0.,1.-abs(ray.y+.38*ray.x+.10)*2.2),3.);
    float spark=pow(max(0.,sin(weatherLocal.x*130.)*sin(weatherLocal.z*162.)),20.)/(1.+fwidth(weatherLocal.x)*370.);
    outgoingLight+=vec3(.21,.10,.38)*nebula+vec3(.39,.46,.67)*spark;`},
  hoop:{position:orbit,normal:orbit.replaceAll("transformed","objectNormal")},
  facet:{position:orbit,normal:orbit.replaceAll("transformed","objectNormal"),light:`
    float core=pow(1.-min(1.,abs(weatherLocal.x)+.55*abs(weatherLocal.z)),3.);
    outgoingLight+=vec3(.19,.59,.80)*core*(.75+.25*sin(districtTime*1.5+weatherLocal.y*4.));`},
  deck:{light:`float radius=length(weatherWorld.xz);float lane=min(abs(radius-12.),min(abs(radius-22.),abs(radius-36.)));
    vec3 incident=normalize(weatherWorld-cameraPosition);
    vec3 ray=reflect(incident,vec3(0.,1.,0.));
    float grazing=1.-ray.y;
    float milky=exp2(-36.*pow(ray.z+.46*ray.x-.23,2.));
    float grain=sin(weatherWorld.x*1.1+weatherWorld.z*.53);
    float vein=abs(sin(.16*weatherWorld.x+.09*weatherWorld.z+.44*grain));
    outgoingLight*=1.-.055*(1.-smoothstep(.012,.060+fwidth(vein),vein));
    outgoingLight+=grazing*grazing*(vec3(.021,.028,.074)+vec3(.16,.12,.29)*milky*(.75+.25*grain));
    vec2 starUV=ray.xz*43.+ray.y*vec2(8.,13.);
    vec2 pixel=fract(starUV)-.5;
    float cell=fract(sin(dot(floor(starUV),vec2(41.1,17.3)))*7193.);
    float width=max(.06,max(fwidth(starUV.x),fwidth(starUV.y)));
    float star=(1.-smoothstep(.025,.10+width,length(pixel)))/(1.+5.*width*width);
    outgoingLight+=vec3(.28,.30,.49)*star*step(.94,cell)*grazing*grazing*milky;
    float wave=.5+.5*sin(atan(weatherWorld.z,weatherWorld.x)*3.+districtTime*.62+radius);
    outgoingLight+=vec3(.22,.42,.77)*(1.-smoothstep(.055,.17+fwidth(lane),lane))*wave;`}
};
const race={
  pennant:flag,
  scoreboard:{light:`
    #if __VERSION__ >= 300
      float scan=.5+.5*sin(weatherLocal.y*440.-districtTime*2.);
      outgoingLight*=.90+.12*scan/(1.+fwidth(weatherLocal.y)*250.);
    #else
      outgoingLight*=.95;
    #endif
    float led=1.-smoothstep(.015,.033,length((weatherLocal.xy-vec2(.43,.38))*vec2(1.,.4)));
    outgoingLight+=led*vec3(.18,.85,.52)*(.55+.45*cos(districtTime*2.));`},
  seating:{light:`vec2 seat=floor(weatherLocal.xz*vec2(48.,6.));float lamp=fract(sin(dot(seat,vec2(41.1,73.7)))*18954.48);
    float star=smoothstep(.967,.997,lamp);outgoingLight+=star*mix(vec3(.34,.51,.73),vec3(.75,.44,.22),fract(lamp*37.));
    outgoingLight*=mix(vec3(.82,.85,.93),vec3(1.07,.92,.90),lamp);`},
  deck:{light:`float r=length(weatherWorld.xz);
    float wet=smoothstep(.4,1.1,sin(weatherWorld.x*.27)+cos(weatherWorld.z*.33));
    outgoingLight=mix(outgoingLight,outgoingLight*.86+vec3(.081,.072,.12),wet*.49);
    outgoingLight+=vec3(.029,.041,.057)*wet*smoothstep(.73,.86,r/DISTRICT_RADIUS)*(1.-abs(dot(normal,normalize(vViewPosition))));
    float grid=(1.-smoothstep(.06,.18,abs(weatherWorld.z)))*step(0.,weatherWorld.x);
    outgoingLight+=vec3(.46,.52,.52)*grid*smoothstep(.70,.78,r/DISTRICT_RADIUS);`}
};
const finishes={verdant_vault:academy,tidal_lock:maritime,cloud_harvest:wind,polar_dock:harbor,
  solar_kiln:kiln,dune_array:desert,prism_relay:prism,lunar_velodrome:race};
export function districtSurface(material,id,shape,time,radius){
  const effect=finishes[id]?.[shape];if(!effect)return;
  const light=effect.light?.replaceAll("DISTRICT_RADIUS",radius.toFixed(1));
  weatherFinish(material,id+"-"+shape,time,{...effect,light});
}
