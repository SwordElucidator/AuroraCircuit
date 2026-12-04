# 荧与蒙德野外

「名角色（同人）」收录了《原神》旅行者荧。角色模型、原始贴图、星锋剑和选角插画归原权利人所有。本包供非商业同人游玩。

模型来自玩家提供的 The Models Resource 压缩包。条目标注上传者 Jasper7438、贡献者 Adverse56。游戏保留角色本体与剑，转换了骨骼命名、运行格式和远景细节层级。选角横幅、透明全身立绘和头像用 ImageGen 重新绘制。服饰与花饰参考 Enka 缓存的原作 UI，线条、分面阴影和画幅参照本包阿米娅。[模型条目](https://models.spriters-resource.com/pc_computer/genshinimpact/asset/328739/) · [立绘](https://enka.network/ui/UI_Gacha_AvatarImg_PlayerGirl.png) · [头像](https://enka.network/ui/UI_AvatarIcon_PlayerGirl.png)

## 元素与操作

荧使用 2500 COST，耐久 1660，推进槽 239。方向以锁定目标为准。副射、特射和特格各自共用一组弹数，向两侧输入均能发动横向派生。招名与元素意象参考旅行者设定，攻击距离、控场和连段适配本作的锁定对战。[米游社观测枢 · 旅行者](https://baike.mihoyo.com/ys/obc/content/90/detail?bbs_presentation_style=no_header) · [旅行者·冰](https://baike.mihoyo.com/ys/obc/content/509226/detail?bbs_presentation_style=no_header)

| 元素 | 默认 P1 输入 | 战术用途 |
| --- | --- | --- |
| 水 | 点按 J／蓄满 J 松手 | 水纹剑每发 35 倒地值，连续命中三次倒地。喷发激流连续打出五发水弹。 |
| 风 | O／前＋O | 风涡剑推开近敌；风息激荡在目标位置牵引、多次切割。 |
| 岩 | 横＋O／后＋O | 星陨剑在命中处震开；岩潮叠嶂覆盖身周六米，迎击突进。 |
| 雷 | K／前＋K | 雷影剑扫出三道扇形雷刃；雷轰电转射出一道快雷，命中麻痹。 |
| 草 | 横＋K／后＋K | 草缘剑近距离散射飞叶；偃草若化种下草灯，反复攻击圈内敌人。 |
| 冰 | U／横＋U | 聚冰成锋打出减速长矛；栗烈寒星以四枚追踪冰晶逼对手变向。 |
| 火 | 前＋U／后＋U | 流火剑突刺命中可接 I 的普通剑术；灼火燎原抛出慢速火种，撞击后爆燃。 |

普通格斗连续按 I 使出横切、上挑和终斩。觉醒技「风与星的旅路」依次使出风压、雷影和冰矛。

## 蒙德野外

战场取景于果酒湖岸。可玩草坡、岩台、路旁树木、湖面和进城石桥由项目制作。天空全景用 ImageGen 绘制果酒湖、远山和午后积云，导出两档环绕图。蒙德城墙、教堂、民居及其岛岸采用 HoYoMap 收录的《原神》场景远景网格与底色图集，原作素材归米哈游所有。转换入口为 `scripts/import-mondstadt.py`，地图在本地加载内嵌贴图的 `city.glb`。[HoYoMap](https://github.com/HoYoTools/HoYoMap)两端出生点和中央土路相对平坦，侧翼可以登坡换角度或用岩台挡住射线。湖与对岸城池为远景。地图沿用包内现有战斗配乐。[《原神》官方地区介绍](https://genshin.hoyoverse.com/en/map)
