// Embed each asset independently. A full release can exceed a JS engine's
// maximum string length even when its largest individual fighter fits easily.
import {readFile,readdir,open,rename,rm} from "node:fs/promises";
import {gzipSync} from "node:zlib";
const base=new URL("../dist/",import.meta.url),credits=[];
const destination=new URL("../Aurora Circuit.html",import.meta.url);
const temporary=new URL("../Aurora Circuit."+process.pid+".tmp",import.meta.url);
const output=await open(temporary,"wx");
async function embed(dir){
  for(const entry of await readdir(new URL(dir,base),{withFileTypes:true})){
    const name=dir+entry.name;
    if(entry.isDirectory()){await embed(name+"/");continue;}
    if(name.startsWith("assets/credits/")){
      credits.push(name+"\n"+await readFile(new URL(name,base),"utf8"));continue;
    }
    if(name.startsWith("assets/art/"))continue;
    const key=name.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;");
    const data=gzipSync(await readFile(new URL(name,base)),{level:6});
    await output.writeFile('<script type="application/octet-stream" data-packed="'+key+'">'+data.toString("base64")+'</script>\n');
  }
}
try{
  const css=await readFile(new URL("web/ui.css",base),"utf8");
  const template=(await readFile(new URL("index.html",base),"utf8"))
    .replace(/<script type="application\/json" id="asset-versions">[^<]*<\/script>/, "").replace(
    /<link id="game-style" rel="stylesheet" href="web\/ui.css"[^>]*>/,()=>"<style>"+css+"</style>");
  const parts=template.split('<script type="module" src="web/main.js"></script>');
  if(parts.length!==2)throw Error("Missing offline entry point");
  await output.writeFile(parts[0]);await embed("assets/");
  const bootstrap=`window.__AF_PACK__=Object.create(null);
for(const node of document.querySelectorAll("script[data-packed]")){
  Object.defineProperty(window.__AF_PACK__,node.dataset.packed,{
    enumerable:true,configurable:true,get(){return node.textContent}
  });
  node.remove();
}`;
  const js=await readFile(new URL("web/main.js",base),"utf8");
  credits.push(await readFile(new URL("THREE-LICENSE.txt",base),"utf8"));
  await output.writeFile("<script>"+bootstrap+"</script>\n<script type=\"module\">"+js.replace(/<\/script/gi,"<\\/script")+"</script>");
  await output.writeFile(parts[1].replace("</body>",()=>'<script type="text/plain" id="asset-credits">'+
    credits.join("\n\n").replace(/<\/script/gi,"<\\/script")+"</script></body>"));
  const {size}=await output.stat();
  await output.close();await rename(temporary,destination);
  console.log("Offline release:",(size/1048576).toFixed(1),"MiB");
}catch(error){
  await output.close();await rm(temporary,{force:true});throw error;
}
