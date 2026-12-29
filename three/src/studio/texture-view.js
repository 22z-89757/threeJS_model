// Render only the visible pixels so zooming never allocates an enlarged image.
export function textureView(root) {
  const canvas = root.querySelector('.tx-canvas');
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  const readout = root.querySelector('.tx-coords');
  const scale = root.querySelector('.tx-scale');
  const sample = document.createElement('canvas');
  sample.width = sample.height = 1;
  const picker = sample.getContext('2d',{willReadFrequently:true});
  let image, repeats = 1, channel = 'RGBA', zoom = 1, x = 0, y = 0, drag;
  const limit = (n,max) => Math.max(-max,Math.min(n,max));

  function draw() {
    if (!image || !canvas.clientWidth) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio,2);
    canvas.width = Math.round(w*ratio);
    canvas.height = Math.round(h*ratio);
    const iw = image.width*zoom, ih = image.height*zoom;
    x = limit(x,Math.max(0,(iw*repeats-w)/2));
    y = limit(y,Math.max(0,(ih*repeats-h)/2));
    const left = (w-iw*repeats)/2+x, top = (h-ih*repeats)/2+y;
    ctx.scale(ratio,ratio);
    ctx.imageSmoothingEnabled = zoom < 1;
    for (let a=0; a<repeats; a++) for (let b=0; b<repeats; b++) {
      ctx.drawImage(image,left+a*iw,top+b*ih,iw,ih);
    }
    if (channel !== 'RGBA') {
      const offset = 'RGBA'.indexOf(channel);
      const dx = Math.max(0,Math.round(left*ratio)), dy = Math.max(0,Math.round(top*ratio));
      const dw = Math.max(1,Math.min(canvas.width,Math.round((left+iw*repeats)*ratio))-dx);
      const dh = Math.max(1,Math.min(canvas.height,Math.round((top+ih*repeats)*ratio))-dy);
      const pixels = ctx.getImageData(dx,dy,dw,dh);
      for (let i=0; i<pixels.data.length; i+=4) {
        const v = pixels.data[i+offset];
        pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = v;
        pixels.data[i+3] = 255;
      }
      ctx.putImageData(pixels,dx,dy);
    }
    scale.textContent = Math.round(zoom*1000)/10+'%';
    canvas.classList.toggle('can-pan',iw*repeats>w || ih*repeats>h);
    readout.textContent = '悬停查看像素';
  }
  function fit() {
    if (!image || !canvas.clientWidth || !canvas.clientHeight) return;
    x = y = 0;
    zoom = Math.min(canvas.clientWidth/image.width,canvas.clientHeight/image.height)*.88/repeats;
    draw();
  }
  function magnify(value,px=0,py=0) {
    if (!image) return;
    const z = Math.min(Math.max(64,canvas.clientWidth,canvas.clientHeight),Math.max(.001,value));
    x = px - (px-x)*z/zoom;
    y = py - (py-y)*z/zoom;
    zoom = z;
    draw();
  }
  root.querySelector('.tx-channels').onclick = e=>{
    const b = e.target.closest('[data-channel]');
    if (!b) return;
    channel = b.dataset.channel;
    root.querySelectorAll('[data-channel]').forEach(btn=>btn.ariaPressed=String(btn===b));
    draw();
  };
  const tile = root.querySelector('.tx-tile');
  tile.onclick = ()=>{
    repeats = repeats===1?2:1;
    tile.ariaPressed = String(repeats===2);
    fit();
  };
  root.querySelector('.tx-in').onclick = ()=>magnify(zoom*1.5);
  root.querySelector('.tx-out').onclick = ()=>magnify(zoom/1.5);
  root.querySelector('.tx-fit').onclick = fit;
  root.querySelector('.tx-real').onclick = ()=>{ x=y=0; magnify(1); };
  canvas.onwheel = e=>{
    e.preventDefault();
    magnify(zoom*(e.deltaY<0?1.2:1/1.2), e.offsetX-canvas.clientWidth/2, e.offsetY-canvas.clientHeight/2);
  };
  canvas.ondblclick = fit;
  canvas.onpointerdown = e=>{
    if (!image) return;
    drag = { x:e.clientX-x, y:e.clientY-y };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onlostpointercapture = ()=>{ drag = null; };
  canvas.onpointermove = e=>{
    if (!image) return;
    if (drag) {
      x = e.clientX-drag.x;
      y = e.clientY-drag.y;
      draw();
    }
    const ix = Math.floor((e.offsetX-canvas.clientWidth/2-x)/zoom+image.width*repeats/2);
    const iy = Math.floor((e.offsetY-canvas.clientHeight/2-y)/zoom+image.height*repeats/2);
    if (ix<0 || iy<0 || ix>=image.width*repeats || iy>=image.height*repeats) {
      readout.textContent = '悬停查看像素';
      return;
    }
    const u = ix%image.width, v = iy%image.height;
    picker.clearRect(0,0,1,1);
    picker.drawImage(image,u,v,1,1,0,0,1,1);
    const rgba = picker.getImageData(0,0,1,1).data;
    readout.textContent = `(${u}, ${v})   RGBA  ${rgba.join(' ')}`;
  };
  const observer = new ResizeObserver(fit);
  observer.observe(canvas);
  return {
    show(next, initialChannel = 'RGBA') {
      image = next;
      channel = initialChannel;
      repeats = 1;
      tile.ariaPressed = 'false';
      root.querySelectorAll('[data-channel]').forEach(b=>b.ariaPressed=String(b.dataset.channel===channel));
      fit();
    },
    dispose() { observer.disconnect(); image = null; }
  };
}
