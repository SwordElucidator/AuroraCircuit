import { PointLight } from "three";

// Keep the shader's light count constant throughout a match, including idle frames.
export function combatLights(scene) {
  const lamp = new PointLight(0xffaa60,0,20);
  const contact=new PointLight(0xffce86,0,10);
  scene.add(lamp,contact);
  return (world, models, frame = world.frame, weapons = world.weapons) => {
    let blast, beam, thunder;
    for (const shot of weapons) {
      if (shot.type === "blast" && (!blast || shot.radius > blast.radius)) blast = shot;
      if (shot.type === "beam" && !beam) beam = shot;
      if (shot.type === "bolt" && shot.m.projectile_visual_style === "thunder_wave") thunder = shot;
    }
    if (blast) {
      lamp.position.copy(blast.pos); lamp.position.y += 1.7;
      lamp.color.setHex(0xffa35c);
      const phase=(blast.age+1)/Math.max(1,blast.m.blast_ticks);
      lamp.intensity=100*Math.sin(Math.PI*Math.min(.99,phase))**.65;
    } else if (thunder || beam) {
      const shot=thunder ?? beam;
      lamp.position.copy(shot.pos);
      if (beam===shot) lamp.position.addScaledVector(shot.dir,Math.min(2.4,shot.length*.4));
      lamp.color.fromArray(shot.m.visual_color ?? [.45,.71,1]);
      lamp.intensity=thunder ? 22 : 17;
    } else lamp.intensity=0;
    contact.intensity=0;
    for (const actor of world.f) {
      const hit=models[actor.slot].impact, age=frame-hit.frame;
      const power=age>=0 && age<9 ? 21*(hit.accent ?? 0)*(1-age/9) : actor.awake && !actor.dead ? 3.4 : 0;
      if(power<=contact.intensity)continue;
      contact.intensity=power;contact.position.copy(actor.pos);contact.position.y+=1.15;
      if(age>=0 && age<9)contact.color.setHex(hit.kind==="armor"?0xffac3e:0xffcf9d);
      else contact.color.fromArray(actor.def.npr_rim_color);
    }
  };
}
