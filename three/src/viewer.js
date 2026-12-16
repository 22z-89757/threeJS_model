import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { disposeAsset } from './core/export.js';

const $ = selector => document.querySelector(selector);
const stage = $('main'), input = $('#file'), status = $('#status'), clips = $('select');
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36);
const directions = { angle: [1, .65, 1.35], front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, .00001] };
let renderer, controls, model, sphere, mixer, playing, view, requestId = 0;

function draw() {
  renderer.render(scene, camera);
}

function setup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  stage.append(renderer.domElement);
  const room = new RoomEnvironment(), generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(room).texture;
  room.dispose();
  generator.dispose();
  const key = new THREE.DirectionalLight(0xfff5eb, 1.4);
  key.position.set(4, 6, 3);
  scene.add(key);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.addEventListener('change', draw);
  controls.addEventListener('start', () => markView(null));
  new ResizeObserver(resize).observe(stage);
}

function markView(id) {
  view = id;
  document.querySelectorAll('[data-view]').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.view === id)));
}

function frame(id) {
  const { center, radius } = sphere;
  const half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.min(1, camera.aspect));
  const distance = 1.08 * radius / Math.sin(half);
  camera.near = radius / 1000;
  camera.far = distance * 12;
  camera.updateProjectionMatrix();
  camera.position.set(...directions[id]).setLength(distance).add(center);
  controls.target.copy(center);
  controls.minDistance = .02 * radius;
  controls.maxDistance = distance * 8;
  controls.update();
  markView(id);
  draw();
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (view) frame(view);
  else draw();
}

function play(active) {
  playing = active;
  $('#play').textContent = active ? '暂停' : '播放';
  let last = performance.now();
  renderer.setAnimationLoop(active ? now => {
    mixer.update(Math.max(0, Math.min(now - last, 100)) / 1000);
    last = now;
    draw();
  } : null);
}

function selectClip() {
  mixer.stopAllAction();
  mixer.clipAction(model.animations[clips.selectedIndex]).reset().play();
  play(true);
}

// Reject external resources before parsing, including unused references.
function checkContainer(bytes) {
  const data = new DataView(bytes);
  if (data.byteLength < 20 || data.getUint32(0, true) !== 0x46546c67 ||
      data.getUint32(4, true) !== 2 || data.getUint32(8, true) !== data.byteLength ||
      data.getUint32(16, true) !== 0x4e4f534a) throw new Error('Invalid GLB header');
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, data.getUint32(12, true))));
  const resources = [...(json.images ?? []), ...(json.buffers ?? [])];
  return resources.every(item => item.uri === undefined || /^data:/i.test(item.uri));
}

const loader = new GLTFLoader(new THREE.LoadingManager().setURLModifier(url => {
  if (!/^(data|blob):/i.test(url)) throw new Error('External resources are disabled');
  return url;
}));

async function openFile(file) {
  if (!file) return;
  const id = ++requestId;
  if (!/\.glb$/i.test(file.name)) {
    status.textContent = '请选择 .glb 文件。';
    return;
  }
  status.textContent = '正在读取模型…';
  let next;
  try {
    const bytes = await file.arrayBuffer();
    if (id !== requestId) return;
    if (!checkContainer(bytes)) {
      status.textContent = '文件引用了外部资源，请先导出自包含的 GLB。';
      return;
    }
    next = await loader.parseAsync(bytes, '');
    if (id !== requestId) return;
    next.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(next.scene, true);
    const bounds = box.getBoundingSphere(new THREE.Sphere());
    if (!(bounds.radius > 0 && Number.isFinite(bounds.radius))) throw new Error('Invalid bounds');
    if (!renderer) setup();
    play(false);
    if (model) {
      scene.remove(model.scene);
      disposeAsset(model.scene);
    }
    model = next;
    next = null;
    sphere = bounds;
    scene.add(model.scene);
    $('#empty').hidden = true;
    $('header').hidden = $('footer').hidden = false;
    $('#name').textContent = file.name;
    const size = box.getSize(new THREE.Vector3()).toArray().map(n => Number(n.toPrecision(4)));
    $('#size').textContent = '宽 × 高 × 深　' + size.join(' × ') + ' 米';
    $('#motion').hidden = !model.animations.length;
    clips.replaceChildren(...model.animations.map((clip, i) => new Option(clip.name || '动作 ' + (i + 1))));
    mixer = new THREE.AnimationMixer(model.scene);
    markView('angle');
    resize();
    if (model.animations.length) selectClip();
    status.textContent = '';
  } catch (error) {
    if (id === requestId) status.textContent = '预览失败，请检查 GLB 文件和浏览器的 WebGL 2 支持。';
    console.error(error);
  } finally {
    if (next?.scene) disposeAsset(next.scene);
  }
}

for (const button of document.querySelectorAll('[data-open]')) button.onclick = () => input.click();
for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => frame(button.dataset.view);
input.onchange = () => { openFile(input.files[0]); input.value = ''; };
window.ondragover = event => event.preventDefault();
window.ondrop = event => { event.preventDefault(); openFile(event.dataTransfer.files[0]); };
clips.onchange = selectClip;
$('#play').onclick = () => play(!playing);
