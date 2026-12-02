# 弹道辨识度 · 亮沙、空战与分屏验收

本轮四分屏 GPU 优化、同机位画质复核及最新运行记录见[分屏专项报告](gpu-optimization/README.md)。下文保留初次扩展的验收数据。

本轮覆盖剩余 11 人的基础主射，以及 27 个技能或部件的飞行表现。按 4 人一批拍摄，沿用游戏追视镜头和 HUD。所有 38 项均从 25 m 开局，沙地和空中各有一组严格对帧的全幅图。

[六项重点对照](focus.jpg) · [38 项逐行看图](samples.md) · [逐帧坐标、实体直径与像素数](contrast.json) · [上一轮 75 项指令与派生](../shot-calibration/skills/README.md)

| 批次 | 角色 | 对照组数 | 亮沙像素中位增幅 | 天空组像素中位增幅 |
|---|---|---:|---:|---:|
| [第 1 批](batch-1.jpg) | sylvie、chloe、caster_a、mecha_s | 22 | +63% | +87% |
| [第 2 批](batch-2.jpg) | melody、rin、yura、pyro_f | 18 | +143% | +238% |
| [第 3 批](batch-3.jpg) | dual_k、polearm_z、knight_x、suzune | 18 | +103% | +158% |
| [第 4 批](batch-4.jpg) | meridian、eleanor、noel、ak_amiya | 18 | +13% | +48% |

两版使用相同的战斗代码、角色位置、朝向、技能输入和拍摄帧。潮汐闸的画面保留海岸、山脊、准星和障碍物。天空组将战斗朝向转到两座远岛之间，弹道置于海天方向。每个版本另拍一张仅隐藏武装模型及其附属尾迹的底图，场景、HUD 和既有的事件轨迹保留，以记录的弹道像素为锚，横向各取 80 px，向上取 72 px、向下取 88 px，在这 161 × 161 个原生像素内逐点比较亮度。亮度采用 0.2126 R + 0.7152 G + 0.0722 B，差值绝对值达到 28/255 就计入。多弹齐射和拘束阵会计入框内的多条航迹。张数、比例与光迹统计均以 1280 × 720 实机采样为准。

刀波保留刃形，满帆七发分别保留各自的弹道。导弹和投掷物采用暖色或冷色的弹尾，衡司的球体与五段尾迹共享一次绘制。尾迹从弹体经过的位置向后采样。拘束线的深边与亮芯在原有管壁上着色，使用战斗系统的 0.083 m 半径。

| 重点武装 | 直径 m | 亮沙 | 天空组 |
|---|---:|---:|---:|
| harmonica | 0.122 | 192 → 382 | 251 → 427 |
| bindArray | 0.166 | 1102 → 2424 | 487 → 1229 |
| satellites | 0.347 | 362 → 757 | 81 → 122 |
| frostOrbit | 0.147 | 381 → 448 | 357 → 460 |
| guardSnipe | 0.208 | 186 → 383 | 99 → 255 |
| microMissileArc | 0.296 | 175 → 285 | 239 → 569 |

## 命中、格挡与横 Step

11 人主射均以同一招验证站立、正面盾和及时横 Step。凛的主射在 25 m 拍飞行，在 17 m 验接触，另外 10 人均在 25 m 验接触。数值为整次出招结束后的实际扣血。

| 主射 | 站立／盾／Step | 实机截帧 |
|---|---:|---|
| [chloe](contacts/main/chloe.json) | 140／0／0 | [中](contacts/main/chloe-hit.jpg) · [挡](contacts/main/chloe-guard.jpg) · [空](contacts/main/chloe-step.jpg) |
| [dual_k](contacts/main/dual_k.json) | 70／0／0 | [中](contacts/main/dual_k-hit.jpg) · [挡](contacts/main/dual_k-guard.jpg) · [空](contacts/main/dual_k-step.jpg) |
| [eleanor](contacts/main/eleanor.json) | 145／0／0 | [中](contacts/main/eleanor-hit.jpg) · [挡](contacts/main/eleanor-guard.jpg) · [空](contacts/main/eleanor-step.jpg) |
| [knight_x](contacts/main/knight_x.json) | 75／0／0 | [中](contacts/main/knight_x-hit.jpg) · [挡](contacts/main/knight_x-guard.jpg) · [空](contacts/main/knight_x-step.jpg) |
| [melody](contacts/main/melody.json) | 70／0／0 | [中](contacts/main/melody-hit.jpg) · [挡](contacts/main/melody-guard.jpg) · [空](contacts/main/melody-step.jpg) |
| [meridian](contacts/main/meridian.json) | 70／0／0 | [中](contacts/main/meridian-hit.jpg) · [挡](contacts/main/meridian-guard.jpg) · [空](contacts/main/meridian-step.jpg) |
| [polearm_z](contacts/main/polearm_z.json) | 75／0／0 | [中](contacts/main/polearm_z-hit.jpg) · [挡](contacts/main/polearm_z-guard.jpg) · [空](contacts/main/polearm_z-step.jpg) |
| [pyro_f](contacts/main/pyro_f.json) | 73／0／0 | [中](contacts/main/pyro_f-hit.jpg) · [挡](contacts/main/pyro_f-guard.jpg) · [空](contacts/main/pyro_f-step.jpg) |
| [rin](contacts/main/rin.json) | 70／0／0 | [中](contacts/main/rin-hit.jpg) · [挡](contacts/main/rin-guard.jpg) · [空](contacts/main/rin-step.jpg) |
| [suzune](contacts/main/suzune.json) | 68／0／0 | [中](contacts/main/suzune-hit.jpg) · [挡](contacts/main/suzune-guard.jpg) · [空](contacts/main/suzune-step.jpg) |
| [yura](contacts/main/yura.json) | 65／0／0 | [中](contacts/main/yura-hit.jpg) · [挡](contacts/main/yura-guard.jpg) · [空](contacts/main/yura-step.jpg) |

| 技能与距离 | 站立／盾／一次横 Step |
|---|---:|
| [frostOrbit · 25 m](contacts/skills/caster_a--base--sub_shot.extra0.json) | 156／108／145 |
| [bindArray · 25 m](contacts/skills/chloe--base--charge_shot.json) | 120／0／0 |
| [satellites · 25 m](contacts/skills/chloe--base--special_shot.json) | 195／140／0 |
| [orbitBlades · 25 m](contacts/skills/dual_k--base--sub_shot.branch.json) | 0／0／0 |
| [microMissileArc · 25 m](contacts/skills/mecha_s--armor--charge_shot.branch.json) | 130／0／0 |
| [fullSpectrum · 25 m](contacts/skills/melody--base--special_shot.json) | 206／0／0 |
| [guardSnipe · 25 m](contacts/skills/polearm_z--base--sub_shot.followup.json) | 110／0／0 |
| [harmonica · 25 m](contacts/skills/sylvie--sail--special_shot.json) | 76／0／0 |
| [crossCrescent · 14 m](contacts/14m/dual_k--base--special_shot.branch.json) | 106／0／0 |
| [twin_blade_katana · 14 m](contacts/14m/dual_k--base--sub_shot.json) · [飞行](contacts/14m/dual_k--base--sub_shot-flight.jpg) · [命中](contacts/14m/dual_k--base--sub_shot-still.jpg) · [盾防](contacts/14m/dual_k--base--sub_shot-shield.jpg) · [横 Step](contacts/14m/dual_k--base--sub_shot-step.jpg) | 174／0／0 |
| [orbitBlades · 14 m](contacts/14m/dual_k--base--sub_shot.branch.json) | 199／0／0 |
| [meridianRecoil · 18 m](contacts/18m/meridian--base--special_shot.json) | 128／128／128 |

冰晶和浮游炮在出手后继续行动，一次横 Step 的结果取决于后段追击。横特射 crossCrescent 在 14 m 命中，meridianRecoil 在 18 m 以范围效果同时覆盖三种输入。原 25 m 表已标出距离差异。[原 25 m 技能表](../shot-calibration/skills/README.md)

环绕冰晶另跑完整五轮发射，在第 31、75、119、163、207 帧交替横 Step。实际发射 20 发，观察至第 400 帧，累计 0 伤，场上剩余武装 0。[五波逐帧记录](contacts/orbit-dodge/caster_a--base--sub_shot.extra0.json) · [最后一帧](contacts/orbit-dodge/caster_a--base--sub_shot.extra0-end.jpg)

## 大俯仰角与横向 BD

使用希尔薇 0.240 m 主射，逐帧重放从按键出手到接触。擦边量按弹体扫过的线段与受击胶囊表面的最小间隙计算。命中同时核对扣血、接触闪、闪光投影和锁框大小。

| 镜头 | 出膛俯仰 | 命中 | 擦空的最小间隔 | 擦空反馈 |
|---|---:|---|---:|---|
| 高打低 | -46.14° | [扣 72 HP，接触闪，锁框 76%](air/down-hit.jpg) | 4.75 mm | [0 伤，无闪，锁框 100%](air/down-graze.jpg) |
| 低打高 | +46.36° | [扣 72 HP，接触闪，锁框 76%](air/up-hit.jpg) | 22.92 mm | [0 伤，无闪，锁框 100%](air/up-graze.jpg) |
| 横向 BD | +0.73° | [扣 72 HP，接触闪，锁框 76%](air/bd-hit.jpg) | 12.01 mm | [0 伤，无闪，锁框 100%](air/bd-graze.jpg) |

上述接触样本起始斜距 24–27 m。连续横向 BD 另从第 1 帧开始，100 帧观察内最近间距 3.265 m，0 伤。[连续 BD 原图](air/bd-clean.jpg) · [三组合图](air/comparison.jpg) · [世界坐标与 HUD 事件](air/results.json)

补测持续横向 BD 从第 1 帧按住推进，在弹道前转向。命中时已连续 BD 70 帧，命中前一帧横向速度 4.08 m/s，扣 72 HP，接触闪与 76% 锁框同帧出现。另一场连续 BD 68 帧后擦过 0.35 mm，零伤、无闪、锁框 100%。[穿越命中](air/bd-cross-hit.jpg) · [穿越擦空](air/bd-cross-graze.jpg)

## 四人分屏 GPU

Chrome WebGL2 使用 Apple M5 的 ANGLE Metal 后端。在潮汐闸启用四个本地玩家，各自有追视镜头。测量整个绘制阶段的原生 EXT_disjoint_timer_query_webgl2 耗时，剔除预热，检查计时器状态和 GL 错误。加载、模拟、CSS 合成与显示器刷新等待不计入该数值。每一档各跑五对，前后顺序交替，每版 905 个渲染帧；逐帧校验在场弹数，各类武装累计出现次数也须相等。

齐射组使用满帆希尔薇、大肥鱼、塞雷妮和装甲莉莉，同时在场武装最高 27 件。混合组使用衡司、由良、却月和铃音，同时在场最高 4 件。四分屏保留 12 段尾迹、弹头闪点与喷口，游离尘粒按每屏尺寸从 48 个降为 8 个，尾迹屏幕保底半宽取单屏的 78%。其余视口恢复完整粒子。

| 实际帧缓冲／负载 | GPU P95 改前 → 改后，ms | 差值，ms | 绘制调用 P95 | 三角形 P95 | 四路画面 |
|---|---:|---:|---:|---:|---|
| [720p 齐射](gpu/720-volley.json) | 6.525 → 6.775 | +0.250 | 568 → 544 | 676,084 → 670,644 | [实机](gpu/720-volley.jpg) |
| [720p 混合](gpu/720-mixed.json) | 6.583 → 6.276 | -0.306 | 387 → 387 | 712,155 → 711,835 | [实机](gpu/720-mixed.jpg) |
| [1080p 齐射](gpu/1080-volley.json) | 6.636 → 7.047 | +0.411 | 568 → 544 | 676,084 → 670,644 | [实机](gpu/1080-volley.jpg) |
| [1080p 混合](gpu/1080-mixed.json) | 7.662 → 6.838 | -0.824 | 387 → 387 | 712,155 → 711,835 | [实机](gpu/1080-mixed.jpg) |

第一次齐射测量尚未对四分屏降尘，720p 的 GPU P95 增加 0.44 ms，1080p 增加 0.86 ms。第一次降尘后，齐射 720p 和 1080p 仍分别增加 0.21 和 0.24 ms。随后在浮游部件上将内外尾焰合为一次绘制，每个部件仍有深色喷口和独立亮芯。上表为最终材质的独立复测。原始逐帧采样保留在各项 JSON 中。[首轮 720p 齐射](gpu-before-lod/720-volley.json) · [首轮 1080p 齐射](gpu-before-lod/1080-volley.json) · [降尘 720p](gpu-dust/720-volley.json) · [降尘 1080p](gpu-dust/1080-volley.json)

## 同一 GPU 进程交叉复核

两版放在同一 Chrome 实例，逐轮把待测游戏标签页切到前台，按分辨率与负载交换先建标签页的一方。每个版本每种负载测四轮，共 724 帧。这个复核与上面的独立进程结果分别列出。

| 帧缓冲／负载 | 改前 P95，ms | 改后 P95，ms | 差值，ms |
|---|---:|---:|---:|
| [720-volley](gpu-shared/720-volley.json) | 6.301 | 6.348 | +0.047 |
| [720-mixed](gpu-shared/720-mixed.json) | 7.552 | 6.697 | -0.856 |
| [1080-volley](gpu-shared/1080-volley.json) | 6.167 | 6.391 | +0.224 |
| [1080-mixed](gpu-shared/1080-mixed.json) | 6.989 | 8.172 | +1.183 |

GPU 耗时按整场画面统计。绘制次数和几何量可以逐帧核对，原生耗时还受同机调度和 GPU 频率影响。[两版源码指纹](versions.json)

## 相邻战斗帧的 GPU 复核

两份游戏复用同一个 Chrome GPU 进程，每次就绪的两个标签页重放同一战斗帧。按帧交替先绘制的一方，每次在计时区间结束后调用 gl.finish，再将 GPU 交给另一版。每项每版 543 帧。P95 差值比较两组各自的第 95 百分位，逐帧差中位数则先逐一相减，再求中位数。

| 分辨率／负载 | GPU P95 改前 → 改后，ms | P95 差值，ms | 逐帧差中位数，ms |
|---|---:|---:|---:|
| [720p 齐射](gpu-paired/720-volley.json) | 6.380 → 6.493 | +0.113 | -0.013 |
| [720p 混合](gpu-paired/720-mixed.json) | 6.452 → 6.659 | +0.207 | +0.085 |
| [1080p 齐射](gpu-paired/1080-volley.json) | 11.815 → 10.823 | -0.992 | -0.001 |
| [1080p 混合](gpu-paired/1080-mixed.json) | 16.316 → 17.496 | +1.180 | +0.045 |

四路齐射绘制调用 P95 降至 544，混合组为 387。三种计时安排均有 P95 回升的负载，严格的零毫秒增量尚未证实。

另在独立副本将四分屏尾迹宽度的投影改为解析导数，只比较该处差别。1080p 混合组三轮的 GPU P95 差分别为 +1.14、−0.80、−1.22 ms，各轮结果方向不同。交付版本沿用经过全套验收的尾迹投影。[探索性对照原始数据](gpu-paired/1080-ribbon-probe.json)

## 回归与单文件

弹体、射线、接触、着色与渲染预算专项 203／203 通过。共享工作区最终全量运行 1100／1100 通过，含阿米娅说明与翻译检查。[回归计数](regression.json)

断网 Chrome 从本地文件启动双人对战，解包 245 项资源。阿米娅进入咏唱，术针弹药 6 → 5，大肥鱼浮游炮弹药 1 → 0。检查到 80 次程序链接，GL 错误、失败程序使用、运行异常和成功的 HTTP 响应均为零。单文件共 847,260,810 字节，SHA-256 为 `676485ee8cca43c7586d0b2d8feaf770041a92d916a2c33ca681126077c11dd4`。[断网实机图](offline/offline-fight.jpg) · [离线记录](offline/offline.json)
