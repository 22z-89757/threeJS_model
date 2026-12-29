import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { launch } from '../tools/render.mjs';

test('empty trash only removes confirmed projects in an isolated library', async t => {
  // The project root is relative to project.mjs. Run the API from a private
  // temporary directory so this test never points at the real recycle bin.
  const temp = realpathSync(tmpdir());
  const root = mkdtempSync(join(temp,'model-bin-'));
  t.after(()=>{
    assert.equal(realpathSync(root),root);
    assert.equal(dirname(root),temp);
    rmSync(root,{recursive:true});
  });
  const tools = join(root,'three','tools');
  const models = join(root,'models');
  mkdirSync(tools,{recursive:true});
  mkdirSync(models);
  for (const file of ['studio.mjs','trash.mjs','project.mjs','create.mjs','shaders.mjs']) {
    copyFileSync(new URL('../tools/'+file,import.meta.url),join(tools,file));
  }
  const local = name=>import(pathToFileURL(join(tools,name)).href);
  const {studio} = await local('studio.mjs');
  const {project,loadState} = await local('project.mjs');
  const {create} = await local('create.mjs');
  const {trashProject} = await local('trash.mjs');
  assert.equal(realpathSync((await local('project.mjs')).models),models);
  const server = await createServer({
    configFile:false, logLevel:'error', server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
    plugins:[{name:'isolated-studio',configureServer(server){ server.middlewares.use(studio); }}]
  });
  t.after(()=>server.close());
  await server.listen();
  const base = 'http://127.0.0.1:'+server.httpServer.address().port;
  const browser = await launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(10000);
  const bin = join(models,'.trash');
  function add(id) {
    const p = project(id);
    create(p,'quick');
    trashProject(p,loadState(p).updatedAt);
  }
  create(project('keep'),'quick');
  add('first');
  const exported = join(root,'output','first');
  mkdirSync(exported,{recursive:true});
  writeFileSync(join(exported,'first.glb'),'keep');
  writeFileSync(join(bin,'unrelated.txt'),'preserve');
  await page.goto(base);
  await page.click('#trash');
  await page.click('#empty-trash');
  assert.match(await page.innerText('.trash-summary'),/first/);
  await page.click('#cancel-empty');
  assert.equal(readdirSync(bin).length,2);
  await page.click('#empty-trash');
  add('second');
  await page.click('#confirm-empty');
  await page.waitForSelector('#trash-list + .error:not(:empty)');
  assert.equal(readdirSync(bin).length,3);
  await page.click('#empty-trash');
  assert.equal(await page.locator('.trash-summary .trash-entry').count(),2);
  await page.click('#confirm-empty');
  await page.waitForSelector('#modal',{state:'hidden'});
  assert.deepEqual(readdirSync(bin),['unrelated.txt']);
  assert.equal(realpathSync(exported),exported);
  assert.deepEqual(readdirSync(exported),['first.glb']);
  assert.equal(loadState(project('keep')).id,'keep');
  await page.click('#trash');
  await page.getByText('回收站为空',{exact:true}).waitFor();
  assert.ok(await page.isDisabled('#empty-trash'));
});
