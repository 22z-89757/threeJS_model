import assert from 'node:assert/strict';
import validator from 'gltf-validator';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildAssetDefinition } from '../src/core/build-asset.js';
import { compareAnimations, compareAssets } from '../src/core/compare.js';
import { disposeAsset, exportGlb } from '../src/core/export.js';
import { inspectAsset } from '../src/core/inspect.js';
import { metadata, sha256 } from './export.mjs';

export async function verify(p, definition, { bytes, data }) {
  assert.ok(data.id === p.id && data.source === p.source && data.file === p.file, 'Wrong manifest.');
  const checksum = sha256(bytes);
  assert.equal(checksum, data.sha256, 'GLB checksum differs from manifest.');
  const validation = await validator.validateBytes(new Uint8Array(bytes), { uri: p.file, maxIssues: 100 });
  const { numErrors, numWarnings, messages } = validation.issues;
  assert.equal(numErrors + numWarnings, 0, JSON.stringify(messages));
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  for (const resource of [...(json.buffers || []), ...(json.images || [])]) {
    assert.ok(!resource.uri || resource.uri.startsWith('data:'), 'External resource in GLB.');
  }
  const root = buildAssetDefinition(definition, data.parameters);
  let gltf;
  try {
    assert.deepEqual(metadata(p, root, bytes), data, 'Source or statistics differ from manifest.');
    gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
    const comparison = compareAssets(root, gltf.scene);
    const animations = compareAnimations(root.animations, gltf.animations);
    assert.deepEqual(comparison.errors, []);
    assert.deepEqual(animations.errors, []);
    if (data.parameters.height !== undefined) {
      assert.ok(Math.abs(data.dimensions[1] - data.parameters.height) < 0.0001, 'Height differs from request.');
    }
    assert.equal(sha256(Buffer.from(await exportGlb(root))), checksum, 'Rebuild is not deterministic.');
    return {
      id: p.id, status: 'passed', sha256: checksum, gltf: { numErrors, numWarnings },
      comparison, animations, readback: inspectAsset(gltf.scene), deterministic: true
    };
  } finally {
    disposeAsset(root);
    if (gltf) disposeAsset(gltf.scene);
  }
}
