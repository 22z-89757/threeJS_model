# Three.js AI 建模工作流

用一句话描述想做的模型，AI 默认直接用 Three.js 建模，在本地导出并验证 GLB。

## 第一次使用

安装 Node.js 22.12.0 或更高版本，用自己的 AI 编程助手打开仓库根目录。让助手读取 [AGENTS.md](AGENTS.md)，然后说出需求。

```text
Create a 32 cm tall ceramic vase with a narrow neck and a matte blue glaze.
```

## 建模模式

- **快速模式（默认）**　直接按描述建模，跳过参考图和选图确认。
- **参考图模式**　说「先看参考图」就会提供三张图。你可以选一张，也可以选 A 的造型和 C 的风格。确认后，子代理负责建模，父代理负责美术监督。

如果你要求高质量模型但没指定模式，AI 会先问是否使用参考图模式。选「不用」也会按你的质量要求直接建模。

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
