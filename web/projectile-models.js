import {projectileKind} from "./bolt-shape.js";
import * as T from "three";
import {addOriginium} from "./originium-art.js";
import { shellGeometry } from "./anime-modeling.js";
import { ProjectileModel, bodyMaterial, energyEdgeMaterial, flightInkMaterial, metal, light, plasma, crystalGlow, darkRunic, holoTech } from "./projectile-surface.js";

import { moonGrainMotif } from "./yura-fx.js";
import { moonClaw, moonPair, moonClawLip, moonPairLips } from "./moon-blades.js";
import { astralPearl, pearlGimbal, crownDart, crownHalo } from "./eleanor-fx.js";
import { sayaInk } from "./rin-vfx.js";
import { eighthNote, eighthRim, minorNotes, minorRim, staffWake } from "./cafe-music-fx.js";
import { iceCrystal } from "./ice-crystal.js";
import { shotParticles, particleFamilies } from "./shot-particles.js";
import { pulseCore, pulseNeedle, chordPrism, needleRim, chordRim } from "./melody-fx.js";

const tau = 2*Math.PI;
const pearl=0xe9faff, silver=0x9eb8d4, steel=0x344567, midnight=0x273660;
const gold=0xf1ba56, gilt=0xffebaa;
const garnet=0xa52653, blush=0xff95ad, brass=0xa87235;
const models=new Map();
// Both rifles keep the same contact collar. The solid bright facet fills
// more of its interior, leaving the finger shot's longer four vanes distinct.
const rifleNeedle=model=>pulseNeedle(model,.395);
const fingerNeedle=model=>pulseNeedle(model,.36);

function ribs(count, draw, phase=0) {
  for (let i=0;i<count;i++) draw(phase+tau*i/count,i);
}
// A rigid cutting edge with a curved spine. Units are shot radii.
function edge(model, rows, color, finish = metal) {
  return model.part(shellGeometry(rows.map(([z,x,w,h])=>[z,x,0,w,h])).rotateX(Math.PI/2),color,finish);
}

function katana(model) {
  edge(model,[[-.43,0,.13,.054],[-.21,.008,.17,.064],[.49,.04,.155,.058],
    [1.05,.14,.122,.045],[1.43,.23,.082,.031],[1.70,.35,.003,.003]],0xa8d8ff,holoTech);
  edge(model,[[-.41,-.10,.025,.018],[.24,-.108,.045,.023],[.87,-.018,.04,.021],
    [1.26,.083,.036,.016],[1.70,.35,.002,.002]],pearl);
  // Two bevels flank a recessed fuller; the exposed channel picks up the
  // salvo tint along the length of the blade.
  for (const side of [-1,1]) {
    const fuller=edge(model,[[-.28,.008,.012,.009],[.14,.024,.018,.015],
      [.62,.067,.016,.012],[1.04,.143,.008,.007],[1.32,.211,.002,.003]],silver);
    fuller.translate(side*.026,.052,0);
  }
  model.turned([[-1.36,.02],[-1.29,.105],[-1.19,.087],[-.56,.080],[-.44,.108]],midnight);
  for(let i=0;i<5;i++) model.hoop(.084,.016,-.63-.12*i,silver,.22);
  model.turned([[-.55,.12],[-.52,.26],[-.46,.285],[-.42,.15]],gilt,metal,10).scale(1.13,.73,1);
}

// A tilted, two-colour inlay is readable from above and from the target's side.
function moonSeal(model) {
  const r=.32, half=new T.Shape();
  half.moveTo(0,r);
  half.absarc(0,0,r,Math.PI/2,-Math.PI/2,true);
  half.absarc(0,-r/2,r/2,-Math.PI/2,Math.PI/2,false);
  half.absarc(0,r/2,r/2,-Math.PI/2,Math.PI/2,true);
  for (const i of [0,1]) {
    const fill=i ? 0xd9fdff : 0x413481, dot=i ? 0x413481 : 0xd9fdff;
    model.part(new T.ShapeGeometry(half,16).rotateZ(i*Math.PI).rotateX(-.98)
      .translate(0,.03,.49),fill,i ? light : metal);
    model.part(new T.CircleGeometry(.052,14).translate(0,r*(i ? -.5 : .5),.008)
      .rotateX(-.98).translate(0,.03,.49),dot,metal);
  }
}
function moonBlade(model, night=false) {
  // Each horn tapers in width and in thickness. The long arc lies across flight.
  const p=[], colors=[], idx=[];
  for(let j=0;j<=48;j++){
    const t=j/48,a=(t-.5)*Math.PI*1.44,spread=Math.sin(t*Math.PI)**.75;
    for(const [inset,height,shade] of [[0,0,1],[.10,.16,.93],[.42,.08,.54],[.56,0,.31],[.13,-.10,.64],[0,0,1]]) {
      const radius=1.63-inset*spread;
      p.push(radius*Math.sin(a),height*spread,radius*Math.cos(a)-.63);
      colors.push(shade,shade,shade);
    }
    if(j) for(let k=0;k<5;k++){const n=6*j+k;idx.push(n-6,n,n-5,n,n+1,n-5);}
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(p,3));
  g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  g.setIndex(idx);g.computeVertexNormals();
  model.part(g,night ? 0x242033 : 0xa6eaff);
  model.part(g.clone().scale(.79,.78,.80).translate(0,.045,.17),night ? 0x4b3974 : 0x9583ff,plasma);
  if (!night) moonSeal(model);
}

function vulcanRound(model) {
  model.turned([[-1.05,0],[-1.05,.23],[-.94,.31],[-.70,.31],[-.65,.28],
    [.25,.29],[.52,.25],[.85,.14],[1.06,.025],[1.08,0]],gold);
  model.turned([[-1.11,.11],[-1.12,.23],[-1.04,.28],[-.87,.27]],steel);
  model.hoop(.22,.035,-1.11,gilt);
  model.turned([[-1.14,0],[-1.14,.19],[-1.10,.21]],0xffefc8,light);
  model.hoop(.285,.028,.17,brass);
  model.turned([[.28,.292],[.47,.26],[.72,.19],[1.10,.014],[1.12,0]],0xffe4a0);
  model.hoop(.309,.024,-.70,gilt);
}

function roseRocket(model) {
  model.turned([[-1.1,.14],[-.99,.24],[-.77,.23],[-.71,.34],[.28,.38],[.60,.33],
    [.91,.20],[1.22,.04],[1.28,0]],garnet,metal,16);
  model.turned([[.32,.38],[.55,.35],[.83,.27],[1.24,.035],[1.28,0]],blush,metal,12);
  model.hoop(.37,.026,.29,gilt);
  ribs(4,a=>model.vane([[-1.19,.64,.012,.01],[-.97,.58,.13,.046],
    [-.72,.39,.18,.085],[-.31,.31,.04,.02]],a,pearl),Math.PI/4);
  model.gem(.17,.35,0xffd394,7,plasma).translate(0,0,-1.05);
}
function vernierMissile(model) {
  model.turned([[-1.22,.12],[-1.08,.20],[-.82,.16],[.39,.15],[.61,.13],[1.36,0]],pearl,metal,10);
  model.turned([[.43,.157],[.64,.13],[1.38,0]],0xd25579,metal,8);
  ribs(3,a=>model.vane([[-1.33,.47,.008,.007],[-1.06,.36,.056,.043],
    [-.69,.20,.098,.046],[-.22,.145,.015,.01]],a,0x52bda6));
  model.gem(.12,.44,0x7dffe1,6,plasma).translate(0,0,-1.19);
}

// Each petal cups the core, widens at the lip and curls around its neighbour.
function rosePetals(model, count, spread, height, twist, color, phase=0) {
  ribs(count,angle=>{
    const rows=[];
    for(let i=0;i<=8;i++) {
      const t=i/8, radius=spread*(.16+.81*Math.sin(t*1.65)+.12*t*t);
      rows.push([height*(t-.46),radius,.025+spread*.56*Math.sin(Math.PI*t)**.72,
        .014+.09*spread*Math.sin(Math.PI*t)]);
    }
    const petal=model.vane(rows,0,color,crystalGlow);
    const p=petal.attributes.position;
    for (let i=0;i<p.count;i++) {
      const a=angle+twist*(p.getZ(i)/height+.46), x=p.getX(i), y=p.getY(i);
      p.setXY(i,x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a));
    }
    petal.computeVertexNormals();
  },phase);
}
function roseCalyx(model) {
  model.turned([[-1.13,0],[-.66,.09],[-.36,.18],[.06,.07]],0x397c6a,metal,6);
  ribs(5,a=>model.vane([[-.68,.53,.008,.01],[-.47,.30,.08,.03],[-.36,.16,.10,.04],
    [-.08,.24,.035,.025]],a,0x7fd9ac));
}
function roseBud(model) {
  roseCalyx(model);
  rosePetals(model,5,.53,.89,.88,0x851b49);
  rosePetals(model,4,.34,.99,1.32,blush,.63);
  model.gem(.28,1.16,0xffebbe,6,plasma);
}
function crystalRose(model) {
  roseCalyx(model);
  rosePetals(model,7,.90,.65,.84,0xcf396c);
  rosePetals(model,5,.65,.91,1.11,0xff8cb3,.4);
  rosePetals(model,4,.35,1.03,1.54,0xffccd6,.83);
  model.gem(.22,1.28,gilt,6,plasma);
}
function roseNeedle(model) {
  model.gem(.13,4.2,0xffb5d5,5,crystalGlow);
  ribs(3,a=>{
    model.vane([[-1.71,.42,.012,.01],[-1.32,.27,.09,.052],[-.88,.12,.10,.03],[.41,.08,.014,.01]],a,garnet,metal);
    const spine=edge(model,[[-1.12,.26,.029,.012],[-.61,.15,.071,.029],[-.25,.09,.018,.01],
      [.51,.16,.008,.008],[.73,.08,.041,.018],[2.35,0,.003,.003]],gilt,plasma);
    spine.rotateZ(a);
  });
  rosePetals(model,3,.27,.83,2.25,blush);
}
function budRim(model) {
  rosePetals(model,5,.54,.28,.32,0xffcbbb,.75);
}
function bloomRim(model) {
  rosePetals(model,7,.91,.34,.54,0xffd8c0,.35);
}
function thornEdge(model) {
  model.gem(.071,4.45,0xffdcdf,4,plasma).translate(.048,0,.08);
}

// A thin luminous edge preserves the identity of cuts and thrusts at range.
function stormSpine(model) {
  model.gem(.23,2.62,0xddffff,5,plasma);
  ribs(2,a=>model.vane([[.15,.11,.025,.018],[.52,.31,.11,.065],
    [.70,.17,.078,.042],[1.45,0,.004,.004]],a,0x87bfff,holoTech));
}
function stormFins(model) {
  for (const hand of [-1,1]) {
    const sections=[];
    for (let i=0;i<=12;i++) {
      const t=i/12, a=hand*(.18+t*4.3), width=.008+.074*Math.sin(t*Math.PI);
      const radius=.07+.16*(1-t);
      sections.push([-1.35+2.5*t,radius*Math.cos(a),radius*Math.sin(a),width,width*.45]);
    }
    model.part(shellGeometry(sections).rotateX(Math.PI/2),hand<0 ? 0x74dfff : 0xdcffff);
  }
}
// Span is measured across the flight axis. Each section has a solid folded
// ridge, with swept-back tips and an independent luminous cutting lip.
function sweptFlash(span, sweep, width, offset) {
  const rows=[];
  for (let i=0;i<=14;i++) {
    const x=i/7-1, taper=1.01-x*x;
    rows.push([span*x,0,offset-sweep*x*x,.046*taper,width*taper]);
  }
  return shellGeometry(rows).rotateZ(-Math.PI/2);
}
function flashRidge(model) {
  model.part(sweptFlash(1.74,.96,.13,.32),0x9a8bff,holoTech);
  for (const side of [-1,1]) {
    const fin=model.vane([[-1.27,.94,.012,.012],[-.77,.78,.12,.06],
      [-.31,.64,.15,.07],[.14,.41,.019,.02]],side<0 ? Math.PI : 0,0x857bd8,plasma);
    fin.rotateZ(side*.17);
  }
}
function flashEdge(model) {
  model.part(sweptFlash(1.86,1.10,.14,.54),0xcdb5ff);
  model.part(sweptFlash(1.30,.76,.070,.04).rotateZ(.11),0x69faff);
}
function vortex(model) {
  for (const side of [-1,1]) {
    const arc=new T.TorusGeometry(1.14,.028,5,30,Math.PI*.82);
    model.part(arc.rotateZ(side*Math.PI/2).rotateX(Math.PI/2),side>0 ? 0xcfb4ff : 0x94faff);
  }
}
function moonEdge(model) {
  model.part(sweptFlash(1.48,.99,.058,1.04),0xbaedff);
}

function wingedSpear(model) {
  model.gem(.25,2.35,0xffeabd,6,plasma);
  edge(model,[[-.42,0,.10,.06],[-.12,0,.31,.13],[.54,0,.17,.085],[1.62,0,.003,.003]],gilt);
  ribs(2,a=>model.vane([[-1.17,.64,.013,.014],[-.83,.57,.12,.075],
    [-.56,.32,.15,.08],[.15,.12,.05,.026]],a,0xa73024,metal));
}
function siegeLance(model) {
  model.turned([[-1.30,0],[-1.22,.18],[-.62,.27],[-.39,.41],[.08,.39],
    [.54,.30],[1.52,.015],[1.57,0]],gold,metal,8);
  model.hoop(.39,.069,-.32,0xff882b,0,tau,plasma);
  ribs(5,a=>{
    model.vane([[-.08,.38,.09,.08],[.22,.35,.128,.14],[.68,.24,.068,.095],
      [1.56,0,.004,.004]],a,gilt,metal);
    model.vane([[-1.48,.58,.012,.01],[-1.02,.48,.13,.10],[-.84,.57,.11,.08],
      [-.41,.29,.04,.02]],a,0xc64020,metal);
  });
}
function piercingNeedle(model) {
  model.turned([[-1.65,0],[-1.29,.078],[-.35,.13],[.25,.10],[2.33,0]],0xffedbc,metal,6);
  model.hoop(.32,.027,-.46,gilt,0,tau,light);
  model.hoop(.45,.022,-1.03,0xffce88,0,tau,holoTech);
}
function votiveSword(model) {
  edge(model,[[-.43,0,.14,.065],[-.22,0,.24,.086],[.06,0,.19,.068],
    [1.08,0,.14,.052],[1.67,0,.002,.002]],0xffebc5,light);
  edge(model,[[-.41,0,.06,.090],[.02,0,.073,.082],[.91,0,.044,.071],[1.42,0,.002,.034]],garnet,darkRunic);
  model.turned([[-1.12,0],[-1.03,.12],[-.92,.064],[-.52,.057],[-.43,.12]],brass,metal,8);
  for (const side of [-1,1])
    edge(model,[[-.57,side*.04,.10,.07],[-.47,side*.22,.15,.064],
      [-.34,side*.41,.081,.034],[-.15,side*.49,.003,.002]],0xc53654);
  model.gem(.122,.34,0xff415f,6,crystalGlow).translate(0,0,-.47);
}

function judgmentSword(model) {
  edge(model,[[-.67,0,.18,.087],[-.34,0,.32,.13],[.09,0,.23,.10],
    [.33,0,.28,.10],[1.60,0,.14,.057],[2.13,0,.002,.002]],0xffefb0);
  edge(model,[[-.61,0,.13,.14],[.13,0,.12,.14],[1.30,0,.062,.095],[1.89,0,.003,.022]],0xc33154,darkRunic);
  model.gem(.076,1.98,0xffab53,5,plasma).scale(1,2.4,1).translate(0,0,.42);
  model.turned([[-1.41,0],[-1.28,.16],[-1.11,.084],[-.69,.078],[-.57,.18]],garnet,metal,8);
  for (const side of [-1,1]) for (let i=0;i<3;i++) {
    const root=-.69+i*.16, span=.87-.15*i;
    edge(model,[[root,side*.13,.09,.057],[root+.13,side*.37,.15,.10],
      [root+.35,side*(span-.11),.104,.056],[root+.70,side*span,.003,.003]],i===1 ? garnet : gilt);
  }
  // A tilted cathedral rose with eight inlaid lancets, baked into the rigid body.
  model.hoop(.72,.041,-.59,gilt,.62);
  for(let i=0;i<8;i++) {
    const lancet=new T.TorusGeometry(.12,.015,4,4).scale(.59,1.32,1)
      .translate(0,.58,0).rotateZ(i*tau/8).rotateX(.62).translate(0,0,-.59);
    model.part(lancet,0xffc765,light);
  }
}

// Flat delta silhouette from either flank. The split blue fins sweep back
// past a narrow four-facet fuselage, leaving the telemetry spine exposed.
function telemetryDart(model) {
  model.gem(.22,2.8,0x408bdb,4,holoTech);
  for (const hand of [-1,1]) {
    edge(model,[[-1.20,hand*.86,.018,.025],[-.78,hand*.54,.21,.07],
      [-.24,hand*.32,.21,.085],[.66,hand*.08,.045,.04]],0x57cbff,holoTech);
  }
  model.turned([[-1.38,.10],[-1.14,.18],[-.92,.15]],0x72ffff,plasma,6);
}
function telemetrySpine(model) {
  model.gem(.065,2.28,0xc6ffff,4,plasma).translate(0,.105,.19);
}
// A thick, blunt-shouldered penetrator and two tall longitudinal vanes.
function overheadSlug(model) {
  model.turned([[-1.18,0],[-1.18,.32],[-.91,.46],[.38,.44],[.62,.32],[1.46,0]],0xffac46,crystalGlow,6);
  for (const angle of [0,Math.PI]) model.vane([[-1.40,.68,.04,.05],[-1.14,.65,.19,.12],
    [-.55,.48,.18,.16],[.48,.40,.05,.07]],angle,0x3895a9,holoTech);
  model.gem(.24,.63,0xffeb96,6,plasma).translate(0,0,-1.18);
}
function slugCollars(model) {
  for (const z of [-.82,.24]) model.hoop(.442,.026,z,0x96ffff,0,tau,plasma);
}
function frostBlade(model) {
  // The flat asymmetric bevel reads broadside. The open pommel reads end-on.
  edge(model,[[-.45,0,.075,.05],[-.16,0,.39,.135],[.15,.018,.32,.11],
    [.79,.045,.15,.07],[1.43,.06,.004,.004]],0xc7f6ff,crystalGlow);
  model.turned([[-.99,.065],[-.90,.09],[-.41,.075],[-.35,.16]],midnight,metal,8);
  model.part(new T.TorusGeometry(.185,.039,6,20).rotateX(Math.PI/2).translate(0,0,-1.14),0xccdbff,light);
}
function forkedKunai(model) {
  model.gem(.18,2.35,0x7163cf,5,holoTech);
  edge(model,[[-.78,0,.08,.075],[-.35,0,.22,.15],[.23,0,.21,.12],
    [1.52,0,.003,.003]],0xa5f7ff,crystalGlow);
  for (const side of [-1,1])
    edge(model,[[-.60,side*.54,.009,.008],[-.39,side*.43,.14,.071],
      [-.16,side*.26,.16,.10],[.29,side*.11,.06,.045],[.67,0,.01,.01]],0x8cd9ff,crystalGlow);
}
function coffinLance(model) {
  model.gem(.14,2.85,0x92d9ff,6,crystalGlow);
  for (const [radius,z,tilt] of [[.54,-.67,.63],[.42,.10,-.52]]) {
    model.hoop(radius,.026,z,0x8db9ff,tilt);
    for (let i=0;i<6;i++) {
      const rune=new T.TorusGeometry(.085,.016,4,4).scale(.68,1.2,1)
        .translate(0,radius,0).rotateZ(i*tau/6).rotateX(tilt).translate(0,0,z);
      model.part(rune,0xbfffff,crystalGlow);
    }
  }
}
function railFlechette(model) {
  model.gem(.27,3.12,pearl,4,crystalGlow);
  ribs(2,a=>model.vane([[-1.36,.19,.025,.02],[-.78,.35,.12,.05],
    [.62,.30,.10,.05],[1.12,.12,.018,.02]],a,0x9186cb,holoTech));
  model.hoop(.39,.04,-.54,0x87fffb);
}
function sayaWave(model) {
  const rows = [];
  for (let i=0; i<=12; i++) {
    const x = i/6 - 1, width = .009 + .16*(1-x*x);
    rows.push([1.85*x, 0, .68-.84*x*x, width*.24, width]);
  }
  model.part(shellGeometry(rows).rotateZ(Math.PI/2), pearl);
}
// Each palette sets particle colour, lifetime, spread, halo radius, emission
// offset on +Z, and grain shape. The solid body and its energy lip use independent finishes.
const {ice, sparks, petals, stars, lightning: arcs, feathers, crescent, notes, flame} = particleFamilies;
const iceWake = {edgeColor:0xb39bff, spiral:1.3, secondaryFamily:stars, coreWhite:.24};
function singleBuster(model) {
  // Rounded caps match the swept body. The single shot keeps the long bore
  // and rear extent of the paired gun while gaining a 24 cm contact diameter.
  const radius=.12/.29, profile=[];
  for (const end of [-1,1]) {
    const center=end<0 ? -3.8+radius : 1.9-radius;
    for (let i=0;i<=8;i++) {
      const angle=(end<0 ? i/8-1 : i/8)*Math.PI/2;
      profile.push([center+radius*Math.sin(angle),radius*Math.cos(angle)]);
    }
  }
  model.turned(profile,0xe0fff1,light);
}
const art = {
  singleBuster:[singleBuster,[0x63ed9e,5,.16,.24,-3.48,sparks,{edgeColor:0x158566,coreWhite:.16}]],
  originium:[null,[0xa6a0bd,4,.12,.115,-.74,sparks,{edgeColor:0x79738c,coreWhite:.08}]],
  originiumVolley:[null,[0xa682b6,5,.25,.20,-1.25,sparks,{edgeColor:0x453056,coreWhite:.12}]],
  originiumLance:[null,[0xad79dc,7,.38,.26,-1.8,sparks,{edgeColor:0x483257,coreWhite:.14}]],
  originiumSpear:[null,[0xce97c9,6,.55,.30,-.38,sparks,{edgeColor:0x593848,coreWhite:.12}]],
  cafeNote: [eighthNote,[0xffd6ad,9,.88,.44,-.35,notes,{edgeColor:0x47e0c4,spiral:.8,coreWhite:.28}]],
  butterflyBuster:[model=>model.turned([[-3.8,.018],[-1.1,.14],[.6,.19],[1.9,.015]],0xc9ffe1,plasma),
    [0x86ffb7,8,.29,.60,-2,sparks,{edgeColor:0x23e28a,secondaryFamily:flame}]],
  phantomWave:[model=>{
    const rows=[];
    for(let i=0;i<=24;i++){
      const x=i/12-1,envelope=1-x*x;
      rows.push([2.35*x,0,.98-1.17*x*x,.023+.085*envelope,.012+.31*envelope]);
    }
    model.part(shellGeometry(rows).rotateZ(Math.PI/2),0xacffd1,plasma);
  },[0x65ffab,10,.70,.63,-.32,flame,{edgeColor:0x35d18b,secondaryFamily:sparks}]],
  sayaWave:    [sayaWave, [0xc6ebff, 7, .56, .40, -.35, crescent, {edgeColor:0x779bcc,secondaryFamily:sparks}]],
  pulse:       [pulseCore, [0xffffff, 6, .70, .55, 0, sparks]],
  pulseNeedle: [pulseNeedle, [0x80fff4, 6, .55, .43, -.86, sparks]],
  chordPrism: [chordPrism, [0xd8bbff, 7, .92, .55, -.52, notes, {edgeColor:0x9655ff, spiral:1.5}]],
  moonClaw: [moonClaw,[0xd1c7ff,8,.80,.43,-.25,crescent,{grainMotif:moonGrainMotif,edgeColor:0x9a86ff,secondaryFamily:feathers,spiral:.72}]],
  moonPair: [moonPair,[0xeaf6ff,9,.94,.48,-.36,feathers,{grainMotif:moonGrainMotif,edgeColor:0xc293ff,secondaryFamily:crescent,spiral:1.48}]],
  vsbr:[model=>model.turned([[-8.2,0],[-4.8,.21],[-1.1,.46],[.6,.48],[1.5,.31],[2,0]],0xedffff,light),
    [0xafffff,10,.66,1.05,-2.8,sparks,{edgeColor:0x39b9ff,coreWhite:.55}]],
  zoomBeam:[model=>model.turned([[-3.8,.035],[-1.1,.34],[.6,.51],[2.2,.04]],0xf1ffff,plasma),[0x7be9ff,9,.39,.65,-2,sparks]],
  railFlechette: [railFlechette, [0xb9a6ff, 9, .40, .48, -1, sparks]],
  prism:       [null, [0x9effff, 5, .46, .22, -.76, ice, iceWake]],
  crown:       [null, [0x9effff, 9, 1.28, .49, 0, ice, iceWake]],
  crystalLance:[null, [0xa8ffff, 9, .82, .43, -.72, ice, iceWake]],
  storm:       [stormSpine, [0xe1ffff, 6, .70, .42, -.65, arcs, {edgeColor:0x44cfff,spiral:.65}]],
  flash:       [flashRidge, [0x91ffff, 9, 1.08, .53, -.23, arcs, {edgeColor:0xb379ff,spiral:.8,starWake:true,coreWhite:.30}]],
  katana:      [katana, [0xa8fdff, 8, 1.10, .31, 0, arcs, {edgeColor:0xae8aff,spiral:1.7,coreWhite:.38}]],
  moon:        [moonBlade, [0x9affff, 9, 1.22, .48, -.18, crescent, {edgeColor:0x996aff,spiral:1.25,coreWhite:.35}]],
  nightMoon:   [model=>moonBlade(model,true), [0xc4a6ff,8,.62,.32,-.18,crescent,{edgeColor:0x8064bf,spiral:.8,coreWhite:.18}]],
  dragon:      [wingedSpear, [0xffdb72, 7, .73, .46, -.74, flame,
    {edgeColor:0xf34920, coreWhite:.25, secondaryFamily:sparks}]],
  dragonPillar:[siegeLance, [0xffc955, 10, 1.36, .68, -.95, flame,
    {edgeColor:0xe34218, coreWhite:.22, spiral:1.65, secondaryFamily:sparks}]],
  dragonSnipe: [piercingNeedle, [0xffedbf, 9, .19, .30, -1.19, sparks]],
  roseNeedle:  [roseNeedle, [0xff83a4, 8, .45, .44, -1.30, petals,{edgeColor:0xffda9d,spiral:1.65}]],
  rose:        [roseBud, [0xff699d, 6, .62, .31, -.75, petals,{edgeColor:0xffdaa2,spiral:1.10}]],
  roseBloom:   [crystalRose, [0xff75b0, 10, 1.42, .58, -.56, petals,{edgeColor:0xffcb82,spiral:1.55}]],
  roseRocket:  [roseRocket, [0xff986d, 9, 1, .55, -1.06, flame,{edgeColor:0xf43c78,secondaryFamily:petals}]],
  missile:     [vernierMissile, [0x93ffdc, 9, .76, .46, -1.21, flame,{edgeColor:0xff8fa9,secondaryFamily:petals}]],
  vulcan:      [vulcanRound, [0xffcd75, 5, .60, .34, -.98, sparks]],
  votive:      [votiveSword, [0xffdb8f, 6, .54, .32, -.92, feathers,
    {edgeColor:0xcc2252, coreWhite:.18, secondaryFamily:stars}]],
  judgment:    [judgmentSword, [0xffe6aa, 11, 1.55, .62, -.81, feathers,
    {edgeColor:0xbe1647, coreWhite:.22, secondaryFamily:stars, spiral:1.45}]],
  frost:       [frostBlade, [0xc6fbff, 5, .40, .23, -.97, ice, {edgeColor:0x586fb1}]],
  frostKunai:  [forkedKunai, [0x95fbff, 8, .86, .35, -.70, ice,
    {edgeColor:0x6b52b6, coreWhite:.22, secondaryFamily:stars}]],
  frostChain:  [coffinLance, [0xc2fbff, 11, 1.22, .48, -.74, ice,
    {edgeColor:0x707edb, coreWhite:.26, secondaryFamily:stars, spiral:1.75, frostHelix:true}]],
  astral:      [astralPearl, [0xffe9a6, 7, .79, .36, -.47, stars, {edgeColor:0xb385ff,spiral:1.22,coreWhite:.22}]],
  crownStar:   [crownDart, [0xd6abff, 8, .82, .33, -.67, stars, {edgeColor:0xffce67,spiral:.76,coreWhite:.24}]],
  satellite:   [telemetryDart, [0xd6ffff, 6, .39, .32, -1.22, sparks, {edgeColor:0x5183ff,coreWhite:.2}]],
  overhead:    [overheadSlug, [0xffde95, 8, .52, .43, -1.22, sparks, {edgeColor:0x63faff,coreWhite:.18,spiral:.52}]],
};
const solid = new Set(["moonClaw","moonPair","roseRocket","missile","vulcan","railFlechette","roseNeedle",
  "dragon","dragonPillar","dragonSnipe","votive","judgment","frost","frostKunai","frostChain"]);
const bladeEdges = {
  vsbr:[model=>model.turned([[-9.5,0],[-4.9,.37],[-1.2,.72],[.6,.76],[1.7,.48],[2.25,0]],0x307fdd,plasma),.56,1.35],
  cafeNote:[eighthRim,.86,1.3],
  moonClaw:[moonClawLip,.85,1.4], moonPair:[moonPairLips,.75,1.8],
  astral:[pearlGimbal,.82,1.12], crownStar:[crownHalo,.78,1.46],
  pulse:[needleRim,.54,1.28], pulseNeedle:[needleRim,.72,1.82], chordPrism:[chordRim,.65,1.16],
  satellite:[telemetrySpine,.82,1.7], overhead:[slugCollars,.78,.95],
  rose:[budRim,.48,1.1], roseBloom:[bloomRim,.53,1.22], roseNeedle:[thornEdge,.68,1.7],
  storm:[stormFins,.72,1.45], flash:[flashEdge,.70,1.8],
  katana:[vortex,.58,1.25], moon:[moonEdge,.67,.78], nightMoon:[moonEdge,.69,.88],
};
function baked(build) {
  if (!models.has(build)) {
    const model = new ProjectileModel();
    build(model);
    const geometry = model.build();
    if(model.contactVertexCount) geometry.userData.contactVertexCount=model.contactVertexCount;

    models.set(build,geometry);
  }
  return models.get(build);
}
// These tapered meshes have a deliberately sheared or curved tip. Register
// their actual foremost vertex to the bore with one rigid rotation, keeping
// the authored size and curvature. Symmetric flat noses keep their own axis.
const cantedTips=new Set(["originium","originiumVolley","originiumLance","crystalLance","prism","crown",
  "katana","roseNeedle","frost","frostChain"]);
const boreRotations=new Map(),flightAxis=new T.Vector3(0,0,1);
function alignTip(kind,group){
  if(!cantedTips.has(kind)) return;
  let rotation=boreRotations.get(kind);
  if(!rotation){
    const tip=new T.Vector3(),p=new T.Vector3();
    group.updateMatrixWorld(true);
    for(const part of group.userData.solidParts) part.traverse(mesh=>{
      const vertices=mesh.geometry?.attributes.position;
      if(!vertices) return;
      for(let i=0;i<vertices.count;i++){
        p.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld);
        if(p.z>0 && p.lengthSq()>tip.lengthSq()) tip.copy(p);
      }
    });
    rotation=new T.Quaternion().setFromUnitVectors(tip.normalize(),flightAxis);
    boreRotations.set(kind,rotation);
  }
  for(const part of group.children){
    part.position.applyQuaternion(rotation);
    part.quaternion.premultiply(rotation);
  }
}
function energyEdge(tint) { return energyEdgeMaterial(tint); }
// Half-width in backing pixels, history in combat ticks. Only spent path
// behind the physical heel is inked; independent barrels keep separate paths.
const wakes={
  chordPrism:{width:3.4,ticks:5.5,ink:0x1e3053,color:0x6af6ff},
  roseRocket:{width:3.6,ticks:6,ink:0x50142e,color:0xff894a},
  storm:{width:3.9,ticks:6.5,ink:0x16164a,color:0x59cfff},
  dragon:{width:3.7,ticks:6,ink:0x501c28,color:0xffad36},
  votive:{width:3.6,ticks:6.5,ink:0x481427,color:0xffcc63},
  judgment:{width:3.5,ticks:6,ink:0x46152c,color:0xffb63b},
  cafeNote:{width:4.2,ticks:8,ink:0x432047,color:0xfc8fc1},
  minorChord:{width:3,ticks:5.5,ink:0x3b254e,color:0xe0a2f7},
  pulse_needle:{width:4,ticks:7.5,ink:0x10234e,color:0x57e7ff},
  sayaWave:{width:4.2,ticks:5,ink:0x17223d,color:0x9ad6fb},
  moonClaw:{width:3.9,ticks:6,ink:0x241240,color:0xcc86f0},
  moonPair:{width:3.6,ticks:5,ink:0x301c51,color:0x8a9fff},
  frost:{width:3.65,ticks:6.5,ink:0x141c54,color:0x9dc9ff},
  harmonica:{width:3.9,ticks:8.5,ink:0x052d46,color:0x24f7c8},
  frostOrbit:{width:4.2,ticks:8,ink:0x131b55,color:0x39cafe},
  butterflyBuster:{width:3.4,ticks:6,ink:0x114537,color:0x29e8a6},
  originium:{width:3.5,ticks:6,ink:0x321444,color:0xc667ec},
  originiumVolley:{width:3.7,ticks:6.5,ink:0x3d193f,color:0xb888dc},
  originiumLance:{width:3.9,ticks:7,ink:0x421843,color:0xee79bd},
  pulseNeedle:{width:3.3,ticks:5.5,ink:0x103e63,color:0x2ee4ef},
  prism:{width:3.7,ticks:6.5,ink:0x172e68,color:0x29cddc},
  crystalLance:{width:3.6,ticks:7,ink:0x303465,color:0x73cafa},
  missile:{width:3.8,ticks:7,ink:0x542846,color:0xff9472},
  astral:{width:3.4,ticks:5.5,ink:0x59314c,color:0xf5c368},
  frostKunai:{width:3.65,ticks:6.5,ink:0x252659,color:0x838eff},
  railFlechette:{width:3.7,ticks:6,ink:0x252c66,color:0x97adff},
  vsbr:{width:3.7,ticks:6,ink:0x17356a,color:0x52c9ff},
  zoomBeam:{width:4.1,ticks:6.5,ink:0x15345a,color:0x69e3ff},
  katana:{width:3.3,ticks:5.25,ink:0x34225c,color:0xa07cfa},
  dragonSnipe:{width:4.1,ticks:7.5,ink:0x542829,color:0xffa83b},
  satellite:{width:3.8,ticks:6.5,ink:0x163e50,color:0x4bd9e9},
  overhead:{width:3.7,ticks:6,ink:0x55315b,color:0xeac68a},
  vulcan:{width:2.8,ticks:3.8,ink:0x592239,color:0xf38338},
};
export function projectileModel(group,s,tint) {
  const m=s.m;
  if(s.type==="funnel") {
    group.add(iceCrystal("funnel"));
    return;
  }
  const kind=projectileKind(m);
  const minor=kind==="cafeNote" && m.variant==="minorChord";
  const [build,palette]=art[kind] ?? art.pulse;
  if (kind==="sayaWave") group.add(group.userData.sayaInk=sayaInk());
  if (kind.startsWith("originium")) addOriginium(group,kind,s);
  else if(build) {
    const layer=bladeEdges[kind];
    let surface;
    if(kind==="singleBuster" || (kind==="butterflyBuster" && (m.pairedBuster || m.variant==="harmonica" || m.variant==="harmonicaRush"))) surface=flightInkMaterial(tint);
    else if(kind==="sayaWave") surface=energyEdgeMaterial(tint,{opacity:1,speed:.78,contour:true});
    else surface=(layer || solid.has(kind)) ? bodyMaterial(tint,kind==="votive" || kind==="judgment",
      ["vulcan","pulseNeedle","frost","frostKunai","moonClaw","moonPair","railFlechette","storm","dragon","dragonSnipe","katana"].includes(kind)) : energyEdge(tint);
    const mainNeedle=kind==="pulseNeedle" && m.move_id==="main_shot";
    const body=mainNeedle ? (m.projectile_visual_style==="noel_rifle" ? rifleNeedle : fingerNeedle) : build;
    group.add(new T.Mesh(baked(minor ? minorNotes : body),surface));
    if (m.variant==="twinRail") group.children[0].scale.set(1.9,1.9,1.65);
    if (kind==="frostChain") group.add(iceCrystal(kind));
    if (layer) {
      const [edgeBuild,opacity,speed]=layer;
      group.add(new T.Mesh(baked(minor ? minorRim : edgeBuild),energyEdgeMaterial(tint,{opacity,speed,contour:["vsbr","storm","cafeNote"].includes(kind)})));
    }
  } else if(palette[5]===ice) {
    group.add(iceCrystal(kind));
  }
  group.userData.solidParts=group.children.filter((part,i)=>part!==group.userData.sayaInk && !(kind==="katana" && i===1));
  if(kind==="astral") group.userData.solidParts=[group.children[0]];
  alignTip(kind,group);
  group.userData.particles=shotParticles(s,tint,palette,wakes[m.variant==="harmonicaRush"?"harmonica":m.variant] ?? wakes[m.projectile_visual_style] ?? wakes[kind]);
  group.add(group.userData.particles);
  if (kind==="cafeNote") group.add(staffWake(group.userData.particles));
}
