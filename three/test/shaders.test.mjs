import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readdirSync, readFileSync, writeFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { createServer } from 'vite';
import { project, models, loadState, readJson, shaderTarget } from '../tools/project.mjs';
import { launch } from '../tools/render.mjs';

const vertex = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
const fragment = `varying vec2 vUv;
uniform float uMix;
uniform sampler2D uHeight;
void main(){
  float value=texture2D(uHeight,vUv).r;
  gl_FragColor=vec4(uMix*value,0.,1.-uMix,1.);
}`;
function source(p) {
  const effect = {name:'色彩测试',meshes:['Sample'],vertex:'test.vert',fragment:'test.frag',
    textures:{uHeight:'height.png'},parameters:{uMix:{label:'混合',value:1,min:0,max:1}}};
  const config = JSON.stringify({effects:[effect]});
  writeFileSync(p.path('src/shaders/shader.json'),config);
  writeFileSync(p.path('src/shaders/threejs/test.vert'),vertex);
  writeFileSync(p.path('src/shaders/threejs/test.frag'),fragment);
  writeFileSync(p.path('assets/textures/height.png'),PNG.sync.write({width:1,height:1,data:Buffer.from([255,255,255,255])}));
}

function fixture(t) {
  const id = 'shader-test-'+randomUUID();
  const p = project(id);
  t.after(()=>{
    if (!existsSync(p.dir)) return;
    assert.equal(realpathSync(p.dir),join(realpathSync(models),id));
    assert.equal(loadState(p).id,id);
    rmSync(p.dir,{recursive:true});
  });
  const cli = (command,...args)=>promisify(execFile)(process.execPath,['tools/model.mjs',command,id,...args],{windowsHide:true,timeout:90000});
  return {p,id,cli};
}

test('shader folders are opt-in, platform changes only publish requested files, old versions remain intact',async t=>{
  const {p,cli} = fixture(t);
  for (const target of ['',null,'../out','d:/tmp','nul','abc/xyz']) assert.throws(()=>shaderTarget(target));
  await cli('create');
  assert.ok(!existsSync(p.path('src/shaders')));
  await assert.rejects(cli('shader'),/目标平台/);
  assert.ok(!existsSync(p.path('src/shaders')));
  await cli('shader','--target','Three.js');
  assert.deepEqual(readdirSync(p.path('src/shaders')),['threejs']);
  source(p);
  await cli('model');
  const previous=readJson(p.path('output/export/manifest.json'));
  assert.deepEqual(readdirSync(p.path('output/export/shaders')).sort(),['shader.json','threejs']);
  await cli('shader','--target','Custom Engine');
  await assert.rejects(cli('model'),/缺少目标平台文件/);
  const native='shaders/custom-engine/test.glsl';
  writeFileSync(p.path('src/'+native),fragment);
  await cli('model');
  const current=readJson(p.path('output/export/manifest.json'));
  assert.equal(previous.sha256,current.sha256);
  assert.notEqual(previous.shader.sha256,current.shader.sha256);
  assert.deepEqual(readdirSync(p.path('output/export/shaders')).sort(),['custom-engine','shader.json','threejs']);
  assert.equal(readFileSync(p.path('output/export/'+native),'utf8'),fragment);
  const [old]=readdirSync(p.path('output/versions'));
  assert.equal(readJson(p.path('output/versions/'+old+'/manifest.json')).shader.target,'threejs');
  assert.equal(readFileSync(p.path('output/versions/'+old+'/shaders/threejs/test.frag'),'utf8'),fragment);
  await cli('verify');
  await cli('shader','--disable');
  await cli('model');
  assert.ok(!existsSync(p.path('output/export/shaders')));
  assert.ok(!existsSync(p.path('output/export/textures')));
  assert.ok(existsSync(p.path('src/'+native)));
  assert.equal(readdirSync(p.path('output/versions')).length,2);
  assert.equal(readJson(p.path('output/export/manifest.json')).shader,undefined);
});

test('external and generated textures are portable, tampering is detected and redelivery repairs the set',async t=>{
  const {p,cli} = fixture(t);
  await cli('create','--target','web');
  source(p);
  const entry=p.path('src/index.js');
  writeFileSync(entry,readFileSync(entry,'utf8').replace('build({ height })',`
    shaderTextures() {
      return {'height.png':{width:1,height:1,data:new Uint8Array([50,50,50,255])}};
    },
    build({ height })`).replace('return finishAsset',`
      const tex = new THREE.DataTexture(new Uint8Array([12,24,48,255]),1,1);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      root.children[0].material.map = tex;
      return finishAsset`));
  await cli('model');
  const dir=p.path('output/export/textures/');
  assert.deepEqual(readdirSync(dir).sort(),['glb-0.png','height.png']);
  assert.equal(PNG.sync.read(readFileSync(dir+'height.png')).data[0],50);
  assert.equal(PNG.sync.read(readFileSync(dir+'glb-0.png')).data[0],12);
  const file=p.path('output/export/shaders/threejs/test.frag');
  writeFileSync(file,'changed');
  await assert.rejects(cli('verify'),/文件已改变/);
  await cli('model');
  await cli('verify');
  assert.equal(readFileSync(file,'utf8'),fragment);
  const config=p.path('src/shaders/shader.json');
  const data=readJson(config);
  data.effects[0].fragment='../stray.glsl';
  writeFileSync(config,JSON.stringify(data));
  await assert.rejects(cli('model'),/无效的文件名/);
  assert.equal(readFileSync(file,'utf8'),fragment);
});

async function center(canvas) {
  const {data,width,height} = PNG.sync.read(await canvas.screenshot());
  const offset = 4*(Math.floor(height/2)*width+Math.floor(width/2));
  return [...data.subarray(offset,offset+3)];
}

test('texture manager separates packed GLB images from external samplers and restores trials',async t=>{
  const {p,id,cli} = fixture(t);
  await cli('create','--target','web');
  source(p);
  const entry = p.path('src/index.js');
  writeFileSync(entry,readFileSync(entry,'utf8').replace('return finishAsset',`
    const packed = new THREE.DataTexture(new Uint8Array([255,128,0,255]),1,1);
    packed.name = 'StoneRoughness';
    packed.needsUpdate = true;
    const base = new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);
    base.colorSpace = THREE.SRGBColorSpace;
    base.needsUpdate = true;
    Object.assign(root.children[0].material,{roughness:1,roughnessMap:packed,metalnessMap:packed,map:base});
    return finishAsset`));
  writeFileSync(p.path('src/shaders/threejs/test.frag'),fragment
    .replace('sampler2D uHeight','sampler2D uHeight, uRoughnessMap, uMap')
    .replace('texture2D(uHeight,vUv).r','texture2D(uHeight,vUv).r*texture2D(uRoughnessMap,vUv).g'));
  await cli('model');
  const server = await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,open:false,watch:null,hmr:false}});
  t.after(()=>server.close());
  await server.listen();
  const browser = await launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
  await page.click('[data-id="'+id+'"]');
  const canvas = page.locator('#stage canvas');
  await page.waitForSelector('#shader-preview');
  assert.deepEqual(await center(canvas),[128,0,0]);
  assert.equal(await page.innerText('#texture-manager span'),'3');
  await page.click('#texture-manager');
  assert.equal(await page.locator('.tx-item').count(),2);
  assert.equal(await page.locator('.tx-ref').count(),1); // uMap declared but unused
  await page.locator('.tx-item').filter({hasText:'StoneRoughness'}).click();
  assert.equal(await page.getAttribute('[data-channel=G]','aria-pressed'),'true');
  assert.equal(await page.innerText('.tx-effect small'),'uRoughnessMap');
  async function checkOriginal(name) {
    const [file] = await Promise.all([page.waitForEvent('download'),page.click('.tx-save')]);
    assert.ok(readFileSync(await file.path()).equals(readFileSync(p.path('output/export/textures/'+name))));
  }
  await checkOriginal('glb-0.png');
  await page.fill('.tx-library input','missing');
  await page.waitForSelector('.tx-none');
  await page.click('#tx-shader');
  assert.equal(await page.locator('.tx-item').count(),1);
  assert.equal(await page.innerText('.tx-meta h3'),'height.png');
  assert.equal(await page.innerText('.tx-effect small'),'uHeight');
  await page.click('[data-channel=R]');
  await page.click('.tx-tile');
  assert.equal(await page.getAttribute('.tx-tile','aria-pressed'),'true');
  await checkOriginal('height.png');
  await page.setInputFiles('.tx-details input',{name:'black.png',mimeType:'image/png',
    buffer:PNG.sync.write({width:1,height:1,data:Buffer.from([0,0,0,255])})});
  await page.waitForSelector('#trial:not([hidden])');
  assert.deepEqual(await center(canvas),[0,0,0]);
  await page.click('#texture-manager');
  await page.click('#tx-shader');
  await checkOriginal('height.png');
  await page.click('.tx-restore');
  await page.click('[data-mat]');
  await page.locator('.textures button').filter({hasText:'height.png'}).click();
  assert.equal(await page.getAttribute('#tx-shader','aria-selected'),'true');
  await page.keyboard.press('Escape');
  assert.deepEqual(await center(canvas),[128,0,0]);
});

test('studio requests target, displays real shader pixels, downloads files and preserves working delivery on GLSL errors',async t=>{
  const {p,id,cli} = fixture(t);
  const server = await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,open:false,watch:null,hmr:false}});
  t.after(()=>server.close());
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port;
  const browser = await launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(18000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);
  await page.click('#create');
  await page.fill('input[name=id]',id);
  await page.check('#use-shader');
  assert.equal(await page.inputValue('input[name=target]'),'');
  await page.click('#modal [type=submit]');
  assert.ok(!existsSync(p.dir));
  await page.click('#web-only');
  await page.click('#modal [type=submit]');
  await page.waitForSelector('[aria-current=true][data-id="'+id+'"]');
  assert.deepEqual(loadState(p).shader,{enabled:true,target:'threejs'});
  source(p);
  await cli('deliver');
  const output = p.path('output/export/');
  const good = readFileSync(output+'preview.html','utf8');
  await page.click('#reload');
  await page.waitForSelector('#shader-preview');
  const canvas=page.locator('#stage canvas');
  assert.deepEqual(await center(canvas),[255,0,0]);
  await page.click('#shader-preview');
  assert.notDeepEqual(await center(canvas),[255,0,0]);
  await page.click('#texture-manager');
  assert.ok(await page.isDisabled('#tx-glb'));
  assert.equal(await page.getAttribute('#tx-shader','aria-selected'),'true');
  assert.equal(await page.innerText('.tx-meta h3'),'height.png');
  await page.keyboard.press('Escape');
  await page.click('#shader-preview');
  await page.locator('#shader-controls input').fill('0');
  assert.deepEqual(await center(canvas),[0,0,255]);
  await page.click('[data-mode=wire]');
  await page.click('[data-mode=surface]');
  await page.click('#shader-reset');
  assert.deepEqual(await center(canvas),[255,0,0]);
  await page.click('#shader-files');
  assert.equal(await page.innerText('.shader-source pre'),fragment);
  const [download] = await Promise.all([page.waitForEvent('download'),page.click('.shader-source a')]);
  assert.equal(readFileSync(await download.path(),'utf8'),fragment);
  await page.getByText('height.png',{exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.shader-source img').naturalWidth===1);
  await page.keyboard.press('Escape');
  assert.equal((await fetch(base+'/api/file/'+id+'/src/shaders/threejs/test.frag')).status,404);
  assert.equal((await fetch(base+'/api/file/'+id+'/output/export/shaders/threejs/other.frag')).status,404);
  const offline = await browser.newPage({offline:true});
  await offline.goto(pathToFileURL(output+'preview.html').href);
  await offline.waitForSelector('main[data-ready=true]');
  assert.deepEqual(await center(offline.locator('canvas')),[255,0,0]);
  await offline.click('#shader-preview');
  assert.notDeepEqual(await center(offline.locator('canvas')),[255,0,0]);
  await offline.close();
  await page.locator('#shader-controls input').fill('0');
  await page.click('#shader-save');
  await page.getByText('已保存 · 待交付',{exact:true}).waitFor();
  assert.equal(loadState(p).shader.values[0].value,0);
  assert.deepEqual(await center(canvas),[0,0,255]);
  const value = async (version='')=>{
    const data = await (await fetch(base+'/api/project/'+id+'?version='+version)).json();
    const file = data.shader.files.find(item=>item.path==='shaders/shader.json');
    return (await (await fetch(base+file.url)).json()).effects[0].parameters.uMix.value;
  };
  assert.equal(await value(),1);
  writeFileSync(p.path('src/shaders/threejs/test.frag'),'void main(){badSyntax}');
  await assert.rejects(cli('deliver'),/Shader/);
  assert.equal(readFileSync(output+'preview.html','utf8'),good);
  assert.equal(readFileSync(output+'shaders/threejs/test.frag','utf8'),fragment);
  await page.click('#reload');
  await page.waitForSelector('#info .error');
  writeFileSync(p.path('src/shaders/threejs/test.frag'),fragment);
  await cli('deliver');
  assert.equal(readJson(output+'shaders/shader.json').effects[0].parameters.uMix.value,0);
  await page.click('#reload');
  await page.waitForSelector('#info .error',{state:'detached'});
  assert.equal(await value(),0);
  await page.click('[data-tab=history]');
  const history = '[data-version]:not([data-version=""])';
  const version = await page.getAttribute(history,'data-version');
  await page.click(history);
  await page.getByText('历史版本仅可试调',{exact:true}).waitFor();
  assert.deepEqual(await center(canvas),[255,0,0]);
  assert.equal(await page.locator('#shader-settings').count(),0);
  await page.click('#texture-manager');
  assert.equal(await page.innerText('.tx-meta h3'),'height.png');
  assert.equal(await page.locator('.tx-swap').count(),0);
  await page.keyboard.press('Escape');
  assert.equal(await value(version),1);
  await page.click('[data-version=""]');
  await page.click('#shader-settings');
  await page.uncheck('#use-shader');
  await page.click('#modal [type=submit]');
  await page.waitForSelector('#shader-preview',{state:'detached'});
  assert.equal(loadState(p).shader.enabled,false);
  assert.equal(await page.locator('#actions button').count(),1);
  assert.ok(await page.isEnabled('#reveal'));
  assert.deepEqual(errors,[]);
});
