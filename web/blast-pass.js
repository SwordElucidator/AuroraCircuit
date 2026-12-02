import {registerWallBatch} from "./camera-walls.js";
import {registerCoverSlot} from "./cover-art.js";
// Depth guide for the authored solid cover and walkable bridge decks. Fine silhouettes
// (including animated fighters) also test against native full-resolution canvas depth.
import * as T from "three";
import { buildAtomicBlast, lowFireballMaterial } from "./atomic-blast-art.js";

function compositeMaterial() {
  return new T.ShaderMaterial({
    transparent:true, side:T.BackSide, depthWrite:false, toneMapped:false, extensions:{derivatives:true},
    uniforms:{fire:{value:null},size:{value:new T.Vector2()},solid:{value:null},viewport:{value:new T.Vector4()},nearFar:{value:new T.Vector2()}},
    vertexShader:`
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vec4 clip=projectionMatrix*mv;
        vec3 eye=(cameraPosition-modelMatrix[3].xyz)/length(modelMatrix[0].xyz);
        vec3 ray=normalize(position-eye);
        float axis=dot(-eye,ray);
        float entry=max(.0001,axis-sqrt(max(0.,1.-dot(eye+ray*axis,eye+ray*axis))));
        float z=min(-.0001,mv.z*entry/max(.0001,length(position-eye)));
        clip.z=clamp(-(projectionMatrix[2].z*z+projectionMatrix[3].z)/z,-1.,1.)*clip.w;
        gl_Position=clip;
      }`,
    fragmentShader:`
      uniform sampler2D fire,solid;
      uniform vec4 viewport;
      uniform vec2 nearFar,size;
      float eyeDepth(float d){return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));}
      void main(){
        vec2 uv=(gl_FragCoord.xy-viewport.xy)/viewport.zw;
        vec2 at=uv*size-.5, f=fract(at);
        float center=eyeDepth(texture2D(solid,uv).r);
        vec4 hot=texture2D(fire,uv);
        if(fwidth(center)>.12){
          vec4 sum=vec4(0.);float weights=0.;
          for(int j=0;j<2;j++)for(int i=0;i<2;i++){
            vec2 corner=vec2(i,j),tap=(floor(at)+corner+.5)/size;
            vec2 w=mix(1.-f,f,corner);
            float wt=w.x*w.y/(1.+8.*abs(center-eyeDepth(texture2D(solid,tap).r)));
            weights+=wt;sum+=texture2D(fire,tap)*wt;
          }
          hot=sum/max(weights,.00001);
        }
        if(hot.a<.007)discard;
        gl_FragColor=vec4(hot.rgb/hot.a,hot.a);
        #include <colorspace_fragment>
      }`
  });
}

export function installBlastPass(view) {
  const renderer=view.renderer;
  if (!renderer.capabilities.isWebGL2) return;
  const solidScene=new T.Scene(), fireScene=new T.Scene(), targets=[];
  const tmp=new T.Object3D(), viewport=new T.Vector4(), clear=new T.Color();
  const material=new T.MeshBasicMaterial({colorWrite:false});
  const bridge=view.environment.userData.bridgeOccluders;
  const boxes=new T.InstancedMesh(new T.BoxGeometry(),material,view.solids.length+bridge.length);
  view.solids.forEach((box,i)=>{
    box.getCenter(tmp.position);box.getSize(tmp.scale);tmp.updateMatrix();boxes.setMatrixAt(i,tmp.matrix);
    registerCoverSlot(view,box.coverIndex,boxes,i);
  });
  bridge.forEach((matrix,i)=>boxes.setMatrixAt(view.solids.length+i,matrix));
  registerWallBatch(boxes,[...view.cameraWalls,...view.environment.userData.bridgeWalls]);
  boxes.frustumCulled=false;solidScene.add(boxes);
  const depth=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedShortType)});
  view.scene.userData.resizeVolume=(w,h)=>{
    const scale=Math.min(.5,576/h);
    const width=Math.max(1,Math.ceil(w*scale)),height=Math.max(1,Math.ceil(h*scale));
    depth.setSize(width,height);
    for(const target of targets)target.setSize(width,height);
  };
  const march=lowFireballMaterial(), proxy=new T.Mesh(undefined,march);
  const placeholder=proxy.geometry, cube=new T.BoxGeometry(2,2,2);
  const splitShell=new T.SphereGeometry(1,28,22);
  splitShell.userData.reusable=true;
  proxy.matrixAutoUpdate=false;proxy.frustumCulled=false;fireScene.add(proxy);
  // Offscreen passes compile with the target's output colour space. The shell
  // returned to the briefing belongs to the normal, canvas-colour pass.
  view.scene.userData.warmBlast=()=>{
    const previous=renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(depth);
      renderer.compile(solidScene,view.camera);
      renderer.compile(fireScene,view.camera);
    } finally { renderer.setRenderTarget(previous); }
    return buildAtomicBlast(view.floorBase,compositeMaterial());
  };
  const frustum=new T.Frustum(), projection=new T.Matrix4();
  view.scene.onBeforeRender=(_,scene,camera)=>{
    if(!camera.isPerspectiveCamera || camera.layers.mask===2)return;
    let slot=0;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const previousTarget=renderer.getRenderTarget();
    const autoClear=renderer.autoClear,alpha=renderer.getClearAlpha();
    for(const group of view.visual.values()){
      const ball=group.userData.blast?.ball;
      if(!ball || !frustum.intersectsObject(ball))continue;
      if(slot===0){
        renderer.getCurrentViewport(viewport);renderer.getClearColor(clear);
        renderer.setRenderTarget(depth);renderer.autoClear=false;renderer.clear(false,true,false);
        renderer.render(solidScene,camera);
        renderer.setClearColor(0,0);
      }
      if(!ball.userData.volume){
        ball.userData.volume=ball.material;
        ball.material=compositeMaterial();
        ball.material.addEventListener("dispose",()=>ball.userData.volume.dispose());
      }
      const target=targets[slot]??=new T.WebGLRenderTarget(depth.width,depth.height,{depthBuffer:false});
      // March the analytic sphere. Only the depth composite needs a curved mesh.
      const fullShell=ball.userData.fullShell??=ball.geometry;
      const split=view.splitCount===4;
      ball.geometry=split?splitShell:fullShell;
      proxy.geometry=split?cube:fullShell;
      proxy.matrix.copy(ball.matrixWorld);proxy.matrixWorldNeedsUpdate=true;
      const u=march.uniforms;
      u.age.value=ball.userData.volume.uniforms.age.value;
      u.ground.value=ball.userData.volume.uniforms.ground.value;
      u.solidDepth.value=depth.depthTexture;u.clipPlanes.value.set(camera.near,camera.far);
      u.inverseSize.value.set(1/depth.width,1/depth.height);
      renderer.setRenderTarget(target);renderer.clear(true,false,false);renderer.render(fireScene,camera);
      const output=ball.material.uniforms;
      output.size.value.set(target.width,target.height);
      output.fire.value=target.texture;output.solid.value=depth.depthTexture;
      output.viewport.value.copy(viewport);output.nearFar.value.copy(u.clipPlanes.value);
      slot++;
    }
    if(slot){renderer.setRenderTarget(previousTarget);renderer.setClearColor(clear,alpha);renderer.autoClear=autoClear;}
  };
  return ()=>{depth.dispose();for(const t of targets)t.dispose();march.dispose();cube.dispose();splitShell.dispose();placeholder.dispose();boxes.geometry.dispose();boxes.dispose();material.dispose();};
}
