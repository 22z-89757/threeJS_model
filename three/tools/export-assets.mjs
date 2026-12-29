import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { parseArgs } from 'node:util';
import { existing, exportFolder, loadState, outputFiles, project, readJson } from './project.mjs';
import { glbTextures, publishedShaders, tune } from './shaders.mjs';

function instructions(p, version, bytes, files, bundle) {
  const lines = ['# ' + p.id + ' 使用说明', ''];
  if (version) lines.push('历史版本 `' + version + '`', '');
  lines.push('在支持 glTF 2.0 的工具中导入 `' + p.file + '`。模型以米为单位，Y 轴向上，基础材质随 GLB 加载。');
  const doc = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const images = [...files.keys()].filter(path=>path.startsWith('textures/glb-'));
  if (images.length) {
    lines.push('', '## 内嵌贴图', '', '手动创建材质时可使用以下原图。直接加载 GLB 时无需重复绑定。','');
    for (const [i,m] of (doc.materials || []).entries()) {
      const pbr = m.pbrMetallicRoughness;
      for (const [slot,label] of [[pbr?.baseColorTexture,'基础色（sRGB，A 为透明度）'],
        [m.normalTexture,'法线（线性）'],[pbr?.metallicRoughnessTexture,'粗糙度 G、金属度 B（线性）'],
        [m.occlusionTexture,'环境遮蔽 R（线性）'],[m.emissiveTexture,'自发光（sRGB）']]) {
        if (!slot) continue;
        const index = doc.textures[slot.index].source;
        const path = images.find(name=>name.startsWith('textures/glb-'+index+'.'));
        if (path) lines.push('- 材质 ' + i + ' · ' + label + ' · `' + path + '`');
      }
    }
  }
  if (bundle) {
    const { target } = bundle.metadata;
    lines.push('', '## 自定义 Shader', '',
      '单独加载 GLB 只能显示基础材质。网页端按 `shaders/shader.json` 中的网格和参数绑定 `shaders/threejs/` 下的着色器。','');
    for (const effect of bundle.web.effects) {
      lines.push('- 网格 `' + effect.meshes.join('`、`') + '` 使用 `' + effect.vertex + '` 和 `' + effect.fragment + '`。');
      for (const [key,spec] of Object.entries(effect.parameters || {})) {
        lines.push('  - `' + key + '` 的默认值为 ' + spec.value + '，可调范围为 ' + spec.min + ' 至 ' + spec.max + '。');
      }
      for (const [sampler,name] of Object.entries(effect.textures || {})) {
        lines.push('  - `' + sampler + '` 绑定 `textures/' + name + '`，按非颜色数据读取。');
      }
    }
    if (target!=='threejs') {
      const folder = 'shaders/'+target+'/';
      lines.push('', '在目标平台中使用 `' + folder + '` 下的适配文件。导出过程不启动引擎。');
      for (const name of files.keys()) {
        if (name.startsWith(folder) && /\.md$/i.test(name)) lines.push('', '[查看接入说明](' + name + ')');
      }
    }
  }
  return lines.join('\n')+'\n';
}

// Read only a single verified snapshot. Never run model code or collect an
// entire build directory, which may also hold stale or unrelated files.
function collect(p, version, only) {
  const state = loadState(p);
  if (!version && (state.lastError || existing(p,'.building'))) throw Error('请等待当前项目成功交付后再导出。');
  const { glb, manifest, report } = outputFiles(p,version);
  for (const name of [glb,manifest,report]) {
    if (!existing(p,name)) throw Error('缺少已验证的成品文件 ' + name);
  }
  const data = readJson(p.path(manifest)), check = readJson(p.path(report));
  const bytes = readFileSync(p.path(glb));
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (data.id!==p.id || check.id!==p.id || check.status!=='passed' || check.sha256!==hash ||
      data.sha256!==hash || data.shader?.sha256!==check.shaderSha256) {
    throw Error('成品与验证报告不一致，请检查所选版本。');
  }
  const files = new Map();
  if (only.includes('full') || only.includes('glb')) files.set(p.file,bytes);
  if (only.every(kind=>kind==='glb')) return files;
  const bundle = publishedShaders(p,posix.dirname(glb),data.shader);
  if (!version && ((state.shader?.enabled ? state.shader.target : undefined)!==data.shader?.target ||
      (bundle && tune(bundle.web.effects,state.shader.values || [])))) {
    throw Error('Shader 配置已更改，请重新交付后再导出。');
  }
  const resources = bundle?.files ?? glbTextures(bytes);
  for (const kind of only) {
    if (kind==='glb') continue;
    const selected = [...resources].filter(([name])=>kind==='full' || name.startsWith(kind+'/') || name===kind);
    if (!selected.length && kind!=='full') throw Error('此版本没有所选资源 ' + kind);
    for (const [name,content] of selected) files.set(name,content);
  }
  if (only.includes('full')) files.set('使用说明.md',instructions(p,version,bytes,files,bundle));
  return files;
}

function destination(p, version) {
  const root = exportFolder(p);
  if (!version && !readdirSync(root).length) return root;
  // Leave any previous exports and user files untouched.
  for (let n = version ? 1 : 2; ; n++) {
    const folder = join(root, (version || 'export') + (n===1 ? '' : '-'+n));
    try { mkdirSync(folder); return folder; }
    catch (error) { if (error.code!=='EEXIST') throw error; }
  }
}

const { positionals, values } = parseArgs({allowPositionals:true, options:{
  only:{type:'string',multiple:true}, version:{type:'string',default:''}
}});
if (positionals.length!==1 || !values.only?.length) {
  throw Error('用法 npm run export -- <id> --only glb|full|textures|shaders [--version <key>]');
}
const p = project(positionals[0]);
const files = collect(p,values.version,values.only);
const folder = destination(p,values.version);
for (const [name,content] of files) {
  const file = join(folder,name);
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,content,{flag:'wx'});
}
console.log(folder);
for (const name of files.keys()) console.log('  '+name);
