# 《极光回路》角色工程手册

从项目根目录使用本手册。资产路径中的 `<id>` 表示稳定的 `character_id`，普通人形与其文件同名。Lily 的模型使用形态名。命令中的大写 shell 变量由制作者指向本次的角色、母本和输出目录。烘焙、录制和构建只在实际角色制作阶段执行。

## §1　二游美学与角色辨识

以临湾的生活解释一个可观察的能力。为港务或学院写一次出勤任务、装备如何帮助同伴、能力失效时的危险。用同一款腕部终端、队章接口或救援标记把人放回世界里。参考 `artwork/临湾场域学院-世界观与角色提案.md` 的港区测绘和夜航救援案例。

- **呼号**。稳定 id 用于存档、房间、路由和文件。双语可取 `Display · 中文名`，如 `Yura · 由良`。鲸鱼女仆 `chloe` 的双语呼号是 `DeepSeek · 大肥鱼`。单呼号角色 `eleanor` 使用 `Eleanor`，选人卡另列“埃莉诺”。选人、招式表、HUD、觉醒、战绩和断网版逐屏核对大小写。在最窄视口看左侧 MVP 卡的实际折行、名字与得分的间距，再定名长。
- **脸先于特效**。取无光底色、正面顺光与左右逆光三个对照。在原神式暖肤上，鼻梁与背光侧颊应随头部相对光向平滑翻转，发根下仅留浅影。先修烘死的色斑和错位 UV，再调 `web/portrait-lighting.js` 的二维阈值采样和 `web/fighter-material.js` 的材质响应。白脸、白衣、银扣并排受光时，金属反射只落在扣上。
- **眼神**。保住原眼线、虹膜深浅层、高光形状与唇缝。低角度放大看双睑真正合拢，闭眼时无虹膜残片、睫线锐角和穿模。以 `web/hurt-face.js` 的权重测试 neutral／blink／fierce／smile／hurt。neutral 是零权重，受击形变名为 `hitBlink`。镜像角色应能各自眨眼、笑或受击。
- **剪影**。先看方卡的眼、发饰，继而在无 HUD 追尾图上辨认背部。F91 型可让双马尾在折炮外侧留出空隙，Phantom 型可用披风裂片与实体盾形成不同侧缘。拍武装收拢、完全展开、刚收招三帧。遮去粒子后仍应能从背后读出即将发生的动作。
- **配色**。`web/fighter-colors.js` 的 `fighterPalettes` 以角色 id 配置 `accent`、`shadow`、`glow`、`circuit`，按需加 `circuitPaint`、`solidCircuit`。分别看亮场和极夜下的 UI、人物、发光件，留出敌方红色出手预警。

**服装响应表**　`scripts/bake-wardrobe.py` 依原底图、绑定空间和主导骨，按 mesh／primitive／顶点写四个 8 位权重。以下为纯材质的方向，实际过渡可混合。皮肤、头发归各自着色通道。

| .weave 分量 | 纯材质 RGBA 权重 | 使用位置和实机判据 |
|---|---|---|
| R 金属 | 1 / 0 / 0 / 0 | 暖金饰和定位过的银扣出现窄反光。原脚本只在 Kaiden 指定扣件区识别银色，新盾的银件需按部件或区域标定。 |
| G 织物 | 0 / 1 / 0 / 0 | 白蕾丝、裙褶有宽漫反射和柔弱绒光。旋转主光时衣褶不闪成金属条。 |
| B 皮革 | 0 / 0 / 1 / 0 | 靴面、深色束带保留较宽的低强度高光，拼缝可辨。 |
| A 薄纱 | 0 / 0 / 0 / 1 | 薄袜等沿掠射角微亮。这个字节控制材质响应，镂空或真实透明度另验底图和绘制顺序。 |

## §2　三类原模入库、自动绑定与护脸 LOD

**入库盘点**　保留只读 ZIP、纹理原件、原姿与镜头方向，记录 FBX 版本、轴、单位、三角化前后面数、蒙皮／动画、材质与 UV 配对。纹理命名与网格看似匹配时也要画一张未受光的眼口对照。下表的 B、C 数字来自两份交接 ZIP。后续换版本须重测。

| 类型 | 当次来源与观察 | 进入公共烘焙前的交付 |
|---|---|---|
| A　已绑定 GLB | 参照 `assets/fighters/caster_a.glb` 的 24 个蒙皮关节。记录皮肤、逆绑定、片段名、贴图原尺寸。 | 逐骨映射，验证脚底、肘膝、眼口朝向与挂点。已有合格权重、动画及 UV 直接保留。 |
| B　未绑定 A 姿 FBX | `anime girl 3d model.zip`。10,930 控制点，11,466 个多边形（6,153 四边形），三角化后 17,619 三角，按点索引有 210 岛，一张 4096² BaseColor。预览见右手细剑、银粉双马尾、猫耳、低面数颊线。 | 独立剑与握把、局部细分的脸眼和刘海、按岛约束的 24 骨权重。 |
| C　未绑定动态雕塑 FBX | `tripo_convert_f12a96a9-f43f-44b7-9e21-196114f0f668.zip`。单 Geometry、1,875,386 三角，4K BaseColor、Normal、Metallic、Roughness、RM。预览中双手横握长矛，前后腿错开，披风贴近背、腿和枪。 | 分离武器、补齐手和披风下的表面、原姿拟骨记录、回正 A 姿、保头脸的近景母本与逐档报告。 |

两份 FBX 均无 Deformer。预览中的黑点需在三角面实绘和原贴图中复查。点状预览本身不能判定穿洞。

### 先定坐标和骨架

人形制作坐标为米，+Y 向上、+Z 向前、+X 为角色自身左侧，鞋底 y=0。新角色以 1.62–1.80 m 人体高度为目标，猫耳、杖尖、披风另记包围盒。`View.gltf`／`View.fighter` 会再按包围盒适配普通人形至约 1.9 游戏单位。地标采自进入该缩放**之前**的绑定空间。独立长矛移出身体包围盒后再量。

| 24 骨参考名（大小写敏感） | 工程用途 |
|---|---|
| `Hips`, `Spine`, `Spine01`, `Spine02`, `neck`, `Head`, `headfront`, `head_end` | 8 根中轴与头部标记。照供体层级和局部轴配准。`headfront` 提供视线方向。 |
| `RightShoulder`, `RightArm`, `RightForeArm`, `RightHand`, `LeftShoulder`, `LeftArm`, `LeftForeArm`, `LeftHand` | 8 根肩臂。手部挂点和双手握持随腕，不随世界轴。 |
| `RightUpLeg`, `RightLeg`, `RightFoot`, `RightToeBase`, `LeftUpLeg`, `LeftLeg`, `LeftFoot`, `LeftToeBase` | 8 根腿足。验双脚分别落地、脚跟提起与脚尖离地。 |

这 24 根来自实际 GLB。`web/choreography.js` 的 `rigFor(model, id, animations)` 直接查询 23 个人形骨名。24 骨集合还包括 `head_end`，刘海烘焙会识别它。导出时按各 skin 的 joints 实际顺序索引。短骨架可以没有肩、颈、趾、腰段或头前标记，如由良为 16 骨。新绑定按完整母本制作。Lily 的机甲运行标识为 `mecha_s_mecha`，实际载入 `assets/fighters/iron_angel.glb` 的 18 骨和内建双档，额外读取 `RightBinder`、`LeftBinder`。

- 拟骨时先锁骨长，保留轻微预弯。双膝向前，攻击立姿的极向量为右 (−0.12, 0, 1)、左 (+0.12, 0, 1)，会投影到髋踝连线的垂面。双肘优先沿原肘或握把导向，近共线才用右 (−1, −0.6, −0.35)、左 (+1, −0.6, −0.35) 作后下外侧参考。双手交握、对侧脚抬起时各测一次。见 `web/arm-grip.js` 的 `gripArm` 与 `web/choreography.js` 的 `solveKnee`。
- `poseFighter` 用角色局部方向、程序姿态与 IK 驱动。`readClips` 只取 idle、run、jump、hit_reaction 的四元数轨，跳过根平移／缩放以及 Hips／Armature 的旋转，run 的腿轨用于膝节奏。无片段时以程序姿态实测。原六人素材的 12 段动画属于历史资产规格。

### B　先拆剑，再修近脸与绑定

1. 在 DCC 中保留未三角化的副本，按共享点索引分岛并染临时 ID 色。用剑柄到剑尖的连通性核验右手剑，在侧面与掌心检查归属。把剑移到一旁渲染，手还完整、剑上没有指片才拆分成功。保存握把轴与掌中支点。
2. 给脸、眼角、上下睑、耳缘、刘海与可见发丝建立局部细分组。沿眼线、唇缝、发梢和 UV 岛边界加支撑环或折痕。先局部细分一级，对照正／侧／3/4 面部轮廓，再在折面处加密。保持 face-varying UV、岛边和原图位置。每轮对比无光底图的睫线和眼角。四边面阶段修流线，最后三角化并固定法线。
3. 头发／猫耳随头，裙片、飘带按根部服装归属，左右鞋分别随同侧脚。先锁各岛允许的骨集合，身体连续面沿肩、肘、髋、膝用测地距离平滑权重。不得让空间相邻的马尾吃到手臂、裙片跨腿。按每点最多四个影响裁剪、归一，检查同一表面 UV 缝两侧权重。
4. 左右肩单独抬起，侧身屈膝、极限 BD、抬腕挥剑，再回静止。看发根、眼角、指剑间隙、双鞋和裙底。保留剑的独立模型／挂点，以便 F91 型切换军刀或收起副炮。

### C　拆开雕塑接触面，复原站姿

1. **分界。** 在原姿副本上分别标矛尖、柄两端、两只手、指缝、披风边、躯干与腿的种子面。沿面邻接扩展，参考柄轴和近圆柱截面、曲率折线、UV 岛、贴图色差与法线。检查所有桥接三角，从掌缘划出闭合切环，复制两侧边界、保留各面原 UV。分别移动枪、披风和手，检查漏分的指面或身体碎片。
2. **补面。** 为掌心、指缝、腋下、披风后背和枪杆断口分别重建被遮表面。掌纹按相邻指节走向续拓扑、UV 与肤色。简单机械截口可借 `scripts/socket_caps.py` 的 `sealed_surface` 思路，各部件独立封口、朝向正确、边界继承原权重。复杂凹掌和分叉手指需要人工桥接。拆开后逐件验水密、非流形边、反面及自相交。
3. **Pose Fitting。** 把 24 骨母本放入雕塑原姿，标出髋、肩峰、肘腕、髌、踝、鞋底、双眼和口。先对根和面部定朝向，再沿父子链拟合两条手臂与前冲／后蹬腿，锁骨长与肘膝极向量。用正、侧、顶视复投影关节中心。保存此时的关节世界矩阵、原姿几何与独立挂点。
4. **蒙皮与回正。** 在分好部件的表面按骨段撒种子，用测地距离／热扩散求非负权重。屏蔽指间、腋下、两腿和披风贴身处的跨层传播。关节带渐变，刚性头饰随头，保四权重归一。DCC 内以“目标 A 姿世界矩阵 × 原姿骨世界矩阵的逆”驱动 DQS，双四元数统一符号再混合。两侧分别解旋，在肩髋、肘膝迭代约束骨长、体积和表面翻转。不得用镜像半身涂抹非对称头饰和纹样。
5. **换绑姿。** 将回正结果烘成直立对称 A 姿网格，重算法线、绑定矩阵及 inverse bind matrices。游戏继续按现有 glTF 蒙皮渲染。DQS 用于离线复原。回放到雕塑原姿，叠图量双腕／眼角／膝踝、原始握点与轮廓误差，再测试独立抬腿和空中换边。腋下、大腿内侧、裙摆 360° 均无拉丝、凹陷、翻面才冻结。
6. **Face-Locked 主网格。** 在已回正的高模上锁住整头、五官、精灵耳、头饰、接缝副本和相邻三角。保留这些区域 100% 原生取样及 UV。对躯干、大片披风和飘带非均匀减面，主网格先试约 25–50 万三角。逐区比对锁定点、三角、UV、轮廓。保护区已超预算时记录实际预算，用距离档和实测决定去留。
7. **保图与运行材质。** 归档原 JPEG 字节和各 PBR 通道，核对 RM 的通道语义、法线方向及颜色空间。游戏主底图保留 4096²，在原 UV 上做面部修绘后用无损 PNG 封入 GLB。将原尺寸法线、粗糙度和金属数据无损封入交付 GLB。已有 JPEG 可原字节嵌入。重排金属／粗糙度通道时用无损 PNG，逐通道比对解码像素。人形 toon 走主底图、肤区和 `.weave`。其余 PBR 分量逐件按实际装备材质绑定验证。不要把 roughness、normal 或颜色图直接当四通道服装权重。

**已有工具的适用范围。** `scripts/meshy_fbx.py` 的 `read_mesh` 只取 binary FBX 7400、单 mesh、已三角化、ZIP 内以 texture.png 结尾的图。B 有四边面，两份新 ZIP 均用 JPG。用 DCC 导入并保留 UV、贴图与部件，不把文件改名硬塞。现有工具中没有上面这套任意 FBX 拆武、热扩散与 DQS 回正的一键命令。

- `scripts/restore-fbx-surface.py` 的位置参数为 archive、rig、out，依赖三份特定角色的源脸锚点及已绑定供体。它以位置和法线插值权重。`scripts/restore-chloe.py` 同样接收 archive、rig、out，依赖 Chloe 七部件供体，封口后重排顶点缓存。两者可用来对照表面配准和部件所有权。
- `scripts/import-assets.py` 接收源项目目录，`--fighters-only` 后可跟原六人 id，按指定母本恢复。处理新角色要在独立母本上建自己的入库映射。`scripts/separate_shoes.py` 的 `separate_shoes(doc, blob)` 是修粘鞋的库函数，参考其焊合查询与同侧权重回填。严禁新人形直接用全局 `-si` 暴减面，严禁缩小 4K 原画掩盖 UV 错位。

### 阿米娅的长耳、手指与原模压缩

阿米娅 V2 的 FBX 与底色 CRC32 分别为 `1b1a0ac1` 和 `04e03690`。同名内部文件要验这两个值再套用脸部锚点、贴图和骨架映射。从原始 FBX 的 position / normal / UV 三套索引重建角点。以衣领为界保留原头、双耳和刘海，共 406,272 个原三角。衣领边界在两次身体减面中都锁定，随后独立生成战斗距离索引。标准与高清均使用原 4K 底色分辨率。阿米娅的胜利特写另留 51,654 个手部原三角，在绑定姿态下按各指横截面收细并同步变换法线。袖口和腿脚的归属按焊合 UV 缝后的网格连通性判定，腋下贴合处沿表面距离过渡。检查整屏出击的耳尖、眼睛和抬手，在胜利动作检查袖后长发与手指末端的权重。若 A 姿正确而一挥手就出尖刺，先在抬手帧追查被拉回腰部的顶点。两档 GLB 的 bufferView 长度须按实际简化结果计算，工具有时会比目标少两个三角。

阿米娅的原模构建入口是 `python3 scripts/import-amiya.py <Meshy_AI_Amiya_v2_fbx.zip>`。面部注册后用 `python3 scripts/bake-eyelids.py assets/fighters web/lid-paints.js ak_amiya` 和 `node scripts/bake-fringe-profile.mjs ak_amiya` 单独更新她的派生数据。选角横幅、手势和实战弹体的截图验收见 [角色创作流程](../../exvsx-create/references/fighter.md)。

### 公共烘焙顺序与通过条件

从与新 id 同名的 A 姿 GLB 母本开始。人形交付到 `assets/fighters/<model>.glb`、`assets/fighters/<model>.lod` 和 `assets/fighters/<model>.weave`。普通人形的 `<model>` 为角色 id，Lily 人形为 `mecha_s_human`。使用最终顶点顺序、三角索引和按 primitive 对应的 POSITION／NORMAL／TEXCOORD_0／JOINTS_0／WEIGHTS_0。现有图集工具读取首张内嵌图片作为人形底色并转 RGB。多材质原模须先核对 UV／底图，独立透明发片、蕾丝的 Alpha 要单独保全并验证，必要时适配烘焙器。武器刚体与人形烘焙分开，服装脚本要求对应 mesh 具有 skin。

| 次序 | 操作与真实入口 | 检查输出 |
|---|---|---|
| 1　拓扑 | 对工作副本运行 `python3 scripts/repair-portrait-topology.py "$WORK_GLB"`。脚本原位改索引，仅处理符合条件的短环，扫描薄片裁除按 eleanor 特判。 | 脸颈与拆件截面逐件验边。归档通过的 A 姿副本到独立母本目录。 |
| 2　标定 | 在 `web/face-landmarks.js` 录入 `faceLandmarks` 的两眼／口三维坐标、眼半宽／半高、唇半宽。按额前图量 `lidContours` 的双睑中心、半径、斜率与 `mouthContours` 的唇中心、半宽和斜率。 | 用 `python3 scripts/refine-portrait-atlas.py "$MASTERS" "$CHARTS" --fighter "$ID" --charts-only` 出 768² 正面标定图，复核额发遮挡和非对称眼位。 |
| 3　修图 | 在 `scripts/refine-portrait-atlas.py` 描 `SKIN`，需要补色时定 `REPAIRS`。在 `scripts/iris_pigment.py` 按可见虹膜标 `STUDIES`。主脚本内部调用 `polish_irises`。运行 `python3 scripts/refine-portrait-atlas.py "$MASTERS" assets/fighters --fighter "$ID"`。 | 输出同名 GLB、内嵌原尺寸 PNG 和逐点肤区。每次回到母本，禁止在上一轮锐化图上继续烤。 |
| 4　闭眼与刘海 | 在 `scripts/bake-eyelids.py` 的 `EYES` 标真实睫缘。运行 `python3 scripts/bake-eyelids.py assets/fighters web/lid-paints.js`，随后 `node scripts/bake-fringe-profile.mjs`。 | 前者按 EYES 重建全表 `lidPaints`，后者据全部 faceLandmarks 投影 64 列轮廓，生成 `web/fringe-profiles.js` 的 `fringeProfiles`。完整保留既有人物。 |
| 5　距离索引 | `node scripts/bake-main-lod.mjs` 遍历人形 GLB，调用 `scripts/portrait-lock.mjs` 的 `portraitLocks`，同名 `.lod` 保存 LOD1/2 索引等数据。 | 内置锁区是脸前椭圆及关联三角。新精灵耳、头饰超出时，补专属保护区或保留原面部件，并将其纳入逐档解码断言。 |
| 6　服装与小分屏 | 全量调用 `python3 scripts/bake-wardrobe.py` 扫描已有 `.lod`，从对应 GLB 写 WRB1 的 `.weave`，随后自动执行 `node scripts/bake-small-seat.mjs`。 | 后者读取 GLB、LOD 和掩码，生成含小座索引的 WRB2，同名覆盖。若要先单烘材质可调用 Python 的 `bake(path)`，但首次批量建角必须先有 LOD。用现有入口无需再跑一次小分屏。 |

`scripts/bake-portrait-lod.mjs` 目前专读由良并产出 `assets/fighters/yura.near`。新角增加近景专档时须同时扩展烘焙、`loadMainLods` 和字节清单。主 LOD 跳过自带 morph targets、无 skin 或少于 30,000 个索引的 primitive。B 的 210 岛若全拆成微型 primitive，可能得到空 `.lod`。可按同一材质与蒙皮合批，保留岛的权重边界，确保主网格进入护脸烘焙，细小独立件可保持原索引。用可解码的紧密顶点流验证，任意顶点重排后重建全部顶点相关数据。

**360° 放行**　从游戏相机固定 tick、姿态、视场、距离与灯光，实拍正面、左右 45°／90°／135°、背面、高低机位，另补顶、底视角。先以绑定姿态拍全身，再以抬臂、挥剑、持盾、跨步逐件复拍。五态各留原帧，固定表情扫光 −65°、−25°、+25°、+65°。按 §6 的采集和审图命令操作。

逐 primitive、逐可拆模块在各自空间按重合位置统计无向边。一面引用为开放边，超过两面另记非流形。对脸颈、掌心和应封闭的实体截面，验收表填入修前／修后边数，目标 **0 open edges**。设计为单层的发片、裙缘另列边环、位置和截图。分离后再验，整模焊合会把两个相对的敞口误算成闭合。Phase A 的 Chloe 七件各自为零，历史 Suzune 等仍有开放衣缘。报表、各档锁点和逐张实拍须同时通过。

## §3　立绘三件套与五幕英雄演出

**ImageGen 输入顺序**　第一组放最终 GLB 的正脸、3/4、背面和武装两态，注明哪些细节以模型为准。第二组用已定稿角色校准画风和构图。把双眼、发色、左右装饰、持械手、鞋型写进同一段角色说明，三张共用。提示词明确单人、无文字／标志／边框，透明稿要真 Alpha。每张回对正、背模型，防止持械手或披风扣被画反。

| 产物与次序 | 构图和裁切 | 实机检查 |
|---|---|---|
| ① `assets/selection/full/<id>.webp`，1024 × 1536 | 透明全身竖幅。冠顶约 3%，双眼约 17%，近鞋底约 96%。保发尖、双鞋、手势、枪尖，肢体间隙透明。 | 解码导出 WebP，查四条最外边 Alpha 全为 0。对深浅两底看晕边，在卡栏上方同时看到脸、手与招牌装备。 |
| ② `assets/selection/<id>.webp`，包内 `assets.banner`，3:2 | 用定稿脸单独画角色所属场景，人物靠右，左 1/3 留低对比暗部给菜单。基准为 1536 × 1024，高像素密度屏可导出 3072 × 2048。 | 按目标视口高度与 DPR 检查真正显示的像素，在 P1 和对手页检查耳尖、脸、持械轮廓与文字。 |
| ③ `assets/selection/cards/<id>.webp`，448 × 448 | 从清晰定稿横幅选方裁框，保完整双眼、额前识别点和少许肩线，记录原像素 x、y、边长。 | 在选人网格、队友卡、锁定 HUD 按实际尺寸看。觉醒卡使用透明竖幅，另量其眼位百分比。 |

两张脸在小卡和必杀特写中应能互认。把参考图顺序、实际提示词、原版与导出尺寸、Alpha 和裁切坐标追加到 `artwork/generation-prompts.md`。Chloe 的 17% 实测值和 Eleanor 的方卡原裁框可在那里复查。

| 幕 | 真实入口与时刻 | 必拍画面与修正 |
|---|---|---|
| 出击 | `web/action-camera.js` 的 `heroBeat`，出击 age 0–35。`web/hero-portrait.js` 的 `portraitAnchor`、`placeHeroLens` | 正侧 3/4 实拍双眼与装备边。Chloe 调开肩一侧，Yura 略拉远。新角按盾、长发和肩炮单定。保存第 35、36 帧，底层追尾继续跟踪，切回时不翻轴。 |
| 觉醒 | `web/awakening.js` 的 `BURST_STOP_TICKS` 为 48。前 15 演出帧 3D fierce，`web/burst-cutin.js` 的 `makeBurstCutIn` 接 2D 全觉 OVERBURST／半觉 EX BURST。 | 固定同次觉醒拍 14、15 两帧，检查眼内高光、实机脸与立绘配准、对手与队友视口。模拟停表不侵占输入。 |
| 必杀 | `heroBeat` 只在起手前 min(10, startup_ticks) 帧给特写。释放回到全场。 | **逐帧验近裁面**。在 `web/view.js` 中英雄镜头看 layer 1，舞台与人物可见，前景战斗粒子留在 layer 0。绘制后恢复 lens mask。盾、披风、束炮和全屏后效逐个开关，贴墙、仰角、窄分屏仍见眼口。交同 tick 的起手与释放图，光束穿近裁面导致的泛白必须修复。 |
| KO | `web/finish-shot.js` 的 `createFinishShot`。决定性接触停 3 帧，解体点有约两显示帧斩线。 | 留接触、停顿后第一帧与解体，慢镜沿击飞方向。关闭闪帧复测减少动态效果，区分 TIME UP、双 KO、胜负。 |
| 结算 | `web/result-board.js` 的 `featuredPilot` 选胜队 MVP／席位。`web/main.js` 的 `results`、`drawVictory` 使用独立展示时钟。 | 右侧活体 WebGL 角色 smile、呼吸、自然眨眼。左侧分数取真实对局。等计分完成，再拍微笑、完全闭眼和睁开三帧，核对胜者、呼号及 UTF-8 中文排版。 |

## §4　EXVS2／MBON 手感与星之翼式武装

以一局中的**选择**设计招式。对手看见哪一处机构开始运动，哪一拍仍能 Step、格挡或绕后，出手方猜错付什么代价。用一个真实输入序列和一次敌方成功反制来解释每个卖点。

**八槽与分流**　`main_shot`、`charge_shot`、`sub_shot`、`special_shot`、`melee`、`melee_2`、`melee_3`、`special_melee`。N 格为三段，前格、横格（左／右各有路线）、后格按锁定方位取向。`web/melee-branches.js` 从 `styles` 与 `web/melee-routes.js` 的 `routeBeats` 建立 branches／nextMelee。觉醒二次按下派发独立 ultimate。在 HUD 展开取消路线时要显示实际可达段。

**时序与收益**　逐格记录按下／松开、startup_ticks／active_ticks／recovery_ticks、位移曲线、发射点、射界、追踪截止、每接触伤害与 down_value、硬直、取消窗、弹数与装填。以 `applyCombatPacing` 调整后的数据核对。命中停顿参考 `web/impact-timing.js`，普通接触轻格／重格／终结的基准停顿为 5／9／13 tick，可有招式覆写。按住同一键与停顿里只按一次需能区分。盾、虹 Step、BD 和合法派生的缓冲待解冻才按条件执行。

`web/ranged-rules.js` 的 `DOWN_LIMIT` 为 100。分别测单枚擦中、多枚全中、照射每跳、末段提前取倒。记录第一次变黄锁的 tick。确认派生守住原目标和可追击状态，命中才折返、挥空走完收招，期间可被墙或换高差打断。用实际按键走一次，核对弹药只扣一次、切目标无免费瞬移、未命中不吞下一次输入。

**两份待制作原型**　以下是将用户指定原型翻译为本作输入的设计样例，数值需在真实对局定稿。限时模式可在同一套八槽内换行为。只有加入独立 kit 才增加基础槽总数。

| 玩法 | 可读的装备与输入设计 | 对手解法与专项断言 |
|---|---|---|
| F91 型，机动截击 | 双马尾外侧的 VSBR 折炮在 CS／特射前伸，双炮口指向同一瞄准线。主射留作短点射。副射用旋转光束军刀格挡推进。特格进入限时 MEPE，短促换位产生残影，仪表显示剩余与结束代价。 | 贯穿设计写明可穿目标数及掩体边界，定向后横移能躲。军刀只挡规定射界，侧后绕击有效。测同一发追踪弹在残影切诱导后沿旧向继续，新发可按规则再锁，本体仍可被手动预判命中。测时间耗尽、冷却、击坠和重生。 |
| 海盗 Phantom 型，盾反突击 | 让精灵长矛和实体盾共用披风的叶片纹样。副射正面盾冲，格挡／命中分流到反击。强化时“幻影之光”绿焰沿披风外缘展开。蝶翼破坏者以可见的收拢／展开切换多段武装。蜃气楼鸟变形突进有独立起飞、承诺方向和落地收势。 | 盾面朝向决定防区，背后格斗、侧射或允许的爆风可打断。分别测挡住、冲中停步、冲空过冲、墙前收势。强化标明消耗、持续、退场和空窗。诱其突进后横 Step，确认来不及回头追第二次。绿焰避开对手预警与脸部特写。 |

`web/attack-radar.js` 按最终相机轴指示来袭，黄标被锁、红标向本席发动有效攻击。准星黄锁另指保护等状态。用敌方视角看锁定转向、起手、生效、收招，站在明亮场地也能读射界。穿身连段在左右换座、贴墙、上下交错、四分屏中测 `web/steady-lens.js` 的稳轴，检查地平线、刹车时的追尾距离与头肩扭转。对照关闭动作镜头和系统减少动态效果，玩法反制窗口一致。

## §5　日语配音与武器拟音双轨

**从事件反推录音表。** `tests/audio.test.mjs` 对每套有 melee 的 moves／mecha 遍历八槽，再从 front、left、right、back 沿 nextMelee 走到底，按 `web/fighter-audio.js` 的 `fighterLine` 返回值查找 `vo_` 键。以下是当前普通人形的录制清单。

| 类别 | 应交事件键 |
|---|---|
| 上下场及受击 | `vo_sortie`、`vo_respawn`、`vo_hurt`、`vo_down`、`vo_ko`、`vo_awaken`、`vo_ultimate`，以及格挡 `vo_block`。 |
| 武装与派生 | `vo_main_shot`、`vo_charge_shot`、`vo_sub_shot`、`vo_special_shot`、`vo_melee`、`vo_melee_2`、`vo_melee_3`、`vo_special_melee`、`vo_front`、`vo_left`、`vo_right`、`vo_back`、`vo_finish`。中间段按 meleePose 等实际返回值复用本人的录音。另录机制专键，如 Yura 的 moonReturn／moonFinish、Iron Angel 的机甲武装口令。 |
| 变体与情境 | `vo_main_shot_2`、`vo_melee_alt`、`vo_hurt_2`、`vo_down_2` 依连续事件轮换。补 `vo_select`、`vo_victory`、`vo_defeat`、`vo_pinch`、`vo_awaken_ready`、`vo_kill`、`vo_ally_down`。 |
| 独立音效 | cast 库必须含 `fx_hit`。按武器制作射出、挥动、重击、照射或盾挡等已注册的键，在 `scripts/audio/weapon-foley.json` 给出时长、发声材料和动作。落到实际命中、被挡、释放事件。 |

`fighterLineCandidates`／`availableLines` 按当前人物索引取可用变体，优先专录情境键。旧库缺参加选人或胜利语音时可回退 sortie，pinch 可回退 hurt。回退只为运行兼容。新角交付要命中自己的专键，不能拿别人的声音或空白片段过门。由良语音和七个专效有独立 WAV 库，而 cast 仍验 `fx_hit`。

**有 ElevenLabs 凭据。** 用 `test -n "$ELEVENLABS_API_KEY"` 探测是否配置，不输出密钥。先在 `scripts/audio/roster-lines.json` 登记真实 voice、voice_id、model_id、language_code、voice_settings、逐句 lines 与同键 tts_lines，参考现有日语读音和情绪标注。仅生成主射、受击与觉醒的小样，交给作者试听。作者选定后再按本次 id 制作整套。

```sh
python3 scripts/audio/voice_qc.py "$ID"
python3 scripts/audio/roster_studio.py foley
python3 scripts/audio/roster_studio.py master "$ID"
```

`voice_qc.py` 经 `scripts/audio/voice_takes.py` 生成或复用 take，用本地 MLX Whisper 核日语读音、念出指令、静音、削波及高潮反差。必要时以 `--model` 指向已有多语模型目录。`roster_studio.py voices` 是整批演员的入口，`foley` 也遍历完整拟音表并跳过已有母带。只制作单角时先核对缓存，或按 `foley_jobs()` 筛本角色再调用 `render`。现有 `verify` 还依赖历史换声审计数据。新角以实际新录音和解码指标建证据。

**作者选择备用声源时。** 先探测已安装的本地日语神经声库和模型，试听短促主射、轻伤、完整觉醒句。有网络时也可探测 `command -v edge-tts`，用 `edge-tts --list-voices | rg 'ja-JP'` 获取当时可用声线。edge-tts 使用在线服务。离线场景用已安装的本地引擎。F91 型可试清亮、快起音和短尾，Phantom 型可试沉稳中低区、较慢重音。为两人分别选声，记录提供方、真实 voice id、速率、音高和日语读法。对不接受表演标签的引擎只送可朗读台词。[edge-tts 官方用法](https://github.com/rany2/edge-tts)

```sh
edge-tts --voice "$JP_VOICE" --rate="+5%" --pitch="+4Hz" --text "$JP_LINE" --write-media "$RAW_TAKE"
ffmpeg -i "$RAW_TAKE" -af "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=7" -ar 32000 -ac 1 "$MASTER_TAKE"
```

该参数是首轮试听起点。检查轻声子音、尾韵，长句可按两遍测量做 −16 LUFS 响度归一，短促喊声须以有效段 RMS、峰值与监听补判。−16 LUFS 是本批备用母带的参考，现有 `trim_take` 按事件做 RMS 和起音处理。高潮保留比常用句更强的表演。用本地录制、原创合成或可用的成品素材制作武器专声，分别试听盾面撞击、双炮机械展开、刀刃旋转的瞬态和衰减。

备用轨同样先将台词、真实声源及专效登记到 roster-lines.json、weapon-foley.json。普通新角按 `voice_takes.target(id, cue)` 存入 `MASTERS/roster_v3/<id>/<cue>.mp3`，语音文件名使用裸事件名，例如 sortie.mp3。拟音按 `source_for` 存入 `MASTERS/roster/<id>/fx_hit.mp3` 等位置。用相同的 `master "$ID"` 输出 `assets/audio/cast/<id>.mp3` 和 `assets/audio/cast/<id>.json`。不要给本地声源造 ElevenLabs 请求回执。用本地识别、读音复听、声源／参数清单与解码门禁记实。独立索引为事件 → [起点秒, 时长秒]，切片有序、非零且不重叠。用 ffmpeg 解码，检查峰值 <0.999、首次达到 0.015 在索引起点 4 ms 内，短句轮换、长句从属说话人，2v2 同一事件只播一次。

`scripts/audio/master_yura.py` 是独立库的可复查实例。现行版读取 yura_v3 的语音 take 和 yura_v2 的七条拟音，写 `assets/audio/yura.wav`、`assets/audio/yura.json`。历史由良实机路线见[生产案例](production.md)。

## §6　注册链、显存回收与发布门禁

### 按消费者注册

| 接入面 | 从这些入口核对 |
|---|---|
| 定义 → 模拟 → 联机 | 官方角色放进目标包的 `fighters/<id>/`，在 `package.json` 的 `fighters` 登记。客户端与房间服从同一组官方清单载入完整战斗定义，再经 `prepare(data,{legacyRoster:false})` 得到实战数值。按角色核对 HP、COST、BOOST、觉醒参数与形态，验证两端使用同一规则版本。社区角色按内容创作 skill 的模板覆盖和本地验收流程交付。 |
| 技能与命中 | `web/skill-travel.js` 的 `prepareSkill`、`selectSkill`，`web/ranged-rules.js` 的 `prepareRanged`，`web/melee-branches.js` 的 `prepareMeleeBranches`／styles，`web/melee-routes.js` 的 `routeBeats`，`web/awakening.js` 的 finishers／`makeAwakeningSkill`，最后由 `web/combat-pacing.js` 的 `applyCombatPacing` 整理实际时间。新判定接入 `Match` 和 `web/weapons.js` 的 `dispatch`／`advanceWeapons`，盾防参照 `web/shield.js`。 |
| 动作与实体武装 | `web/choreography.js` 的 standing、carriage、`rigFor`、`poseFighter`，`web/move-style.js` 的 `motionFor`，`web/skill-choreography.js` 的 `skillBook`／`scoreFor`／`sequenceAt`，`web/directional-choreography.js` 的 `directionalScores`。在 `web/held-gear.js` 的 `buildGear`／`placeGear` 定挂点，按需新增服装、折炮、盾、矛或残影的构建与逐帧绑定。连续动作通过 `web/fighter-motion.js` 的 `FighterMotion` 采样。 |
| 战斗画面 | `web/skill-fx.js` 的 `buildSkillFx`／`placeSkillFx`，`web/projectile-models.js` 的 `projectileModel`，`web/projectile-beam.js` 的 `beamDyes`，`web/weapon-ribbon.js` 的 `ribbonStyles`，`web/hit-impact.js` 的 `characterElements`／`impactThemes`。新武器从实物枪口／刃尖出发，专属粒子按真实交互接入 `web/view.js` 的 `events`、`updateEffects`。 |
| 人物表面与距离 | `web/fighter-colors.js` 的 `fighterPalettes`，`web/fighter-material.js` 的 `fighterPalette`／`dressHuman`／`dressEquipment`（Iron Angel 用 `dressArmour`）。核对 §2 的 faceLandmarks、lidContours、mouthContours 和生成的 lidPaints、fringeProfiles。`web/head-region.js` 的 `headFrame`，`web/hurt-face.js` 的 `bindHurtFace`、`expressionPose`、`poseHurtFace` 与 `web/main-lod.js` 的 `loadMainLods`、`bindMainLod` 共用最终模型。 |
| 摄影与 UI | `web/action-camera.js` 的 `cameraProfiles` 以形态为键，`heroBeat` 分配特写。按 §3 接 `placeHeroLens`、cut-in 的 eyes 百分比、KO、胜方展台。`web/main.js` 的 roster 来自 Object.keys(data.roster)。titles／tips 随 roster 顺序排列，roles 按 id，单呼号配 fighterTranslations。检查 `pick`、`selectionPortrait`、`launch`、`results`，窄屏样式和呼号大小写见 `web/ui.css`。 |
| 面板、AI、声音 | `web/armament-hud.js` 的 `skillRows` 中补 moveNames、combo 八行及 `skillResources` 所需机制显示。`web/ai.js` 的 `Cpu.chooseAction` 内有按 id 取值的 profiles。调五档距离、弹药、强化和反制决策，Nightmare 专有判读按实际机制扩展。`web/audio.js` 的 `AudioBus.prepareFighters`／`loadFighterBank` 载入本席资源，`web/fighter-audio.js` 处理发声优先级与候选，按 §5 交语音和拟音。 |
| 名单 → 读取 → 发布 | `web/match-loading.js` 导出 `MatchLoading`、`rosterAssets`、`fighterFiles`、`evictInactive`、`recommendedQuality`。`web/assets.js` 的 `readAsset`、`assetUrl` 负责 HTTP、压缩离线成员和实际字节。按 §2 命名的普通人形自动列入。新增随形态文件要同时在清单和实际加载器登记。`scripts/package.mjs` 复制发布目录、重烘 LOD 与 cavity，排除旧 mecha_s_mecha.glb。`scripts/offline.mjs` 将发行成员分别 gzip 内嵌，art 目录跳过、credits 另行嵌入。 |

**Loading 与资源所有权。** `View.load` 先取本局 `rosterAssets(ids)` 的集合，Lily 需要人形与 iron_angel，镜像席位只算一份。第一阶段等舞台、反射和核心效果。第二阶段对未缓存模型列出 GLB、支持 meshopt 时的 LOD／weave 以及由良的 near（Iron Angel 只列 GLB）。`readAsset` 对分块读取回报已收字节，未知长度到 EOF 才计该文件完成。离线也按解压字节统计，保留压缩成员可复赛。三个阶段各占进度条三分之一，第三阶段等音频、立绘和着色预热，简报下首帧就绪后才出击。检查冷热启动、零新增模型与中途退出。

`View.gltf` 缓存源资源的 Promise。`View.fighter` 克隆席位。`View.reset(active)` 仅保留下一局仍需的源。过期的异步加载在完成后释放，重赛复用对手。区分源几何、共享索引／骨权重／材质贴图、实例动态位置流与临时特效。照 `web/hurt-face.js` 的 compactOwners 按源追踪活实例，最后一席退出时让 Three 看到完整属性和索引并触发 dispose。镜像先退出的一席不能提前删缓冲。自定义 Shader、纹理、骨骼、RenderTarget、LOD 页、阴影、RenderList 和可关闭的 ImageBitmap 各自随所有者释放。临时物参照 `disposeTransient`，源退出参照 `disposeAsset`，整个上下文销毁走 `View.dispose`。

**退出对局的判据是同一渲染器空缓存、2 张共享纹理／4 个缓冲。** 记录 live 数量及逻辑分配字节，复测时不得逐局增长。Phase B 的空载记录为纹理 73,728 B、缓冲 140 B。显卡驱动的物理驻留量与这些逻辑分配数分开报告。8 槽镜像须覆盖两个实例、任意先退、最后一席退、重复 dispose。WebGL1 限 8 槽按实例走稀疏 CPU 表情，16 槽和 WebGL2 检查原生 morph。实链 attribute 位置分别小于 8／16，记录页面、控制台、GL、着色器链接错误和上下文丢失数。

自动画质用 MAX_TEXTURE_SIZE 和可选 deviceMemory 取 0.75／1／1.3（流畅／标准／极高）。检查手动覆盖、无内存提示、天空／阴影／drawing buffer 随档变化，三个档位都保留人物原生底图与表情。

### 扩阵容时的单测清单

官方扩容时按当前包清单载入，经 `prepare()` 取得角色与形态。从各角色 moves 和 mecha 的键数计算实际基础槽总数。下表保存了早期 12 人、13 形态、104 槽版本的断言位置与历史数值。维护时读取当前测试断言和本次实际阵容。制作本地 EX 时只验证其导入与对局行为。

| 固定断言位置 | 扩张时具体维护 |
|---|---|
| `tests/combat.test.mjs`、`tests/battle-presentation.test.mjs` | 前者断言 12 人和两套字典合计 104。后者遍历实际形态、验每招姿态后断言 count=104。同步题名和总数。combat 中另外六份历史导入模型各有 12 段 clips，与人数无关。 |
| `tests/chloe.test.mjs`、`tests/lily.test.mjs`、`tests/selene.test.mjs`、`tests/knight-x.test.mjs`、`tests/pyro-f.test.mjs` | 各有全 roster 的 moves + mecha = 104。保留各角色自身槽位、招式效果及阈值。 |
| `tests/melody.test.mjs`、`tests/rin.test.mjs`、`tests/suzune.test.mjs`、`tests/yura.test.mjs` | 同样显式校验合计 104。维持每套八槽和各自的派生、共用弹仓断言。 |
| `tests/eleanor.test.mjs`、`tests/polearm-z.test.mjs` | Eleanor 验 forms.length=13 和 Array(13).fill(8)。Long Yan 验 kits.length=13、每套八槽。两处题名也提 104。 |
| `tests/combat-pacing.test.mjs`、`tests/combat-release-cadence.test.mjs` | 全形态节奏 forms.length=13，实际释放量测 timing.length=13。后者通过 `scripts/measure-combat.mjs` 采样，按新角觉醒类型及武装链重新核 burstLinks=27 和 detached=2 各自是否变化。 |
| `tests/action-camera.test.mjs`、`tests/character-rsi-core.test.mjs` | cameraProfiles 的键须等于形态集合，独特 profile 数当前 13。逐人光束 beamDyes 的键等于人数，刀带每人可读，命中火花几何采样的 positions.size 当前 12。新增摄像和命中风格要在实机可辨。 |
| `tests/audio.test.mjs` | 12 位演员加播报员的不同 voice_id 当前为 13。维护每个 id 的全 kit／四向链、情境／变体、fx_hit、语音与拟音全集解码检查。文件开头的 13 首 BGM 属音乐目录。 |

**随数据遍历的测试**也需要新角证据。`tests/melee-branches.test.mjs` 验各方向命中、停顿缓冲及地空路线，按机制归入后格等适用的角色子集。`tests/awakening.test.mjs` 验每形态的独立终结技、二按和伤害。`tests/ranged-rules.test.mjs` 验使用情境中的倒地与取消。`tests/hurt-face.test.mjs` 遍历人形与双档机甲。`tests/face-highpoly.test.mjs` 遍历地标核 LOD1／2 和小座锁点，4K 和高模下限表要填适合该角色的真实预算。`tests/phase4-rendering.test.mjs` 检查 fringe 与地标的键集（标题含 twelve），`tests/phase5-rendering.test.mjs` 验逐 primitive 服装权重，`tests/render-lod.test.mjs` 要求每个人形有非空可解码距离档。`tests/cinematic.test.mjs` 覆盖字节、缓存、8 槽镜像资源所有权和英雄镜头。

为新角另加专项测试。B 应测单手剑的挂点、马尾与手臂权重隔离、折炮收放／发射点和残影切诱导。C 应测掌心与武器逐件闭合、耳尖锁点、左右膝弯向、盾前后判定和强化退出。两者都测八槽四向、按键边沿、命中／挥空／黄锁／墙、镜像独立表情、抢占语音和中断清理。历史短骨架、原六人 run clips、Chloe 拆件等子集测试仅按新角实际结构扩充。

### 实拍与发布命令

新增角色、变身或武器特效时，除下列固定镜头预算外，还应在可操作的对局中验证技能首发、重复施放和 LOD 切换的帧间隔。[性能优化准则](../../../PERFORMANCE.md)

性能测试和下列内存实测使用本地 Chrome 的 ANGLE Metal 路径。换平台时记录经验证的图形后端与实际 GPU。角色制作阶段从项目根目录另开终端 `npm start`，采用服务实际 URL。先将新 id 加入下列取景与负载清单。`scripts/capture-material-rsi.cjs` 的 reviewRoster、`scripts/audit-character-rsi.mjs` 的 forms、`scripts/face-review-sheets.py` 的 ROSTER、`scripts/audit-face-phase-a.mjs` 的 pilots／资源指纹。`scripts/verify-battle-rsi.cjs` 的选人画廊显式断言 12。拼表中的 Iron Angel 有单独光学表情，维持其位置／分组。在新的审查目录重建当次证据。拼图和审计的历史根目录硬编码，复用时要定向到本次目录或独立工作副本，保留旧报告。

显存脚本的 order 固定六人轮两遍、断言 12 次 reset。补新人后按实际阵容长度调整循环比较，并保留同阵容零请求测试。`scripts/profile-cinematic.cjs` 默认点选 Eleanor 对 Rin，面部发布脚本默认检验四人，演出发布脚本检验五人，首场由 DeepSeek · 大肥鱼对战 Eleanor。保留原回归并增加新角用例（含新角获胜的取景），这些命令自身不会自动挑中新角。下列为现有入口及真实参数。

```sh
# 开发服已启动。在同一终端按组执行，性能采样时只运行一个浏览器任务。
BASE=http://127.0.0.1:4174
OUT=$(mktemp -d)
FILE_URL=$(node --input-type=module -e 'import {pathToFileURL} from "node:url"; console.log(pathToFileURL("Aurora Circuit.html").href)')
npm test
node scripts/capture-material-rsi.cjs "$BASE/" "$OUT/face" face-audit
node scripts/capture-material-rsi.cjs "$BASE/" "$OUT/orbit" face-orbit
node scripts/capture-material-rsi.cjs "$BASE/" "$OUT/gl16" face-compat16
node scripts/capture-material-rsi.cjs "$BASE/" "$OUT/gl8" face-compat8
node scripts/verify-face-release.cjs "$BASE/" "$OUT/face-ui" ui
node scripts/verify-battle-rsi.cjs "$BASE/" "$OUT/gallery" gallery
node scripts/verify-battle-rsi.cjs "$BASE/" "$OUT/mobile-portrait" menus-portrait
node scripts/verify-battle-rsi.cjs "$BASE/" "$OUT/mobile-landscape" menus-landscape

node scripts/verify-cinematic-memory.cjs "$BASE/" "$OUT/memory"
node scripts/verify-cinematic-memory.cjs "$BASE/" "$OUT/memory16" - 16
node scripts/verify-cinematic-memory.cjs "$BASE/" "$OUT/memory8" - 8
node scripts/profile-cinematic.cjs "$BASE/" "$OUT/memory"
node scripts/capture-material-rsi.cjs "$BASE/" "$OUT/portraits" face-profile
RSI_BENCH_SAMPLES=360 RSI_MEASURE_STORAGE=1 node scripts/verify-battle-rsi.cjs "$BASE/" "$OUT/battle" bench1080
RSI_BENCH_SAMPLES=360 RSI_MEASURE_STORAGE=1 node scripts/verify-battle-rsi.cjs "$BASE/" "$OUT/grid" bench-highpoly

npm run build
npm run offline
node scripts/verify-cinematic-release.cjs "$BASE/dist/index.html" "$OUT/release"
node scripts/verify-cinematic-release.cjs "$BASE/dist/index.html" "$OUT/release16" 16
node scripts/verify-cinematic-release.cjs "$BASE/dist/index.html" "$OUT/release8" 8
node scripts/verify-cinematic-release.cjs "$FILE_URL" "$OUT/offline"
```

| 门禁 | 从证据判断是否放行 |
|---|---|
| 战斗／UI | 全量单测及新角专项全绿。真实按键从选人到出击、技能、觉醒、必杀、KO、结算。覆盖敌我、镜像、2v2、桌面和手机横竖屏。改动共享模拟时检查联网选人与同步。 |
| 视觉 | Playwright 抓真实画布与 UI，保存三段 Loading、选人三件套、出击切追尾、技能预备／接触、觉醒 3D→2D、必杀起手与释放、KO 停顿与斩线、胜方 smile／闭睑、§2 的 360° 与五态图。对每张原图使用 `view_image` 逐张检视。验收记录写角色、舞台、帧、视角与发现的问题，修后同机位复拍。 |
| 截图证据审计 | 按历史目录结构备齐固定 tick 原帧、性能记录与匹配本次发布物的散列后，用 `python3 scripts/face-review-sheets.py`、`python3 scripts/face-review-sheets.py stages` 拼图，再用 `node scripts/audit-face-phase-a.mjs` 校验。审计读取已有证据和指纹。零开放边的拓扑报告与实际网格单独计算。 |
| 生命周期／兼容 | 查三个 memory-after.json 中所有 reset 行及 direct 最后一行，逐一核对空缓存、2 纹理／4 缓冲、字节不增长。脚本自动比较多轮平台值，还要检查绝对底数。复赛只复用仍在场的源，换人、镜像、重置、释放 pending 均无泄漏。两档 WebGL1 实链、渲染、退场均通过，注明 8 槽是限槽复测还是真旧设备。 |
| 性能 | 极高档 1.3、浏览器视口与 GL drawing buffer 均为 1920 × 1080。脸部、连续演出／活体胜利、多光束、交叉火力、四分屏含四高模各预热后采 360 RAF 与有效 GPU 查询。按总帧数／总时间算 FPS，按 Phase B 标准报 60.00、最长 RAF <20 ms、GPU P95 <16.67 ms。报告机器与失败轮次。profile 脚本记录数据，需另核阈值。 |
| 发布 | `npm run offline` 会再次构建。对 `dist/index.html` 走普通菜单，对 `Aurora Circuit.html` 用 file URL（脚本创建断网浏览器上下文）。两版均选到新角、加载实有声音／贴图、进入战斗及结算。0 外部请求、0 非主动中断的请求失败、0 页面／控制台／GL 错误、0 上下文丢失，单文件不读旁文件。归档实际测试数、资产散列、LOD／显存预算和截图。 |
