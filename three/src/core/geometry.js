import * as THREE from 'three';

export function material(name, color, roughness = 0.86) {
  const result = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
  result.name = name;
  return result;
}

// Shape scale is baked into geometry; all deliverable meshes keep scale = (1, 1, 1).
export function mesh(parent, name, geometry, surface, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const result = new THREE.Mesh(geometry, surface);
  result.name = name;
  result.position.fromArray(position);
  result.rotation.fromArray(rotation);
  parent.add(result);
  return result;
}

export function taperedTube(points, radii, segments = 18, sides = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  const frames = curve.computeFrenetFrames(segments, false);
  const positions = [], normals = [], uv = [], indices = [];
  const radiusAt = (t) => {
    const cursor = t * (radii.length - 1);
    const lower = Math.min(Math.floor(cursor), radii.length - 2);
    return THREE.MathUtils.lerp(radii[lower], radii[lower + 1], cursor - lower);
  };
  for (let ring = 0; ring <= segments; ring++) {
    const t = ring / segments;
    const center = curve.getPointAt(t);
    const radius = radiusAt(t);
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * Math.PI * 2;
      const normal = frames.normals[ring].clone().multiplyScalar(Math.cos(angle))
        .addScaledVector(frames.binormals[ring], Math.sin(angle));
      const point = center.clone().addScaledVector(normal, radius);
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
      uv.push(side / sides, t);
      if (ring < segments && side < sides) {
        const a = ring * (sides + 1) + side, b = a + sides + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  for (const ring of [0, segments]) {
    const center = curve.getPointAt(ring / segments);
    const normal = frames.tangents[ring].clone().multiplyScalar(ring === 0 ? -1 : 1);
    const base = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    normals.push(normal.x, normal.y, normal.z);
    uv.push(0.5, 0.5);
    for (let side = 0; side <= sides; side++) {
      const source = (ring * (sides + 1) + side) * 3;
      positions.push(...positions.slice(source, source + 3));
      normals.push(normal.x, normal.y, normal.z);
      const angle = side / sides * Math.PI * 2;
      uv.push(0.5 + Math.cos(angle) / 2, 0.5 + Math.sin(angle) / 2);
      if (side < sides) {
        if (ring === 0) indices.push(base, base + side + 2, base + side + 1);
        else indices.push(base, base + side + 1, base + side + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

export function finishAsset(root, height, width, depth) {
  if (root.animations.length) throw new Error('finishAsset is for static meshes only.');
  root.traverse(node => {
    if (node.isInstancedMesh || node.isSkinnedMesh || node.morphTargetInfluences?.length) {
      throw new Error('Bake static meshes only. Keep animated and instanced transforms intact.');
    }
  });
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root, true);
  if (bounds.isEmpty() || !Number.isFinite(height) || height <= 0 || bounds.max.y === bounds.min.y) {
    throw new Error('Expected a nonempty model and a positive height in metres.');
  }
  const factor = height / (bounds.max.y - bounds.min.y);
  const horizontalFactor = width === undefined ? factor : width / (bounds.max.x - bounds.min.x);
  const depthFactor = depth === undefined ? horizontalFactor : depth / (bounds.max.z - bounds.min.z);
  const offset = new THREE.Vector3(-(bounds.min.x + bounds.max.x) / 2, -bounds.min.y,
    -(bounds.min.z + bounds.max.z) / 2);
  // Bake the requested dimensions and base-center pivot into every mesh.
  const translation = new THREE.Matrix4().makeTranslation(...offset.toArray());
  const scaling = new THREE.Matrix4().makeScale(horizontalFactor, factor, depthFactor);
  const originals = new Set();
  root.traverse((object) => {
    if (!object.isMesh) return;
    const matrix = scaling.clone().multiply(translation).multiply(object.matrixWorld);
    originals.add(object.geometry);
    object.geometry = object.geometry.clone();
    object.geometry.applyMatrix4(matrix);
    if (!object.geometry.hasAttribute('normal')) object.geometry.computeVertexNormals();
    const positions = object.geometry.getAttribute('position');
    const normals = object.geometry.getAttribute('normal');
    // Lathe/sphere poles can contain unused seam vertices with zero normals.
    // Give those vertices a defined normal as required by glTF.
    for (let i = 0; i < normals.count; i++) {
      if (Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) < 1e-8) {
        normals.setXYZ(i, 0, positions.getY(i) >= height / 2 ? 1 : -1, 0);
      }
    }
    object.geometry.computeBoundingBox();
    object.geometry.computeBoundingSphere();
  });
  originals.forEach((geometry) => geometry.dispose());
  root.traverse((object) => {
    object.position.set(0, 0, 0);
    object.quaternion.identity();
    object.scale.set(1, 1, 1);
  });
  root.updateMatrixWorld(true);
  return root;
}
