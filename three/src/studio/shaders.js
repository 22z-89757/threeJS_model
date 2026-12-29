import { $, api, close, esc, fill, icon, modal, toast } from './ui.js';
import './shaders.css';

export function shaderFields(enabled=false,target='') {
  return `<label class="shader-opt"><input type="checkbox" id="use-shader" ${enabled?'checked':''}>
    使用自定义 Shader</label>
    <div id="shader-platform" ${enabled?'':'hidden'}>
      <label>目标平台<input name="target" maxlength="48" value="${esc(target)}"
        autocomplete="off" placeholder="填写引擎和渲染管线，如 unity-urp"></label>
      <button type="button" id="web-only">仅网页 · Three.js</button>
      <p>只为网页预览和所填平台准备目录。保存后请让 Agent 制作并交付效果。</p>
    </div>`;
}

export function bindShaderFields() {
  const box = $('#use-shader'), input = $('#shader-platform input');
  function sync() {
    input.required = box.checked;
    input.disabled = $('#shader-platform').hidden = !box.checked;
  }
  sync();
  box.onchange = ()=>{ sync(); if (box.checked) input.focus(); };
  $('#web-only').onclick = ()=>{ input.value='threejs'; input.focus(); };
}

function settings(state,reload) {
  const current = state.shader;
  modal('Shader 设置',`<form>
    ${shaderFields(true,current?.target)}
    <p>停用会恢复基础材质，保留已有源码。下次交付时更新项目成品，已导出的文件会保留。</p>
    <p class="error" role="alert"></p>
    <div class="buttons"><button type="button" data-close>取消</button>
    <button class="primary" type="submit">保存设置</button></div></form>`);
  bindShaderFields();
  $('#shader-platform input').focus();
  $('#modal form').onsubmit = async e=>{
    e.preventDefault();
    const form = e.currentTarget;
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    try {
      const {shader} = await api('shader',{ id:state.id,updatedAt:state.updatedAt,
        enabled:$('#use-shader').checked,target:form.elements.target.value });
      close();
      await reload(state.id);
      toast(shader.enabled ? '目标平台已保存 · '+shader.target : '已停用 Shader，源码保留');
    } catch(error) { form.querySelector('.error').textContent=error.message; }
    finally { button.disabled=false; }
  };
}

function showFiles(shader) {
  const {files,target}=shader;
  const groups = new Map();
  for (const [i,file] of files.entries()) {
    const dir = file.path.slice(0,file.path.lastIndexOf('/'));
    if (!groups.has(dir)) groups.set(dir,[]);
    groups.get(dir).push(i);
  }
  modal('Shader 文件 · '+target,`<div class="shader-files">
    <div class="shader-list">${[...groups].map(([dir,items])=>`<small>${esc(dir)}/</small>${items.map(i=>
      `<button data-shader-file="${i}">${esc(files[i].path.split('/').pop())}</button>`).join('')}`).join('')}</div>
    <div class="shader-source">
      <div><strong></strong><a class="secondary" download>${icon('Download')}下载文件</a></div>
      <pre tabindex="0"></pre><img alt="Shader 纹理" hidden>
    </div></div><p class="shader-note">这些文件与 GLB 分开交付。网页运行 Three.js 版本，目标引擎的效果需在对应平台验证。</p>`,true);
  const panel = $('.shader-source'), pre = panel.querySelector('pre'), image = panel.querySelector('img');
  let current;
  async function select(i) {
    const {path,url} = files[i];
    current = i;
    document.querySelectorAll('[data-shader-file]').forEach(b=>b.ariaPressed=String(Number(b.dataset.shaderFile)===i));
    panel.querySelector('strong').textContent=path;
    const link=panel.querySelector('a');
    link.href=url;
    link.download=path.split('/').pop();
    pre.hidden=path.startsWith('textures/');
    image.hidden=!pre.hidden;
    if (pre.hidden) { image.src=url; return; }
    pre.textContent='读取中…';
    try {
      const res=await fetch(url);
      if (!res.ok) throw Error('无法读取文件');
      const code=await res.text();
      if (current===i) pre.textContent=code;
    } catch(error) { if (current===i) pre.textContent=error.message; }
  }
  $('.shader-list').onclick=e=>{
    const b=e.target.closest('button');
    if (b) select(Number(b.dataset.shaderFile));
  };
  select(files.findIndex(f=>f.path==='shaders/threejs/'+shader.effects[0].fragment));
}

export function shaderPanel(data,model,stage,reload) {
  const {state,version,shader} = data, live = model?.shader;
  const config = version ? {enabled:!!shader,target:shader?.target} : state.shader;
  const error = data.shaderError || model?.shaderError;
  const panel = $('#shaders');
  panel.hidden = !!version && !shader && !error;
  if (panel.hidden) return;
  const enabled = !!config?.enabled;
  const pending = enabled && !error && (!shader || shader.target!==config.target);
  fill(panel,`<h2>${icon('CodeXml')}Shader
    ${enabled?`<small title="目标平台">${esc(config.target)}</small>`:''}
    <span class="spacer"></span>
    ${version?'<small>历史</small>':`<button id="shader-settings" title="Shader 设置">${icon(enabled?'Settings2':'Plus')}${enabled?'设置':'启用'}</button>`}</h2>
    ${error?`<p class="error">${esc(error)} · 已显示基础材质</p>`:''}
    ${pending?'<p>已保存目标平台。请让 Agent 为当前项目制作并交付 Shader。</p>':''}
    ${live?`<div class="shader-preview">
      <button id="shader-preview" aria-pressed="true"><span></span>效果预览</button>
      <button id="shader-reset" title="还原预览参数">${icon('RotateCcw')}重置</button></div>
      <div id="shader-controls"></div>`:''}
    ${shader?`<button id="shader-files">${icon('FolderOpen')}${!enabled||pending?'上次交付文件':'Shader 文件'} <small>${shader.files.length}</small><span class="spacer"></span>${icon('ChevronRight')}</button>`:''}`);
  if (!version) $('#shader-settings').onclick = ()=>settings(state,reload);
  if (shader) $('#shader-files').onclick=()=>showFiles(shader);
  if (!live) return;
  const preview = $('#shader-preview'), controls = $('#shader-controls');
  const surface = ()=>$('[data-mode="surface"]').click();
  preview.onclick=()=>{
    const active=preview.ariaPressed!=='true';
    preview.ariaPressed=String(active);
    controls.hidden = !active;
    $('#shader-reset').disabled = !active;
    surface();
    stage.previewShader(active);
  };
  const resets=[], values = [];
  let save;
  for (const [i,effect] of shader.effects.entries()) {
    const group = document.createElement('div');
    fill(group,`<strong>${esc(effect.name)}</strong><small>${esc(effect.meshes.join(' · '))}</small>`);
    controls.append(group);
    for (const [name,spec] of Object.entries(effect.parameters || {})) {
      const label = document.createElement('label');
      fill(label,`<span>${esc(spec.label || name)}</span><output></output>
        <input type="range" min="${spec.min}" max="${spec.max}" step="any" aria-label="${esc(spec.label||name)}">`);
      const slider = label.querySelector('input');
      function set(v) {
        slider.value=v;
        live.parameters[i][name].value=v;
        label.querySelector('output').value=Number(v.toPrecision(4));
      }
      set(spec.value);
      slider.oninput=()=>{
        set(slider.valueAsNumber);
        if (save) save.disabled=false;
        surface();
      };
      values.push(()=>({name:effect.name,key:name,value:live.parameters[i][name].value}));
      resets.push(()=>set(spec.value));
      group.append(label);
    }
  }
  $('#shader-reset').hidden=!resets.length;
  $('#shader-reset').onclick=()=>{
    resets.forEach(reset=>reset());
    if (save) save.disabled=true;
    surface();
  };
  if (resets.length && !version) {
    controls.insertAdjacentHTML('beforeend',`<div class="shader-save"><small>${shader.pending?'已保存 · 待交付':'试调仅预览'}</small>
      <button id="shader-save" disabled>保存参数</button></div>`);
    save=$('#shader-save');
    save.onclick=async()=>{
      save.disabled=true;
      try {
        await api('shader',{id:state.id,updatedAt:state.updatedAt,enabled:true,values:values.map(get=>get())});
        if ($('#shader-save')===save) await reload(state.id);
        toast('已保存到项目，重新交付后可导出新参数');
      } catch (error) { toast(error.message); save.disabled=false; }
    };
  }
  if (resets.length && version) controls.insertAdjacentHTML('beforeend','<small>历史版本仅可试调</small>');
}
