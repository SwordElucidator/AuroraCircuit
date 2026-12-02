// Browser-only diagnostic, installed before the renderer creates its context.
export function traceShotPrograms({webgl1=false}={}){
  const report=window.shotGPU={links:0,uses:0,retired:0,contexts:[],errors:[],failedUses:[],phase:"home"};
  if(webgl1){
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==="webgl2"?null:getContext.call(this,type,...args);
    };
  }
  const states=new WeakMap(),seen=new WeakSet();
  for(const proto of [window.WebGLRenderingContext?.prototype,window.WebGL2RenderingContext?.prototype].filter(Boolean)){
    const nativeError=proto.getError;
    function wrap(name,fn){
      const original=proto[name];
      proto[name]=function(...args){return fn.call(this,original,args);};
    }
    wrap("getError",function(fn,args){
      const code=fn.apply(this,args);
      if(code && report.errors.length<12)report.errors.push({code,phase:report.phase,stack:new Error().stack});
      return code;
    });
    wrap("linkProgram",function(fn,[program]){
      if(!seen.has(this)){report.contexts.push(this.getParameter(this.VERSION));seen.add(this);}
      states.set(program,{id:++report.links});
      return fn.call(this,program);
    });
    wrap("deleteProgram",function(fn,[program]){
      const state=states.get(program);if(state)state.retired=true;
      report.retired++;return fn.call(this,program);
    });
    wrap("useProgram",function(fn,[program]){
      report.uses++;
      const state=states.get(program);
      if(state && state.linked===undefined)state.linked=this.getProgramParameter(program,this.LINK_STATUS);
      if(state && (!state.linked || state.retired) && report.failedUses.length<2){
        const shaders=(this.getAttachedShaders(program)??[]).map(s=>{
          const src=this.getShaderSource(s)||"";
          return {compiled:this.getShaderParameter(s,this.COMPILE_STATUS),log:this.getShaderInfoLog(s),
            kind:this.getShaderParameter(s,this.SHADER_TYPE)===this.FRAGMENT_SHADER?"fragment":"vertex",
            defines:src.split("\n").filter(l=>/^#define (SHADER_NAME|ATELIER_FACE|FIGHTER_ATLAS|FIGHTER_DETAIL)/.test(l)),
            declarations:src.split("\n").flatMap((l,i)=>l.includes("float flesh=")?[{line:i+1,source:l.trim()}]:[])};
        });
        const record={...state,phase:report.phase,shaders,log:this.getProgramInfoLog(program),
          previousProgram:states.get(this.getParameter(this.CURRENT_PROGRAM))?.id,
          textureUnit:this.getParameter(this.ACTIVE_TEXTURE)-this.TEXTURE0,
          textureBound:!!this.getParameter(this.TEXTURE_BINDING_2D),stack:new Error().stack};
        fn.call(this,program);record.code=nativeError.call(this);report.failedUses.push(record);
        return;
      }
      return fn.call(this,program);
    });
  }
}
