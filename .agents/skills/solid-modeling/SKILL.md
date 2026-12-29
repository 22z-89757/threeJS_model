---
name: solid-modeling
description: 在本仓库用 Three.js 制作圆角外壳、平切角、布尔开孔、截面扫掠和多截面放样。适用于硬表面造型、弯管、把手和渐变截面。普通基础体沿用 modeling。
---

# 实体与截面造型

先按 [建模](../modeling/SKILL.md) 确认项目入口、局部坐标和尺寸。以下函数从 `../../../three/src/index.js` 导入，返回新 `BufferGeometry`，长度用米。由 `mesh(root,name,geometry,surface)` 赋予材质和稳定名称。

| 需要的结构 | 选择与参数 |
| --- | --- |
| 连续圆弧高光 | `roundedBox(w,h,d,radius,segments=3)`。先用 1 或 2 段检查轮廓 |
| 平直斜切、高光折线 | `chamferBox(w,h,d,cut)`。十二条棱统一切宽，八个角另有三角切面 |
| 合体、挖空、求交 | `booleanGeometry(a,b,op='subtract')`，op 可选 `union`、`subtract`、`intersect` |
| 固定二维截面沿空间曲线延伸 | `sweep(profile,path,{segments:32,caps:true,smooth:true})` |
| 多个三维轮廓之间过渡 | `loft(sections,{caps:true,smooth:true})` |

## 选择操作顺序

1. 圆角和倒角作用于长方体，半径或切宽大于零且小于最短边一半。需局部切边时用截面或布尔切具。重复小件先核对面数。
2. [布尔和截面配方](references/shapes.md) 给出可直接使用的几何构建示例。参与布尔的两份几何在同一坐标系，预先烘焙旋转和平移。结果为单材质几何，仅保留位置、法线及双方共有的 UV。
3. 完成拓扑调整后再做 [UV 与烘焙](../texture-baking/SKILL.md)。接着绑定材质，静态模型调用 `finishAsset`。骨骼资产走 [蒙皮](../mesh-rigging/SKILL.md)。
4. 检查反面、截面扭转、封口、布尔碎面和高光。空交集会报错，检查切具位置。自交、开口输入或大面积共面切割可能破坏结果。需要封闭实体时额外检查边界。
