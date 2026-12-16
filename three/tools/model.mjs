import './environment.mjs';
import { existsSync, readFileSync, mkdirSync, copyFileSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { project, stages, loadState, update, json, readJson, save, publish,
  outputFiles, renders, versions, migrationPlan, migrate } from './project.mjs';
import { create } from './create.mjs';
import { definitionFor, generate, sha256 } from './export.mjs';
import { verify } from './verify.mjs';
import { preview } from './preview.mjs';
import { render } from './render.mjs';

const options = {
  create: ['mode'], migrate: [], render: ['stage', 'height', 'seed'], model: ['height', 'seed'],
  verify: [], preview: [], deliver: ['height', 'seed']
};
const [command, ...args] = process.argv.slice(2);
if (!Object.hasOwn(options, command)) throw new Error('Unknown command.');
const { positionals, values } = parseArgs({
  args, allowPositionals: true,
  options: Object.fromEntries(options[command].map(key => [key, { type: 'string' }]))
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
function archivePrevious(hash) {
  if (!existsSync(p.path(glb))) return false;
  const old = sha256(readFileSync(p.path(glb)));
  if (old === hash) return false;
  const dir = versions + '/' + Date.now() + '-' + old.slice(0, 12);
  mkdirSync(p.path(dir));
  for (const name of [glb, manifest, interactive, poster, report]) {
    if (existsSync(p.path(name))) copyFileSync(p.path(name), p.path(dir + '/' + name.split('/').at(-1)));
  }
  return true;
}

async function run(state) {
  const definition = await definitionFor(p);
  const fromDisk = command === 'verify' || command === 'preview';
  const asset = fromDisk ? readExport() : await generate(p, definition, overrides);
  const { data, bytes } = asset;
  const receipt = { sha256: data.sha256, parameters: data.parameters };
  const changes = { lastCommand: command, lastError: null };
  const results = new Map();
  if (command !== 'render') {
    const validation = await verify(p, definition, asset);
    results.set(report, json(validation));
    if (!fromDisk) {
      results.set(glb, bytes);
      results.set(manifest, json(data));
    }
    changes.output = receipt;
    changes.status = 'verified';
  }
  if (['render', 'preview', 'deliver'].includes(command)) {
    const html = await preview(p, bytes);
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
  if (results.has(glb) && archivePrevious(data.sha256)) {
    for (const name of [interactive, poster]) {
      if (!results.has(name)) results.set(name, null);
    }
  }
  if (command === 'deliver') changes.lastDelivery = receipt;
  if (['verify', 'preview'].includes(command) && state.status === 'delivered' &&
      state.lastDelivery?.sha256 === data.sha256) changes.status = 'delivered';
  publish(p, results, () => {
    if (results.has(glb) && sha256(readFileSync(p.path(glb))) !== data.sha256) throw new Error('Written GLB changed.');
    update(p, state, changes);
  });
  console.log('PASS ' + command + ' ' + p.id + ' | ' + data.dimensions.join(' x ') + ' m | ' +
    data.triangles + ' triangles | ' + data.materials + ' materials');
  for (const [name, content] of results) if (content !== null) console.log('models/' + p.id + '/' + name);
}

if (command === 'create') {
  create(p, values.mode ?? 'quick');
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
