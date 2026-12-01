// The stress replay dispatches stock moves on a fixed schedule so both renderers
// see the same overlapping effects, independent of AI choices and hitstop.
import { headFrame } from "../web/head-region.js";
import { Matrix4, PerspectiveCamera, Vector3 } from "three";
import { dispatch } from "../web/weapons.js";
import {Cpu} from "../web/ai.js";
import {damageCover} from "../web/cover-damage.js";

const cast = ["mecha_s","rin","melody","caster_a"];
export const renderScenarios = {
  cpuCarrier:{stage:"tidal_lock",ids:["melody","chloe"],seats:[0],cpuDuel:true},
  cpuDock:{stage:"polar_dock",ids:["rin","ak_amiya"],seats:[0],cpuDuel:true},
  windBlades:{stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  windRotor:{stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  sandLight:{stage:"dune_array",ids:["yura","rin"],seats:[0]},
  academyArt:{stage:"verdant_vault",ids:["yura","rin"],seats:[0]},
  desertArt:{stage:"dune_array",ids:["yura","rin"],seats:[0]},
  astralArt:{stage:"prism_relay",ids:["yura","rin"],seats:[0]},
  stadiumArt:{stage:"lunar_velodrome",ids:["yura","rin"],seats:[0]},
  windWide:{stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  windArt:{stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  planted:{stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  shadowFace:{stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  feetShadow:{stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  armourArt:{stage:"polar_dock",ids:["mecha_s","rin"],seats:[0]},
  lodTravel: {stage:"cloud_harvest",ids:["yura","chloe","eleanor","suzune"],seats:[0]},
  insideBlast: {stage:"polar_dock",ids:cast,seats:[0],stress:true},
  bridgeBlast: {stage:"polar_dock",ids:cast,seats:[0],stress:true},
  impact: {stage:"solar_kiln",ids:["dual_k","rin"],seats:[0]},
  mech: {stage:"polar_dock",ids:["mecha_s","rin"],seats:[0]},
  duel: {stage:"cloud_harvest",ids:["dual_k","mecha_s"],seats:[0]},
  occlusion: {stage:"verdant_vault",ids:["chloe","yura","dual_k","eleanor"],seats:[0]},
  portrait: {stage:"cloud_harvest",ids:["yura","suzune"],seats:[0]},
  nightFace: {stage:"polar_dock",ids:["rin","dual_k"],seats:[0]},
  beach: {stage:"tidal_lock",ids:["rin","suzune"],seats:[0]},
  dock: {stage:"polar_dock",ids:["dual_k","eleanor"],seats:[0]},
  cloudLayerSide: {stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  marbleStarPath: {stage:"prism_relay",ids:["yura","rin"],seats:[0]},
  cloudShelf: {stage:"cloud_harvest",ids:["yura","rin"],seats:[0]},
  marbleGrazing: {stage:"prism_relay",ids:["yura","rin"],seats:[0]},
  harborRipples: {stage:"polar_dock",ids:["dual_k","rin"],seats:[0]},
  waterDock: {stage:"polar_dock",ids:["dual_k","eleanor"],seats:[0]},
  harbor: {stage:"polar_dock",ids:["dual_k","eleanor"],seats:[0]},
  ground: {stage:"solar_kiln",ids:["dual_k","rin"],seats:[0]},
  beams: {stage:"cloud_harvest",ids:cast,seats:[0],stress:true},
  distant: {stage:"cloud_harvest",ids:["yura","suzune","chloe","eleanor"],seats:[0]},
  sunset: {stage:"solar_kiln",ids:["dual_k","rin"],seats:[0]},
  crossfire: {stage:"polar_dock",ids:cast,seats:[0],stress:true},
  four: {stage:"verdant_vault",ids:cast,seats:[0,1,2,3],stress:true},
  split: {stage:"polar_dock",ids:cast,seats:[0,1],stress:true},
  high: {stage:"polar_dock",ids:cast,seats:[0],quality:1.3,stress:true},
  ultra: {stage:"polar_dock",ids:cast,seats:[0],quality:2,stress:true},
};

const lightStudies={faceFront:["yura",0],faceQuarter:["yura",45],faceSide:["yura",90],faceBack:["yura",170],
  eyesRin:["rin",45],coatKaiden:["dual_k",65],silkSelene:["caster_a",100],hairMelody:["melody",135]};
const surfaceStudies={dockPuddle:"polar_dock",solarPanels:"cloud_harvest",starRings:"prism_relay",trackPaint:"lunar_velodrome"};
for(const [shot,stage] of Object.entries(surfaceStudies))renderScenarios[shot]={stage,ids:["yura","rin"],seats:[0]};
const districtLandmarks={
  verdant_vault:[.08,17,38],tidal_lock:[-.16,13,35],cloud_harvest:[.04,17,38],
  polar_dock:[.06,4,48],solar_kiln:[.18,18,40],dune_array:[.36,9,36],
  prism_relay:[-.50,10,35],lunar_velodrome:[.11,13,38]
};
for(const [name,[id]] of Object.entries(lightStudies)){
  renderScenarios[name]={stage:name==="eyesRin"?"polar_dock":"cloud_harvest",ids:[id,"suzune"],seats:[0]};
}
for(const id of Object.keys(districtLandmarks))for(const shot of ["overview","wide","detail"]){
  renderScenarios[shot+"_"+id]={stage:id,ids:["yura","rin"],seats:[0]};
}

export function stageReplay(run, scenario) {
  const {world,view} = run;
  if (renderScenarios[scenario]?.cpuDuel) {
    let seed=1601;
    run.cpuPilot=new Cpu(1,()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296));
    run.screen=[...world.terrain.breakableCover.values()].find(c=>c.maxHp===210 && world.stage.cover[c.box.coverIndex][5]==="screen");
    const box=run.screen.box;
    const center=box.getCenter(new Vector3());
    world.f.forEach((a,i)=>{
      a.pos.set(box.max.x+4,0,center.z+(i?7:-8));
      a.face.set(0,0,i?-1:1);
    });
    return;
  }
  const fixed = new PerspectiveCamera(44,1,.12,650);
  const aim = new Vector3();
  const study=lightStudies[scenario],headAxes=study && headFrame(study[0]);
  let faceMesh,boneIndex;
  const posed=new Matrix4(),across=new Vector3(),front=new Vector3(),vertical=new Vector3();
  if(headAxes){
    const m=view.models[0];m.model.traverse(n=>{
      if(faceMesh || !n.isSkinnedMesh)return;
      const index=n.skeleton.bones.indexOf(m.rig.head);if(index>=0){faceMesh=n;boneIndex=index;}
    });
  }
  if(scenario==="mech" || scenario==="armourArt")world.f[0].transform(true);
  if (renderScenarios[scenario]?.stress) {
    world.f.forEach((a,i) => {a.pos.set([-8,7,-4,8][i],0,[0,0,3,4][i]);});
  }
  const radius=world.stage.radius;
  const photoRoof=world.stage.crossings?.[0]??[0,0,1,1,1,0];
  const landmark={dockPuddle:[7,.04,28,-6.4,1.65,4.2],solarPanels:[photoRoof[0],photoRoof[4]+photoRoof[5]+.10,photoRoof[1],-5,2.2,5],
    starRings:[(radius+12)*Math.cos(.20),10.6,(radius+12)*Math.sin(.20),-18,-3.3,-7],
    trackPaint:[radius-9,.04,0,-6.8,2.4,-5.2],windBlades:[(radius+15)*Math.cos(.04),19,(radius+15)*Math.sin(.04),-31,1,-30],
    windRotor:[(radius+15)*Math.cos(.04),14,(radius+15)*Math.sin(.04),-49,2,18],
    sandLight:[-2,0,8,-2.6,1.72,3.6],academyArt:[13.3,5.4,-26,5.5,1.4,13],desertArt:[(radius+14)*Math.cos(.36),7,(radius+14)*Math.sin(.36),-24,-3,-9],
    astralArt:[(radius+22)*Math.cos(-.5),8,(radius+22)*Math.sin(-.5),-32,-3,14],
    stadiumArt:[(radius+19)*Math.cos(.11),13,(radius+19)*Math.sin(.11),-26,-6,-5],
    windWide:[(radius+15)*Math.cos(.04),9,(radius+15)*Math.sin(.04),-41,5,15],
    windArt:[(radius+15)*Math.cos(.04),16,(radius+15)*Math.sin(.04),-31,-10,10]}[scenario];
  const districtShot=/^(overview|wide|detail)_(.+)$/.exec(scenario||"");
  if(districtShot){
    const [,shot,id]=districtShot,[angle,h,distance]=districtLandmarks[id],wide=shot==="wide";
    const reach=radius+({tidal_lock:11,prism_relay:22,polar_dock:30,lunar_velodrome:19}[id]??15);
    aim.set(reach*Math.cos(angle),h,reach*Math.sin(angle));
    const back=wide?radius*1.02:distance;
    fixed.position.copy(aim).add(new Vector3(-back*Math.cos(angle)+.23*back*Math.sin(angle),
      wide?10:-.08*back,-back*Math.sin(angle)-.23*back*Math.cos(angle)));
    if(wide){
      aim.set(.62*reach*Math.cos(angle),h*.48,.62*reach*Math.sin(angle));
      fixed.position.set(-.49*radius*Math.cos(angle+.28),12.8,-.49*radius*Math.sin(angle+.28));
      fixed.fov=53;
    }
    if(shot==="overview"){
      fixed.fov=51;
      aim.set(.12*radius*Math.cos(angle),2,.12*radius*Math.sin(angle));
      fixed.position.set(-1.36*radius*Math.cos(angle+.33),1.04*radius,-1.36*radius*Math.sin(angle+.33));
    }
  }
  if(landmark){aim.set(...landmark.slice(0,3));fixed.position.copy(aim).add(new Vector3(...landmark.slice(3)));}
  if (scenario === "occlusion") {
    const [x,z,w,,h] = world.stage?.cover?.[0] ?? [-7,-7,10,4,1.25];
    world.f.forEach((a,i)=>a.pos.set(x+w*.5+.3+i*.3,0,z+i*.65));
    fixed.position.set(x+w*.5-1,h+.5,z-6); aim.set(x+w*.5+.3,.95,z+1);
  } else if (scenario === "beach" || scenario === "dock") {
    const r = scenario === "beach" ? 66 : 64;
    fixed.position.set(r-7,7,11); aim.set(r+24,-1,-6);
  } else if(scenario==="cloudLayerSide"){
    const r=world.stage.radius;
    fixed.position.set(r+25,1.5,-28);aim.set(r+24,-9,8);fixed.fov=49;
  } else if(scenario==="marbleStarPath"){
    fixed.position.set(-6,1.35,5);aim.set(10,.35,1.4);fixed.fov=48;
  } else if(scenario==="cloudShelf"){
    const r=world.stage.radius;
    fixed.position.set(r-5,7,18);aim.set(r+36,-7,-7);fixed.fov=48;
  } else if(scenario==="marbleGrazing"){
    fixed.position.set(6,1.45,-5);aim.set(11,.05,14);fixed.fov=51;
  } else if(scenario==="harborRipples"){
    const r=world.stage.radius;fixed.position.set(r+54,2.6,-26);aim.set(r+26,-3.6,0);
  } else if (scenario === "waterDock") {
    const r=world.stage.radius;
    fixed.position.set(r+43,1.8,34); aim.set(r+17,-3,6);
  } else if (scenario === "harbor") {
    const r=world.stage.radius;
    fixed.position.set(r+46,7,-39); aim.set(r+21,-4,-11);
  } else if (scenario === "ground") {
    const [x,z,w,d]=world.stage.cover[0];
    fixed.position.set(x+w*.5+4,2.1,z+d*.5+5); aim.set(x,.65,z);
  } else if(scenario==="insideBlast"){
    fixed.position.set(2.8,1.8,.6);aim.set(-4,1.6,-1);
  } else if(scenario==="bridgeBlast"){
    const [x,z,w,d,h]=world.stage.crossings[0];fixed.position.set(x-w*.35,h-.45,z-d*.56);
    aim.set(x,.9,z+d*1.2);
  } else if (scenario === "beams") {
    fixed.position.set(-6,3.2,8); aim.set(1,1.5,1);
  } else if (scenario === "distant") {
    world.f.forEach((a,i)=>a.pos.set((i-1.5)*3.2,0,i*2));
    fixed.position.set(-1,3.8,36); aim.set(0,1.1,1);
  } else if (scenario === "sunset") {
    fixed.position.set(-19,4,7); aim.set(65,13,-30);
  } else if (["crossfire","high","ultra"].includes(scenario)) {
    fixed.position.set(-18,5.4,10); aim.set(2,2.4,1);
  }
  if (["four","split","duel"].includes(scenario) || !scenario) return;
  const render = view.renderer.render.bind(view.renderer);
  view.renderer.render = (scene,camera) => {
    if (scene !== view.scene || !camera.isPerspectiveCamera) return render(scene,camera);
    if(scenario==="lodTravel" || scenario==="impact"){
      const at=world.f[0].pos;
      aim.copy(at);aim.y+=1.14;
      const dist=scenario==="impact"?4.4:3.+16.*(.5+.5*Math.sin(world.frame*.065));
      fixed.position.copy(aim).add(new Vector3(dist*.24,dist*.09,dist));
    }else if((scenario==="feetShadow" || scenario==="planted")){
      aim.copy(world.f[0].pos);aim.y+=.43;fixed.position.copy(aim).add(new Vector3(1.3,1.05,1.45));
    }else if(scenario==="armourArt"){
      const model=view.models[0].alt;model.rig.chest.getWorldPosition(aim);aim.y+=.14;
      fixed.position.copy(aim).add(new Vector3(.46,.18,1.10).applyAxisAngle(up,model.root.rotation.y));
    }else if(scenario==="mech"){
      const model=view.models[0].alt;model.rig.chest.getWorldPosition(aim);
      fixed.position.copy(aim).add(new Vector3(1.4,.54,2.65).applyAxisAngle(up,model.root.rotation.y));
    }else if(lightStudies[scenario]){
      const m=view.models[0],cloth=/(coat|silk)/.test(scenario),angle=study[1]*Math.PI/180;
      if(faceMesh){
        m.rig.head.updateWorldMatrix(true,false);faceMesh.updateWorldMatrix(true,false);
        posed.copy(faceMesh.matrixWorld).multiply(faceMesh.bindMatrixInverse).multiply(m.rig.head.matrixWorld)
          .multiply(faceMesh.skeleton.boneInverses[boneIndex]).multiply(faceMesh.bindMatrix);
        aim.copy(headAxes.center).applyMatrix4(posed);
        across.copy(headAxes.across).transformDirection(posed);vertical.copy(headAxes.up).transformDirection(posed);
        front.crossVectors(across,vertical).normalize();
      }else{
        m.rig.head.getWorldPosition(aim);front.set(0,0,1).applyAxisAngle(up,m.root.rotation.y);
        across.crossVectors(up,front);vertical.copy(up);
      }
      if(cloth)m.rig.chest.getWorldPosition(aim);
      view.sun.position.copy(front).multiplyScalar(Math.cos(angle)).addScaledVector(across,Math.sin(angle))
        .addScaledVector(vertical,.44).normalize().multiplyScalar(85).add(view.sun.target.position);
      view.sun.updateMatrixWorld();
      fixed.position.copy(aim).addScaledVector(front,cloth?1.95:.60).addScaledVector(vertical,cloth?.12:.012);
    }else if (scenario === "portrait" || scenario === "shadowFace" || scenario === "nightFace") {
      view.models[0].rig.head.getWorldPosition(aim); aim.y -= .03;
      fixed.position.copy(aim).add(new Vector3(.15,.04,.99).applyAxisAngle(up, view.models[0].root.rotation.y));
    }
    fixed.aspect = camera.aspect; fixed.updateProjectionMatrix();
    fixed.lookAt(aim); fixed.updateMatrixWorld();
    return render(scene,fixed);
  };
}
const up = new Vector3(0,1,0);

export function advanceReplay(run, frame, stress) {
  const {world,view} = run;
  view.captureMotion(world);
  if (run.cpuPilot) {
    const [p,c]=world.f;
    world.tick([{x:.35*Math.sin(frame*.03),releaseShot:frame%44===23},run.cpuPilot.sample(world,c)]);
    // Exercise each first use at a known tick with the real roster payloads,
    // victim and destructible collider. The opponent keeps its normal AI.
    let action;
    if (frame===2 && p.def.character_id==="melody") {
      dispatch(world,p,c,p.kit.special_shot);
      action="beam";
    }
    if (frame===6) {
      if (c.arts) dispatch(world,c,p,c.kit.special_shot);
      else dispatch(world,p,c,p.kit.charge_shot);
      action="volley";
    }
    if (frame===10) {
      world.hit(c,p,c.kit.main_shot,"shot",c.face);
      action="hit";
    }
    if (frame===14) {
      const cover=run.screen;
      damageCover(world,p,cover.box,cover.maxHp);
      action="coverBreak";
    }
    view.events(world.events);
    return action;
  }
  world.tick(world.f.map((a,i) => {
    if(stress && a.def.character_id==="sylvie" && frame%120===12)return {press:["special_melee"]};
    if(stress && a.def.character_id==="sylvie" && frame%54===34)return {press:["special_shot"]};
    if(stress && a.def.character_id==="noel" && frame%120===12)return {press:["special_melee"],specialMeleeAxis:{x:0,z:1}};
    if(stress && a.def.character_id==="noel" && frame%54===34)return {press:["sub_shot"],subAxis:{x:1,z:0}};
    if(lightStudies[run.scenario] || run.scenario==="planted" || run.scenario==="shadowFace")return {z:0,held:{}};
    const phase = (frame+i*23)%90;
    return {z:stress ? 0 : phase<45 ? .65 : -.65, held:{main_shot:phase===17,jump:!stress && phase>=55 && phase<65}};
  }));
  if (stress) {
    const [lily,rin,melody,caster] = world.f;
    for (const a of world.f) a.awake = 90;
    if (frame%24 === 0) {
      dispatch(world,melody,melody.opponent,melody.kit.special_shot);
      dispatch(world,rin,rin.opponent,rin.kit.sub_shot);
    }
    if (frame%48 === 0) dispatch(world,caster,caster.opponent,caster.kit.sub_shot);
    if (run.scenario!=="beams" && frame%48 === 6) world.weapons.push({type:"blast",a:lily,b:lily.opponent,m:lily.def.moves.special_shot,
      pos:new Vector3(2,.9,-1.5),age:0,radius:.25,victims:new Set(world.f)});
    if(run.scenario==="bridgeBlast"){
      const [x,z,,d]=world.stage.crossings[0];
      for(const shot of world.weapons)if(shot.type==="blast")shot.pos.set(x,.9,z+d);
    }
    // Repeated hitscan flashes exercise allocation and retirement at combat frequency.
    for (let i=0;i<2;i++) {
      const origin=rin.pos.clone().add(new Vector3(0,1.1+i*.2,0));
      world.emit("tracer",rin,{pos:origin,end:origin.clone().add(new Vector3(-5,.2,Math.sin(frame*.19+i)*3))});
    }
  }
  if(run.scenario==="impact" && frame%16===0){
    const a=world.f[0],at=a.pos.clone();at.y+=.82;
    world.emit("hit",a,{victim:a,attacker:world.f[1],delivery:"contact",kind:"heavy",direction:new Vector3(.8,.1,.4),
      color:[1,.55,.21],pos:at,impactPos:at,move:world.f[1].kit.melee});
  }
  view.events(world.events);
}
