# 添加一个角色

## 立绘与模型

先问「你已经有立绘、模型或武器参考吗？如果只有设定，要不要我先帮你做一版星铁风的原创立绘？」收到文件后再问缺的部分。作者写 FDX 时核对实际扩展名和导出软件。本项目模型源流程支持 FBX，已绑定 GLB 可直接验骨架。

- 有模型时，先看正面、侧背、持械姿势和材质，再据此对齐卡面。FBX 保留为母本，完成贴图、蒙皮、朝向和比例检查后导出内嵌纹理与缓冲区的 GLB。试屈肘、握械、迈步，确认脸和发饰正常。
- 只有立绘时，以脸、发型、服装结构、武器尺寸和背面轮廓作为建模依据。只有文字时，为作者画原创科幻二游全身设定稿，用清晰剪影、分层材质、冷暖轮廓光和武器展开姿态表达星铁风。把图给作者看。若先借模板模型试招，展示时标明临时模型。
- 人形运行包需要 `assets.standard`（GLB）和 `assets.card`（WebP）。可从定稿做全身透明立绘、菜单横幅和脸部方卡，项目规格分别为 1024×1536、1536×1024、448×448。蒙皮或复杂高模可查游戏仓库中的 `skills/exvsx-fighter/references/gacha-3d-pipeline.md` §2。

## 技能设计、原型和展示

问「最想让玩家用这名角色完成什么动作？对手看到什么信号时可以反制？」有想法就沿着它做。没有时，按武器与定位给两三个可比较的方向，写清输入、收益、代价和对手的机会。例如，短弹仓高速点射靠落地时机换输出，打空后留下装填空档；双形态护航机在人形保留牵制弹，切机甲后用较长收招换一次高伤命中。

先试一招。在同一机位录下按键、起手提示、命中和挥空或被躲开的结果，让作者能从双方视角看懂效果。给出可播放短片或连贯实机截图，注明模型和视效是否为临时素材。有需选择的分歧就在这里用演示定方向，再展开整套武装。

当前 EX 格式支持 `rifle`（雪代，`pyro_f`）和 `transform`（莉莉，`mecha_s`）。前者继承步枪模板，后者需要 `assets.altModel` 及相应机甲骨架。EX 可覆盖属性、招式参数及变身套件。需要全新状态机、弹体行为或输入派生时，指出需要修改引擎的具体部分，先给出可在现有模板内试玩的版本，由作者决定是否扩展源码。官方角色完整定义与 EX 模板覆盖使用不同格式。以游戏仓库的 `web/ex-packages.js` 为准。

```json
{"id":"harbor_scout","name":"潮汐侦察员","combat":"moves.json","assets":{"standard":"model.glb","card":"card.webp"}}
```

```json
{"style":"rifle","stats":{"cost":2000},"moves":{"main_shot":{"ammo_max":4,"recovery_ticks":30}}}
```

## 参考标准线调校

先查游戏仓库的 `artwork/全角色伤害平衡.md` 与 `artwork/全角色伤害核对.csv`。前者给出一次完整输入的实测 HP 损失，后者可逐招追溯距离、形态和路线。选同 COST、相似射程或机制的一名官方角色，再选另一个对照角色核验长处与代价。按 `loadOfficialPackages` 取得完整官方定义，按 `web/main.js` 用 `prepare(...,{legacyRoster:false})` 得到实战数值。EX 按 `createExDefinition` 在该基线上覆盖。招式按 60 Hz 整数帧记录，6 帧等于 100 毫秒。

例如整理此 skill 时，2000 COST 的雪代有 1580 HP、230 BOOST，主射起手／生效／收招为 14／5／26 帧、弹仓 6；同 COST 的诺艾尔为 1590 HP、248 BOOST，主射对应 14／4／29 帧、弹仓 6。多段、齐射或变身还要实测整次输入造成的总伤害。当前数据以作者使用的游戏版本为准。

每次给出「对标角色／原案／试玩后」的小表。至少列 COST（2000、2500、3000）、耐久、BOOST、招牌招式的伤害与倒地值、起手／生效／收招帧，按机制补上弹数、装填、冷却、射程或取消机会。在固定距离对静止靶测命中帧和整套收益，对横移、举盾或隔墙目标验证反制。用击中和挥空两条实测路线说明改了什么。取样可以复用游戏的 `scripts/audit-damage.mjs` 的固定距离打法，以及 `scripts/measure-combat.mjs` 的释放帧和取消间隔测法。

## 声线先试听，再录全套

问作者想要的语言、年龄感、音区、语速，以及日常与觉醒的情绪反差。有指定 voice ID 就沿用。把 ElevenLabs 账户的 API key 配入本机制作环境变量 `ELEVENLABS_API_KEY`，只检查是否存在。角色配置记录可用的 `voice_id`、`model_id`、语言和声音参数。用账户返回的声音列表和预览筛选候选。[ElevenLabs 声音列表](https://elevenlabs.io/docs/api-reference/voices/search)

1. 有候选时用相同脚本、相近响度试听。一句短攻击、一句轻伤、一句觉醒足以听出差别。对每个候选调用 `POST /v1/text-to-speech/{voice_id}`，以 `xi-api-key` 鉴权，保存分开的试听 MP3。展示可直接播放的 A/B 音频、声线名和各自的情绪特点。[ElevenLabs 语音合成](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)
2. **等作者听完并选定声音、语言与表演，再批量录制。** 若作者要求改声线，只重做小样。若暂缺凭据，继续立绘、技能或台本，向作者说明如何配置，也可按其选择接收现成录音。仓库里的 `roster_studio.py voices` 会遍历演员，单角试听应只生成选中的台词。
3. 按游戏事件组织选人、出击、常用招式、受击、觉醒、胜败。复用已选 take，核查首音、削波、角色名发音以及台词与提示词的区分。导出 `voice.mp3` 和 `voice.json`，后者映射为 `事件键: [起点秒, 时长秒]`。在 `fighter.json.assets` 登记 `voice`、`voiceIndex`，机甲独立配音用 `altVoice`、`altVoiceIndex`。用选人和战斗各触发一次，检查片段与事件对齐。原始 take 和带制作信息的回执留在包外。


### 单条 ElevenLabs 小样

先在制作端设置 `ELEVENLABS_API_KEY`、所选的 `VOICE_ID`、支持目标语言的 `MODEL_ID`。下面的示例一次只合成一句日语，将返回的 MP3 写入当前试听目录。换候选时使用相同台词并更改输出文件名，便于并排试听。作者选择其他语言时一并修改台词和 `language_code`。

```sh
python3 - <<'PYVOICE'
import json, os, urllib.request
from pathlib import Path
from urllib.parse import quote

sample = Path("voice-A-sortie.mp3")
if sample.exists():
    raise SystemExit(f"已有小样可直接试听：{sample}")
voice = quote(os.environ["VOICE_ID"], safe="")
url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice}?output_format=mp3_44100_128"
body = {"model_id": os.environ["MODEL_ID"], "language_code": "ja", "text": "出撃します。援護をお願いします！"}
headers = {"xi-api-key": os.environ["ELEVENLABS_API_KEY"], "Content-Type": "application/json"}
request = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers)
with urllib.request.urlopen(request, timeout=60) as response:
    audio = response.read()
sample.write_bytes(audio)
PYVOICE
```
