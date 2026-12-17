import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import childProcess, { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { existsSync, mkdirSync, rmdirSync, unlinkSync, realpathSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { models, project, loadState } from '../tools/project.mjs';
import { launch } from '../tools/render.mjs';

test('workbench creates a project and displays CLI deliveries, textures and versions', async t => {
  const server = await createServer({
    logLevel: 'error', server: { host:'127.0.0.1', port:0, hmr:false, watch:null, open:false }
  });
  t.after(async () => server.close());
  await server.listen();
  const base = 'http://127.0.0.1:' + server.httpServer.address().port;
  const browser = await launch();
  t.after(async () => browser.close());
  const page = await browser.newPage({ viewport: { width:1280, height:760 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type()==='error') errors.push(msg.text()); });
  const id = 'studio-test-' + randomUUID();
  const p = project(id);
  const path = '/api/file/' + id;
  const post = (route,body)=>fetch(base+'/api/'+route, { method:'POST',
    headers:{Origin:base,'Content-Type':'application/json','X-Studio':'local'},body:JSON.stringify({id,...body}) });
  const button = selector => page.locator(selector).click();
  const wait = selector => page.waitForSelector(selector, { timeout:45000 });
  const reveal = async expected=>{
    let blocked = false;
    const helper = process.platform==='win32' && t.mock.method(childProcess, 'execFile',
      (_command, _args, _options, done) => done(blocked ? new Error('Script blocked') : null));
    const mock = t.mock.method(childProcess, 'spawn', ()=>{
      const child = new EventEmitter();
      child.unref = ()=>{};
      queueMicrotask(()=>child.emit('spawn'));
      return child;
    });
    try {
      const response = page.waitForResponse(base+'/api/reveal');
      await button('#reveal');
      assert.equal((await response).status(),200);
      if (helper) {
        const [shell,params,options] = helper.mock.calls[0].arguments;
        assert.ok(shell.endsWith('powershell.exe'));
        assert.deepEqual(params.slice(-3),['-File',fileURLToPath(new URL('../tools/reveal-windows.ps1', import.meta.url)),expected]);
        assert.equal(options.windowsHide,true);
        assert.equal(mock.mock.callCount(),0);
        blocked = true;
        const fallback = page.waitForResponse(base+'/api/reveal');
        await button('#reveal');
        assert.equal((await fallback).status(),200);
      }
      const [command,args,options] = mock.mock.calls[0].arguments;
      if (process.platform==='win32') {
        assert.ok(command.endsWith('explorer.exe'));
        assert.deepEqual(args,['/select,',expected]);
        assert.equal(options.windowsHide,false);
      } else if (process.platform==='darwin') assert.deepEqual(args,['-R',expected]);
      else assert.deepEqual(args,[join(expected,'..')]);
    } finally {
      if (helper) helper.mock.restore();
      mock.mock.restore();
    }
  };
  const cli = fileURLToPath(new URL('../tools/model.mjs',import.meta.url));
  const run = async command => {
    const previous = loadState(p).updatedAt;
    await promisify(execFile)(process.execPath,[cli,command,id],{ timeout:60000, windowsHide:true });
    const updated = loadState(p).updatedAt;
    assert.notEqual(previous,updated);
    await page.waitForFunction(time => document.querySelector('#activity').textContent.includes(
      new Date(time).toLocaleString('zh-CN',{hour12:false})), updated, { timeout:15000 });
  };

  const index = await (await fetch(base + '/index.html')).text();
  assert.match(index, /id="viewport"/);
  assert.doesNotMatch(index, /type="file"|viewer-link|id="run"|构建与验证/);
  await page.goto(base);
  await button('#create');
  await page.fill('input[name=id]', id);
  await page.fill('input[name=displayName]', '工作台测试');
  await page.fill('[name=brief]', '创建测试方块');
  await button('dialog [type=submit]');
  await wait('[data-id="' + id + '"]');
  t.after(() => {
    assert.equal(realpathSync(p.dir), join(realpathSync(models),id));
    assert.equal(loadState(p).id, id);
    rmSync(p.dir, { recursive:true });
  });
  assert.equal(loadState(p).brief, '创建测试方块');
  assert.equal((await fetch(base + path + '/src/index.js')).status,404);
  await page.getByText('等待模型交付',{ exact:true }).waitFor();
  assert.ok(await page.isDisabled('#reveal'));
  assert.equal((await post('reveal',{})).status,404);
  assert.equal((await post('reveal',{version:'../src'})).status,400);
  assert.equal((await post('delete',{updatedAt:'outdated'})).status,409);
  writeFileSync(p.path('.building'),'test',{flag:'wx'});
  try { assert.equal((await post('delete',{updatedAt:loadState(p).updatedAt})).status,409); }
  finally { unlinkSync(p.path('.building')); }
  assert.doesNotMatch(await page.innerText('#empty'), /构建与验证/);
  assert.equal((await fetch(base + '/api/run', { method:'POST', headers:{Origin:base} })).status,405);
  writeFileSync(p.path('assets/textures/private.png'),'private');
  assert.equal((await fetch(base + path + '/assets/textures/private.png')).status,404);
  await run('deliver');
  await wait('#stage:not(.blank) canvas');
  await reveal(p.path('output/export/'+p.file));
  const angles = ()=>page.locator('#light-panel output').allTextContents();
  const view = page.locator('[data-view=angle]');
  const dragLight = async ()=>{
    const box = await page.locator('#stage canvas').boundingBox();
    await page.mouse.move(box.x+box.width*.23,box.y+box.height*.4);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width*.48,box.y+box.height*.65,{steps:3});
    await page.mouse.up();
  };
  await button('#light-toggle');
  const initial = await angles();
  await dragLight();
  const moved = await angles();
  assert.notEqual(moved[0],initial[0]);
  assert.notEqual(moved[1],initial[1]);
  assert.equal(await view.getAttribute('aria-pressed'),'true');
  await button('#light-auto');
  await page.waitForFunction(previous=>document.querySelector('#light-panel output').value!==previous,moved[0]);
  await page.fill('#light-intensity','3.25');
  assert.equal((await angles())[2],'3.25');
  await button('#light-reset');
  assert.deepEqual(await angles(),initial);
  assert.equal(await page.getAttribute('#light-auto','aria-pressed'),'false');
  await page.keyboard.press('Escape');
  assert.ok(await page.isHidden('#light-panel'));
  await page.keyboard.down('Shift');
  await dragLight();
  await page.keyboard.up('Shift');
  assert.deepEqual(await angles(),moved);
  assert.equal(await view.getAttribute('aria-pressed'),'true');
  await dragLight();
  assert.equal(await view.getAttribute('aria-pressed'),'false');
  await button('[data-mode=wire]');
  await button('[data-mode=clay]');
  await button('[data-mode=surface]');
  await button('[data-view=top]');
  await button('[data-node="0"]');
  await button('[data-eye="0"]');
  await wait('.node.dim');
  await button('#show-all');
  await button('[data-material="0"]');
  await wait('.material-title');
  await page.keyboard.press('Escape');
  await button('#texture-manager');
  await wait('.tx-empty');
  await page.keyboard.press('Escape');
  await button('[data-step=final]');
  await button('#side-by-side');
  await wait('#compare img');
  await button('#compare button');
  await button('#validation');
  await wait('dialog .good');
  await page.keyboard.press('Escape');
  const downloaded = page.waitForEvent('download');
  await button('#download');
  const bytes = readFileSync(await (await downloaded).path());
  assert.deepEqual(bytes,readFileSync(p.path('output/export/'+p.file)));
  await run('verify');
  const entry = p.path('src/index.js');
  writeFileSync(entry, readFileSync(entry,'utf8').replace('return finishAsset', `
    const map = new THREE.DataTexture(new Uint8Array([64,128,224,255]),1,1);
    map.name = 'TinyMap';
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    root.children[0].material.map = map;
    return finishAsset`));
  await run('deliver');
  await wait('#stage:not(.blank) canvas');
  await button('#texture-manager');
  await wait('.tx-item');
  assert.match(await page.innerText('.tx-meta'), /TinyMap/);
  await button('[data-channel=G]');
  await button('.tx-tile');
  await page.fill('.tx-library input','missing');
  await wait('.tx-none');
  await page.fill('.tx-library input','Clay');
  const download = page.waitForEvent('download');
  await button('.tx-save');
  const texture = await download;
  assert.equal(texture.suggestedFilename(),'TinyMap.png');
  const glb = readFileSync(p.path('output/export/'+p.file));
  const png = readFileSync(await texture.path());
  assert.ok(png.length > 0 && glb.includes(png));
  await page.setInputFiles('.tx-details input',p.path('output/export/preview.png'));
  await wait('#trial:not([hidden])');
  await button('#undo-trial');
  assert.ok(await page.isHidden('#trial'));
  assert.deepEqual(readFileSync(p.path('output/export/'+p.file)),glb);
  await button('#texture-manager');
  await button('.tx-details [data-mat]');
  await button('.textures button');
  await button('[data-locate]');
  await wait('.node.selected');
  await button('[data-tab=history]');
  await button('[data-version]:not([data-version=""])');
  await wait('#download[href*="/output/versions/"]');
  await wait('#stage:not(.blank) canvas');
  const oldUrl = await page.getAttribute('#download','href');
  await reveal(p.path(oldUrl.slice(path.length+1)));
  assert.deepEqual(Buffer.from(await (await fetch(base+oldUrl)).arrayBuffer()),bytes);
  await button('#texture-manager');
  await wait('.tx-empty');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.body.scrollWidth),390);
  const del = '[data-delete="'+id+'"]';
  await button(del);
  assert.ok((await page.innerText('.delete-confirm')).includes(id));
  await button('.delete-confirm [data-close]');
  assert.ok(existsSync(p.dir));
  await button(del);
  await button('.delete-confirm [type=submit]');
  await page.waitForSelector(del,{state:'detached'});
  assert.ok(!existsSync(p.dir));
  const entryInTrash=(await (await fetch(base+'/api/trash')).json()).find(item=>item.id===id);
  assert.ok(entryInTrash);
  assert.equal((await post('restore',{key:'../'+id})).status,409);
  mkdirSync(p.dir);
  try { assert.equal((await post('restore',{key:entryInTrash.key})).status,409); }
  finally { rmdirSync(p.dir); }
  await button('#trash');
  const row=page.locator('.trash-entry').filter({hasText:id});
  await row.locator('[data-restore]').click();
  await wait('[data-id="'+id+'"][aria-current=true]');
  await wait('#stage:not(.blank) canvas');
  assert.deepEqual(readFileSync(p.path('output/export/'+p.file)),glb);
  assert.deepEqual(Buffer.from(await (await fetch(base+oldUrl)).arrayBuffer()),bytes);
  assert.equal(readFileSync(p.path('assets/textures/private.png'),'utf8'),'private');
  assert.deepEqual(errors,[]);
});
