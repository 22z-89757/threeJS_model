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
const shaderLabels = { uHeight:'高度', uRough:'粗糙度', uRoughness:'粗糙度', uNormal:'法线' };

function shaderImage(name, sampler) {
  // Reuse the already decoded, version-specific image. Keep the original
  // data URI for downloads, even when the user is trying another texture.
  const {image} = sampler.value;
  const url = image.src;
  const ext = types[url.slice(5,url.indexOf(';'))];
  const size = (url.length-url.indexOf(',')-1)*3/4 - (url.endsWith('==') ? 2 : url.endsWith('=') ? 1 : 0);
  return {
    origin:'shader', name, image, ext, size, sampler, texture:sampler.value,
    links:[], meshes:new Set(), effects:new Map(),
    async original() { return (await fetch(url)).blob(); }
  };
}

function reference(item, effect, key) {
  if (!item.effects.has(effect)) item.effects.set(effect,new Set());
  item.effects.get(effect).add(key);
}

// A single glTF image can feed multiple slots, including the packed R/G/B data maps.
export function collectTextures(model, parser, bindings = [], activeUniforms) {
  const entries = new Map(), byTexture = new Map();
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
          origin:'glb', name, image:texture.image, ext, size:view?.byteLength, links:[], meshes:new Set(), effects:new Map(),
          async original() {
            if (ext && view) {
              const data = await parser.getDependency('bufferView',img.bufferView);
              // Exclude GLB alignment padding so the direct download matches
              // the original PNG/JPEG/WebP supplied in the texture archive.
              const bytes = new Uint8Array(data);
              let end = bytes.length;
              if (ext==='png' || ext==='jpg') {
                while (bytes.length-end<3 && bytes[end-1]===0) end--;
              } else if (ext==='webp') end = new DataView(data).getUint32(4,true)+8;
              return new Blob([bytes.subarray(0,end)], { type:img.mimeType });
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
      byTexture.set(texture,item);
      item.links.push({ index, material, key, texture, label:slots[key] || key });
      model.originals.forEach((list,i)=>{
        if ([list].flat().includes(material)) item.meshes.add(i);
      });
    }
  }
  const external = new Map();
  for (const {mesh,base,material,effect,maps} of bindings) {
    // Only flag samplers actually used by the linked program. Merely having
    // a map on the underlying PBR material does not mean the effect reads it.
    const active = activeUniforms(material);
    for (const [key,slot] of maps) {
      const item = byTexture.get(base[slot]);
      if (item && active?.[key]) reference(item,effect.name,key);
    }
    for (const [key,name] of Object.entries(effect.textures || {})) {
      const sampler = material.uniforms[key];
      if (!external.has(name)) external.set(name,shaderImage(name,sampler));
      const item = external.get(name);
      reference(item,effect.name,key);
      item.meshes.add(model.meshes.indexOf(mesh));
      if (!item.links.some(link=>link.material===base && link.key===key)) {
        item.links.push({ index:model.materials.indexOf(base), material:base, key, texture:item.texture, label:shaderLabels[key] || key });
      }
    }
  }
  return [...entries.values(),...external.values()];
}

function replace(item, source) {
  function swap(texture, current) {
    if (!source) {
      current.dispose();
      return texture;
    }
    const copy = texture.clone();
    copy.source = source;
    copy.needsUpdate = true;
    return copy;
  }
  if (item.sampler) {
    item.sampler.value = swap(item.texture,item.sampler.value);
    return;
  }
  for (const {material,key,texture} of item.links) {
    material[key] = swap(texture,material[key]);
    material.needsUpdate = true;
  }
}

export function restore(item) {
  if (!item.trial) return;
  replace(item,null);
  item.trial.image.close();
  delete item.trial;
}

export function tryImage(item, image, name) {
  restore(item);
  replace(item,new TextureSource(image));
  item.trial = { image, name };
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
