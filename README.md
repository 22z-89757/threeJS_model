# Three.js AI 建模工作流

把仓库交给能读写项目文件、运行终端命令的 AI 编程助手，描述要做的物体。助手编写可修改的 Three.js 源码，工具在本地导出 GLB、回读验证并生成报告。仓库从空目录开始，不附带模型、贴图或模型列表。

## 第一次使用

1. 安装 Node.js 22.12.0 或更高版本。用自己的 AI 助手打开仓库根目录。服务商和账号在助手中配置，无需把密钥写进仓库。
2. 请助手先读 [AGENTS.md](AGENTS.md)，再说明物体、风格、尺寸、用途以及哪些部分要能单独调整。有参考图时可放入本地 `reference/`。
3. 让助手完成建模、导出和验证。下方是一条可以直接使用的请求，换成自己的需求即可。

```text
Read AGENTS.md and follow the local Three.js workflow.
Create an original ceramic vase, 0.32 m tall, with a narrow neck,
a rounded rim and a matte blue glaze. Use the ID ceramic-vase.
Install dependencies if needed, generate and verify the GLB,
then give me the output paths and local preview instructions.
```

之后可以继续描述要修改的部位。沿用同一个 ID 会更新该模型。需要保留两个版本时，给新版本另取 ID。

## 本地命令

AI 可以代为执行。手动运行时从仓库根目录进入 `three/`。首次安装或锁文件更新后执行 `npm ci`。

```powershell
Set-Location ./three
npm ci
```

以下命令假设 AI 已创建 `src/assets/ceramic-vase/index.js`。把 `ceramic-vase` 换成实际的模型 ID。

```powershell
npm run model -- ceramic-vase
npm run dev
```

打开[本地预览](http://127.0.0.1:5173/)，拖入导出的 GLB。可旋转、缩放、切换正面、侧面、俯视和斜视，检查尺寸和轮廓。按 `Ctrl+C` 停止本地服务。已有 GLB 可以直接预览。

| 相对仓库根目录的路径 | 内容 |
| --- | --- |
| `three/src/assets/ceramic-vase/index.js` | AI 编写的模型源文件 |
| `export/ceramic-vase/ceramic-vase.glb` | 交付模型 |
| `export/ceramic-vase/manifest.json` | 参数、尺寸、几何统计和 SHA-256 |
| `renders/ceramic-vase/validation.json` | GLB 合规、回读和重复构建结果 |

在 `three/` 运行 `npm run verify -- ceramic-vase` 可重新验证磁盘上的文件。通过后仍需人工判断外观。模型源码、参考图和生成物默认只在本机，更新或换机器前请单独备份。
