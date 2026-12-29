import { $, api, close, esc, fill, icon, modal, time, toast } from './ui.js';
import { shaderFields, bindShaderFields } from './shaders.js';

function submit(fn) {
  const form = $('#modal form');
  form.onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    try { await fn(data); }
    catch(error) { form.querySelector('.error').textContent = error.message; }
    finally { button.disabled = false; }
  };
}
export function createProject(reload) {
  modal('新建项目',`<form>
    <label>模型 ID<input name="id" required maxlength="64" pattern="[a-z][a-z0-9]*(\x2d[a-z0-9]+)*" placeholder="ceramic-vase" autocomplete="off"></label>
    <p>用小写字母开头，支持数字和单个连字符。ID 将作为本地目录名。</p>
    <label>项目名称<input name="displayName" maxlength="64" placeholder="可选，默认使用模型 ID"></label>
    <label>建模模式<select name="mode"><option value="quick">快速模式</option><option value="reference">参考图模式</option></select></label>
    <label>建模需求<textarea name="brief" maxlength="1000" rows="3" placeholder="记录造型、尺寸和用途，供后续建模使用"></textarea></label>
    ${shaderFields()}
    <p>创建本地目录和示例方块源码。请在对话中让 Agent 按项目 ID 继续建模。</p>
    <div class="error"></div><div class="buttons"><button type="button" data-close>取消</button><button type="submit" class="primary">创建项目</button></div>
    </form>`);
  $('#modal input').focus();
  bindShaderFields();
  submit(async data=>{
    await api('create',data);
    close();
    $('#search').value='';
    await reload(data.id);
    toast('已创建项目 ' + data.id);
  });
}

export function confirmDelete(item, reload) {
  const {id, displayName, updatedAt} = item;
  modal('删除项目',`<form class="delete-confirm">
    <h3>${esc(displayName)}</h3><code>models/${esc(id)}/</code>
    <p>项目源码、源资源、成品和历史版本将移入本地回收站，可从项目库恢复。已导出到 <code>output/${esc(id)}/</code> 的素材会保留。</p>
    <p class="error" role="alert"></p>
    <div class="buttons"><button type="button" data-close>取消</button>
      <button type="submit" class="primary danger">${icon('Trash2')}移入回收站</button></div>
  </form>`);
  $('.delete-confirm [data-close]').focus();
  submit(async ()=>{
    await api('delete',{id, updatedAt});
    close();
    await reload();
    toast('已将「'+displayName+'」移入回收站');
  });
}

export async function showTrash(reload) {
  modal('项目回收站',`<div id="trash-list"><p>正在读取…</p></div>
    <p class="error" role="alert"></p>
    <div class="buttons"><button id="empty-trash" class="secondary bad" disabled>${icon('Trash2')}清空回收站</button></div>`);
  const list = $('#trash-list'), error = list.nextElementSibling, clear = $('#empty-trash');
  try {
    const entries = await api('trash');
    if (!list.isConnected) return;
    fill(list,entries.map((item,i)=>`<div class="trash-entry">
      <div><strong>${esc(item.displayName)}</strong><small>${esc(item.id)}</small>
      <small>删除于 ${esc(time(item.deletedAt))}</small></div>
      <button class="secondary" data-restore="${i}" aria-label="恢复项目 ${esc(item.displayName)}">${icon('RotateCcw')}恢复</button>
    </div>`).join('') || '<p>回收站为空</p>');
    clear.disabled = !entries.length;
    clear.onclick = ()=>confirmEmptyTrash(entries,reload);
    list.onclick = async e=>{
      const button = e.target.closest('[data-restore]');
      if (!button || list.ariaBusy==='true') return;
      const { id, key, displayName } = entries[button.dataset.restore];
      list.ariaBusy = 'true';
      clear.disabled = true;
      button.disabled = true;
      try {
        await api('restore',{id,key});
        if (list.isConnected) close();
        $('#search').value='';
        await reload(id);
        toast('已恢复「'+displayName+'」');
      } catch (err) {
        error.textContent = err.message;
        list.ariaBusy = 'false';
        clear.disabled = false;
        button.disabled = false;
      }
    };
  } catch (err) { list.textContent = err.message; }
}

function confirmEmptyTrash(entries,reload) {
  modal('清空回收站？',`<p>以下 ${entries.length} 个项目的源码、源资源、成品和所有历史版本将被永久删除，<strong class="bad">此操作无法撤销。</strong>根目录 output/ 中已导出的素材会保留。</p>
    <div class="trash-summary">${entries.map(item=>`<div class="trash-entry">
      <div><strong>${esc(item.displayName)}</strong><small>${esc(item.id)} · ${esc(time(item.deletedAt))}</small></div>
    </div>`).join('')}</div>
    <div class="buttons"><button id="cancel-empty">取消</button>
      <button class="primary danger" id="confirm-empty">${icon('Trash2')}确认清空</button></div>`);
  const cancel = $('#cancel-empty'), confirm = $('#confirm-empty');
  cancel.focus();
  cancel.onclick = ()=>showTrash(reload);
  confirm.onclick = async ()=>{
    cancel.disabled = confirm.disabled = true;
    try {
      const { removed } = await api('empty-trash',{ keys:entries.map(item=>item.key) });
      if (confirm.isConnected) close();
      toast('已清空回收站，共删除 '+removed+' 个项目');
    } catch (err) {
      if (!confirm.isConnected || !$('#modal').open) return toast(err.message);
      await showTrash(reload);
      const error = $('#trash-list + .error');
      if (error) error.textContent = err.message;
    }
  };
}

export function help() {
  modal('工作台操作',`<h3>查看模型</h3><p>左键旋转，右键平移，滚轮缩放。点选模型或层级中的网格可查看边界，点击眼睛控制可见性。切换显示方式和隐藏零件只影响预览。</p>
    <h3>旋转光源</h3><p>点击视口右上角的「光照」，在视口内左右拖动改变主光源方向，上下拖动调节仰角。可调强度、自动旋转或重置。按 Esc 退出调节，保留当前光照。面板关闭时也可按住 Shift 拖动光源。光照仅用于工作台预览。</p>
    <h3>贴图管理</h3><p>「GLB 内嵌」收录基础材质贴图，复用的图片标注「Shader 引用」。「Shader」只在有外置贴图时显示。两页均可切换通道、平铺检查、定位网格或下载原图。试换只影响当前预览，点「还原全部」或刷新即可恢复。</p>
    <h3>Shader 管理</h3><p>需要自定义效果时启用并填写目标平台，再让 Agent 制作并交付。可切换效果、试调参数、查看和下载文件。单独导出 GLB 只包含基础材质。</p>
    <h3>检查与对比</h3><p>点击材质检查参数和贴图。点击制作流程中的图片可翻阅阶段图，再选择与模型并排对比。历史版本只读。</p>
    <h3>创建与导出</h3><p>把项目 ID 和需求发给 AI。制作完成后，AI 会询问是否导出。也可以随时指定版本和素材，例如「只导出 GLB」或「导出模型、贴图、Shader 和使用说明」。试调和试换只影响预览。</p>
    <p>「打开导出文件夹」会打开仓库根目录下的 output/项目 ID/，首次打开时会创建空文件夹。不同版本共用这个目录。</p>
    <h3>项目管理</h3><p>点击项目右侧的垃圾桶图标，确认后整个项目移入本地回收站。点击「回收站」可恢复项目，也可以确认清空并永久删除全部回收站项目。已导出的素材会保留。</p>
    <h3>快捷键</h3><p><kbd>/</kbd> 搜索　<kbd>F</kbd> 放大视口　<kbd>R</kbd> 重置视角　<kbd>Esc</kbd> 退出</p>`);
}
