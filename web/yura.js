// The opener picks a new intercept at each bank. The last thrust and both returns commit.
const lilac=[.80,.56,1,1], ice=[.77,.92,1,1];
const flightLegs = [
  {start:0, end:7, reach:.055, side:3.3, lift:1.65},
  {start:7, end:18, reach:.40, side:-1.65, lift:1.05},
  {start:18, end:27, reach:.70, side:1.25, lift:1.85},
  {start:27, end:41, reach:1, side:0, lift:0},
];
const finalLeg = flightLegs.at(-1);
export const moonThrustTick = finalLeg.start;
export const isMoonPass = m => m?.variant==="moonPass" || m?.variant==="moonReturn" || m?.variant==="moonFinish";
function bankProgress(t, first) {
  return first ? t*(2-t) : t*t*(3-2*t);
}

function move(id, [startup,active,recovery], damage, down, props) {
  return {move_id:id,animation_name:id,startup_ticks:startup,active_ticks:active,recovery_ticks:recovery,
    damage,down_value:down,visual_color:lilac,...props};
}
function pass(id,frames,damage,down,limit,arc,props={}) {
  return move(id,frames,damage,down,{travel:{approach:true,limit,exit:2.4,arc,start:.85,end:.12},
    melee_hitbox_forward_m:.72,melee_hitbox_radius_m:1.06,hitstun_ticks_override:43,
    cancel_window_start:frames[0]+frames[1]-1,cancel_window_end:frames[0]+frames[1]+12,...props});
}
export function yuraDefinition() {
  return {character_id:"yura",display_name:"Yura · 由良",cost:2500,hp_max:1720,boost_max:247,
    move_speed_ground:5.45,move_speed_air:6.25,awaken_type:"assault",awaken_max:100,
    awaken_duration_ticks:600,npr_rim_color:lilac,npr_shadow_tint:[.44,.36,.56,1],mecha:{},moves:{
      main_shot:move("main_shot",[7,3,16],60,35,{projectile_visual_style:"lunar_claw",
        projectile_speed_mps:34,projectile_radius_m:.35,projectile_range_m:32,red_lock_range_m:29,
        ammo_max:5,ammo_recover_ticks:90,cooldown_ticks:13,cancel_routes:["sub_shot","special_shot"],
        note:"袖口甩出一把月牙刃；刻出硬直后接盾冲，或翻身重选高度。"}),
      charge_shot:move("charge_shot",[13,7,21],64,24,{projectile_visual_style:"lunar_pair",
        burst_count:2,burst_interval_ticks:5,projectile_speed_mps:46,projectile_range_m:41,red_lock_range_m:33,
        projectile_radius_m:.46,hitstun_ticks_override:30,cancel_routes:["special_melee"],
        note:"两枚相扣的月牙刃先后飞出，每枚单独计算倒地值，可接特格。"}),
      sub_shot:move("sub_shot",[9,18,25],77,20,{variant:"crescentGuard",shield_radius_m:1.05,rush_distance_m:12,rush_speed_mps:40,
        travel:{start:1.20,end:.18},stop_on_contact:true,melee_hitbox_forward_m:.95,melee_hitbox_radius_m:.85,
        hitstun_ticks_override:40,melee_followup:"hit",cancel_window_start:9,cancel_window_end:38,
        ammo_max:1,ammo_recover_ticks:155,cooldown_ticks:28,
        note:"四瓣月刃合盾直冲。生效期挡正面子弹和照射；侧后方、格斗和爆风可打断。命中可接格斗。"}),
      special_shot:move("special_shot",[3,23,17],0,0,{variant:"moonVault",directional_dash:true,
        dash_direction_mode:"input",dash_distance_m:14,travel:{start:1.3,end:.18,height:5.4,roll:true},
        startupLockBreak:true,applies_lock_break:true,lock_break_duration_ticks:0,
        shockwave_at:"active_start",shockwave_radius_m:3,shockwave_damage:45,shockwave_down_value:16,
        hitstun_ticks_override:22,ammo_max:2,ammo_recover_ticks:145,cooldown_ticks:24,
        cancel_window_start:13,cancel_window_end:33,cancel_routes:["special_melee","main_shot"],
        note:"起手切诱导，起跳处的小爆风可打断近敌。单按向前空翻，上输入垂直跃升，下输入后撤急降，左右输入向对应侧远跳。空中可接特格。"}),
      melee:pass("melee",[8,12,16],56,15,8,.38,{note:"俯身交爪，第一刀掠到对手身后。"}),
      melee_2:pass("melee_2",[8,13,17],64,20,8,-.48,{note:"反肩换手，沿反向弧线掠回。"}),
      melee_3:pass("melee_3",[10,12,23],92,65,8,.33,{note:"双袖向下合剪，完整三连达到强制倒地。"}),
      special_melee:pass("special_melee",[3,finalLeg.end,22],55,15,32,0,{variant:"moonPass",pacedStartup:3,
        red_lock_range_m:29,ammo_max:1,ammo_recover_ticks:180,cooldown_ticks:40,
        note:"左右输入选择首折方向，第 3 帧向侧上方急闪。29 米红锁内左右折返逼近，贴身先让开射线再俯冲穿身，首刀命中才连刷两刀。末突可用 Step 躲开。"}),
    }};
}

// Each endpoint is relative to the original approach line. Banking replots the
// next leg, never the one already in flight. Positions still go through the
// match's normal per-tick terrain sweep and arena boundary.
export function advanceMoonFlight(world, a, b, m, tracking) {
  let age = a.frame - m.startup_ticks;
  if (age === 0) {
    const origin = a.pos.clone();
    const mark = tracking ? b.pos.clone() : origin.clone().addScaledVector(a.launchDir,10);
    const gap = Math.hypot(mark.x-origin.x,mark.z-origin.z);
    const stick = a.castAxis.x*a.launchDir.z - a.castAxis.z*a.launchDir.x;
    a.travelSide = stick < -.2 ? -1 : 1;
    a.moonFlight = {origin, mark, guided:tracking, compact:tracking && gap<8,
      width:Math.min(1,Math.max(.56,gap/13)),
      velocity:a.vel.clone(), bank:a.vel.clone(), lastCorner:origin.clone()};
    if (a.moonFlight.compact) {
      age = flightLegs[2].start;
      a.frame += age;
    }
  }
  const flight = a.moonFlight;
  const leg = flightLegs.find(leg => age < leg.end) ?? finalLeg;
  if (age === leg.start) {
    const {origin, mark, velocity} = flight;
    const ticks = leg.end - age;
    const thrust = age === moonThrustTick;
    flight.guided &&= tracking;
    if (flight.guided) {
      mark.copy(b.pos);
      if (thrust) {
        const lead = ticks*.68/60;
        mark.addScaledVector(b.vel,lead);
        if (!b.ground) mark.y -= 9*lead*lead;
      }
    }
    const dx = mark.x-origin.x, dz = mark.z-origin.z, gap = Math.hypot(dx,dz);
    // The short route skips the wide zigzag, but its first bank still
    // leaves the firing line before it turns to strike.
    const compactBank = flight.compact && !thrust;
    const forward = Math.min(m.travel.limit, gap*(compactBank ? .12 : leg.reach));
    const lateral = (thrust ? .95 : (compactBank ? 3.9 : leg.side)*flight.width) * a.travelSide;
    const x = gap > .01 ? dx/gap : a.launchDir.x, z = gap > .01 ? dz/gap : a.launchDir.z;
    const level = Math.max(-10,Math.min(10,mark.y-origin.y));
    velocity.set(origin.x + x*forward + z*lateral, origin.y + level*leg.reach + leg.lift*flight.width,
      origin.z + z*forward - x*lateral).sub(a.pos);
    // Carry the same 3D line through the intercept, including steep dives from K.
    if (thrust && velocity.lengthSq() > .001)
      velocity.setLength(velocity.length()+Math.min(m.travel.exit,m.travel.limit-forward));
    velocity.multiplyScalar(60/ticks).clampLength(0,thrust ? 67 : 84);
    // Keep forward travel even. Ease only the lateral and vertical motion so
    // the pilot can leave the firing line immediately, then round each bank.
    if (!thrust) {
      const along = velocity.x*x + velocity.z*z;
      flight.bank.set(velocity.x-x*along,velocity.y,velocity.z-z*along);
      velocity.sub(flight.bank);
    }
    if (flight.lastCorner.distanceToSquared(a.pos) > .25) {
      world.emit("moonTurn",a,{move:m,end:flight.lastCorner.clone(),color:m.visual_color});
      flight.lastCorner.copy(a.pos);
    }
    if (thrust && Math.hypot(velocity.x,velocity.z) > .01)
      a.face.set(velocity.x,0,velocity.z).normalize();
  }
  a.vel.copy(flight.velocity);
  if (leg !== finalLeg) {
    const ticks = leg.end-leg.start, u = (age-leg.start)/ticks;
    const first = leg.start===0 || flight.compact;
    // Average slope over this tick integrates to exactly one full bank.
    const gain = ticks*(bankProgress(u+1/ticks,first)-bankProgress(u,first));
    a.vel.addScaledVector(flight.bank,gain).clampLength(0,84);
  }
  // Pull out of the dive on contact so the return starts at the victim's
  // falling height. A missed thrust keeps its full downward momentum.
  if (a.struckAt.has(b.slot) && b.stun && b.hp)
    a.vel.y = b.vel.y + Math.max(-12,Math.min(12,(b.pos.y-a.pos.y)*18));
}
export function prepareMoonPass(kit) {
  const opener=kit.special_melee;
  const sweep=(base,variant,damage,down,nextStage)=>({...base,variant,followHeight:true,
    travel:{...base.travel,exitOffset:Math.sign(base.travel.arc)*.8},
    damage,down_value:down,hitstun_ticks_override:45,nextStage,confirmNext:true,cancel_routes:[],
    cancel_window_start:0,cancel_window_end:0});
  const finish=sweep(kit.melee_3,"moonFinish",91,65,null);
  opener.confirmNext=true;
  opener.nextStage=sweep(kit.melee_2,"moonReturn",63,20,finish);
}
