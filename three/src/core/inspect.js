import { Box3, Vector3 } from 'three';

export function inspectAsset(root) {
  root.updateMatrixWorld(true);
  // A morph target's conservative box includes displacement extrema even
  // at zero weight. Opt in to measuring the vertices in the current pose.
  const posed=root.userData.measureRestPose || root.children.some(n=>n.userData.measureRestPose);
  const bounds = new Box3().setFromObject(root,posed);
  const dimensions = bounds.getSize(new Vector3()).toArray();
  const materials = new Set(), geometries = new Set();
  const errors = [], names = new Set();
  let meshes = 0, triangles = 0, vertices = 0, instances = 0, storedTriangles = 0;
  let planar = true;
  root.traverse((object) => {
    if (!object.visible || object.isCamera || object.isLight || object.isLine || object.isPoints || object.isSprite) {
      errors.push(`Hidden or preview object in asset: ${object.name}`);
    }
    if (!object.isMesh) return;
    if (!/^[A-Za-z0-9_-]+$/.test(object.name) || names.has(object.name)) {
      errors.push(`Use a unique mesh name with letters, digits, "_" or "-": ${object.name}`);
    }
    names.add(object.name);
    meshes++;
    if (object.userData.planarSurface !== true) planar = false;
    if (!object.scale.equals(new Vector3(1, 1, 1))) errors.push(`Unbaked scale: ${object.name}`);
    const geometry = object.geometry;
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    if (!positions || !normals || normals.count !== positions.count) errors.push(`Missing attributes: ${object.name}`);
    if (!positions) return;
    const copies = object.isInstancedMesh ? object.count : 1;
    if (object.isInstancedMesh) instances += copies;
    vertices += positions.count * copies;
    const elementCount = geometry.index?.count ?? positions.count;
    if (!geometries.has(geometry)) {
      storedTriangles += elementCount / 3;
      geometries.add(geometry);
    }
    triangles += elementCount / 3 * copies;
    if (elementCount % 3) errors.push(`Incomplete triangle: ${object.name}`);
    for (let i = 0; i < positions.array.length; i++) {
      if (!Number.isFinite(positions.array[i])) { errors.push(`Non-finite vertex: ${object.name}`); break; }
    }
    if (normals) {
      for (let i = 0; i < normals.count; i++) {
        const length = Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i));
        if (!Number.isFinite(length) || Math.abs(length - 1) > 0.025) {
          errors.push(`Invalid normal: ${object.name}, ${i}`); break;
        }
      }
    }
    if (geometry.index) {
      for (const index of geometry.index.array) {
        if (index < 0 || index >= positions.count) { errors.push(`Invalid index: ${object.name}`); break; }
      }
    }
    for (const surface of Array.isArray(object.material) ? object.material : [object.material]) materials.add(surface.uuid);
  });
  if (!meshes) errors.push('Asset contains no meshes.');
  // Explicitly marked surfaces may have one zero extent. Ordinary models
  // still need volume, and no asset may collapse to a line or point.
  if (!dimensions.every(Number.isFinite) ||
      dimensions.filter(value => value > 0).length < (planar ? 2 : 3)) errors.push('Invalid dimensions.');
  if (!root.position.equals(new Vector3()) || !root.scale.equals(new Vector3(1, 1, 1)) || root.quaternion.angleTo(root.quaternion.clone().identity()) > 1e-7) errors.push('Root must have identity transform.');
  if (Math.abs(bounds.min.y) > 0.0001 || Math.abs(bounds.min.x + bounds.max.x) > 0.0001 || Math.abs(bounds.min.z + bounds.max.z) > 0.0001) errors.push('Pivot must be at the bottom centre.');
  return {
    meshes, vertices, triangles, materials: materials.size, ...(instances && { instances, storedTriangles }),
    dimensions: dimensions.map((n) => Number(n.toFixed(5))),
    bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() }, errors
  };
}
