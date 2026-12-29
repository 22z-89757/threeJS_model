import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { checkContainer, loader } from '../viewer/container.js';
import { disposeAsset } from '../core/export.js';
import { lightControls } from './lighting.js';
import { collectTextures, restore } from './texture-data.js';
import { createShaders, renderChecked } from '../viewer/shaders.js';

const views = { angle: [-.52, .64, 1], front: [0,0,1], back: [0,0,-1], side: [1,0,0],
  top: [0,1,.0001], bottom: [0,-1,.0001] };

export function viewport(stage, select) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(24);
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const canvas = renderer.domElement;
  stage.prepend(canvas);
  const controls = new OrbitControls(camera, canvas);
  const env = new RoomEnvironment(), pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env).texture;
  env.dispose();
  pmrem.dispose();
  const light = new T.DirectionalLight(0xfff6ee, 1.35);
  light.castShadow = true;
  light.shadow.mapSize.set(1024,1024);
  light.shadow.radius = 6;
  light.shadow.bias = -.0004;
  const ground = new T.Mesh(new T.PlaneGeometry(1,1), new T.ShadowMaterial({ opacity: .16, color: 0x172236 }));
  ground.rotation.x = -Math.PI/2;
  ground.receiveShadow = true;
  const grid = new T.GridHelper(10, 100, 0x647387, 0x6e7986);
  grid.material.transparent = true;
  grid.material.opacity = .135;
  grid.material.depthWrite = false;
  const clay = new T.MeshStandardMaterial({ color: 0xbcc1c7, roughness: .68 });
  // Shade visible triangle edges only. A conventional wireframe also draws all
  // hidden faces and makes dense, double-walled objects look almost solid.
  const wire = new T.MeshStandardMaterial({ color: 0xc0d3ef, roughness: .8, side: T.DoubleSide });
  const expanded = new Map();
  wire.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 edge;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      edge = vec3(0.0);
      edge[gl_VertexID % 3] = 1.0;
    `);
    shader.fragmentShader = 'varying vec3 edge;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 coverage = smoothstep(vec3(0.), max(fwidth(edge) * .85, vec3(.00001)), edge);
      outgoingLight = mix(vec3(.03, .064, .115), outgoingLight, min(coverage.x, min(coverage.y, coverage.z)));
      #include <opaque_fragment>
    `);
  };
  const box = new T.Box3Helper(new T.Box3(), 0xff6d22);
  box.visible = false;
  scene.add(light, light.target, grid, ground, box);
  const axes = stage.querySelector('#axes');
  let gltf, bounds, size, radius, current, mixer, playing, last, selected, serial = 0;
  let meshes = [], materials = [], originals = [], textures = [], mode = 'surface';
  let shader, enabled = false;
  const showingShader = () => enabled && mode==='surface';
  const lighting = lightControls(stage,canvas,light,draw,updateLoop);
  function draw() {
    if (!gltf || !stage.clientWidth) return;
    const above = camera.position.y > bounds.min.y + radius * .005;
    ground.visible = above && mode !== 'wire';
    grid.visible = above && document.querySelector('#grid').ariaPressed === 'true';
    if (showingShader()) {
      shader.update();
      renderChecked(renderer,scene,camera);
    } else renderer.render(scene, camera);
    const inverse = camera.quaternion.clone().invert();
    const tips = ['X','Y','Z'].map((label, i) => {
      const point = new T.Vector3().setComponent(i, 1).applyQuaternion(inverse);
      return { label, x: 38 + 25 * point.x, y: 38 - 25 * point.y, depth: point.z,
        color: ['#df5243','#289766','#377ad5'][i] };
    }).sort((a,b)=>a.depth-b.depth);
    axes.innerHTML = '<svg viewBox="0 0 76 76">' + tips.map(({x,y,label,color}) =>
      `<path stroke="${color}" d="M38 38 L${x} ${y}" stroke-width="2"/><circle r="9" cx="${x}" cy="${y}" fill="${color}"/><text x="${x}" y="${y+3.4}" fill="white" text-anchor="middle" font-size="10" font-weight="600">${label}</text>`).join('') + '</svg>';
  }
  function mark(id) {
    current = id;
    stage.querySelectorAll('[data-view]').forEach(b => b.ariaPressed = String(b.dataset.view === id));
  }
  function frame(id) {
    if (!gltf) return;
    const center = bounds.getCenter(new T.Vector3());
    const dir = new T.Vector3(...views[id]).normalize();
    camera.position.copy(center).add(dir);
    camera.lookAt(center);
    const inv = camera.quaternion.clone().invert();
    const slope = Math.tan(camera.fov * Math.PI/360);
    let distance = radius * .2;
    const pt = new T.Vector3();
    const fit = () => {
      pt.applyQuaternion(inv);
      distance = Math.max(distance, pt.z + Math.max(1.16*Math.abs(pt.x)/camera.aspect, 1.4*Math.abs(pt.y))/slope);
    };
    // The empty corners of a long asymmetric object's bounding box can leave
    // excessive padding in the default oblique view.
    if (id === 'angle' && meshes.every(m => !m.isInstancedMesh && !m.isSkinnedMesh && !m.morphTargetInfluences)) {
      for (const mesh of meshes) {
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          pt.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(center);
          fit();
        }
      }
    } else {
      for (const x of [-.5,.5]) for (const y of [-.5,.5]) for (const z of [-.5,.5]) {
        pt.set(x,y,z).multiply(size);
        fit();
      }
    }
    camera.position.copy(center).addScaledVector(dir, distance);
    camera.near = radius / 1000;
    camera.far = distance * 20;
    camera.updateProjectionMatrix();
    controls.target.copy(center);
    controls.minDistance = .04 * radius;
    controls.maxDistance = 8 * distance;
    controls.update();
    mark(id);
    draw();
  }
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w,h,false);
    camera.aspect = w/h;
    camera.updateProjectionMatrix();
    if (current) frame(current);
    else draw();
  }
  controls.addEventListener('change',draw);
  controls.addEventListener('start',()=>mark(null));
  new ResizeObserver(resize).observe(stage);
  function highlight(index) {
    selected = index;
    box.visible = !!meshes[index]?.visible;
    if (box.visible) box.box.setFromObject(meshes[index], true);
    draw();
  }
  let start;
  canvas.onpointerdown = e => { start = [e.clientX,e.clientY]; };
  canvas.onpointerup = e => {
    if (!start || !gltf || e.button !== 0 || Math.hypot(e.clientX-start[0],e.clientY-start[1])>3) return;
    const rect = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera({x:(e.clientX-rect.left)/rect.width*2-1,y:1-(e.clientY-rect.top)/rect.height*2},camera);
    const hit = ray.intersectObjects(meshes.filter(m=>m.visible),false)[0];
    select(meshes.indexOf(hit?.object));
  };
  function style(value) {
    mode = value;
    meshes.forEach((m,i)=>{
      if (mode === 'wire' && m.geometry.index) {
        const source = m.geometry;
        m.geometry = source.toNonIndexed();
        expanded.set(m,source);
      } else if (mode !== 'wire' && expanded.has(m)) {
        m.geometry.dispose();
        m.geometry = expanded.get(m);
        expanded.delete(m);
      }
      m.material = mode === 'wire' ? wire : mode === 'clay' ? clay : originals[i];
    });
    if (showingShader()) shader.apply(true);
    updateLoop();
    draw();
  }
  function previewShader(active) {
    enabled = !!(active && shader);
    style(mode);
  }
  function play(active) {
    playing = active;
    stage.querySelector('#play').textContent = active ? '暂停' : '播放';
    updateLoop();
  }
  function updateLoop() {
    last = performance.now();
    renderer.setAnimationLoop(playing || lighting.auto || (showingShader() && shader.dynamic) ? tick : null);
  }
  function tick(now) {
    const dt = Math.max(0,Math.min((now-last)/1000,.1));
    last = now;
    if (playing) {
      mixer.update(dt);
      if (box.visible) box.box.setFromObject(meshes[selected], true);
    }
    if (lighting.auto) lighting.advance(dt);
    if (showingShader()) shader.update(dt);
    draw();
  }
  const clips = stage.querySelector('select');
  function animate() {
    mixer.stopAllAction();
    mixer.clipAction(gltf.animations[clips.selectedIndex]).reset().play();
    play(true);
  }
  clips.onchange = animate;
  stage.querySelector('#play').onclick = () => play(!playing);
  function clear() {
    serial++;
    enabled = false;
    textures.forEach(restore);
    textures = [];
    shader?.dispose();
    shader = null;
    lighting.clear();
    play(false);
    if (gltf) {
      for (const [mesh,original] of expanded) {
        mesh.geometry.dispose();
        mesh.geometry = original;
      }
      expanded.clear();
      meshes.forEach((m,i)=>m.material = originals[i]);
      scene.remove(gltf.scene);
      disposeAsset(gltf.scene);
    }
    gltf = mixer = null;
    meshes = []; materials = []; originals = [];
    box.visible = false;
    canvas.hidden = true;
    stage.querySelector('#motion').hidden = true;
  }
  async function load(url, bundle) {
    clear();
    const job = serial;
    const response = await fetch(url);
    if (!response.ok) throw Error('无法读取 GLB 文件');
    const bytes = await response.arrayBuffer();
    if (!checkContainer(bytes)) throw Error('只支持自包含 GLB');
    const next = await loader.parseAsync(bytes, '');
    if (serial !== job) { disposeAsset(next.scene); return; }
    let effect, shaderError;
    if (bundle) {
      try { effect = await createShaders(next.scene,bundle,light); }
      catch (error) { shaderError = error.message; }
      if (serial !== job) { effect?.dispose(); disposeAsset(next.scene); return; }
    }
    gltf = next;
    scene.add(gltf.scene);
    gltf.scene.updateMatrixWorld(true);
    bounds = new T.Box3().setFromObject(gltf.scene,true);
    size = bounds.getSize(new T.Vector3());
    radius = size.length()/2;
    if (!radius || !isFinite(radius)) throw Error('无效的模型尺寸');
    const center = bounds.getCenter(new T.Vector3());
    light.target.position.copy(center);
    lighting.place(radius);
    Object.assign(light.shadow.camera,{ left:-radius*1.2, right:radius*1.2, top:radius*1.2, bottom:-radius*1.2, near:radius, far:radius*12 });
    light.shadow.camera.updateProjectionMatrix();
    ground.position.set(center.x,bounds.min.y-radius*.003,center.z);
    ground.scale.setScalar(radius*16);
    grid.position.copy(ground.position);
    grid.scale.setScalar(radius*1.7);
    gltf.scene.traverse(o=>{
      if (!o.isMesh) return;
      meshes.push(o);
      originals.push(o.material);
      o.castShadow = true;
      for (const mat of [o.material].flat()) if (!materials.includes(mat)) materials.push(mat);
    });
    canvas.hidden = false;
    mixer = new T.AnimationMixer(gltf.scene);
    stage.querySelector('#motion').hidden = !gltf.animations.length;
    clips.replaceChildren(...gltf.animations.map((c,i)=>new Option(c.name||'动作 '+(i+1))));
    mark('angle');
    resize();
    if (effect) {
      // Compile in surface mode even when the previous model was in wireframe.
      shader = effect;
      enabled = true;
      const previous = mode;
      try { style('surface'); }
      catch (error) {
        shaderError = error.message;
        enabled = false;
        shader.dispose();
        shader = null;
      }
      mode = previous;
    }
    style(mode);
    if (gltf.animations.length) animate();
    const model = { meshes, materials, originals };
    textures = collectTextures(model, gltf.parser, shader?.bindings,
      material=>renderer.properties.get(material).currentProgram?.getUniforms().map);
    return { ...model, textures, shader, shaderError };
  }
  return { load, clear, frame, style, highlight, draw, previewShader };
}
