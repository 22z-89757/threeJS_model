import * as T from 'three';
import { randomFromSeed } from '../core/random.js';

// Generate a portable tangent frame without changing source indexing or UV0.
// Shared geometry can be bound to different UV channels on separate meshes.
function withTangents(source, uv) {
  const g = source.clone(), work = new T.BufferGeometry();
  if (!g.attributes.normal) g.computeVertexNormals();
  const {position,normal} = g.attributes;
  work.setAttribute('position',position);
  work.setAttribute('normal',normal);
  work.setAttribute('uv',uv);
  work.setIndex(g.index ?? new T.BufferAttribute(Uint32Array.from({length:position.count},(_,i) => i),1));
  work.computeTangents();
  const tangent = work.attributes.tangent, n = new T.Vector3(), t = new T.Vector3();
  for (let i=0; i<tangent.count; i++) {
    if (t.fromBufferAttribute(tangent,i).lengthSq() > 0.5) continue;
    // A collapsed UV (e.g. a pole) has no unique direction.
    n.fromBufferAttribute(normal,i);
    if (Math.abs(n.x)<0.9) t.set(1,0,0);
    else t.set(0,1,0);
    t.cross(n).normalize();
    tangent.setXYZW(i,t.x,t.y,t.z,1);
  }
  return g.setAttribute('tangent',tangent);
}

export function applyNormalMap(mesh, map, scale = 1) {
  if (!mesh?.material?.normalScale || !map?.isDataTexture ||
      !(Number.isFinite(scale) && scale > 0)) throw new Error('Expected one normal-capable material, DataTexture and positive scale');
  const uv = mesh.geometry.attributes[map.channel ? 'uv'+map.channel : 'uv'];
  if (!uv) throw new Error('Missing UV channel');
  if (!mesh.geometry.attributes.tangent || map.channel)
    mesh.geometry = withTangents(mesh.geometry,uv);
  mesh.material.normalMap = map;
  mesh.material.normalScale.set(scale,scale);
  mesh.material.needsUpdate = true;
  return mesh;
}

export function proceduralTexture(width, height, sample, { seed = 1, color = false, repeat = false, name = '' } = {}) {
  if (![width,height].every(v => Number.isSafeInteger(v) && v > 0) || typeof sample !== 'function')
    throw new TypeError('Expected positive integer dimensions and a pixel sampler');
  const data = new Uint8ClampedArray(width*height*4), random = randomFromSeed(seed);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const pixel = sample((x+0.5)/width,(y+0.5)/height,random,x,y);
    const [r,g,b,a=255] = typeof pixel === 'number' ? [pixel,pixel,pixel] : pixel;
    if (![r,g,b,a].every(Number.isFinite)) throw new Error('Invalid pixel at '+x+','+y);
    const i = 4*(y*width+x);
    data[i] = r; data[i+1] = g; data[i+2] = b; data[i+3] = a;
  }
  const t = new T.DataTexture(new Uint8Array(data.buffer),width,height);
  t.name = name;
  t.magFilter = t.minFilter = T.LinearFilter;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  if (color) t.colorSpace = T.SRGBColorSpace;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

export function heightToNormal(texture, { strength = 1, channel = 0, flipGreen = false } = {}) {
  const {width:w,height:h,data} = texture.image;
  if (!(data instanceof Uint8Array) || data.length !== w*h*4 || ![0,1,2,3].includes(channel) || !Number.isFinite(strength))
    throw new Error('Expected RGBA8 height texture, channel 0..3 and finite strength');
  function address(i,n,wrap) {
    return wrap === T.RepeatWrapping ? (i+n)%n : T.MathUtils.clamp(i,0,n-1);
  }
  function at(x,y) {
    return data[(address(y,h,texture.wrapT)*w+address(x,w,texture.wrapS))*4+channel]/255;
  }
  const map = proceduralTexture(w,h,(_u,_v,_random,x,y) => {
    const dx = (at(x-1,y)-at(x+1,y))*strength/2;
    const dy = (at(x,y-1)-at(x,y+1))*strength*(flipGreen ? -0.5 : 0.5);
    const scale = 127.5/Math.hypot(dx,dy,1);
    return [127.5+scale*dx,127.5+scale*dy,127.5+scale];
  });
  map.wrapS = texture.wrapS;
  map.wrapT = texture.wrapT;
  map.channel = texture.channel;
  return map;
}
