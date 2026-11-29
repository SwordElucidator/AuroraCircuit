import * as T from "three";
import { armourWorkshop } from "./armour-surface.js";
import { gripArm } from "./arm-grip.js";

const barrelAxis = new T.Vector3(0, -1, 0),
  localBeam = new T.Vector3(),
  parentRotation = new T.Quaternion();

const grip = new T.Vector3(), ray = new T.Vector3(), elbowGuide = new T.Vector3();
const rootRotation = new T.Quaternion();
const roseLens=new T.Color(0xff334c), jadeLens=new T.Color(0x68ffad);

export function mountIronAngel(model) {
  // Bone-local centres were picked on the release mesh. Both the visible lens
  // and its selective glow follow the same animated point.
  const glass=new T.SphereGeometry(1,12,8);
  const lamps=[["Head",-.0055,.0845,.116,.016],["Spine01",0,.0778,.205,.021]];
  for(const [joint,x,y,z,radius] of lamps){
    const lens=new T.Mesh(glass,new T.MeshBasicMaterial({color:roseLens,toneMapped:false}));
    lens.position.set(x,y,z);lens.scale.set(radius,radius,radius*.46);
    const bone=model.getObjectByName(joint);bone.add(lens);bone.userData.lens=lens;
  }
  const sleeve = new T.CylinderGeometry(.035, .026, .135, 12);
  sleeve.translate(0, .0675, 0);
  const colors = [], tint = new T.Color();
  for (let i = 0; i < sleeve.attributes.position.count; i++) {
    tint.setHex(sleeve.attributes.position.getY(i) < .002 ? 0xff85ba : 0x766475);
    colors.push(tint.r, tint.g, tint.b);
  }
  sleeve.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const finish = new T.MeshStandardMaterial({vertexColors:true, roughness:.48, metalness:.32});
  return ["Right", "Left"].map(side => {
    const binder = model.getObjectByName(side + "Binder");
    binder.userData.outlet = model.getObjectByName(side + "Outlet");
    const muzzle = model.getObjectByName(side + "Muzzle");
    muzzle.userData.rest = muzzle.position.clone();
    muzzle.add(new T.Mesh(sleeve, finish));
    muzzle.visible = false;
    return muzzle;
  });
}

export function placeIronLights(cur,a) {
  const m=a.move;
  const ignition=m?.variant==="meteorKick" && !a.down && !a.dead && !a.stun
    ? T.MathUtils.smoothstep(a.frame,1,m.super_armor_start_tick)*
      (1-T.MathUtils.smoothstep(a.frame,m.startup_ticks+m.active_ticks,m.startup_ticks+m.active_ticks+7))
    : 0;
  const dye=cur.palette.ironEmission.value.copy(roseLens).lerp(jadeLens,ignition);
  for(const bone of [cur.rig.head,cur.rig.chest]) bone.userData.lens.material.color.copy(dye);
  cur.plumes[0].plume.material.color.copy(dye);
  return ignition;
}

export function braceCannons(cur, actor, beams, point) {
  const move = actor.move;
  if (!move?.is_beam || move.beam_count !== 2) return;
  const end = move.startup_ticks + move.active_ticks;
  const weight = T.MathUtils.smoothstep(actor.frame, move.startup_ticks - 15, move.startup_ticks)
    * (1 - T.MathUtils.smoothstep(actor.frame, end, end + 12));
  if (!weight) return;
  cur.root.getWorldQuaternion(rootRotation);
  parentRotation.copy(rootRotation).invert();
  for (let i=0; i<2; i++) {
    const side = i ? 1 : -1, beam = beams[i];
    if (beam) {
      cur.root.worldToLocal(grip.copy(beam.pos));
      ray.copy(beam.dir).applyQuaternion(parentRotation);
      grip.addScaledVector(ray,-.16);
      grip.x -= side*.044;
      grip.y += .032;
    } else {
      // Ready the wrists behind their mounts before ignition and settle them
      // through the first recovery frames after the beam disappears.
      grip.set(side*.34,1.22,.45);
      ray.set(0,0,1);
    }
    // The sleeve runs along the lower arm. Keep the elbow behind the grip
    // while the wrists open and cross with the two sweeping beams.
    elbowGuide.copy(grip).addScaledVector(ray,-cur.rig.limbs[i*4+1].length);
    gripArm(cur, i*4, grip, weight, rootRotation, point, elbowGuide);
  }
}

// Translate the sliding cannon sleeve to the authoritative muzzle. The chassis
// and arms keep their fixed dimensions, including when a wall clips a barrel.
export function alignCannons(muzzles, beams, actor) {
  const transition=actor?.poseTransition;
  for (const [i, muzzle] of muzzles.entries()) {
    const retract = !beams[i] && transition?.from.beams[i];
    const beam = beams[i] || retract;
    muzzle.visible = !!beam;
    if (!beam) {
      muzzle.position.copy(muzzle.userData.rest);
      muzzle.quaternion.identity();
      continue;
    }
    muzzle.parent.worldToLocal(muzzle.position.copy(beam.pos));
    muzzle.parent.getWorldQuaternion(parentRotation).invert();
    localBeam.copy(beam.dir).applyQuaternion(parentRotation).normalize();
    muzzle.quaternion.setFromUnitVectors(barrelAxis, localBeam);
    if (retract) {
      const t=T.MathUtils.smoothstep(actor.time-transition.from.time,0,transition.duration);
      muzzle.position.lerp(muzzle.userData.rest,t);
      muzzle.quaternion.slerp(parentRotation.identity(),t);
    }
  }
}

// A worn flight suit. The hip, shoulder and collar follow Lily's proportions;
// sliding forearm emitters and hinged flight vanes move on their own joints.
export function buildRoseMecha(pilot = null) {
  const model = new T.Group();
  const { panel, plate, oval, seam, ring, finish } = armourWorkshop();
  const pearl = 0xfff2e6, ceramic = 0xcfdbd8, lacquer = 0x84253d, crimson = 0xc94c61;
  const liner = 0x202b37, steel = 0x435364, brass = 0xcb9b60, gold = 0xffcf85;
  const jade = 0x8cf7dd, glass = 0x317c7f, mist = 0x8cc6bb;
  const mirrored = (side, points) => points.map(([x,y,z]) => [side*x,y,z]);
  const joint = (parent, name, x, y, z) => {
    const b = new T.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b;
  };
  const hips = joint(model,"Hips",0,.990,0), spine = joint(hips,"Spine",0,.123,0);
  const chest = joint(spine,"Spine01",0,.171,.002), head = joint(chest,"Head",0,.237,.005);
  panel(hips, liner, [[-.135,0,0,.076,.080],[-.056,0,-.007,.153,.106],[.025,0,-.006,.149,.105],[.100,0,0,.122,.084]]);
  panel(spine, steel, [[-.102,0,0,.131,.089],[-.055,0,0,.112,.080],[.018,0,-.005,.103,.077],[.102,0,-.005,.130,.089],[.155,0,0,.148,.095]]);
  for (let i=0;i<3;i++) {
    const y=-.075+i*.054, width=[.119,.111,.116][i];
    panel(spine, i===0?brass:liner, [[y,0,.003,width,.084],[y+.010,0,.001,width+.005,.087],[y+.020,0,0,width,.084]]);
  }
  panel(chest, liner, [[-.095,0,0,.097,.076],[-.016,0,-.010,.154,.102],[.100,0,-.012,.181,.113],[.178,0,0,.122,.080],[.219,0,0,.062,.051]]);
  panel(chest, pearl, [[-.093,0,.071,.024,.030],[-.047,0,.055,.113,.060],[.022,0,.028,.171,.107],[.095,0,.012,.175,.129],[.148,0,.009,.134,.097],[.17,0,.003,.082,.072]]);
  panel(hips, pearl, [[-.168,0,.095,.009,.013],[-.110,0,.076,.064,.050],[-.025,0,.044,.131,.085],[.045,0,.005,.149,.104],[.073,0,0,.135,.088]]);
  // Burgundy yoke drapes around the shoulders; luminous inlay tracks the seam.
  for (const k of [-1,1]) {
    panel(chest,lacquer,[[.005,k*.037,.132,.006,.008],[.053,k*.079,.104,.038,.036],[.11,k*.121,.068,.058,.047],[.152,k*.132,.005,.069,.074],[.168,k*.106,-.028,.045,.045]]);
    seam(chest,brass,[[k*.025,.015,.142],[k*.070,.045,.145],[k*.125,.088,.124],[k*.173,.124,.079]],.005);
    seam(chest,jade,[[k*.046,.004,.126],[k*.087,.024,.131],[k*.118,.046,.126]],.004,true);
    panel(chest,ceramic,[[-.029,k*.055,-.075,.028,.037],[.044,k*.087,-.089,.073,.058],[.141,k*.088,-.074,.068,.059],[.173,k*.052,-.058,.035,.035]]);
  }
  // A recessed rose clasp, with five overlapping enamel petals and a lit centre.
  plate(chest,brass,[[0,.158,.119],[.045,.123,.145],[.032,.084,.154],[0,.046,.135],[-.032,.084,.154],[-.045,.123,.145]],.012);
  oval(chest,lacquer,[0,.105,.151],[.030,.032,.010]);
  for(let i=0;i<5;i++) {
    const a=i*Math.PI*2/5;
    oval(chest,i%2?crimson:0xa13250,[.014*Math.cos(a),.105+.014*Math.sin(a),.163],[.017,.008,.006],[0,0,a+.76]);
  }
  oval(chest,gold,[0,.105,.171],[.007,.007,.003]);
  panel(chest,steel,[[.167,0,-.005,.082,.070],[.202,0,-.008,.078,.064],[.243,0,-.009,.062,.052]]);
  // An articulated cuirass overlaps the waist. A split front tabard echoes
  // the long embroidered panels of the dress without spanning a leg joint.
  for (const k of [-1,1]) {
    const shape = points => mirrored(k, points);
    plate(chest,ceramic,shape([[.008,-.066,.098],[.093,-.036,.102],[.149,.025,.089],[.102,.009,.118],[.040,-.020,.130],[.012,-.012,.133]]),.009);
    plate(spine,ceramic,shape([[.005,-.067,.090],[.053,-.026,.094],[.121,.076,.041],[.106,.107,.055],[.056,.066,.089],[.016,.029,.102]]),.011);
    plate(spine,lacquer,shape([[.018,-.055,.093],[.058,-.006,.094],[.105,.070,.058],[.077,.046,.086],[.033,-.005,.106]]),.007);
    seam(spine,brass,shape([[.022,-.045,.101],[.049,-.007,.104],[.076,.031,.090]]),.004);
    plate(hips,lacquer,shape([[.003,.050,.112],[.040,.063,.110],[.137,.042,.068],[.125,.004,.081],[.041,-.040,.132],[.010,-.132,.123]]),.010);
    plate(hips,ceramic,shape([[.047,-.015,.134],[.126,.016,.092],[.113,-.049,.100],[.064,-.129,.131],[.029,-.205,.114]]),.012);
    seam(hips,gold,shape([[.032,-.167,.123],[.060,-.097,.141],[.075,-.060,.142]]),.0035);
  }
  plate(hips,brass,[[0,.060,.119],[.025,.037,.127],[0,.008,.138],[-.025,.037,.127]],.010);
  oval(hips,lacquer,[0,.036,.140],[.011,.012,.006]);
  plate(hips,lacquer,[[0,.075,-.098],[.118,.055,-.066],[.136,.004,-.060],[.077,-.040,-.098],[0,-.096,-.093],[-.077,-.040,-.098],[-.136,.004,-.060],[-.118,.055,-.066]],.012,true);
  plate(hips,ceramic,[[0,.063,-.107],[.096,.044,-.095],[.066,.021,-.113],[0,-.035,-.129],[-.066,.021,-.113],[-.096,.044,-.095]],.009,true);
  // Backpack and vertebra plates are visible between the folded wing cases.
  panel(chest,steel,[[-.100,0,-.072,.050,.060],[.004,0,-.103,.103,.083],[.115,0,-.100,.105,.089],[.178,0,-.061,.058,.072]]);
  plate(chest,lacquer,[[0,.161,-.149],[.078,.121,-.172],[.070,.014,-.170],[0,-.080,-.148],[-.070,.014,-.170],[-.078,.121,-.172]],.024,true);
  for(const k of [-1,1]){
    const shape=points=>mirrored(k,points);
    plate(chest,ceramic,shape([[.005,.143,-.183],[.085,.124,-.164],[.069,.080,-.186],[.037,.060,-.203],[.012,.004,-.204]]),.011,true);
    plate(chest,jade,shape([[.018,.105,-.202],[.052,.112,-.198],[.025,.078,-.207]]),.002,true,true);
  }
  for(let i=0;i<3;i++){
    const y=.048-i*.052;
    plate(spine,i===1?steel:ceramic,[[0,y+.028,-.093],[.063,y+.039,-.079],[.053,y+.013,-.084],[0,y-.016,-.108],[-.053,y+.013,-.084],[-.063,y+.039,-.079]],.012,true);
  }
  // The face opening is broad in front and backed by a continuous protective cowl.
  if (pilot) head.add(pilot);
  panel(head,lacquer,[[-.052,0,-.005,.078,.067],[-.034,0,-.005,.084,.076],[-.006,0,-.007,.079,.072],[.015,0,-.011,.062,.058]]);
  seam(head,brass,[[-.070,-.014,.025],[-.053,-.022,.058],[0,-.028,.073],[.053,-.022,.058],[.070,-.014,.025]],.0035);
  panel(head,lacquer,[[-.032,0,-.073,.050,.075],[.038,0,-.091,.101,.083],[.129,0,-.086,.106,.096],[.196,0,-.064,.098,.089],[.232,0,-.044,.065,.062]]);
  plate(head,ceramic,[[0,.212,-.126],[.066,.174,-.156],[.097,.106,-.143],[.072,.072,-.167],[0,.018,-.175],[-.072,.072,-.167],[-.097,.106,-.143],[-.066,.174,-.156]],.022,true);
  plate(head,brass,[[0,.174,-.175],[.019,.120,-.190],[0,.047,-.186],[-.019,.120,-.190]],.006,true);
  for (const k of [-1,1]) {
    panel(head,pearl,[[-.032,k*.072,.039,.012,.018],[.017,k*.099,.039,.019,.057],[.090,k*.119,.005,.024,.060],[.162,k*.116,-.029,.023,.076],[.219,k*.096,-.017,.024,.061],[.254,k*.072,.000,.015,.034],[.263,k*.051,.017,.003,.006]]);
    panel(head,lacquer,[[.027,k*.103,.033,.005,.008],[.086,k*.136,-.005,.009,.046],[.150,k*.132,-.039,.009,.055],[.207,k*.112,-.056,.006,.021]]);
    oval(head,steel,[k*.130,.100,-.015],[.014,.041,.041]);
    oval(head,brass,[k*.141,.100,-.015],[.010,.029,.029]);
    oval(head,jade,[k*.149,.100,-.015],[.006,.016,.016],undefined,true);
    // Swept auricles echo the ribbon in Lily's hair, falling aft of the brow.
    panel(head,brass,[[.098,k*.132,-.039,.009,.023],[.151,k*.147,-.070,.017,.031],[.221,k*.150,-.109,.012,.024],[.273,k*.141,-.149,.002,.004]]);
  }
  for(const [side,k] of [["Right",-1],["Left",1]]) {
    const shape = points => mirrored(k, points);
    const arm=joint(chest,side+"Arm",k*.192,.105,0);
    const fore=joint(arm,side+"ForeArm",0,-.238,0),hand=joint(fore,side+"Hand",0,-.237,0);
    oval(arm,liner,[0,0,0],[.081,.080,.083]);
    panel(arm,steel,[[-.229,0,0,.053,.052],[-.156,0,0,.059,.061],[-.066,0,0,.064,.067],[.011,0,0,.063,.060]]);
    panel(arm,ceramic,[[-.202,k*.004,.019,.042,.045],[-.158,k*.014,.012,.054,.059],[-.086,k*.012,.002,.060,.065]]);
    // A close socket carries a single swept epaulette. Its point runs aft
    // of the shoulder, leaving clear space between the upper arm and the wing.
    panel(arm,lacquer,[[-.070,k*.037,.012,.024,.041],[-.030,k*.023,-.002,.068,.074],
      [.026,k*.014,-.018,.074,.079],[.063,k*.004,-.034,.046,.062],[.076,0,-.044,.017,.035]]);
    plate(arm,pearl,shape([[-.044,.047,.038],[.002,.075,.021],[.063,.054,-.002],
      [.108,-.029,-.056],[.079,-.025,.030],[.035,-.006,.073],[-.024,.012,.074]]),.009);
    plate(arm,ceramic,shape([[-.027,.058,-.067],[.016,.070,-.083],[.074,.027,-.083],
      [.096,-.045,-.101],[.045,-.022,-.100],[.003,.002,-.099]]),.007,true);
    seam(arm,gold,shape([[.009,.058,.058],[.048,.035,.067],[.076,.003,.044]]),.0035);
    oval(fore,liner,[0,0,0],[.061,.061,.063]);
    panel(fore,liner,[[-.229,0,0,.044,.046],[-.137,0,.005,.059,.065],[-.032,0,0,.062,.062]]);
    panel(fore,pearl,[[-.222,k*.009,0,.043,.049],[-.149,k*.021,-.002,.065,.071],[-.065,k*.025,-.008,.070,.077],[.018,k*.036,-.022,.045,.047],[.057,k*.052,-.031,.009,.013]]);
    plate(fore,ceramic,shape([[-.027,-.200,.050],[.012,-.178,.064],[.035,-.042,.071],[.005,-.011,.061],[-.026,-.060,.068]]),.011);
    const muzzle=joint(fore,side+"Muzzle",k*.055,-.252,.026);
    muzzle.userData.rest=muzzle.position.clone();
    panel(muzzle,steel,[[0,0,0,.031,.037],[.039,0,0,.042,.050],[.156,0,-.002,.040,.052],[.218,k*.004,-.008,.028,.034]]);
    panel(muzzle,lacquer,[[.018,k*.007,.030,.026,.016],[.065,k*.014,.039,.035,.019],[.165,k*.012,.047,.032,.015],[.235,k*.018,.036,.007,.007]]);
    seam(muzzle,jade,[[k*.018,.051,.058],[k*.018,.105,.063],[k*.018,.167,.062]],.005,true);
    ring(muzzle,brass,[0,.004,0],.027,.005,[Math.PI/2,0,0]);
    oval(muzzle,jade,[0,.001,0],[.021,.004,.022],undefined,true);
    oval(hand,liner,[0,-.046,.008],[.046,.066,.033]);
    oval(hand,ceramic,[k*.008,-.040,.026],[.041,.046,.018]);
    for(let f=0;f<4;f++) {
      const x=(f-1.5)*.019;
      oval(hand,steel,[x,-.098+.003*Math.abs(f-1),.010],[.009,.030-.003*Math.abs(f-1),.011],[.20,0,-x*1.6]);
    }
    oval(hand,liner,[-k*.041,-.061,.020],[.014,.032,.014],[.28,0,-k*.33]);
    const leg=joint(hips,side+"UpLeg",k*.097,-.048,0);
    const shin=joint(leg,side+"Leg",0,-.413,0),foot=joint(shin,side+"Foot",0,-.413,0);
    oval(leg,liner,[0,-.014,0],[.080,.090,.090]);
    panel(leg,liner,[[-.397,0,0,.052,.056],[-.264,0,-.006,.072,.083],[-.116,0,-.009,.090,.100],[-.032,0,0,.084,.078]]);
    panel(leg,pearl,[[-.372,k*.005,.015,.035,.043],[-.294,k*.013,.007,.067,.081],[-.147,k*.012,.002,.084,.100],[-.062,k*.007,-.005,.075,.081]]);
    // A petal skirt splits backwards at the hip hinge. From the front the
    // ivory thigh shell and the dark under-suit read as two long continuous legs.
    panel(leg,lacquer,[[-.270,k*.095,-.099,.004,.009],[-.175,k*.091,-.066,.023,.043],
      [-.060,k*.081,-.035,.035,.062],[.009,k*.065,-.019,.036,.054],[.038,k*.040,-.016,.016,.029]]);
    plate(leg,ceramic,shape([[.012,.031,-.065],[.075,.006,-.085],[.107,-.091,-.098],
      [.100,-.227,-.128],[.081,-.188,-.129],[.055,-.108,-.113],[.023,-.038,-.099]]),.009,true);
    seam(leg,brass,shape([[.084,-.079,-.111],[.096,-.138,-.126],[.099,-.193,-.132]]),.003);
    plate(leg,pearl,shape([[.016,.008,.067],[.058,-.004,.057],[.091,-.062,.028],
      [.090,-.156,-.010],[.065,-.119,.043],[.028,-.070,.088]]),.007);
    plate(leg,glass,shape([[.034,-.085,.090],[.060,-.104,.080],[.061,-.172,.077],
      [.033,-.239,.078],[.047,-.154,.095]]),.004);
    seam(leg,jade,shape([[.049,-.114,.095],[.051,-.153,.097],[.037,-.210,.088]]),.003,true);
    oval(shin,liner,[0,.005,0],[.059,.065,.065]);
    panel(shin,steel,[[-.403,0,-.004,.037,.051],[-.274,0,-.012,.053,.065],[-.130,0,-.017,.068,.086],[-.027,0,0,.058,.063]]);
    panel(shin,pearl,[[-.413,0,.018,.039,.045],[-.332,k*.006,.015,.049,.059],[-.181,k*.012,-.006,.069,.088],[-.079,k*.008,.006,.065,.073],[.002,0,.044,.044,.050],[.056,0,.067,.008,.014]]);
    panel(shin,lacquer,[[-.333,k*.014,.064,.005,.008],[-.219,k*.018,.071,.020,.012],[-.103,k*.015,.081,.030,.014],[.005,0,.092,.019,.013],[.035,0,.089,.005,.006]]);
    seam(shin,jade,[[k*.040,-.261,.057],[k*.054,-.170,.068],[k*.050,-.104,.067]],.004,true);
    plate(shin,ceramic,shape([[-.043,-.075,-.084],[.012,-.050,-.086],[.070,-.106,-.073],[.058,-.208,-.086],[.018,-.368,-.059],[-.009,-.257,-.086]]),.018,true);
    plate(shin,liner,shape([[.004,-.095,-.112],[.044,-.116,-.102],[.030,-.191,-.109],[.013,-.224,-.100]]),.004,true);
    seam(shin,jade,shape([[.015,-.116,-.119],[.019,-.139,-.120],[.018,-.163,-.116]]),.004,true);
    plate(shin,ceramic,shape([[-.036,-.051,.076],[0,.024,.103],[.054,-.061,.073],[.031,-.106,.090],[.003,-.133,.095],[-.019,-.092,.091]]),.009);
    plate(shin,lacquer,shape([[-.018,-.062,.098],[.004,-.007,.102],[.030,-.064,.096],[.005,-.095,.105]]),.006);
    // Loft along the toe line to open the arch between heel and forefoot.
    // Both contact patches end on the original sole plane used by the run cycle.
    const bootAxis = [Math.PI/2,0,0];
    panel(foot,liner,[[-.071,0,.004,.029,.035],[-.040,0,-.015,.048,.049],
      [.023,0,-.011,.052,.043],[.092,0,.023,.055,.033],[.152,0,.048,.056,.026],
      [.200,0,.055,.038,.017],[.236,0,.053,.010,.009]],undefined,bootAxis);
    panel(foot,pearl,[[-.043,0,-.025,.035,.039],[-.005,0,-.030,.047,.044],
      [.048,0,-.001,.050,.038],[.104,0,.027,.054,.031],[.161,0,.042,.051,.021],
      [.210,0,.048,.030,.014],[.244,0,.049,.002,.004]],undefined,bootAxis);
    panel(foot,steel,[[-.074,0,-.052,.019,.018],[-.058,0,-.051,.021,.020],
      [-.022,0,-.046,.033,.027],[.009,0,-.037,.039,.034]]);
    seam(foot,brass,shape([[.043,.018,.036],[.047,-.012,.086],[.037,-.032,.148],[.010,-.044,.223]]),.003);
    const binder=joint(chest,side+"Binder",k*.121,.126,-.130);
    oval(binder,steel,[0,-.009,-.016],[.072,.102,.068]);
    // Short upper wing and longer ventral vane frame an open slot. Folding
    // the existing hinge changes their overlap from a bud to four petals.
    panel(binder,lacquer,[[-.078,k*.029,-.075,.021,.033],[-.019,k*.105,-.106,.076,.042],
      [.039,k*.208,-.135,.086,.034],[.099,k*.299,-.162,.047,.022],[.172,k*.353,-.197,.003,.005]]);
    plate(binder,pearl,shape([[.027,-.033,-.131],[.120,.013,-.160],[.247,.083,-.176],
      [.343,.154,-.199],[.292,.068,-.198],[.181,.008,-.186],[.067,-.052,-.147]]),.007,true);
    plate(binder,ceramic,shape([[.048,-.036,-.062],[.135,-.001,-.073],[.216,.041,-.096],
      [.329,.141,-.163],[.266,.044,-.106],[.158,-.026,-.090]]),.006);
    seam(binder,jade,shape([[.064,-.038,-.155],[.139,-.001,-.183],[.219,.045,-.193],[.271,.080,-.196]]),.005,true);
    // Hollow flight cases: a broad porcelain leading edge, a separate ruby
    // trailing blade and a jade vein leave daylight between the two tips.
    panel(binder,pearl,[[-.694,k*.208,-.304,.003,.006],[-.522,k*.173,-.252,.031,.022],
      [-.287,k*.120,-.174,.055,.037],[-.078,k*.050,-.088,.057,.043],[.040,k*.022,-.047,.033,.032]]);
    panel(binder,lacquer,[[-.548,k*.267,-.277,.004,.006],[-.407,k*.222,-.242,.025,.020],
      [-.231,k*.148,-.180,.038,.030],[-.060,k*.064,-.116,.032,.026],[.022,k*.032,-.085,.016,.019]]);
    panel(binder,glass,[[-.598,k*.200,-.300,.003,.005],[-.440,k*.158,-.261,.031,.013],
      [-.252,k*.103,-.198,.031,.017],[-.072,k*.046,-.128,.022,.013]]);
    seam(binder,jade,shape([[.061,-.087,-.153],[.114,-.247,-.209],[.156,-.400,-.253],[.194,-.539,-.286]]),.006,true);
    // The shorter inner vane is separated from the main blade by open air.
    // Each has a shaped spar and a pale enamel membrane picked out in brass.
    plate(binder,brass,shape([[.052,.018,-.102],[.060,-.118,-.192],[.107,-.269,-.267],[.135,-.396,-.314],[.115,-.449,-.330],[.055,-.351,-.290],[.010,-.188,-.198],[-.004,-.064,-.121]]),.011,true);
    plate(binder,mist,shape([[.050,-.006,-.120],[.054,-.119,-.203],[.099,-.270,-.275],[.123,-.391,-.322],[.116,-.422,-.333],[.060,-.342,-.301],[.018,-.181,-.210],[.004,-.063,-.132]]),.010,true);
    seam(binder,ceramic,shape([[.024,-.079,-.159],[.050,-.186,-.227],[.087,-.307,-.291],[.117,-.406,-.328]]),.005);
    plate(binder,ceramic,shape([[.064,-.044,-.150],[.129,-.116,-.172],[.170,-.247,-.211],[.147,-.251,-.222],[.115,-.160,-.195],[.060,-.128,-.170]]),.009,true);
    const outlet=joint(binder,side+"Outlet",0,-.135,-.048);
    binder.userData.outlet=outlet;
    panel(outlet,liner,[[-.014,0,0,.041,.044],[.003,0,0,.047,.050],[.070,0,.004,.044,.045]]);
    ring(outlet,brass,[0,-.014,0],.033,.006,[Math.PI/2,0,0]);
    // A recessed turbine throat behind six swept petals keeps the exhaust readable at an angle.
    oval(outlet,glass,[0,-.016,0],[.028,.006,.028]);
    for (let blade = 0; blade < 6; blade++) {
      const angle = blade * Math.PI / 3;
      oval(outlet,steel,[.018*Math.cos(angle),-.021,.018*Math.sin(angle)],
        [.013,.003,.005],[0,-angle+.55,0]);
    }
    oval(outlet,jade,[0,-.023,0],[.012,.004,.012],undefined,true);
  }
  // Rear turbine has a visible impeller between the two root hinges.
  ring(chest,steel,[0,.073,-.219],.062,.014);
  ring(chest,brass,[0,.073,-.231],.055,.005);
  oval(chest,glass,[0,.073,-.229],[.050,.050,.012]);
  for(let i=0;i<5;i++){
    const a=2*Math.PI*i/5;
    oval(chest,ceramic,[.029*Math.cos(a),.073+.029*Math.sin(a),-.241],
      [.020,.009,.005],[0,0,a+.78]);
  }
  oval(chest,jade,[0,.073,-.247],[.016,.016,.007],undefined,true);
  finish();
  // Tailor the merged shells around their own axes; rig lengths, emitter
  // pivots and Lily's face stay in their original binding space.
  for (const [name, width, depth] of [
    ["Spine",.79,.88], ["Hips",.92,.94], ["Spine01",.94,.92],
    ...["Right","Left"].flatMap(side => [
      [side+"Arm",.92,.91], [side+"ForeArm",.83,.86], [side+"UpLeg",.89,.92],
      [side+"Leg",.82,.88], [side+"Foot",.83,1.035],
    ]),
  ]) {
    for (const shell of model.getObjectByName(name).children)
      if (shell.isMesh) shell.geometry.scale(width,1,depth);
  }
  return model;
}
