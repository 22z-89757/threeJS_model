import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, renameSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project, readJson, publish } from '../tools/project.mjs';
import { sha256 } from '../tools/export.mjs';

const cli = fileURLToPath(new URL('../tools/model.mjs', import.meta.url));
const models = realpathSync(fileURLToPath(new URL('../../models/', import.meta.url)));

function invoke(success, ...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 90000 });
  assert.ifError(result.error);
  assert.equal(result.status, success ? 0 : 1, result.stderr || result.stdout);
}

function fixture(t, ...args) {
  const id = 'workflow-test-' + randomUUID();
  const p = project(id);
  invoke(true, 'create', id, ...args);
  t.after(() => {
    const folder = realpathSync(p.dir);
    assert.equal(dirname(folder), models);
    assert.equal(folder, join(models, id));
    assert.equal(readJson(p.path('project.json')).id, id);
    rmSync(folder, { recursive: true });
  });
  return p;
}

test('reject unsafe IDs and duplicate projects without modifying source', t => {
  for (const id of ['../escape', 'a/b', 'A', 'con', 'a--b', 'name.', 'a_b']) {
    assert.throws(() => project(id), /Invalid model ID/);
  }
  const p = fixture(t, '--mode', 'reference');
  assert.equal(readJson(p.path('project.json')).mode, 'reference');
  assert.deepEqual(readdirSync(p.dir).sort(), ['assets','output','project.json','src']);
  assert.deepEqual(readdirSync(p.path('assets')).sort(), ['imports','reference','textures']);
  for (const folder of p.folders) assert.ok(existsSync(p.path(folder)));
  const entry = p.path('src/index.js');
  writeFileSync(entry, 'preserve existing work');
  invoke(false, 'create', p.id);
  assert.equal(readFileSync(entry, 'utf8'), 'preserve existing work');
  invoke(false, 'render', p.id, '--stage', '../export');
});

test('migrate a flat project without overwriting inputs, rerunning code or changing output', t => {
  const p = fixture(t);
  const entry = p.path('src/index.js');
  writeFileSync(entry, 'throw Error("do not execute");');
  const state = readFileSync(p.path('project.json'));
  const reference = p.path('assets/reference/A.jpg');
  writeFileSync(reference, 'keep');
  renameSync(p.path('assets/reference'), p.path('reference'));
  mkdirSync(p.path('archive'));
  writeFileSync(p.path('archive/original.txt'), 'legacy');
  mkdirSync(p.path('export'));
  writeFileSync(p.path('export/' + p.file), 'old');
  invoke(false, 'migrate', p.id);
  assert.ok(existsSync(p.path('reference/A.jpg')));
  assert.ok(existsSync(p.path('archive/original.txt')));
  renameSync(p.path('output/export'),p.path('saved-export'));
  invoke(true, 'migrate', p.id);
  invoke(true, 'migrate', p.id);
  assert.equal(readFileSync(reference,'utf8'),'keep');
  assert.equal(readFileSync(p.path('assets/archive/original.txt'),'utf8'),'legacy');
  assert.equal(readFileSync(p.path('output/export/' + p.file),'utf8'),'old');
  assert.deepEqual(readFileSync(p.path('project.json')),state);
});

test('verify disk bytes, preserve versions and recover from failed builds', t => {
  const p = fixture(t);
  const glb = p.path('output/export/' + p.file);
  const report = p.path('output/reports/validation.json');
  const manifest = p.path('output/export/manifest.json');
  assert.equal(readJson(p.path('project.json')).mode, 'quick');
  invoke(true, 'model', p.id, '--height', '0.6', '--seed', '7');
  const first = readFileSync(glb);
  assert.equal(readJson(manifest).source, p.source);
  assert.deepEqual(readJson(manifest).parameters, { seed: 7, height: .6 });
  invoke(true, 'verify', p.id);
  assert.equal(readJson(report).sha256, sha256(first));
  assert.throws(() => publish(p, new Map([['output/export/' + p.file, 'broken'], ['output/export', 'wrong']]),
    () => assert.fail('unexpected commit')), /regular output/);
  assert.deepEqual(readFileSync(glb), first);
  invoke(true, 'preview', p.id);
  const preview = readFileSync(p.path('output/export/preview.html'), 'utf8');
  assert.ok(preview.includes(first.toString('base64')));
  assert.doesNotMatch(preview, /type="file"|data-open/);
  invoke(false, 'model', p.id, '--height=-1');
  assert.deepEqual(readFileSync(glb), first);
  assert.equal(readJson(p.path('project.json')).lastError.command, 'model');
  invoke(true, 'model', p.id);
  assert.ok(!existsSync(p.path('output/export/preview.html')));
  const versions = readdirSync(p.path('output/versions'));
  assert.equal(versions.length, 1);
  assert.deepEqual(readFileSync(p.path('output/versions/' + versions[0] + '/' + p.file)), first);
  invoke(true, 'model', p.id);
  assert.deepEqual(readdirSync(p.path('output/versions')), versions);
  writeFileSync(glb, 'invalid');
  invoke(false, 'verify', p.id);
  assert.equal(readJson(report).status, 'failed');
});

test('render stages separately and deliver a matching six-view set', t => {
  const p = fixture(t);
  invoke(true, 'render', p.id, '--stage', 'white');
  assert.ok(!existsSync(p.path('output/export/' + p.file)));
  invoke(true, 'deliver', p.id, '--height', '0.8');
  const state = readJson(p.path('project.json'));
  assert.equal(state.status, 'delivered');
  const hash = sha256(readFileSync(p.path('output/export/' + p.file)));
  assert.equal(state.lastDelivery.sha256, hash);
  assert.equal(readJson(p.path('output/reports/validation.json')).sha256, hash);
  assert.notEqual(state.stages.white.sha256, hash);
  for (const stage of ['white', 'final']) {
    for (const name of ['front', 'side', 'top', 'bottom', 'back', 'angle']) {
      assert.ok(readFileSync(p.path('output/renders/' + stage + '/' + name + '.png')).length > 1000);
    }
  }
  assert.deepEqual(readFileSync(p.path('output/export/preview.png')), readFileSync(p.path('output/renders/final/angle.png')));
  assert.ok(readFileSync(p.path('output/export/preview.html'), 'utf8').includes(readFileSync(p.path('output/export/' + p.file)).toString('base64')));
});
