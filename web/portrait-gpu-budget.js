// Read completed queries at later frames. Keep one outstanding pool per view
// and leave GPU queries owned by profilers alone.
export class PortraitGpuBudget {
  constructor(gl){
    this.gl=gl;
    this.timer=gl.getExtension("EXT_disjoint_timer_query_webgl2");
    this.pending=[];
    this.free=[];
    this.level=0;
    this.hot=0;
    this.cool=0;
    this.hold=0;
  }
  get scale(){return 1-.075*this.level;}
  observe(ms){
    if(!Number.isFinite(ms) || ms<=0)return;
    if(this.hold){this.hold--;return;}
    this.hot=ms>4.9 ? this.hot+(ms>6?2:1) : Math.max(0,this.hot-1);
    this.cool=Math.max(0,this.cool+(ms<3.5 ? 1 : ms>4.9 ? -5 : -1));
    if(this.hot>=3 && this.level<5){
      this.level++;this.hot=this.cool=0;this.hold=3;
    }else if(this.cool>=48 && this.level>0){
      this.level--;this.hot=this.cool=0;this.hold=6;
    }
  }
  start(){
    const {gl,timer,pending,free}=this;
    if(!timer)return false;
    if(gl.getParameter(timer.GPU_DISJOINT_EXT)){
      this.hot=this.cool=this.hold=0;
      while(pending.length)gl.deleteQuery(pending.pop());
      return false;
    }
    while(pending.length && gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
      const q=pending.shift();
      this.observe(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
      free.push(q);
    }
    if(pending.length>=4 || gl.getQuery(timer.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))return false;
    const q=free.pop()??gl.createQuery();
    if(!q)return false;
    gl.beginQuery(timer.TIME_ELAPSED_EXT,q);this.active=q;
    return true;
  }
  end(){
    this.gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    this.pending.push(this.active);this.active=null;
  }
  dispose(){
    for(const q of [...this.pending,...this.free])this.gl.deleteQuery(q);
    this.pending.length=this.free.length=0;
  }
}
