import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));

// Bundle only the embedded asset preview used for delivery and stage captures.
export async function preview(p, bytes, shader) {
  const { output } = await build({
    root, configFile: false, logLevel: 'error',
    build: { write: false, modulePreload: false, rolldownOptions: { input: 'src/viewer/viewer.js' } }
  });
  const scripts = output.filter(item => item.type === 'chunk');
  if (scripts.length !== 1) throw new Error('The offline viewer must use a single script.');
  const script = scripts[0].code.replace(/<\/script/gi, '<\\/script');
  const css = output.find(item => item.fileName.endsWith('.css')).source;
  const license = readFileSync(new URL('../node_modules/three/LICENSE', import.meta.url), 'utf8');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${p.id} · 模型预览</title>
  <link rel="icon" href="data:,">
  <style>${css}</style>
  <!-- ${license} -->
</head>
<body>
  <header hidden>
    <div><strong id="name"></strong><small id="size"></small></div>
    ${shader ? '<button id="shader-preview" aria-pressed="true">Shader</button>' : ''}
  </header>
  <main>
    <div id="status" role="status"></div>
  </main>
  <footer hidden>
    <div id="motion" hidden>
      <select aria-label="选择动画"></select>
      <button type="button" id="play">播放</button>
    </div>
    <nav aria-label="切换视角">
      <button data-view="angle">斜视</button>
      <button data-view="front">正面</button>
      <button data-view="side">侧面</button>
      <button data-view="top">俯视</button>
      <button data-view="bottom">仰视</button>
      <button data-view="back">背面</button>
    </nav>
    <small>拖动旋转 · 滚轮缩放 · 右键平移 · 点击视角重新居中</small>
  </footer>
  <script id="embedded-glb" type="application/octet-stream" data-name="${p.file}">${bytes.toString('base64')}</script>
  ${shader ? '<script type="application/json" id="embedded-shader">'+JSON.stringify(shader).replaceAll('<','\\u003c')+'</script>' : ''}
  <script type="module">${script}</script>
</body>
</html>`;
}
