import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, PlaneGeometry } from 'three';
import { inspectAsset } from '../src/core/inspect.js';

test('only explicit surfaces can have a zero extent', () => {
  const root = new Group();
  const mesh = new Mesh(new PlaneGeometry(2,2));
  mesh.name = 'Surface';
  root.add(mesh);
  const pos = mesh.geometry.attributes.position;
  for (let i=0; i<pos.count; i++) pos.setXYZ(i,pos.getX(i),0,-pos.getY(i));
  mesh.geometry.computeVertexNormals();
  assert.ok(inspectAsset(root).errors.includes('Invalid dimensions.'));
  mesh.userData.planarSurface = true;
  assert.deepEqual(inspectAsset(root).errors,[]);
  mesh.scale.z = 0;
  assert.ok(inspectAsset(root).errors.includes('Invalid dimensions.'));
});
