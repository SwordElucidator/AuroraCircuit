import assert from "node:assert/strict";
import capture from "./capture-character-rsi.cjs";

export async function measureDuelBudget(stage) {
  return capture.withBrowser(async(browser,url)=>{
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    try {
      await page.goto(url);
      const result=await page.evaluate(async stage=>{
        const [{View},{Match,prepare},{dispatch}]=await Promise.all([
          import("/web/view.js"),import("/web/combat.js"),import("/web/weapons.js")]);
        const {preferences,save}=await import("/web/input.js");
        const {damageCover}=await import("/web/cover-damage.js");
        const {loadOfficialPackages,mountPackages}=await import("/web/fighter-packages.js");
        const {stagesIn}=await import("/web/stage-packages.js");
        const tiers=[.75,1,1.3,.4].map(quality=>{
          save({...preferences(),quality});
          return preferences().quality;
        });
        const read=path=>fetch(path).then(response=>response.json());
        const packages=await loadOfficialPackages(read);
        mountPackages(packages);
        const roster=Object.fromEntries(packages.flatMap(p=>p.entries.map(e=>[e.id,e.definition])));
        const data=prepare({defaults:(await read("/assets/game-data.json")).defaults,stages:stagesIn(packages),roster},{legacyRoster:false});
        const canvas=document.body.appendChild(document.createElement("canvas"));
        canvas.style.cssText="width:1920px;height:1080px";
        const view=new View(canvas), ids=["melody","chloe"];
        view.setQuality(.75);
        try{
          await view.load(data,ids,stage);
          const w=new Match(data,ids,data.stages[stage],view);
          const draw=()=>view.draw(w,1/60,[0]);
          const shadow=view.sun.shadow, original=shadow.updateMatrices.bind(shadow);
          let passes=0;shadow.updateMatrices=(...args)=>{passes++;return original(...args);};
          const cadence=[];
          for(let f=0;f<5;f++) {
            w.tick();w.tick();const last=passes;draw();cadence.push(passes-last);
          }
          const low=[canvas.width,canvas.height,shadow.mapSize.x];
          const samplers=[...view.samplers];const lowFilter=samplers.length>0 && samplers.every(([t])=>t.anisotropy<=2);
          const gl=view.renderer.getContext(), link=gl.linkProgram.bind(gl);
          let links=0;
          gl.linkProgram=program=>{links++;return link(program);};
          const info=view.renderer.info;
          info.autoReset=false;info.reset();
          const [a,b]=w.f;dispatch(w,a,b,a.kit.special_shot);dispatch(w,a,b,a.kit.charge_shot);
          w.hit(b,a,b.kit.main_shot,"shot",b.face);
          const screen=w.terrain.breakableCover.values().next().value;
          damageCover(w,a,screen.box,screen.hp);
          const ports=w.weapons.filter(s=>s.type==="beam" && s.a===a).length;
          const rounds=w.weapons.filter(s=>s.type==="bolt" && s.a===a).length;
          const events=w.events.map(e=>e.type);
          view.events(w.events);draw();
          const calls=info.render.calls, extraPrograms=links;
          const linked=info.programs.every(p=>gl.getProgramParameter(p.program,gl.LINK_STATUS));
          gl.linkProgram=link;
          const materials=new Set(), geometries=new Set(), borrowed=new Set(), limbPrograms=new Set();
          view.warmTemplates.traverse(o=>{
            if(o.material)materials.add(o.material);
            if(o.userData.borrowedGeometry) {
              borrowed.add(o.geometry);
              limbPrograms.add(view.renderer.properties.get(o.material).currentProgram);
            } else if(o.geometry && !o.isSprite)geometries.add(o.geometry);
          });
          let freedMaterials=0,freedGeometry=0,freedBorrowed=0;
          for(const m of materials)m.addEventListener("dispose",()=>freedMaterials++);
          for(const g of geometries)g.addEventListener("dispose",()=>freedGeometry++);
          for(const g of borrowed)g.addEventListener("dispose",()=>freedBorrowed++);
          dispatch(w,b,a,b.kit.main_shot);draw();
          const drawnParts=[];
          for(const [shot,art] of view.visual) if(shot.type==="limb") art.traverse(mesh=>{
            if(!mesh.userData.borrowedGeometry)return;
            const program=view.renderer.properties.get(mesh.material).currentProgram;
            if(program)drawnParts.push(limbPrograms.has(program));
          });
          // Compare the same pose over one complete two-draw shadow cycle.
          const averageCalls=()=>{info.reset();draw();draw();return info.render.calls/2;};
          const wingGlass=view.models[0].spectrum.mounts[0].pinion.material;
          const glassVersion=wingGlass.version;
          const lowCalls=averageCalls();
          const stableWingGlass=wingGlass.version===glassVersion;
          view.setQuality(1);
          const restoredFilter=samplers.every(([t,v])=>t.anisotropy===v);
          draw();const native=canvas.width, defaultCalls=averageCalls();
          for(let i=0;i<40;i++)view.frameBudget.sample(.028);
          draw();const reduced=canvas.width;
          for(let i=0;i<240;i++)view.frameBudget.sample(1/60);
          draw();const recovered=canvas.width;
          view.setQuality(1.3);draw();const high=canvas.width;
          gl.finish();const error=gl.getError();
          view.reset(view.activeAssetUrls);await Promise.resolve();
          return {tiers,calls,linked,high,ports,rounds,events,lowCalls,defaultCalls,cadence,low,lowFilter,restoredFilter,extraPrograms,native,reduced,recovered,error,
            materials:materials.size,geometries:geometries.size,freedMaterials,freedGeometry,drawnParts,freedBorrowed,stableWingGlass,
            retained:!!view.warmTemplates || !!view.warmEffects.size};
        }finally{view.dispose();canvas.remove();}
      },stage);

      return {...result,errors};
    }finally{await page.close();}
  });
}

export function verifyDuelBudget(result) {
  assert.deepEqual(result.cadence,[1,0,1,0,1]);assert.deepEqual(result.low,[1280,720,1024]);
  assert.ok(result.lowFilter && result.restoredFilter);
  assert.equal(result.extraPrograms,0);assert.equal(result.error,0);
  assert.equal(result.native,result.recovered);assert.ok(result.reduced<result.native);
  assert.ok(result.materials>0 && result.geometries>0);
  assert.equal(result.materials,result.freedMaterials);assert.equal(result.geometries,result.freedGeometry);
  assert.ok(result.drawnParts.length && result.drawnParts.every(Boolean));
  assert.equal(result.stableWingGlass,true);
  assert.equal(result.freedBorrowed,0);
  assert.equal(result.retained,false);assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.tiers,[.75,1,1.3,1]);
  assert.ok(result.ports===5 && result.rounds>=2,"beam or volley absent");
  assert.ok(result.events.includes("hit") && result.events.includes("coverBreak"),"impact or destruction absent");
  assert.ok(result.linked && result.calls>0 && result.high>result.native);
  assert.ok(result.lowCalls>0 && result.lowCalls<result.defaultCalls,
    `same-pose draw calls: smooth ${result.lowCalls}, default ${result.defaultCalls}`);
}
