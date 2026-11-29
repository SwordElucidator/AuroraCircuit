import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gripArm } from "./arm-grip.js";
import { actionPhase } from "./move-style.js";

// Local X runs along the strings from bridge to tuning pegs. The same mount
// transforms the instrument and the two IK targets through every body pose.
const mount = new T.Vector3(-.093,-.210,.235);
const neckAngle = .30;

// Tile a small yarn or wood pattern in surface space so it travels with the mesh.
function surfaceTexture(width,height,shade) {
  const pixels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const value=Math.round(shade(x/width,y/height));
    pixels.set([value,value,value,255],(y*width+x)*4);
  }
  const tex=new T.DataTexture(pixels,width,height);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter; tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true;
  return tex;
}
export function buildCafeGuitar(rig) {
  const chest=rig.chest;
  const guitar = new T.Group(), parts = new Map();
  guitar.position.copy(mount);
  guitar.rotation.z = neckAngle;
  chest.add(guitar);
  function part(geo, tint, x, y, z, sx=1, sy=1, sz=1) {
    geo.scale(sx,sy,sz).translate(x,y,z);
    const g=geo.index ? geo.toNonIndexed() : geo;
    if (!parts.has(tint)) parts.set(tint,[]);
    parts.get(tint).push(g);
  }
  const amber=0xe9b079, ivory=0xffe3b0, cacao=0x553933, gold=0xd1a172;
  const shape=new T.Shape();
  shape.moveTo(-.29,0);
  shape.bezierCurveTo(-.30,.17,-.18,.222,-.09,.165);
  shape.bezierCurveTo(.035,.072,.04,.162,.132,.137);
  shape.bezierCurveTo(.249,.112,.249,-.112,.132,-.137);
  shape.bezierCurveTo(.04,-.162,.035,-.072,-.09,-.165);
  shape.bezierCurveTo(-.18,-.222,-.30,-.17,-.29,0);
  const shell=new T.ExtrudeGeometry(shape,{depth:.087,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.008,bevelThickness:.007});
  // Body, cream binding and honey spruce soundboard.
  part(shell,cacao,0,0,-.05);
  part(new T.ShapeGeometry(shape),ivory,0,0,.046,1.013,1.015,1);
  part(new T.ShapeGeometry(shape),amber,0,0,.048,.987,.975,1);
  const box=(col,x,y,z,l,h,d)=>part(new T.BoxGeometry(l,h,d),col,x,y,z);
  const disk=(col,x,y,z,rx,ry)=>part(new T.CircleGeometry(1,32),col,x,y,z,rx,ry,1);
  disk(ivory,.06,0,.050,.067,.067);
  disk(cacao,.06,0,.051,.059,.059);
  for(let i=0;i<28;i++) {
    const t=i*Math.PI/14;
    disk(cacao,.06+.063*Math.cos(t),.063*Math.sin(t),.052,.0017,.0017);
  }
  disk(0x302326,.06,0,.052,.050,.050);
  box(cacao,-.144,0,.055,.032,.107,.017);
  box(ivory,-.134,0,.067,.007,.083,.006);
  box(cacao,.362,0,.042,.41,.056,.035);
  const peghead=new T.Shape();
  peghead.moveTo(.54,-.027);peghead.lineTo(.565,-.042);peghead.lineTo(.626,-.043);
  peghead.quadraticCurveTo(.650,-.020,.634,0);peghead.quadraticCurveTo(.654,.021,.626,.043);
  peghead.lineTo(.565,.042);peghead.lineTo(.54,.027);peghead.closePath();
  part(new T.ExtrudeGeometry(peghead,{depth:.032,bevelEnabled:false}),0x82513b,0,0,.023);
  const guard=new T.Shape();
  guard.moveTo(.114,-.068);guard.bezierCurveTo(.15,-.121,.102,-.14,.035,-.117);
  guard.bezierCurveTo(.006,-.105,-.044,-.116,-.052,-.086);
  guard.bezierCurveTo(-.048,-.062,.012,-.064,.032,-.074);
  guard.quadraticCurveTo(.082,-.093,.114,-.068);
  part(new T.ShapeGeometry(guard),0x895438,0,0,.053);
  // Pearl position dots double at the octave.
  for(const fret of [3,5,7,9,12]) {
    const x=.549-.73*(1-2**(-(fret-.5)/12));
    for(const y of fret===12?[-.013,.013]:[0]) disk(ivory,x,y,.064,.0045,.0045);
  }
  for(let i=0;i<13;i++) {
    const x=.549-.73*(1-2**(-i/12));
    box(gold,x,0,.062,.003,.054,.002);
  }
  for(let i=0;i<6;i++) {
    box(i<3?gold:ivory,.210,(i-2.5)*.0082,.068,.686,.0018,.002);
    const x=.564+.027*(i%3), y=i<3?-.050:.050;
    box(gold,x,y,.040,.008,.030,.011);
    part(new T.SphereGeometry(1,10,8),ivory,x,y*1.22,.04,.010,.007,.013);
  }
  // A chocolate paw inlaid into the lower bout.
  disk(cacao,-.20,-.084,.050,.023,.017);
  for(const [x,y] of [[-.224,-.064],[-.209,-.053],[-.190,-.054],[-.176,-.065]])
    disk(cacao,x,y,.050,.007,.009);
  for(const [color,geos] of parts) {
    const mesh=new T.Mesh(mergeGeometries(geos),new T.MeshStandardMaterial({color,roughness:.64,emissive:color,emissiveIntensity:.18}));
    if(color===amber) {
      mesh.material.map=surfaceTexture(128,128,(u,v)=>{
        const grain=v*43+.21*Math.sin(u*2*Math.PI)+.53*Math.sin(u*4*Math.PI+v*2*Math.PI);
        return 244+7*Math.cos(grain*2*Math.PI)+3*Math.sin((v*113+u)*2*Math.PI);
      });
      mesh.material.map.repeat.set(1.9,2.8);
    }
    mesh.castShadow=true;
    guitar.add(mesh);
    for(const g of geos) g.dispose();
  }
  knitSleeves(rig);
  buildHands(rig);
  return guitar;
}

// Grade the knit from a puffed sleeve to a narrow ribbed cuff. The source
// cardigan touches the dress and case, so the moving sleeves need closed backs.
function knitSleeves(rig) {
  const yarnMap=surfaceTexture(32,32,(u,v)=>{
    const rib=Math.cos((v+Math.abs(u-.5)*1.45)*Math.PI*2);
    return 235+12*rib+7*Math.cos(u*Math.PI*2);
  });
  const yarn=new T.MeshStandardMaterial({color:0xfff0df,roughness:1,emissive:0xffe3cf,emissiveIntensity:.36,map:yarnMap,vertexColors:true,side:T.DoubleSide});
  const cuff=new T.MeshStandardMaterial({color:0xfff2e2,emissive:0xffeadc,emissiveIntensity:.36,roughness:.98,vertexColors:true,side:T.DoubleSide});
  function sleeve(segment,profile,material,ribs) {
    const samples=64, positions=[], colours=[], texcoords=[], indices=[];
    for(const [j,[height,radius]] of profile.entries()) {
      for(let k=0;k<=samples;k++) {
        const theta=k/samples*Math.PI*2;
        const pleat=Math.cos(ribs*theta+.6*height);
        const r=radius*(1+.065*pleat+.024*Math.sin(3*theta+height));
        const y=segment.length*height;
        positions.push(r*Math.cos(theta),y,r*.9*Math.sin(theta));
        texcoords.push(k/samples*40,height*25);
        const shade=.90+.065*pleat+.025*Math.cos(2*theta);
        colours.push(shade,shade,shade);
        if(j && k) {
          const n=j*(samples+1)+k, t=n-(samples+1);
          indices.push(t-1,n-1,n, t-1,n,t);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    geo.setAttribute("color",new T.Float32BufferAttribute(colours,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(texcoords,2));
    geo.setIndex(indices);geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);mesh.castShadow=true;
    mesh.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,segment.axis);
    segment.bone.add(mesh);
  }
  for(const i of [0,4]) {
    const upper=rig.limbs[i], fore=rig.limbs[i+1];
    sleeve(upper,[[-.12,.014],[-.04,.061],[.10,.076],[.27,.069],[.38,.054],[.58,.053],[.79,.065],[.96,.073],[1.07,.058],[1.12,.012]],yarn,8);
    const ribbon=new T.MeshStandardMaterial({color:0x583e39,roughness:.85,side:T.DoubleSide,vertexColors:true});
    sleeve(upper,[[.39,.053],[.405,.056],[.435,.055],[.45,.053]],ribbon,8);
    sleeve(fore,[[-.22,.015],[-.16,.061],[-.035,.085],[.20,.088],[.39,.078],[.54,.083],[.67,.073],[.78,.078],[.89,.061],[.99,.042],[1.02,.021]],yarn,10);
    sleeve(fore,[[.84,.046],[.86,.058],[.92,.055],[1.015,.043],[1.033,.034],[1.016,.021]],cuff,22);
  }
}

// The original scan holds a takeaway cup. Fit new fingers at the two knitted
// cuffs so the pick and fingertips can meet the six strings.
function buildHands(rig) {
  const skin=new T.MeshStandardMaterial({color:0xffdecc,roughness:.85,emissive:0xffd7c7,emissiveIntensity:.45});
  const nail=new T.MeshStandardMaterial({color:0xf9bcbb,roughness:.58});
  const pick=new T.MeshStandardMaterial({color:0xdb8a97,roughness:.45,side:T.DoubleSide});
  for(const i of [0,4]) {
    const wrist=rig.limbs[i+1].tip, pieces=[];
    function oval(x,y,z,sx,sy,sz,twist=0) {
      pieces.push(new T.SphereGeometry(1,12,9).scale(sx,sy,sz).rotateZ(twist).translate(x,y,z));
    }
    function finger(points,radius) {
      const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
      pieces.push(new T.TubeGeometry(path,7,radius,7,false));
      oval(...points.at(-1),radius,radius,radius);
    }
    if(i===0) {
      oval(.004,.005,0,.024,.041,.021,-.10);
      oval(.018,-.025,.001,.028,.049,.017,.57);
      for(let j=0;j<4;j++) {
        const dx=.013*j,dy=.009*j;
        finger([[.004+dx,-.049+dy,.005],[.018+dx,-.076+dy,.005],[.035+dx,-.078+dy,-.011]],.0077);
      }
      finger([[.037,-.007,.001],[.061,-.026,.006],[.064,-.050,-.010]],.0105);
      const shape=new T.Shape();shape.moveTo(.049,-.048);shape.quadraticCurveTo(.077,-.029,.077,-.055);
      shape.lineTo(.060,-.076);shape.closePath();
      const plectrum=new T.Mesh(new T.ShapeGeometry(shape),pick);plectrum.position.z=-.012;wrist.add(plectrum);
    } else {
      oval(.000,.002,-.004,.022,.035,.019,-.16);
      oval(.014,.031,-.006,.029,.050,.017,-.36);
      for(let j=0;j<4;j++) {
        const x=-.015+j*.018, h=.085-(j===3?.013:0);
        finger([[x,.049,-.008],[x+.007,h,-.005],[x+.013,h+.012,.013],[x+.013,h-.002,.026]],.0074);
      }
      finger([[-.014,.025,-.014],[-.039,.059,-.021],[-.029,.087,-.009]],.010);
    }
    const hand=new T.Mesh(mergeGeometries(pieces),skin);
    hand.castShadow=true; wrist.add(hand);
    for(const g of pieces) g.dispose();
    if(i===0) {
      const thumbnail=new T.Mesh(new T.SphereGeometry(1,8,6),nail);
      thumbnail.scale.set(.006,.011,.003);thumbnail.position.set(.064,-.039,.005);wrist.add(thumbnail);
    }
  }
}
const worldWrist=new T.Quaternion(), parentRotation=new T.Quaternion();
const target=new T.Vector3(), rotation=new T.Quaternion(), guitarRoll=new T.Quaternion(), axis=new T.Vector3(0,0,1);
const rightElbow=new T.Vector3(-.33,1.13,.11), leftElbow=new T.Vector3(.33,1.12,.13);
const frets={main_shot:.31,charge_shot:.245,sub_shot:.38,special_shot:.30,
  melee:.324,melee_2:.263,melee_3:.351,special_melee:.24};
// Tilt, fret slide, pick stroke and beat offset. Left strums upwards on the
// offbeat, right slides up the strings through the pivot, back mutes on release.
const voicings = {
  staffSpin:[-.41,-.050,.083,6], risingChord:[.62,.06,-.119,3], chordSmash:[-.52,.044,.149,9],
  front:[-.11,-.025,.062,0], left:[.23,.028,-.125,2], right:[-.22,.095,-.096,0],
  back:[.18,-.067,.119,-1], finish:[-.16,.059,.148,0],
};
const songVoicings={
  minorChord:[-.72,-.051,.146,-2], cafeStage:[.99,.113,-.042,2],
  resonanceDome:[-.34,-.045,.153,0], glissandoSpin:[.43,.091,-.133,1], powerSlideStrum:[-.46,.053,.111,1],
};
function guitarAt(a) {
  const m=a.move;
  let fret=m ? (frets[m.move_id] ?? .33) : .33;
  let sweep=.012*Math.sin(a.time*.083), tilt=neckAngle, lift=0, hover=0;
  if (m) {
    const score=voicings[m.guitarBeat ?? m.meleeBranch] ?? songVoicings[m.variant];
    const offset=a.frame-m.startup_ticks-(score?.[3] || 0);
    const envelope=Math.max(0,1-Math.abs(offset)/12);
    const p=actionPhase(m,a.frame);
    const stroke=(score?.[2] ?? (m.move_id==="melee_2" ? -.103 : .103))*Math.sin(offset*.27)*envelope;
    sweep=T.MathUtils.lerp(sweep,stroke,p.weight);
    // Pull the strap up for the downstroke so the pick still reaches the lowest string.
    lift=.145*p.weight;
    if (score) {
      const lead=m.variant==="cafeStage" || m.variant==="minorChord" ? .83 : .4;
      tilt+=score[0]*p.weight*(lead+(1-lead)*p.strike);
      fret+=score[1]*p.weight*p.strike;
    }
    if (m.variant==="resonanceDome" && !m.ultimateName) {
      const strike=offset-m.dome_windup_ticks;
      hover=T.MathUtils.smoothstep(a.frame,0,5)*(1-T.MathUtils.smoothstep(strike,-1,3));
      sweep=.12*hover-.14*Math.sin(Math.PI*T.MathUtils.clamp(strike/9,0,1));
    }
  }
  return {tilt,fret,sweep,lift,hover};
}
export function playGuitarPose(cur,a,point) {
  const {guitar,chest}=cur.rig;
  const pose=guitarAt(a);
  if (a.poseTransition) {
    const {from,duration}=a.poseTransition, prev=guitarAt(from);
    const t=T.MathUtils.smoothstep(a.time-from.time,0,duration);
    for (const k of ["tilt","fret","sweep","lift","hover"]) pose[k]=T.MathUtils.lerp(prev[k],pose[k],t);
  }
  if (guitar) {guitar.rotation.z=pose.tilt;guitar.position.y=mount.y+pose.lift;}
  if (a.down || a.dead || a.stun) return;
  function grip(i,x,y,z,guide) {
    target.set(x,y,z).applyQuaternion(guitarRoll).add(mount);
    target.y+=pose.lift;
    cur.root.worldToLocal(chest.localToWorld(target));
    gripArm(cur,i,target,1,rotation,point,guide);
    const wrist=cur.rig.limbs[i+1].tip;
    wrist.quaternion.copy(wrist.parent.getWorldQuaternion(parentRotation).invert()).multiply(worldWrist);
  }
  cur.root.getWorldQuaternion(rotation);
  guitarRoll.setFromAxisAngle(axis,pose.tilt);
  chest.getWorldQuaternion(worldWrist).multiply(guitarRoll);
  grip(0,-.047,.065+pose.sweep,.092+.12*pose.hover,rightElbow);
  grip(4,pose.fret,-.067,.038,leftElbow);
}
