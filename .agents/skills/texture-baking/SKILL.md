---
name: texture-baking
description: 在本仓库展开静态网格 UV、生成程序化 RGBA8 纹理、从高度图生成法线，或用 CPU 射线烘焙高低模法线和 AO。适用于 unwrapUV、heightToNormal、bakeNormalMap、bakeAO 及贴图绑定故障。
---

# UV 和 CPU 贴图烘焙

按 [材质](../materials/SKILL.md) 检查标准材质槽位。所有工具从模型入口相对路径 `../../../three/src/index.js` 导入。先完成 [减面](../optimization/SKILL.md) 和布尔操作，烘焙前把参与的几何变换到同一坐标系。仅调整材质时保留已有合适的 UV。

## 选择路线

| 输入和目标 | 调用 |
| --- | --- |
| 缺少唯一 UV 或原始岛重叠 | `unwrapUV(geometry,{channel:1,padding:0.06,resolution:256})` |
| 颜色、灰度或通道打包 | `proceduralTexture(w,h,sample,options)` |
| 已有高度图，生成切线空间细节 | `heightToNormal(texture,{strength:2})` |
| 高模向低模投影 | `bakeNormalMap(low,high,{size:256,distance:0.05})` |
| 计算环境遮蔽 | `bakeAO(receiver,{size:256,samples:16})` |
| 绑定 OpenGL 法线 | `applyNormalMap(mesh,map,scale=1)` |

## 展开与检查

- `unwrapUV` 默认写通道 0，返回非索引新几何。通道 0 到 3 对应 `uv`、`uv1`、`uv2`、`uv3`。写入 0 会清掉失效切线。已有底色 UV 时选通道 1 烘焙 AO，并传相同 channel。
- 每个三角形独立投影至正方网格单元，padding 为单元边长比例，范围 0 至小于 0.5。适用于低面数独立烘焙，岛多、纹素密度不统一。连续图案优先保留手工接缝。退化面先用 `optimizeTopology` 清理。
- 已知烘焙尺寸时将 resolution 设成与 bakeAO 或 bakeNormalMap 的 size 相同的整数，对齐像素中心，减少细长三角形漏采。检查 `map.userData.unsampledFaces`，非零时排查缺失岛、退化 UV 和采样密度。调高尺寸后同步更新 resolution。只展开、不烘焙时可省略。
- 先低分辨率检查 [纹理与烘焙示例](references/maps.md)，再提高分辨率和射线数。确认每个岛足够大、没有串色或重复投影。投影结果用旋转光照检查凹凸朝向。
- 法线与 AO 均使用非颜色数据。`applyNormalMap` 会修改网格的单个材质并使用正数法线缩放。缺少切线或法线贴图使用次级 UV 时，函数会复制几何、计算显式切线并赋回 mesh.geometry。使用 UV0 时复用已有切线，若修改过 UV 请先删除过时的 tangent。共用材质时先确认其他网格也有正确切线，否则克隆材质。绑定后回读 GLB，核对通道并确保无切线警告。
