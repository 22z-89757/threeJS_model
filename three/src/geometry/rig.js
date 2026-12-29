import * as T from 'three';

function chain(source, count, axis) {
  if (!Number.isInteger(count) || count < 2 || count > 65535 || !['x','y','z'].includes(axis))
    throw new Error('Expected 2..65535 joints and axis x/y/z');
  const bounds = new T.Box3().setFromBufferAttribute(source.attributes.position);
  if (bounds.max[axis] <= bounds.min[axis]) throw new Error('Empty chain axis');
  return Array.from({length:count},(_,i) => {
    const point = bounds.getCenter(new T.Vector3());
    point[axis] = T.MathUtils.lerp(bounds.min[axis],bounds.max[axis],i/(count-1));
    return {name:'Joint_'+i,position:point.toArray(),parent:i-1};
  });
}

// Joints use absolute rest coordinates, in parent-before-child order.
export function autoSkin(source, material, joints, { falloff = 2, count = 4, axis = 'y' } = {}) {
  if (joints === undefined) joints = chain(source,count,axis);
  if (!Array.isArray(joints) || !joints.length || joints.length > 65535 ||
      !(falloff > 0 && Number.isFinite(falloff)) || source.attributes.skinIndex)
    throw new Error('Expected unbound geometry and a joint hierarchy');
  const points = [], bones = [], segments = [], names = new Set();
  joints.forEach(({name,position,parent = -1},i) => {
    if (!name || names.has(name) || !/^[a-zA-Z0-9_-]+$/.test(name) || !Number.isInteger(parent) ||
        (i ? parent < 0 || parent >= i : parent !== -1) ||
        !Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite))
      throw new Error('Invalid joint '+i);
    names.add(name);
    const point = new T.Vector3(...position), bone = new T.Bone();
    bone.name = name;
    bone.position.copy(point);
    if (i) {
      bones[parent].add(bone);
      bone.position.sub(points[parent]);
      segments[parent].push(new T.Line3(points[parent],point));
    }
    points.push(point);
    bones.push(bone);
    segments.push([]);
  });
  const g = source.clone(), p = g.attributes.position;
  const ids = new Uint16Array(4*p.count), weights = new Float32Array(4*p.count);
  const vertex = new T.Vector3(), closest = new T.Vector3();
  const distances = new Float64Array(points.length);
  for (let i=0; i<p.count; i++) {
    vertex.fromBufferAttribute(p,i);
    points.forEach((point,j) => {
      let d = vertex.distanceTo(point);
      for (const line of segments[j]) {
        if (line.distanceSq()) d = Math.min(d,vertex.distanceTo(line.closestPointToPoint(vertex,true,closest)));
      }
      distances[j] = Math.max(1e-8,d);
    });
    const nearby = points.map((_,k) => k).sort((a,b) => distances[a]-distances[b]).slice(0,4);
    const values = nearby.map(k => (distances[nearby[0]]/distances[k])**falloff);
    const sum = values.reduce((a,b) => a+b);
    ids.set(nearby,i*4);
    weights.set(values.map(v => v/sum),i*4);
  }
  g.setAttribute('skinIndex',new T.BufferAttribute(ids,4));
  g.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
  const mesh = new T.SkinnedMesh(g,material);
  mesh.add(bones[0]);
  mesh.bind(new T.Skeleton(bones));
  return mesh;
}
