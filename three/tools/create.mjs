import { mkdirSync, writeFileSync } from 'node:fs';
import { prepareShader, shaderTarget, update } from './project.mjs';

export function create(p, mode, { displayName, brief, target } = {}) {
  if (!['quick', 'reference'].includes(mode)) throw new Error('Use --mode quick or --mode reference.');
  if (target !== undefined) shaderTarget(target);
  // Exclusive creation protects existing local models, including incomplete projects.
  mkdirSync(p.dir);
  for (const folder of p.folders) mkdirSync(p.path(folder));
  const template = `import { THREE, box, finishAsset, material } from '../../../three/src/index.js';

export default {
  id: '${p.id}',
  defaults: { seed: 42, height: 1 },
  build({ height }) {
    const root = new THREE.Group();
    // Replace this sample mesh with the requested geometry and named materials.
    box(root, 'Sample', material('Clay', 0xc4d4ce), 0, 0, 0, 1, 1, 1);
    return finishAsset(root, height);
  }
};
`;
  writeFileSync(p.path('src/index.js'), template, { flag: 'wx' });
  update(p, {}, {
    schema: 1, id: p.id, mode, displayName, brief, status: 'created', stages: {},
    ...(target === undefined ? {} : { shader:prepareShader(p, target) }),
    createdAt: new Date().toISOString()
  });
  console.log('Created ' + p.source + ' (' + mode + ')');
}
