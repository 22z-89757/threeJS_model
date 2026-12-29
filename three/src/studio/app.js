import { $, api, esc, fill, icon, paint, statusText, time, toast } from './ui.js';
import { viewport } from './scene.js';
import { info, materials, tree, inspectMaterial, showReport, showDetails } from './inspector.js';
import { createProject, confirmDelete, showTrash, help } from './forms.js';
import { dock } from './dock.js';
import { texturePanel } from './textures.js';
import { restore } from './texture-data.js';
import { shaderPanel } from './shaders.js';

paint();
let projects = [], id = '', version = '', tab = 'steps', data, model, stage, request = 0;
let selected = -1, folded = false, signature = '';
function list() {
  const q = $('#search').value.toLowerCase();
  const matches = projects.filter(p => (p.id+' '+p.displayName).toLowerCase().includes(q));
  $('#count').textContent = projects.length;
  fill('#list',matches.map(p => `<div class="project-row"><button class="project" data-id="${p.id}" title="${esc(p.displayName)}" aria-current="${p.id===id}">
    <span class="thumb">${p.poster?`<img src="${esc(p.poster)}" alt="">`:icon('Box')}</span>
    <span class="project-title"><strong>${esc(p.displayName)}</strong><small>${p.busy?'构建中':p.failed?'操作失败':esc(statusText[p.status] || '待处理')}</small></span>
    </button>
    <button class="delete-project" data-delete="${p.id}" aria-label="删除项目 ${esc(p.displayName)}"
      title="${p.busy?'构建中，暂时无法删除':'删除项目'}" ${p.busy?'disabled':''}>${icon('Trash2')}</button></div>`).join('') || `<p>${projects.length?'未找到匹配项目':'暂无本地项目'}</p>`);
}
function parts() {
  const scroll = $('#tree').scrollTop;
  tree(model,id,selected,folded);
  $('#tree').scrollTop = scroll;
  materials(model,selected);
}
function select(index) {
  selected = selected === index ? -1 : index;
  if (selected>=0) folded = false;
  stage?.highlight(selected);
  parts();
  if (selected>=0) $('#tree .selected')?.scrollIntoView({ block:'nearest' });
}
function compare(img) {
  $('#compare').hidden = !img;
  $('#compare-btn').ariaPressed = String(!!img);
  if (img) {
    $('#compare img').src = img.url;
    $('#compare span').textContent = img.name;
  }
}
function panel() {
  if (data) dock(data,tab,load,compare);
}
function activity() {
  if (projects.find(p=>p.id===id)?.busy) fill('#activity',icon('LoaderCircle')+'正在构建模型…');
  else if (data) fill('#activity',icon('Clock3')+'更新于 '+esc(time(data.state.updatedAt)));
  else fill('#activity','本地工作区');
}
function empty(message, action = '') {
  $('#stage').classList.add('blank');
  fill('#empty',`${icon('PackageOpen')}<strong>${esc(message)}</strong>${action}`);
}
async function load(next, archive = '') {
  const serial = ++request;
  if (next!==id) tab = 'steps';
  id = next;
  version = archive;
  data = model = null;
  $('#trial').hidden = true;
  selected = -1;
  folded = false;
  stage?.clear();
  compare(null);
  list();
  parts();
  activity();
  fill('#content','');
  fill('#info','');
  $('#shaders').hidden = true;
  $('#shaders').replaceChildren();
  $('#file-name').textContent = '';
  $('#project-name').textContent = id || '本地项目';
  $('#reveal').title = id ? 'output/'+id+'/' : '请先选择项目';
  $('#reveal').disabled = true;
  $('#compare-btn').disabled = true;
  if (!id) {
    empty('创建第一个模型项目','<button class="primary" id="first">新建项目</button>');
    $('#first').onclick = () => createProject(refresh);
    return;
  }
  empty('正在加载模型…');
  try {
    const result = await api('project/'+id+'?version='+encodeURIComponent(archive));
    if (serial!==request) return;
    data = result;
    $('#reveal').disabled = false;
    const { state, files, pictures } = data;
    $('#project-name').textContent = state.displayName || id;
    $('#file-name').textContent = version ? (archive==='legacy'?'迁移前归档':'历史版本') : files.glb ? id+'.glb' : '未生成 GLB';
    info(data);
    shaderPanel(data,null,stage,refresh);
    $('#validation').onclick = () => showReport(data);
    panel();
    activity();
    if (!files.glb) {
      empty('等待模型交付',`<p>在对话中让 Agent 继续制作 ${id}，完成后这里会自动更新。</p>`);
      return;
    }
    stage ??= viewport($('#stage'),select);
    const loaded = await stage.load(files.glb,data.shader?.active ? data.shader : null);
    if (serial!==request || !loaded) return;
    model = loaded;
    shaderPanel(data,model,stage,refresh);
    $('#stage').classList.remove('blank');
    $('#compare-btn').disabled = !pictures.reference.length;
    parts();
  } catch(error) {
    if (serial===request) {
      stage?.clear();
      empty('加载失败',`<p>${esc(error.message)}</p>`);
    }
  }
}
async function refresh(target = id, passive = false) {
  const when = request;
  try {
    const next = await api('projects');
    if (when!==request) return;
    $('#service').classList.remove('offline');
    $('#service').lastChild.textContent='本地运行';
    const s = JSON.stringify(next);
    if (passive && s===signature) return;
    const prev = projects.find(p=>p.id===id);
    projects = next;
    signature = s;
    const current = projects.find(p=>p.id===target);
    if (passive && current && (version || prev?.updatedAt===current.updatedAt)) {
      list(); activity(); return;
    }
    await load(current?.id || projects[0]?.id || '', current && target===id ? version : '');
  } catch(error) {
    $('#service').classList.add('offline');
    $('#service').lastChild.textContent='连接断开';
    if (!passive) toast('无法读取项目 · '+error.message);
  }
}
$('#search').oninput = list;
$('#trash').onclick = ()=>showTrash(refresh);
$('#reveal').onclick = async ()=>{
  const serial = request;
  $('#reveal').disabled = true;
  try { await api('reveal',{ id }); }
  catch (error) { toast(error.message); }
  finally { if (serial===request) $('#reveal').disabled = false; }
};
$('#list').onclick = e=>{
  const remove = e.target.closest('[data-delete]');
  if (remove) {
    const item = projects.find(p=>p.id===remove.dataset.delete);
    if (item && !item.busy) confirmDelete(item,()=>refresh(id,true));
    return;
  }
  const button=e.target.closest('[data-id]');
  if (button) load(button.dataset.id);
};
$('#tree').onclick = e=>{
  const button = e.target.closest('button');
  if (!button || !model) return;
  if (button.id==='root') { folded=!folded; parts(); }
  if (button.dataset.node!=null) select(Number(button.dataset.node));
  if (button.dataset.eye!=null) {
    const mesh = model.meshes[button.dataset.eye];
    mesh.visible=!mesh.visible;
    stage.highlight(selected);
    parts();
  }
};
$('#show-all').onclick = ()=>{
  if (!model) return;
  model.meshes.forEach(m=>m.visible = true);
  select(-1);
};
function updateTrial(item) {
  if (item?.origin==='shader') $('#shader-preview[aria-pressed=false]')?.click();
  const count = model.textures.filter(item=>item.trial).length;
  $('#trial').hidden = count===0;
  $('#trial span').textContent = count+' 张贴图试用中 · 仅预览';
  $('[data-mode="surface"]').click();
  parts();
}
$('#undo-trial').onclick = ()=>{
  model.textures.forEach(restore);
  updateTrial();
};
function openTextures(item) {
  if (!model) return;
  texturePanel(model,{
    item, archive:!!version, changed:updateTrial,
    inspect:i=>inspectMaterial(model,i,openTextures),
    locate:i=>{
      model.meshes[i].visible = true;
      selected = -1;
      select(i);
      $('#stage').scrollIntoView({block:'nearest'});
    }
  });
}
$('#materials').onclick = e=>{
  if (e.target.closest('#texture-manager')) return openTextures();
  const button = e.target.closest('[data-material]');
  if (button) inspectMaterial(model, Number(button.dataset.material),openTextures);
};
$('#angles').onclick = e=>{
  const button = e.target.closest('button');
  if (button) stage?.frame(button.dataset.view);
};
$('#modes').onclick = e=>{
  const button = e.target.closest('button');
  if (!button) return;
  document.querySelectorAll('[data-mode]').forEach(b=>b.ariaPressed=String(b===button));
  stage?.style(button.dataset.mode);
};
$('#grid').onclick = e=>{
  const b = e.currentTarget;
  b.ariaPressed=String(b.ariaPressed!=='true');
  stage?.draw();
};
$('#compare-btn').onclick = ()=>compare($('#compare').hidden && data?.pictures.reference[0]);
$('#compare button').onclick = ()=>compare(null);
$('#focus').onclick = ()=>{
  const active = document.body.classList.toggle('focus');
  fill('#focus',icon(active?'Minimize':'Maximize'));
  $('#focus').title = active?'退出放大 (F)':'放大视口 (F)';
};
$('#reset').onclick = ()=>stage?.frame('angle');
$('#fold').onclick = ()=>$('#dock').classList.toggle('fold');
$('#dock nav').onclick = e=>{
  const button = e.target.closest('[data-tab]');
  if (!button) return;
  tab = button.dataset.tab;
  $('#dock').classList.remove('fold');
  panel();
};
$('#help').onclick = help;
$('#project-name').onclick = () => { if (data) showDetails(data); };
$('#create').onclick = ()=>createProject(refresh);
$('#reload').onclick = async ()=>{
  $('#reload').disabled=true;
  try { await refresh(); } finally { $('#reload').disabled=false; }
};
document.addEventListener('keydown',e=>{
  if (!$('#modal').open && e.key==='Escape' && !$('#light-panel').hidden) {
    $('#light-close').click();
    return;
  }
  if ($('#modal').open || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,select,textarea')) return;
  if (e.key==='/') { e.preventDefault(); $('#search').focus(); }
  if (e.key.toLowerCase()==='f' && model) $('#focus').click();
  if (e.key.toLowerCase()==='r' && model) $('#reset').click();
  if (e.key==='Escape') {
    if (!$('#compare').hidden) compare(null);
    else if (document.body.classList.contains('focus')) $('#focus').click();
    else select(-1);
  }
});
refresh();
setInterval(()=>{ if (!document.hidden && !$('#modal').open) refresh(id,true); },5000);
