# 《极光回路》实拍入口

下列路径相对于项目根目录。其他角色替换包、角色和地图标识即可；动作名和素材名以对应包的清单为准。

| 要找的内容 | 从哪里入手 |
| --- | --- |
| 招式、地形、BGM、语音 | `assets/packages/<包>/package.json`，再读 `fighters/<角色>/moves.json` 和 `stages/<地图>/stage.json`。阿米娅的地图曲在 `assets/packages/arknights/stages/ak_chernobog/music.mp3`，角色语音事件表在 `assets/packages/arknights/fighters/ak_amiya/audio/voice.json`。 |
| 实机机位与采集 | 用 `npm start` 启动项目。参考 `scripts/capture-character-rsi.cjs` 的本地渲染入口与 `scripts/capture-action-camera.js` 的动作触发和同帧双机位抓取。它们是截图参考；连续镜头应按模拟 tick 推进，在每个目标帧渲染后采集，再按剪辑帧率编码。 |
| 原模与实际显示精度 | `scripts/meshy_fbx.py` 能读取本例原始 FBX 的网格和纹理。参考 `scripts/import-amiya.py` 的骨骼绑定。发行导入还包含雕形、减面和打包步骤；为特写生成独立的拍摄资产，保留来源三角形、法线、UV 和贴图，沿用游戏动作。 |
| 实机渲染核验 | 读 `web/main-lod.js` 的 `bindMainLod` 和 `web/view.js` 的 `portraitSubject`、`setPixelRatio`。主绘制和阴影绘制可能选用不同 LOD。记录角色在主相机实际提交的索引范围，与源模型逐网格核对。统计三角面时按角色、网格及材质组计数，同一次主绘制的重复通道分别记录。检查 WebGL drawing buffer 与采集图片的尺寸。 |
| 已有镜头与声音 | `media/arknights/README.md` 有成片、官方风格参考与素材说明。`media/arknights/amiya-pv/` 有完整版、无字拔剑切片和 `B-roll-4K/` 干净素材。 |

### 把一个招式录成可以重拍的镜头

在本地拍摄入口暂停常规动画循环，等角色、场景、贴图和着色器就绪后，从同一场景快照开始。项目以每秒 60 个 tick 模拟；拍 30 fps 常速镜头时，第 `i` 帧对应 `起始 tick + 2 × i`。逐个推进中间 tick，按约定时刻触发招式，渲染后存帧。拍摄慢动作或停顿时，同时保存每个输出帧对应的 tick，让命中音效跟得上画面。

录第一帧时，同时核对 WebGL 的 `gl.drawingBufferWidth`、`gl.drawingBufferHeight` 和落盘 PNG 的尺寸。浏览器 1920 × 1080 视口配两倍像素密度可以输出 UHD；游戏自己的像素预算也可能将画布降档。脸部返修用无损帧序列，这样能逐像素核实改动范围。保留每镜独立视频并在剪点放关键帧，日后可直接替换该段。用 `ffprobe` 核对各段的编码、像素格式、帧率和时间基一致后，再拼接画面、复用混音。

### 一个可重用的剪辑决定

阿米娅片用切尔诺伯格的场景和《断层下的脉搏》贯穿全片。雨街交代地点，抑制环和掌心凝晶引出身份，观众认出人物后接术针与四人对局。末段用剑锋点燃、脸部反应、第一斩这三个视点把「转入近战」讲清楚。拍另一名角色时，先找属于那名角色的动作转折。

旧拔剑机位虽然输出 4K，主相机实际只提交了角色整模的 55,000 个三角面。局部返修从 Meshy V2 原始 FBX 重建拍摄资产，复用原骨架、动作和灯光。32 帧各自核实了 2,592,878 个三角面和原始 4096 × 4096 贴图。这个数是阿米娅整模的实测值；其他角色按各自来源核算。

| 本例的等长换镜 | 帧率 | 总帧数 | 替换区间 | 播放位置 |
| --- | --- | --- | --- | --- |
| 完整版 | 30 fps | 1192 | `[902,934)` | 30.07–31.13 秒 |
| 拔剑切片 | 30 fps | 229 | `[78,110)` | 2.60–3.67 秒 |

有等长的新旧两版时，从项目根目录运行（文件名换成实际路径）。

```sh
python3 skills/game-character-pv/scripts/verify_replacement.py old-entry.mp4 new-entry.mp4 902 934
ffprobe -v error -show_entries stream=codec_name,width,height,avg_frame_rate,nb_frames:format=duration -of json new-entry.mp4
```

这一版的验收包括对照原模同一帧的眉嘴、看前后动作连贯性，以及核对另外 1160 帧和原混音。早期 B-roll 中有以 1672 × 941 底图超分后在 4K 合成的绘景镜头；复用时沿用其实际来源说明。
