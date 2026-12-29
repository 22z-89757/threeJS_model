import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

export const stages = ['white', 'detail', 'material', 'final'];
export const json = data => JSON.stringify(data, null, 2) + '\n';
export const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
export const models = fileURLToPath(new URL('../../models/', import.meta.url));
const exportsRoot = fileURLToPath(new URL('../../output', import.meta.url));

// Always open the same project folder, even when inspecting a past version.
// Check each level before proceeding so a junction cannot redirect a write.
export function exportFolder(p) {
  loadState(p);
  const folder = join(exportsRoot, p.id);
  for (const dir of [exportsRoot, folder]) {
    try { mkdirSync(dir); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (!lstatSync(dir).isDirectory()) throw Error('导出路径必须是本地目录，不能是链接或文件。');
    }
  }
  return folder;
}

// Check every component of a known project-relative path, including archives.
export function existing(p, relative, directory = false) {
  let stat, current = p.dir;
  for (const part of relative.split('/')) {
    if (!part || part === '..' || part === '.' || part.includes('\\')) return;
    current += '/' + part;
    stat = lstatSync(current, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink()) return;
  }
  if (directory ? stat.isDirectory() : stat.isFile()) return stat;
}

export const reference = 'assets/reference';
export const renders = 'output/renders';
export const versions = 'output/versions';
const folders = ['src', 'assets', reference, 'assets/textures', 'assets/imports',
  'output', 'output/export', 'output/reports', versions, renders,
  ...stages.map(stage => renders + '/' + stage)];

export function outputFiles(p, version = '') {
  if (version === 'legacy') {
    const base = 'assets/archive/legacy/';
    const dir = base + 'export/' + p.id;
    const views = base + 'renders/' + p.id;
    return { glb:dir + '/' + p.file, manifest:dir + '/manifest.json',
      report:views + '/validation.json', poster:views + '/preview.png' };
  }
  if (version && !/^\d+-[a-f0-9]{12}$/.test(version)) throw new Error('Invalid version.');
  const dir = version ? versions + '/' + version : 'output/export';
  return { glb:dir + '/' + p.file, manifest:dir + '/manifest.json',
    report:(version ? dir : 'output/reports') + '/validation.json',
    html:dir + '/preview.html', poster:dir + '/preview.png' };
}

// Preserve the old archive as a unit. It can include earlier sources and originals.
const moves = { reference, textures:'assets/textures', archive:'assets/archive',
  export:'output/export', reports:'output/reports', renders, versions };
export function migrationPlan(p) {
  return Object.entries(moves).filter(([from]) => lstatSync(p.path(from), { throwIfNoEntry:false }));
}

export function migrate(p, plan) {
  for (const [from, to] of plan) {
    if (!lstatSync(p.path(from)).isDirectory() || lstatSync(p.path(to), { throwIfNoEntry:false })) {
      throw new Error('Cannot migrate ' + from + ' to ' + to + ' without conflicts.');
    }
  }
  for (const root of ['assets','output']) mkdirSync(p.path(root), { recursive:true });
  const moved = [];
  try {
    for (const [from, to] of plan) {
      renameSync(p.path(from),p.path(to));
      moved.push([from,to]);
    }
  } catch (error) {
    for (const [from,to] of moved.reverse()) renameSync(p.path(to),p.path(from));
    throw error;
  }
}

export function project(id) {
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) || /^(con|prn|aux|nul|com\d|lpt\d)$/.test(id)) {
    throw new Error('Invalid model ID. Use lowercase words separated by hyphens, starting with a letter.');
  }
  const dir = join(models, id);
  const path = name => join(dir, name);
  for (const file of [models, dir, ...folders.map(path), path('assets/archive'), path('project.json'), path('src/index.js'),
    path('src/shaders'), path('output/export/shaders'), path('output/export/textures')]) {
    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error('Unexpected linked project path: ' + file);
    }
  }
  return { id, dir, path, folders, source: 'models/' + id + '/src/index.js', file: id + '.glb' };
}

// Write through a sibling file so an interrupted write cannot truncate a previous artifact.
export function save(file, content) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, content, { flag: 'wx' });
    renameSync(temporary, file);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

// Preserve the previous set if a write fails partway through publication.
// A null value retires an obsolete preview after it has been archived.
export function publish(p, results, commit) {
  const changes = [];
  try {
    for (const [name, content] of results) {
      const file = p.path(name);
      const info = lstatSync(file, { throwIfNoEntry: false });
      if (info && !info.isFile()) throw new Error('Expected a regular output file: ' + file);
      const previous = info ? file + '.' + randomUUID() + '.bak' : null;
      if (previous) renameSync(file, previous);
      changes.push({ file, previous });
      if (content !== null) save(file, content);
    }
    commit();
  } catch (error) {
    for (const { file, previous } of changes.reverse()) {
      if (previous) renameSync(previous, file);
      else if (existsSync(file)) unlinkSync(file);
    }
    throw error;
  }
  for (const { previous } of changes) if (previous) unlinkSync(previous);
}

export function loadState(p) {
  if (!existsSync(p.path('project.json'))) throw new Error('Run npm run create -- ' + p.id + ' first.');
  const state = readJson(p.path('project.json'));
  if (state.id !== p.id || state.schema !== 1 || !['quick', 'reference'].includes(state.mode)) {
    throw new Error('Invalid project.json for ' + p.id);
  }
  return state;
}

export function update(p, state, changes) {
  save(p.path('project.json'), json({ ...state, ...changes, updatedAt: new Date().toISOString() }));
}

export function shaderTarget(value) {
  const name = typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, '-') : '';
  if (['web','three.js','webgl','网页','仅网页'].includes(name)) return 'threejs';
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name) || name.length > 48 ||
      /^(con|prn|aux|nul|com\d|lpt\d)$/.test(name)) {
    throw Error('请指定 Shader 目标平台，用英文、数字或连字符命名。仅网页请填 threejs。');
  }
  return name;
}

export function prepareShader(p, target) {
  target = shaderTarget(target);
  for (const platform of new Set(['threejs',target])) {
    const dir = p.path('src/shaders/' + platform);
    if (lstatSync(dir, { throwIfNoEntry:false })?.isSymbolicLink()) throw Error('Invalid shader directory');
    mkdirSync(dir, { recursive:true });
  }
  return { enabled:true, target };
}
