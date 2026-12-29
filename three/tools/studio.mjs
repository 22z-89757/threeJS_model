import { createReadStream, lstatSync, readdirSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { extname, join } from 'node:path';
import childProcess from 'node:child_process';
import { create } from './create.mjs';
import { publishedShaders, shaderPath, tune } from './shaders.mjs';
import { existing, exportFolder, prepareShader, update } from './project.mjs';
import { emptyTrash, trashProject, trashedProjects, restoreProject } from './trash.mjs';
import { models, project, stages, loadState, readJson, outputFiles, reference, renders, versions as versionsDir } from './project.mjs';

const images = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const types = { ...images, '.glb': 'model/gltf-binary', '.json': 'application/json', '.html': 'application/octet-stream' };

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

const list = (p, folder) => existing(p, folder, true) ? readdirSync(p.path(folder)) : [];
const optionalJson = (p, file) => existing(p, file) ? readJson(p.path(file)) : null;
const url = (p, name) => '/api/file/' + p.id + '/' + name.split('/').map(encodeURIComponent).join('/');

function gallery(p, folder) {
  return list(p, folder).filter(name => images[extname(name).toLowerCase()] && existing(p, folder + '/' + name))
    .sort((a,b) => a.localeCompare(b, 'zh-CN', { numeric: true }))
    .map(name => ({ name, url: url(p, folder + '/' + name) }));
}

function versions(p) {
  return [...list(p, versionsDir).filter(key => /^\d+-[a-f0-9]{12}$/.test(key)).sort().reverse(), 'legacy']
    .flatMap(key => {
      const { glb } = outputFiles(p, key);
      const file = existing(p, glb);
      return file ? [{ key, time: key === 'legacy' ? file.mtimeMs : Number(key.split('-')[0]), bytes: file.size }] : [];
    });
}

function summary(p) {
  const { id, displayName, updatedAt, status, mode, lastError } = loadState(p);
  const { poster } = outputFiles(p);
  return { id, displayName: displayName || id, updatedAt, status, mode, failed: !!lastError,
    busy: !!existing(p, '.building'), poster: existing(p, poster) ? url(p, poster) + '?t=' + updatedAt : null };
}

function library() {
  return readdirSync(models, { withFileTypes: true }).filter(d => d.isDirectory())
    .flatMap(d => {
      try { return [summary(project(d.name))]; }
      catch { return []; } // One incomplete project must not block the rest of the library.
    }).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

async function glbHash(file) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest('hex');
}

async function detail(p, version) {
  const state = loadState(p);
  const history = versions(p);
  if (version && !history.some(v => v.key === version)) fail('版本不存在', 404);
  const names = outputFiles(p, version);
  const files = {};
  for (const [key, name] of Object.entries(names)) {
    if (name && existing(p, name)) files[key] = url(p, name);
  }
  const manifest = optionalJson(p, names.manifest), report = optionalJson(p, names.report);
  const hash = files.glb ? await glbHash(p.path(names.glb)) : null;
  const pictures = { reference: gallery(p, reference) };
  for (const stage of stages) pictures[stage] = gallery(p, renders + '/' + stage);
  let shader, shaderError;
  if (manifest?.shader && version!=='legacy') {
    try {
      if (!hash || hash!==manifest.sha256) throw Error('GLB 与 Shader 版本不一致');
      const dir = names.glb.slice(0,names.glb.lastIndexOf('/'));
      const bundle = publishedShaders(p,dir,manifest.shader);
      const active = !!(version || (state.shader?.enabled && state.shader.target===manifest.shader.target));
      const pending = !version && active && tune(bundle.web.effects,state.shader.values || []);
      shader = { ...bundle.web, active, pending, target:bundle.metadata.target,
        files:bundle.metadata.files.map(path=>({ path, url:url(p,dir+'/'+path) })) };
    } catch (error) { shaderError = error.message; }
  }
  return { state, files, manifest, report, hash, version, history, pictures, shader, shaderError };
}

function serveAsset(p, relative, res) {
  const folders = [reference, ...stages.map(s => renders + '/' + s)];
  const isImage = folders.some(dir => relative.startsWith(dir + '/') &&
    !relative.slice(dir.length + 1).includes('/') && images[extname(relative).toLowerCase()]);
  let sidecar = false;
  const allowed = isImage || ['', ...versions(p).map(v => v.key)].some(v => {
    const names = outputFiles(p,v);
    if (Object.values(names).includes(relative)) return true;
    const prefix = names.glb.slice(0,names.glb.lastIndexOf('/')+1);
    if (v==='legacy' || !relative.startsWith(prefix)) return false;
    const path = relative.slice(prefix.length);
    const meta = optionalJson(p,names.manifest)?.shader;
    sidecar = !!meta?.files.includes(path) && shaderPath(path,meta.target);
    return sidecar;
  });
  if (!allowed || !existing(p, relative)) fail('文件不存在', 404);
  const ext = extname(relative).toLowerCase();
  res.setHeader('Content-Type', types[ext] || 'text/plain; charset=utf-8');
  if (sidecar) res.setHeader('Content-Disposition','attachment');
  if (ext === '.html') res.setHeader('Content-Disposition', 'attachment; filename="preview.html"');
  createReadStream(p.path(relative)).on('error', () => res.destroy()).pipe(res);
}

async function revealExports(p) {
  const folder = exportFolder(p);
  const command = process.platform === 'win32' ? join(process.env.SystemRoot,'explorer.exe')
    : process.platform === 'darwin' ? 'open' : 'xdg-open';
  // The file manager may stay open. Only wait for the OS to start it.
  await new Promise((resolve,reject)=>{
    const child = childProcess.spawn(command,[folder],{ stdio:'ignore', windowsHide:false });
    child.once('error',()=>reject(new Error('无法打开文件管理器。')));
    child.once('spawn',()=>{ child.unref(); resolve(); });
  });
  return { id:p.id };
}

async function changeLibrary(req, route) {
  if (req.headers['content-type'] !== 'application/json' || req.headers['x-studio'] !== 'local') fail('请求已拒绝', 403);
  let raw = '';
  req.setEncoding('utf8');
  for await (const part of req) {
    raw += part;
    if (raw.length > (route === 'empty-trash' ? 1048576 : 8192)) fail('请求内容过长');
  }
  const input = JSON.parse(raw);
  if (route === 'empty-trash') return emptyTrash(input.keys);
  if (typeof input.id !== 'string') fail('缺少模型 ID');
  const p = project(input.id);
  if (route === 'reveal') {
    if (Object.keys(input).length !== 1) fail('打开导出文件夹只需项目 ID');
    return revealExports(p);
  }
  if (route === 'delete') return trashProject(p,input.updatedAt);
  if (route === 'restore') return restoreProject(p,input.key);
  if (route === 'shader') {
    if (input.version || typeof input.enabled!=='boolean') fail('仅可配置当前项目');
    const lock = p.path('.building');
    if (lstatSync(lock,{throwIfNoEntry:false})) fail('项目正在构建',409);
    const fd = openSync(lock,'wx');
    try {
      const state = loadState(p);
      if (state.updatedAt !== input.updatedAt) fail('项目已更新，请刷新后重试',409);
      const shader = { ...state.shader };
      if (input.values !== undefined) {
        const meta = optionalJson(p,outputFiles(p).manifest)?.shader;
        if (!shader.enabled || !input.enabled || !meta || meta.target!==shader.target) fail('没有可调整的 Shader',409);
        const bundle = publishedShaders(p,'output/export',meta);
        tune(bundle.web.effects,input.values,true);
        shader.values = input.values.map(({name,key,value})=>({name,key,value}));
      } else if (input.enabled) Object.assign(shader,prepareShader(p,input.target));
      else shader.enabled = false;
      update(p,state,{shader});
      return { shader };
    } finally { closeSync(fd); unlinkSync(lock); }
  }
  if (typeof input.displayName !== 'string' || typeof input.brief !== 'string') fail('请填写项目信息');
  create(p, input.mode, { displayName: input.displayName.trim().slice(0, 64), brief: input.brief.trim().slice(0, 1000), target:input.target });
  return { id: p.id };
}

export async function studio(req, res, next) {
  const host = req.headers.host;
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host) ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)) {
    res.writeHead(403).end();
    return;
  }
  const { pathname, searchParams, search } = new URL(req.url, 'http://' + host);
  res.setHeader('X-Frame-Options', 'DENY');
  if (pathname === '/studio.html') req.url = '/index.html' + search;
  if (!pathname.startsWith('/api/')) return next();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const [, , route, id, ...parts] = pathname.split('/');
    let result;
    if (req.method === 'POST' && ['/api/create','/api/delete','/api/restore','/api/reveal','/api/empty-trash','/api/shader'].includes(pathname)) {
      if (req.headers.origin !== 'http://' + host) fail('请求已拒绝', 403);
      result = await changeLibrary(req, route);
    } else if (req.method !== 'GET') fail('不支持的操作', 405);
    else if (pathname === '/api/projects') result = library();
    else if (pathname === '/api/trash') result = trashedProjects();
    else if (route === 'project' && id) result = await detail(project(id), searchParams.get('version') || '');
    else if (route === 'file' && id) return serveAsset(project(id), parts.map(decodeURIComponent).join('/'), res);
    else fail('请求不存在', 404);
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = error.status || 400;
    res.end(JSON.stringify({ error: error.code === 'EEXIST' ? '这个模型 ID 已被使用' : error.message }));
  }
}
