import * as T from "three";
import {shellGeometry} from "./anime-modeling.js";
import {vsbrPorts} from "./noel.js";

const smooth=T.MathUtils.smoothstep;
const hand=new T.Vector3(), rotation=new T.Quaternion();
function piece(parent,geometry,material,x=0,y=0,z=0) {
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);parent.add(mesh);return mesh;
}
function casing(parent,material,rows,x=0,y=0,z=0) {
  return piece(parent,shellGeometry(rows).rotateX(Math.PI/2),material,x,y,z);
}
function light(color,opacity=1) {
  return new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1,
    side:T.DoubleSide,toneMapped:false});
}
export function buildZoomGear(root,model) {
  const porcelain=new T.MeshStandardMaterial({color:0xe6edf9,roughness:.43,metalness:.22});
  const indigo=new T.MeshStandardMaterial({color:0x272841,roughness:.49,metalness:.32});
  const thermal=light(0x85f2ff);
  const frames=vsbrPorts.map(([x])=>{
    const swivel=new T.Group();root.add(swivel);
    const sign=Math.sign(x);
    const rail=new T.Group();swivel.add(rail);
    casing(rail,indigo,[[-.29,0,0,.078,.058],[-.20,0,0,.098,.087],[.26,0,0,.083,.068],[.83,0,0,.048,.043],[1,0,0,.042,.032]]);
    for(const side of [-1,1]){
      casing(rail,porcelain,[[-.25,0,0,.025,.071],[-.1,0,0,.035,.086],[.17,0,0,.027,.078],[.92,0,.02,.012,.024]],side*.067,.005);
      casing(rail,thermal,[[.20,0,0,.012,.016],[.26,0,0,.012,.018],[.84,0,0,.007,.008]],side*.084,.014);
    }
    const hinge=piece(swivel,new T.CylinderGeometry(.102,.102,.11,16).rotateZ(Math.PI/2),porcelain);
    hinge.position.x=-sign*.058;
    const arm=piece(root,new T.BoxGeometry(.34,.066,.095),indigo,sign*.41,.96,-.14);
    const fins=new T.Group();rail.add(fins);
    for(let j=0;j<4;j++)piece(fins,new T.BoxGeometry(.038,.13,.042),thermal,sign*.105,.04,-.19+j*.089);
    return {swivel,rail,fins,arm,sign};
  });
  const rifle=new T.Group();root.add(rifle);
  casing(rifle,indigo,[[-.23,0,0,.055,.07],[-.1,0,0,.063,.068],[.23,0,0,.047,.062],[.62,0,0,.025,.025]]);
  casing(rifle,porcelain,[[-.12,0,0,.060,.032],[.18,0,0,.050,.039],[.48,0,0,.034,.023]],0,.045);
  piece(rifle,new T.BoxGeometry(.019,.021,.33),thermal,-.05,.035,.13);
  const cuff=new T.Group();root.add(cuff);
  piece(cuff,new T.CylinderGeometry(.089,.082,.14,8),indigo);
  piece(cuff,new T.OctahedronGeometry(.105),thermal,0,.06,0).scale.set(1,.5,.89);
  const offhand=new T.Group();root.add(offhand);
  piece(offhand,new T.CylinderGeometry(.025,.025,.18,10),porcelain);
  piece(offhand,new T.ConeGeometry(.029,.78,12),thermal,0,.47);
  const shield=new T.Group();root.add(shield);
  piece(shield,new T.CylinderGeometry(.52,.46,.16,6).rotateX(Math.PI/2),light(0x82f5ff,.32));
  piece(shield,new T.RingGeometry(.46,.5,6),light(0xc0ffff,.82),0,0,.086);
  const spin=new T.Group();root.add(spin);
  const rotor=piece(spin,new T.RingGeometry(.07,.77,48),light(0x59dcff,.21));
  piece(spin,new T.TorusGeometry(.77,.018,6,64),light(0xc3ffff,.91));
  piece(rotor,new T.BoxGeometry(1.52,.045,.038),light(0xeaffff));
  return {frames,offhand,rifle,grip:model.getObjectByName("RightHand"),cuff,shield,spin,rotor,wrist:model.getObjectByName("LeftHand")};
}
export function placeZoomGear(cur,a) {
  const {frames,offhand,rifle,grip,cuff,shield,spin,rotor,wrist}=cur.zoomGear;
  const m=a.move,age=a.frame;
  rifle.visible=m?.move_id==="main_shot";
  if (rifle.visible) rifle.position.copy(cur.root.worldToLocal(grip.getWorldPosition(hand)));
  const aiming=m && (m.variant==="vsbrPair" || m.variant==="zoomLauncher" || m.meleeBranch==="finish" || m.ultimateName);
  const open=a.mepeTicks ? 1 : aiming ? smooth(age,0,m.startup_ticks)*(1-smooth(age-m.startup_ticks-m.active_ticks,0,m.recovery_ticks)) : 0;
  for(const {swivel,rail,fins,arm,sign} of frames){
    swivel.position.set(sign*(.54+.08*open),.96,-.23+.11*open);
    swivel.rotation.set((1-open)*2.46,sign*(1-open)*.38,0,"YXZ");
    rail.position.z=.005*open;
    fins.rotation.z=sign*(.94-.98*open);arm.scale.x=1+.24*open;
  }
  cuff.position.copy(cur.root.worldToLocal(wrist.getWorldPosition(hand)));
  cur.root.getWorldQuaternion(rotation).invert();cuff.quaternion.copy(rotation).multiply(wrist.getWorldQuaternion(rotation));
  offhand.visible=m?.meleeBranch==="front";
  offhand.position.copy(cuff.position);
  offhand.rotation.x=1.1-.9*smooth(age,0,m?.startup_ticks || 1);
  const guarding=a.mobility==="shield";
  const active=m?.variant==="saberSpin" && age>=m.startup_ticks && age<m.startup_ticks+m.active_ticks;
  shield.visible=guarding || active;
  shield.position.copy(cuff.position);shield.position.z+=.18;
  spin.visible=active;
  if(active){
    const saber=cur.gear[0].group;
    spin.position.copy(saber.position);spin.position.z+=.04;
    saber.rotation.set(0,0,age*1.93);
    rotor.rotation.z=saber.rotation.z+Math.PI/2;
  }
}
