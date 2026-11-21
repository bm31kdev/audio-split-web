import { productGeometry } from './spatial-product-model.js?v=1.7.11';
import { t } from './i18n.js?v=1.7.11';

const titles = { 'airpods-pro': 'AirPods Pro', 'airpods': 'AirPods', 'airpods-max': 'AirPods Max' };
const credits = {
  'airpods-pro': ['JY_JY_', 'airpods-pro-case'],
  'airpods': ['jeilocreativedesignworld', 'airpods-classic-case'],
  'airpods-max': ['lyf890428', 'airpods-max-model'],
};
const familyFor = model => /\bmax\b/i.test(model) ? 'airpods-max' : /\bpro\b/i.test(model) ? 'airpods-pro' : 'airpods';

const vertexShader = `
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  attribute vec4 aMaterial;
  uniform vec2 uFacing;
  uniform float uAspect;
  varying mediump vec3 normal;
  varying mediump vec4 material;
  void main() {
    float cy = cos(uFacing.x), sy = sin(uFacing.x);
    float cp = cos(uFacing.y), sp = sin(uFacing.y);
    mat3 yaw = mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy);
    mat3 pitch = mat3(1., 0., 0., 0., cp, sp, 0., -sp, cp);
    vec3 point = pitch * yaw * aPosition;
    normal = pitch * yaw * aNormal;
    material = aMaterial;
    float scale = min(uAspect, 1.0) * 0.84 * 4.0 / (4.0 - point.z);
    gl_Position = vec4(vec2(point.x / uAspect, point.y) * scale, -point.z * 0.45, 1.);
  }`;

const fragmentShader = `
  precision mediump float;
  varying mediump vec3 normal;
  varying mediump vec4 material;
  void main() {
    vec3 n = normalize(normal);
    vec3 key = normalize(vec3(-0.5, 0.62, 0.58));
    vec3 fill = normalize(vec3(0.65, 0.18, 0.70));
    vec3 view = vec3(0., 0., 1.);
    float keyLight = max(dot(n, key), 0.);
    float fillLight = max(dot(n, fill), 0.);
    float specular = pow(max(dot(n, normalize(key + view)), 0.), mix(9., 54., material.a));
    float rim = pow(1.0 - max(n.z, 0.), 3.0) * max(n.y + 0.2, 0.);
    vec3 light = vec3(0.22) + keyLight * vec3(0.61, 0.61, 0.58) + fillLight * vec3(0.18, 0.22, 0.28);
    vec3 color = material.rgb * light + specular * material.a * 0.49 + rim * material.rgb * 0.18;
    gl_FragColor = vec4(pow(clamp(color, 0., 1.), vec3(0.74)), 1.);
  }`;

function createProductRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!gl) return null;
  const program = gl.createProgram();
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  compile(gl.VERTEX_SHADER, vertexShader);
  compile(gl.FRAGMENT_SHADER, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, size, offset] of [['aPosition', 3, 0], ['aNormal', 3, 12], ['aMaterial', 4, 24]]) {
    const segment = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(segment);
    gl.vertexAttribPointer(segment, size, gl.FLOAT, false, 40, offset);
  }
  const facing = gl.getUniformLocation(program, 'uFacing');
  const aspect = gl.getUniformLocation(program, 'uAspect');
  gl.enable(gl.DEPTH_TEST);
  let count = 0;
  return {
    setModel(model) {
      const vertices = productGeometry(model);
      count = vertices.length / 10;
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    },
    draw(yaw, pitch) {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
      const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(facing, yaw, pitch);
      gl.uniform1f(aspect, width / height);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    },
  };
}

export function bindSpatialProduct(panel) {
  const image = panel.querySelector('img');
  const canvas = panel.querySelector('[data-product-canvas]');
  const caseCanvas = panel.querySelector('[data-case-canvas]');
  const button = panel.querySelector('[data-product-turn]');
  const caseButton = panel.querySelector('[data-product-case]');
  const credit = panel.querySelector('[data-product-credit]');
  const creditAuthor = credit.querySelector('span');
  const creditLink = credit.querySelector('a');
  const caption = panel.querySelector('[data-product-name]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let model, renderer, caseViewer, caseRequest, view, visible = false, frame, previousTime;
  let yaw = -0.32, pitch = -0.13, pointer, requestId = 0, caseOpen = false;

  function draw(time) {
    frame = undefined;
    if (!view || !visible) return;
    const elapsed = previousTime === undefined ? 0 : Math.min(50, time - previousTime);
    previousTime = time;
    if (view === 'case') {
      caseViewer.draw(elapsed / 1000, !motion.matches);
    } else {
      if (!pointer && !motion.matches) yaw += elapsed * 0.00061;
      renderer.draw(yaw, pitch);
    }
    if (!motion.matches) requestDraw();
  }
  function requestDraw() {
    if (frame === undefined && view && visible) frame = requestAnimationFrame(draw);
  }
  function setLabel(control, label) {
    control.dataset.i18n = label;
    control.textContent = t(label);
  }
  function setCaseOpen(value) {
    caseOpen = value;
    caseViewer?.setOpen(value);
    caseButton.setAttribute('aria-pressed', String(value));
    const smartCase = familyFor(model) === 'airpods-max';
    const action = smartCase
      ? value ? 'spatial.smartCaseStore' : 'spatial.smartCaseRelease'
      : value ? 'spatial.productCaseClose' : 'spatial.productCaseOpen';
    setLabel(caseButton, action);
    requestDraw();
  }
  function setView(next) {
    view = next;
    previousTime = undefined;
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    const hasCase = view === 'case';
    panel.classList.toggle('is-turning', Boolean(view));
    panel.classList.toggle('is-case-viewer', hasCase);
    canvas.hidden = hasCase;
    canvas.tabIndex = view === 'model' ? 0 : -1;
    caseCanvas.hidden = caseButton.hidden = credit.hidden = !hasCase;
    caseCanvas.tabIndex = hasCase ? 0 : -1;
    caption.textContent = hasCase ? titles[familyFor(model)] : model || '';
    setLabel(button, view ? 'spatial.productStill' : 'spatial.productTurn');
    if (!hasCase) setCaseOpen(false);
    requestDraw();
  }

  async function loadViewer() {
    caseRequest ||= import('./spatial-product-case.js?v=1.7.11')
      .then(({ createAirPodsCaseViewer }) => createAirPodsCaseViewer(caseCanvas, requestDraw))
      .catch(error => { caseRequest = undefined; throw error; });
    return caseRequest;
  }
  button.addEventListener('click', async () => {
    if (view) { setView(null); return; }
    if (!model) return;
    const id = ++requestId;
    const family = familyFor(model);
    button.disabled = true;
    setLabel(button, 'spatial.productLoading');
    try {
      caseViewer = await loadViewer();
      const rig = await caseViewer.prepare(family);
      if (requestId !== id || !visible) return;
      caseViewer.show(rig);
      setCaseOpen(false);
      setView('case');
    } catch (error) {
      if (requestId !== id || !visible) return;
      console.warn('Could not load the licensed AirPods model.', error);
      try {
        renderer ||= createProductRenderer(canvas);
        if (!renderer) throw new Error('WebGL is unavailable.');
        renderer.setModel(model);
        setView('model');
      } catch {
        setLabel(button, 'spatial.productUnavailable');
      }
    } finally {
      if (id === requestId) button.disabled = false;
    }
  });
  caseButton.addEventListener('click', () => setCaseOpen(!caseOpen));

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    renderer = undefined;
    if (view === 'model') setView(null);
    if (visible) button.focus();
  });
  canvas.addEventListener('pointerdown', event => {
    if (view !== 'model' || event.button !== 0 || pointer) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    canvas.focus();
    event.preventDefault();
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    yaw += (event.clientX - pointer.x) * 0.023;
    pitch = Math.max(-1.3, Math.min(1.3, pitch + (event.clientY - pointer.y) * 0.017));
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    requestDraw();
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = undefined; });
  canvas.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') yaw -= 0.15;
    if (event.key === 'ArrowRight') yaw += 0.15;
    if (event.key === 'ArrowUp') pitch = Math.max(-1.3, pitch - 0.15);
    if (event.key === 'ArrowDown') pitch = Math.min(1.3, pitch + 0.15);
    requestDraw();
  });
  caseCanvas.addEventListener('keydown', event => {
    const steps = { ArrowLeft: [-0.14, 0], ArrowRight: [0.14, 0], ArrowUp: [0, -0.14], ArrowDown: [0, 0.14] };
    if (!steps[event.key] || view !== 'case') return;
    event.preventDefault();
    caseViewer.orbit(...steps[event.key]);
    requestDraw();
  });
  const sizeObserver = new ResizeObserver(requestDraw);
  sizeObserver.observe(canvas);
  sizeObserver.observe(caseCanvas);
  motion.addEventListener('change', requestDraw);

  return {
    setModel(next) {
      panel.hidden = !next;
      if (next === model) return;
      const family = familyFor(next);
      const hadCase = view === 'case' && Boolean(next) && family === familyFor(model);
      model = next;
      if (!hadCase) {
        requestId += 1;
        button.disabled = false;
        setView(null);
      }
      if (!model) return;
      const [author, folder] = credits[family];
      creditAuthor.textContent = author;
      creditLink.href = `/static/images/spatial/${folder}/credits.txt`;
      caption.textContent = hadCase ? titles[family] : model;
      image.alt = model;
      image.src = `/static/images/spatial/${family}.webp`;
      yaw = -0.32;
      pitch = -0.13;
      requestDraw();
    },
    setVisible(value) {
      visible = value;
      if (visible) requestDraw();
      else {
        requestId += 1;
        button.disabled = false;
        setView(null);
      }
    },
  };
}
