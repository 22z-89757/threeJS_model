import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import '../tools/environment.mjs';
import { THREE, box, finishAsset, material } from '../src/index.js';
import { create } from '../tools/create.mjs';
import { generate } from '../tools/export.mjs';
import { verify } from '../tools/verify.mjs';
import { outputFiles, prepareShader, loadState, update, json } from '../tools/project.mjs';
import { sourceShaders } from '../tools/shaders.mjs';

// Both sides of the export live in a temporary repo. The CLI has no model
// dependencies here, and the source is deliberately not executable.
async function fixture(t) {
  const temp = realpathSync(tmpdir()), root = mkdtempSync(join(temp,'export-test-'));
  t.after(()=>{
    assert.equal(realpathSync(root),root);
    assert.equal(dirname(root),temp);
    rmSync(root,{recursive:true});
  });
  const tools = join(root,'three','tools');
  mkdirSync(tools,{recursive:true});
  mkdirSync(join(root,'models'));
  for (const name of ['project.mjs','shaders.mjs','export-assets.mjs']) {
    copyFileSync(new URL('../tools/'+name,import.meta.url),join(tools,name));
  }
  const { project } = await import(pathToFileURL(join(tools,'project.mjs')).href);
  const p = project('sample');
  create(p,'quick');
  writeFileSync(p.path('src/index.js'),'throw Error("must not execute")');
  const definition = {id:p.id,defaults:{seed:42},build(){
    const group = new THREE.Group(), clay = material('Clay',0xffffff);
    const packed = new THREE.DataTexture(new Uint8Array([255,90,0,255]),1,1);
    packed.needsUpdate = true;
    Object.assign(clay,{roughnessMap:packed,metalnessMap:packed});
    box(group,'Sample',clay,0,0,0,1,1,1);
    return finishAsset(group,1);
  }};
  const {data,bytes} = await generate(p,definition);
  const report = await verify(p,definition,{data,bytes});
  function publish(version='',bundle) {
    const names = outputFiles(p,version);
    mkdirSync(dirname(p.path(names.glb)),{recursive:true});
    writeFileSync(p.path(names.glb),bytes);
    writeFileSync(p.path(names.manifest),json({...data,shader:bundle?.metadata}));
    writeFileSync(p.path(names.report),json({...report,shaderSha256:bundle?.metadata.sha256}));
    for (const [name,content] of bundle?.files || []) {
      const file = join(dirname(p.path(names.glb)),name);
      mkdirSync(dirname(file),{recursive:true});
      writeFileSync(file,content);
    }
  }
  const run = (...args)=>execFileSync(process.execPath,[join(tools,'export-assets.mjs'),p.id,'--only',...args],
    {encoding:'utf8',stdio:'pipe',windowsHide:true}).split(/\r?\n/)[0];
  return {p,root,folder:join(root,'output',p.id),bytes,publish,run};
}

test('export copies only verified files, preserves earlier exports and rejects redirected folders',async t=>{
  const {p,root,folder,bytes,publish,run} = await fixture(t);
  assert.throws(()=>run('glb'),/缺少已验证/);
  publish();
  assert.throws(()=>run('shaders'),/没有所选资源/);
  assert.throws(()=>run('../src/index.js'),/没有所选资源/);
  assert.throws(()=>run('full','--version','../src'),/Invalid version/);
  writeFileSync(p.path(outputFiles(p).glb),'changed');
  assert.throws(()=>run('glb'),/验证报告不一致/);
  publish();
  assert.ok(!existsSync(join(root,'output')));
  const other = join(root,'other');
  mkdirSync(other);
  for (const link of [join(root,'output'),folder]) {
    mkdirSync(dirname(link),{recursive:true});
    symlinkSync(other,link,'junction');
    try { assert.throws(()=>run('glb'),/不能是链接/); }
    finally { unlinkSync(link); }
    assert.deepEqual(readdirSync(other),[]);
  }
  assert.equal(run('glb'),folder);
  assert.deepEqual(readdirSync(folder),[p.file]);
  assert.deepEqual(readFileSync(join(folder,p.file)),bytes);
  writeFileSync(join(folder,p.file),'keep this revision');
  const full = run('full');
  assert.equal(full,join(folder,'export-2'));
  assert.deepEqual(readdirSync(full).sort(),[p.file,'textures','使用说明.md']);
  const usage = readFileSync(join(full,'使用说明.md'),'utf8');
  assert.match(usage,/粗糙度 G、金属度 B.*glb-0.png/);
  assert.doesNotMatch(usage,/Shader/);
  const png = readFileSync(join(full,'textures','glb-0.png'));
  assert.ok(bytes.includes(png));
  assert.equal(PNG.sync.read(png).data[1],90);
  assert.equal(readFileSync(join(folder,p.file),'utf8'),'keep this revision');
  assert.deepEqual(readFileSync(p.path(outputFiles(p).glb)),bytes);
});

test('export keeps platform files, original maps and bindings together for the requested version',async t=>{
  const {p,folder,bytes,publish,run} = await fixture(t);
  const version = '123456-abcdef123456';
  const shader = prepareShader(p,'demo-engine');
  const config = {effects:[{name:'Test',meshes:['Sample'],vertex:'a.vert',fragment:'b.frag',
    textures:{uHeight:'height.png'},parameters:{depth:{min:0,max:1,value:0}}}]};
  writeFileSync(p.path('src/shaders/shader.json'),json(config));
  writeFileSync(p.path('src/shaders/threejs/a.vert'),'void main(){}');
  writeFileSync(p.path('src/shaders/threejs/b.frag'),'void main(){}');
  writeFileSync(p.path('src/shaders/demo-engine/Setup.md'),'Use height.png');
  const height = PNG.sync.write({width:1,height:1,data:Buffer.from([42,42,42,255])});
  writeFileSync(p.path('assets/textures/height.png'),height);
  const bundle = sourceShaders(p,shader,bytes);
  publish(version,bundle);
  publish('',bundle);
  update(p,loadState(p),{shader});
  writeFileSync(p.path('output/export/unrelated.txt'),'private');
  const current = p.path('output/export/shaders/threejs/a.vert');
  writeFileSync(current,'tampered');
  assert.throws(()=>run('full'),/文件已改变/);
  assert.ok(!existsSync(folder));
  writeFileSync(current,'void main(){}');
  const full = run('full');
  assert.deepEqual(readdirSync(full).sort(),[p.file,'shaders','textures','使用说明.md']);
  for (const [name,content] of bundle.files) assert.deepEqual(readFileSync(join(full,name)),content);
  const guide = readFileSync(join(full,'使用说明.md'),'utf8');
  assert.match(guide,/uHeight.*textures\/height.png/);
  assert.match(guide,/depth.*默认值为 0/);
  assert.match(guide,/shaders\/demo-engine\/Setup.md/);
  const maps = run('textures');
  assert.deepEqual(readdirSync(maps),['textures']);
  assert.deepEqual(readdirSync(join(maps,'textures')).sort(),['glb-0.png','height.png']);
  assert.deepEqual(readdirSync(run('shaders')),['shaders']);
  const custom = run('glb','--only','textures/height.png');
  assert.deepEqual(readdirSync(custom).sort(),[p.file,'textures']);
  assert.deepEqual(readdirSync(join(custom,'textures')),['height.png']);
  assert.deepEqual(readFileSync(join(custom,'textures/height.png')),height);
  update(p,loadState(p),{shader:{...shader,values:[{name:'Test',key:'depth',value:1}]}});
  assert.throws(()=>run('full'),/重新交付/);
  publish();
  update(p,loadState(p),{shader:{enabled:false}});
  assert.throws(()=>run('shaders'),/没有所选资源/);
  const past = run('full','--version',version);
  assert.equal(past,join(folder,version));
  assert.deepEqual(readFileSync(join(past,'textures/height.png')),height);
  assert.match(readFileSync(join(past,'使用说明.md'),'utf8'),new RegExp(version));
});
