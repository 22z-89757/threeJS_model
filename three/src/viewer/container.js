import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Reject external resources before parsing, including unused references.
export function checkContainer(bytes) {
  const data = new DataView(bytes);
  if (data.byteLength < 20 || data.getUint32(0, true) !== 0x46546c67 ||
      data.getUint32(4, true) !== 2 || data.getUint32(8, true) !== data.byteLength ||
      data.getUint32(16, true) !== 0x4e4f534a) throw new Error('Invalid GLB header');
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, data.getUint32(12, true))));
  const resources = [...(json.images ?? []), ...(json.buffers ?? [])];
  return resources.every(item => item.uri === undefined || /^data:/i.test(item.uri));
}

export const loader = new GLTFLoader(new THREE.LoadingManager().setURLModifier(url => {
  if (!/^(data|blob):/i.test(url)) throw new Error('External resources are disabled');
  return url;
}));
