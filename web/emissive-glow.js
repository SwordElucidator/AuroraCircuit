import {registerWallBatch} from "./camera-walls.js";
import {registerCoverSlot} from "./cover-art.js";
// The native multisampled colour buffer stays bound for the main view. Only emitters
// and cheap opaque depth proxies visit the single-sample, byte-sized bloom pyramid.
import * as T from "three";
const screenVert=`varying vec2 uvScreen;
  void main(){uvScreen=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const blurFrag=`varying vec2 uvScreen;uniform sampler2D source;uniform vec2 stepUV;
 void main(){vec3 c=texture2D(source,uvScreen).rgb*4.;
 c+=texture2D(source,uvScreen+stepUV).rgb+texture2D(source,uvScreen-stepUV).rgb;
 c+=texture2D(source,uvScreen+vec2(stepUV.x,-stepUV.y)).rgb+texture2D(source,uvScreen+vec2(-stepUV.x,stepUV.y)).rgb;
 gl_FragColor=vec4(c*.125,1.);}`;
export function awakeningTint(palette,out) {
  const rim=palette.skillRim.value;
  return rim.w>0 ? out.setRGB(rim.x,rim.y,rim.z) : out.copy(palette.rimDye.value);
}
// Tapered streams orbit outside the silhouette, leaving the face and weapons clear.
// Every fighter and alternate form shares the same single-draw strip geometry.
function wakeGeometry() {
  const positions=[],indices=[],rgba=[];
  // Each strip is a small convex flame. The dark lip remains visible against
  // pale scenery, the narrow bright spine reads as emitted light at distance.
  function ribbon(angle,turn,radius,bottom,height,width,segments) {
    const first=positions.length/3;
    for(let j=0;j<=segments;j++){
      const t=j/segments,a=angle+turn*t,w=width*Math.sin(Math.PI*t)**.7;
      const r=radius+.12*Math.sin(Math.PI*t)-.12*t;
      for(const [offset,light,alpha] of [[-1,.12,.22],[-.50,.32,.45],[.27,1.6,.95],[.48,1.9,.72],[1,.55,0]]) {
        const u=a+w*offset;
        positions.push(r*Math.cos(u),bottom+height*t+w*offset*.18,r*Math.sin(u));
        rgba.push(light,light,light,alpha);
      }
      if(!j)continue;
      for(let k=0;k<4;k++){
        const n=first+j*5+k;
        indices.push(n-5,n-4,n,n-4,n+1,n);
      }
    }
  }
  for(let i=0;i<3;i++)ribbon(i*2.094,4.4,.78,.08,2.12,.17,20);
  for(let i=0;i<7;i++)ribbon(i*2.40,.44,.58+(i%3)*.08,.10+(i%2)*.22,1.2+(i%4)*.28,.13,7);
  for(let i=0;i<12;i++)ribbon(i*2.399,.16,.75+(i%4)*.11,.32+(i%5)*.39,.16+(i%3)*.08,.055,3);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));geometry.setIndex(indices);
  geometry.setAttribute("color",new T.Float32BufferAttribute(rgba,4));
  geometry.userData.reusable=true;
  return geometry;
}
const wakeShape=wakeGeometry();
export function awakeningWake(root) {
  const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,toneMapped:false});
  const wake=new T.Mesh(wakeShape,material);wake.visible=false;root.add(wake);
  return wake;
}
const cleaverRed=new T.Color(1.6,.018,.048);
export function placeAwakeningWake(cur,frame,seats,reduced,redGlow=0) {
  const wake=cur.awakeningWake;
  wake.visible=cur.glowAwake || redGlow>0;
  if(!wake.visible)return;
  wake.material.color.copy(cur.auraDye);
  if(redGlow>0) wake.material.color.lerp(cleaverRed,cur.glowAwake ? redGlow : 1);
  wake.rotation.y=reduced?0:frame*.037;
  wake.material.opacity=(seats>2?.79:.93)*(cur.glowAwake ? 1 : .70*redGlow);
}
const auraHue=new T.Color(), auraPoint=new T.Vector3(), back=new T.Vector3();
function emitAwakeningMotes(cur,dot) {
  const hue=cur.auraDye ?? awakeningTint(cur.palette,auraHue);
  for (let i=0;i<2;i++) {
    const side=i ? 1 : -1, pulse=.5+.5*Math.sin(cur.auraTime*.16+side);
    cur.rig.limbs[i*4].bone.getWorldPosition(auraPoint);
    dot(auraPoint,.18+.06*pulse,hue,.48+.18*pulse);
    cur.rig.limbs[i*4+2].bone.getWorldPosition(auraPoint);
    dot(auraPoint,.15+.04*pulse,hue,.45);
    back.set(side*.14,.08+.09*pulse,-.20).applyQuaternion(cur.root.quaternion)
      .add(cur.rig.chest.getWorldPosition(auraPoint));
    dot(back,.19,hue,.36+.20*pulse);
    const drift=(cur.auraTime*.035+i*.47)%1;
    back.set(side*(.80+.12*drift),.24+2.12*drift,-.24+side*.24*drift)
      .applyQuaternion(cur.root.quaternion).add(cur.root.position);
    dot(back,.10+.055*(1-drift),hue,.95*(1-drift));
  }
}
function moteMaterial() {
  return new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 aperture;varying vec3 hue;
      void main(){aperture=position.xy;hue=instanceColor;
        vec4 eye=viewMatrix*instanceMatrix[3];eye.xy+=position.xy*instanceMatrix[0].x;
        gl_Position=projectionMatrix*eye;}`,
    fragmentShader:`varying vec2 aperture;varying vec3 hue;
      void main(){float d=dot(aperture,aperture);gl_FragColor=vec4(hue,exp(-4.8*d)*max(0.,1.-d));}`});
}
function installLegacyAura(view) {
  const dots=new T.InstancedMesh(new T.PlaneGeometry(2,2),moteMaterial(),view.models.length*8);
  const matrix=new T.Matrix4(), tint=new T.Color();
  dots.setColorAt(0, tint);
  dots.count=0;
  dots.name="AwakeningMotes";
  dots.frustumCulled=false;
  dots.instanceMatrix.setUsage(T.DynamicDrawUsage);
  dots.visible=false;
  view.scene.add(dots);
  let count=0, lastPose=-1;
  function dot(pos,size,hue,intensity) {
    dots.setMatrixAt(count,matrix.makeScale(size,size,size).setPosition(pos));
    dots.setColorAt(count++,tint.copy(hue).multiplyScalar(intensity));
  }
  const previous=view.scene.onBeforeRender;
  view.scene.onBeforeRender=function(...args) {
    previous.apply(this,args);
    if (lastPose===view.poseSerial) return;
    lastPose=view.poseSerial;
    count=0;
    for (const base of view.models) {
      const cur=base.alt?.root.visible ? base.alt : base;
      if (cur.root.visible && cur.glowAwake) emitAwakeningMotes(cur,dot);
    }
    dots.count=count;
    dots.visible=count>0;
    if (count) dots.instanceMatrix.needsUpdate=dots.instanceColor.needsUpdate=true;
  };
  return ()=>{
    view.scene.onBeforeRender=previous;
    dots.removeFromParent(); dots.dispose(); dots.geometry.dispose(); dots.material.dispose();
  };
}
export function installEmissiveGlow(view) {
  const r=view.renderer;
  if (!r.capabilities.isWebGL2) return installLegacyAura(view);
  const emit=new T.Scene(), filter=new T.Scene(),quad=new T.PlaneGeometry(2,2);
  const seed=new T.WebGLRenderTarget(1,1), small=new T.WebGLRenderTarget(1,1,{depthBuffer:false}),
    tiny=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  const blur=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{source:{value:null},stepUV:{value:new T.Vector2()}},vertexShader:screenVert,fragmentShader:blurFrag});
  const add=new T.ShaderMaterial({depthTest:false,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    uniforms:{source:{value:null},broad:{value:null}},vertexShader:screenVert,fragmentShader:`
      varying vec2 uvScreen; uniform sampler2D source,broad;
      void main(){vec3 c=.43*texture2D(source,uvScreen).rgb+.48*texture2D(broad,uvScreen).rgb;
        float peak=max(c.r,max(c.g,c.b));c*=smoothstep(.003,.036,peak)/(1.+.33*peak);
        gl_FragColor=vec4(c,1.);}`});
  const overlay=new T.Mesh(quad,add);overlay.frustumCulled=false;overlay.renderOrder=10000;overlay.visible=false;
  view.scene.add(overlay);
  const screen=new T.Mesh(quad,blur);screen.frustumCulled=false;filter.add(screen);
  const matrix=new T.Matrix4(),tmp=new T.Object3D(), lamps=[], occluders=[];
  const tint=new T.Color(),point=new T.Vector3(),other=new T.Vector3();
  for(const b of view.solids){
    b.getCenter(tmp.position);b.getSize(tmp.scale);tmp.updateMatrix();occluders.push(tmp.matrix.clone());
  }
  occluders.push(...view.environment.userData.bridgeOccluders);
  const occluderWalls=[...view.cameraWalls,...view.environment.userData.bridgeWalls];
  view.environment.traverse(batch=>{
    if(!batch.isInstancedMesh)return;
    for(let i=0;i<batch.count;i++){
      const coverIndex=batch.userData.coverIndices?.get(i), wall=batch.userData.cameraWalls?.[i];
      batch.getMatrixAt(i,matrix);matrix.decompose(tmp.position,tmp.quaternion,tmp.scale);
      if(batch.userData.shape==="lamp" || (view.districtId==="prism_relay" && batch.userData.shape==="facet")){
        batch.getColorAt(i,tint);
        lamps.push({coverIndex,wall,at:tmp.position.clone(),radius:Math.min(1.4,Math.max(.22,tmp.scale.length()*.20)),tint:tint.clone()});
      }else if(coverIndex===undefined && ["box","facade","casing","panel"].includes(batch.userData.shape) && Math.min(tmp.scale.x,tmp.scale.y,tmp.scale.z)>1.1){
        occluders.push(matrix.clone());occluderWalls.push(wall);
      }
    }
  });
  const blockers=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({colorWrite:false}),occluders.length);
  occluders.forEach((m,i)=>blockers.setMatrixAt(i,m));blockers.frustumCulled=false;blockers.renderOrder=-1;emit.add(blockers);
  registerWallBatch(blockers,occluderWalls);
  view.solids.forEach((box,i)=>registerCoverSlot(view,box.coverIndex,blockers,i));
  const silhouettes=new T.InstancedMesh(new T.SphereGeometry(1,10,8),blockers.material,view.models.length*2);
  silhouettes.frustumCulled=false;silhouettes.renderOrder=-1;emit.add(silhouettes);
  const capacity=lamps.length+256;
  const material=moteMaterial(), moteGeometry=new T.PlaneGeometry(2,2);
  const dots=new T.InstancedMesh(moteGeometry,material,capacity);
  registerWallBatch(dots,lamps.map(lamp=>lamp.wall));
  dots.frustumCulled=false;dots.instanceMatrix.setUsage(T.DynamicDrawUsage);emit.add(dots);
  const nativeDots=new T.InstancedMesh(moteGeometry,material,capacity);
  nativeDots.instanceMatrix=dots.instanceMatrix;nativeDots.frustumCulled=false;nativeDots.visible=false;
  nativeDots.renderOrder=7;view.scene.add(nativeDots);
  let count=0,lastPose=-1;
  const frustum=new T.Frustum(),clip=new T.Matrix4(),emitter=new T.Sphere();
  function anyVisible(camera){
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const instances=dots.instanceMatrix.array;
    for(let i=0;i<count;i++){
      const at=16*i;
      if(instances[at]===0)continue; // A demolished building's lamp slot is disabled.
      emitter.center.fromArray(instances,at+12);emitter.radius=Math.SQRT2*instances[at];
      if(frustum.intersectsSphere(emitter))return true;
    }
    return false;
  }
  function dot(pos,size,color,intensity){
    if(count===capacity)return;
    matrix.makeScale(size,size,size).setPosition(pos);
    dots.setMatrixAt(count,matrix);dots.setColorAt(count,tint.copy(color).multiplyScalar(intensity));count++;
  }
  for(const l of lamps){
    const fieldLight=view.districtId==="lunar_velodrome" && l.at.y>15;
    dot(l.at,fieldLight?1.55:l.radius*2.2,l.tint,fieldLight?1.55:.80);
    registerCoverSlot(view,l.coverIndex,dots,count-1);
  }
  if(!dots.instanceColor)dots.setColorAt(0,tint);
  nativeDots.instanceColor=dots.instanceColor;
  const chroma=new T.Color();
  const pulsating=lamps.map((lamp,index)=>({lamp,index})).filter(({lamp})=>
    (view.districtId==="cloud_harvest" && lamp.at.y>15 && lamp.tint.r>1.8*lamp.tint.g) ||
    (view.districtId==="solar_kiln" && lamp.at.y>24) ||
    (view.districtId==="dune_array" && lamp.at.y>6) ||
    (view.districtId==="prism_relay" && lamp.at.y<.05));
  const jade=new T.Color(.18,1.,.81);
  const otherTint=new T.Color(),gold=new T.Color(1,.43,.075),blue=new T.Color(.26,.66,1),rose=new T.Color(1,.14,.46);
  const clear=new T.Color();
  view.scene.userData.resizeGlow=(width,height,seats)=>{
    const divisor=seats>1 || view.quality<=1 ? 6 : 4;
    const w=Math.max(1,Math.ceil(width/divisor)),h=Math.max(1,Math.ceil(height/divisor));
    seed.setSize(w,h);small.setSize(Math.max(1,w>>1),Math.max(1,h>>1));tiny.setSize(Math.max(1,w>>2),Math.max(1,h>>2));
  };
  view.scene.userData.renderGlowSources=(_,scene,cam)=>{
    overlay.visible=nativeDots.visible=false;
    if(view.quality<1 || !cam.isPerspectiveCamera || cam.layers.mask===2)return;
    if(lastPose!==view.poseSerial){
      count=lamps.length;
      if(pulsating.length){
        const t=scene.userData.presentationTime??0;
        for(const {lamp,index} of pulsating){
          const wave=view.districtId==="prism_relay"?.5+.5*Math.sin(t*.62+lamp.at.x*.32):
            view.districtId==="solar_kiln"?.5+.5*Math.sin(t*2.3+lamp.at.y):Math.pow(Math.max(0,Math.cos(t*2.4)),8);
          dots.setColorAt(index,chroma.copy(lamp.tint).multiplyScalar(.54+.82*wave));
        }
      }
      for(const [s,obj] of view.visual){
        if(s.type==="blast"){dot(s.pos,Math.min(.68,s.radius*.15),gold,.23);continue;}
        if(!s.pos)continue;
        if(s.type==="beam" && s.dir){
          const n=Math.min(18,Math.max(2,Math.ceil(s.length/.65)));
          const angel=s.a?.def?.character_id==="mecha_s";
          // Match narrow emitters to their shafts and share glow across converging rays.
          const halo=Math.min(.72,s.radius*1.8);
          const power=.53/Math.sqrt(Math.max(1,s.m.beam_count ?? 1));
          for(let i=0;i<n;i++) {
            const along=s.length*i/n, width=angel ? .105+.36*Math.min(1,along/1.35) : halo;
            dot(point.copy(s.pos).addScaledVector(s.dir,along),width,obj.userData.beam?.material.uniforms.dye.value??blue,power);
          }
        }else if(s.type==="bolt" && s.m?.visual_color){
          const width=Math.min(.38,Math.max(.09,(s.radius??.2)*1.25));
          dot(s.pos,width,otherTint.fromArray(s.m.visual_color),.53);
        }
      }
      if(view.tracerBatch?.visible){
        for(const shot of view.tracers){point.setFromMatrixPosition(shot.matrix);dot(point,.18,shot.color,.52*shot.life/.22);}
      }
      let bodies=0;
      for(const base of view.models){
        const cur=base.alt?.root.visible?base.alt:base;
        if(!cur.root.visible)continue;
        for(const [socket,rx,ry,rz] of (cur===base.alt?[[cur.rig.head,.11,.16,.09],[cur.rig.chest,.21,.27,.13]]:[[cur.rig.head,.17,.20,.18],[cur.rig.chest,.24,.34,.20]])){
          if(!socket)continue;
          socket.getWorldPosition(point);matrix.makeScale(rx,ry,rz).setPosition(point);silhouettes.setMatrixAt(bodies++,matrix);
        }
        if(cur.glowAwake) emitAwakeningMotes(cur,dot);
        for(const gear of cur.gear)if(gear.ribbon?.mesh.visible)dot(gear.group.getWorldPosition(point),.42,blue,.6);
        if(cur===base.alt){
          const emit=(joint,x,y,z,size,colour,power)=>{
            if(joint)dot(other.set(x,y,z).applyMatrix4(joint.matrixWorld),size,colour,power);
          };
          // Socket coordinates follow the actual visor, breast jewel and paired binder outlets.
          const pulse=cur.palette.circuit.value.w;
          const dye=cur.palette.ironEmission.value;
          emit(cur.rig.head.userData.lens,0,0,.05,.073,dye,1.48*pulse);
          emit(cur.rig.chest.userData.lens,0,0,.05,.092,dye,1.55*pulse);
          for(const b of cur.rig.binders){
            emit(b.userData.outlet,0,-.035,0,.115,dye,1.41*pulse);
            emit(b,.06,-.18,-.15,.074,dye,.9);
          }
          for(const outlet of cur.muzzles)if(outlet.visible)dot(outlet.getWorldPosition(other),.22,rose,.65);
        }
      }
      silhouettes.count=bodies;silhouettes.instanceMatrix.needsUpdate=true;
      lastPose=view.poseSerial;
    }
    const fixedCount=count;
    const sky=scene.userData.districtSky;
    // Reflect the sun across the actual water plane to place the seed on the
    // specular path. Distance fade and wave phase match the water material.
    if(sky && view.districtId==="tidal_lock" && view.splitCount===1){
      const sun=sky.keyDir.value,t=scene.userData.presentationTime??0;
      const h=cam.position.y+.88;
      if(h>0 && sun.y>.08){
        point.copy(cam.position).addScaledVector(sun,h/sun.y);point.y=-.86;
        const dist=Math.hypot(point.x,point.z),radius=scene.userData.waterRadius;
        if(Math.max(Math.abs(point.x),Math.abs(point.z))>radius+12 && dist<215){
          const wave=.59*Math.sin(.48*point.x+.94*point.z+t*1.1)+.42*Math.sin(.12*point.x+1.62*point.z-t);
          if(wave>.28)dot(point,.22+.16*wave,gold,.22*wave*Math.min(1,(215-dist)/48));
        }
      }
    }
    if(sky)dot(point.copy(cam.position).addScaledVector(sky.keyDir.value,500),4.,sky.disk.value,.7);
    if(!count || !anyVisible(cam)){count=fixedCount;return;}
    // The exhaust already has its own bright core. Give it bloom only when
    // this viewport is drawing a glow pass for the scene anyway.
    for(const base of view.models){
      const cur=base.alt?.root.visible?base.alt:base;
      if(cur.root.visible)for(const {plume} of cur.plumes)
        if(plume.visible)dot(plume.getWorldPosition(other),.45,cur===base.alt?cur.palette.ironEmission.value:blue,.8);
    }
    // Append small jewellery only to an already-visible glow pass. A close
    // portrait can resolve these sockets; distant split seats use pigment alone.
    if(view.splitCount===1)for(const base of view.models){
      if(!base.root.visible || base.cloaked)continue;
      const mount=base.circuitMount, pulse=base.palette.circuit.value.w;
      if(mount){
        if(base.rig.id==="dual_k"){
          for(const side of [-1,1])dot(point.set(side*.102,.036,-.073).applyMatrix4(mount.matrixWorld),
            .038,side<0?jade:rose,.46*pulse);
        }else{
          dot(point.set(0,.002,.038).applyMatrix4(mount.matrixWorld),.045,blue,.64*pulse);
          const staff=base.gear[0]?.group;
          if(staff?.visible)dot(point.set(0,1.16,0).applyMatrix4(staff.matrixWorld),.055,blue,.57*pulse);
        }
      }
      for(const blade of base.moons?.blades??[])if(blade.visible){
        dot(point.set(0,0,.35).applyMatrix4(blade.matrixWorld),.046,base.auraDye,.52*pulse);
      }
    }
    dots.count=count;dots.instanceMatrix.needsUpdate=dots.instanceColor.needsUpdate=true;
    count=fixedCount;
    if(view.splitCount>=4 || (view.splitCount>1 && view.quality<=1)){
      nativeDots.count=dots.count;nativeDots.instanceColor=dots.instanceColor;nativeDots.visible=true;
      return;
    }
    const old=r.getRenderTarget(),auto=r.autoClear,alpha=r.getClearAlpha();r.getClearColor(clear);
    r.autoClear=false;r.setClearColor(0,0);r.setRenderTarget(seed);r.clear(true,true,false);r.render(emit,cam);
    screen.material=blur;
    for(const [src,dst] of [[seed,small],[small,tiny]]){
      blur.uniforms.source.value=src.texture;blur.uniforms.stepUV.value.set(1.5/src.width,1.5/src.height);
      r.setRenderTarget(dst);r.render(filter,cam);
    }
    overlay.visible=true;add.uniforms.source.value=small.texture;add.uniforms.broad.value=tiny.texture;
    r.setRenderTarget(old);r.setClearColor(clear,alpha);r.autoClear=auto;
  };
  const prepare=view.scene.onBeforeRender;
  view.scene.onBeforeRender=function(...args){prepare.apply(this,args);this.userData.renderGlowSources(...args);};
  return ()=>{nativeDots.removeFromParent();nativeDots.dispose();overlay.removeFromParent();for(const t of [seed,small,tiny,blur,add,material,quad,moteGeometry,blockers.geometry,blockers.material,blockers,silhouettes.geometry,silhouettes,dots])t.dispose();};
}
