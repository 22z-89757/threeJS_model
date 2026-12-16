export function buildAssetDefinition(definition, overrides = {}) {
  const parameters = { ...definition.defaults, ...overrides };
  if (parameters.seed !== undefined && (!Number.isSafeInteger(parameters.seed) || parameters.seed < 0 || parameters.seed > 4294967295)) {
    throw new Error('seed must be an integer between 0 and 4294967295.');
  }
  if (parameters.height !== undefined && (!Number.isFinite(parameters.height) || parameters.height <= 0 || parameters.height > 1000)) {
    throw new Error('height must be a positive number no greater than 1000 metres.');
  }
  const root = definition.build(parameters);
  if (!root?.isGroup || root.parent) {
    throw new Error('build() must return a new, unattached THREE.Group.');
  }
  root.userData = {
    ...root.userData, assetId: definition.id, parameters,
    units: 'metres', upAxis: '+Y', source: 'Three.js Asset Workshop'
  };
  return root;
}
