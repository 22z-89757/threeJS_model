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
