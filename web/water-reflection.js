// The painted sky uses equal-area latitude. Keep the probe's beach, buildings
// and sand out of both water bodies, even when the ripples tilt below the horizon.
export const waterSkyShader=`
  uniform sampler2D panorama;uniform float skyYaw;
  vec3 reflectedSky(vec3 eye,vec3 n){
    vec3 d=reflect(-eye,n);d.y=clamp(abs(d.y)*.63+.27,0.,1.);
    vec2 uv=vec2(.5+atan(d.z,d.x)/6.2831853+skyYaw,.5+.5*d.y);
    #if __VERSION__ >= 300
      vec2 dx=dFdx(uv),dy=dFdy(uv);dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
      return textureGrad(panorama,uv,dx,dy).rgb;
    #else
      return texture2D(panorama,uv).rgb;
    #endif
  }
`;
export function setWaterSky(material,view){
  const sky=view.scene.userData.districtSky;
  material.uniforms.panorama=sky.panorama;material.uniforms.skyYaw=sky.yaw;
}
