import { Color, RepeatWrapping, ShaderMaterial, TextureLoader, Vector3 } from 'three';

// The studio and the offline viewer consume the same GLSL and data. Never import
// executable modules from a project into the workbench.
export async function createShaders(root, bundle, light) {
  const meshes = new Map(), bindings = [], textures = new Map();
  const time = { value:0 }, direction = { value:new Vector3() }, color = { value:new Color() };
  const parameters = bundle.effects.map(effect => Object.fromEntries(
    Object.entries(effect.parameters || {}).map(([key, spec])=>[key,{ value:spec.value }])
  ));
  root.traverse(node=>{ if (node.isMesh) meshes.set(node.name,node); });
  const dynamic = bundle.effects.some(e=>e.animated);
  function dispose() {
    for (const {material} of bindings) material.dispose();
    for (const sampler of textures.values()) sampler.value.dispose();
  }
  try {
    const loader = new TextureLoader();
    for (const [name,url] of Object.entries(bundle.textures)) {
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(url)) throw Error('无效贴图 '+name);
      const texture = await loader.loadAsync(url).catch(()=>{ throw Error('贴图解码失败 '+name); });
      texture.flipY = false;
      texture.wrapS = texture.wrapT = RepeatWrapping;
      // All effects sampling the same file share one texture and preview override.
      textures.set(name,{ value:texture });
    }
    for (const [index,effect] of bundle.effects.entries()) {
      const samplers = Object.fromEntries(Object.entries(effect.textures || {}).map(
        ([key,name])=>[key,textures.get(name)]));
      for (const id of effect.meshes) {
        const mesh = meshes.get(id);
        if (!mesh || Array.isArray(mesh.material)) throw Error('网格不存在或含多个材质 '+id);
        const base = mesh.material;
        // A material's map, normalMap, roughnessMap, etc. become uMap,
        // uNormalMap, uRoughnessMap, etc. Preserve explicit legacy bindings.
        const maps = [];
        for (const [slot,texture] of Object.entries(base)) {
          if (!texture?.isTexture || texture.isCubeTexture || !/^(map|.+Map)$/.test(slot)) continue;
          const key = 'u'+slot[0].toUpperCase()+slot.slice(1);
          if (!Object.hasOwn(samplers,key) && !Object.hasOwn(parameters[index],key)) maps.push([key,slot]);
        }
        const material = new ShaderMaterial({
          name:effect.name, vertexShader:bundle.sources[effect.vertex], fragmentShader:bundle.sources[effect.fragment],
          side:base.side, transparent:effect.transparent ?? base.transparent, depthWrite:base.depthWrite,
          uniforms:{
            uTime:time, uLightDirection:direction, uLightColor:color,
            uColor:{ value:base.color || new Color() },
            ...Object.fromEntries(maps.map(([key,slot])=>[key,{value:base[slot]}])),
            ...parameters[index], ...samplers
          }
        });
        bindings.push({ mesh, base, material, effect, maps });
      }
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    parameters, dynamic, dispose, bindings,
    apply(enabled) {
      for (const {mesh,base,material} of bindings) mesh.material = enabled ? material : base;
    },
    update(dt = 0) {
      time.value += dt;
      direction.value.subVectors(light.position,light.target.position).normalize();
      color.value.copy(light.color).multiplyScalar(light.intensity);
      for (const {material,base,maps} of bindings) {
        for (const [key,slot] of maps) material.uniforms[key].value = base[slot];
      }
    }
  };
}

// Three reports shader link failures outside the normal exception path.
export function renderChecked(renderer, scene, camera) {
  const previous = renderer.debug.onShaderError;
  let message;
  renderer.debug.onShaderError = (gl,program,vs,fs) => {
    message = [gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs),gl.getProgramInfoLog(program)]
      .filter(Boolean).join('\n').slice(0,1200) || 'GLSL 编译失败';
  };
  try { renderer.render(scene,camera); }
  finally { renderer.debug.onShaderError = previous; }
  if (message) throw Error(message);
}
