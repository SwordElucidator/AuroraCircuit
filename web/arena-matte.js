import {Color,MeshLambertMaterial} from "three";

// Bounce colours are authored in sRGB. Lighting and pigment mixing run in linear RGB.
const reflectedSky={
  cloud_harvest:0x9dcdf4, tidal_lock:0x88d7eb, polar_dock:0x899be3,
  solar_kiln:0xb399ce, verdant_vault:0xd5b9c8, dune_array:0xc4a5ac,
  lunar_velodrome:0xb4b1d2, prism_relay:0xa59bcf
};
export function arenaMatte(source,id,shape){
  const m=new MeshLambertMaterial({map:source.map,side:source.side,vertexColors:source.vertexColors});
  m.extensions={derivatives:true};m.shadowSide=source.shadowSide;
  const box=["box","casing","panel","facade","fieldWall","roof"].includes(shape);
  m.onBeforeCompile=s=>{
    s.uniforms.bounceTint={value:new Color(reflectedSky[id])};
    s.vertexShader="varying vec3 surfacePoint,localPoint, objectFace;\n"+s.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      localPoint=position;objectFace=normal;surfacePoint=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;`);
    s.fragmentShader="uniform vec3 bounceTint;varying vec3 surfacePoint,localPoint,objectFace;\n"+s.fragmentShader.replace("#include <opaque_fragment>",`
      float height=clamp(localPoint.y+.5,0.,1.);
      float shade=1.-smoothstep(.08,.50,dot(reflectedLight.directDiffuse,vec3(.26,.52,.22)));
      outgoingLight+=bounceTint*(.024+.13*diffuseColor.rgb)*shade*(.55+.55*height);
      float penumbra=4.*shade*(1.-shade);
      outgoingLight+=diffuseColor.rgb*(bounceTint*vec3(.105,.15,.25)*shade+vec3(.12,.052,.022)*penumbra);
      outgoingLight*=.94+.085*height;
      ${box?`
        vec3 face=abs(objectFace);
        vec3 edge=.5-abs(localPoint)+step(.65,face);
        float nearest=min(edge.x,min(edge.y,edge.z));
        float stroke=1.-smoothstep(.002,.009+fwidth(nearest),nearest);
        outgoingLight+=stroke*(.075+.30*diffuseColor.rgb)*mix(bounceTint,vec3(1.,.84,.64),height);
      `:""}
      ${box?`
        float seam=abs(fract((surfacePoint.y+.12)/2.8)-.5);
        float joint=1.-smoothstep(.002,.012+fwidth(seam),seam);
        float grains=sin(dot(surfacePoint,vec3(7.13,2.08,4.74)))*sin(surfacePoint.y*13.2);
        outgoingLight*=1.+.027*grains/(1.+fwidth(grains))-.095*joint;
        outgoingLight+=bounceTint*.020*smoothstep(.15,.50,localPoint.y);
      `:""}
      ${shape==="hull" && id==="polar_dock"?`
        float side=1.-abs(objectFace.y),wet=1.-smoothstep(-4.16,-3.52,surfacePoint.y);
        float strake=1.-smoothstep(.025,.15,abs(surfacePoint.y+3.28));
        float lip=1.-smoothstep(.008,.050,abs(localPoint.y-.1));
        float plate=sin(localPoint.x*72.+.5*cos(localPoint.y*3.));
        outgoingLight=mix(outgoingLight,outgoingLight*.66+vec3(.019,.046,.065),wet*side);
        outgoingLight+=side*(vec3(.13,.085,.042)*strake+vec3(.13,.20,.23)*lip);
        outgoingLight+=vec3(.012,.005,.002)*side*max(0.,plate)*smoothstep(-.7,.1,localPoint.y);
      `:""}
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey=()=>"arena-matte-"+Number(box)+"-"+Number(shape==="hull" && id==="polar_dock");
  return m;
}
