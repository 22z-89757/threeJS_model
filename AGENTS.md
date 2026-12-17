# Three.js AI 建模

在本仓库制作可重复生成的自包含 GLB。先核对工作目录、目标模型 ID、现有文件和 Git 状态，保留其他人的改动。讨论和审查只读。未经用户明确要求，不修改其他工程，不上传文件。

## 按需使用 Skill

按用户本次意图选择下表中的 Skill，只在进入相应步骤时读取。支持原生 Skill 时直接使用，否则打开链接中的 `SKILL.md`。不要预读全部文件。

- 新需求默认直接建模。续做时沿用已有项目的模式和选图进度，用户最新要求优先。「直接建模」「不用参考图」跳过选图，已指定模式不再询问。
- 仅在用户要求高质量建模且未指定模式时，先问「这次要先看三张参考图再建模吗？」等答复。拒绝则按原质量要求直接制作。
- 用户要求找参考图、同意选图或继续选图时，先只读 `reference`。选定前不建模。用户已指定原图时直接用图，不重新找图。仅修改已有模型的材质或面数时，无需重新选图。

| 当前任务 | 读取 |
| --- | --- |
| 找参考图、选图、继续已确认的参考图流程 | [reference](.agents/skills/reference/SKILL.md) |
| 创建模型、修改造型或可动结构 | [modeling](.agents/skills/modeling/SKILL.md) |
| 制作或调整材质、贴图 | [materials](.agents/skills/materials/SKILL.md) |
| 减面、控制三角面预算、制作 LOD | [optimization](.agents/skills/optimization/SKILL.md) |
| 导出、验证、渲染、预览或交付 | [delivery](.agents/skills/delivery/SKILL.md) |

新模型先做造型，再做材质。局部修改只进入相关步骤。完成模型修改后进入交付，用户指定只做某一步时按其范围停止。

## 项目与文件

- 模型仅在 `models/<id>/` 内修改。ID 以小写字母开头，用小写字母、数字和单个连字符组成。模型项目、参考资料、贴图、生成物和凭据留在本机。
- 已有项目先看 `project.json`、`src/` 和相关报告，核对 `mode`、`brief`、`displayName`、阶段、上次成功结果和 `lastError`。按用户最新要求继续，保留配置和目录，不覆盖重建。不要执行来源不明的模型脚本。
- 从仓库根目录进入 `three/` 运行 npm 命令，首次使用或锁文件变化后执行 `npm ci`。将 `<id>` 换为实际 ID。旧平铺项目先执行 `npm run migrate -- <id>`，再检查资源路径。冲突时保留双方内容，迁移只整理目录。
- `src/` 存放源码，入口是 `src/index.js`。`assets/` 的 `reference/`、`textures/`、`imports/` 分别存原图、外部贴图和导入素材。保留只读原图、仓库原有参考资料和 `assets/archive/` 旧档。
- `output/` 由工具生成。源码只引用源资源，勿手改产物或批量清理历史版本和阶段图。备份保留项目配置、源码、资源和对应版本的公共工具及锁文件。
- 公共代码在 `three/src/`，命令在 `three/tools/`。修改预览工具后运行 `npm run build`，修改通用工作流后运行 `npm test`。
