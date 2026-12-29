---
name: modeling
description: 在本仓库创建 Three.js 模型项目，制作或修改几何、尺寸、部件层级及动画。用于直接建模或已完成选图的制作阶段。仅查找参考图时不启动。
---

# 模型结构与几何

按描述、用途和已选原图确定尺寸、比例、朝向及可动部件。快速模式直接制作。若用户仍在选图，先等选定。

## 项目入口

- 新项目在 `three/` 执行 `npm run create -- <id>`。已确定使用参考图时执行 `npm run create -- <id> --mode reference`。工作台创建的项目已有源码，直接沿用。用实际模型替换示例方块。
- 已决定使用自定义 Shader 时按 [Shader](../shaders/SKILL.md) 确认目标。注意保持绑定的网格名称稳定，调整名称后同步修改绑定。
- 编辑 `models/<id>/src/index.js`，无需注册。通过 [公共入口](../../../three/src/index.js) 使用同一份 Three.js，例如 `import { THREE, finishAsset, randomFromSeed } from '../../../three/src/index.js';`。本地模块引用带扩展名。
- 默认导出 `{ id, defaults, build }`，ID 与目录一致。参数可序列化为 JSON，`defaults.seed` 使用固定的 32 位无符号整数。随机变化用 `randomFromSeed(seed)`。每次 `build(parameters)` 返回全新的、未挂载的 `THREE.Group`。

## 按部件选择公共工具

- 基础体用 `box`、`panel`、`cylinder`、`rod`，可变半径管用 `taperedTube`。刚性旋转部件用 `group` 放置局部轴心。自定义几何用 `mesh` 挂载。
- 圆角、斜切、布尔、扫掠、放样按 [实体与截面](../solid-modeling/SKILL.md) 选型。变形动画按 [骨骼与权重](../mesh-rigging/SKILL.md) 构建。
- 多步骤组合时，先确定拓扑和预算，再展开烘焙 UV、绑定贴图与骨骼。减面和网格清理返回新几何，替换前确认共享关系。需要后续调整时保留构建参数。

## 造型检查

- 单位为米，+Y 向上，默认 +Z 朝前。根节点保持单位变换，原点位于包围盒底部中心。每个网格名称唯一，只用英文字母、数字、下划线和连字符。
- 优先用真实网格表现轮廓和结构，检查法线、接缝、负缩放、穿插和共面闪烁。GLB 中排除预览相机、灯光、辅助线、背景、隐藏物件及未要求的地面或底座。
- 普通静态模型用 `finishAsset(root, height)` 烘焙变换并居中。纯平面模型为每个面网格设置 `mesh.userData.planarSurface = true`。水平平面直接按宽深构建并居中，不设置正高度参数，也不按高度缩放。
- 骨骼、动画、形态目标或实例化模型自行处理变换，保留节点层级与绑定。动画片段挂到 `root.animations`。
- 局部调整保留无关部件、命名和材质。需要制作表面时读取 [材质](../materials/SKILL.md)，有面数要求时读取 [优化](../optimization/SKILL.md)。参考图任务按当前审核阶段推进，快速模式完成后进入 [交付](../delivery/SKILL.md)。
