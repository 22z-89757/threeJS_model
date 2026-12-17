---
name: delivery
description: 导出、验证、渲染和交付本仓库的 Three.js 模型及自包含 GLB。用于模型制作完成、单独复验、生成多视角图或重建离线预览。
---

# 验证和交付

工作台用于预览、下载和验收。代理从 `three/` 运行命令。默认完整交付，用户只要求单项操作时选择对应命令。

| 目标 | 命令 |
| --- | --- |
| 从源码导出、验证、生成最终六视角图及离线预览 | `npm run deliver -- <id>` |
| 仅从源码导出并验证 | `npm run model -- <id>` |
| 只渲染当前源码 | `npm run render -- <id> --stage final` |
| 复验磁盘上的 GLB 与源码是否一致 | `npm run verify -- <id>` |
| 从已有 GLB 验证并重建离线网页 | `npm run preview -- <id>` |
| 打开本机工作台 | `npm run dev` |

`deliver`、`model` 和 `render` 可追加 `--seed 42 --height 1.5` 等参数，沿用任务设定，保持各阶段一致。渲染使用本机 Chrome 或 Edge，其他 Chromium 可用 `MODEL_BROWSER` 指定。开发服务只监听本机。

## 检查本次结果

- 先检查命令退出状态及项目 `project.json` 中的 `lastError`。失败时旧产物可能仍然存在，修正后重试，不把上次成品当作本次结果。
- 对于导出和复验，检查 `output/reports/validation.json` 的 `status` 为 `passed`，实际 `output/export/<id>.glb` 的 SHA-256 与报告及 `output/export/manifest.json` 一致。PowerShell 可用 `Get-FileHash -Algorithm SHA256` 后接文件路径。
- 完整交付时核对 `project.json` 的 `lastDelivery.sha256`。实际查看 `output/renders/final/` 下的斜视、前、后、侧、顶、底六张图和 `output/export/preview.html`。发现问题回到源码修正，重新交付。历史成品由工具归档到 `output/versions/`。
- 告知用户项目源码、GLB、预览、清单和报告路径，说明估算尺寸、三角面数、材质数、查看方法及未验证项。单项任务只报告对应结果。
