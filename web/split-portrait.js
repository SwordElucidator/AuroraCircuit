// All seats can share the resolved colour of a single frozen cast. Per-seat
// simulation, reticles, radar and listener transforms still run in renderSeat.
import {BufferGeometry,Float32BufferAttribute,FramebufferTexture,LinearFilter,SRGBColorSpace,WebGLRenderTarget,Mesh,RawShaderMaterial,Vector2,Vector4} from "three";

class ScreenTriangle {
  constructor(encode=false){
    this.geometry=new BufferGeometry();
    this.geometry.setAttribute("position",new Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3));
    this.material=new RawShaderMaterial({
      uniforms:{tile:{value:null}},
      vertexShader:"precision highp float; attribute vec3 position; varying vec2 uv; void main(){uv=position.xy*.5+.5;gl_Position=vec4(position,1.);}",
      fragmentShader:`precision highp float;
        uniform sampler2D tile;
        varying vec2 uv;
        #include <colorspace_pars_fragment>
        void main(){
          vec4 sampleColor=texture2D(tile,uv);
          gl_FragColor=${encode ? "sRGBTransferOETF(sampleColor)" : "sampleColor"};
        }`,
      depthTest:false,depthWrite:false,toneMapped:false
    });
    this.mesh=new Mesh(this.geometry,this.material);
    this.mesh.frustumCulled=false;
    this.mesh.layers.enableAll();
  }
  dispose(){
    this.material.dispose();
    this.geometry.dispose();
  }
}

export class SplitPortrait extends ScreenTriangle {
  constructor(){
    super();
    this.viewport=new Vector4();
    this.origin=new Vector2();
  }
  render(renderer,scene,camera,serial){
    const {x,y,z:width,w:height}=renderer.getCurrentViewport(this.viewport);
    if(this.serial===serial && this.tile?.image.width===width && this.tile.image.height===height){
      const clear=renderer.autoClear;
      renderer.autoClear=false;
      try{renderer.render(this.mesh,camera);}finally{renderer.autoClear=clear;}
      return;
    }
    renderer.render(scene,camera);

    if(!this.tile || this.tile.image.width!==width || this.tile.image.height!==height){
      this.tile?.dispose();
      this.tile=new FramebufferTexture(width,height);
      this.material.uniforms.tile.value=this.tile;
    }
    renderer.copyFramebufferToTexture(this.origin.set(x,y),this.tile);
    this.serial=serial;
  }
  dispose(){
    this.tile?.dispose();
    super.dispose();
  }
}

// Retain the normal battle sample count on a larger Retina presentation canvas.
export class BattleSurface extends ScreenTriangle {
  constructor(renderer){
    super(true);
    const gl=renderer.getContext();
    this.target=new WebGLRenderTarget(1,1,{
      samples:gl.getParameter(gl.SAMPLES),colorSpace:SRGBColorSpace,
      generateMipmaps:false,minFilter:LinearFilter,magFilter:LinearFilter
    });
    this.material.uniforms.tile.value=this.target.texture;
  }
  prepare(renderer,scene,camera,width,height){
    // The first match draw runs behind the briefing. Allocate MSAA storage
    // and link the linear battle programs there, before the first chase frame.
    this.begin(renderer,width,height);
    try{
      renderer.compile(scene,camera);
      renderer.clear(true,true,false);
    }finally{
      renderer.setRenderTarget(null);
    }
    renderer.compile(this.mesh,camera);
  }
  begin(renderer,width,height){
    this.target.setSize(width,height);
    renderer.setRenderTarget(this.target);
  }
  present(renderer,camera,width,height){
    const ratio=renderer.getPixelRatio(),canvas=renderer.domElement;
    const clear=renderer.autoClear;
    try{
      renderer.autoClear=false;
      renderer.setViewport(0,0,(canvas.width+.01)/ratio,(canvas.height+.01)/ratio);
      renderer.render(this.mesh,camera);
    }finally{
      renderer.autoClear=clear;
      renderer.setViewport(0,0,width,height);
    }
  }
  dispose(){
    this.target.dispose();
    super.dispose();
  }
}
