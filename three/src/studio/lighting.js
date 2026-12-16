import './lighting.css';

const rad = Math.PI / 180;
const wrap = degrees => ((degrees % 360) + 360) % 360;

export function lightControls(stage, canvas, light, draw, updateLoop) {
  const get = id => stage.querySelector('#light-' + id);
  const panel = get('panel'), toggle = get('toggle'), auto = get('auto');
  // Preserve the original studio direction (2, 6, 3) and light-to-target distance.
  const defaults = { azimuth:Math.atan2(2,3)/rad, elevation:Math.asin(6/7)/rad, intensity:light.intensity };
  const state = { ...defaults };
  let distance = 0, drag, rotating = false;

  function sync(key) {
    const input = get(key);
    const value = key==='intensity' ? state[key].toFixed(2) : Math.round(state[key]);
    input.value = value;
    input.nextElementSibling.value = value + (key==='intensity' ? '' : '°');
  }
  function position() {
    const angle = state.azimuth*rad, pitch = state.elevation*rad;
    const horizontal = distance*Math.cos(pitch);
    light.position.set(horizontal*Math.sin(angle),distance*Math.sin(pitch),horizontal*Math.cos(angle))
      .add(light.target.position);
    light.intensity = state.intensity;
  }
  function rotate(active) {
    if (rotating===active) return;
    rotating = active;
    auto.ariaPressed = String(active);
    auto.querySelector('span').textContent = active ? '停止旋转' : '自动旋转';
    updateLoop();
  }
  function open(active) {
    panel.hidden = !active;
    toggle.ariaExpanded = toggle.ariaPressed = String(active);
    if (!active) rotate(false);
  }
  toggle.onclick = ()=>open(panel.hidden);
  get('close').onclick = ()=>{ open(false); toggle.focus({preventScroll:true}); };
  auto.onclick = ()=>rotate(!rotating);
  get('reset').onclick = ()=>{
    rotate(false);
    Object.assign(state,defaults);
    Object.keys(state).forEach(sync);
    position();
    draw();
  };
  for (const key of Object.keys(state)) {
    sync(key);
    get(key).oninput = e=>{
      if (key==='azimuth') rotate(false);
      state[key] = e.target.valueAsNumber;
      sync(key);
      position();
      draw();
    };
  }

  // Claim lighting drags before OrbitControls sees them. Mouse wheel zoom
  // and right-button pan still reach the camera.
  canvas.addEventListener('pointerdown', e=>{
    if (e.button!==0 || (panel.hidden && !e.shiftKey)) return;
    e.stopImmediatePropagation();
    if (drag || !e.isPrimary) return;
    rotate(false);
    canvas.setPointerCapture(e.pointerId);
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY, ...state };
  },true);
  canvas.addEventListener('pointermove', e=>{
    if (drag?.id!==e.pointerId) return;
    e.stopImmediatePropagation();
    state.azimuth = wrap(drag.azimuth + (e.clientX-drag.x)*360/canvas.clientWidth);
    state.elevation = Math.min(89,Math.max(1,drag.elevation - (e.clientY-drag.y)*120/canvas.clientHeight));
    sync('azimuth');
    sync('elevation');
    position();
    draw();
  },true);
  for (const event of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(event,e=>{
      if (drag?.id!==e.pointerId) return;
      drag = null;
      e.stopImmediatePropagation();
    },true);
  }
  return {
    get auto() { return rotating; },
    advance(dt) {
      state.azimuth = wrap(state.azimuth+24*dt);
      sync('azimuth');
      position();
    },
    place(radius) { distance=7*radius; position(); },
    clear() { drag=null; open(false); }
  };
}
