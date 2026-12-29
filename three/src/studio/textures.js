import { $, bytes, close, esc, fill, icon, modal } from './ui.js';
import { downloadOriginal, restore, tryImage } from './texture-data.js';
import { textureView } from './texture-view.js';
import './textures.css';

const unique = values => [...new Set(values)];
const materialName = link => link.material.name || '材质 '+(link.index+1);
const labels = item => unique(item.links.map(link=>link.label));
const imageOf = item => item.trial?.image || item.image;
const dimensions = image => image.width + ' × ' + image.height;
const property = (name,value) => `<div class="row"><span>${name}</span><strong>${esc(value)}</strong></div>`;

export function texturePanel(model, options) {
  const groups = {
    glb:model.textures.filter(item=>item.origin==='glb'),
    shader:model.textures.filter(item=>item.origin==='shader')
  };
  if (!model.textures.length) {
    modal('贴图管理',`<div class="tx-empty">${icon('FileImage')}<h3>当前模型没有贴图</h3>
      <p>模型可以只使用材质参数和顶点色。交付贴图后，图片会出现在这里。</p></div>`);
    return;
  }
  modal('贴图管理',`<div id="tx">
    <section class="tx-library">
      <div class="tx-tabs" role="tablist" aria-label="贴图来源">
        <button role="tab" id="tx-glb" data-source="glb" aria-controls="tx-list" ${groups.glb.length?'':'disabled'}>GLB 内嵌 <small>${groups.glb.length}</small></button>
        ${groups.shader.length?`<button role="tab" id="tx-shader" data-source="shader" aria-controls="tx-list">Shader <small>${groups.shader.length}</small></button>`:''}
      </div>
      <label class="search">${icon('Search')}<input type="search" placeholder="搜索名称、用途或材质" aria-label="搜索贴图或材质"></label>
      <select aria-label="筛选贴图用途"></select>
      <div class="tx-list" id="tx-list" role="tabpanel"></div>
    </section>
    <section class="tx-preview">
      <div class="tx-top">
        <div class="tx-channels">${['RGBA','R','G','B','A'].map(c=>`<button data-channel="${c}">${c}</button>`).join('')}</div>
        <button class="tx-tile" title="2 × 2 平铺检查">${icon('Grid2X2')}平铺</button>
      </div>
      <div class="tx-board"><canvas class="tx-canvas" aria-label="贴图预览"></canvas></div>
      <div class="tx-bar">
        <button class="tx-out" title="缩小">${icon('ZoomOut')}</button><span class="tx-scale"></span>
        <button class="tx-in" title="放大">${icon('ZoomIn')}</button>
        <span class="spacer"></span><button class="tx-real">1:1</button>
        <button class="tx-fit" title="适应窗口">${icon('Scan')}适应</button>
      </div>
      <div class="tx-coords"></div>
    </section>
    <section class="tx-details"></section>
    <div class="tx-none" hidden>没有匹配的贴图</div>
  </div>`,true);
  const root = $('#tx'), dialog = $('#modal'), library = root.querySelector('.tx-list');
  const details = root.querySelector('.tx-details'), preview = root.querySelector('.tx-preview');
  const search = root.querySelector('input'), filter = root.querySelector('select');
  const view = textureView(root);
  const tabs = [...root.querySelectorAll('[role=tab]')];
  const chosen = { glb:groups.glb[0], shader:groups.shader[0] };
  let items, current = options.item || model.textures[0];
  function switchTab(source) {
    chosen[current.origin] = current;
    items = groups[source];
    current = chosen[source];
    for (const tab of tabs) {
      const active = tab.dataset.source===source;
      tab.ariaSelected = String(active);
      tab.tabIndex = active ? 0 : -1;
    }
    library.setAttribute('aria-labelledby','tx-'+source);
    search.value = '';
    filter.replaceChildren(new Option('全部用途',''),...unique(items.flatMap(labels)).map(role=>new Option(role,role)));
    list();
    library.querySelector('[aria-pressed=true]')?.scrollIntoView({ block:'nearest' });
  }
  for (const tab of tabs) {
    tab.onclick = ()=>switchTab(tab.dataset.source);
    tab.onkeydown = e=>{
      if (!['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) return;
      e.preventDefault();
      const next = e.key==='Home' ? tabs[0] : e.key==='End' ? tabs.at(-1) : tabs.find(t=>t!==tab);
      if (next && !next.disabled) { next.focus(); next.click(); }
    };
  }
  function cleanup() {
    view.dispose();
    dialog.removeEventListener('close',cleanup);
    root.remove();
  }
  dialog.addEventListener('close',cleanup);
  function list() {
    const query = search.value.trim().toLowerCase();
    const result = items.filter(item=>
      (!filter.value || labels(item).includes(filter.value)) &&
      [item.name,item.trial?.name,...labels(item),...item.links.map(materialName),...item.effects.keys(),
        ...[...item.effects.values()].flatMap(keys=>[...keys])].some(name=>name?.toLowerCase().includes(query)));
    fill(library,result.map(item=>`<button class="tx-item" data-tex="${items.indexOf(item)}">
      <canvas width="96" height="96"></canvas>
      <span><strong title="${esc(item.name)}">${esc(item.name)}</strong>
        <small title="${esc(labels(item).join('、'))}">${esc(labels(item).join('、'))}</small>
        <small>${dimensions(imageOf(item))}${item.trial?' · 试用':''}</small>
        ${item.origin==='glb' && item.effects.size?'<small class="tx-ref">Shader 引用</small>':''}</span>
    </button>`).join(''));
    library.querySelectorAll('canvas').forEach((canvas,i)=>{
      const image = imageOf(result[i]);
      const factor = 96/Math.max(image.width,image.height);
      const w = image.width*factor, h = image.height*factor;
      canvas.getContext('2d').drawImage(image,(96-w)/2,(96-h)/2,w,h);
    });
    preview.hidden = details.hidden = !result.length;
    root.querySelector('.tx-none').hidden = !!result.length;
    if (result.length) show(result.includes(current)?current:result[0]);
  }
  function show(item) {
    current = item;
    library.querySelectorAll('button').forEach(b=>b.ariaPressed=String(items[b.dataset.tex]===item));
    const image = imageOf(item);
    const spaces = unique(item.links.map(({texture})=>texture.colorSpace==='srgb'?'sRGB':texture.colorSpace || '非颜色数据'));
    const used = unique(item.links.map(link=>link.index));
    fill(details,`<div class="tx-meta">
        <span class="tx-tag">${item.origin==='glb'?'GLB 内嵌':'Shader 外置'}</span>
        ${item.trial?'<span class="tx-tag">临时试用</span>':''}
        <h3>${esc(item.trial?.name || item.name)}</h3>
        ${property('分辨率',dimensions(image))}
        ${property('格式',item.trial?.format || item.ext?.toUpperCase() || '图像')}
        ${item.trial || item.size ? property('文件大小',bytes(item.trial?.size || item.size)):''}
        ${property('色彩空间',spaces.join(' / '))}
        ${item.origin==='glb'?property('UV 通道',unique(item.links.map(link=>'UV'+link.texture.channel)).join(' / ')):''}
      </div>
      <div class="tx-links">
        ${item.effects.size?`<h2>Shader 引用 <small>${item.effects.size}</small></h2>
          ${[...item.effects].map(([name,keys])=>`<div class="tx-effect">${icon('CodeXml')}<span>${esc(name)}<small>${esc([...keys].join(' · '))}</small></span></div>`).join('')}`:''}
        <h2>关联材质 <small>${used.length}</small></h2>
        ${used.map(i=>`<button data-mat="${i}">${icon('Palette')}<span>${esc(model.materials[i].name || '材质 '+(i+1))}
          <small>${esc(item.links.filter(link=>link.index===i).map(link=>link.label).join('、'))}</small></span>${icon('ChevronRight')}</button>`).join('')}
        <h2>关联网格 <small>${item.meshes.size}</small></h2>
        ${[...item.meshes].map(i=>`<button data-locate="${i}" title="在模型中定位">${icon('Box')}<span>${esc(model.meshes[i].name || '网格 '+(i+1))}</span>${icon('Scan')}</button>`).join('')}
      </div>
      <div class="tx-actions">
        <p class="error" role="alert"></p>
        ${options.archive ? '' : `<small>试换仅影响本次预览，导出保留原图。</small>
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden>
          <button class="secondary tx-swap">${icon('ImagePlus')}试换本地贴图</button>
          ${item.trial ? `<button class="secondary tx-restore">${icon('RotateCcw')}还原原图</button>` : ''}`}
        <button class="primary tx-save">${icon('Download')}下载原图</button>
      </div>`);
    // A non-metallic material can still have a packed metallic/roughness
    // image. Show its meaningful channel first, keeping RGBA available.
    const roughness = item.origin==='glb' && item.links.some(link=>link.key==='roughnessMap') &&
      item.links.every(({key,material})=>key==='roughnessMap' || (key==='metalnessMap' && material.metalness===0));
    view.show(image,roughness ? 'G' : 'RGBA');
    details.scrollTop = 0;
    const file = details.querySelector('input');
    if (file) {
      details.querySelector('.tx-swap').onclick = ()=>file.click();
      file.onchange = async ()=>{
        const picked = file.files[0];
        if (!picked) return;
        try {
          if (!['image/png','image/jpeg','image/webp'].includes(picked.type)) throw Error();
          const next = await createImageBitmap(picked,{colorSpaceConversion:'none',premultiplyAlpha:'none'});
          if (!file.isConnected || !dialog.open) { next.close(); return; }
          tryImage(item,next,picked.name);
          Object.assign(item.trial,{ size:picked.size,format:picked.type.split('/')[1].toUpperCase() });
          close();
          options.changed(item);
        } catch {
          file.value = '';
          details.querySelector('.error').textContent = '无法读取图片，请使用 PNG、JPG 或 WebP。';
        }
      };
    }
    details.querySelector('.tx-save').onclick = async ()=>{
      try { await downloadOriginal(item); }
      catch { details.querySelector('.error').textContent = '原图下载失败。'; }
    };
    if (item.trial) details.querySelector('.tx-restore').onclick = ()=>{
      restore(item);
      options.changed();
      list();
    };
  }
  search.oninput = filter.onchange = list;
  library.onclick = e=>{
    const button = e.target.closest('[data-tex]');
    if (button) show(items[button.dataset.tex]);
  };
  details.onclick = e=>{
    const b = e.target.closest('button');
    if (b?.dataset.mat != null) {
      cleanup();
      options.inspect(Number(b.dataset.mat));
    } else if (b?.dataset.locate != null) {
      close();
      options.locate(Number(b.dataset.locate));
    }
  };
  switchTab(current.origin);
}
