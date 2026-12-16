import './environment.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import validator from 'gltf-validator';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildAssetDefinition } from '../src/core/build-asset.js';
import { compareAnimations, compareAssets } from '../src/core/compare.js';
import { disposeAsset, exportGlb } from '../src/core/export.js';
import { inspectAsset } from '../src/core/inspect.js';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { verify: { type: 'boolean' }, seed: { type: 'string' }, height: { type: 'string' } }
});
const [id] = positionals;
if (positionals.length !== 1 || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) ||
    /^(con|prn|aux|nul|com\d|lpt\d)$/.test(id)) {
  throw new Error('Usage: npm run model -- <model-id> [--seed 42] [--height 1.5]');
}
if (values.verify && (values.seed !== undefined || values.height !== undefined)) {
  throw new Error('Verification uses the parameters saved in the manifest.');
}

const project = new URL('../../', import.meta.url);
const source = `three/src/assets/${id}/index.js`;
const entry = new URL(source, project);
if (!existsSync(entry)) throw new Error(`Create ${source} first. See AGENTS.md.`);
const { default: definition } = await import(entry.href);
assert.equal(definition?.id, id, 'The model ID must match its directory.');
assert.equal(typeof definition.build, 'function', 'Missing build(parameters).');
assert.ok(Number.isSafeInteger(definition.defaults?.seed), 'Set an integer defaults.seed.');

const folder = new URL(`export/${id}/`, project);
const file = `${id}.glb`;
const model = new URL(file, folder);
const manifest = new URL('manifest.json', folder);
const reports = new URL(`renders/${id}/`, project);
const report = new URL('validation.json', reports);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const save = (url, data) => writeFile(url, JSON.stringify(data, null, 2) + '\n');
const metadata = (root, bytes) => ({
  id, source, file, units: 'metres', upAxis: '+Y', pivot: 'bottom-centre',
  parameters: root.userData.parameters, ...inspectAsset(root),
  animations: root.animations.map(clip => ({ name: clip.name, duration: clip.duration })),
  bytes: bytes.length, sha256: sha256(bytes)
});

async function generate() {
  const overrides = {};
  for (const key of ['seed', 'height']) {
    if (values[key] !== undefined) {
      assert.ok(values[key].trim(), `Missing ${key} value.`);
      overrides[key] = Number(values[key]);
    }
  }
  const root = buildAssetDefinition(definition, overrides);
  try {
    const bytes = Buffer.from(await exportGlb(root));
    const data = metadata(root, bytes);
    await mkdir(folder, { recursive: true });
    await writeFile(model, bytes);
    await save(manifest, data);
  } finally {
    disposeAsset(root);
  }
}

async function verify() {
  const data = JSON.parse(await readFile(manifest, 'utf8'));
  assert.ok(data.id === id && data.source === source && data.file === file, 'Wrong manifest.');
  const bytes = await readFile(model);
  const checksum = sha256(bytes);
  assert.equal(checksum, data.sha256, 'GLB checksum differs from manifest.');
  const validation = await validator.validateBytes(new Uint8Array(bytes), { uri: file, maxIssues: 100 });
  const { numErrors, numWarnings, messages } = validation.issues;
  assert.equal(numErrors + numWarnings, 0, JSON.stringify(messages));
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  for (const resource of [...(json.buffers || []), ...(json.images || [])]) {
    assert.ok(!resource.uri || resource.uri.startsWith('data:'), 'External resource in GLB.');
  }

  const root = buildAssetDefinition(definition, data.parameters);
  let gltf;
  try {
    assert.deepEqual(metadata(root, bytes), data, 'Source or statistics differ from manifest.');
    gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
    const comparison = compareAssets(root, gltf.scene);
    const animations = compareAnimations(root.animations, gltf.animations);
    assert.deepEqual(comparison.errors, []);
    assert.deepEqual(animations.errors, []);
    if (data.parameters.height !== undefined) {
      assert.ok(Math.abs(data.dimensions[1] - data.parameters.height) < 0.0001, 'Height differs from request.');
    }
    assert.equal(sha256(Buffer.from(await exportGlb(root))), checksum, 'Rebuild is not deterministic.');
    await save(report, {
      id, status: 'passed', sha256: checksum, gltf: { numErrors, numWarnings },
      comparison, animations, readback: inspectAsset(gltf.scene), deterministic: true
    });
    console.log(`PASS ${id} | ${data.dimensions.join(' x ')} m | ${data.triangles} triangles | ${data.materials} materials`);
    console.log(`export/${id}/${file}\nexport/${id}/manifest.json\nrenders/${id}/validation.json`);
  } finally {
    disposeAsset(root);
    if (gltf) disposeAsset(gltf.scene);
  }
}

await mkdir(reports, { recursive: true });
try {
  if (!values.verify) await generate();
  await verify();
} catch (error) {
  await save(report, { id, status: 'failed', error: error.message });
  throw error;
}
