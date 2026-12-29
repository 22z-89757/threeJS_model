import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { checkContainer, loader } from './container.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './viewer.css';
import { createShaders, renderChecked } from './shaders.js';

const $ = selector => document.querySelector(selector);
const stage = $('main'), status = $('#status'), clips = $('select');
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(23);
const directions = {
  angle: [-.5, .55, 1], front: [0, 0, 1], side: [1, 0, 0],
  top: [0, 1, .00001], bottom: [0, -1, .00001], back: [0, 0, -1]
};
let renderer, controls, model, sphere, boundsSize, mixer, playing, view;
let shader, active = false;
const capture = document.body.classList.contains('capture');
const key = new THREE.DirectionalLight(0xfff5eb, 1.4);

function draw() {
  if (!active) return renderer.render(scene,camera);
  shader.update();
  renderChecked(renderer,scene,camera);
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
  // Fit all eight box corners in camera space, even for wide or very thin objects.
  const slope = Math.tan(camera.fov * Math.PI / 360);
  camera.position.set(...directions[id]).normalize().add(center);
  camera.lookAt(center);
  const inverse = camera.quaternion.clone().invert();
  let distance = radius * .1;
  for (const x of [-.5, .5]) for (const y of [-.5, .5]) for (const z of [-.5, .5]) {
    const point = new THREE.Vector3(x, y, z).multiply(boundsSize).applyQuaternion(inverse);
    const extent = Math.max(Math.abs(point.x) / camera.aspect, Math.abs(point.y));
    distance = Math.max(distance, point.z + 1.12 * extent / slope);
  }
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
  setLoop();
}

function setLoop() {
  let last = performance.now();
  renderer.setAnimationLoop(!capture && (playing || (active && shader.dynamic)) ? now => {
    const dt = Math.max(0, Math.min(now - last, 100)) / 1000;
    if (playing) mixer.update(dt);
    if (active) shader.update(dt);
    last = now;
    draw();
  } : null);
}

function selectClip() {
  mixer.stopAllAction();
  mixer.clipAction(model.animations[clips.selectedIndex]).reset().play();
  play(true);
}

async function loadPreview() {
  status.textContent = '正在读取模型…';
  try {
    const embedded = $('#embedded-glb');
    const bytes = Uint8Array.from(atob(embedded.textContent), char => char.charCodeAt(0)).buffer;
    if (!checkContainer(bytes)) {
      status.textContent = '文件引用了外部资源，请先导出自包含的 GLB。';
      stage.dataset.ready = 'false';
      return;
    }
    model = await loader.parseAsync(bytes, '');
    model.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model.scene, true);
    sphere = box.getBoundingSphere(new THREE.Sphere());
    if (!(sphere.radius > 0 && Number.isFinite(sphere.radius))) throw new Error('Invalid bounds');
    const config = $('#embedded-shader');
    if (config) {
      shader = await createShaders(model.scene,JSON.parse(config.textContent),key);
      active = true;
      shader.apply(true);
      $('#shader-preview').onclick = e=>{
        active = !active;
        shader.apply(active);
        e.currentTarget.ariaPressed = String(active);
        setLoop();
        draw();
      };
    }
    setup();
    scene.add(model.scene);
    $('header').hidden = $('footer').hidden = false;
    $('#name').textContent = embedded.dataset.name;
    boundsSize = box.getSize(new THREE.Vector3());
    const size = boundsSize.toArray().map(n => Number(n.toPrecision(4)));
    $('#size').textContent = '宽 × 高 × 深　' + size.join(' × ') + ' 米';
    $('#motion').hidden = !model.animations.length;
    clips.replaceChildren(...model.animations.map((clip, i) => new Option(clip.name || '动作 ' + (i + 1))));
    mixer = new THREE.AnimationMixer(model.scene);
    markView('angle');
    resize();
    if (model.animations.length && !capture) selectClip();
    else setLoop();
    stage.dataset.ready = 'true';
    status.textContent = '';
  } catch (error) {
    status.textContent = $('#embedded-shader') ? 'Shader 预览失败 · '+error.message :
      '预览失败，请检查 GLB 文件和浏览器的 WebGL 2 支持。';
    stage.dataset.ready = 'false';
    console.error(error);
  }
}

for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => frame(button.dataset.view);
clips.onchange = selectClip;
$('#play').onclick = () => play(!playing);
loadPreview();
