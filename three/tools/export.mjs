import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { buildAssetDefinition } from '../src/core/build-asset.js';
import { disposeAsset, exportGlb } from '../src/core/export.js';
import { inspectAsset } from '../src/core/inspect.js';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function definitionFor(p) {
  const { default: definition } = await import(pathToFileURL(p.path('src/index.js')).href);
  if (definition?.id !== p.id || typeof definition.build !== 'function' ||
      !Number.isSafeInteger(definition.defaults?.seed)) {
    throw new Error('Check the model ID, build function and integer defaults.seed in ' + p.source);
  }
  return definition;
}

export function metadata(p, root, bytes) {
  return {
    id: p.id, source: p.source, file: p.file, units: 'metres', upAxis: '+Y', pivot: 'bottom-centre',
    parameters: root.userData.parameters, ...inspectAsset(root),
    animations: root.animations.map(clip => ({ name: clip.name, duration: clip.duration })),
    bytes: bytes.length, sha256: sha256(bytes)
  };
}

export async function generate(p, definition, overrides) {
  const root = buildAssetDefinition(definition, overrides);
  try {
    const bytes = Buffer.from(await exportGlb(root));
    return { bytes, data: metadata(p, root, bytes) };
  } finally {
    disposeAsset(root);
  }
}
