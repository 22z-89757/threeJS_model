# Three.js AI 建模工作台

1. **启动**　需要 Node.js 22.12+ 和 Chrome 或 Edge，双击 [启动工作台.cmd](启动工作台.cmd)，保持终端开启。
2. **建模**　在仓库根目录让 AI 助手读取 [AGENTS.md](AGENTS.md)，按下方示例描述需求。
3. **查看与导出**　在工作台预览。模型完成后 AI 会问是否导出，可以选 GLB、完整素材或自定义。点右下角「打开导出文件夹」查看 `output/<id>/`。[导出示例](output/README.md)

## 建模提示词

- **不用参考图**　「直接建模，做一个 1000 个三角面以内的平底锅。」
- **使用参考图**　「做一个 1000 个三角面以内的平底锅，先看参考图，等我选好再建模。」

选图时，AI 会提供 A、B、C 三张图。可以选一张，也可以说「用 A 的造型和 B 的材质」。

未指定时默认直接建模。若要求高质量但未指定模式，AI 会先询问是否看参考图。

**Shader 可选。** 新建项目或在右侧「Shader」中启用，填写目标平台或选「仅网页」，再让 AI 制作。GLB 保留基础材质。需要自定义效果时，让 AI 一起导出 Shader 和所需贴图。

**贴图管理**　「GLB 内嵌」显示基础材质贴图，复用的图片标注「Shader 引用」。有高度图等外置图片时会显示「Shader」页签。两页均可下载单张原图。

## AI 建模工具

在模型源码中从 [公共入口](three/src/index.js) 导入。更新依赖后在 `three/` 运行 `npm ci`，用 `node --test test/modeling-tools.test.mjs` 检查工具。

| 任务 | 函数 | 使用说明 |
| --- | --- | --- |
| 外壳、开孔、截面成形 | `roundedBox`、`chamferBox`、`booleanGeometry`、`sweep`、`loft` | [实体与截面](.agents/skills/solid-modeling/SKILL.md) |
| UV、程序化图案、贴图烘焙 | `unwrapUV`、`proceduralTexture`、`heightToNormal`、`bakeNormalMap`、`bakeAO`、`applyNormalMap` | [贴图烘焙](.agents/skills/texture-baking/SKILL.md) |
| 网格清理、自动减面与 LOD | `optimizeTopology`、`simplifyGeometry`、`generateLODs` | [网格优化](.agents/skills/optimization/references/mesh-tools.md) |
| 自动骨链、关节树与蒙皮 | `autoSkin` | [骨骼绑定](.agents/skills/mesh-rigging/SKILL.md) |

## 项目文件

每个模型保存在 `models/<id>/` 下。

| 类别 | 目录 | 用途                                                             |
| --- | --- | -------------------------------------------------------------- |
| 源码 | `src/` | 用代码定义造型、材质和程序化贴图。修改模型从 `index.js` 入手。                          |
| 源资源 | `assets/` | 存放参考图、外部贴图和导入的模型。参考图用来对照造型和风格。                                 |
| 生成物 | `output/` | 供工作台使用的 GLB、预览图、验证报告和历史版本。按需导出的素材另存到仓库根目录。 |

**模型项目不随 Git 同步，备份时请复制整个项目目录。** 最新源码可能无法还原历史版本和早期预览图。

## 提示

实测6.3astra（我用的是high）完全可以满足精修的一些需求，比如通过法线贴图模拟光照，精简模型面数之类的。甚至可以和astra说自己需要修改哪部分的mesh（在工作台中会标出mesh树结构）。

感觉使用这个工作台的时候只要充分发挥想象力就行了。GPT， mega cook on this model（

## 工作台使用截图

### 平底锅模型

材质视图中可以查看成品、场景层级和模型数据。

![平底锅的材质预览、场景层级和制作流程](docs/screenshots/frying-pan-material.png)

切换到线框视图，比较迭代前后版本的网格密度。

| 原版 · 40,488 个三角面 | 低面数版 · 992 个三角面 |
| --- | --- |
| ![平底锅原版线框](docs/screenshots/frying-pan-wireframe.png) | ![平底锅低面数版线框](docs/screenshots/frying-pan-low-poly.png) |

### 石子路面与贴图管理

石子路面只有 4 个顶点、2 个三角面。颜色贴图呈现石子的纹理，法线贴图让平面在光照下呈现凹凸感。

![石子路面在单个平面上的材质效果](docs/screenshots/pebble-path-material.png)

在贴图管理中可以预览 GLB 内嵌的法线贴图，查看分辨率、UV 通道和关联的材质与网格。

![石子路面的法线贴图及其关联材质与网格](docs/screenshots/pebble-path-normal.png)

### 更多功能正在开发中...
