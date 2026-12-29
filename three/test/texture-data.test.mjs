import test from 'node:test';
import assert from 'node:assert/strict';
import { Texture } from 'three';
import { collectTextures, tryImage, restore } from '../src/studio/texture-data.js';

test('a packed texture keeps all bindings and UV channels during trial and restore', () => {
  const image = { width:8, height:8 };
  const packed = new Texture(image);
  const ao = packed.clone();
  ao.channel = 1;
  const a = { metalnessMap:packed, roughnessMap:packed };
  const b = { aoMap:ao };
  const items = collectTextures({ materials:[a,b], originals:[a,[a,b],b] }, {
    associations:new Map([[packed,{ textures:0 }],[ao,{ textures:1 }]]),
    json:{ textures:[{source:0},{source:0}], images:[{mimeType:'image/png'}] }
  });
  assert.equal(items.length,1);
  const [item] = items;
  assert.equal(item.origin,'glb');
  assert.equal(item.links.length,3);
  assert.deepEqual([...item.meshes],[0,1,2]);
  let closed = 0;
  const next = { width:16, height:16, close(){ closed++; } };
  tryImage(item,next,'test.png');
  assert.equal(a.metalnessMap.image,next);
  assert.equal(a.roughnessMap.image,next);
  assert.equal(b.aoMap.image,next);
  assert.equal(b.aoMap.channel,1);
  assert.equal(packed.image,image);
  restore(item);
  restore(item);
  assert.equal(a.metalnessMap,packed);
  assert.equal(a.roughnessMap,packed);
  assert.equal(b.aoMap,ao);
  assert.equal(closed,1);
});

test('multiple effects reuse a single external image and only active GLB samplers get references', async () => {
  const color = new Texture({width:4,height:4});
  const normal = new Texture({width:4,height:4});
  const image = {src:'data:image/png;base64,AQIDBA==',width:1,height:1};
  const height = new Texture(image), sampler = {value:height};
  const base = {map:color,normalMap:normal};
  const meshes = [{name:'A'},{name:'B'}];
  const bindings = meshes.map((mesh,index)=>{
    const key = index ? 'uOffset' : 'uHeight';
    return {mesh,base,material:{uniforms:{[key]:sampler}},maps:[['uMap','map'],['uNormalMap','normalMap']],
      effect:{name:mesh.name,textures:{[key]:'height.png'}}};
  });
  const data = collectTextures({meshes,materials:[base],originals:[base,base]},
    {associations:new Map(),json:{}},bindings,()=>({uMap:true}));
  assert.equal(data.length,3);
  assert.deepEqual([...data[0].effects.keys()],['A','B']);
  assert.equal(data[1].effects.size,0);
  const external = data[2];
  assert.equal(external.origin,'shader');
  assert.deepEqual([...external.meshes],[0,1]);
  assert.deepEqual([...external.effects.get('B')],['uOffset']);
  assert.equal(external.size,4);
  const replacement = {width:1,height:1,close(){}};
  tryImage(external,replacement,'trial.png');
  for (const {material} of bindings) assert.equal(Object.values(material.uniforms)[0].value.image,replacement);
  assert.deepEqual([...new Uint8Array(await (await external.original()).arrayBuffer())],[1,2,3,4]);
  restore(external);
  assert.equal(sampler.value,height);
  assert.equal(sampler.value.image,image);
});
