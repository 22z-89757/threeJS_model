import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
// The package's default Node entry loads a second, CommonJS copy of Three.
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg/src/index.js';

function dimensions(w, h, d, r, segments) {
  if (![w,h,d,r].every(v => Number.isFinite(v) && v > 0) ||
      2*r >= Math.min(w,h,d) || !Number.isInteger(segments) || segments < 1)
    throw new RangeError('Positive dimensions and segments required, radius < half shortest edge');
}

export function roundedBox(w, h, d, radius, segments = 3) {
  dimensions(w,h,d,radius,segments);
  return new RoundedBoxGeometry(w,h,d,segments,radius);
}

// A single flat band on each edge, with triangular corner cuts.
export function chamferBox(w, h, d, cut) {
  dimensions(w,h,d,cut,1);
  const size = [w/2,h/2,d/2], positions = [], uv = [];
  function face(points) {
    const [a,b,c] = points;
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.dot(a) < 0) points.reverse();
    for (let i = 1; i < points.length-1; i++) {
      for (const j of [0,i,i+1]) {
        positions.push(...points[j].toArray());
        uv.push(+(j === 1 || j === 2), +(j >= 2));
      }
    }
  }
  const corner = (signs, axis) => new T.Vector3(...size.map((s,i) => signs[i]*(s-(axis === i ? 0 : cut))));
  const cycle = [[-1,-1],[1,-1],[1,1],[-1,1]];
  for (const s of [-1,1]) {
    for (const [u,v] of cycle) face([0,1,2].map(i => corner([s,u,v],i)));
    for (let i = 0; i < 3; i++) {
      const j = (i+1)%3, k = (i+2)%3;
      function point(u,v,axis) {
        const signs = [];
        signs[i] = s; signs[j] = u; signs[k] = v;
        return corner(signs,axis);
      }
      face(cycle.map(([u,v]) => point(u,v,i)));
      for (const u of [-1,1]) face([point(u,-1,i),point(u,1,i),point(u,1,j),point(u,-1,j)]);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  return g;
}

export function booleanGeometry(a, b, operation = 'subtract') {
  const op = new Map([['union',ADDITION],['subtract',SUBTRACTION],['intersect',INTERSECTION]]).get(operation);
  if (op === undefined) throw new Error('Expected union, subtract or intersect');
  const evaluator = new Evaluator();
  evaluator.useCDTClipping = true;
  evaluator.useGroups = false;
  evaluator.attributes = ['position','normal'];
  if (a.attributes.uv && b.attributes.uv) evaluator.attributes.push('uv');
  function brush(source) {
    const g = source.clone();
    g.clearGroups();
    if (!g.attributes.normal) g.computeVertexNormals();
    return new Brush(g);
  }
  const result = evaluator.evaluate(brush(a),brush(b),op).geometry;
  if (!result.attributes.position?.count) throw new Error('Empty boolean result');
  result.normalizeNormals();
  return result;
}

function vectors(points, n) {
  if (!Array.isArray(points) || !points.every(p => Array.isArray(p) && p.length === n && p.every(Number.isFinite)))
    throw new TypeError('Expected finite coordinate arrays');
  return points.map(p => n === 3 ? new T.Vector3(...p) : new T.Vector2(...p));
}

// Rings share vertex correspondence. Orient all rings from the first section.
export function loft(sections, { caps = true, smooth = true } = {}) {
  const rings = sections.map(s => vectors(s,3));
  const count = rings[0]?.length, last = rings.length-1;
  if (last < 1 || count < 3 || rings.some(r => r.length !== count || r.some((p,i) => p.equals(r[(i+1)%count]))))
    throw new Error('Supply at least two equal rings with 3+ distinct consecutive points');
  function basis(ring) {
    const n = new T.Vector3();
    ring.forEach((p,i) => n.add(p.clone().cross(ring[(i+1)%count])));
    const x = ring[1].clone().sub(ring[0]).normalize();
    if (!n.lengthSq()) throw new Error('Degenerate ring');
    return { n:n.normalize(), x, y:n.clone().cross(x).normalize() };
  }
  if (basis(rings[0]).n.dot(rings[1][0].clone().sub(rings[0][0])) < 0)
    rings.forEach(r => r.reverse());
  const positions = [], uv = [], indices = [], stride = count+1;
  rings.forEach((ring,j) => {
    const lengths = [0];
    ring.forEach((p,i) => lengths.push(lengths[i]+p.distanceTo(ring[(i+1)%count])));
    for (let i = 0; i <= count; i++) {
      positions.push(...ring[i%count].toArray());
      uv.push(lengths[i]/lengths[count],j/last);
      const a = j*stride+i, b = a+stride;
      if (i < count && j < last) indices.push(a,a+1,b,b,a+1,b+1);
    }
  });
  if (caps) for (const j of [0,last]) {
    const ring = rings[j], {x,y} = basis(ring), offset = positions.length/3;
    const flat = ring.map(p => new T.Vector2(p.dot(x),p.dot(y)));
    const box = new T.Box2().setFromPoints(flat);
    flat.forEach((p,i) => {
      positions.push(...ring[i].toArray());
      uv.push(...box.getParameter(p,new T.Vector2()).toArray());
    });
    const faces = T.ShapeUtils.triangulateShape(flat,[]);
    if (faces.length !== count-2) throw new Error('Invalid cap polygon');
    for (const f of faces) indices.push(...(j ? f : f.reverse()).map(i => i+offset));
  }
  let g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  if (!smooth) g = g.toNonIndexed();
  g.computeVertexNormals();
  if (smooth) {
    const n = g.attributes.normal;
    rings.forEach((_,j) => {
      const a = j*stride, b = a+count;
      const v = new T.Vector3().fromBufferAttribute(n,a).add(new T.Vector3().fromBufferAttribute(n,b)).normalize();
      for (const i of [a,b]) n.setXYZ(i,v.x,v.y,v.z);
    });
  }
  return g;
}

export function sweep(profile, path, { segments = 32, ...options } = {}) {
  const points = vectors(path,3), shape = vectors(profile,2);
  if (points.length < 2 || points.some((p,i) => i && p.equals(points[i-1])) ||
      !Number.isInteger(segments) || segments < 1) throw new Error('Invalid sweep path or segments');
  const curve = new T.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segments,false);
  return loft(curve.getSpacedPoints(segments).map((p,i) => shape.map(({x,y}) =>
    p.clone().addScaledVector(frames.normals[i],x).addScaledVector(frames.binormals[i],y).toArray())),options);
}
