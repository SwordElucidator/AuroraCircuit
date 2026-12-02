# 主射实机验收

本地 Chrome 运行正式游戏入口、潮汐闸战场和默认背后追视镜头。每一行都用相同站位重新开局三次，分别让目标站立、举盾和横 Step。原图为 1280 × 720，包含双方血条、锁框和完整战斗画面。表中的伤害取自目标在第 155 个游戏帧的实际扣血。

希尔薇普通主射采用直径 0.24 m 的胶囊形弹芯，外圈和亮面都画在这层实体内。强光背景下靠内侧深绿边辨形，远处通过材质过滤保留中心亮度。命中接触点闪 7 帧，射手自己的锁框在 9 帧内恢复原大。格挡显示青色盾面，擦空时能看到弹头越过目标。

[希尔薇 8.5 秒慢放](sylvie-chase.mp4) · [三种结果同屏对照](sylvie-comparison.jpg) · [38 米红锁边缘的飞行原图](38m/sylvie-flight.jpg)

## 逐角色原图

宽度取飞行中的弹体直径或异形弹体横截面的包络直径。刀波、月爪和音符按模型截面判定，表中宽度仅描述外形跨度。每行依次给出站立、举盾、横 Step 三局的扣血。

| 批次 | 角色 | 主射 | 距离 | 宽度 | 中 / 挡 / 空 | 原始游戏画面 |
|---|---|---|---:|---:|---|---|
| 1 | 希尔薇 | 单管脉冲枪 | 25 m | 0.240 m | 72 / 0 / 0 | [飞行](sylvie-flight.jpg) · [命中](sylvie-hit.jpg) · [格挡](sylvie-guard.jpg) · [横 Step](sylvie-step.jpg) · [逐帧记录](sylvie.json) |
| 2 | 埃莉诺 | 持续照射 | 25 m | 1.220 m | 145 / 0 / 0 | [飞行](eleanor-flight.jpg) · [命中](eleanor-hit.jpg) · [格挡](eleanor-guard.jpg) · [横 Step](eleanor-step.jpg) · [逐帧记录](eleanor.json) |
| 2 | 阿米娅 | 术针 | 25 m | 0.198 m | 100 / 0 / 0 | [飞行](ak_amiya-flight.jpg) · [命中](ak_amiya-hit.jpg) · [格挡](ak_amiya-guard.jpg) · [横 Step](ak_amiya-step.jpg) · [逐帧记录](ak_amiya.json) |
| 3 | 凛 | 横向刀波 | 17 m | 1.628 m | 70 / 0 / 0 | [飞行](rin-flight.jpg) · [命中](rin-hit.jpg) · [格挡](rin-guard.jpg) · [横 Step](rin-step.jpg) · [逐帧记录](rin.json) |
| 3 | 由良 | 月爪 | 25 m | 1.064 m | 65 / 0 / 0 | [飞行](yura-flight.jpg) · [命中](yura-hit.jpg) · [格挡](yura-guard.jpg) · [横 Step](yura-step.jpg) · [逐帧记录](yura.json) |
| 4 | 塞雷妮 | 冰晶 | 25 m | 0.211 m | 68 / 0 / 0 | [飞行](caster_a-flight.jpg) · [命中](caster_a-hit.jpg) · [格挡](caster_a-guard.jpg) · [横 Step](caster_a-step.jpg) · [逐帧记录](caster_a.json) |
| 4 | 雪代 | 霜刃 | 25 m | 0.278 m | 73 / 0 / 0 | [飞行](pyro_f-flight.jpg) · [命中](pyro_f-hit.jpg) · [格挡](pyro_f-guard.jpg) · [横 Step](pyro_f-step.jpg) · [逐帧记录](pyro_f.json) |
| 5 | 星律 | 指尖脉冲 | 25 m | 0.248 m | 70 / 0 / 0 | [飞行](melody-flight.jpg) · [命中](melody-hit.jpg) · [格挡](melody-guard.jpg) · [横 Step](melody-step.jpg) · [逐帧记录](melody.json) |
| 5 | 诺艾尔 | 步枪 | 25 m | 0.248 m | 70 / 0 / 0 | [飞行](noel-flight.jpg) · [命中](noel-hit.jpg) · [格挡](noel-guard.jpg) · [横 Step](noel-step.jpg) · [逐帧记录](noel.json) |
| 6 | 沃尔塔 | 雷刃 | 25 m | 0.262 m | 70 / 0 / 0 | [飞行](dual_k-flight.jpg) · [命中](dual_k-hit.jpg) · [格挡](dual_k-guard.jpg) · [横 Step](dual_k-step.jpg) · [逐帧记录](dual_k.json) |
| 6 | 却月 | 龙枪 | 25 m | 0.458 m | 75 / 0 / 0 | [飞行](polearm_z-flight.jpg) · [命中](polearm_z-hit.jpg) · [格挡](polearm_z-guard.jpg) · [横 Step](polearm_z-step.jpg) · [逐帧记录](polearm_z.json) |
| 7 | 玛瑞尔 | 圣剑弹 | 25 m | 0.347 m | 75 / 0 / 0 | [飞行](knight_x-flight.jpg) · [命中](knight_x-hit.jpg) · [格挡](knight_x-guard.jpg) · [横 Step](knight_x-step.jpg) · [逐帧记录](knight_x.json) |
| 7 | 莉莉 | 蔷薇弹 | 25 m | 0.422 m | 67 / 0 / 0 | [飞行](mecha_s-flight.jpg) · [命中](mecha_s-hit.jpg) · [格挡](mecha_s-guard.jpg) · [横 Step](mecha_s-step.jpg) · [逐帧记录](mecha_s.json) |
| 8 | 铃音 | 音符 | 25 m | 0.930 m | 68 / 0 / 0 | [飞行](suzune-flight.jpg) · [命中](suzune-hit.jpg) · [格挡](suzune-guard.jpg) · [横 Step](suzune-step.jpg) · [逐帧记录](suzune.json) |
| 8 | 衡司 | 引力球 | 25 m | 0.680 m | 70 / 0 / 0 | [飞行](meridian-flight.jpg) · [命中](meridian-hit.jpg) · [格挡](meridian-guard.jpg) · [横 Step](meridian-step.jpg) · [逐帧记录](meridian.json) |
| 9 | 大肥鱼 | 分离部件 | 25 m | 0.317 m | 140 / 0 / 0 | [飞行](chloe-flight.jpg) · [命中](chloe-hit.jpg) · [格挡](chloe-guard.jpg) · [横 Step](chloe-step.jpg) · [逐帧记录](chloe.json) |
| 10 | 希尔薇 · 满帆 | 双管脉冲枪 | 25 m | 0.110 m | 82 / 0 / 0 | [飞行](sylvie+sail-flight.jpg) · [命中](sylvie+sail-hit.jpg) · [格挡](sylvie+sail-guard.jpg) · [横 Step](sylvie+sail-step.jpg) · [逐帧记录](sylvie+sail.json) |
| 10 | 阿米娅 · 咏唱 | 高速术针 | 25 m | 0.198 m | 100 / 0 / 0 | [飞行](ak_amiya+chant-flight.jpg) · [命中](ak_amiya+chant-hit.jpg) · [格挡](ak_amiya+chant-guard.jpg) · [横 Step](ak_amiya+chant-step.jpg) · [逐帧记录](ak_amiya+chant.json) |
| 11 | 莉莉 · 装甲 | 六连机炮 | 25 m | 0.233 m | 74 / 0 / 0 | [飞行](mecha_s+armor-flight.jpg) · [命中](mecha_s+armor-hit.jpg) · [格挡](mecha_s+armor-guard.jpg) · [横 Step](mecha_s+armor-step.jpg) · [逐帧记录](mecha_s+armor.json) |
| 远距 | 希尔薇 · 远距 | 单管脉冲枪 | 38 m | 0.240 m | 72 / 0 / 0 | [飞行](38m/sylvie-flight.jpg) · [命中](38m/sylvie-hit.jpg) · [格挡](38m/sylvie-guard.jpg) · [横 Step](38m/sylvie-step.jpg) · [逐帧记录](38m/sylvie.json) |

## 验收条件

- 希尔薇普通弹与目标各自的半径为 0.12 m 和 0.32 m。以弹道与目标躯干轴线的横向间距做边界回归，左右各测一次，0.439 m 命中、0.441 m 擦空。满帆双射每发直径约 0.110 m。
- 基础主射均在系统报告出弹后的下一次游戏输入横 Step，仅输入一帧方向。凛的普通刀波射程为 20 m，验收站位取红锁内的 17 m。
- 莉莉装甲六连射在每次出弹时瞄准。第一发在第 11 帧出膛，第 12 帧横 Step，后续弹在第 64 帧打出 14 点伤害。表中零伤害一局是在第六发出膛后的第 25 帧横 Step，随后恢复中立。[提前横 Step 的实机画面](mecha_s+armor-early-step.jpg) · [两种时机的事件记录](mecha_s+armor.json)
- 命中帧必须同时记录扣血、接触短闪和锁框收缩。盾防必须出现格挡事件与盾面提示，横 Step 必须出现移动事件。后两局均要求零扣血、没有命中事件、锁框原大，所有取证帧检查 WebGL 错误。

## 实机复验

本轮全量回归通过 1041 项。弹体截面、实战接触、盾防、连射节奏、命中演出和队友同时开火的专项回归另跑 136 项，全部通过。生产构建在独立目录完成。共享工作区迭代期间，阿米娅咏唱曾触发 WebGL 1282。随后单角色复验、再与莉莉装甲连续复验均通过，归档的全部取证帧错误码均为 0。后续已重放定位到角色片元着色器重复声明，修复、保护断言及跨 WebGL 版本的压测见[第二轮实机验收](../shot-calibration/README.md)。

在仓库根目录运行以下命令。第一行启动本地游戏服务，第二行在另一终端复验一批角色。可用 `SHOT_OUTPUT` 指定输出目录，用 `SHOT_RANGE` 指定距离，用 `SHOT_FILM_DIR` 逐帧录下三局。

```sh
PORT=4174 npm start
node scripts/capture-main-shots.mjs sylvie
node scripts/capture-main-shots.mjs eleanor ak_amiya
node scripts/capture-main-shots.mjs mecha_s+armor
```

## 画面参考

EXVS2 的公开实机对照用于比较不同机体主射加粗后的观感，《星之翼》的官方画面用于比较复杂背景里的亮面、色边与轨迹。本项目的 0.24 m 来自本地模型和碰撞验收。[EXVS2 阿特拉斯主射调整与实机对照](https://www.dragonicfighter.net/entry/2019/08/10/111612) · [《星之翼》官方实机画面](https://store.steampowered.com/app/2764370/?l=schinese)
