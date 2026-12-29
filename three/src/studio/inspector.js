import { $, bytes, esc, fill, icon, modal, statusText, time } from './ui.js';

export const passed = d => !!(!d.shaderError && d.manifest?.shader?.sha256===d.report?.shaderSha256 &&
  d.hash && d.report?.status === 'passed' && d.hash === d.report.sha256 &&
  d.hash === d.manifest?.sha256);
const integer = n => n == null ? '—' : n.toLocaleString('en-US');
const row = (name, value) => `<div class="row"><span>${name}</span><strong>${value}</strong></div>`;
export function info(d) {
  const { state, manifest: m, version, hash, report } = d;
  const status = version ? '历史版本' : state.lastError ? '操作失败' : statusText[state.status];
  const ok = passed(d);
  const dimensions = ['X','Y','Z'].map((axis,i)=>`<div><b>${axis}</b>${m ? Number((m.dimensions[i]*100).toPrecision(4)) : '—'}</div>`).join('');
  fill('#info',`<h2><button id="details" title="查看项目详情">${icon('Info')}模型信息</button><span class="spacer"></span><span class="badge ${ok?'good':''}">${esc(status)}</span></h2>
    <div class="row measure"><span>尺寸</span><span>cm</span></div><div class="dimensions">${dimensions}</div>
    ${row('网格数',integer(m?.meshes))}${row('顶点数',integer(m?.vertices))}${row('三角面数',integer(m?.triangles))}
    ${row('文件大小',bytes(m?.bytes))}
    <button class="validation ${ok?'good':hash&&report?'bad':''}" id="validation">${icon(ok?'ShieldCheck':report?'CircleAlert':'CircleDashed')}
    ${ok?'验证通过':report?'验证异常':'等待验证'}<span class="spacer"></span>${icon('ChevronRight')}</button>
    ${!version && state.lastError ? `<p class="error">${esc(state.lastError.message)}</p>`:''}
    ${!m && state.brief ? `<p>${esc(state.brief)}</p>`:''}`);
  $('#details').onclick = () => showDetails(d);
}

export function showDetails({state,files,version,manifest}) {
  modal('项目详情',`<h3>${esc(state.displayName || state.id)}</h3>
    <code>models/${esc(state.id)}/src/index.js</code>
    ${row('建模模式',state.mode==='reference'?'参考图模式':'快速模式')}
    ${row('当前查看',version==='legacy'?'迁移前归档':esc(version || '当前版本'))}
    ${row('最后操作',esc(state.lastCommand || 'create'))}
    ${row('项目更新时间',esc(time(state.updatedAt)))}
    ${row('随机种子',esc(manifest?.parameters?.seed ?? '—'))}
    ${state.brief ? `<h3>建模需求</h3><p>${esc(state.brief)}</p>` : ''}
    ${files.html ? `<div class="buttons"><a class="secondary" href="${files.html}" download="preview.html">${icon('Download')}下载离线预览</a></div>` : ''}`);
}

const textures = (model, m) => model.textures.filter(item=>item.links.some(link=>link.material===m));
function color(m) { return '#' + (m.color?.getHexString() || '888888'); }
function ball(m) {
  const metal = m.metalness > .65;
  return `<span class="ball ${metal?'metal':''}" style="--base:${color(m)};--shine:${.65 - (m.roughness||0)*.65}"></span>`;
}
export function materials(model, index) {
  const mats = model?.materials || [];
  const selected = [model?.originals[index]].flat();
  fill('#materials',`<h2>${icon('Palette')}材质 <small>${mats.length}</small>
      <button id="texture-manager" ${!model?'disabled':''}>${icon('FileImage')}贴图管理 <span>${model?.textures.length || 0}</span></button></h2>` +
    (mats.map((m,i)=>`<button class="mat ${selected.includes(m)?'selected':''}" data-material="${i}">
      ${ball(m)}<span><strong>${esc(m.name || '材质 '+(i+1))}</strong><small>${color(m).toUpperCase()}${textures(model,m).length?' · '+textures(model,m).length+' 张贴图':''}</small></span>
      ${icon('ChevronRight')}</button>`).join('') || '<p>加载模型后显示材质</p>'));
}
export function inspectMaterial(model, i, openTextures) {
  const m = model.materials[i];
  const maps = textures(model,m);
  const used = model.meshes.filter((_,j)=>[model.originals[j]].flat().includes(m));
  modal('材质检查',`<div class="material-title">${ball(m)}<div><strong>${esc(m.name||'材质')}</strong><p>${esc(m.type)}</p></div></div>
    ${row('基础颜色',color(m).toUpperCase())}
    ${row('金属度',m.metalness?.toFixed(3) ?? '—') }${row('粗糙度',m.roughness?.toFixed(3) ?? '—')}
    ${row('不透明度',m.opacity.toFixed(3))}
    <h3>使用网格 · ${used.length}</h3><p>${used.map(mesh=>esc(mesh.name)).join('、')}</p>
    <h3>贴图 · ${maps.length}</h3><div class="textures"></div>`);
  for (const item of maps) {
    const image = item.trial?.image || item.image;
    const label = item.links.filter(link=>link.material===m).map(link=>link.label).join('、');
    const tile = document.createElement('button');
    fill(tile,`<canvas></canvas><span>${esc(label)} · ${esc(item.name)}<small>${item.origin==='shader'?'Shader 外置':'GLB 内嵌'} · ${image.width} × ${image.height} · 打开贴图管理</small></span>${icon('ChevronRight')}`);
    const canvas = tile.querySelector('canvas');
    const ratio = Math.min(1,160/Math.max(image.width,image.height));
    canvas.width = Math.max(1,Math.round(image.width*ratio));
    canvas.height = Math.max(1,Math.round(image.height*ratio));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    tile.onclick = () => openTextures(item);
    $('.textures').append(tile);
  }
}
export function tree(model, id, index, folded) {
  const list = model?.meshes || [];
  fill('#tree',list.length ? `<button id="root" aria-expanded="${!folded}">${icon(folded?'ChevronRight':'ChevronDown')}${icon('Box')}<strong>${esc(id)}</strong></button>
    <div class="nodes" ${folded?'hidden':''}>${list.map((mesh,i)=>`<div class="node ${i===index?'selected':''} ${mesh.visible?'':'dim'}">
      <button data-node="${i}">${icon('Shapes')}<span>${esc(mesh.name || '网格 '+(i+1))}</span></button>
      <button data-eye="${i}" title="${mesh.visible?'隐藏':'显示'}网格">${icon(mesh.visible?'Eye':'EyeOff')}</button>
    </div>`).join('')}</div>` : '<p>暂无网格</p>');
}
export function showReport(d) {
  const { report: r, hash, manifest, files } = d;
  const ok = passed(d);
  modal('验证报告',`<h3 class="${ok?'good':'bad'}">${ok?'验证通过':r?'验证异常':'暂无报告'}</h3>
    ${r?.message ? `<p class="error">${esc(r.message)}</p>` : ''}
    ${d.shaderError ? `<p class="error">${esc(d.shaderError)}</p>` : ''}
    ${manifest?.shader ? row('Shader 文件校验',!d.shaderError && manifest.shader.sha256===r?.shaderSha256?'通过':'未确认') : ''}
    ${row('glTF 错误 / 警告',r?.gltf ? integer(r.gltf.numErrors)+' / '+integer(r.gltf.numWarnings) : '—')}
    ${row('回读网格数',integer(r?.readback?.meshes))}
    ${row('最大位置偏差',integer(r?.comparison?.maxPositionDifference))}
    ${row('最大法线偏差',integer(r?.comparison?.maxNormalDifference))}
    ${row('可重复构建',r?.deterministic?'通过':'未确认')}
    ${row('磁盘、清单与报告',hash && hash===manifest?.sha256 && hash===r?.sha256 ? 'SHA-256 一致':'未确认')}
    <p class="hash">${esc(hash)}</p>
    <div class="buttons">${files.manifest ? `<a class="secondary" href="${files.manifest}" download>下载清单</a>`:''}
      ${files.report ? `<a class="secondary" href="${files.report}" download>下载报告</a>`:''}</div>`);
}
