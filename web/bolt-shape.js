import {chimeraCell,chimeraPitch} from "./chimera-column.js";
import {profiles} from "./projectile-profiles.js";

export const styles={
  butterfly_pulse:"butterflyBuster", phantom_wave:"phantomWave",
  noel_rifle:"pulseNeedle", vsbr_lance:"vsbr", vsbr_heavy:"zoomBeam",
  originium_shard:"originium",originium_volley:"originiumVolley",originium_lance:"originiumLance",originium_spear:"originiumSpear",
  cafe_note:"cafeNote",
  crystal_lance:"crystalLance",
  lunar_claw:"moonClaw", lunar_pair:"moonPair",
  saya_wave:"sayaWave",
  pulse_needle:"pulseNeedle", chord_prism:"chordPrism", rail_flechette:"railFlechette",
  astral_pearl:"astral", crown_star:"crownStar", ice_orb_glow:"prism", ice_orb_glow_big:"crown", twin_blade_lightning:"storm",
  twin_blade_flash_streak:"flash", twin_blade_katana:"katana", dragon_lance_bolt:"dragon",
  dragon_lance_bolt_big:"dragonPillar", dragon_snipe:"dragonSnipe", rose_needle:"roseNeedle", rose_petal_orb:"rose",
  rose_petal_orb_big:"roseBloom", rose_rocket:"roseRocket", vulcan_round:"vulcan",
  rose_missile:"missile", holy_sword_bolt:"votive", holy_judgment_bolt:"judgment",
  frost_shard_bolt:"frost", frost_kunai:"frostKunai", frost_shard_bolt_big:"frostChain",
};

export function projectileKind(m) {
  if (m.variant==="butterflyBuster" && !m.pairedBuster) return "singleBuster";
  const kind=styles[m.projectile_visual_style] ?? "pulse";
  if (m.arc_visual && kind!=="phantomWave") return m.spiritSword ? "nightMoon" : "moon";
  if (m.variant==="overheadPulse") return "overhead";
  if (m.variant==="satellitePulse") return "satellite";
  return kind;
}
export function contactKind(m) {
  if (m.variant==="spiritThrust" || m.variant==="runicSwordSalvo" || m.variant==="meridianPoint") return m.variant;
  if (["star_bead","thunder_wave"].includes(m.projectile_visual_style)) return m.projectile_visual_style;
  if (m.variant==="twinRail" || m.variant==="minorChord") return m.variant;
  return projectileKind(m);
}
export const projectileStyles = Object.keys(styles);

const sphere={r:1,tip:1,tail:1};
const waveSections=new Map();
function thunderProfile(span) {
  if(waveSections.has(span)) return waveSections.get(span);
  const slices=[];
  for(let i=0;i<32;i++){
    const a=i/16-1,b=(i+1)/16-1;
    const outer=Math.max(a*a,b*b),inner=Math.min(a*a,b*b);
    slices.push([a*span/2,b*span/2,.11*(1-outer)**.53-.05,.11*(1-inner)**.53+.05,-.85*outer-.10,-.85*inner]);
  }
  const profile={r:span/2,tip:0,tail:.95,slices};
  waveSections.set(span,profile);
  return profile;
}
export function projectileShape(m,modelScale) {
  const kind=contactKind(m);
  if(m.variant==="roseSnipe") return {modelScale,radius:modelScale,front:0,back:0};
  const scale=["thunder_wave","runicSwordSalvo","spiritThrust"].includes(kind) ? 1 : modelScale;
  const profile=kind==="thunder_wave" ? thunderProfile(m.projectile_span_m) : profiles[kind] ?? sphere;
  const radius=profile.r*scale;
  if(kind==="originiumSpear") return {modelScale,radius:0,front:0,back:0,sliceScale:1,slices:[],column:{pool:[]}};
  return {modelScale,radius,front:(profile.tip-profile.r)*scale,back:(profile.tail-profile.r)*scale,
    slices:profile.slices,sliceScale:scale};
}

// A growing Chimera column has no free-flying spherical head. Already laid
// blocks stay at the palm end; the newly grown cell and fan tip move forward.
export function placeColumnContact(s,step) {
  const k=s.modelScale,fan=s.m.variant==="chimeraFan",col=s.column;
  const start=s.pos.distanceTo(s.chimeraOrigin)/k,length=start+step/k;
  const pitch=chimeraPitch(s.m.projectile_range_m/k,fan);
  const count=Math.ceil(length/pitch);
  let n=0,maxRadius=0;
  function append(profile,width,depth,z,angle,movingTip=false) {
    maxRadius=Math.max(maxRadius,profile.r*width*k);
    const sin=Math.sin(angle),cos=Math.cos(angle);
    for(const src of profile.slices){
      const row=col.pool[n] ??= new Float64Array(10);
      row[0]=src[0]*width*k;row[1]=src[1]*width*k;
      row[2]=src[2]*width*k;row[3]=src[3]*width*k;
      const near=(z+src[4]*depth)*k+step,far=(z+src[5]*depth)*k+step;
      // An anchored cell occupies [near,min(far,t)] as its tip grows. The
      // initial slab plus one moving face covers exactly this new volume.
      // Store the local slab, its birth time and its remaining motion.
      const birth=movingTip ? 0 : Math.max(0,near);
      const end=movingTip ? step : Math.max(birth,Math.max(0,far));
      row[4]=movingTip ? near-step : near;
      row[5]=movingTip ? far-step : Math.min(far,birth);
      row[6]=cos;row[7]=sin;row[8]=birth;row[9]=end-birth;
      s.slices[n++]=row;
    }
  }
  for(let i=0;i<count;i++){
    const {width,depth,z,angle}=chimeraCell(col,i,length,pitch,fan);
    append(fan ? profiles.fanBlock : profiles.block,width,depth,z,angle);
  }
  if(fan && length>0){
    const growth=Math.min(1,length/2.8);
    append(profiles.fanTip,growth,growth,-.52*2.8*growth,0,true);
    // Straight illuminated filament between the spaced fan blocks.
    append(profiles.block,.053,length,-length/2,0,false);
  }
  s.slices.length=n;s.radius=maxRadius;s.front=-maxRadius;s.back=length*k-maxRadius;
}
