import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Scene } from 'three';
import { inspectAsset } from './inspect.js';

export async function exportGlb(root) {
  const inspection = inspectAsset(root);
  if (inspection.errors.length) throw new Error(inspection.errors.join('\n'));
  let input = root;
  if (root.children.some(node => node.isSkinnedMesh)) {
    // glTF requires skinned meshes at scene level for portable transforms.
    // The identity asset group becomes the scene, retaining its name and extras.
    input = new Scene();
    input.name = root.name;
    input.userData = root.userData;
    input.children.push(...root.children);
  }
  const exporter = new GLTFExporter();
  // An external animation may address a joint by a name containing a Three.js
  // track delimiter. Keep the local binding safe and emit the exact target name.
  if (root.userData.preserveJointNames) {
    exporter.register(() => ({
      writeNode(object, definition) {
        if (object.isBone && object.userData.bindingName) definition.name = object.userData.bindingName;
      }
    }));
  }
  return exporter.parseAsync(input, { binary: true, onlyVisible: true, animations: root.animations });
}

export function disposeAsset(root) {
  const geometries = new Set(), materials = new Set(), maps = new Set(), rigs = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.isInstancedMesh) object.dispose();
    if (object.skeleton) rigs.add(object.skeleton);
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((surface) => materials.add(surface));
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((surface) => {
    for (const texture of Object.values(surface)) {
      if (texture?.isTexture && !texture.isRenderTargetTexture) maps.add(texture);
    }
    if (surface.roughnessMap) maps.add(surface.roughnessMap);
    if (surface.metalnessMap) maps.add(surface.metalnessMap);
    surface.dispose();
  });
  maps.forEach(texture => texture.dispose());
  rigs.forEach(rig => rig.dispose());
}
