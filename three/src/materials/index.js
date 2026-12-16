import * as THREE from 'three';

export function material(name, color, roughness = 0.86) {
  const result = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
  result.name = name;
  return result;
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
