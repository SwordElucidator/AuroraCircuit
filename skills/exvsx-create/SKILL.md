---
name: exvsx-create
description: 为《极光回路》创建可分享的角色包、地图包或混合 EX 包，向已有包添加角色或地图。引导立绘与模型准备、技能实机展示、ElevenLabs 声线试听与定稿、COST 调校，以及 Suno 配乐或用户音频接入。
---

# 极光回路内容创作

制作与修改时使用[角色、招式与地图的实机验收](references/combat-and-stage-review.md)。

从作者已经给出的设定和文件开始。需求未定时问「这次想做角色包、地图包，还是给已有包加内容？」如果已有 ZIP 或目录，先读它的 `package.json`，沿用包 ID、已有条目和素材。已经点名角色或地图时直接进入对应步骤。一个包可以有多名角色和多张地图。

| 作者要做的事 | 从哪里开始 | 首个能给作者看的东西 |
| --- | --- | --- |
| 新建角色包／给包加角色 | 核对设定与模型，按[角色创作](references/fighter.md)分别制作宽屏选角横幅、竖屏全身立绘和方形头像。 | 选角页实机截图与一段招牌动作演示 |
| 新建地图包／给包加地图 | 确定战场主题、交战距离、掩体与配乐来源。自制天空时按[地图创作](references/stage.md)导出并实测两档全景。 | 标出出生点的俯视图，随后展示实战画面和配乐 |
| 做一组角色与专属舞台 | 共用一个包清单，分别完成上述两条流程 | 同一场本地对局中选到新角色和新地图 |

## 建包与追加

1. 确定目标包、显示名与稳定代号。通常交付可从「内容包 → 导入 ZIP」安装的 EX。作者明确要维护官方内容时，再走游戏源码的官方包目录和服务端清单。基础包受保护，线上 PvP 只接受服务端提供的官方名单。
2. 根目录用 `package.json`。例如 `{"format":1,"id":"harbor_club","name":"港湾社","version":"1.0","fighters":["harbor_scout"],"stages":["harbor_pier"]}`。只列实际提供的条目。角色放在 `fighters/<id>/`，地图放在 `stages/<id>/`，素材引用相对条目目录。追加时保留其他条目及其顺序，更新版本，写到新的输出 ZIP。
3. 分别检查包 ID、角色代号、地图代号。角色之间全局唯一，地图之间也全局唯一。已停用的 EX 仍占用代号。同包升级可保留原代号。以游戏的 `web/package-schema.js` 和导入器为准，最后在目标浏览器实际导入，检查与当地已装包的冲突。
4. 一项完成后可继续往同一包添加下一项。作者只要求调数值、换立绘或换 BGM 时，保留其余内容，复查受影响的画面、声音或玩法。

## ZIP 交付

从只含清单与引用素材的目录打包，FBX 母本、试音、服务凭据留在创作目录。以下从游戏项目根目录执行，将 `pack_dir` 和输出 ZIP 的文件名换成本次内容包。全新输出目录可避免旧 ZIP 残留已移除的条目。

```sh
pack_dir="/absolute/path/to/harbor_club"
out_dir="$(mktemp -d)"
(cd "$pack_dir" && zip -qr "$out_dir/harbor_club.zip" .)
node --input-type=module - "$out_dir/harbor_club.zip" <<'JS'
import {readFile} from "node:fs/promises";
import {importArchive} from "./web/ex-packages.js";
import {checkOwnership,loadOfficialPackages} from "./web/fighter-packages.js";
const official = await loadOfficialPackages(async path => JSON.parse(await readFile(path,"utf8")));
const pack = await importArchive(new Blob([await readFile(process.argv[2])]));
checkOwnership(pack,official);
console.log(pack.id,pack.version,pack.fighters,pack.stages);
JS
```

在游戏「内容包」导入，按 EX 标签选到新内容，验证本次改动后导出，再在干净浏览器配置中导入并开局。交付 ZIP、可播放的试听或实机展示，以及实际测过的项目。可复用游戏仓库里的 `media/fighter-packages/harbor-ex.zip` 和 `media/stage-packages/strait-ex.zip` 熟悉作者视角。字段细节见游戏 README 的「角色与地图内容包」。

角色原模减面、特写定镜、表情与方向技能的实机验收见 [角色制作](references/fighter.md)。
