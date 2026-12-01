// Edit release notes here. formatAnnouncementMarkdown() produces the repository changelog.
export const ANNOUNCEMENTS = [
  {
    id: "2026-12-01-bilibili-mechanics", version: "2026.12.01", date: "2026-12-01",
    title: "B 站玩家建议专项机制更新",
    summary: "这次围绕 B 站玩家的建议，调整了出招预警、机动和掩体。远处看见炮口亮起，可以再决定怎么躲。近处看见对手推进熄火，也可以留一枪抓落地。",
    sections: [
      { category: "战斗公允与可读性", items: [
        ["见光再躲", "持续照射从炮口一路向前延伸。距离够远时，看见瞄线或炮口出光，可以横向垫步（Step）、正面举盾，或及时横向冲刺（BD）避开光束。"],
        ["看得清弹身，也看得清擦肩", "去掉了弹体外的半透明大圆球。光针、飞剑、音符、火箭和星珠都恢复了各自的轮廓，弹芯与刃缘也更醒目。弹身从肩旁掠过就能躲开，针尖碰到墙面就会停下。"],
        ["狙击先瞄，弹幕留缝", "多把高速狙击会在抬手时亮出瞄线，开火前锁定方向，随后沿直线飞行。看准瞄线横移就有机会脱身。部分密集弹幕和流弹也降低了弹速或追踪能力，给防守方留出反应时间。"],
        ["阿米娅的术针", "常规术针第一发命中会打出重硬直，连续命中第二发才会击倒。开启战术咏唱后，术针仍能一发击倒对手，开火前会先出现一道亮青色瞄线。"],
        ["看清大剑起手与受击动作", "大肥鱼的「地平线」留出了更长的起手时间。全息光刃举过头顶是纵劈，拉向身侧是横劈，远处也能看清。擦过时对手会继续移动。轻射命中会让上身一颤，重击会让身体大幅后仰，击倒时能看见整个人失衡倒下。"],
        ["起身黄锁保护", "自然起身后的黄锁保护延长到 1.2 秒（72 帧）。走位、跳跃、Step、BD、惯性跳、举盾和普通觉醒都能保留保护。主射、蓄力攻击、格斗、武装或觉醒技一旦出手，保护立即解除。"],
      ]},
      { category: "机动手感与立回", items: [
        ["短步收脚，点冲控距", "短 Step 收脚更干脆。地面点按 BD 时离地更低，松手后滑得更短，贴身交锋更容易停在想要的距离。长按 BD 仍可全速巡航，移动三连射、BD 接惯性跳和横 Step 避刀的节奏也保留了下来。"],
        ["看余气，留枪抓落地", "星律、诺艾尔和希尔薇的步枪更能追上慢走的对手，及时横 Step 或横 BD 仍能甩开来弹。过热时推进焰会熄灭，留下余烬和停机声。余气越少，落地时蹲得越深，重落地还会扬起一圈尘土，可以据此把第二枪留到对手落地。"],
      ]},
      { category: "地图、镜头与可破坏掩体", items: [
        ["中场留出交手的空间", "参照 EXVS 的对战节奏，九张地图都移走了一批矮台和短墙。每张场内只留八到十座建筑，更容易看清对面的起手，也有空间横向冲刺。擦着楼角追击时可以顺势滑过去。"],
        ["绕柱时镜头提前让墙", "贴楼转向时，镜头会在墙挡住视线前向肩侧移开，绕柱近战时也更容易同时看清自己和锁定的对手。"],
        ["认准琥珀裂纹，拆楼开路", "九张图里，大部分建筑的两面都有琥珀色裂纹。轻屏障挨三发星律主射就会碎，厚实的站房能多挡几枪。集火打塌后，人和子弹都能从缺口穿过。每张图有两座地标大楼可以一直借来挡枪，天桥也会保留。到了新回合，打塌的建筑会全部复原。"],
      ]},
      { category: "操作与流畅体验", items: [
        ["经典组合键", "A 是主射，B 是格斗，C 是跳跃。同时按 A+B 出副射，A+C 出特射，B+C 出特格，A+B+C 发动觉醒或觉醒技。按住 A 蓄力时也能单独按 B+C 出特格，松开 A 仍能释放蓄力射击。组合键默认开启，支持键盘、手柄和触屏，可在设置中开关或查看招式指引。"],
        ["单人对局更流畅", "设置中新增「流畅画质」。单人 1v1 中，开局第一次放出光束、弹幕时的卡顿有所缓解，特效密集时画面也会自动调整，让连续交手更流畅。"],
      ]},
    ],
  },
  {
    id: "2026-11-30-amiya-mobility", version: "2026.11.30", date: "2026-11-30",
    title: "阿米娅联动参战与机动手感初调",
    summary: "《明日方舟》同人联动登场。现在可以操纵阿米娅，飞入切尔诺伯格的断层街区。",
    sections: [
      { category: "联动角色与新舞台", items: [
        ["阿米娅与影霄", "阿米娅加入可选阵容。她拔剑时的神态更清晰，影霄出鞘时能看见火光沿着刃口燃起。"],
        ["切尔诺伯格 · 断层街区", "新地图加入舞台选择，可以在切尔诺伯格的街区展开空战。"],
      ]},
      { category: "机动与首页", items: [
        ["Step 接助推", "调整了垫步接助推的节奏，侧移后接着冲刺更顺手。"],
        ["实机海报焕新", "首页换上了四张取自实战画面的新海报。"],
      ]},
    ],
  },
  {
    id: "2026-11-29-initial-release", version: "2026.11.29", date: "2026-11-29",
    title: "《极光回路》首发上线",
    summary: "高速空战对决开场。可以先与人机练招，也可以和朋友同屏交手，或在线寻找对手。",
    sections: [
      { category: "对战方式", items: [
        ["单人、分屏与线上对战", "单人可选 1v1 或 2v2 人机对战，本地支持 2–4 人分屏，线上可按胜率匹配对手。游戏界面支持中文、英语、日语和韩语。"],
      ]},
      { category: "角色、舞台与音乐", items: [
        ["首发阵容", "首发收录 15 名原创角色、8 张风格各异的立体对战地图，以及可在 BGM 库中收听的游戏原声。"],
        ["自制角色与地图", "可以制作自己的角色包和地图包，也可以导入其他玩家分享的作品，带上新角色或选一张新地图开战。"],
      ]},
    ],
  },
];

export const LATEST_ANNOUNCEMENT = ANNOUNCEMENTS[0];
export const LATEST_ANNOUNCEMENT_ID = LATEST_ANNOUNCEMENT.id;
export const SEEN_ANNOUNCEMENT_KEY = "aurora-circuit.seen-announcement.v1";

export function readSeenAnnouncement(storage) {
  try {
    return storage?.getItem(SEEN_ANNOUNCEMENT_KEY) ?? null;
  } catch { return null; }
}

export function hasUnreadAnnouncement(storage, latestId = LATEST_ANNOUNCEMENT_ID) {
  return readSeenAnnouncement(storage) !== latestId;
}

export function shouldAutoOpenAnnouncement({storage, latestId = LATEST_ANNOUNCEMENT_ID, inviteRoom = false} = {}) {
  return !inviteRoom && hasUnreadAnnouncement(storage, latestId);
}

export function markAnnouncementSeen(storage, latestId = LATEST_ANNOUNCEMENT_ID) {
  try {
    storage?.setItem(SEEN_ANNOUNCEMENT_KEY, latestId);
  } catch { /* The menu keeps the acknowledgement for this session. */ }
}

export function formatAnnouncementMarkdown() {
  const lines = ["# 《极光回路》更新日志"];
  for (const release of ANNOUNCEMENTS) {
    lines.push("", `## ${release.version} · ${release.title}`, "", `<!-- id: ${release.id} -->`, "", release.summary);
    for (const {category, items} of release.sections) {
      lines.push("", "### " + category, "");
      for (const [label, detail] of items) lines.push(`- **${label}**　${detail}`);
    }
  }
  return lines.join("\n") + "\n";
}
