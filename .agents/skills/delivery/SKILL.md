---
name: delivery
description: 从源码生成并验证本仓库的 Three.js 模型和自包含 GLB，交付到项目内供工作台使用。用于完成建模、单独复验、渲染多视角图或重建离线预览。
---

# 验证和交付

从 `three/` 运行命令。默认完整交付，用户只要求单项操作时选择对应命令。以下产物路径相对 `models/<id>/`。交付只更新项目内部文件。

| 目标 | 命令 |
| --- | --- |
| 从源码生成 GLB、验证、生成最终六视角图及离线预览 | `npm run deliver -- <id>` |
| 仅生成并验证 GLB 和配套文件 | `npm run model -- <id>` |
| 只渲染当前源码 | `npm run render -- <id> --stage final` |
| 复验磁盘上的 GLB 与源码是否一致 | `npm run verify -- <id>` |
| 从已有 GLB 验证并重建离线网页 | `npm run preview -- <id>` |
| 打开本机工作台 | `npm run dev` |

`deliver`、`model` 和 `render` 可追加 `--seed 42 --height 1.5` 等参数，沿用任务设定，保持各阶段一致。渲染使用本机 Chrome 或 Edge，其他 Chromium 可用 `MODEL_BROWSER` 指定。开发服务只监听本机。

## 检查本次结果

若 `project.json` 中 `shader.enabled` 为真，按 [Shader](../shaders/SKILL.md) 核对目标、源码及保存的参数，使用 `deliver` 实测网页编译和六视角渲染。`model` 和 `verify` 只做文件与模型校验。确认 `manifest.shader.sha256`、报告 `shaderSha256` 和本次 `lastDelivery.shaderSha256` 相同。查看网页效果和基础材质，提供 Shader、贴图路径及目标平台实测范围。停用后重新交付，保留原始源码和历史版本。

- 在工作台「贴图管理」核对「GLB 内嵌」页的通道和「Shader 引用」。共用同一图像的粗糙度、金属度只计一张。外置图按 `shader.json` 中的 `textures` 核对，只有存在此类图片时才显示「Shader」页签。试换和临时关闭预览不改变成品。
- 核对目标平台所需的图像索引和通道。指定平台默认不启动引擎，未经实测要如实说明。只有用户明确要求才创建引擎测试工程、打包原生资源或另做独立对比页。
- 先检查命令退出状态及项目 `project.json` 中的 `lastError`。失败时旧产物可能仍然存在，修正后重试，不把上次成品当作本次结果。
- 对于生成和复验，检查 `output/reports/validation.json` 的 `status` 为 `passed`，实际 `output/export/<id>.glb` 的 SHA-256 与报告及 `output/export/manifest.json` 一致。PowerShell 可用 `Get-FileHash -Algorithm SHA256` 后接文件路径。
- 完整交付时核对 `project.json` 的 `lastDelivery.sha256`。实际查看 `output/renders/final/` 下的斜视、前、后、侧、顶、底六张图和 `output/export/preview.html`。发现问题回到源码修正，重新交付。历史成品由工具归档到 `output/versions/`。
- 告知用户项目源码、GLB、预览、清单和报告路径，说明估算尺寸、三角面数、材质数、查看方法及未验证项。单项任务只报告对应结果。

## 交付之后

建模或调整完成、检查通过后，按 [AGENTS.md](../../../AGENTS.md) 在对话中主动询问一次是否导出。根据实际资源列选项。有自定义 Shader 时提醒用户，单独打开 GLB 只显示基础材质。多阶段、批量和子代理任务由负责对话的主代理在最终汇总时统一询问。

已有明确导出要求或用户确认后才进入 [export](../export/SKILL.md)。仅预览、复验、阶段性处理、交付失败或已拒绝时跳过。工作台的「打开导出文件夹」仅供定位。
