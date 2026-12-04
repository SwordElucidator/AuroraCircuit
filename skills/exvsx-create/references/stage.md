# 添加一张地图

制作与修改时使用[远景地标、材质闪烁与碰撞的实机验收](combat-and-stage-review.md)。

## 从玩法画平面图

问作者想在哪里打、希望远射对线还是近身争高，以及配乐打算上传音频、用 Suno 生成，还是沿用场景主题曲。已有地点设定或音频时直接使用。先画标出正方形边界、两个出生点、队友侧移位置、掩体和高架的俯视图。给作者说明一条交火路线和一条可绕行的路线。

在目标包的 `stages/<id>/` 放入 `stage.json` 和预览 WebP，再把代号追加到包清单的 `stages`。下面是一张可配自己的预览图导入的地图，中央有一座可从下方通过的桥。

```json
{
  "id": "harbor_pier",
  "name": "港湾高架",
  "callSign": "HARBOR PIER",
  "brief": "中央争高 · 两翼绕行",
  "theme": "polar_dock",
  "radius": 48,
  "palette": ["#87bbcb", "#f6ddb0", "#819ba2", "#304f65", "#d98448", "#9bffe4"],
  "P1Spawn": [-16, 0, 0],
  "EnemySpawn": [16, 0, 0],
  "cover": [[-8, -10, 8, 5, 3, "station"], [8, 10, 8, 5, 3, "station"]],
  "crossings": [[0, 0, 6, 14, 4, 0.7]],
  "assets": {"preview": "preview.webp"}
}
```

`theme` 从基础包现有场景风格中选择，几何布局由本图定义。尺寸用米，`radius` 表示正方形半边长，范围 24–128。掩体顺序为 `[x,z,宽,深,高,可选类型]`，桥为 `[x,z,宽,深,净高,桥面厚度]`。出生点位于场内地面，并为 2v2 队友的侧向出生留出空间。图中的掩体、桥面和主要通道要与试玩一致。附加的天空、反射和建筑材质按游戏仓库的 `web/stage-packages.js` 声明。

## 高清天空全景

地图有自己的天空时，沿用基础地图的制作流程。准备一张覆盖完整 360° × 180° 的 2:1 经纬全景。用 ImageGen 参考已有构图重绘细节，保持地平线在正中，四个方向安排能区分方位的地标。左右边的天色与建筑轮廓要接得上。把太阳或月亮的圆盘交给游戏灯光绘制。[基础地图的原画提示词](../../../artwork/generation-prompts.md)

1. 从原图右侧复制一条边接在左端，再从左侧复制同宽的一条接在右端。例如两侧各补 96 像素。使用 Real-ESRGAN 的 `realesrgan-x4plus-anime` 放大 4 倍，随后从左右各裁掉 384 像素。环绕填充给超分模型提供接缝两侧的上下文。[Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN)
2. 将裁好的经纬全景转换为与渲染器匹配的等面积圆柱投影。以下命令从同一张超分母图制作桌面与紧凑两档。工作用 PNG 放在包外，WebP 放在地图目录。

   ```sh
   ffmpeg -i "$SKY_MASTER" -vf 'v360=input=equirect:output=cylindricalea:w=6144:h=2048:interp=lanczos' -frames:v 1 "$SKY_WORK/equal-area.png"
   cwebp -mt -sharp_yuv -q 94 "$SKY_WORK/equal-area.png" -o "$STAGE_DIR/sky.webp"
   cwebp -mt -sharp_yuv -q 91 -resize 4096 1024 "$SKY_WORK/equal-area.png" -o "$STAGE_DIR/sky-compact.webp"
   ```

3. 在 `stage.json` 的 `assets` 里把 `sky` 和 `skyCompact` 分别指向上述两档。导入最终 ZIP 后，用桌面高画质检查 6144 × 2048，用默认画质检查 4096 × 1024。窄屏触控或纹理上限不足的设备也会选紧凑图。查看实际解码或上传到 WebGL 的图像尺寸，转过接缝并在锁敌机位看远处地标，确认没有竖线、重影或轮廓发糊。画质条件见 [arena-lighting.js](../../../web/arena-lighting.js)。

## 配乐来源

**作者提供文件。** 接收本地附件或文件路径，确认曲名。MP3 可直接放入地图目录。WAV、FLAC 或其他可解码格式，保留原件并转成独立 MP3。此路径只需要本地音频工具。

```sh
ffmpeg -i "$INPUT_AUDIO" -vn -c:a libmp3lame -q:a 2 "$STAGE_DIR/music.mp3"
ffprobe -v error -show_entries format=duration -of default=nw=1 "$STAGE_DIR/music.mp3"
```

**作者选择 Suno。** 先定器乐或人声、战场氛围和速度。例如船坞争高可试低频机械节拍与清晰的鼓点，为武装音效留出中高频。询问作者使用哪家 Suno API 服务，将该服务的凭据配置到本机制作环境。可约定 `SUNO_API_BASE_URL` 和 `SUNO_API_KEY` 供本次制作调用读取。游戏客户端直接播放打包后的 MP3。

- 按所选服务的开发文档核对域名、认证、模型、回调和结果字段。若作者使用第三方 SunoAPI.org，可按其接口用 Bearer token 调用 `POST /api/v1/generate`，传提示词、器乐选项、账户支持的模型以及服务要求的 `callBackUrl`。其他服务用自己的端点与凭据。[生成接口](https://docs.sunoapi.org/suno-api/generate-music)
- 保存返回的 task ID，通过已有回调或 `GET /api/v1/generate/record-info?taskId=…` 取回成品。尚在生成就继续查询同一任务。若服务需要可用回调地址而尚未配置，先解决该配置，或由作者上传导出的音频。下载完整音轨，在同一段交战画面下试听候选，选定后再写入包。[任务查询](https://docs.sunoapi.org/suno-api/get-music-generation-details)
- 若作者选择沿用场景配乐，省略 `assets.music` 和 `musicTitle` 即可。自带配乐则在 `assets` 中添加 `"music":"music.mp3"`，在 `stage.json` 顶层填写 `"musicTitle":"港湾航线"`。临时下载 URL 留在制作记录里，ZIP 携带本地文件。

## 试玩展示

在本地选图页按包标签找到地图，给作者看预览与实际交战机位。分别从两侧出生，验证直射被掩体截住、侧翼可绕、桥下可过、桥面可落脚。涉及组队时再开四人局检查出生空间。将「对战 BGM 偏好」设为「跟随战场」，试听进场音量、配音可懂度和首尾循环。带音乐的 ZIP 在断网环境从导入到开局仍应能听见曲目。交付地图预览、一段带声音的实战展示和可分享的 ZIP。

远景可把带内嵌贴图的静态 GLB 作为 `assets.landmark` 放进地图目录。模型节点用舞台的米制坐标保存朝向、缩放和位移；碰撞与出生点仍由地图清单决定。从离线入口复查包内是否包含 GLB、模型是否落在湖岸或地基上。
