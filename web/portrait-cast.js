// Brow compression at the peak and finish, smile at the finish, and head turn
// (yaw, pitch in radians). The curves are sampled on the existing EX beat clock.
export const portraitAct={
  meridian:[.60,.41,.12,-.086,.026],
  noel:[.31,.16,.47,.057,-.035],
  sylvie:[.79,.52,.08,.091,.050],
  eleanor:[.63,.32,.11,-.075,.032],
  suzune:[.35,.12,.55,.064,-.021],
  chloe:[.69,.30,.21,-.096,.037],
  dual_k:[.88,.54,.05,-.113,.035],
  caster_a:[.43,.27,.23,.065,-.040],
  melody:[.38,.15,.63,.105,.020],
  mecha_s_human:[.37,.17,.56,-.063,-.031],
  knight_x:[.90,.67,.04,.105,.046],
  pyro_f:[.58,.35,.09,.077,-.015],
  polearm_z:[.75,.58,.055,-.085,.033],
};
export function paintedPortrait(id){
  return id==="rin" || id==="yura" || id==="ak_amiya" || Object.hasOwn(portraitAct,id);
}
