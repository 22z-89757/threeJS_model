import { lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { models, loadState } from './project.mjs';

const bin = join(models, '.trash');
const entryPattern = /^(\d{13})-([a-f0-9]{12})-([a-z][a-z0-9-]*)$/;
const stat = path => lstatSync(path,{ throwIfNoEntry:false });
function reject(message) {
  throw Object.assign(new Error(message), { status:409 });
}

function checkFolder(parent, name) {
  const dir = join(parent,name);
  if (!stat(dir)?.isDirectory() || realpathSync(dir) !== join(realpathSync(parent),name)) {
    reject('项目目录无效，请刷新后重试。');
  }
  return dir;
}

function checkBin(create = false) {
  if (!stat(models)?.isDirectory()) reject('项目库目录无效。');
  if (!stat(bin)) {
    if (!create) return false;
    mkdirSync(bin);
  }
  checkFolder(models, '.trash');
  return true;
}

function readEntry(key) {
  const match = typeof key === 'string' && entryPattern.exec(key);
  if (!match) reject('回收站记录无效。');
  const dir = checkFolder(bin,key);
  const path = name => join(dir,name);
  if (!stat(path('project.json'))?.isFile()) reject('缺少项目配置。');
  const { id, displayName } = loadState({ id:match[3], path });
  return { key, id, displayName:displayName || id, deletedAt:Number(match[1]) };
}

export function trashedProjects() {
  if (!checkBin()) return [];
  return readdirSync(bin).sort().reverse().flatMap(key=>{
    try { return [readEntry(key)]; }
    catch { return []; } // Leave incomplete entries untouched.
  });
}

export function emptyTrash(keys) {
  const entries = trashedProjects();
  // Only use the server's validated entries. Never remove the bin itself or
  // include projects added after the confirmation dialog was opened.
  if (!Array.isArray(keys) || keys.length !== entries.length ||
      entries.some(({key},i)=>keys[i] !== key)) {
    reject('回收站内容已变化，请重新确认。');
  }
  let removed = 0;
  for (const {key} of entries) {
    const dir = checkFolder(bin,key);
    try {
      rmSync(dir,{ recursive:true, maxRetries:2 });
      removed++;
    } catch {
      reject('已清除 ' + removed + ' 个项目，其余项目未能全部清除。请检查文件占用和权限。');
    }
  }
  return { removed };
}

export function trashProject(p, updatedAt) {
  checkFolder(models,p.id);
  const lock = p.path('.building');
  // Claim the same exclusive lock as the CLI before moving the whole directory.
  try { writeFileSync(lock,'',{flag:'wx'}); }
  catch (error) {
    if (error.code === 'EEXIST') reject('项目正在构建，请稍后再删除。');
    throw error;
  }
  let dir = p.dir;
  try {
    if (!updatedAt || loadState(p).updatedAt !== updatedAt) reject('项目已更新，请刷新后重新确认。');
    checkBin(true);
    const key = Date.now() + '-' + randomUUID().slice(-12) + '-' + p.id;
    const target = join(bin,key);
    if (stat(target)) reject('回收站记录冲突，请重试。');
    renameSync(dir,target);
    dir = target;
    return { id:p.id, key };
  } finally {
    unlinkSync(join(dir,'.building'));
  }
}

export function restoreProject(p, key) {
  if (!checkBin() || readEntry(key).id !== p.id) reject('找不到该项目的回收站记录。');
  if (stat(p.dir)) reject('项目库已有相同 ID 的项目，无法覆盖。');
  renameSync(join(bin,key),p.dir);
  return { id:p.id };
}
