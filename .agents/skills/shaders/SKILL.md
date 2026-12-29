---
name: shaders
description: 在本仓库为任意 Three.js 模型选用、制作、保存和验证可选的自定义 Shader。用于用户要求、项目已启用或制作中决定使用着色器的情况。普通 PBR 任务无需加载。
---

# 自定义 Shader

## 先确定是否使用和目标

- 按美术要求、性能预算和平台能力决定是否使用。用户明确要求使用或停用时遵从。没有自定义效果的任务不问平台、不创建目录。工作台显式停用后，除非用户改变要求，保留源码，沿用基础材质。
- 使用时优先读取用户已说的目标和项目 `project.json` 的 `shader.target`。若仍未知，问「Shader 要用于哪个平台或渲染管线？也可以只做网页预览。」等答复再创建文件。已说仅网页时使用 `threejs`。必要时澄清具体管线，不擅自默认其他平台。
- 在 `three/` 执行 `npm run shader -- <id> --target <platform>` 启用或换目标。新建时可向 `npm run create -- <id>` 追加 `--target <platform>`。工作台已配置同一目标时直接沿用。平台用小写英文、数字和连字符组成，以字母开头。停用执行 `npm run shader -- <id> --disable`，再重新交付。

## 内嵌优先

1. 先按 [材质](../materials/SKILL.md) 检查目标网格的基础材质。标准 PBR 能正确表达的贴图写进 GLB，网页 Shader 直接采样已有材质纹理。即使用户只需要 Shader 效果，也要保留有意义的基础材质。不要为了内嵌而占用无关槽位。
2. 复用的贴图只在 GLSL 声明对应的 `sampler2D`。运行时按材质属性名自动绑定，如 `map → uMap`、`normalMap → uNormalMap`、`roughnessMap → uRoughnessMap.g`、`metalnessMap → uMetalnessMap.b`、`aoMap → uAoMap.r`、`emissiveMap → uEmissiveMap`。通道从采样结果中取，例如 `texture2D(uRoughnessMap, uv).g`。读取原始通道时按需要处理材质系数、UV 和贴图变换，避免二次缩放。不要在 `textures`、`shaderTextures()` 或平台目录里重复提供这些图。
3. 只有无法由标准材质正确表达的效果数据（例如 POM 高度图）才通过 `effect.textures` 绑定外置图片。多处共用时引用同一文件。工作台按文件归类，内嵌纹理显示「Shader 引用」，外置图片只列在「Shader」页签。GLB 中提取的 `glb-数字` 文件仅供平台接入与下载。
4. 交付后按 GLB 的 `materials → textures → images` 核对图像索引。重排材质可能改变文件名，务必同步平台 Shader 的通道读取和接入说明。默认只交付平台源码与说明，明确要求时才启动引擎实测、创建测试工程或打包原生资源。

## 只写当前需要的文件

以下路径相对 `models/<id>/`。保留可独立导出的 [基础材质](../materials/SKILL.md)，不要把 `ShaderMaterial` 塞进 GLB。每次使用的效果必须落盘，禁止只在工作台临时注入。

- `src/shaders/threejs/` 存网页端完整顶点与片元 GLSL，供工作台、离线预览和阶段图共用。
- 目标为 `threejs` 时只需上面的平台目录。其他目标再写 `src/shaders/<platform>/`，放适配该引擎的实际源码和必要接入说明。目录内使用扁平文件，文件名用英数字、下划线、点和连字符。仅放交付文件，工具会打包该平台目录的全部文件。可用扩展名见 [打包工具](../../../three/tools/shaders.mjs)。不要用空壳或把网页 GLSL 改后缀冒充目标实现。变更目标时保留旧源码，当前交付不包含旧平台。
- `src/shaders/shader.json` 保存绑定和参数。按实际网格和效果替换下例。每个效果名称唯一，每个网格仅绑定一次，使用单材质网格。无参数或额外贴图时省略对应字段。

```json
{
  "effects": [{
    "name": "石子路视差",
    "meshes": ["Road"],
    "vertex": "road.vert.glsl",
    "fragment": "road.frag.glsl",
    "parameters": {
      "uDepth": { "label": "深度", "min": 0, "max": 0.1, "value": 0.025 }
    },
    "textures": { "uHeight": "height.png" }
  }]
}
```

## 网页渲染接口

- 使用 [共享渲染代码](../../../three/src/viewer/shaders.js) 的 Three.js `ShaderMaterial`，两个文件都需有 `main()`。按需声明 uniform。`vec3 uColor` 为基础色，`vec3 uLightDirection` 是指向主光源的世界空间单位向量，`vec3 uLightColor` 已乘强度。在线性色彩计算后按需使用 Three.js 的色调映射和颜色空间片段。
- 动态效果设置 `"animated": true` 并读取 `float uTime`（秒），六视角截图固定在零秒。透明效果可设置 `"transparent": true`。参数为浮点 uniform，须给有限的最小值、最大值和范围内的初值。工作台保存的 `project.json` 中 `shader.values` 按效果名和参数名覆盖初值，重新交付时写入导出配置。同步目标平台所用参数或说明如何从配置应用。
- 额外采样器用 `textures` 绑定 `assets/textures/` 中的 PNG、JPEG 或 WebP 文件。按非颜色数据、未翻转、重复采样读取。程序化贴图也可在 `src/index.js` 默认导出对象上实现同步 `shaderTextures(parameters)`，返回以 PNG 文件名为键、`{width,height,data}` 为值的对象，`data` 使用确定性的 RGBA8 字节。声明的文件名须与配置一致。`glb-数字` 名称保留给导出的内嵌图。

## 交付

白模和细化阶段使用基础材质。材质或最终阶段用 `npm run render -- <id> --stage material` 或 [完整交付](../delivery/SKILL.md) 在浏览器实际编译。检查开关对比、旋转视角和光照，动态效果检查播放。编译失败先修正源码。`output/export/shaders/` 包含生效配置和平台文件，`output/export/textures/` 按需含额外贴图及按 glTF 图像索引提取的原始贴图。说明目标平台接入方式和未经实测的部分，网页验证不能证明其他引擎已通过。

用户确认[导出](../export/SKILL.md)时，按指定版本和平台整理源码、配置与依赖。完整导出要让 `使用说明.md` 指向随附的接入文档，核对纹理路径、通道和参数。只要 Shader 时说明依赖哪些内嵌或外置贴图。已导出的文件不会随工作台设置更新。
