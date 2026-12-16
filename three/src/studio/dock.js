import { $, bytes, close, esc, fill, icon, modal, names, labels, time } from './ui.js';
import { passed, showReport } from './inspector.js';

const thumb = img => `<img src="${esc(img.url)}" alt="${esc(img.name)}">`;
export function dock(d, tab, load, compare) {
  document.querySelectorAll('[data-tab]').forEach(b=>b.ariaPressed=String(b.dataset.tab===tab));
  const el = $('#content');
  const { pictures, history, version, files, report } = d;
  function gallery(key, index = 0) {
    const group = pictures[key];
    const img = group[index];
    modal(labels[key] + ' · ' + names(img), `<div class="photo"><img src="${esc(img.url)}" alt="${esc(img.name)}"></div>
      <div class="gallery-toolbar">
      <button id="prev" title="上一张" ${group.length===1?'disabled':''}>${icon('ArrowLeft')}</button>
      ${index+1} / ${group.length}
      <button id="next" title="下一张" ${group.length===1?'disabled':''}>${icon('ArrowRight')}</button>
      <div class="spacer"></div><a href="${esc(img.url)}" download class="secondary">${icon('Download')}原图</a>
      ${files.glb ? `<button class="primary" id="side-by-side">${icon('Columns2')}与模型对比</button>`:''}</div>`,true);
    $('#prev').onclick = () => gallery(key,(index+group.length-1)%group.length);
    $('#next').onclick = () => gallery(key,(index+1)%group.length);
    if ($('#side-by-side')) $('#side-by-side').onclick = () => { close(); compare(img); };
  }
  if (tab === 'steps') {
    fill(el, `<div class="steps">`+ Object.entries(labels).map(([key,label], i)=>{
      const group = pictures[key], image = group.find(img=>img.name==='angle.png'||img.name===key+'.png') || group[0];
      return `<button class="step" data-step="${key}" data-index="${group.indexOf(image)}" ${!image?'disabled':''}>
        <span class="thumb">${image ? thumb(image) : icon('CircleDashed')}</span>
        <span class="caption"><small>0${i+1}</small>${label}<span class="spacer"></span>${image?icon('Check'):''}</span></button>`;
    }).join('') + '</div>');
  } else if (tab === 'reference') {
    fill(el,pictures.reference.length ? `<div class="references">` + pictures.reference.map((img,i)=>
      `<button class="step" data-step="reference" data-index="${i}"><span class="thumb">${thumb(img)}</span>
      <span class="caption">${esc(img.name)}</span></button>`).join('')+'</div>' : '<p>暂无参考图。请将本地图片放入项目的 assets/reference/ 文件夹，随后刷新。</p>');
  } else if (tab === 'history') {
    const versions = [{ key:'', time:d.state.updatedAt }, ...history];
    fill(el,versions.map(({key,time:t,bytes:n})=>
      `<button class="history" aria-pressed="${key===version}" data-version="${key}">${icon('Archive')}
      <strong>${key==='legacy'?'迁移前归档':key?key.split('-')[1]:'当前版本'}</strong><span>${time(t)}</span>
      <span class="spacer"></span>${n?bytes(n):''}${key===version?icon('Check'):icon('ChevronRight')}</button>`).join(''));
  } else {
    fill(el,`<div class="report">
      <strong class="${passed(d)?'good':'bad'}">${icon('ShieldCheck')}${passed(d)?'验证通过':report?'验证异常':'未验证'}</strong>
      <span>错误　${esc(report?.gltf?.numErrors ?? '—')}</span><span>警告　${esc(report?.gltf?.numWarnings ?? '—')}</span>
      <span>重复构建　${report?.deterministic?'通过':'未确认'}</span><button class="secondary">完整报告</button></div>
      <p class="hash">SHA-256　${esc(d.hash||'—')}</p>`);
  }
  el.onclick = e=>{
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.step) gallery(b.dataset.step, Number(b.dataset.index));
    else if ('version' in b.dataset) load(d.state.id,b.dataset.version);
    else showReport(d);
  };
}
