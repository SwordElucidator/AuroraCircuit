# 射击辨识度与命中判定 · 实机验收

实机采用 Chrome、Metal 与正式对战渲染器，1280 × 720，白帆海洋实习场（tidal_lock），起始间距 25 m。固定两人的起手位置和按键帧，保留游戏的追视镜头、碰撞、盾防、命中反馈与 HUD。下列图片均来自实时绘制的战斗帧。

[后续 16 人亮沙与天空同帧对照、空战擦边和四人分屏实测](../shot-expansion/README.md)

## 重点主射

[亮沙与天空的同帧前后对照](visibility.jpg)

| 武装 | 每发实体直径（m） | 站立 / 盾 / 横 Step 扣血 | 实机画面 |
|---|---:|---:|---|
| 希尔薇 | 0.240 | 72 / 0 / 0 | [命中／盾／躲](main/sylvie-comparison.jpg) · [飞行](main/sylvie-flight.jpg) · [事件](main/sylvie.json) |
| 希尔薇 · 满帆 | 0.110 | 82 / 0 / 0 | [命中／盾／躲](main/sylvie+sail-comparison.jpg) · [飞行](main/sylvie+sail-flight.jpg) · [事件](main/sylvie+sail.json) · 亮沙 [前](sand/before/sylvie+sail-farFlight.png)／[后](sand/sylvie+sail-farFlight.png) · 天空 [前](sky/before/sylvie+sail-farFlight.png)／[后](sky/sylvie+sail-farFlight.png) |
| 阿米娅 | 0.198 | 100 / 0 / 0 | [命中／盾／躲](main/ak_amiya-comparison.jpg) · [飞行](main/ak_amiya-flight.jpg) · [事件](main/ak_amiya.json) · 亮沙 [前](sand/before/ak_amiya-farFlight.png)／[后](sand/ak_amiya-farFlight.png) · 天空 [前](sky/before/ak_amiya-farFlight.png)／[后](sky/ak_amiya-farFlight.png) |
| 阿米娅 · 咏唱 | 0.198 | 100 / 0 / 0 | [命中／盾／躲](main/ak_amiya+chant-comparison.jpg) · [飞行](main/ak_amiya+chant-flight.jpg) · [事件](main/ak_amiya+chant.json) · 亮沙 [前](sand/before/ak_amiya+chant-farFlight.png)／[后](sand/ak_amiya+chant-farFlight.png) · 天空 [前](sky/before/ak_amiya+chant-farFlight.png)／[后](sky/ak_amiya+chant-farFlight.png) |
| 塞雷妮 | 0.211 | 68 / 0 / 0 | [命中／盾／躲](main/caster_a-comparison.jpg) · [飞行](main/caster_a-flight.jpg) · [事件](main/caster_a.json) · 亮沙 [前](sand/before/caster_a-farFlight.png)／[后](sand/caster_a-farFlight.png) · 天空 [前](sky/before/caster_a-farFlight.png)／[后](sky/caster_a-farFlight.png) |
| 莉莉 · 装甲 | 0.233 | 74 / 0 / 0 | [命中／盾／躲](main/mecha_s+armor-comparison.jpg) · [飞行](main/mecha_s+armor-flight.jpg) · [事件](main/mecha_s+armor.json) · 亮沙 [前](sand/before/mecha_s+armor-farFlight.png)／[后](sand/mecha_s+armor-farFlight.png) · 天空 [前](sky/before/mecha_s+armor-farFlight.png)／[后](sky/mecha_s+armor-farFlight.png) |
| 诺艾尔 | 0.248 | 70 / 0 / 0 | [命中／盾／躲](main/noel-comparison.jpg) · [飞行](main/noel-flight.jpg) · [事件](main/noel.json) · 亮沙 [前](sand/before/noel-farFlight.png)／[后](sand/noel-farFlight.png) · 天空 [前](sky/before/noel-farFlight.png)／[后](sky/noel-farFlight.png) |

希尔薇常态单发保持 0.240 m，满帆两发各为 0.110 m，各自留下有间隔的绿色航迹。术针使用深紫边，冰晶采用深蓝切面，诺艾尔的青色弹芯配深蓝边，装甲机炮的短橙色尾迹按每发出膛的位置绘制。弹头按世界尺寸投影，尾迹沿已经走过的路径从弹尾开始，远距保底宽度只作用于这段光迹。

七组主射均在命中帧打出短闪并收缩锁框，正面格挡出现盾面且锁框保持原大。莉莉六连射后续弹会重新瞄准，第一发后只横 Step 一次仍会损失 14 HP，等末发出膛横 Step 可以清空这轮伤害。[提前横 Step 原图](main/mecha_s+armor-early-step.jpg) · [两种输入时机](main/mecha_s+armor.json)

### 两种背景的对照测量

各版本共用同一份战斗与镜头代码，切换五个弹体美术模块。空中组将目标置于斜上方并继续正常物理，起始斜距仍为 25 m。每个背景各取一张约 42% 航程和一张约 78% 航程图，核对弹头坐标、帧号和实体直径完全相同。每次另截一张仅隐藏弹体的同机位底图。下表为后段一帧，围绕弹头取 77 × 116 原始像素，统计相对自身底图亮度差绝对值 ≥ 28/255 的像素数，亮度权重为 0.2126 R + 0.7152 G + 0.0722 B。该指标反映画面中的光迹对比度。[全部数据](contrast.json) · [无损取样，左旧右新，上实机下底图](contrast-samples/ak_amiya-sky-farFlight.png)

| 武装 | 亮沙 | 天空 |
|---|---:|---:|
| ak_amiya | 22 → 55 | 13 → 135 |
| ak_amiya+chant | 21 → 204 | 15 → 281 |
| caster_a | 21 → 112 | 4 → 254 |
| sylvie+sail | 23 → 72 | 3 → 126 |
| mecha_s+armor | 84 → 247 | 50 → 312 |
| noel | 22 → 51 | 1 → 60 |

EXVS2 全装甲 ZZ 的双射实机和《星之翼》的官方对战画面用于观察并行光迹、亮芯和深色外缘。在本项目中，米制宽度来自本地实体与实战接触测量。[全装甲 ZZ 实机对照](https://www.dragonicfighter.net/entry/2019/12/20/084417) · [《星之翼》官方实机画面](https://store.steampowered.com/app/2764370/?l=schinese)

## CS、副射与特射

覆盖 16 人的 75 个指令及分支，其中 53 项各有站立、盾防、横 Step 三场，22 项在 25 米记录近身、守势、形态或布置动作的发动。CS 通过长按主射 62 帧后松开发射。满帆、装甲和战术咏唱均以游戏指令进入。统计范围为各条记录的观测帧数，逐发事件同时保留。[75 项逐项数据与原图](skills/README.md)

| 角色 | 指令及分支 | 25 米对照 |
|---|---:|---|
| 希尔薇（sylvie） | 7 | [逐招对照图](sheets/sylvie.jpg) · [原图和事件](skills/README.md#sylvie) |
| 阿米娅（ak_amiya） | 7 | [逐招对照图](sheets/ak_amiya.jpg) · [原图和事件](skills/README.md#ak_amiya) |
| 塞雷妮（caster_a） | 6 | [逐招对照图](sheets/caster_a.jpg) · [原图和事件](skills/README.md#caster_a) |
| 莉莉（mecha_s） | 7 | [逐招对照图](sheets/mecha_s.jpg) · [原图和事件](skills/README.md#mecha_s) |
| 埃莉诺（eleanor） | 4 | [逐招对照图](sheets/eleanor.jpg) · [原图和事件](skills/README.md#eleanor) |
| 凛（rin） | 3 | [逐招对照图](sheets/rin.jpg) · [原图和事件](skills/README.md#rin) |
| 由良（yura） | 4 | [逐招对照图](sheets/yura.jpg) · [原图和事件](skills/README.md#yura) |
| 雪代（pyro_f） | 5 | [逐招对照图](sheets/pyro_f.jpg) · [原图和事件](skills/README.md#pyro_f) |
| 星律（melody） | 3 | [逐招对照图](sheets/melody.jpg) · [原图和事件](skills/README.md#melody) |
| 诺艾尔（noel） | 3 | [逐招对照图](sheets/noel.jpg) · [原图和事件](skills/README.md#noel) |
| 沃尔塔（dual_k） | 5 | [逐招对照图](sheets/dual_k.jpg) · [原图和事件](skills/README.md#dual_k) |
| 却月（polearm_z） | 6 | [逐招对照图](sheets/polearm_z.jpg) · [原图和事件](skills/README.md#polearm_z) |
| 玛瑞尔（knight_x） | 5 | [逐招对照图](sheets/knight_x.jpg) · [原图和事件](skills/README.md#knight_x) |
| 铃音（suzune） | 3 | [逐招对照图](sheets/suzune.jpg) · [原图和事件](skills/README.md#suzune) |
| 衡司（meridian） | 3 | [逐招对照图](sheets/meridian.jpg) · [原图和事件](skills/README.md#meridian) |
| 大肥鱼（chloe） | 4 | [逐招对照图](sheets/chloe.jpg) · [原图和事件](skills/README.md#chloe) |

细光束原来使用目标中心加 0.48 m 的容差。现在射线对半径 0.32 m 的角色胶囊判定，弹头以平端截断，莉莉和衡司的束口按模型实际锥度展开。大肥鱼的细束使用 0.083 m 半径。近远端、端面以及边界内外 2 mm 均有回归。宽刃保留截面，双轨、导弹、投掷物和浮游炮分别保留自己的光迹。衡司重力井发动时一处未定义的特效变量也已修复。

单次横 Step 的结果依招式而定。诺艾尔 VSBR 有穿盾属性，站立和举盾都损失 158 HP，横 Step 为 0。阿米娅多发特射横 Step 后仍损失 120 HP。浮游炮、延时场地和持续照射也可能在第一段躲过后继续生效。

### 25 米超出有效距离的招式

以下四项在 25 米三场伤害均为零。拉近后重新走完整个输入和接触流程。

| 指令 | 复验距离 | 站立 / 盾 / 横 Step 扣血 | 实机证据 |
|---|---:|---:|---|
| 沃尔塔 · 常态 横特射 | 14 m | 106 / 0 / 0 | [站立](in-range/dual_k--base--special_shot.branch-still.jpg) · [盾](in-range/dual_k--base--special_shot.branch-shield.jpg) · [躲](in-range/dual_k--base--special_shot.branch-step.jpg) · [事件](in-range/dual_k--base--special_shot.branch.json) |
| 沃尔塔 · 常态 后副射 | 14 m | 199 / 0 / 0 | [站立](in-range/dual_k--base--sub_shot.branch-still.jpg) · [盾](in-range/dual_k--base--sub_shot.branch-shield.jpg) · [躲](in-range/dual_k--base--sub_shot.branch-step.jpg) · [事件](in-range/dual_k--base--sub_shot.branch.json) |
| 沃尔塔 · 常态 副射 | 14 m | 174 / 0 / 0 | [站立](in-range/dual_k--base--sub_shot-still.jpg) · [盾](in-range/dual_k--base--sub_shot-shield.jpg) · [躲](in-range/dual_k--base--sub_shot-step.jpg) · [事件](in-range/dual_k--base--sub_shot.json) |
| 衡司 · 常态 特射 | 18 m | 128 / 128 / 128 | [站立](in-range/meridian--base--special_shot-still.jpg) · [盾](in-range/meridian--base--special_shot-shield.jpg) · [躲](in-range/meridian--base--special_shot-step.jpg) · [事件](in-range/meridian--base--special_shot.json) |

## 阿米娅咏唱 WebGL 1282

历史版本在开战预载时已经尝试绑定失效程序。首次故障程序编号 23，上一有效程序为 18，活动纹理单元为 0 且已有二维纹理绑定，程序尚未回收。变体带有 FIGHTER_ATLAS、ATELIER_FACE 和 FIGHTER_DETAIL=2。顶点着色器编译成功，片元着色器的颈部上色与轮廓段在同一作用域各声明了一次 `float flesh`（最终 GLSL 第 1223 与 1265 行）。片元编译失败，程序链接状态为假。真实调用栈从 `View.renderSeat → renderObjects → renderObject → renderBufferDirect → setProgram → WebGLState.useProgram` 进入原生 `useProgram`，立即产生 1282。咏唱和出弹发生在此后。[原始调用栈、编译日志与绑定状态](historical-replay.json) · [可重放的故障输入](historical-shader-inputs.json)

将公共轮廓代码包进独立 GLSL 作用域后，保留旧着色器其他代码即可咏唱并命中。独立负例恢复重复声明并只启用预载保护，加载界面在 77% 显示编译诊断和重试按钮，提交失效程序次数为零。运行时保护等待异步编译完成并检查 LINK_STATUS 后才反射 uniforms。[单独验证作用域修复](historical-scoped.json) · [只启用预载保护](historical-guard.json)

WebGL 1 与 2 分别连续重开 6 局，每局均经历咏唱、发射和命中。两组 getError、错误程序绑定和着色器错误日志均为空。[WebGL 1 六局](chant-webgl1.json) · [WebGL 2 六局](chant-webgl2.json)

## 回归与离线包

弹体、盾防、战斗反馈与渲染专项 148/148 通过。共享工作区最新全量跑了 1055 项，1054 项通过。唯一失败是阿米娅近身格斗说明“左掌格开后，可点按格斗两次接右掌与术震。”缺少翻译条目。[回归计数与失败用例](regression.json)

通过 file:// 打开仓库根目录的单文件，Chrome 网络设为离线，从菜单选入本地双人对战。P1 阿米娅发动战术咏唱并发射术针，武装栏从 6 发降至 5 发。浏览器成功的 HTTP 响应、WebGL 报错与运行时异常均为零。文件 SHA-256 和字节数记录在离线验收 JSON 中。[离线实机](offline-fight.jpg) · [校验记录](offline.json)

在仓库根目录以 `PORT=4174 npm start` 启动游戏后，可复验以下路径。

```sh
node scripts/stress-chant-webgl.mjs
SHOT_HISTORICAL=1 SHOT_OUTPUT=/tmp/chant-replay node scripts/stress-chant-webgl.mjs
SHOT_HISTORICAL=1 SHOT_GUARD=1 SHOT_OUTPUT=/tmp/chant-replay node scripts/stress-chant-webgl.mjs
SHOT_HISTORICAL=1 SHOT_SCOPED=1 SHOT_OUTPUT=/tmp/chant-replay node scripts/stress-chant-webgl.mjs
node scripts/capture-main-shots.mjs sylvie+sail ak_amiya
SHOT_BACKGROUND=sky SHOT_OUTPUT=/tmp/shot-sky node scripts/capture-main-shots.mjs noel
node scripts/capture-shot-loadouts.mjs sylvie ak_amiya
node scripts/verify-offline-shots.mjs
```
