---
name: optimization
description: 在本仓库清理网格布线、焊接重复顶点、按三角面预算精简 Three.js 模型、优化材质复用或制作多档 LOD。适用于低模、减面和指定面数上限的建模任务。
---

# 减面与 LOD

按 [静态网格工具](references/mesh-tools.md) 使用 `optimizeTopology`、`simplifyGeometry` 和 `generateLODs`。先清理再减面，后两者已包含清理。分材质处理，在蒙皮和独立 UV 岛展开前操作。

- 区分目标值与硬上限。按导出的三角面计数，一个四边形通常为两个三角面。已有成品先从项目 `output/export/manifest.json` 读取 `triangles`、`materials` 和 `dimensions`。实例化模型用包含所有实例的 `triangles` 核对预算，`storedTriangles` 只反映存储量。
- 优先减少平直区域切分、圆周段数、重复倒角和不可见内部面，保持主轮廓、关键转折、接缝、轴心和可动结构。需要用法线贴图承载细节或调整共享材质时，按需读取 [材质](../materials/SKILL.md)。
- 合并前检查材质、UV、动画和独立选取要求。合并网格或复用材质本身不减少三角面数。
- 用户要求保留原版或制作多档 LOD 时，为每个新版本使用独立 ID，按 [建模](../modeling/SKILL.md) 创建项目，保持尺寸、朝向和轴心一致。普通原地优化沿用原项目。
- 迭代时可用 `npm run model -- <id>` 核对实际三角面数。完成后按 [交付](../delivery/SKILL.md) 逐档生成、回读并核对校验值。对比多视角轮廓和着色，报告实际面数、预算是否达成及可见取舍。所有档位检查通过后，合并询问一次是否导出，沿用用户已指定的范围。
