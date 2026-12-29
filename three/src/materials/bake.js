import * as T from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { proceduralTexture } from './textures.js';

const vec = () => new T.Vector3();

// Rasterize pixel centres in the receiving mesh's UV atlas, in DataTexture row order.
function bake(receiver, source, { size = 256, channel = 0, padding = 2 }, background, shade) {
  const uv = receiver.attributes[channel ? 'uv'+channel : 'uv'];
  if (!uv || ![0,1,2,3].includes(channel) || !Number.isInteger(padding) || padding < 0 || padding > size)
    throw new Error('Expected UV atlas, channel 0..3 and nonnegative integer padding');
  const texture = proceduralTexture(size,size,() => background);
  texture.channel = channel;
  const data = texture.image.data, filled = new Uint8Array(size*size);
  const g = receiver.index ? receiver.toNonIndexed() : receiver.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  const {position,normal} = g.attributes, coords = g.attributes[channel ? 'uv'+channel : 'uv'];
  const bvh = new MeshBVH(source.clone(),{indirect:true});
  const p = vec(), n = vec(), t = vec(), b = vec(), ray = new T.Ray();
  let coverage = 0, sampledFaces = 0;
  for (let i=0; i<position.count; i+=3) {
    const start = coverage;
    const read = attr => [i,i+1,i+2].map(j => vec().fromBufferAttribute(attr,j));
    const [a,c,d] = read(position), [na,nc,nd] = read(normal);
    const [u,v,w] = [i,i+1,i+2].map(j => new T.Vector2().fromBufferAttribute(coords,j).multiplyScalar(size));
    const dx = v.clone().sub(u), dy = w.clone().sub(u), det = dx.cross(dy);
    if (!det) continue;
    const edge1 = c.clone().sub(a), edge2 = d.clone().sub(a);
    const tangent = edge1.clone().multiplyScalar(dy.y).addScaledVector(edge2,-dx.y).divideScalar(det);
    const min = u.clone().min(v).min(w).floor().max(new T.Vector2());
    const max = u.clone().max(v).max(w).ceil().min(new T.Vector2(size,size));
    for (let y=min.y; y<max.y; y++) for (let x=min.x; x<max.x; x++) {
      const sx = x+0.5-u.x, sy = y+0.5-u.y;
      const f = (sx*dy.y-sy*dy.x)/det, h = (sy*dx.x-sx*dx.y)/det;
      const id = y*size+x;
      if (f < -1e-7 || h < -1e-7 || f+h > 1.0000001) continue;
      if (filled[id]) {
        if (Math.min(f,h,1-f-h) > 1e-6) throw new Error('Overlapping UVs, unwrap before baking');
        continue;
      }
      p.copy(a).addScaledVector(edge1,f).addScaledVector(edge2,h);
      n.copy(na).multiplyScalar(1-f-h).addScaledVector(nc,f).addScaledVector(nd,h).normalize();
      t.copy(tangent).addScaledVector(n,-n.dot(tangent)).normalize();
      b.crossVectors(n,t).multiplyScalar(Math.sign(det));
      data.set(shade(bvh,ray,p,n,t,b),4*id);
      filled[id] = 1;
      coverage++;
    }
    if (coverage > start) sampledFaces++;
  }
  if (!coverage) throw new Error('No covered pixels, check UVs and resolution');
  for (let step=0; step<padding; step++) {
    const prev = filled.slice();
    for (let i=0; i<filled.length; i++) {
      if (prev[i]) continue;
      const j = [i-size,i+size,i%size ? i-1 : -1,(i+1)%size ? i+1 : -1].find(k => prev[k]);
      if (j !== undefined) {
        data.copyWithin(4*i,4*j,4*j+4);
        filled[i] = 1;
      }
    }
  }
  texture.userData.coverage = coverage;
  texture.userData.unsampledFaces = position.count/3-sampledFaces;
  return texture;
}

export function bakeAO(receiver, { occluder = receiver, samples = 16, distance = Infinity, bias = 1e-5, ...options } = {}) {
  if (!Number.isInteger(samples) || samples < 1 || !(distance > 0) || !(bias > 0 && Number.isFinite(bias)))
    throw new RangeError('Invalid samples, distance or bias');
  // Cosine-weighted deterministic hemisphere samples.
  const directions = Array.from({length:samples},(_,i) => {
    const angle = i*Math.PI*(3-Math.sqrt(5)), r = Math.sqrt((i+0.5)/samples);
    return [r*Math.cos(angle),r*Math.sin(angle),Math.sqrt(1-r*r)];
  });
  return bake(receiver,occluder,options,255,(tree,ray,p,n,t,b) => {
    ray.origin.copy(p).addScaledVector(n,bias);
    let visible = samples;
    for (const [x,y,z] of directions) {
      ray.direction.copy(n).multiplyScalar(z).addScaledVector(t,x).addScaledVector(b,y);
      if (tree.raycastFirst(ray,T.DoubleSide,0,distance)) visible--;
    }
    const value = Math.round(255*visible/samples);
    return [value,value,value,255];
  });
}

export function bakeNormalMap(receiver, high, { distance = 0.05, ...options } = {}) {
  if (!(distance > 0 && Number.isFinite(distance))) throw new RangeError('Invalid projection distance');
  let misses = 0;
  const neutral = [128,128,255,255];
  const map = bake(receiver,high,options,neutral,(tree,ray,p,n,t,b) => {
    ray.origin.copy(p).addScaledVector(n,distance);
    ray.direction.copy(n).negate();
    const hit = tree.raycastFirst(ray,T.DoubleSide,0,distance*2);
    if (!hit) { misses++; return neutral; }
    const normal = (hit.normal ?? hit.face.normal).normalize();
    if (normal.dot(n)<0) normal.negate();
    return [...[t,b,n].map(axis => Math.round(127.5*(1+T.MathUtils.clamp(normal.dot(axis),-1,1)))),255];
  });
  map.userData.misses = misses;
  return map;
}
