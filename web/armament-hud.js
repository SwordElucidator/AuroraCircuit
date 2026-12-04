import {authoredDelivery} from "./impact-profiles.js";
import {groundedHitstun} from "./impact-timing.js";
import { t } from "./i18n.js";
import { CHARGE_TICKS } from "./combat.js";
import { MEPE_TICKS } from "./noel.js";
import { PHANTOM_TICKS } from "./sylvie.js";
import { DOWN_LIMIT, canChargeCancel } from "./ranged-rules.js";
import { skillIconUrl, preloadSkillIcons } from "./ui-skin.js";

export function skillRows(id, alternate = false) {
  const moveNames = {
    gi_lumine:["水纹剑","水纹剑·喷发激流","风涡剑","雷影剑","异邦剑术","聚冰成锋"],
    ak_amiya:["术针","情绪迸发","战术咏唱·γ型","精神爆发","近身解围","奇美拉"],
    sylvie:["引航灯枪","裂潮刃波","破浪盾冲","掠海回旋","护航佩剑","满帆超载"],
    meridian:["银钉","双极裂线","坠星引","逆潮掌","量距拳","错拍共振"],
    noel:["航标光枪","凝光重炮","并翼贯穿炮","回旋剑盾","折光短剑","猫猫合击"],
    yura:["月牙飞爪","双弦追月","抱月盾冲","踏月空翻","月爪三连","月影三刷"],
    suzune: ["猫步拨弦","叹气小调","猫耳轮奏","五线谱电网","三拍切分","假面休止"],
    rin: ["弦月","焰突","横雷","擦身步","折返三连","落月跳劈"],
    melody: ["指尖脉冲","三棱和弦","双轨截击","全谱齐射","相位双刃","矢量横滚"],
    eleanor: ["金线重光枪","星庭圆舞","金镜盾反","黑日落庭","光箔剑礼","天球冠冕"],
    chloe: ["Rocket Relay", "Tidal Lattice", "Veil Protocol", "Satellite Service", "Keel Waltz", "Horizon Cleaver"],
    caster_a: [
      "冰晶弹幕",
      "冰晶蓄力弹",
      "冰晶浮游炮·八翼连射",
      "冰束照射",
      "法杖连击",
      "星霜折跃·浮游齐阵",
    ],
    dual_k: [
      "闪电斩波",
      "无刀式闪",
      "回旋双刃",
      "阴阳月牙斩",
      "无声三连",
      "星轨闪袭 · 星轨十六连",
    ],
    polearm_z: [
      "金枪闪",
      "咆哮龙柱",
      "金鳞反击",
      "升龙光束",
      "长枪三连",
      "截云龙钻",
    ],
    mecha_s: alternate
      ? ["机炮连射", "导弹齐射", "解除机甲", "交叉圣枪", "机甲拳", "流星飞踢"]
      : ["玫瑰刺", "回旋玫瑰", "装着机甲", "蔷薇核爆", "玫瑰鞭", "蔷薇穿星"],
    knight_x: [
      "圣光射击",
      "圣光蓄力",
      "黑翼设阵",
      "圣剑横扫",
      "骑士剑术",
      "绯翼掠影斩",
    ],
    pyro_f: ["冰刃双弹", "冰链锁", "雪雾步", "霜华雪轮", "雪舞三段", "瞬霜闪袭"],
  };
  const combo = {
    gi_lumine:["横切","上挑","终斩"],
    ak_amiya:["左掌格开","右掌术震"],
    sylvie:["起帆斩","返潮斩","焰轮击飞"],
    meridian:["点胸","挑肘","沉掌"],
    noel:["掠光","折返","回旋下劈"],
    yura:["交爪","反爪","坠月剪"],
    suzune: ["闷弦","回拨","泛音"],
    rin: ["掠影拔刀","燕返上挑","一文字"],
    melody: ["切入","反手交剪","双刃突刺"],
    eleanor: ["揭幕横斩","回腕上撩","谢幕突刺"],
    chloe: ["斜切", "反手撩斩", "重剑落潮"],
    caster_a: ["横扫", "回杖", "下劈"],
    dual_k: ["交叉切入", "反手交剪", "双刀突刺"],
    polearm_z: ["横扫", "反挑", "送枪"],
    knight_x: ["横斩", "回斩", "下劈"],
    pyro_f: ["拔刃", "回切", "直刺"],
    mecha_s: alternate
      ? ["直拳", "上勾拳", "双臂下砸"]
      : ["甩鞭", "反抽", "下鞭"],
  }[id];
  return [
    ["main_shot", t(moveNames[id][0])],
    ["charge_shot", t(moveNames[id][1])],
    ["sub_shot", t(moveNames[id][2])],
    ["special_shot", t(moveNames[id][3])],
    ["melee", t(moveNames[id][4]) + " · " + t(combo[0])],
    ["melee_2", t("二段 · {0}", t(combo[1]))],
    ...(combo[2] ? [["melee_3", t("三段 · {0}", t(combo[2]))]] : []),
    ["special_melee", t(moveNames[id][5])],
  ];
}

const slotLabels = {
  main_shot: "主射",
  charge_shot: "CS",
  sub_shot: "副射",
  special_shot: "特射",
  melee: "格一",
  melee_2: "格二",
  melee_3: "格三",
  special_melee: "特格",
};
const nominal = (ticks) => Number((ticks / 60).toFixed(2)) + "s";
export function skillCombatInfo(m, detailed=false) {
  const details = [];
  if (m.element || detailed) {
    const delivery=authoredDelivery(m);
    const stun=Math.max(m.applies_stun_ticks||0,groundedHitstun(m,delivery));
    details.push(m.down_value>=DOWN_LIMIT ? t("伤害 {0}",m.damage) :
      t("伤害 {0} · 地面受击硬直 {1} F",m.damage||m.shockwave_damage,stun));
    if (m.elementField) details.push(t("展开 {0} F · 半径 {1} m · 每 18 F 一跳",m.field_windup,m.field_radius_m));
    if (m.burst_count>1 && delivery==="shot") details.push(t("{0} 发 · 间隔 {1} F",m.burst_count,m.burst_interval_ticks));
    if (m.shockwave_at==="impact") details.push(t("爆风伤害 {0} · 半径 {1} m",m.shockwave_damage,m.shockwave_radius_m));
    if (m.move_id==="main_shot" && m.down_value===35) details.push(t("累计三次主射命中倒地"));
  }
  if (m.down_value > 0) {
    const unit = m.spiritSword ? t("月牙") : m.is_beam ? t("每束每跳") : m.funnel_count ? t("每枚浮游弹") :
      m.variant === "satellites" ? t("每枚点射") : t("每次命中");
    details.push(t("{0}倒地值 {1} · 命中后补正 −{2}%", unit, m.down_value, m.damage_correction_per_hit_pct));
  }
  if (m.shockwave_at && m.shockwave_down_value) details.push(t("震波 {0}", m.shockwave_down_value));
  if (m.places_trap) details.push(t("陷阱倒地值 {0}", m.trap_down_value));
  if (m.frostDecoy) details.push(t("冰影替身伤害 {0} · 倒地值 {1}", m.frostDecoy.damage, m.frostDecoy.down_value));
  if (m.spiritSword) details.push(t("蓝剑最多折返 {0} 次 · 命中 {1} · 补正 −{2}% · 自动跳劈 {3}，击飞并强制倒地", m.spiritSword.passes, m.spiritSword.damage, m.spiritSword.damage_correction_per_hit_pct, m.spiritSword.finishDamage));
  if (m.spiralVolley) details.push(t("每枚星弹伤害 {0} · 倒地值 {1}", m.spiralVolley.damage, m.spiralVolley.down));
  if (m.down_value >= DOWN_LIMIT) details.push(m.spiritSword ? t("月牙命中即强制倒地") : t("命中即强制倒地"));
  else if (m.launch_speed) details.push(t("浮空，可追击"));
  const chargeCancel = canChargeCancel(m);
  const links = (m.cancel_routes || []).filter(key => key !== "charge_shot" || !chargeCancel).map(key => t(slotLabels[key]));
  for (const key of m.confirmedCancelRoutes ?? []) links.push(t("命中接{0}", t(slotLabels[key])));
  if (m.skillCancel && m.cancel_window_end && !m.cancel_routes?.includes(m.skillCancel))
    links.push(t("命中接{0}", t(slotLabels[m.skillCancel])));
  if (m.move_id === "melee" || m.move_id === "melee_2") links.push(t("下一段格斗"));
  if (m.melee_followup && !m.cancel_routes?.includes("melee"))
    links.push(t("{0}接格斗", ({hit:t("命中"),counter:t("反击成功"),recovery:t("收势")})[m.melee_followup]));
  if (links.length) {
    const end = Math.min(m.cancel_window_end, m.startup_ticks + m.active_ticks + m.recovery_ticks);
    details.push(t("取消 {0}–{1} F → {2}", m.cancel_window_start, end-1, links.join("／")));
  }
  if (chargeCancel) details.push(t("全程可取消 → CS"));
  return details.join("　");
}
export function skillResources(move, def, alternate) {
  if (move.move_id === "charge_shot")
    return t("长按主射 {0}{1}", nominal(CHARGE_TICKS), move.variant === "flameRush" ? t(" 蓄满，松开冲锋") :
      move.variant==="pressure" ? t(" 蓄满，后＋松开震地") : t(" 蓄满，松开发射"));
  if (move.variant === "phantomLight") return t("满帆 {0} 秒 · 散热 {1} 秒", PHANTOM_TICKS/60, move.ammo_recover_ticks/60);
  if (move.variant === "harmonicaRush") return t("满帆中再次按特格 · 独立 CD {0}", nominal(move.cooldown_ticks));
  if (move.variant === "mepe") return t("四猫冲锋后护航 6 秒 · 左炮右剑各两次 · 前猫挡弹 · 结束后装填 7 秒");
  if (move.triggers_mecha_form_toggle)
    return alternate
      ? t("解除形态 · 无弹数限制 · CD 0s")
      : t("机甲持续 {0} · 解除后 CD {1}", nominal(def.mecha_form_duration_ticks), nominal(def.mecha_form_revert_cd_ticks));
  return (
    "CD " +
    nominal(move.cooldown_ticks) +
    (move.ammo_max
      ? t("　弹数 {0}{1}", move.ammo_max, move.ammo_recover_ticks
          ? t("　每发装填 {0}", nominal(move.ammo_recover_ticks))
          : "")
      : t("　无弹数限制")) +
    (move.reloadAfterWeapon ? t("　此武装的部署物在场时暂停装填") : "")
  );
}
// Solid silhouettes remain distinguishable at the smallest combat HUD size.
const symbols = {
  harmonica: '<g fill="none" stroke="currentColor" stroke-width="1.6"><path d="m5 15-4-9m6 9L4 4m5 11L8 3m4 12V2m3 13 1-12m1 12 3-11m-1 11 4-9"/></g><path d="M3 16h18v3h-7v3h-4v-3H3z"/>',
  sailWhip: '<path fill="none" stroke="currentColor" stroke-width="2" d="M3 18C3 9 11 4 19 5c4 1 3 5-1 6-4 2-8 0-10 5"/><path d="m2 17 4 1-2 5-3-1z"/>',
  jump: '<path d="m12 3 9 10-3 2-5-6v12h-3V9l-5 6-3-2z"/>',
  lock: '<path fill="none" stroke="currentColor" stroke-width="2.4" d="M2 9V3h6m8 0h6v6m0 7v5h-6M8 21H2v-5"/><circle cx="12" cy="12" r="3"/>',
  step: '<path d="m2 7 7 5-7 5 3-5zm8-2 8 7-8 7 4-7zm8 0 5 7-5 7 2-7z"/>',
  shield: '<path fill-rule="evenodd" d="m12 2 9 3v6q0 7-9 12-9-5-9-12V5zm0 3-6 2v4q0 5 6 9z"/>',
  arrow: '<path d="m12 4 9 12H3z"/>',
  main_shot: '<path d="M7 17 16 4l5-2-1 6-9 13zM3 15l2-3 6 5-2 3z"/>',
  charge_shot: '<path fill-rule="evenodd" d="m12 1 10 11-10 11L2 12zm0 4-6 7 6 7 6-7z"/><path d="m13 7-5 6h3l-1 4 6-7h-4z"/>',
  sub_shot: '<path d="m12 1 3 8-3 4-3-4zM2 7l7 4 2 7-6-3zm20 0-3 8-6 3 2-7zM9 19l3 2 3-2-3 5z"/>',
  special_shot: '<path d="M3 19 19 3l4-1-2 5L6 22zm-1-9 5-1 2-5 1 6-4 4zm11 9 6-5-1 5-5 3z"/>',
  melee: '<path d="m6 15 2 1L18 3l4-2-1 5L10 18l2 2-2 2-3-3-4 4-2-2 4-4-2-2 2-2z"/>',
  special_melee: '<path d="m2 2 5 2 13 16-2 2L4 7zm20 0-3 6-4 4-2-3 5-6zM9 14l2 3-6 6-3-2z"/>',
  mepe: '<g transform="rotate(23 12 12)"><ellipse cx="4.5" cy="9" rx="2" ry="3"/><ellipse cx="9.5" cy="5.5" rx="2.1" ry="3.1"/><ellipse cx="15" cy="5.5" rx="2.1" ry="3.1"/><ellipse cx="19.5" cy="10" rx="2" ry="3"/><path d="M6 16q2-5 6-5t6 5q3 6-3 5l-3-1-3 1q-5 1-3-5"/></g>',
  starCrown: '<path d="m12 4 1.8 5.5L19 12l-5.2 2.5L12 20l-1.8-5.5L5 12l5.2-2.5z"/><g fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="12" cy="12" rx="11" ry="5" transform="rotate(-30 12 12)"/></g>',
  form: '<path d="m2 4 8 5 1 10-6-5zm20 0-3 10-6 5 1-10zM9 5l3-3 3 3-3 3zm1 15 2 2 2-2-2 4z"/>',
  powerSlideStrum: '<path d="m2 11 4-3v8l-4-3z"/><path fill="none" stroke="currentColor" stroke-width="1.8" d="M8 8q3 4 0 8m5-11q5 7 0 14m5-17q7 10 0 20"/>',
  roseWhipVortex: '<path fill="none" stroke="currentColor" stroke-width="2.1" d="M3 19C-2 10 8 2 17 4c9 2 4 13-4 12-5-1-3-7 1-7"/><path d="m3 11 1-6 3 3zm14-6 5-1-2 5z"/>',
  wingPulseBackflip: '<path d="m12 9-9-6 2 7 6 3zm1 0 9-6-2 7-6 3zM4 13h2l-2 8H2zm5 1h2l-1 7H8zm4 0h2l1 7h-2zm5-1h2l2 8h-2z"/>',
  roseSnipe: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 1h2v7h-2zm0 15h2v7h-2zM1 11h7v2H1zm15 0h7v2h-7zm-6 1 2-2 2 2-2 2z"/>',
  horizonVertical: '<path d="M18 2 9 17l-3-2L18 2ZM5 13l7 5-1 2-7-5zm1 4 2 1-4 5-2-2z"/><path d="M5 3Q17 3 22 19Q20 6 10 2z"/>',
  meteorKick: '<path d="m4 2 7 3 5 8 6 2-1 4-9-2-3-5-4 2 1-5zm-2 14 5-2-4 5zm4 5 5-4-2 5z"/>',
  boost: '<path d="M11 2 5 13h5l-3 8 12-14h-6l3-5z"/>',
  awaken: '<path fill-rule="evenodd" d="m13 1 2 7 7-2-4 7 4 4-8 1-3 5-2-7-7 1 4-6-3-5 7 2zm0 7-5 5 4 3 4-5z"/>',
};
export function hudGlyph(key,move) {
  if (Object.hasOwn(symbols,move?.variant)) key=move.variant;
  if(move?.variant==="harmonicaRush") key="harmonica";
  if(move?.variant==="vectorRoll" || move?.variant==="vaultRoll") key="boost";
  if(move?.variant==="starCrown") key="starCrown";
  if (key === "melee_2" || key === "melee_3") key="melee";
  return '<svg class="hud-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'+symbols[key]+"</svg>";
}
function write(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
export function makeArmamentHud(panel, actor, player) {
  panel.setAttribute("role","group");
  panel.setAttribute("aria-label",t("{0} 武装状态", player));
  let kit, rows, cs, lastCharge;

  function update(a) {
    if (kit !== a.kit) {
      kit = a.kit;
      preloadSkillIcons(a.def.character_id, !!a.form);
      const titles = new Map(skillRows(a.def.behaviorId ?? a.def.character_id, !!a.form));
      lastCharge = -1;
      panel.replaceChildren();
      rows = ["main_shot","charge_shot","sub_shot","special_shot","melee","special_melee"].map(key => {
        const move = kit[key];
        const tile = document.createElement("div");
        tile.className = "weapon-tile";
        tile.dataset.slot = key;
        tile.style.setProperty("--skill-icon", 'url("' + skillIconUrl(a.def.character_id, !!a.form, key) + '")');
        const label = move.variant==="phantomLight" ? t("特格 · 常态") : move.variant==="harmonicaRush" ? t("特格 · 满帆") :
          key === "melee" ? t("格斗") : t(slotLabels[key]);
        const title = t(move.hudName) || (kit===a.def.phantomKit && t(move.name)) || titles.get(key);
        tile.title = label + " · " + title;
        tile.setAttribute("role","group");
        tile.setAttribute("aria-label",tile.title);
        const glyph = move.triggers_mecha_form_toggle ? "form" : key;
        tile.innerHTML = '<span class="weapon-icon">'+hudGlyph(glyph,move)+'</span>'+
          '<span class="weapon-caption"><small></small><strong></strong></span><b class="weapon-ammo"></b>';
        const icon = tile.querySelector(".weapon-icon");
        if(move.variant==="harmonica" || move.variant==="harmonicaRush") icon.classList.add("sail-glyph");
        const caption = tile.querySelector(".weapon-caption");
        caption.firstChild.textContent = label;
        caption.lastChild.textContent = key === "melee" ? title.split(" · ")[0] : title;
        if (move.followup) icon.insertAdjacentHTML("beforeend",hudGlyph("lock"));
        let band;
        if (key === "melee") {
          band = document.createElement("span");
          band.className = "chain-pips";
          caption.append(band);
        } else if (key === "charge_shot") {
          caption.insertAdjacentHTML("beforeend",`<span class="cs-gauge" role="progressbar" aria-label="${t("CS 蓄力")}" aria-valuemin="0" aria-valuemax="100"><i></i></span>`);
          cs = caption.lastChild;
        }
        const ammo=tile.lastChild;
        let reload;
        if(move.variant==="harmonicaRush" || (move.ammo_max && move.ammo_recover_ticks && !move.triggers_mecha_form_toggle)){
          reload=document.createElement("i");reload.className="weapon-reload";reload.setAttribute("aria-hidden","true");tile.append(reload);
        }
        panel.append(tile);
        return {key,tile,icon,band,ammo,reload,slotLabel:caption.firstChild};
      });
    }

    const full = Math.min(100,Math.floor(a.charge*100/CHARGE_TICKS));
    if (full !== lastCharge) {
      cs.firstChild.style.transform = "scaleX("+full/100+")";
      cs.setAttribute("aria-valuenow",String(full));
      cs.classList.toggle("charging",full>0);
      cs.classList.toggle("charged",full===100);
      lastCharge = full;
    }
    const impactConfirm=(a.move?.variant==="dragonVaultSlam" || a.move?.variant==="crimsonDive" ||
      a.move?.variant==="powerSlideStrum" || a.move?.variant==="wingCrossBlitz" || a.move?.variant==="starLungeRiposte") &&
      a.frame<a.move.cancel_window_end && a.confirmedMelee();
    const routes = !a.stun && !a.down && !a.dead && !a.hot && !a.land && a.weaponCancelRoutes();
    const moveId = a.move?.move_id;
    for (const {key,tile,icon,band,ammo,reload,slotLabel} of rows) {
      const follow = band && (moveId === "melee_2" || moveId === "melee_3") ? moveId : key;
      const m = kit[follow];
      if(m.variant==="harmonicaRush"){
        write(slotLabel,t("满帆 {0}s", (a.phantomTicks/60).toFixed(1)));
        reload.hidden=false;
        reload.style.transform="scaleX("+a.phantomTicks/PHANTOM_TICKS+")";
      } else if(reload){
        const r=a.ammo[key];reload.hidden=r.n>=kit[key].ammo_max;
        let fraction=r.reload/(r.reloadTicks ?? kit[key].ammo_recover_ticks);
        if(m.variant==="meridianSync" && a.syncTicks)fraction=a.syncTicks/m.syncDuration;
        if(m.variant==="mepe" && a.mepeTicks)fraction=a.mepeTicks/MEPE_TICKS;
        if(m.variant==="saberSpin" && a.move===m && a.frame>=m.startup_ticks && a.frame<m.startup_ticks+m.active_ticks)
          fraction=1-(a.frame-m.startup_ticks)/m.active_ticks;
        if(!reload.hidden)reload.style.transform="scaleX("+Math.min(1,fraction)+")";
      }
      const route = band && a.move?.chainStep ? a.move : null;
      const unlimited = m.triggers_mecha_form_toggle || !m.ammo_max;
      if (m.variant==="harmonicaRush") write(ammo,a.sailRushReadyAt>a.time ? ((a.sailRushReadyAt-a.time)/60).toFixed(1)+"s" : t("就绪"));
      else if (m.variant==="chimera") write(ammo,a.time<a.arts.lockUntil ? ((a.arts.lockUntil-a.time)/60).toFixed(1)+"s" : a.arts.emotion+"/3");
      else if (m.variant==="tacticalChant" && a.time<a.arts.chantUntil) write(ammo,"∞ "+((a.arts.chantUntil-a.time)/60).toFixed(1)+"s");
      else if(m.variant==="phantomLight" && !a.ammo[key].n) write(ammo,((m.ammo_recover_ticks-a.ammo[key].reload)/60).toFixed(1)+"s");
      else if (m.variant==="meridianSync" && a.syncTicks) write(ammo,(a.syncTicks/60).toFixed(1)+"s");
      else if (m.variant==="mepe" && a.mepeTicks) write(ammo,(a.mepeTicks/60).toFixed(1)+"s");
      else if (m.variant==="saberSpin" && a.move===m && a.frame>=m.startup_ticks && a.frame<m.startup_ticks+m.active_ticks) write(ammo,t("盾"));
      else write(ammo,route ? route.chainStep+"/"+route.chainLength : unlimited ? "∞" : String(a.ammo[follow].n));
      if (band) {
        tile.classList.toggle("chain-active",!!route);
        const length = route?.chainLength || 3;
        const count = route?.chainStep || ["melee","melee_2","melee_3"].indexOf(moveId)+1;
        if (band.childElementCount !== length)
          band.replaceChildren(...Array.from({length},()=>document.createElement("i")));
        for (let i=0;i<length;i++) band.children[i].classList.toggle("lit",i<count);
      }
      if (key === "special_melee" && (a.def.has_mecha_form || a.def.character_id === "suzune" || a.def.character_id === "melody" || m.variant === "horizonVertical")) {
        const active = moveId === key ? a.move : m;
        if (tile.dataset.variant !== active.variant) {
          icon.firstChild.outerHTML = hudGlyph(key,active);
          tile.dataset.variant = active.variant;
        }
      }
      const followup = !!m.followup && a.canFollowUp(key);
      const usable = followup || a.available(follow,m,key === "charge_shot" && full === 100 && canChargeCancel(a.move));
      const disabled = String(!usable);
      const previous = tile.getAttribute("aria-disabled");
      if (previous !== disabled) {
        tile.setAttribute("aria-disabled",disabled);
        tile.classList.toggle("rearmed",previous === "true" && usable);
      }
      tile.classList.toggle("followup",followup);
      tile.classList.toggle("active",moveId === follow);
      const shownRoutes = impactConfirm && key !== "charge_shot" ? (a.move.confirmedCancelRoutes ?? a.move.cancel_routes) : routes;
      tile.classList.toggle("can-cancel",!!shownRoutes && shownRoutes.includes(key) && usable &&
        (key !== "charge_shot" || full === 100));
    }
  }
  update(actor);
  return update;
}
