# 25 米射击指令逐项实机记录

每行的三项数字依次为站立、正面举盾、出弹后单次横 Step 的实际扣血。每个场景均单独开局。飞行图取弹体在途的位置，即时照射、反击和场地技取发动或生效帧。记录内的 `types` 为运行时实体，`radius` 为该实体保存的半径参数，异形弹按分段实体结算。表内弹体尺寸取该局生成的实弹横截面包络直径或光束完全展开处的直径。各分段异形弹的空隙、场地范围及特效光晕按各自逻辑处理。纯动作、守势、局部陷阱和诱饵在 25 米保留发动图。

[返回验收总览](../README.md)

<a id="sylvie"></a>

## 希尔薇（sylvie）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `phantom_wave` | 弹体 3.290 m | 124 / 0 / 0 | [飞行或发动](sylvie--base--charge_shot-flight.jpg) · [站立](sylvie--base--charge_shot-still.jpg) · [正面盾](sylvie--base--charge_shot-shield.jpg) · [横 Step](sylvie--base--charge_shot-step.jpg) · [逐帧记录](sylvie--base--charge_shot.json) |
| 常态 特射 | `mirageBird` | 见发动／场地实体 | 发动 | [飞行或发动](sylvie--base--special_shot-flight.jpg) · [逐帧记录](sylvie--base--special_shot.json) |
| 常态 副射 | `phantomBash` | 见发动／场地实体 | 发动 | [飞行或发动](sylvie--base--sub_shot-flight.jpg) · [逐帧记录](sylvie--base--sub_shot.json) |
| 满帆 CS | `phantom_wave` | 弹体 3.290 m | 124 / 0 / 0 | [飞行或发动](sylvie--sail--charge_shot-flight.jpg) · [站立](sylvie--sail--charge_shot-still.jpg) · [正面盾](sylvie--sail--charge_shot-shield.jpg) · [横 Step](sylvie--sail--charge_shot-step.jpg) · [逐帧记录](sylvie--sail--charge_shot.json) |
| 满帆 特射 | `harmonica` | 弹体 0.122 m | 76 / 0 / 0 | [飞行或发动](sylvie--sail--special_shot-flight.jpg) · [站立](sylvie--sail--special_shot-still.jpg) · [正面盾](sylvie--sail--special_shot-shield.jpg) · [横 Step](sylvie--sail--special_shot-step.jpg) · [逐帧记录](sylvie--sail--special_shot.json) |
| 满帆 横副射 | `sailWhip` | 见发动／场地实体 | 发动 | [飞行或发动](sylvie--sail--sub_shot.branch-flight.jpg) · [逐帧记录](sylvie--sail--sub_shot.branch.json) |
| 满帆 副射 | `phantomBash` | 见发动／场地实体 | 发动 | [飞行或发动](sylvie--sail--sub_shot-flight.jpg) · [逐帧记录](sylvie--sail--sub_shot.json) |

<a id="ak_amiya"></a>

## 阿米娅（ak_amiya）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `emotionFlare` | 弹体 0.364 m | 36 / 0 / 0 | [飞行或发动](ak_amiya--base--charge_shot-flight.jpg) · [站立](ak_amiya--base--charge_shot-still.jpg) · [正面盾](ak_amiya--base--charge_shot-shield.jpg) · [横 Step](ak_amiya--base--charge_shot-step.jpg) · [逐帧记录](ak_amiya--base--charge_shot.json) |
| 常态 横特射 | `artsCrossfire` | 弹体 0.477 m | 175 / 0 / 0 | [飞行或发动](ak_amiya--base--special_shot.branch-flight.jpg) · [站立](ak_amiya--base--special_shot.branch-still.jpg) · [正面盾](ak_amiya--base--special_shot.branch-shield.jpg) · [横 Step](ak_amiya--base--special_shot.branch-step.jpg) · [逐帧记录](ak_amiya--base--special_shot.branch.json) |
| 常态 特射 | `spiritBurst` | 弹体 0.477 m | 214 / 0 / 120 | [飞行或发动](ak_amiya--base--special_shot-flight.jpg) · [站立](ak_amiya--base--special_shot-still.jpg) · [正面盾](ak_amiya--base--special_shot-shield.jpg) · [横 Step](ak_amiya--base--special_shot-step.jpg) · [逐帧记录](ak_amiya--base--special_shot.json) |
| 常态 副射 | `tacticalChant` | 见发动／场地实体 | 发动 | [飞行或发动](ak_amiya--base--sub_shot-flight.jpg) · [逐帧记录](ak_amiya--base--sub_shot.json) |
| 咏唱 CS | `emotionFlare` | 弹体 0.364 m | 36 / 0 / 0 | [飞行或发动](ak_amiya--chant--charge_shot-flight.jpg) · [站立](ak_amiya--chant--charge_shot-still.jpg) · [正面盾](ak_amiya--chant--charge_shot-shield.jpg) · [横 Step](ak_amiya--chant--charge_shot-step.jpg) · [逐帧记录](ak_amiya--chant--charge_shot.json) |
| 咏唱 横特射 | `artsCrossfire` | 弹体 0.477 m | 175 / 0 / 0 | [飞行或发动](ak_amiya--chant--special_shot.branch-flight.jpg) · [站立](ak_amiya--chant--special_shot.branch-still.jpg) · [正面盾](ak_amiya--chant--special_shot.branch-shield.jpg) · [横 Step](ak_amiya--chant--special_shot.branch-step.jpg) · [逐帧记录](ak_amiya--chant--special_shot.branch.json) |
| 咏唱 特射 | `spiritBurst` | 弹体 0.477 m | 214 / 0 / 120 | [飞行或发动](ak_amiya--chant--special_shot-flight.jpg) · [站立](ak_amiya--chant--special_shot-still.jpg) · [正面盾](ak_amiya--chant--special_shot-shield.jpg) · [横 Step](ak_amiya--chant--special_shot-step.jpg) · [逐帧记录](ak_amiya--chant--special_shot.json) |

<a id="caster_a"></a>

## 塞雷妮（caster_a）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 横CS | `crystalLances` | 弹体 0.775 m | 122 / 0 / 46 | [飞行或发动](caster_a--base--charge_shot.branch-flight.jpg) · [站立](caster_a--base--charge_shot.branch-still.jpg) · [正面盾](caster_a--base--charge_shot.branch-shield.jpg) · [横 Step](caster_a--base--charge_shot.branch-step.jpg) · [逐帧记录](caster_a--base--charge_shot.branch.json) |
| 常态 CS | `ice_orb_glow_big` | 弹体 1.012 m | 153 / 0 / 90 | [飞行或发动](caster_a--base--charge_shot-flight.jpg) · [站立](caster_a--base--charge_shot-still.jpg) · [正面盾](caster_a--base--charge_shot-shield.jpg) · [横 Step](caster_a--base--charge_shot-step.jpg) · [逐帧记录](caster_a--base--charge_shot.json) |
| 常态 特射 | `special_shot` | 弹体 0.480 m、束身 1.400 m | 183 / 0 / 0 | [飞行或发动](caster_a--base--special_shot-flight.jpg) · [站立](caster_a--base--special_shot-still.jpg) · [正面盾](caster_a--base--special_shot-shield.jpg) · [横 Step](caster_a--base--special_shot-step.jpg) · [逐帧记录](caster_a--base--special_shot.json) |
| 常态 横副射 | `flankBeams` | 束身 0.760 m | 113 / 0 / 0 | [飞行或发动](caster_a--base--sub_shot.branch-flight.jpg) · [站立](caster_a--base--sub_shot.branch-still.jpg) · [正面盾](caster_a--base--sub_shot.branch-shield.jpg) · [横 Step](caster_a--base--sub_shot.branch-step.jpg) · [逐帧记录](caster_a--base--sub_shot.branch.json) |
| 常态 后副射 | `frostOrbit` | 弹体 0.147 m | 156 / 108 / 145 | [飞行或发动](caster_a--base--sub_shot.extra0-flight.jpg) · [站立](caster_a--base--sub_shot.extra0-still.jpg) · [正面盾](caster_a--base--sub_shot.extra0-shield.jpg) · [横 Step](caster_a--base--sub_shot.extra0-step.jpg) · [逐帧记录](caster_a--base--sub_shot.extra0.json) |
| 常态 副射 | `ice_orb_glow` | 弹体 0.614 m | 194 / 0 / 0 | [飞行或发动](caster_a--base--sub_shot-flight.jpg) · [站立](caster_a--base--sub_shot-still.jpg) · [正面盾](caster_a--base--sub_shot-shield.jpg) · [横 Step](caster_a--base--sub_shot-step.jpg) · [逐帧记录](caster_a--base--sub_shot.json) |

<a id="mecha_s"></a>

## 莉莉（mecha_s）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 装甲 后CS | `microMissileArc` | 弹体 0.296 m | 130 / 0 / 0 | [飞行或发动](mecha_s--armor--charge_shot.branch-flight.jpg) · [站立](mecha_s--armor--charge_shot.branch-still.jpg) · [正面盾](mecha_s--armor--charge_shot.branch-shield.jpg) · [横 Step](mecha_s--armor--charge_shot.branch-step.jpg) · [逐帧记录](mecha_s--armor--charge_shot.branch.json) |
| 装甲 CS | `rose_missile` | 弹体 0.840 m | 198 / 0 / 60 | [飞行或发动](mecha_s--armor--charge_shot-flight.jpg) · [站立](mecha_s--armor--charge_shot-still.jpg) · [正面盾](mecha_s--armor--charge_shot-shield.jpg) · [横 Step](mecha_s--armor--charge_shot-step.jpg) · [逐帧记录](mecha_s--armor--charge_shot.json) |
| 装甲 特射 | `special_shot` | 束身 1.584 m | 149 / 0 / 0 | [飞行或发动](mecha_s--armor--special_shot-flight.jpg) · [站立](mecha_s--armor--special_shot-still.jpg) · [正面盾](mecha_s--armor--special_shot-shield.jpg) · [横 Step](mecha_s--armor--special_shot-step.jpg) · [逐帧记录](mecha_s--armor--special_shot.json) |
| 装甲 副射 | `roseForm` | 见发动／场地实体 | 发动 | [飞行或发动](mecha_s--armor--sub_shot-flight.jpg) · [逐帧记录](mecha_s--armor--sub_shot.json) |
| 常态 CS | `rose_petal_orb_big` | 弹体 1.183 m | 171 / 0 / 0 | [飞行或发动](mecha_s--base--charge_shot-flight.jpg) · [站立](mecha_s--base--charge_shot-still.jpg) · [正面盾](mecha_s--base--charge_shot-shield.jpg) · [横 Step](mecha_s--base--charge_shot-step.jpg) · [逐帧记录](mecha_s--base--charge_shot.json) |
| 常态 特射 | `rose_rocket` | 弹体 0.598 m | 250 / 0 / 150 | [飞行或发动](mecha_s--base--special_shot-flight.jpg) · [站立](mecha_s--base--special_shot-still.jpg) · [正面盾](mecha_s--base--special_shot-shield.jpg) · [横 Step](mecha_s--base--special_shot-step.jpg) · [逐帧记录](mecha_s--base--special_shot.json) |
| 常态 副射 | `roseForm` | 见发动／场地实体 | 发动 | [飞行或发动](mecha_s--base--sub_shot-flight.jpg) · [逐帧记录](mecha_s--base--sub_shot.json) |

<a id="eleanor"></a>

## 埃莉诺（eleanor）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `starBall` | 弹体 0.378 m | 38 / 38 / 38 | [飞行或发动](eleanor--base--charge_shot-flight.jpg) · [站立](eleanor--base--charge_shot-still.jpg) · [正面盾](eleanor--base--charge_shot-shield.jpg) · [横 Step](eleanor--base--charge_shot-step.jpg) · [逐帧记录](eleanor--base--charge_shot.json) |
| 常态 特射 | `blackSun` | 见发动／场地实体 | 120 / 120 / 120 | [飞行或发动](eleanor--base--special_shot-flight.jpg) · [站立](eleanor--base--special_shot-still.jpg) · [正面盾](eleanor--base--special_shot-shield.jpg) · [横 Step](eleanor--base--special_shot-step.jpg) · [逐帧记录](eleanor--base--special_shot.json) |
| 常态 副射 | `courtWard` | 见发动／场地实体 | 发动 | [飞行或发动](eleanor--base--sub_shot-flight.jpg) · [逐帧记录](eleanor--base--sub_shot.json) |
| 反击 副射 | `courtWard` | 弹体 0.248 m | 70 / 0 / 0 | [飞行或发动](eleanor--counter--sub_shot-flight.jpg) · [站立](eleanor--counter--sub_shot-still.jpg) · [正面盾](eleanor--counter--sub_shot-shield.jpg) · [横 Step](eleanor--counter--sub_shot-step.jpg) · [逐帧记录](eleanor--counter--sub_shot.json) |

<a id="rin"></a>

## 凛（rin）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `flameRush` | 见发动／场地实体 | 发动 | [飞行或发动](rin--base--charge_shot-flight.jpg) · [逐帧记录](rin--base--charge_shot.json) |
| 常态 特射 | `special_shot` | 见发动／场地实体 | 发动 | [飞行或发动](rin--base--special_shot-flight.jpg) · [逐帧记录](rin--base--special_shot.json) |
| 常态 副射 | `thunder_wave` | 弹体 6.000 m | 68 / 0 / 0 | [飞行或发动](rin--base--sub_shot-flight.jpg) · [站立](rin--base--sub_shot-still.jpg) · [正面盾](rin--base--sub_shot-shield.jpg) · [横 Step](rin--base--sub_shot-step.jpg) · [逐帧记录](rin--base--sub_shot.json) |

<a id="yura"></a>

## 由良（yura）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `lunar_pair` | 弹体 1.261 m | 122 / 0 / 0 | [飞行或发动](yura--base--charge_shot-flight.jpg) · [站立](yura--base--charge_shot-still.jpg) · [正面盾](yura--base--charge_shot-shield.jpg) · [横 Step](yura--base--charge_shot-step.jpg) · [逐帧记录](yura--base--charge_shot.json) |
| 常态 特射 | `moonVault` | 见发动／场地实体 | 发动 | [飞行或发动](yura--base--special_shot-flight.jpg) · [逐帧记录](yura--base--special_shot.json) |
| 常态 后副射 | `crescentGuard` | 见发动／场地实体 | 发动 | [飞行或发动](yura--base--sub_shot.branch-flight.jpg) · [逐帧记录](yura--base--sub_shot.branch.json) |
| 常态 副射 | `crescentGuard` | 见发动／场地实体 | 发动 | [飞行或发动](yura--base--sub_shot-flight.jpg) · [逐帧记录](yura--base--sub_shot.json) |

<a id="pyro_f"></a>

## 雪代（pyro_f）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `frost_shard_bolt_big` | 弹体 1.163 m | 130 / 0 / 0 | [飞行或发动](pyro_f--base--charge_shot-flight.jpg) · [站立](pyro_f--base--charge_shot-still.jpg) · [正面盾](pyro_f--base--charge_shot-shield.jpg) · [横 Step](pyro_f--base--charge_shot-step.jpg) · [逐帧记录](pyro_f--base--charge_shot.json) |
| 常态 横特射 | `twinKunai` | 弹体 0.442 m | 180 / 0 / 0 | [飞行或发动](pyro_f--base--special_shot.branch-flight.jpg) · [站立](pyro_f--base--special_shot.branch-still.jpg) · [正面盾](pyro_f--base--special_shot.branch-shield.jpg) · [横 Step](pyro_f--base--special_shot.branch-step.jpg) · [逐帧记录](pyro_f--base--special_shot.branch.json) |
| 常态 特射 | `frostTempest` | 见发动／场地实体 | 234 / 234 / 0 | [飞行或发动](pyro_f--base--special_shot-flight.jpg) · [站立](pyro_f--base--special_shot-still.jpg) · [正面盾](pyro_f--base--special_shot-shield.jpg) · [横 Step](pyro_f--base--special_shot-step.jpg) · [逐帧记录](pyro_f--base--special_shot.json) |
| 常态 前副射 | `frostSlideCut` | 见发动／场地实体 | 发动 | [飞行或发动](pyro_f--base--sub_shot.branch-flight.jpg) · [逐帧记录](pyro_f--base--sub_shot.branch.json) |
| 常态 副射 | `sub_shot` | 见发动／场地实体 | 发动 | [飞行或发动](pyro_f--base--sub_shot-flight.jpg) · [逐帧记录](pyro_f--base--sub_shot.json) |

<a id="melody"></a>

## 星律（melody）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `prismChord` | 弹体 0.725 m | 72 / 0 / 0 | [飞行或发动](melody--base--charge_shot-flight.jpg) · [站立](melody--base--charge_shot-still.jpg) · [正面盾](melody--base--charge_shot-shield.jpg) · [横 Step](melody--base--charge_shot-step.jpg) · [逐帧记录](melody--base--charge_shot.json) |
| 常态 特射 | `fullSpectrum` | 束身 0.340 m | 206 / 0 / 0 | [飞行或发动](melody--base--special_shot-flight.jpg) · [站立](melody--base--special_shot-still.jpg) · [正面盾](melody--base--special_shot-shield.jpg) · [横 Step](melody--base--special_shot-step.jpg) · [逐帧记录](melody--base--special_shot.json) |
| 常态 副射 | `twinRail` | 弹体 0.425 m | 145 / 0 / 0 | [飞行或发动](melody--base--sub_shot-flight.jpg) · [站立](melody--base--sub_shot-still.jpg) · [正面盾](melody--base--sub_shot-shield.jpg) · [横 Step](melody--base--sub_shot-step.jpg) · [逐帧记录](melody--base--sub_shot.json) |

<a id="noel"></a>

## 诺艾尔（noel）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `zoomLauncher` | 弹体 0.592 m | 132 / 0 / 0 | [飞行或发动](noel--base--charge_shot-flight.jpg) · [站立](noel--base--charge_shot-still.jpg) · [正面盾](noel--base--charge_shot-shield.jpg) · [横 Step](noel--base--charge_shot-step.jpg) · [逐帧记录](noel--base--charge_shot.json) |
| 常态 特射 | `saberSpin` | 见发动／场地实体 | 发动 | [飞行或发动](noel--base--special_shot-flight.jpg) · [逐帧记录](noel--base--special_shot.json) |
| 常态 副射 | `vsbrPair` | 弹体 0.426 m | 158 / 158 / 0 | [飞行或发动](noel--base--sub_shot-flight.jpg) · [站立](noel--base--sub_shot-still.jpg) · [正面盾](noel--base--sub_shot-shield.jpg) · [横 Step](noel--base--sub_shot-step.jpg) · [逐帧记录](noel--base--sub_shot.json) |

<a id="dual_k"></a>

## 沃尔塔（dual_k）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `twin_blade_flash_streak` | 弹体 3.274 m | 110 / 0 / 0 | [飞行或发动](dual_k--base--charge_shot-flight.jpg) · [站立](dual_k--base--charge_shot-still.jpg) · [正面盾](dual_k--base--charge_shot-shield.jpg) · [横 Step](dual_k--base--charge_shot-step.jpg) · [逐帧记录](dual_k--base--charge_shot.json) |
| 常态 横特射 | `crossCrescent` | 弹体 2.281 m | 25 m 超出有效范围（0／0／0），[14 m 复验 106／0／0](../../shot-expansion/contacts/14m/dual_k--base--special_shot.branch.json) | [飞行或发动](dual_k--base--special_shot.branch-flight.jpg) · [站立](dual_k--base--special_shot.branch-still.jpg) · [正面盾](dual_k--base--special_shot.branch-shield.jpg) · [横 Step](dual_k--base--special_shot.branch-step.jpg) · [逐帧记录](dual_k--base--special_shot.branch.json) |
| 常态 特射 | `special_shot` | 弹体 0.562 m、弹体 2.867 m | 260 / 191 / 0 | [飞行或发动](dual_k--base--special_shot-flight.jpg) · [站立](dual_k--base--special_shot-still.jpg) · [正面盾](dual_k--base--special_shot-shield.jpg) · [横 Step](dual_k--base--special_shot-step.jpg) · [逐帧记录](dual_k--base--special_shot.json) |
| 常态 后副射 | `orbitBlades` | 弹体 0.335 m | 25 m 超出有效范围（0／0／0），[14 m 复验 199／0／0](../../shot-expansion/contacts/14m/dual_k--base--sub_shot.branch.json) | [飞行或发动](dual_k--base--sub_shot.branch-flight.jpg) · [站立](dual_k--base--sub_shot.branch-still.jpg) · [正面盾](dual_k--base--sub_shot.branch-shield.jpg) · [横 Step](dual_k--base--sub_shot.branch-step.jpg) · [逐帧记录](dual_k--base--sub_shot.branch.json) |
| 常态 副射 | `twin_blade_katana` | 弹体 0.335 m | 25 m 超出有效范围（0／0／0），[14 m 复验 174／0／0](../../shot-expansion/contacts/14m/dual_k--base--sub_shot.json) | [飞行或发动](dual_k--base--sub_shot-flight.jpg) · [站立](dual_k--base--sub_shot-still.jpg) · [正面盾](dual_k--base--sub_shot-shield.jpg) · [横 Step](dual_k--base--sub_shot-step.jpg) · [逐帧记录](dual_k--base--sub_shot.json) |

<a id="polearm_z"></a>

## 却月（polearm_z）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 后CS | `pressure` | 见发动／场地实体 | 发动 | [飞行或发动](polearm_z--base--charge_shot.branch-flight.jpg) · [逐帧记录](polearm_z--base--charge_shot.branch.json) |
| 常态 CS | `dragon_lance_bolt_big` | 弹体 1.144 m | 177 / 0 / 0 | [飞行或发动](polearm_z--base--charge_shot-flight.jpg) · [站立](polearm_z--base--charge_shot-still.jpg) · [正面盾](polearm_z--base--charge_shot-shield.jpg) · [横 Step](polearm_z--base--charge_shot-step.jpg) · [逐帧记录](polearm_z--base--charge_shot.json) |
| 常态 横特射 | `dragonSweep` | 束身 2.100 m | 95 / 0 / 52 | [飞行或发动](polearm_z--base--special_shot.branch-flight.jpg) · [站立](polearm_z--base--special_shot.branch-still.jpg) · [正面盾](polearm_z--base--special_shot.branch-shield.jpg) · [横 Step](polearm_z--base--special_shot.branch-step.jpg) · [逐帧记录](polearm_z--base--special_shot.branch.json) |
| 常态 特射 | `special_shot` | 束身 5.200 m | 122 / 0 / 0 | [飞行或发动](polearm_z--base--special_shot-flight.jpg) · [站立](polearm_z--base--special_shot-still.jpg) · [正面盾](polearm_z--base--special_shot-shield.jpg) · [横 Step](polearm_z--base--special_shot-step.jpg) · [逐帧记录](polearm_z--base--special_shot.json) |
| 常态 副射 派生 | `guardSnipe` | 弹体 0.208 m | 110 / 0 / 0 | [飞行或发动](polearm_z--base--sub_shot.followup-flight.jpg) · [站立](polearm_z--base--sub_shot.followup-still.jpg) · [正面盾](polearm_z--base--sub_shot.followup-shield.jpg) · [横 Step](polearm_z--base--sub_shot.followup-step.jpg) · [逐帧记录](polearm_z--base--sub_shot.followup.json) |
| 常态 副射 | `sub_shot` | 见发动／场地实体 | 发动 | [飞行或发动](polearm_z--base--sub_shot-flight.jpg) · [逐帧记录](polearm_z--base--sub_shot.json) |

<a id="knight_x"></a>

## 玛瑞尔（knight_x）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `holy_judgment_bolt` | 弹体 1.549 m | 180 / 0 / 0 | [飞行或发动](knight_x--base--charge_shot-flight.jpg) · [站立](knight_x--base--charge_shot-still.jpg) · [正面盾](knight_x--base--charge_shot-shield.jpg) · [横 Step](knight_x--base--charge_shot-step.jpg) · [逐帧记录](knight_x--base--charge_shot.json) |
| 常态 横特射 | `runicSwordSalvo` | 弹体 0.900 m | 140 / 0 / 0 | [飞行或发动](knight_x--base--special_shot.branch-flight.jpg) · [站立](knight_x--base--special_shot.branch-still.jpg) · [正面盾](knight_x--base--special_shot.branch-shield.jpg) · [横 Step](knight_x--base--special_shot.branch-step.jpg) · [逐帧记录](knight_x--base--special_shot.branch.json) |
| 常态 特射 | `special_shot` | 束身 3.200 m | 145 / 0 / 145 | [飞行或发动](knight_x--base--special_shot-flight.jpg) · [站立](knight_x--base--special_shot-still.jpg) · [正面盾](knight_x--base--special_shot-shield.jpg) · [横 Step](knight_x--base--special_shot-step.jpg) · [逐帧记录](knight_x--base--special_shot.json) |
| 常态 前副射 | `crimsonStep` | 见发动／场地实体 | 发动 | [飞行或发动](knight_x--base--sub_shot.branch-flight.jpg) · [逐帧记录](knight_x--base--sub_shot.branch.json) |
| 常态 副射 | `sub_shot` | 见发动／场地实体 | 发动 | [飞行或发动](knight_x--base--sub_shot-flight.jpg) · [逐帧记录](knight_x--base--sub_shot.json) |

<a id="suzune"></a>

## 铃音（suzune）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `minorChord` | 弹体 1.584 m | 65 / 0 / 65 | [飞行或发动](suzune--base--charge_shot-flight.jpg) · [站立](suzune--base--charge_shot-still.jpg) · [正面盾](suzune--base--charge_shot-shield.jpg) · [横 Step](suzune--base--charge_shot-step.jpg) · [逐帧记录](suzune--base--charge_shot.json) |
| 常态 特射 | `cafeStage` | 见发动／场地实体 | 148 / 148 / 148 | [飞行或发动](suzune--base--special_shot-flight.jpg) · [站立](suzune--base--special_shot-still.jpg) · [正面盾](suzune--base--special_shot-shield.jpg) · [横 Step](suzune--base--special_shot-step.jpg) · [逐帧记录](suzune--base--special_shot.json) |
| 常态 副射 | `pickDuet` | 弹体 1.337 m | 133 / 0 / 0 | [飞行或发动](suzune--base--sub_shot-flight.jpg) · [站立](suzune--base--sub_shot-still.jpg) · [正面盾](suzune--base--sub_shot-shield.jpg) · [横 Step](suzune--base--sub_shot-step.jpg) · [逐帧记录](suzune--base--sub_shot.json) |

<a id="meridian"></a>

## 衡司（meridian）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `meridianNull` | 束身 2.300 m | 131 / 0 / 0 | [飞行或发动](meridian--base--charge_shot-flight.jpg) · [站立](meridian--base--charge_shot-still.jpg) · [正面盾](meridian--base--charge_shot-shield.jpg) · [横 Step](meridian--base--charge_shot-step.jpg) · [逐帧记录](meridian--base--charge_shot.json) |
| 常态 特射 | `meridianRecoil` | 见发动／场地实体 | 25 m 超出有效范围（0／0／0），[18 m 复验 128／128／128](../../shot-expansion/contacts/18m/meridian--base--special_shot.json) | [飞行或发动](meridian--base--special_shot-flight.jpg) · [站立](meridian--base--special_shot-still.jpg) · [正面盾](meridian--base--special_shot-shield.jpg) · [横 Step](meridian--base--special_shot-step.jpg) · [逐帧记录](meridian--base--special_shot.json) |
| 常态 副射 | `meridianWell` | 见发动／场地实体 | 97 / 97 / 77 | [飞行或发动](meridian--base--sub_shot-flight.jpg) · [站立](meridian--base--sub_shot-still.jpg) · [正面盾](meridian--base--sub_shot-shield.jpg) · [横 Step](meridian--base--sub_shot-step.jpg) · [逐帧记录](meridian--base--sub_shot.json) |

<a id="chloe"></a>

## 大肥鱼（chloe）

| 指令 | 实际招式 | 实机弹体横向尺寸 | 实测扣血 | 原图与事件 |
|---|---|---|---|---|
| 常态 CS | `bindArray` | 束身 0.166 m | 120 / 0 / 0 | [飞行或发动](chloe--base--charge_shot-flight.jpg) · [站立](chloe--base--charge_shot-still.jpg) · [正面盾](chloe--base--charge_shot-shield.jpg) · [横 Step](chloe--base--charge_shot-step.jpg) · [逐帧记录](chloe--base--charge_shot.json) |
| 常态 特射 | `satellites` | 弹体 0.304 m、弹体 0.347 m、束身 0.166 m | 195 / 140 / 0 | [飞行或发动](chloe--base--special_shot-flight.jpg) · [站立](chloe--base--special_shot-still.jpg) · [正面盾](chloe--base--special_shot-shield.jpg) · [横 Step](chloe--base--special_shot-step.jpg) · [逐帧记录](chloe--base--special_shot.json) |
| 常态 后副射 | `veilSidestep` | 见发动／场地实体 | 发动 | [飞行或发动](chloe--base--sub_shot.branch-flight.jpg) · [逐帧记录](chloe--base--sub_shot.branch.json) |
| 常态 副射 | `veil` | 见发动／场地实体 | 发动 | [飞行或发动](chloe--base--sub_shot-flight.jpg) · [逐帧记录](chloe--base--sub_shot.json) |
