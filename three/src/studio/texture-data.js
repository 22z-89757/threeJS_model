import { TextureSource } from 'three';

export const slots = {
  map:'基础颜色', metalnessMap:'金属度 · B', roughnessMap:'粗糙度 · G', normalMap:'法线',
  emissiveMap:'自发光', aoMap:'环境遮蔽 · R', alphaMap:'透明度 · G', bumpMap:'凹凸',
  clearcoatMap:'清漆', clearcoatNormalMap:'清漆法线', clearcoatRoughnessMap:'清漆粗糙度',
  specularColorMap:'镜面反射颜色', specularIntensityMap:'镜面反射强度',
  sheenColorMap:'光泽颜色', sheenRoughnessMap:'光泽粗糙度', transmissionMap:'透射',
  thicknessMap:'厚度', anisotropyMap:'各向异性', iridescenceMap:'虹彩', iridescenceThicknessMap:'虹彩厚度'
};

const types = { 'image/png':'png', 'image/jpeg':'jpg', 'image/webp':'webp', 'image/avif':'avif' };

// A single glTF image can feed multiple slots, including the packed R/G/B data maps.
export function collectTextures(model, parser) {
  const entries = new Map();
  for (const [index, material] of model.materials.entries()) {
    for (const [key, texture] of Object.entries(material)) {
      if (!texture?.isTexture || !texture.image?.width || texture.isCubeTexture) continue;
      const def = parser.json.textures?.[parser.associations.get(texture)?.textures];
      const source = def?.extensions?.EXT_texture_webp?.source ?? def?.extensions?.EXT_texture_avif?.source ?? def?.source;
      const img = parser.json.images?.[source];
      const identity = source ?? texture.image;
      if (!entries.has(identity)) {
        const name = texture.name || img?.name || 'Texture-' + (entries.size+1);
        const view = parser.json.bufferViews?.[img?.bufferView];
        const ext = types[img?.mimeType] || types[img?.uri?.split(';')[0].slice(5)];
        entries.set(identity, {
          name, image:texture.image, ext, size:view?.byteLength, links:[], meshes:new Set(),
          async original() {
            if (ext && view) {
              const data = await parser.getDependency('bufferView',img.bufferView);
              return new Blob([data], { type:img.mimeType });
            }
            if (ext && img?.uri?.startsWith('data:image/')) return (await fetch(img.uri)).blob();
            const canvas = document.createElement('canvas');
            canvas.width = texture.image.width;
            canvas.height = texture.image.height;
            canvas.getContext('2d').drawImage(texture.image,0,0);
            return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          }
        });
      }
      const item = entries.get(identity);
      item.links.push({ index, material, key, texture, label:slots[key] || key });
      model.originals.forEach((list,i)=>{
        if ([list].flat().includes(material)) item.meshes.add(i);
      });
    }
  }
  return [...entries.values()];
}

export function restore(item) {
  if (!item.trial) return;
  for (const { material, key, texture } of item.links) {
    material[key].dispose();
    material[key] = texture;
    material.needsUpdate = true;
  }
  item.trial.image.close();
  delete item.trial;
}

export function tryImage(item, image, name) {
  restore(item);
  const source = new TextureSource(image);
  item.trial = { image, name };
  for (const { material, key, texture } of item.links) {
    const copy = texture.clone();
    copy.source = source;
    copy.needsUpdate = true;
    material[key] = copy;
    material.needsUpdate = true;
  }
}

export async function downloadOriginal(item) {
  const blob = await item.original();
  if (!blob) throw Error('无法导出这张贴图');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const base = item.name.replace(/[^\p{L}\p{N}._ -]/gu,'_').replace(/\.(png|webp|jpe?g|avif)$/i,'');
  link.download = base + '.' + (item.ext || 'png');
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
