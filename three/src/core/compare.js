import { inspectAsset } from './inspect.js';

function compareTexture(a, b, path, errors, tolerance) {
  if (!a && !b) return;
  if (!a || !b) { errors.push(`Texture binding changed: ${path}`); return; }
  for (const key of ['channel','colorSpace','wrapS','wrapT','magFilter','minFilter','flipY']) {
    if (a[key] !== b[key]) errors.push(`Texture ${key} changed: ${path}`);
  }
  if (Math.abs(a.rotation - b.rotation) > tolerance ||
      a.offset.distanceTo(b.offset) > tolerance || a.repeat.distanceTo(b.repeat) > tolerance) {
    errors.push(`Texture transform changed: ${path}`);
  }
  const before = a.image, after = b.image;
  if (!before || !after || before.width !== after.width || before.height !== after.height) {
    errors.push(`Texture dimensions changed: ${path}`);
    return;
  }
  // Node decodes embedded PNGs to RGBA8. Native browser ImageBitmaps do not
  // expose a byte array, and continue to be used as GPU image sources.
  if (before.data && after.data) {
    if (before.data.length !== after.data.length || before.data.some((v, i) => v !== after.data[i])) {
      errors.push(`Texture pixels changed: ${path}`);
    }
  } else if (typeof document === 'undefined' && Boolean(before.data) !== Boolean(after.data)) {
    errors.push(`Texture pixels unavailable for comparison: ${path}`);
  }
}

// Compare content, allowing tiny floating point differences between JS engines.
export function compareAssets(expected, actual, tolerance = 0.00001) {
  const before = inspectAsset(expected), after = inspectAsset(actual);
  const errors = [...before.errors, ...after.errors];
  let maxPositionDifference = 0, maxNormalDifference = 0;
  for (const key of ['meshes', 'vertices', 'triangles', 'materials']) {
    if (before[key] !== after[key]) errors.push(`${key} changed: ${before[key]} -> ${after[key]}`);
  }
  before.dimensions.forEach((value, axis) => {
    if (Math.abs(value - after.dimensions[axis]) > tolerance) errors.push(`Dimension changed on axis ${axis}.`);
  });
  const imported = new Map();
  actual.traverse((object) => { if (object.isMesh) imported.set(object.name, object); });
  expected.traverse((object) => {
    if (!object.isMesh) return;
    const other = imported.get(object.name);
    if (!other) { errors.push(`Missing mesh: ${object.name}`); return; }
    if (object.isInstancedMesh || other.isInstancedMesh) {
      if (!object.isInstancedMesh || !other.isInstancedMesh || object.count !== other.count) {
        errors.push(`Instance count changed: ${object.name}`);
      } else {
        for (const key of ['instanceMatrix', 'instanceColor']) {
          const a = object[key]?.array, b = other[key]?.array;
          if (a?.length !== b?.length || a?.some((value, i) => !Number.isFinite(value) ||
              !Number.isFinite(b[i]) || Math.abs(value - b[i]) > tolerance)) {
            errors.push(`Instance data changed: ${object.name}/${key}`);
          }
        }
      }
    }
    for (const name of ['position', 'normal', 'tangent', 'uv', 'uv1', 'uv2', 'uv3', 'color', 'skinIndex', 'skinWeight']) {
      const a = object.geometry.getAttribute(name), b = other.geometry.getAttribute(name);
      if (!a && !b) continue;
      if (!a || !b || a.count !== b.count) { errors.push(`Attribute changed: ${object.name}/${name}`); continue; }
      if (a.itemSize !== b.itemSize || a.normalized !== b.normalized) {
        errors.push(`Attribute format changed: ${object.name}/${name} (${a.itemSize}, normalized=${a.normalized}) -> (${b.itemSize}, normalized=${b.normalized})`);
        continue;
      }
      let maximum = 0;
      if (a.isInterleavedBufferAttribute || b.isInterleavedBufferAttribute) {
        // A VEC3 stored as 16-bit values may receive two padding bytes per
        // vertex in glTF. Compare the channels without treating padding as data.
        for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) {
          maximum = Math.max(maximum, Math.abs(a.getComponent(i, k) - b.getComponent(i, k)));
        }
      } else {
        for (let i = 0; i < a.array.length; i++) maximum = Math.max(maximum, Math.abs(a.array[i] - b.array[i]));
      }
      if (name === 'position') maxPositionDifference = Math.max(maxPositionDifference, maximum);
      if (name === 'normal') maxNormalDifference = Math.max(maxNormalDifference, maximum);
      if (!Number.isFinite(maximum) || maximum > tolerance) errors.push(`Attribute changed: ${object.name}/${name}, max difference ${maximum}`);
    }
    const a = object.geometry.index?.array, b = other.geometry.index?.array;
    if (a?.length !== b?.length || (a && a.some((value, index) => value !== b[index]))) errors.push(`Topology changed: ${object.name}`);
    object.matrixWorld.elements.forEach((value, index) => {
      if (Math.abs(value - other.matrixWorld.elements[index]) > tolerance) errors.push(`Transform changed: ${object.name}`);
    });
    const surfaces = Array.isArray(object.material) ? object.material : [object.material];
    const others = Array.isArray(other.material) ? other.material : [other.material];
    surfaces.forEach((surface, i) => {
      const otherSurface = others[i];
      if (!otherSurface || surface.name !== otherSurface.name) { errors.push(`Material changed: ${object.name}`); return; }
      if (!!surface.vertexColors !== !!otherSurface.vertexColors) errors.push(`Material vertexColors changed: ${object.name}`);
      for (const slot of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','aoMap']) {
        compareTexture(surface[slot], otherSurface[slot], `${object.name}/${slot}`, errors, tolerance);
      }
      for (const property of ['roughness', 'metalness', 'opacity']) {
        if (Math.abs(surface[property] - otherSurface[property]) > tolerance) errors.push(`Material ${property} changed: ${object.name}`);
      }
      for (const property of ['emissiveIntensity']) {
        if (surface[property] !== undefined && otherSurface[property] !== undefined && Math.abs(surface[property] - otherSurface[property]) > tolerance) errors.push(`Material ${property} changed: ${object.name}`);
      }
      surface.color.toArray().forEach((value, component) => {
        if (Math.abs(value - otherSurface.color.toArray()[component]) > tolerance) errors.push(`Material colour changed: ${object.name}`);
      });
      if (surface.emissive && otherSurface.emissive) surface.emissive.toArray().forEach((value, component) => {
        if (Math.abs(value - otherSurface.emissive.toArray()[component]) > tolerance) errors.push(`Material emissive colour changed: ${object.name}`);
      });
    });
  });
  return { errors, maxPositionDifference, maxNormalDifference };
}

export function compareAnimations(expected, actual, tolerance = 0.000001) {
  const errors = [];
  let tracks = 0;
  if (expected.length !== actual.length) errors.push('Animation clip count changed.');
  const arraysMatch = (a, b) => a.length === b.length && a.every((value, index) =>
    Number.isFinite(value) && Number.isFinite(b[index]) && Math.abs(value - b[index]) <= tolerance);
  for (const clip of expected) {
    const other = actual.find((candidate) => candidate.name === clip.name);
    if (!other) { errors.push(`Missing animation clip: ${clip.name}`); continue; }
    if (Math.abs(clip.duration - other.duration) > tolerance) errors.push(`Animation duration changed: ${clip.name}`);
    if (clip.tracks.length !== other.tracks.length) errors.push(`Animation channel count changed: ${clip.name}`);
    for (const track of clip.tracks) {
      tracks++;
      const imported = other.tracks.find((candidate) => candidate.name === track.name);
      if (!imported || imported.getInterpolation() !== track.getInterpolation()
        || !arraysMatch(track.times, imported.times) || !arraysMatch(track.values, imported.values)) {
        errors.push(`Animation channel changed: ${clip.name}/${track.name}`);
      }
    }
  }
  return { errors, clips: expected.length, tracks };
}
