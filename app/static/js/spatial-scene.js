import { createSpatialAudition, DEFAULT_SPATIAL_WAYPOINTS, limitSpatialPoint, ORBIT_SECONDS, spatialDistance, spatialIntensity, spatialPointAt, spatialSpeed } from './spatial-audio.js?v=1.7.10';
import { DEFAULT_SPATIAL_VIEW, drawSpatialGrid, drawSpatialListener, listenerMesh, projectSpatial, spatialPath, unprojectSpatial } from './spatial-view.js?v=1.7.10';
import { detectSpatialOutput } from './spatial-output.js?v=1.7.10';
import { getLanguage, onLanguageChange, t } from './i18n.js?v=1.7.10';
import { bindModalAccessibility } from './modal-manager.js?v=1.7.10';
import { closeStyledDropdowns } from './styled-dropdowns.js?v=1.7.10';
import { bindSpatialProduct } from './spatial-product.js?v=1.7.10';

const AXES = {
  front: { x: 0, y: 0, z: -1.24 }, back: { x: 0, y: 0, z: 1.24 },
  left: { x: -1.28, y: 0, z: 0 }, right: { x: 1.28, y: 0, z: 0 },
};
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const elevation = point => Math.atan2(point.y, Math.hypot(point.x, point.z));
const angle = point => Math.hypot(point.x, point.z) < 0.00001 ? 0 : Math.atan2(point.x, -point.z);
const spherical = (radius, yaw, pitch) => ({
  x: radius * Math.cos(pitch) * Math.sin(yaw),
  y: radius * Math.sin(pitch),
  z: -radius * Math.cos(pitch) * Math.cos(yaw),
});

export function createSpatialSceneModal(trigger, { getInitialScene, onApply, getAuditionTracks, onPreviewStart, onPreviewEnd }) {
  const modal = document.querySelector('#spatialModal');
  const find = selector => modal.querySelector(selector);
  const scene = find('#spatialScene'), grid = find('#spatialGrid'), listener = find('#spatialListener');
  const path = find('#spatialPath'), layer = find('#spatialPointLayer'), playDot = find('#spatialPlayDot');
  const list = find('#spatialWaypointList'), add = find('#spatialAddPoint'), apply = find('#spatialApplyButton');
  const height = find('#spatialHeight'), distance = find('#spatialDistance');
  const speedInput = find('#spatialSpeed'), intensityInput = find('#spatialIntensity');
  const speedOutput = find('#spatialSpeedValue'), intensityOutput = find('#spatialIntensityValue');
  const preview = find('#spatialPreviewButton'), modelSelect = find('#spatialModel');
  const compare = find('#spatialCompareButton');
  const outputName = find('#spatialOutputName');
  const product = bindSpatialProduct(find('#spatialProduct'));
  let view = { ...DEFAULT_SPATIAL_VIEW }, mesh = listenerMesh(null);
  let points = DEFAULT_SPATIAL_WAYPOINTS.slice(0, 2), selected = 0, drag;
  let speed = spatialSpeed(), intensity = spatialIntensity();
  let detectedModel, detection = 0, detectionTimer, closeTimer, opened = false, applying = false;
  let previewContext, audition, previewFrame, resumeMix = false, listenToSelectedUntil = 0;
  let previewPhase = 0, previewTime = 0;

  const pointFocus = index => layer.querySelector(`[data-point="${index}"]`)?.focus();
  const formatMeters = meters => `${meters.toLocaleString(getLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m`;
  const refreshSettings = () => {
    speedInput.value = speed;
    intensityInput.value = Math.round(intensity * 100);
    speedOutput.value = `${speed.toLocaleString(getLanguage())}×`;
    intensityOutput.value = intensity.toLocaleString(getLanguage(), { style: 'percent' });
  };
  const updatedPoint = () => {
    listenToSelectedUntil = performance.now() + 650;
    paint();
  };
  function paint() {
    const positions = points.map(point => projectSpatial(point, view));
    const route = points.length > 1
      ? Array.from({ length: 97 }, (_, index) => spatialPointAt(points, index / 96)) : [];
    path.setAttribute('d', spatialPath(route, view));
    [...layer.children].forEach((node, index) => {
      const point = points[index], position = positions[index];
      const ground = projectSpatial({ ...point, y: 0 }, view);
      node.classList.toggle('is-selected', index === selected);
      node.setAttribute('aria-pressed', String(index === selected));
      node.querySelector('line').setAttribute('x2', ground.x - position.x);
      node.querySelector('line').setAttribute('y2', ground.y - position.y);
      node.setAttribute('transform', `translate(${position.x} ${position.y})`);
      list.children[index].classList.toggle('is-selected', index === selected);
      list.children[index].querySelector('button').setAttribute('aria-pressed', String(index === selected));
      list.children[index].querySelector('small').textContent = formatMeters(spatialDistance(point));
    });
    const current = points[selected];
    const degrees = Math.round(elevation(current) * 180 / Math.PI);
    const meters = spatialDistance(current);
    height.value = degrees;
    distance.value = meters;
    find('#spatialHeightValue').value = `${degrees > 0 ? '+' : ''}${degrees}°`;
    find('#spatialDistanceValue').value = formatMeters(meters);
  }

  function repaintView() {
    drawSpatialGrid(grid, view);
    drawSpatialListener(listener, mesh, view);
    for (const label of find('#spatialAxes').children) {
      const { x, y } = projectSpatial(AXES[label.dataset.axis], view);
      label.setAttribute('x', x);
      label.setAttribute('y', y + 3);
    }
    paint();
  }

  function rebuildPoints() {
    layer.innerHTML = points.map((_, index) => `<g class="spatial-source-point" data-point="${index}" tabindex="0" role="button" aria-label="${t('spatial.sourcePosition', { number: index + 1 })}"><line class="spatial-stem" x1="0" y1="0"/><circle class="spatial-source-halo" r="19"/><circle class="spatial-source-core" r="12"/><text y="4">${index + 1}</text></g>`).join('');
    list.innerHTML = points.map((_, index) => `<div class="spatial-waypoint-card"><button class="spatial-waypoint-select" type="button" data-select-point="${index}"><b>${index + 1}</b><span>${t('spatial.position')}</span><small></small></button>${points.length > 1 ? `<button class="spatial-waypoint-remove" type="button" data-remove-point="${index}" aria-label="${t('spatial.removePosition', { number: index + 1 })}"><svg class="lucide" viewBox="0 0 24 24" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg></button>` : ''}</div>`).join('');
    add.disabled = points.length >= 3;
    speedInput.disabled = points.length < 2;
    paint();
  }

  function updateModel() {
    const manual = modelSelect.value;
    const model = manual || detectedModel || 'AirPods Pro 3';
    mesh = listenerMesh(model === 'headphones' ? null : model);
    product.setModel(model === 'headphones' ? null : model);
    outputName.textContent = detectedModel || t('spatial.outputUnknown');
    drawSpatialListener(listener, mesh, view);
  }

  async function refreshOutput() {
    if (!opened) return;
    const request = ++detection;
    const model = await detectSpatialOutput();
    if (!opened || request !== detection || model === detectedModel) return;
    detectedModel = model;
    updateModel();
  }
  function setPreviewLabel(active) {
    const key = active ? 'spatial.stopPreview' : 'spatial.preview';
    preview.dataset.i18n = key;
    preview.textContent = t(key);
    preview.setAttribute('aria-pressed', String(active));
  }

  function stopPreview(restoreTransport = true) {
    cancelAnimationFrame(previewFrame);
    const context = previewContext;
    previewContext = audition = undefined;
    previewPhase = previewTime = 0;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
    playDot.classList.remove('is-playing');
    compare.classList.add('hidden');
    compare.setAttribute('aria-pressed', 'false');
    preview.disabled = false;
    setPreviewLabel(false);
    if (resumeMix && restoreTransport) void onPreviewEnd();
    resumeMix = false;
  }

  function animatePreview() {
    if (!audition) return;
    const now = audition.time();
    previewPhase = (previewPhase + Math.max(0, now - previewTime) * speed / ORBIT_SECONDS) % 1;
    previewTime = now;
    const position = drag?.point !== undefined || performance.now() < listenToSelectedUntil
      ? points[selected] : spatialPointAt(points, previewPhase);
    audition.setPosition(position, intensity);
    const projected = projectSpatial(position, view);
    playDot.setAttribute('cx', projected.x);
    playDot.setAttribute('cy', projected.y);
    playDot.classList.toggle('is-playing', compare.getAttribute('aria-pressed') !== 'true');
    previewFrame = requestAnimationFrame(animatePreview);
  }

  preview.addEventListener('click', async () => {
    if (previewContext) { stopPreview(); return; }
    const { entries, offset } = getAuditionTracks();
    if (!entries.some(track => track.volume > 0)) return;
    preview.disabled = true;
    let context;
    try {
      context = previewContext = new AudioContext();
      const session = await createSpatialAudition(context, entries, offset, points[0], intensity);
      if (context !== previewContext) return;
      const pausedForPreview = await onPreviewStart();
      if (context !== previewContext) {
        if (pausedForPreview && !applying) void onPreviewEnd();
        return;
      }
      resumeMix = pausedForPreview;
      audition = session;
      compare.classList.remove('hidden');
      setPreviewLabel(true);
      animatePreview();
    } catch (error) {
      if (context === previewContext) {
        stopPreview();
        console.error('Spatial preview failed.', error);
        outputName.textContent = t('spatial.previewFailed');
      }
    } finally {
      if (context === previewContext) preview.disabled = false;
    }
  });
  compare.addEventListener('click', () => {
    if (!audition) return;
    const bypassed = compare.getAttribute('aria-pressed') !== 'true';
    compare.setAttribute('aria-pressed', String(bypassed));
    audition.setBypass(bypassed);
  });

  const close = () => {
    if (!opened || applying) return;
    opened = false;
    product.setVisible(false);
    closeStyledDropdowns();
    stopPreview();
    clearInterval(detectionTimer);
    navigator.mediaDevices?.removeEventListener('devicechange', refreshOutput);
    window.removeEventListener('focus', refreshOutput);
    modal.classList.remove('is-open');
    trigger.focus();
    closeTimer = setTimeout(() => modal.setAttribute('aria-hidden', 'true'), 240);
  };

  trigger.addEventListener('click', () => {
    clearTimeout(closeTimer);
    opened = true;
    product.setVisible(true);
    selected = 0;
    drag = undefined;
    listenToSelectedUntil = 0;
    const saved = getInitialScene();
    points = (saved?.waypoints || DEFAULT_SPATIAL_WAYPOINTS.slice(0, 2)).slice(0, 3).map(limitSpatialPoint);
    speed = spatialSpeed(saved?.speed);
    intensity = spatialIntensity(saved?.intensity);
    refreshSettings();
    rebuildPoints();
    repaintView();
    updateModel();
    modal.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => { if (opened) modal.classList.add('is-open'); });
    find('.spatial-close').focus();
    navigator.mediaDevices?.addEventListener('devicechange', refreshOutput);
    window.addEventListener('focus', refreshOutput);
    clearInterval(detectionTimer);
    detectionTimer = setInterval(refreshOutput, 3500);
    void refreshOutput();
  });
  modal.querySelectorAll('[data-modal-close]').forEach(control => control.addEventListener('click', close));
  modal.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    if (modal.querySelector('.styled-select.is-open')) closeStyledDropdowns();
    else close();
  });
  bindModalAccessibility(modal);
  onLanguageChange(() => {
    if (!opened) return;
    updateModel();
    rebuildPoints();
    refreshSettings();
  });

  modelSelect.addEventListener('change', updateModel);
  find('#spatialResetView').addEventListener('click', () => { view = { ...DEFAULT_SPATIAL_VIEW }; repaintView(); });
  add.addEventListener('click', () => {
    const unused = DEFAULT_SPATIAL_WAYPOINTS.find(candidate => points.every(point =>
      Math.hypot(point.x - candidate.x, point.y - candidate.y, point.z - candidate.z) > 0.12));
    points.push({ ...(unused || DEFAULT_SPATIAL_WAYPOINTS[points.length]) });
    selected = points.length - 1;
    rebuildPoints();
    updatedPoint();
    pointFocus(selected);
  });
  list.addEventListener('click', event => {
    const select = event.target.closest('[data-select-point]');
    const remove = event.target.closest('[data-remove-point]');
    if (select) selected = Number(select.dataset.selectPoint);
    else if (remove && points.length > 1) {
      const index = Number(remove.dataset.removePoint);
      points.splice(index, 1);
      selected = clamp(selected - (selected > index ? 1 : 0), 0, points.length - 1);
      rebuildPoints();
      list.children[selected].querySelector('button').focus();
    }
    updatedPoint();
  });

  const local = event => new DOMPoint(event.clientX, event.clientY).matrixTransform(scene.getScreenCTM().inverse());
  scene.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    const position = local(event);
    const point = event.target.closest('[data-point]');
    if (point) {
      selected = Number(point.dataset.point);
      const projected = projectSpatial(points[selected], view);
      drag = { id: event.pointerId, point: selected, x: position.x - projected.x, y: position.y - projected.y };
      pointFocus(selected);
      updatedPoint();
    } else drag = { id: event.pointerId, x: event.clientX, y: event.clientY, ...view };
    scene.setPointerCapture(event.pointerId);
    scene.classList.add('is-dragging');
    event.preventDefault();
  });
  scene.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.point !== undefined) {
      const position = local(event);
      points[selected] = unprojectSpatial(position.x - drag.x, position.y - drag.y, points[selected].y, view);
      updatedPoint();
    } else {
      view.yaw = drag.yaw + (event.clientX - drag.x) * 0.012;
      view.pitch = clamp(drag.pitch + (event.clientY - drag.y) * 0.008, 0.22, Math.PI / 2);
      repaintView();
    }
  });
  scene.addEventListener('lostpointercapture', () => { drag = undefined; scene.classList.remove('is-dragging'); });
  layer.addEventListener('keydown', event => {
    const marker = event.target.closest('[data-point]');
    if (!marker || !['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    selected = Number(marker.dataset.point);
    const point = points[selected];
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (direction) {
      const step = event.shiftKey ? 12 : 5;
      const position = projectSpatial(point, view);
      points[selected] = unprojectSpatial(position.x + direction[0] * step, position.y + direction[1] * step, point.y, view);
    }
    updatedPoint();
  });
  height.addEventListener('input', () => {
    const current = points[selected];
    const radius = Math.max(0.047, Math.hypot(current.x, current.y, current.z));
    points[selected] = spherical(radius, angle(current), Number(height.value) * Math.PI / 180);
    updatedPoint();
  });
  distance.addEventListener('input', () => {
    const current = points[selected];
    const radius = ((Number(distance.value) - 0.65) / 9.35) ** (1 / 1.6);
    points[selected] = spherical(radius, angle(current), elevation(current));
    updatedPoint();
  });
  speedInput.addEventListener('input', () => {
    speed = spatialSpeed(Number(speedInput.value));
    refreshSettings();
  });
  intensityInput.addEventListener('input', () => {
    intensity = spatialIntensity(Number(intensityInput.value) / 100);
    refreshSettings();
  });

  apply.addEventListener('click', async () => {
    stopPreview(false);
    applying = apply.disabled = true;
    try {
      const settings = { waypoints: points.map(point => ({ ...point })), speed, intensity };
      if (await onApply(settings) !== false) {
        applying = false;
        close();
      }
    } finally {
      applying = apply.disabled = false;
    }
  });
}
