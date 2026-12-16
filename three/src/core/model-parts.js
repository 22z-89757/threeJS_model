import * as THREE from 'three';
import { mesh } from './geometry.js';

export function group(parent, name, x = 0, y = 0, z = 0, yaw = 0) {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(x, y, z);
  node.rotation.y = yaw;
  parent.add(node);
  return node;
}

export function surfaces() {
  const cache = new Map();
  return (name, color, properties = {}) => {
    if (!cache.has(name)) {
      const material = new THREE.MeshStandardMaterial({ color, roughness: 0.79, ...properties });
      material.name = name;
      cache.set(name, material);
    }
    return cache.get(name);
  };
}

export function box(parent, name, material, x, y, z, w, h, d, rz = 0) {
  return mesh(parent, name, new THREE.BoxGeometry(w, h, d), material, [x, y, z], [0, 0, rz]);
}

export function panel(parent, name, material, x, y, z, w, h) {
  return mesh(parent, name, new THREE.PlaneGeometry(w, h), material, [x, y, z]);
}

export function cylinder(parent, name, material, x, y, z, radius, height, sides = 12, top = radius) {
  return mesh(parent, name, new THREE.CylinderGeometry(top, radius, height, sides), material, [x, y, z]);
}

export function rod(parent, name, material, a, b, radius, sides = 8) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const axis = end.clone().sub(start);
  const geometry = new THREE.CylinderGeometry(radius, radius, axis.length(), sides);
  const object = mesh(parent, name, geometry, material, start.lerp(end, 0.5).toArray());
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  return object;
}
