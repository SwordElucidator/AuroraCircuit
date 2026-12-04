# Aurora Circuit · 极光回路

基于 Three.js 的第三人称锁定动作游戏，支持单人对战、本地分屏和线上 1v1／2v2。默认内容包括 17 名角色与 10 张战场，界面支持中文、英语、日语和韩语。

## 12 月 4 日对战更新

[荧参战、蒙德野外与元素武装装填调整](CHANGELOG.md#20261204--荧参战蒙德野外与元素武装装填调整)

## 12 月 2 日对战更新

[战斗手感、镜头、特写画质与全图扩容大更新](CHANGELOG.md#20261202--战斗手感镜头特写画质与全图扩容大更新)

## 12 月 1 日对战更新

九张战场都留出了更宽的交战路线，80 座建筑中有 62 座可以击毁。照射光束从枪口向前延伸，大肥鱼出招前有了更清楚的预警。起身后的黄锁保护延长到 72 帧，设置里可以启用 EXVS 经典组合键。[进入游戏](https://acgame.mbti.studio/) · [2026.12.01 更新公告](CHANGELOG.md) · [玩家建议机制更新实机演示（4K60，82 秒）](https://assets-acgame.mbti.studio/releases/57d87ed40808489c/assets/media/bilibili-mechanics-4k60.mp4)

## 11 月 30 日对战更新

全角色的地面 Step 可以在下一帧接 Boost Dash（BD）换向。Step 会切断一次追踪，比同角色的短距离横向 BD 多消耗 4 点推进槽。六名近战角色的起手加快了 1–3 帧。以凛为例，双方相距 5 米时，首击从第 22 帧提前到第 17 帧。[进入游戏](https://acgame.mbti.studio/) · [机动与攻防实机演示（4K60，92 秒）](https://assets-acgame.mbti.studio/releases/c386d0d9ac17855e/assets/media/mobility-and-combat-4k60.mp4)

阿米娅参战宣传片更新了拔剑特写，使用原始高精度模型重新渲染眉眼和嘴角的变化。[观看宣传片（4K，40 秒）](https://assets-acgame.mbti.studio/releases/c386d0d9ac17855e/assets/media/amiya-entry-4k.mp4) · [720p 预览](https://assets-acgame.mbti.studio/releases/c386d0d9ac17855e/assets/media/amiya-entry-preview.mp4)

## 许可证与素材

《极光回路》公开源代码。项目有权授权的原创代码、文档和素材采用 **CC BY-NC 4.0（署名—非商业性使用）**。欢迎为非商业用途运行游戏、修改代码、制作内容包和分享修改版。出售游戏或内容包、经营付费服务器等商业用途须另行获得权利人许可。[许可证全文](LICENSE) · [中文说明](https://creativecommons.org/licenses/by-nc/4.0/deed.zh-hans)

**如转载或基于本项目再开发，请署名原作者 SwordElucidator。** 分享时请附上原项目和许可证链接。发布修改版时，请简要说明改动。以下署名可直接复制。

> 《极光回路》（Aurora Circuit）原作者 SwordElucidator · [原项目](https://github.com/SwordElucidator/AuroraCircuit) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)

第三方程序、字体、模型、音效等按各自的许可与署名要求使用。「名角色（同人）」中的《明日方舟》和《原神》角色、名称及相应原作素材归相应权利人所有，使用这些内容需遵循权利人的授权。仓库收录的素材可从以下记录追溯来源。[第三方素材与署名](assets/credits/) · [Three.js 许可证](vendor/THREE-LICENSE.txt) · [明日方舟同人包素材记录](media/arknights/README.md) · [荧与蒙德野外的操作及来源](assets/credits/Genshin.md)

## 开发与构建

使用 Node.js 22.13 或更高版本和 Git LFS。模型、部分回归素材与双角色示例 ZIP 通过 LFS 保存。首次克隆后从项目根目录运行以下命令。

```sh
git lfs install
git lfs pull
npm ci
npm start
```

开发服默认在本机 4174 端口提供游戏和联机接口。

修改角色、特效或逐帧逻辑时，按项目准则核对画质、局内 P99 和最长帧间隔。[性能优化准则](PERFORMANCE.md)

设计技能的命中演出时，按实际伤害段选择打击类型，再核对受击运动、附身特效和双方镜头。[打击感定义与实机示例](media/gameplay/impact-profiles/README.md) · [全角色技能分类表](media/gameplay/impact-profiles/skills.csv)

| 命令 | 结果 |
| --- | --- |
| `npm test` | 战斗、内容包、联机和渲染回归。浏览器测试使用本机 Chrome 或 `npx playwright install chromium` 安装的 Chromium。 |
| `npm run build` | 生成可部署的 `dist/` 静态站和房间服使用的同版规则快照。 |
| `npm run offline` | 在项目根目录生成 `Aurora Circuit.html`，双击可离线对战。 |
| `npm run start:online` | 启动构建后的发布版和房间服。战绩库位于本地 `.match-data/`，可用 `MATCH_DATA_DIR` 指定目录。 |

## 项目目录

- `web/` 包含战斗模拟、场景、界面和内容包导入器。
- `assets/packages/` 包含官方包。每名角色、每张地图的定义与运行素材放在各自目录。角色 `source/` 保留建模工具和回归测试读取的母本。
- `scripts/` 提供打包、房间服务、制作和验证工具。`tests/` 是自动回归。`media/` 保存示例 ZIP、测试基准和少量制作记录。
- `artwork/` 保存世界观、美术提示、配音台本和[实际伤害标准线](artwork/全角色伤害平衡.md)。运行素材的来源与署名在 `assets/credits/`。

## 对战模式

| 模式 | 画面与席位 |
| --- | --- |
| 单人 1v1 | 在完整画面中挑战一名 CPU，可选择双方角色、难度和地图。 |
| 单人 2v2 | 依次选择自己的角色、CPU 队友和两名 CPU 对手，再选择难度和地图。三名 CPU 使用相同难度。全屏跟随玩家，可切换到队友视角。 |
| 本地双人 1v1 | P1 在左、P2 在右，各有第三人称相机、准星和武装面板。移动以各自画面为准。 |
| 本地四人 2v2 | 四格分屏。左列 P1、P3 为蓝队，右列 P2、P4 为红队。 |
| 线上 1v1 / 2v2 | 每台设备控制一名玩家，使用完整画面和本机 P1 键位或第一只手柄。 |

线上自动匹配优先组成全真人对局。同一模式有人等待满 60 秒仍未组满时，由普通难度 AI 补齐空位。2v2 有两名真人时，两人组队对抗两名 AI；有三名真人时，随机一人与 AI 组队。补位局照常计入真人匹配战绩。好友房由玩家自行组齐。

每队以 6000 COST 出击，2v2 的队友共用战力槽。角色被击破时扣除自身 COST。余额足够时满耐久复活；余额大于 0 但低于角色 COST 时触发 **COST OVER**，再出击耐久为「满耐久 × 剩余 COST ÷ 角色 COST」，向上取整到 1 HP。同帧击坠统一扣费后确定各自的复活耐久。队伍 COST 耗尽即告负，同时耗尽为平局。1v1 限时 240 秒，2v2 限时 180 秒。时间到时先比较队伍 COST，再比队伍剩余 HP 总和。攻击只对敌人造成伤害。

## 操作

| 操作 | P1 | P2 |
| --- | --- | --- |
| 移动 / Step | WASD，同方向双击 | 方向键，同方向双击 |
| 盾防，按住前可延长 | 快点 S，再按 W | 快点 ↓，再按 ↑ |
| 主射，长按 60 帧蓄满，松开释放 | J | 小键盘 1 |
| 格斗 / 特格 | I / U | 小键盘 2 / 8 |
| 副射 / 特射 | O / K | 小键盘 7 / 3 |
| 上升 | 空格或 N，长按持续上升 | 小键盘 5，长按持续上升 |
| 喷射（BD） | 单按逗号 `,` 或句号 `.`，或双击任一上升键 | 双击小键盘 5，或按小键盘 6 |
| 惯性跳 | BD 中松开上升键后再点一下 | BD 中松开再点小键盘 5 |
| 切换锁定目标 / 觉醒 | L / P | 小键盘 4 / 小键盘小数点 |
| 暂停 | Esc | 手柄 Start |

红锁时出招，沿招式允许的取消路线接射击或格斗，即使中途退到绿锁距离，后续攻击仍能追踪原目标。绿锁起手也会沿路线继承绿锁。蓄力射击取消，以及用 Step 或 BD 中断连段后重新出招，都会按当前目标和距离重新判定。

2v2 近战命中后，可以按 L 观察另一名敌人，再按格斗继续打原来的对手。连段结束后，下一次独立出招会攻向当前锁定的敌人。

## 角色与地图内容包

在 Codex 中调用 `$exvsx-create`，或打开[创作 skill](skills/exvsx-create/SKILL.md)。它可以新建内容包，也能向已有包追加条目。[角色流程](skills/exvsx-create/references/fighter.md)覆盖立绘与模型、技能演示、COST 对标和声线试听；[地图流程](skills/exvsx-create/references/stage.md)覆盖地形试玩、Suno 配乐和现成音频导入。官方角色的模型与引擎工作另见[角色工程 skill](skills/exvsx-fighter/SKILL.md)。

内置基础包 `base` 包含 15 名角色和 8 张地图。内置 `arknights` 包提供术师阿米娅和旅行者荧，以及切尔诺伯格和蒙德野外两张地图，首次启动即可在本地与同版本线上房间使用。首页的「内容包」、本地选人页和选图页的「包管理」均支持导入社区 ZIP、导出原 ZIP、启停和卸载。官方包始终启用。选人页可上下滚动包标签，随机和 COST 随机都从当前标签中的角色抽取。导入内容保存在当前浏览器、当前站点的 IndexedDB 中；存储不可用时，包管理会提示本次打开期间有效。清除站点数据前可导出 ZIP。

一个 ZIP 可以只带地图、只带角色，或同时带两种内容。根目录放 `package.json`，也可以在外面多套一层文件夹。以下是角色包的结构。

```text
package.json
fighters/
  harbor_tide/
    fighter.json
    moves.json
    models/pilot.glb
    art/card.webp
  harbor_beacon/
    fighter.json
    moves.json
    models/pilot.glb
    art/card.webp
```

包入口的 `fighters` 和 `stages` 分别决定选角和选图顺序。旧版纯角色包可直接导入。角色代号是整个已安装集合的唯一键。格式为小写英文字母起头，后接小写字母、数字、下划线，最长 48 位。包内重复、和官方重名、和已停用 EX 重名都会拒绝整包。更新同一 EX 可以保留原代号。官方身份由游戏内置目录确定。

```json
{"format":1,"id":"harbor","name":"港湾社","version":"1.0","fighters":["harbor_tide","harbor_beacon"]}
```

每个 `fighter.json` 的 `id` 与目录名对应。素材引用均相对该角色目录。最小例子如下。

```json
{"id":"harbor_tide","name":"Tide","combat":"moves.json","assets":{"standard":"models/pilot.glb","card":"art/card.webp"}}
```

`moves.json` 选择引擎提供的模板，可以覆盖角色数值和单个招式的参数。

```json
{"style":"rifle","stats":{"cost":2500,"hp_max":1600},"moves":{"main_shot":{"damage":80,"startup_ticks":12}}}
```

- `rifle` 沿用雪代的动作和武装，`transform` 沿用莉莉的换装机制，后者还要提供 `assets.altModel`，可通过 `mecha` 覆盖机甲形态招式。两个模板都使用项目既有骨架命名。GLB 内嵌纹理与缓冲区；人形模型支持单网格精度或已有的战斗 LOD，机甲使用 Iron Angel 的双网格及挂点。
- `high`、`banner`、`full`、`altArt` 可提供高画质模型、横幅、全身立绘和变身立绘。配音使用 `voice`（MP3）与 `voiceIndex`（JSON，cue 对应起点秒数和时长）；机甲可另配 `altVoice` 和 `altVoiceIndex`。根字段 `icons`、`altIcons` 按招式槽指定 WebP 图标。缺省图标沿用模板。
- 可调角色数值为 `cost`（2000、2500、3000）、`hp_max`、`boost_max` 和地面、空中移动速度 `move_speed_ground`、`move_speed_air`。每个招式可调伤害、倒地值、起手／生效／收招帧、冷却、弹仓、装填、弹速、射程及红锁距离，具体键见 [EX 格式读取器](web/ex-packages.js)。模板由游戏提供，ZIP 只载入声明数据与素材。
- 官方运行素材位于 `assets/packages/base/fighters/<角色代号>/`，制作母本和旧版素材位于相应角色的 `source/`，发布时跳过该目录。原制作工具使用的旧路径保留为相对符号链接。

### 地图包制作与分享

每张地图在 `stages/<地图代号>/` 中保存自己的 `stage.json` 和素材。将这些目录与清单一起压缩即可分享。可直接导入[双地图示例 ZIP「海峡测绘社」](media/stage-packages/strait-ex.zip)，其中「双岬修船坞」有中央高架和两列船台，「灯标外海」有双灯标和开阔侧翼。两张预览图标出了各自的掩体、边界和出生点。

```json
{"format":1,"id":"strait","name":"海峡测绘社","version":"1.0","stages":["strait_shipyard","strait_beacons"]}
```

地图代号采用与角色相同的小写格式，在所有已安装地图中唯一。已停用包也保留代号。角色与地图的代号分别校验。混合包在同一清单中同时列出 `fighters` 和 `stages`，任一角色、地图或必需文件校验失败都会取消整包导入。更新、启停和卸载均作用于整个包。旧版页面仍打开时，请先关闭旧页面再刷新，以完成浏览器存储升级。

| 地图字段 | 用法 |
| --- | --- |
| `id`、`name`、`callSign`、`brief` | 目录代号、选图名称、战场呼号和地形简述。 |
| `theme`、`palette` | 选择基础包八种场景风格之一，提供六个 `#rrggbb` 颜色。风格提供建筑、光照和环境声。 |
| `radius`、`P1Spawn`、`EnemySpawn` | 战场为正方形，`radius` 是中心到一条边的距离，范围为 24 到 128 米。出生点写作 `[x,0,z]`，为四人赛两侧的队友出生位置留出空地。 |
| `cover` | 最多 96 个掩体，每个写作 `[x,z,宽,深,高]`。末尾可加 `station`、`screen`、`terrace` 或 `garden`。 |
| `breakableCover` | 可选。每项写作 `[cover 下标, 耐久]`，下标从 0 起，每座掩体均可指定一次。耐久为 1–10000 的整数。未列出的掩体永久有效。 |
| `crossings` | 最多 16 个高架通道，每个写作 `[x,z,宽,深,桥下净高,桥面厚度]`。两组地形都可填空数组。渲染、人物移动与射线碰撞使用同一组尺寸。 |
| `assets` | 必填 `preview`（WebP）。可选 `sky`、`skyCompact`、`reflection` 与校园风格的 `architecture`（WebP），以及 `music`（MP3）和顶层曲名 `musicTitle`。所有文件路径都相对本地图目录。省略的环境素材和配乐沿用风格默认值。 |

基础包中的[白帆海洋实习场定义](assets/packages/base/stages/tidal_lock/stage.json)包含各字段和素材的实际例子。地图资源已按图归档，原有制作工具仍可用旧路径。选图页的包标签支持纵向滚动，窄屏可以展开「地图包」。仅含地图的包只在选图页显示标签。

线上匹配和好友房从房间服 `GET /api/official-packages` 获取官方角色和地图清单，创建、加入和排队均校验清单修订号。好友房选图与匹配随机选图都使用该名单，房间服会拒绝客户端提交的 EX 地图。地图布局和素材进入包摘要，客户端会提示版本不一致。好友邀请走同一校验。专用房间服与静态站要使用同一构建，并将 `/api/official-packages` 和 `/api/match-profile` 一并代理到房间服。独立部署后端时将构建产物 `dist/official-rules.json` 与该版服务程序一起部署，或通过 `MATCH_PACKAGE_RULES` 指定文件。官方模型与音频可由静态站提供。

[双角色示例包「港湾社」](media/fighter-packages/harbor-ex.zip) 使用现有游戏素材演示独立角色代号。Tide 可以切换机甲形态，Beacon 使用步枪模板。先构建发布版，再验证 ZIP 分享、跨页插拔和本地实战可运行 `node scripts/verify-fighter-packages.mjs http://127.0.0.1:4174/`。该脚本会打印示例 ZIP 的本地路径。

## 游戏统计

从启用这一版起，打开游戏会计一次访问。浏览器生成的随机标识在本站使用，30 天后轮换。开启「请勿追踪」（DNT）、Global Privacy Control，或在游戏设置里关闭「参与匿名游戏统计」，都会停止采集。直接打开离线 HTML 也会跳过采集。统计库不保存 IP、联机战绩凭据、房间号、输入操作或自定义内容名称。明细保留 90 天。

启动新版游戏服务后，本机运行 `node scripts/game-report.mjs --serve`，打开 [本机统计面板](http://127.0.0.1:4185/)。面板默认展示最近 7 天，可选今天、近 30 天或自定义日期。它只监听本机。也可以直接生成 HTML 或 JSON。

```sh
node scripts/game-report.mjs --days 7 > game-report.html
node scripts/game-report.mjs --from 2026-12-01 --to 2026-12-07 --format json
```

- **访问与时长**按浏览器去重，单人和本地分屏分别统计 1v1／2v2。单机计前台实际对战时间，暂停、选人、加载、结算界面均不计时。分屏只计一台设备。突然关页时可能少计最后 30 秒或更多未送达的进度。
- **联机**由房间服统计，区分自动匹配和好友房。只有进入队列才算排队，所有玩家加载完成才算开战。成功匹配的等候时间从入队算到最后一次组队成功。取消、加载失败、掉线判负、平局单列。好友房中途离开没有胜方。
- **对局分析**可看地图、CPU 难度、角色席次、双方阵容与胜负，以及本报表内各浏览器在各模式的局数和时长。未参与统计的联机席位留空，同一房间只计一场。访客编号仅用于当次报表。日期均按上海时间，局数与时长归入开战日。
- **下次发布**时，前端和房间服须同时包含统计改动。把同源 `/api/analytics` 与兼容入口 `/api/game-analytics` 转发到房间服，保留原始 Host 和 Origin，关闭此路径的代理访问日志。与现有房间服脚本一起部署 `scripts/game-analytics.mjs`、`scripts/analytics-writer.mjs` 和 `scripts/game-report.mjs`。数据写入 `MATCH_DATA_DIR/analytics.sqlite`，独立于战绩库。报表支持 `--db` 指定路径，在服务器上也可用只读方式导出聚合报表。两个入口都支持 POST。用 GET 访问 `/api/analytics` 并在 `X-Visit-Id`、`X-Visitor-Id` 请求头中提供本次访问的两个随机标识，可以确认该事件已落库。统计面板用于本机或运维隧道。
