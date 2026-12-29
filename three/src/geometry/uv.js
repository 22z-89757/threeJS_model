import * as T from 'three';

// Local, isometric projection per triangle. One padded cell per face.
export function unwrapUV(source, { padding = 0.06, channel = 0, resolution } = {}) {
  if (!(padding >= 0 && padding < 0.5) || ![0,1,2,3].includes(channel))
    throw new RangeError('Expected padding in [0,0.5) and channel 0..3');
  const g = source.index ? source.toNonIndexed() : source.clone();
  g.name = source.name;
  g.userData = structuredClone(source.userData);
  const p = g.attributes.position, size = Math.ceil(Math.sqrt(p.count/3));
  if (!size || p.count%3) throw new Error('Expected triangle geometry');
  if (resolution !== undefined && (!Number.isInteger(resolution) || resolution <= size/(1-2*padding)))
    throw new RangeError('Increase atlas resolution or reduce padding');
  // Align the middle of a triangle cross-section to a texel centre.
  // Reserve half a pixel per edge so that snapping cannot overlap cells.
  const snap = value => resolution ? (Math.floor(value*resolution/size)+0.5)*size/resolution : value;
  const uv = new T.BufferAttribute(new Float32Array(p.count*2),2);
  const a = new T.Vector3(), x = new T.Vector3(), c = new T.Vector3();
  for (let i=0; i<p.count; i+=3) {
    a.fromBufferAttribute(p,i);
    x.fromBufferAttribute(p,i+1).sub(a);
    c.fromBufferAttribute(p,i+2).sub(a);
    const w = x.length(), u = c.dot(x.normalize()), v = c.cross(x).length();
    if (!(w > 0 && v > 0)) throw new Error('Degenerate triangle '+i/3);
    const min = Math.min(0,u), width = Math.max(u,w)-min;
    const scale = (1-2*padding-(resolution ? size/resolution : 0))/Math.max(width,v);
    const center = (i/3)%size+0.5;
    let left = center-(width/2+min)*scale;
    const mid = left+(w/4+u/2)*scale;
    left += snap(mid)-mid;
    const bottom = snap(Math.floor(i/3/size)+0.5)-v*scale/2;
    uv.setXY(i,left/size,bottom/size);
    uv.setXY(i+1,(left+w*scale)/size,bottom/size);
    uv.setXY(i+2,(left+u*scale)/size,(bottom+v*scale)/size);
  }
  if (!channel) g.deleteAttribute('tangent');
  return g.setAttribute(channel ? 'uv'+channel : 'uv',uv);
}
