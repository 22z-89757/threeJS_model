import { createElement, Archive, ArrowLeft, ArrowRight, Blend, Box, Boxes, CodeXml, Settings2,
  ImagePlus, FileImage, Grid2X2, ZoomIn, ZoomOut, Scan,
  Check, ChevronDown, ChevronRight, CircleAlert, CircleDashed, CircleHelp, Clock3,
  Columns2, Download, Eye, EyeOff, FileCheck2, FolderOpen,
  Grid3X3, History, Images, Info, Layers, ListTree,
  LoaderCircle, Maximize, Minimize, Mouse, PackageOpen, Palette, Plus,
  RefreshCw, RotateCcw, Search, Shapes, ShieldCheck, Sun, Orbit, Waypoints, Trash2, X } from 'lucide';

const icons = { Archive, ArrowLeft, ArrowRight, Blend, Box, Boxes, CodeXml, Settings2,
  ImagePlus, FileImage, Grid2X2, ZoomIn, ZoomOut, Scan,
  Check, ChevronDown, ChevronRight, CircleAlert, CircleDashed, CircleHelp, Clock3,
  Columns2, Download, Eye, EyeOff, FileCheck2, FolderOpen,
  Grid3X3, History, Images, Info, Layers, ListTree,
  LoaderCircle, Maximize, Minimize, Mouse, PackageOpen, Palette, Plus,
  RefreshCw, RotateCcw, Search, Shapes, ShieldCheck, Sun, Orbit, Waypoints, Trash2, X };
export const $ = s => document.querySelector(s);
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
export const icon = name => `<i data-icon="${name}"></i>`;
export function paint(root = document) {
  for (const i of root.querySelectorAll('i[data-icon]')) {
    const svg = createElement(icons[i.dataset.icon]);
    svg.setAttribute('aria-hidden','true');
    i.replaceWith(svg);
  }
}
export function fill(node, html) {
  const el = typeof node === 'string' ? $(node) : node;
  el.innerHTML = html;
  paint(el);
}
export const bytes = n => !n ? '—' : n >= 1048576 ? (n/1048576).toFixed(2)+' MB' : (n/1024).toFixed(1)+' KB';
export const time = t => t ? new Date(t).toLocaleString('zh-CN',{hour12:false}) : '—';
export const statusText = { created:'已创建', rendered:'已渲染', verified:'已验证', delivered:'已交付' };
export const labels = { reference:'参考图', white:'白模', detail:'结构细化', material:'材质', final:'成品' };
export const views = { angle:'斜视', front:'正面', side:'侧面', top:'俯视', bottom:'仰视', back:'背面' };
export const names = img => views[img.name.replace(/\.png$/,'')] || img.name;
export function modal(title, body, large = false) {
  const dialog = $('#modal');
  dialog.classList.toggle('large',large);
  fill('#modal-content',`<div class="modal-head"><h2>${esc(title)}</h2><button data-close title="关闭">${icon('X')}</button></div>${body}`);
  if (!dialog.open) dialog.showModal();
}
export const close = () => $('#modal').close();
$('#modal').onclick = e => { if (e.target === $('#modal') || e.target.closest('[data-close]')) close(); };
let timeout;
export function toast(message) {
  clearTimeout(timeout);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  timeout = setTimeout(()=>$('#toast').hidden = true,3600);
}
export async function api(path, body) {
  const response = await fetch('/api/' + path, body ? { method:'POST',
    headers:{ 'Content-Type':'application/json', 'X-Studio':'local' }, body: JSON.stringify(body) } : {});
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
