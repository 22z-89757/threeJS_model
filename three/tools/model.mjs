import './environment.mjs';
import { existsSync, readFileSync, mkdirSync, copyFileSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { dirname } from 'node:path';
import { PNG } from 'pngjs';
import { sourceShaders, publishedShaders, stageShaders } from './shaders.mjs';
import { project, stages, loadState, update, json, readJson, save, publish,
  outputFiles, renders, versions, migrationPlan, migrate, prepareShader } from './project.mjs';
import { create } from './create.mjs';
import { definitionFor, generate, sha256 } from './export.mjs';
import { verify } from './verify.mjs';
import { preview } from './preview.mjs';
import { render } from './render.mjs';

const options = {
  create: ['mode','target'], shader: ['target','disable'], migrate: [], render: ['stage', 'height', 'seed'], model: ['height', 'seed'],
  verify: [], preview: [], deliver: ['height', 'seed']
};
const [command, ...args] = process.argv.slice(2);
if (!Object.hasOwn(options, command)) throw new Error('Unknown command.');
const { positionals, values } = parseArgs({
  args, allowPositionals: true,
  options: Object.fromEntries(options[command].map(key => [key, { type: key==='disable'?'boolean':'string' }]))
});
if (positionals.length !== 1) throw new Error('Usage: npm run ' + command + ' -- <model-id>');
const p = project(positionals[0]);
const stage = values.stage ?? 'final';
if (!stages.includes(stage)) throw new Error('Unknown stage. Use ' + stages.join(', '));
const overrides = {};
for (const key of ['seed', 'height']) {
  if (values[key] === undefined) continue;
  if (!values[key].trim()) throw new Error('Missing ' + key);
  overrides[key] = Number(values[key]);
}

const { glb, manifest, report, html:interactive, poster } = outputFiles(p);

function readExport() {
  return { bytes: readFileSync(p.path(glb)), data: readJson(p.path(manifest)) };
}

// Archive the last output before a different binary replaces it. No model code runs here.
function archivePrevious(hash, previous, next) {
  if (!existsSync(p.path(glb))) return false;
  const old = sha256(readFileSync(p.path(glb)));
  if (old === hash && previous?.metadata.sha256 === next?.metadata.sha256) return false;
  const dir = versions + '/' + Date.now() + '-' + (previous?.metadata.sha256 || old).slice(0, 12);
  mkdirSync(p.path(dir));
  for (const name of [glb, manifest, interactive, poster, report]) {
    if (existsSync(p.path(name))) copyFileSync(p.path(name), p.path(dir + '/' + name.split('/').at(-1)));
  }
  for (const [path,bytes] of previous?.files || []) {
    const dest = p.path(dir+'/'+path);
    mkdirSync(dirname(dest),{recursive:true});
    save(dest,bytes);
  }
  return true;
}

async function run(state) {
  const definition = await definitionFor(p);
  const fromDisk = command === 'verify' || command === 'preview';
  const asset = fromDisk ? readExport() : await generate(p, definition, overrides);
  const { data, bytes } = asset;
  const partial = command==='render' && ['white','detail'].includes(stage);
  const old = command!=='render' && existsSync(p.path(manifest)) ? readJson(p.path(manifest)).shader : null;
  const previous = publishedShaders(p,'output/export',old,!fromDisk);
  if (!state.shader && existsSync(p.path('src/shaders/shader.json'))) {
    throw Error('已发现 Shader 源码。请先确认目标平台，执行 npm run shader -- '+p.id+' --target <platform> 或 --disable。');
  }
  let bundle = null;
  if (state.shader?.enabled && !partial) {
    const generated = Object.create(null);
    if (definition.shaderTextures) {
      for (const [name,rgba] of Object.entries(definition.shaderTextures(data.parameters))) {
        if (!name.endsWith('.png') || rgba.data?.length!==rgba.width*rgba.height*4) throw Error('Expected RGBA8 shader PNG: '+name);
        generated[name] = PNG.sync.write(rgba);
      }
    }
    bundle = sourceShaders(p,state.shader,bytes,generated);
  }
  if (fromDisk && previous?.metadata.sha256 !== bundle?.metadata.sha256) {
    throw Error('Shader 配置或源码已变化，请重新交付。');
  }
  if (bundle) data.shader = bundle.metadata;
  const receipt = { sha256: data.sha256, parameters: data.parameters };
  if (bundle) receipt.shaderSha256 = bundle.metadata.sha256;
  const changes = { lastCommand: command, lastError: null };
  const results = new Map();
  if (command !== 'render') {
    const { shader, ...base } = data;
    const validation = await verify(p, definition, { bytes, data:base });
    if (shader) validation.shaderSha256 = shader.sha256;
    results.set(report, json(validation));
    if (!fromDisk) {
      results.set(glb, bytes);
      results.set(manifest, json(data));
    }
    changes.output = receipt;
    changes.status = 'verified';
  }
  if (['render', 'preview', 'deliver'].includes(command)) {
    const html = await preview(p, bytes, bundle?.web);
    if (command !== 'render') results.set(interactive, html);
    if (command !== 'preview') {
      const views = await render(html);
      for (const [name, png] of Object.entries(views)) {
        results.set(renders + '/' + stage + '/' + name + '.png', png);
      }
      if (command === 'deliver') results.set(poster, views.angle);
      changes.stages = { ...state.stages, [stage]: { ...receipt, views: Object.keys(views) } };
      changes.status = command === 'deliver' ? 'delivered' : 'rendered';
      changes.lastStage = stage;
    }
  }
  // Finish all potentially expensive work before touching the previous delivery.
  let cleanup;
  if (results.has(glb)) cleanup = stageShaders(p,results,previous,bundle);
  if (results.has(glb) && archivePrevious(data.sha256,previous,bundle)) {
    for (const name of [interactive, poster]) {
      if (!results.has(name)) results.set(name, null);
    }
  }
  if (command === 'deliver') changes.lastDelivery = receipt;
  if (['verify', 'preview'].includes(command) && state.status === 'delivered' &&
      state.lastDelivery?.sha256 === data.sha256 && state.lastDelivery.shaderSha256 === receipt.shaderSha256) changes.status = 'delivered';
  publish(p, results, () => {
    if (results.has(glb) && sha256(readFileSync(p.path(glb))) !== data.sha256) throw new Error('Written GLB changed.');
    if (results.has(glb) && bundle) publishedShaders(p,'output/export',bundle.metadata);
    update(p, state, changes);
  });
  cleanup?.();
  console.log('PASS ' + command + ' ' + p.id + ' | ' + data.dimensions.join(' x ') + ' m | ' +
    data.triangles + ' triangles | ' + data.materials + ' materials');
  for (const [name, content] of results) if (content !== null) console.log('models/' + p.id + '/' + name);
}

if (command === 'create') {
  create(p, values.mode ?? 'quick', {target:values.target});
} else {
  if (!existsSync(p.dir)) throw new Error('Run npm run create -- ' + p.id + ' first.');
  const lock = p.path('.building');
  const fd = openSync(lock, 'wx');
  let state;
  try {
    const current = loadState(p);
    const plan = migrationPlan(p);
    if (command === 'migrate') {
      migrate(p, plan);
      // Recheck nested paths moved into place before creating missing stage folders.
      project(p.id);
    } else if (plan.length) throw new Error('Run npm run migrate -- ' + p.id + ' first.');
    for (const folder of p.folders) {
      if (!existsSync(p.path(folder))) mkdirSync(p.path(folder));
    }
    if (command === 'migrate') {
      console.log('PASS migrate ' + p.id + ' | ' + plan.length + ' directories moved');
    } else if (command === 'shader') {
      if (values.disable && values.target !== undefined) throw Error('Choose either --disable or --target');
      const shader = { ...current.shader, ...(values.disable ? {enabled:false} : prepareShader(p,values.target)) };
      update(p,current,{shader});
      console.log('Shader · '+(shader.enabled ? shader.target : 'off'));
    } else {
      state = current;
      await run(state);
    }
  } catch (error) {
    if (!state) throw error;
    const errorInfo = { command, message: error.message, at: new Date().toISOString() };
    update(p, state, { lastCommand: command, lastError: errorInfo });
    if (command === 'verify') save(p.path(report), json({ id: p.id, status: 'failed', ...errorInfo }));
    throw error;
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}
