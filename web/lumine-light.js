import * as T from "three";

// Positions are in the authored mesh's units, with +Z at the nose. Field
// ribbons grow along +Y. The same pattern follows the hand through the release.
const elements = {
  hydro: {
    dye:0x29caff, hot:0xe5ffff, wake:3.9, width:1.18,
    flow:`float swell=sin(z*3.-t*4.8+theta);
      float current=crest(theta*2.+z*5.-t*8.+1.25*swell);
      float crossing=crest(z*8.+theta+t*4.4+.9*sin(theta*2.-t*3.));
      float caustic=abs(sin(theta*2.+z*5.-t*6.+1.7*sin(theta-z*2.+t*2.)));
      float lace=1.-smoothstep(.016,.14,caustic);
      stream=max(current,.63*crossing)+.80*lace;
      base=mix(base*vec3(.45,.72,1.),base,.48+.47*swell);
      light+=.41*pow(facing,5.)+.63*rim+.09*swell;`,
    trail:`strand=filament(y-.20*sin(x*3.8+t*7.),.068)+.50*filament(y+.29*cos(x*2.6+t*5.),.045);
      sparks=beads(x,y,t,.48);`,
  },
  wind: {
    dye:0x38f6bd, hot:0xe0fff6, wake:3.5, width:1.20,
    flow:`stream=crest(theta+z*5.-t*9.)+.34*crest(theta*2.-z*3.+t*6.);
      light+=.23*rim+.22*pigment.g;`,
    trail:`strand=filament(y-.38*sin(2.7*x+t*5.),.10)+.66*filament(y+.36*sin(2.7*x+t*5.+.85),.062);`,
  },
  geo: {
    dye:0xffb32d, hot:0xfff2b8, wake:2.4, width:1.06,
    flow:`float crystal=smoothstep(.46,.83,pigment.r);
      float joint=sin(p.x*5.+abs(p.y*.6+z)*4.);
      float seam=1.-smoothstep(.025,.12,abs(joint));
      stream=(crystal+.7*seam)*crest(z*6.-t*5.+p.y*2.);
      light*=.17+.69*crystal;
      light+=.30*crystal+.52*seam;
      base*=.50+.50*crystal;`,
    trail:`strand=.27*filament(y,.095);
      sparks=beads(x,y,t*.72,.71);`,
  },
  electro: {
    dye:0xbe70ff, hot:0xffeeff, wake:4.2, width:.78,
    flow:`stream=crest(z*4.5-t*14.+p.x*2.)+.36*crest(z*9.-t*16.);
      light+=.21+.25*rim;`,
    trail:`float zig=abs(fract(x*.91+t*2.)-.5)*1.28-.32;
      strand=filament(y-zig,.053)+.42*filament(y+zig*.78-.14,.029)*smoothstep(.3,.65,sin(x*4.-t*11.));`,
  },
  dendro: {
    dye:0xa1f645, hot:0xf4ffbf, wake:3., width:.92,
    flow:`float vein=abs(p.x-.11*sin((z+1.)*1.55));
      float ribs=1.-smoothstep(.025,.10,abs(sin((z-vein*1.8)*9.)));
      stream=crest(z*6.-t*7.-vein*10.)*(.55+.45*ribs);
      light+=.50*exp(-10.*vein)+.19*ribs;`,
    trail:`float stem=.13*sin(3.*x+t*5.);
      float sprig=fract(-x*.9-t*.9);
      strand=filament(y-stem,.056)+.51*filament(abs(y-stem)-sprig*.43,.039)*(1.-smoothstep(.44,.88,sprig));`,
  },
  cryo: {
    dye:0x62cdff, hot:0xecffff, wake:3.7, width:.88,
    flow:`float facet=dot(normalize(normalView),vec3(.46,.61,.64));
      stream=crest(z*5.-t*6.5+facet*3.);
      light+=.20*rim+.30*smoothstep(.2,.8,facet);`,
    trail:`float glint=pow(.5+.5*cos(x*7.+t*8.),5.);
      strand=.83*filament(y,.080)+glint*(filament(y-.20+x*.035,.047)+.7*filament(y+.23,.038));`,
  },
  pyro: {
    dye:0xff6c23, hot:0xffefa3, wake:4.6, width:1.20,
    flow:`float lick=theta*2.+z*4.+t*8.+1.6*sin(z*3.+t*5.-theta);
      stream=crest(lick)+.33*crest(z*7.+theta-t*6.);
      base=mix(base*vec3(1.,.53,.43),base,.5+.5*sin(lick));
      light+=.48*smoothstep(-.55,.45,z)+.19*facing;`,
    trail:`float lick=.23*sin(x*3.+t*7.)+.10*sin(x*6.-t*8.);
      strand=filament(y-lick,.18)+.67*filament(y+.28*sin(x*3.6+t*8.),.080);
      sparks=.78*beads(x,y,t*1.3,.85);`,
  },
};

const surfaceVertex = `
  varying vec3 p,pigment,normalView,eye;
  void main(){
    vec4 mv=modelViewMatrix*vec4(position,1.);
    p=position; pigment=color; normalView=normalMatrix*normal; eye=-mv.xyz;
    gl_Position=projectionMatrix*mv;
  }`;

export function elementSurface(element,field) {
  const {dye,hot,flow}=elements[element]??elements.pyro;
  const wind=element==="wind";
  const material=new T.ShaderMaterial({
    uniforms:{dye:{value:new T.Color(dye)}, hot:{value:new T.Color(hot)}, tick:{value:0}},
    vertexColors:true, side:T.DoubleSide, toneMapped:false,
    transparent:wind, depthWrite:!wind, forceSinglePass:true,
    vertexShader:surfaceVertex, fragmentShader:`
      varying vec3 p,pigment,normalView,eye;
      uniform vec3 dye,hot;
      uniform float tick;
      float crest(float phase){return pow(.5+.5*cos(phase),5.);}
      void main(){
        vec3 axis=${field?"p.xzy":"p"};
        float z=axis.z, theta=atan(axis.y,axis.x+.00001), t=tick/60.;
        float facing=clamp(abs(dot(normalize(normalView),normalize(eye))),0.,1.);
        float rim=(1.-facing)*(1.-facing);
        float pale=min(pigment.r,min(pigment.g,pigment.b));
        vec3 base=mix(dye,pigment,.33)*(.72+.32*facing);
        float stream=0.,light=.09+.36*pale;
        ${flow}
        float energy=clamp(light+.67*stream,0.,1.);
        vec3 lit=mix(base,hot,energy*energy);
        gl_FragColor=vec4(lit+dye*(.14+.20*stream),${wind?(field?".53+.38*energy":".74+.24*energy"):"1."});
        #include <colorspace_fragment>
      }`,
  });
  material.userData.reusable=true;
  return material;
}

// A soft wake follows the projection of the flight axis. Seen nose-on it
// foreshortens into a small fringe. Its depth follows the actual projectile.
const wakeQuad=new T.PlaneGeometry(2,2);
wakeQuad.boundingSphere=new T.Sphere(new T.Vector3(),5.5);
wakeQuad.userData.reusable=true;
const wakes=new Map();
export function elementWake(element) {
  if(!wakes.has(element)){
    const {dye,hot,wake,width,trail}=elements[element]??elements.pyro;
    const material=new T.ShaderMaterial({
      uniforms:{dye:{value:new T.Color(dye)},hot:{value:new T.Color(hot)},extent:{value:new T.Vector2(wake,width)},tick:{value:0}},
      transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
      toneMapped:false,side:T.DoubleSide,forceSinglePass:true,
      vertexShader:`
        uniform vec2 extent;
        uniform float tick;
        varying vec2 samplePos;
        varying float sideView,along;
        void main(){
          vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
          vec3 shaft=modelViewMatrix[2].xyz, eye=normalize(-center.xyz);
          vec3 azimuth=shaft-eye*dot(shaft,eye);
          sideView=clamp(length(azimuth)/max(.0001,length(shaft)),0.,1.);
          vec3 right=sideView>.001 ? normalize(azimuth) : normalize(vec3(1.,0.,0.)-eye*eye.x);
          vec3 across=normalize(cross(eye,right));
          float scale=length(modelViewMatrix[0].xyz),w=extent.y;
          float tail=mix(w,extent.x,sideView*smoothstep(0.,4.,max(tick,0.)));
          float front=mix(w,1.85,sideView);
          along=uv.x;
          samplePos=vec2(mix(-tail,front,uv.x),position.y*w*1.65);
          vec3 offset=(right*samplePos.x+across*samplePos.y)*scale;
          // The attenuated depth slope avoids dragging an end-on halo through the target.
          center.xyz+=offset+eye*dot(normalize(shaft),eye)*samplePos.x*sideView*scale;
          gl_Position=projectionMatrix*center;
        }`,
      fragmentShader:`
        uniform vec3 dye,hot;
        uniform vec2 extent;
        uniform float tick;
        varying vec2 samplePos;
        varying float sideView,along;
        float filament(float offset,float width){return exp(-abs(offset)/width);}
        float beads(float x,float y,float t,float spread){
          float cell=x*1.37+t*3.1, id=floor(cell);
          float lane=spread*sin(id*12.7+1.9);
          vec2 delta=vec2((fract(cell)-.5)*.75,y-lane);
          return exp(-175.*dot(delta,delta));
        }
        void main(){
          float x=samplePos.x,y=samplePos.y/extent.y,t=tick/60.;
          float tail=max(-x,0.)/extent.x;
          float fall=1.-smoothstep(.1,1.,tail);
          float head=exp(-2.9*(x*x+y*y));
          float mist=exp(-2.4*y*y-1.9*max(x,0.)*max(x,0.))*fall;
          float strand=0.,sparks=0.;
          ${trail}
          float ripple=.56+.44*cos(x*5.+t*9.);
          float fade=smoothstep(-.1,.95,-x)*fall*sideView;
          float detail=fade*((.58+.30*ripple)*strand+.86*sparks);
          float alpha=.36*head+.23*mist+detail;
          alpha*=1.-smoothstep(1.05,1.62,abs(y));
          alpha*=smoothstep(0.,.13,along)*(1.-smoothstep(.88,1.,along));
          gl_FragColor=vec4(mix(dye,hot,smoothstep(.19,.91,detail)),1.);
          #include <colorspace_fragment>
          // Partial extinction keeps cyan and violet visible over sunlit grass.
          float coverage=min(.94,alpha);
          gl_FragColor.rgb*=coverage;
          gl_FragColor.a=coverage*.64;
        }`,
    });
    material.userData.reusable=true;
    wakes.set(element,material);
  }
  return new T.Mesh(wakeQuad,wakes.get(element));
}

// Reused by many bolts and both split-screen cameras. Refresh for each draw,
// even if the preceding bolt used exactly the same material and GPU program.
export function syncElementTick(renderer,scene,camera,geometry,material) {
  material.uniforms.tick.value=this.parent.userData.lightTick;
  material.uniformsNeedUpdate=true;
}
