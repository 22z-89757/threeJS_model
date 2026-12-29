import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, mkdirSync, rmdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { shaderTarget } from './project.mjs';

const configFile = 'shaders/shader.json';
const image = /\.(png|jpg|jpeg|webp)$/i;
const code = /\.(glsl|vert|frag|wgsl|shader|hlsl|hlsli|cginc|shadergraph|gdshader|gdshaderinc|ush|usf|metal|sc|inc|fx|fxh|effect|shaderlab|mat|json|txt|md)$/i;
const reserved = /^(con|prn|aux|nul|com\d|lpt\d)\./i;

function check(condition, message) {
  if (!condition) throw Error('Shader · ' + message);
}
function filename(name, type) {
  check(typeof name === 'string' && /^[a-z0-9_][\w.-]{0,126}$/i.test(name) &&
    !reserved.test(name) && type.test(name), '无效的文件名 ' + name);
  return name;
}
function regular(file, folder = false) {
  const stat = lstatSync(file, { throwIfNoEntry:false });
  check(folder ? stat?.isDirectory() : stat?.isFile(), '缺失或链接路径 ' + file);
  return stat;
}
function read(file, binary = false) {
  const stat = regular(file);
  check(stat.size > 0 && stat.size <= (binary ? 32 : 2)*1024*1024, '文件为空或超过大小限制 ' + file);
  return readFileSync(file);
}

function parseConfig(data) {
  const { effects } = JSON.parse(data);
  check(Array.isArray(effects) && effects.length, 'shader.json 需要 effects 数组');
  const used = new Set(), labels = new Set();
  for (const effect of effects) {
    const { name, meshes, vertex, fragment, parameters = {}, textures = {}, animated = false } = effect;
    check(typeof name === 'string' && name.trim() && Array.isArray(meshes) && meshes.length, '需指定效果名与网格');
    check(!labels.has(name), '重复的效果名称 ' + name);
    labels.add(name);
    check(effect.transparent===undefined || typeof effect.transparent==='boolean', 'transparent 需为布尔值');
    for (const id of meshes) {
      check(typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id) && !used.has(id), '无效或重复绑定的网格 ' + id);
      used.add(id);
    }
    filename(vertex, /\.(vert|glsl)$/i);
    filename(fragment, /\.(frag|glsl)$/i);
    check(typeof animated === 'boolean', 'animated 需为布尔值');
    const names = new Set(['uMap','uNormalMap','uColor','uTime','uLightDirection','uLightColor','uRoughnessMap','uMetalnessMap']);
    for (const fields of [parameters, textures]) {
      check(fields && typeof fields === 'object' && !Array.isArray(fields), '无效的参数或贴图配置');
      for (const key of Object.keys(fields)) {
        check(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) && !names.has(key) && !(key in Object.prototype), '重复或无效的 uniform ' + key);
        names.add(key);
      }
    }
    for (const [key, spec] of Object.entries(parameters)) {
      const { min, max, value } = spec;
      check([min,max,value].every(Number.isFinite) && min < max && min <= value && value <= max &&
        (spec.label === undefined || typeof spec.label === 'string'), '检查参数范围 ' + key);
    }
    for (const file of Object.values(textures)) filename(file,image);
  }
  return effects;
}

// User-set defaults live in project.json. Never rewrite the author's GLSL or
// apply overrides to a different effect just because its list index matches.
export function tune(effects, values, strict=false) {
  check(Array.isArray(values), '参数格式无效');
  let changed = false;
  for (const entry of values) {
    const effect = effects.find(item=>item.name===entry.name);
    const spec = effect?.parameters?.[entry.key];
    const valid = spec && Number.isFinite(entry.value) && entry.value>=spec.min && entry.value<=spec.max;
    if (strict) check(valid,'参数不存在或超出范围');
    if (valid && spec.value!==entry.value) {
      spec.value=entry.value;
      changed=true;
    }
  }
  return changed;
}

// The manifest binds every portable sidecar to the GLB, including target-only files.
function pack(target, files) {
  const paths = [...files.keys()].sort();
  check(new Set(paths.map(n=>n.toLowerCase())).size===paths.length, '文件名大小写冲突');
  const hash = createHash('sha256').update(target);
  for (const path of paths) {
    const data = files.get(path);
    hash.update('\n' + path + ':' + data.length + ':').update(data);
  }
  const effects = parseConfig(files.get(configFile));
  const sources = {}, textures = {};
  for (const effect of effects) {
    for (const name of [effect.vertex,effect.fragment]) {
      const source = files.get('shaders/threejs/' + name)?.toString('utf8');
      check(source?.trim(), '缺少网页着色器 ' + name);
      sources[name] = source;
    }
    for (const name of Object.values(effect.textures || {})) {
      const bytes = files.get('textures/' + name);
      check(bytes, '缺失贴图 ' + name);
      const type = name.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg');
      textures[name] = 'data:image/' + type + ';base64,' + bytes.toString('base64');
    }
  }
  if (target !== 'threejs') check(paths.some(path=>path.startsWith('shaders/'+target+'/')), '缺少目标平台文件 ' + target);
  return { files, metadata:{ target, files:paths, sha256:hash.digest('hex') }, web:{ effects, sources, textures } };
}

export function sourceShaders(p, shader, bytes, generated = {}) {
  if (!shader?.enabled) return null;
  const target = shaderTarget(shader.target);
  const files = new Map([[configFile, read(p.path('src/'+configFile))]]);
  const effects = parseConfig(files.get(configFile));
  if (tune(effects,shader.values || [])) {
    const config = { ...JSON.parse(files.get(configFile)), effects };
    files.set(configFile,Buffer.from(JSON.stringify(config,null,2)+'\n'));
  }
  regular(p.path('src/shaders/threejs'),true);
  const gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const meshNames = new Set(gltf.nodes.filter(node=>node.mesh !== undefined).map(node=>node.name));
  for (const effect of effects) {
    for (const name of effect.meshes) check(meshNames.has(name), '找不到网格 ' + name);
    for (const name of [effect.vertex,effect.fragment]) {
      const path = 'shaders/threejs/' + name;
      files.set(path, read(p.path('src/'+path)));
    }
    for (const name of Object.values(effect.textures || {})) {
      check(!/^glb-\d+\./i.test(name), 'glb-数字 为内嵌贴图保留');
      const path = 'textures/' + name;
      files.set(path, Object.hasOwn(generated,name) ? generated[name] : read(p.path('assets/'+path),true));
    }
  }
  if (target !== 'threejs') {
    const dir = 'shaders/' + target + '/';
    regular(p.path('src/'+dir),true);
    for (const name of readdirSync(p.path('src/'+dir))) {
      filename(name, code);
      const content = read(p.path('src/'+dir+name));
      check(content.toString('utf8').trim(), '目标文件为空 ' + name);
      files.set(dir + name, content);
    }
  }
  for (const [path,content] of glbTextures(bytes,gltf)) files.set(path,content);
  return pack(target, files);
}

// Use the same original image bytes and glTF indices for both plain GLBs and
// Shader deliveries. This also preserves packed channels and texture bindings.
export function glbTextures(bytes, gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))) {
  const files = new Map();
  const offset = 28 + bytes.readUInt32LE(12);
  for (const [i, entry] of (gltf.images || []).entries()) {
    const inline = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(entry.uri || '');
    const mime = inline ? inline[1].toLowerCase() : entry.mimeType;
    const ext = { 'image/png':'png', 'image/jpeg':'jpg', 'image/webp':'webp' }[mime];
    check(ext, '无法导出贴图 ' + i);
    const path = 'textures/glb-'+i+'.'+ext;
    if (inline) {
      files.set(path,Buffer.from(entry.uri.slice(inline[0].length),'base64'));
      continue;
    }
    const view = gltf.bufferViews?.[entry.bufferView];
    check(view?.buffer === 0 && !entry.uri && !gltf.buffers?.[0]?.uri, '需要内嵌贴图 ' + i);
    const start = offset + (view.byteOffset ?? 0);
    // Three rounds bufferViews to four bytes. External image files must end
    // exactly at PNG IEND, JPEG EOI or the declared WebP RIFF length.
    let end = start + view.byteLength;
    check(Number.isSafeInteger(start) && start>=offset && Number.isSafeInteger(end) &&
      end>start && end<=bytes.length, '无效的内嵌贴图范围');
    if (ext === 'webp') end = start + 8 + bytes.readUInt32LE(start+4);
    else for (let i=0; i<3 && bytes[end-1]===0; i++) end--;
    check(end>start && end<=start+view.byteLength,'无效的内嵌贴图长度');
    files.set(path, bytes.subarray(start,end));
  }
  return files;
}

// Only paths matching the published, platform-specific layout are ever read.
export function shaderPath(path, target) {
  if (path === configFile) return true;
  const parts = path.split('/');
  if (parts.length===2 && parts[0]==='textures') return !!filename(parts[1],image);
  if (parts.length!==3 || parts[0]!=='shaders' || !['threejs',shaderTarget(target)].includes(parts[1])) return false;
  return !!filename(parts[2],code);
}

export function publishedShaders(p, dir, metadata, rebuilding = false) {
  if (!metadata) return null;
  const target = shaderTarget(metadata.target);
  const files = new Map();
  for (const path of metadata.files) {
    check(shaderPath(path,target), '无效的交付路径');
    let parent = p.dir;
    let missing = false;
    for (const part of (dir+'/'+path).split('/').slice(0,-1)) {
      parent += '/' + part;
      if (rebuilding && !lstatSync(parent,{throwIfNoEntry:false})) { missing=true; break; }
      regular(parent,true);
    }
    const file = p.path(dir+'/'+path);
    if (rebuilding && (missing || !lstatSync(file,{throwIfNoEntry:false}))) continue;
    files.set(path, read(file,path.startsWith('textures/')));
  }
  // An incomplete old export can be repaired from source. Verification and
  // browser reads still require a complete, matching set.
  if (rebuilding) return {files,metadata};
  const bundle = pack(target,files);
  check(bundle.metadata.sha256===metadata.sha256, '文件已改变，请重新交付');
  return bundle;
}

// Use the same rollback as the GLB. Retire only files owned by the old manifest.
export function stageShaders(p, results, previous, next) {
  const retired = new Set();
  const dir = 'output/export/';
  for (const path of previous?.files.keys() || []) {
    if (next?.files.has(path)) continue;
    results.set(dir+path,null);
    retired.add(dirname(p.path(dir+path)));
  }
  for (const [path,bytes] of next?.files || []) {
    const parent = dirname(p.path(dir+path));
    check(!lstatSync(parent,{throwIfNoEntry:false})?.isSymbolicLink(), '拒绝链接路径');
    mkdirSync(parent,{recursive:true});
    if (!previous?.files.has(path)) check(!lstatSync(p.path(dir+path),{throwIfNoEntry:false}), '存在未管理的同名文件 ' + path);
    results.set(dir+path,bytes);
  }
  return () => {
    for (const folder of [...retired].sort((a,b)=>b.length-a.length)) {
      try { rmdirSync(folder); } catch (e) { if (!['ENOTEMPTY','ENOENT','EEXIST'].includes(e.code)) throw e; }
    }
  };
}
