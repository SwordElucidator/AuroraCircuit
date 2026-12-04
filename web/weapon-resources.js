// Baseline magazines at 60 Hz. Directional attacks share the slot's stock.
// Apply before building branches so their distinct attacks inherit the same budget.
export const weaponResources = {
  caster_a: {
    main_shot:{ammo_recover_ticks:120},
    sub_shot:{reloadAfterWeapon:"funnel"},
  },
  dual_k: {
    main_shot:{ammo_recover_ticks:90},
    sub_shot:{ammo_recover_ticks:225, cooldown_ticks:64},
    special_melee:{cooldown_ticks:150},
  },
  polearm_z: {
    main_shot:{ammo_recover_ticks:120},
    special_melee:{cooldown_ticks:150},
  },
  mecha_s_human: {main_shot:{ammo_recover_ticks:90}},
  mecha_s_mecha: {main_shot:{ammo_recover_ticks:72}},
  knight_x: {
    main_shot:{ammo_recover_ticks:120},
    sub_shot:{ammo_recover_ticks:300, cooldown_ticks:90, reloadAfterWeapon:"trap"},
    special_melee:{cooldown_ticks:150},
  },
  pyro_f: {
    main_shot:{ammo_recover_ticks:135},
    special_melee:{cooldown_ticks:150},
  },
  melody: {
    main_shot:{ammo_recover_ticks:115},
    special_shot:{ammo_recover_ticks:540, cooldown_ticks:540},
    special_melee:{ammo_recover_ticks:240, cooldown_ticks:75},
  },
  rin: {
    sub_shot:{ammo_recover_ticks:240},
    special_shot:{ammo_recover_ticks:210, cooldown_ticks:72},
  },
  suzune: {
    main_shot:{ammo_recover_ticks:110},
    special_shot:{reloadAfterWeapon:"cafeStage"},
  },
  yura: {
    sub_shot:{ammo_recover_ticks:240},
    special_shot:{ammo_recover_ticks:210, cooldown_ticks:72},
    special_melee:{ammo_recover_ticks:240},
  },
  noel: {
    main_shot:{ammo_recover_ticks:120},
    special_shot:{ammo_recover_ticks:270},
  },
  sylvie: {
    main_shot:{ammo_recover_ticks:120},
    sub_shot:{ammo_recover_ticks:240},
    special_shot:{ammo_recover_ticks:270},
  },
  meridian: {
    main_shot:{ammo_recover_ticks:105},
    sub_shot:{ammo_recover_ticks:270, cooldown_ticks:92},
    special_shot:{ammo_recover_ticks:285, cooldown_ticks:84},
  },
  gi_lumine: {
    main_shot:{ammo_recover_ticks:120},
    sub_shot:{ammo_recover_ticks:240, cooldown_ticks:54},
    special_shot:{ammo_recover_ticks:300, cooldown_ticks:72},
    special_melee:{ammo_recover_ticks:270, cooldown_ticks:84},
  },
};
