import * as T from 'three';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

// Keep the project's build(parameters) API synchronous.
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);

function compact(source, indices) {
  const [remap,count] = MeshoptEncoder.reorderMesh(indices,true,false);
  const g = new T.BufferGeometry();
  g.name = source.name;
  g.userData = structuredClone(source.userData);
  for (const [name,attr] of Object.entries(source.attributes)) {
    const size = attr.itemSize, data = new attr.array.constructor(count*size);
    remap.forEach((next,i) => {
      if (next < count) data.set(attr.array.subarray(i*size,(i+1)*size),next*size);
    });
    g.setAttribute(name,new T.BufferAttribute(data,size,attr.normalized));
  }
  g.setIndex(new T.BufferAttribute(count < 65535 ? new Uint16Array(indices) : indices,1));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

// Exact attribute tuples preserve UV islands, sharp edges and vertex colours.
export function optimizeTopology(source) {
  const {position:p,skinIndex,skinWeight} = source.attributes;
  if (!p || p.itemSize !== 3 || !(p.array instanceof Float32Array) ||
      skinIndex || skinWeight || Object.keys(source.morphAttributes).length ||
      source.drawRange.start || source.drawRange.count < (source.index?.count ?? p.count))
    throw new Error('Expected full, static Float32 triangle geometry');
  const attrs = Object.values(source.attributes);
  if (attrs.some(a => a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.isFloat16BufferAttribute || a.count !== p.count))
    throw new Error('Expected ordinary vertex attributes');
  const n = source.index?.count ?? p.count;
  if (n%3) throw new Error('Incomplete triangles');
  const lookup = new Map(), weld = new Uint32Array(p.count);
  for (let i=0; i<p.count; i++) {
    const key = attrs.map(a => a.array.subarray(i*a.itemSize,(i+1)*a.itemSize).join(',')).join('|');
    if (!lookup.has(key)) lookup.set(key,i);
    weld[i] = lookup.get(key);
  }
  const faces = new Set(), indices = [], tri = new T.Triangle();
  for (let i=0; i<n; i+=3) {
    const ids = [i,i+1,i+2].map(j => weld[source.index ? source.index.getX(j) : j]);
    if (ids.includes(undefined)) throw new Error('Invalid index');
    if (!tri.setFromAttributeAndIndices(p,...ids).getArea()) continue;
    const start = ids.indexOf(Math.min(...ids));
    const key = ids.slice(start).concat(ids.slice(0,start)).join(',');
    if (faces.has(key)) continue;
    faces.add(key);
    indices.push(...ids);
  }
  if (!indices.length) throw new Error('No valid triangles');
  return compact(source,new Uint32Array(indices));
}

function reduce(g, target, { maxError = 1, lockBorder = false, strict = false } = {}) {
  if (!Number.isInteger(target) || target < 1 || !Number.isFinite(maxError) || maxError < 0)
    throw new RangeError('Expected positive triangle target and nonnegative maxError');
  const flags = lockBorder ? ['LockBorder'] : [];
  const input = new Uint32Array(g.index.array);
  const [indices,error] = target*3 >= input.length ? [input,0] :
    MeshoptSimplifier.simplify(input,g.attributes.position.array,3,target*3,maxError,flags);
  const triangles = indices.length/3;
  if (!triangles || (strict && triangles > target))
    throw new Error('Cannot meet target '+target+' with '+triangles+' triangles');
  return {geometry:compact(g,indices),target,triangles,error};
}

export function simplifyGeometry(source, target, options) {
  return reduce(optimizeTopology(source),target,options).geometry;
}

export function generateLODs(source, targets, options) {
  if (!Array.isArray(targets) || !targets.length || targets.some((v,i) => i && v >= targets[i-1]))
    throw new Error('Provide descending triangle targets');
  const base = optimizeTopology(source);
  return targets.map(target => reduce(base,target,options));
}
