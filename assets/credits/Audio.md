# 《极光回路》原创音频

八张战场的日语 OP 由 Suno 创作，游戏收录终选的完整录音。主菜单曲《星航待命》及四首互动曲由 ElevenLabs Music v2 生成。

| 战场 | OP |
| --- | --- |
| 白帆海洋实习场 | 白い帆の向こうへ |
| 赤砂野外观测站 | 赤砂の彼方へ |
| 极夜船坞 | 極夜の朝 |
| 月环校际竞速场 | 月の向こうへ |
| 樱庭教学区 | 走れ、春の向こうへ |
| 云海风场 | 蒼天のレゾナンス |
| 星棱天文台 | 星稜の合図 |
| 日冕能源工坊 | ふたりの空へ |

整备选择曲《整备航线》、EX 觉醒曲《超越光速》、胜利曲《凯旋着陆》和败北曲《余光未熄》的制作提示及觉醒曲日语歌词见 `scripts/audio/interactive_bgm.py`。《凯旋着陆》开头两小节为铜管号奏，循环从 3.273 秒起。平局回到菜单曲并播放战术声库的 `result_fanfare`。

`assets/audio/combat.wav` 收录 36 个 ElevenLabs Sound Effects v2 界面、机动、武器与命中拟音，以及铃音的十个吉他片段。拨弦、闷弦与和弦由 `scripts/audio/guitar.py` 的弦振动合成器生成。

`assets/audio/tactical.mp3` 使用 36 个 ElevenLabs Sound Effects v2 录音。`assets/audio/tactical.json` 有 43 个片段索引，含七个兼容名称。锁定、弹药、COST、命中确认与击坠使用单次提示。喷射、主射蓄力与觉醒光环分别按 `boost_loop`、`charge_loop`、`awaken_aura_loop` 的片段边界持续循环。三段在解码后的循环点前后各取 60 毫秒，双声道合计的 RMS 差绝对值均低于 0.25 dB。

此前收录的 12 名角色共有 390 条日语台词，声线来自 ElevenLabs。Lily（`mecha_s`）在第四版中，人形和机甲共用 Pipi（`n7534fCgBXcPEM82JQYu`）。她的 36 条台词以流萤（Firefly）风格的软萌女声重录，入选母带存于 `roster_v4/mecha_s`。此前十一名角色的重配共收录 358 条，397 次录音中选用 355 条 `eleven_v4` 和三条 `eleven_v3`。铃音沿用 Kurumin 的 32 条录音。

| 角色 | 声线 |
| --- | --- |
| Lily | Lida（早期版本 Pipi） |
| Selene | Suzu |
| DeepSeek · 大肥鱼 | Irohauta |
| Eleanor | Sameno（选人许愿、战斗台词及四条专属武装呼声） |
| 由良（Yura） | Unya |
| Rin | itsuki |
| Yukino | Yuki |
| Seraphina | Kaori |
| Melody | Hina |
| Kaiden | Nayuta |
| 龙焰（Long Yan） | Azel |
| 铃音（Suzune） | Kurumin |
| 诺艾尔（Noel） | Nekonya |
| 希尔薇（Sylvie） | Amuro |
| 衡司（Meridian） | Professor Wolf |

诺艾尔、希尔薇与衡司各有 32 条 ElevenLabs v4 日语台词。三位的录音使用选角时相同的声线与设置，按选人、战斗、受击和结算分别指导表演。

角色台本与表演提示见 `scripts/audio/roster-lines.json` 和 `scripts/audio/yura-lines.json`。角色分轨在 `assets/audio/cast/`，另含 63 个武器拟音，描述见 `scripts/audio/weapon-foley.json`。由良的 34 条台词与七个专属武装拟音合入 `assets/audio/yura.wav`。武器拟音使用 ElevenLabs Sound Effects v2。

九位角色的 18 段招式呼声收录于 `assets/audio/skill-calls.mp3`。它们使用 ElevenLabs 和现役角色声线，含雪代地面缩地的轻吸气，以及铃音和弦前后分开录制的两句话。Lily 当前使用 Lida，人形与机甲共用声线，铃音使用 Kurumin。日语文本和表演提示在 `scripts/audio/skill-lines.json`。

日语街机导航员由 ElevenLabs 声线 Honoka – Clear & Composed（`5I5dvUIAoHkJi5p41hL1`）配音。`assets/audio/operator.mp3` 收录 24 条播报，覆盖选人、选图、出击、觉醒、队伍 COST、击坠、十秒倒计时与胜负平结算。24 条入选录音均使用 `eleven_v4`，通过日语识别和假名核对，未检出提示词串读、削波与静音。成品解码起音偏差中位数为 3.000 毫秒，最大 3.96875 毫秒。十个倒数片段各长 0.357 至 0.490 秒。显示文本与生成用假名台本见 `scripts/audio/operator-lines.json`。

`web/audio-dsp.js` 用 Web Audio 按战场生成环境底声和立体声脉冲响应，八张地图各用一组反射参数。武器声按距离衰减高频并送入卷积混响。角色台词和系统播报使用独立声道。战斗中的角色台词按当前音乐响度混播，系统播报、选人和结算台词会短暂压低音乐。击坠时短暂收窄音乐带宽，并由 `web/audio.js` 触发 `ko_sub_drop`。全部曲目和声库随静态版与离线单文件发布。

## 明日方舟内置包

阿米娅的术师与近卫日语语音选自《明日方舟》游戏原声，配音为黑泽朋世。切尔诺伯格的战场器乐曲《断层下的脉搏》由 Suno V6 为本图生成。[术师语音记录](https://prts.wiki/w/阿米娅/语音记录) · [近卫语音记录](https://prts.wiki/w/阿米娅(近卫)/语音记录)
