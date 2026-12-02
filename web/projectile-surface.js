// Physical projectile parts use +Z for travel and share one baked draw per body.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const enamel = 0, metal = 1, ice = 2, light = 3;
export const plasma = 4, crystalGlow = 5, darkRunic = 6, holoTech = 7;
const tau = Math.PI * 2;

export class ProjectileModel {
  pieces = [];
  part(geometry, color, finish = metal) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const count = g.attributes.position.count, tint = new T.Color(color);
    const rgb = new Float32Array(count * 3), surfaces = new Float32Array(count);
    const original = g.attributes.color;
    for (let i = 0; i < count; i++) {
      const shade = original ? original.getX(i) : 1;
      rgb[i*3] = tint.r * shade;
      rgb[i*3+1] = tint.g * shade;
      rgb[i*3+2] = tint.b * shade;
    }
    g.deleteAttribute("uv");
    g.setAttribute("color", new T.BufferAttribute(rgb, 3));
    g.setAttribute("finish", new T.BufferAttribute(surfaces.fill(finish), 1));
    this.pieces.push(g);
    return g;
  }
  build() {
    const g = mergeGeometries(this.pieces);
    g.userData.reusable = true;
    return g;
  }
  turned(profile, color, finish = metal, sides = 24) {
    const points = profile.map(([z, radius]) => new T.Vector2(radius, z));
    return this.part(new T.LatheGeometry(points, sides).rotateX(Math.PI/2), color, finish);
  }
  hoop(radius, thickness, z, color, tilt = 0, arc = tau, finish = metal) {
    const g = new T.TorusGeometry(radius, thickness, 6, 36, arc);
    return this.part(g.rotateX(tilt).translate(0, 0, z), color, finish);
  }
  gem(radius, length, color, sides = 7, finish = ice) {
    // Offset the crown from the pavilion so each face breaks the reflection
    // at the girdle. Both ends close, including when seen straight downrange.
    const points = [];
    const vertex = (i, r, z, turn) => {
      const a = tau*(i+turn)/sides;
      return [radius*r*Math.cos(a), radius*r*Math.sin(a), length*z];
    };
    const tiers = [[0,-.59,0],[.68,-.30,.42],[1,.02,0],[.81,.23,0],[.38,.41,.44],[0,.56,0]];
    for (let j=1;j<tiers.length;j++) for (let i=0;i<sides;i++) {
      const a=vertex(i,...tiers[j-1]), b=vertex(i+1,...tiers[j-1]);
      const c=vertex(i,...tiers[j]), d=vertex(i+1,...tiers[j]);
      if (tiers[j-1][0]) points.push(...a,...b,...c);
      if (tiers[j][0]) points.push(...b,...d,...c);
    }
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(points,3));
    g.computeVertexNormals();
    return this.part(g,color,finish);
  }
  // A folded sheet swept through [z, distance from axis, half width, ridge height].
  vane(rows, angle, color, finish = enamel) {
    const xyz=[], shades=[], index=[];
    for (const [z,r,w,h] of rows) {
      for (const [side,curve,shade] of [[-1,0,.64],[-.57,.73,.85],[0,1,1],[.57,.68,.90],[1,0,.68]]) {
        xyz.push(r+curve*h, w*side, z);
        shades.push(shade,shade,shade);
      }
    }
    for(let j=1;j<rows.length;j++) for(let k=0;k<4;k++) {
      const a=(j-1)*5+k;
      index.push(a,a+1,a+5,a+1,a+6,a+5);
    }
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
    g.setAttribute("color",new T.Float32BufferAttribute(shades,3));
    g.setIndex(index);
    g.computeVertexNormals();
    return this.part(g.rotateZ(angle),color,finish);
  }
}

const bodyMaterials = new Map(), edgeMaterials = new Map();
const defaultKey = new T.Vector3(-.38,.72,.59).normalize();
function sampleLighting(renderer, scene, camera) {
  const u = this.uniforms, sky = scene.userData.districtSky;
  u.time.value = scene.userData.presentationTime ?? performance.now()*.001;
  if (u.keyDirection) {
    if (sky?.keyDir) u.keyDirection.value.copy(sky.keyDir.value).transformDirection(camera.matrixWorldInverse);
    else u.keyDirection.value.copy(defaultKey);
    if (sky?.disk) u.keyTint.value.copy(sky.disk.value);
    else u.keyTint.value.setRGB(1,1,1);
  }
}

export function bodyMaterial(tint, crimsonRunes=false, daylight=false) {
  const key=(crimsonRunes?"votive/":daylight?"day/":"")+tint.getHex();
  if (!bodyMaterials.has(key)) {
    const mat=new T.ShaderMaterial({
      defines:crimsonRunes ? {CRIMSON_RUNES:1} : daylight ? {DAYLIGHT_INK:1} : {},
      uniforms:{
        tint:{value:tint.clone()}, time:{value:0},
        keyDirection:{value:defaultKey.clone()}, keyTint:{value:new T.Color(0xffffff)}
      }, vertexColors:true, side:T.DoubleSide,
      extensions:{derivatives:true},
      vertexShader:`
        attribute float finish;
        varying vec3 pigment, normalView, eye, local;
        varying float surface;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          eye=-p.xyz; normalView=normalMatrix*normal; local=position;
          pigment=color; surface=finish;
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        uniform vec3 tint, keyDirection, keyTint;
        uniform float time;
        varying vec3 pigment, normalView, eye, local;
        varying float surface;
        void main(){
          vec3 n=normalize(normalView)*(gl_FrontFacing?1.:-1.), v=normalize(eye);
          vec3 key=keyDirection;
          float lit=dot(n,key), edge=pow(1.-abs(dot(n,v)),2.5);
          float gleam=dot(reflect(-v,n),key)+.016*sin(time*2.+local.z*4.);
          vec3 dye=pigment*tint;
          vec3 col=dye*(.49+.60*smoothstep(-.62,.78,lit));
          if(surface<.5) {
            col+=.15*pigment*edge+.09*pow(max(gleam,0.),18.);
          } else if(surface<1.5) {
            float bevel=smoothstep(.49,.78,gleam);
            vec3 reflected=reflect(-v,n);
            float strip=reflected.y+.36*reflected.x;
            float razor=smoothstep(.36,.41,strip)*(1.-smoothstep(.47,.54,strip));
            col=col*(.79+.29*smoothstep(-.12,.06,lit))
              +mix(pigment,vec3(1.),.53)*(.35*bevel+.15*edge)
              +vec3(.52,.76,.94)*razor*(.41+.30*edge)
              +edge*mix(vec3(.13,.30,.34),vec3(.28,.18,.36),.5+.5*reflected.x);
          } else if(surface<2.5) {
            // Internal frost planes. Widen distant lines to one pixel to avoid spark crawl.
            float band=dot(local,vec3(1.7,-2.1,1.25))+.13*sin(local.z*6.+lit*3.);
            float line=abs(fract(band+.5)-.5);
            float width=clamp(fwidth(band),.012,.25);
            float frost=(1.-smoothstep(.014,.014+width,line))*.014/width;
            float mirror=dot(reflect(-v,n),normalize(vec3(.63,.64,-.38)));
            float sky=smoothstep(-.08,.16,mirror)-smoothstep(.44,.65,mirror);
            vec3 deep=dye*vec3(.19,.43,.72);
            col=mix(deep,dye*1.12,smoothstep(-.55,.79,lit))+
              vec3(.12,.23,.32)*sky+
              mix(dye,vec3(.60,.93,1.),.57)*(.54*edge+.20*frost)+.42*smoothstep(.55,.86,gleam);
          } else if(surface<3.5) {
            col=mix(dye*.88,vec3(1.),.20+.35*edge)+.035*sin(time*3.+local.z*5.);
          } else if(surface<4.5) {
            float flow=local.z*7.-time*4.;
            float eddy=sin(flow+2.*sin(local.x*8.+time))+ .45*sin(2.3*flow+local.y*15.);
            float ridge=exp(-11.*abs(local.x+.045*eddy));
            col=dye*(.70+.26*eddy)+mix(tint,vec3(1.),.28)*edge+vec3(1.,.88,.70)*ridge*.75;
          } else if(surface<5.5) {
            vec3 ray=refract(-v,n,.72);
            float facet=dot(ray,normalize(vec3(.25,.82,.51)));
            float glint=pow(.5+.5*cos(local.z*16.+facet*11.+time*1.4),12.);
            col=dye*(.35+.65*abs(facet))+.32*abs(reflect(-v,n))+
              mix(dye,vec3(1.),.68)*(.40*edge+.52*glint+.65*smoothstep(.77,.91,gleam));
          } else if(surface<6.5) {
            vec2 cell=abs(fract(vec2(local.z*4.+abs(local.x)*3.,local.y*5.+local.z))-.5);
            float rune=1.-smoothstep(.026,.089,min(cell.x,abs(cell.x-cell.y)));
            col=dye*.15+mix(vec3(.32,.018,.40),dye,.46)*(rune+.85*edge)*(.77+.23*sin(3.*time+local.z));
            #ifdef CRIMSON_RUNES
              col=dye*.12+mix(vec3(.65,.025,.07),vec3(1.,.64,.20),edge)*rune*(.85+.15*sin(time*3.+local.z));
            #endif
          } else {
            float band=.5+.5*cos(local.z*26.-3.*time+lit*5.);
            vec3 prism=mix(vec3(.09,.87,1.),vec3(.60,.17,1.),.5+.5*sin(4.*lit+local.z));
            col=dye*(.35+.37*lit)+prism*(.25+.48*edge+.36*smoothstep(.76,.96,band));
          }
          #ifdef DAYLIGHT_INK
            float face=abs(dot(n,v));
            col=mix(dye*.09+vec3(.004,.009,.024),mix(col,vec3(1.,.97,.88),.40),smoothstep(.29,.62,face));
          #endif
          gl_FragColor=vec4(col*mix(vec3(1.),keyTint,.14),1.);
          #include <colorspace_fragment>
        }`,
    });
    mat.onBeforeRender=sampleLighting;
    mat.userData.reusable=true;
    bodyMaterials.set(key,mat);
  }
  return bodyMaterials.get(key);
}

// Both inks are drawn inside the mesh. As its projected diameter shrinks,
// filter the colour transition and favour the light centre over a dark speck.
const flightInks = new Map();
export function flightInkMaterial(tint) {
  const key=tint.getHex();
  if (!flightInks.has(key)) {
    const mat=new T.ShaderMaterial({
      uniforms:{ink:{value:tint.clone()}}, side:T.DoubleSide, toneMapped:false,
      extensions:{derivatives:true},
      vertexShader:`
        varying vec3 viewNormal, toEye;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          viewNormal=normalMatrix*normal; toEye=-p.xyz;
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        uniform vec3 ink;
        varying vec3 viewNormal, toEye;
        void main(){
          float facing=abs(dot(normalize(viewNormal),normalize(toEye)));
          float filterWidth=clamp(fwidth(facing),.035,.40);
          float centre=smoothstep(.36-filterWidth,.53+filterWidth,facing);
          vec3 edge=mix(vec3(.009,.018,.023),ink*.14,.78);
          vec3 core=mix(ink,vec3(1.),.82);
          vec3 col=mix(edge,ink,smoothstep(.09,.34,facing));
          gl_FragColor=vec4(mix(col,core,max(centre,.68*filterWidth)),1.);
          #include <colorspace_fragment>
        }`
    });
    mat.userData.reusable=true;
    flightInks.set(key,mat);
  }
  return flightInks.get(key);
}
export function energyEdgeMaterial(tint, {opacity=.60, speed=1, contour=false} = {}) {
  const key = [tint.getHex(), opacity, speed,contour].join("/");
  if (edgeMaterials.has(key)) return edgeMaterials.get(key);
  const mat = new T.ShaderMaterial({
    defines:contour?{STRUCTURAL_EDGE:1}:{},
    uniforms:{tint:{value:tint.clone()}, opacity:{value:opacity}, speed:{value:speed}, time:{value:0}},
    transparent:true, depthWrite:false, side:T.DoubleSide, forceSinglePass:true, toneMapped:false,
    vertexColors:true,
    vertexShader:`
      varying vec3 n, eye, pigment;
      varying float travel;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        n=normalMatrix*normal; eye=-p.xyz; travel=position.z;
        pigment=color; gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      uniform float opacity,speed,time;
      varying vec3 n,eye,pigment;
      varying float travel;
      void main(){
        float rim=pow(1.-abs(dot(normalize(n),normalize(eye))),2.);
        float flow=pow(.5+.5*cos(travel*12.-time*6.*speed),4.);
        vec3 base=pigment*tint;
        gl_FragColor=vec4(mix(base,vec3(1.),.14+.48*rim+.23*flow),opacity*(.62+.28*rim+.10*flow));
        #ifdef STRUCTURAL_EDGE
          gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.014,.050,.18),smoothstep(.16,.68,rim));
          gl_FragColor.a=max(gl_FragColor.a,.40+.51*rim);
        #endif
        #include <colorspace_fragment>
      }`,
  });
  mat.userData.reusable=true;
  mat.onBeforeRender=sampleLighting;
  edgeMaterials.set(key,mat);
  return mat;
}
