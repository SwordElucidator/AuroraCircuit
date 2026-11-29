// The neutral shoulder preserves hue ratios and the scene's hand-painted midtones.
// The art textures are already display graded, so the illustration uses no toe.
export const animeShoulder=`
 vec3 animeShoulder(vec3 light){
   float peak=max(light.r,max(light.g,light.b));
   float x=max(0.,peak-.76);
   float compressed=peak-x+x/(1.+x/.24);
   // Give bright cores a little more separation while keeping the same ceiling.
   compressed+=.16*smoothstep(1.25,2.8,peak)*max(.0,.994-compressed);
   return light*(compressed/max(peak,.00001));
 }`;
