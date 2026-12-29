import test from 'node:test';
import assert from 'node:assert/strict';
import validator from 'gltf-validator';
import '../tools/environment.mjs';
import { exportGlb } from '../src/core/export.js';
import { generate } from '../tools/export.mjs';
import { verify } from '../tools/verify.mjs';
import {
  THREE as T, roundedBox, chamferBox, booleanGeometry, sweep, loft, unwrapUV,
  optimizeTopology, simplifyGeometry, generateLODs, proceduralTexture, heightToNormal,
  bakeNormalMap, bakeAO, autoSkin, applyNormalMap
} from '../src/index.js';

function volume(g) {
  const p = (g.index ? g.toNonIndexed() : g).attributes.position;
  let value = 0;
  for (let i=0; i<p.count; i+=3) {
    const [a,b,c] = [0,1,2].map(j => new T.Vector3().fromBufferAttribute(p,i+j));
    value += a.dot(b.cross(c))/6;
  }
  return value;
}

test('rounded and cut edges preserve dimensions and face outward', () => {
  for (const g of [roundedBox(2,1,3,.1),chamferBox(2,1,3,.1)]) {
    g.computeBoundingBox();
    assert.deepEqual(g.boundingBox.getSize(new T.Vector3()).toArray(),[2,1,3]);
    assert.ok(volume(g)>5.7 && volume(g)<6);
    assert.ok(g.attributes.uv.array.every(Number.isFinite));
  }
  assert.throws(() => roundedBox(1,1,1,.6));
});

test('CSG volumes and inputs, including empty result', () => {
  const box = new T.BoxGeometry(), b = box.clone().translate(.5,.5,.5);
  for (const [op,v] of [['union',1.875],['subtract',.875],['intersect',.125]]) {
    const result = booleanGeometry(box,b,op);
    assert.ok(Math.abs(volume(result)-v)<1e-5,op);
    assert.ok(optimizeTopology(result).index.count);
  }
  assert.equal(box.groups.length,6);
  assert.throws(() => booleanGeometry(box,b.translate(2,0,0),'intersect'),/Empty/);
});

test('loft and sweep close caps consistently with either winding', () => {
  const square = [[0,0],[1,0],[1,1],[0,1]];
  for (const profile of [square,[...square].reverse()]) {
    const g = loft([0,2].map(z => profile.map(p => [...p,z])),{smooth:false});
    assert.ok(Math.abs(volume(g)-2)<1e-6);
    const s = sweep(profile,[[0,0,0],[0,0,2]],{segments:5});
    assert.ok(Math.abs(volume(s)-2)<1e-6);
  }
  assert.throws(() => loft([[],[]]));
});

test('non-overlapping secondary UV atlas, AO reacts to real occlusion', () => {
  const box = new T.BoxGeometry(), g = unwrapUV(box,{channel:1});
  assert.equal(box.attributes.uv1,undefined);
  assert.ok(g.attributes.uv1.array.every(v => v>0 && v<1));
  const atlas = bakeAO(g,{size:48,channel:1,samples:4});
  assert.equal(atlas.channel,1);
  assert.ok(atlas.userData.coverage>300);
  assert.throws(() => bakeAO(box,{size:8}),/Overlapping/);
  const plane = new T.PlaneGeometry();
  const occluder = new T.PlaneGeometry(10,10).translate(0,0,.1);
  const at = distance => bakeAO(plane,{occluder,size:8,distance}).image.data[0];
  assert.equal(at(.05),255);
  assert.equal(at(1),0);
});

test('deterministic RGBA, height gradients, projected normals and misses', () => {
  const make = () => proceduralTexture(8,8,(u,v,r) => [255*u,255*v,255*r()],{seed:42});
  const height = make();
  assert.deepEqual(height.image.data,make().image.data);
  assert.ok(heightToNormal(height).image.data[4]<128);
  assert.equal(heightToNormal(height).colorSpace,T.NoColorSpace);
  const plane = new T.PlaneGeometry();
  const map = bakeNormalMap(plane,new T.PlaneGeometry(2,2).rotateY(.2),{size:8,distance:.3});
  assert.equal(map.userData.misses,0);
  assert.ok(map.image.data[0]>150);
  assert.equal(bakeNormalMap(plane,plane.clone().translate(0,0,1),{size:8}).userData.misses,64);
});

test('welding preserves seams, removes duplicates and degenerate faces', () => {
  const g = new T.BoxGeometry().toNonIndexed();
  const clean = optimizeTopology(g);
  assert.equal(clean.attributes.position.count,24);
  assert.equal(clean.index.count,36);
  clean.setIndex([...clean.index.array,...clean.index.array.slice(0,3),0,0,1]);
  assert.equal(optimizeTopology(clean).index.count,36);
  assert.equal(g.index,null);
});

test('LOD targets, attribute correspondence and hard limits', () => {
  const source = new T.SphereGeometry(1,32,16);
  const levels = generateLODs(source,[400,180],{strict:true});
  for (const {geometry:g,target,triangles} of levels) {
    assert.ok(triangles>0 && triangles<=target);
    assert.equal(g.index.count,triangles*3);
    assert.equal(g.attributes.uv.count,g.attributes.position.count);
    assert.ok(g.index.array.every(i => i<g.attributes.position.count));
  }
  assert.notEqual(levels[0].geometry,levels[1].geometry);
  assert.throws(() => simplifyGeometry(source,1,{maxError:0,strict:true}));
  assert.throws(() => generateLODs(source,[10,20]));
});

test('automatic and guided joints, normalized weights and valid textured GLB', async () => {
  const g = new T.BoxGeometry(1,2,1,1,6,1).translate(0,1,0);
  const mat = new T.MeshStandardMaterial();
  const mesh = autoSkin(g,mat);
  applyNormalMap(mesh,heightToNormal(proceduralTexture(8,8,u => 255*u)));
  assert.equal(mesh.skeleton.bones.length,4);
  assert.equal(g.attributes.skinIndex,undefined);
  assert.throws(() => optimizeTopology(mesh.geometry));
  const guided = autoSkin(g,mat,[{name:'Base',position:[0,0,0]},{name:'Tip',parent:0,position:[0,1,0]}]);
  assert.equal(guided.skeleton.bones[1].parent,guided.skeleton.bones[0]);
  const weights = mesh.geometry.attributes.skinWeight;
  for (let i=0; i<weights.count; i++)
    assert.ok(Math.abs(new T.Vector4().fromBufferAttribute(weights,i).toArray().reduce((a,b)=>a+b)-1)<1e-6);
  mesh.name = 'Column';
  const root = new T.Group().add(mesh);
  const bytes = new Uint8Array(await exportGlb(root));
  const report = await validator.validateBytes(bytes);
  assert.equal(report.issues.numErrors+report.issues.numWarnings,0,JSON.stringify(report.issues.messages));
  assert.equal(report.info.hasSkins,true);
  assert.equal(report.info.hasTextures,true);
});

test('nonindexed UV atlas, AO and normal pixels survive deterministic workshop verification', async () => {
  const p = {id:'atlas-check',source:'memory.js',file:'atlas-check.glb'};
  const definition = {id:p.id,defaults:{seed:1},build() {
    const block = roundedBox(.24,.06,.16,.008,2);
    const cutter = new T.CylinderGeometry(.025,.025,.10,32).translate(.05,0,0);
    const shell = booleanGeometry(block,cutter).translate(0,.03,0);
    const g = unwrapUV(shell,{channel:1,resolution:256});
    const pos = g.attributes.position, edges = new Map();
    const key = i => new T.Vector3().fromBufferAttribute(pos,i).toArray().map(v => Math.round(v*1e6)).join(',');
    for (let i=0; i<pos.count; i+=3) for (let j=0; j<3; j++) {
      const edge = [key(i+j),key(i+(j+1)%3)].sort().join('|');
      edges.set(edge,(edges.get(edge) ?? 0)+1);
    }
    assert.ok([...edges.values()].every(count => count === 2));
    const part = new T.Mesh(g,new T.MeshStandardMaterial());
    part.name = 'Body';
    part.material.aoMap = bakeAO(g,{size:256,channel:1,samples:4});
    assert.equal(part.material.aoMap.userData.unsampledFaces,0);
    applyNormalMap(part,heightToNormal(proceduralTexture(16,16,u=>255*u)));
    assert.equal(g.attributes.tangent,undefined);
    return new T.Group().add(part);
  }};
  const report = await verify(p,definition,await generate(p,definition));
  assert.equal(report.deterministic,true);
});
