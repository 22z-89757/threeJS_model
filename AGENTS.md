# AI 建模约定

在当前仓库内用 Three.js 完成可重复生成的建模任务，默认交付自包含 GLB。先确认工作目录和目标模型 ID，检查现有文件，保留其他人的改动。仅讨论或审查时保持只读。除非明确要求，不修改其他工程或上传文件。

## 新模型工作流

1. 用户用一句话描述需求。父代理找三张参考图，每张都展示整体造型和美术风格。按 A、B、C 标注，简述各自特点。
2. 用户选一张，或组合不同图的造型和风格。确认后，父代理把选定的原图和要求交给子代理。子代理使用与父代理相同的模型和推理强度。
3. 子代理依次做白模、细化结构、制作材质。父代理负责美术监督，每阶段对照参考图看多视角预览，提出具体修改意见，由同一子代理调整。
4. 子代理导出并验证模型，父代理将成品交给用户验收。

## 为每个模型创建独立入口

1. 根据参考图和用途确定模型比例、尺寸和可动部件。交付时说明估算的尺寸。
2. 在 `three/src/assets/<model-id>/index.js` 创建或修改模型。ID 由小写字母、数字和连字符组成，以字母开头。模块默认导出的 `id` 与目录名一致，工具按 ID 直接加载，不需要注册表。引用同目录的其他源文件时加上扩展名。
3. 使用下列接口。将 `model-id`、参数和注释处替换为本次需求。所有参数应能写入 JSON，随机过程使用固定的整数种子。每次调用返回全新的、未挂载的 `THREE.Group`。

```js
import * as THREE from 'three';
import { finishAsset } from '../../core/geometry.js';
import { randomFromSeed } from '../../core/random.js';

export default {
  id: 'model-id',
  defaults: { seed: 42, height: 1 },
  build({ seed, height }) {
    const root = new THREE.Group();
    const random = randomFromSeed(seed);
    // Build the requested meshes here. Use random() for seeded variation.
    return finishAsset(root, height);
  }
};
```

## 几何与材质

- 米制，+Y 向上，默认 +Z 朝前。原点在包围盒底部中心，根节点保持单位变换。优先使用真实网格、标准 PBR 材质和顶点色，保持法线正确，避免负缩放、穿插和共面闪烁。
- 所有网格要有唯一名称，使用英文字母、数字、下划线和连字符。给材质命名，尽量复用同种材质。优先每个网格使用一个材质。预览相机、灯光、辅助线、背景、隐藏物件和未要求的地面或底座不进入 GLB。
- 可复用 [几何函数](three/src/core/geometry.js) 和 [基础部件](three/src/core/model-parts.js)。`finishAsset(root, height)` 会将静态网格烘焙到指定高度并居中。骨骼、动画、形态目标或实例化模型自行处理变换，保留节点层级与绑定。动画片段挂到 `root.animations`。
- `reference/` 只读。贴图按需求在本地制作。Node 导出工具支持未翻转的 RGBA8 数据纹理。不要让导出的模型依赖外部资源。

## 执行与交付

- 从根目录进入 `three/`。首次安装运行 `npm ci`。根据模型 ID 执行 `npm run model -- model-id`，命令会导出并验证。可追加 `--seed 42 --height 1.5` 覆盖参数。单独复验用 `npm run verify -- model-id`。不执行来源不明的模型脚本。
- 从源文件修改并重新生成模型。需要多档 LOD 时，各档用独立 ID，统一尺寸和轴心，逐一导出、回读并核对校验值。
- 只更新本次模型。检查 `export/<model-id>/manifest.json` 和 `renders/<model-id>/validation.json`，确认通过且 SHA-256 一致。修改预览工具后运行 `npm run build`。需要预览时用 `npm run dev`，只监听本机地址。
- 给出源文件、GLB、清单和报告路径，说明尺寸、三角面数、材质数、查看方法和未验证项。
- 仓库只分享通用工作流。模型源码、贴图、参考资料、生成物和凭据保留在本地。
