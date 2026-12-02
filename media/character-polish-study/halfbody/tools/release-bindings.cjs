// Take references while the published menu handles a real screen transition.
// No change to the file, bundled functions, renderer or the measured draw calls.
async function expose(page){
  const session=await page.context().newCDPSession(page),scripts=[];
  session.on("Debugger.scriptParsed",s=>scripts.push(s));
  await session.send("Debugger.enable");
  try{
    const script=scripts.find(s=>s.url.startsWith("file:") && s.length>2200000 && s.length<6000000);
    if(!script)throw Error("Production module missing");
    const {scriptSource:code}=await session.send("Debugger.getScriptSource",{scriptId:script.scriptId});
    const near=(tag,marker)=>code.lastIndexOf(marker,code.indexOf(tag));
    const cls=(tag,marker)=>code.slice(near(tag,marker)-40,near(tag,marker)).match(/[\w$]+$/)[0];
    const View=cls("this.lastSplitShadow","=class extends "),Match=cls("this.burstCutIn=null","=class{");
    const data=code.match(/,([\w$]+)=[\w$]+\(\{defaults:[\w$]+\.defaults,stages:[\w$]+\(/)[1];
    const off=near('variant==="spiritBurst"||',"function "),dispatch=code.slice(off,off+60).match(/^function ([\w$]+)\(/)[1];
    const k=code.indexOf("document.body.dataset.screen="),lines=code.slice(0,k).split("\n");
    if(k<0)throw Error("Unrecognised game menu");
    await session.send("Debugger.setBreakpoint",{location:{scriptId:script.scriptId,lineNumber:script.startLine+lines.length-1,columnNumber:lines.at(-1).length+(lines.length===1?script.startColumn:0)}});
    const paused=new Promise(resolve=>session.once("Debugger.paused",resolve));
    const click=page.locator(".home button").first().evaluate(el=>el.click());
    const event=await paused;
    const result=await session.send("Debugger.evaluateOnCallFrame",{callFrameId:event.callFrames[0].callFrameId,
      expression:"globalThis.halfRenderAPI=()=>({View:"+View+",Match:"+Match+",data:"+data+",dispatch:"+dispatch+"})"});
    if(result.exceptionDetails)throw Error("Could not resolve module bindings");
    await session.send("Debugger.resume");
    await click;
  }finally{await session.detach();}
}

module.exports=expose;
