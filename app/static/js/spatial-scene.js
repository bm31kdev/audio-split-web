import { DEFAULT_SPATIAL_WAYPOINTS } from './spatial-audio.js?v=1.7.6';
import { t } from './i18n.js?v=1.7.6';
import { bindModalAccessibility } from './modal-manager.js?v=1.7.6';

const clonePoints = points => points.slice(0, 3).map(point => ({
  x: Math.max(-1, Math.min(1, Number(point.x) || 0)),
  y: Math.max(-1, Math.min(1, Number(point.y) || 0)),
  z: Math.max(-1, Math.min(1, Number(point.z) || 0)),
}));

function createAnimatedSpatialDialog(modal, trigger) {
  const dialog = modal.querySelector('.spatial-dialog');
  let closeTimer;
  const close = () => {
    if (modal.getAttribute('aria-hidden') === 'true') return;
    modal.classList.remove('is-open');
    closeTimer = setTimeout(() => {
      modal.setAttribute('aria-hidden', 'true');
      trigger?.focus();
    }, 240);
  };
  const show = () => {
    clearTimeout(closeTimer);
    modal.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => modal.classList.add('is-open'));
    modal.querySelector('.spatial-close').focus();
  };
  modal.querySelectorAll('[data-modal-close]').forEach(button => { button.addEventListener('click', close); });
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
  });
  bindModalAccessibility(modal);
  return { close, show, dialog };
}

/** Owns the draggable 3D scene and up to three source waypoints. */
export function createSpatialSceneModal(trigger, { getInitialWaypoints, onApply }) {
  const modal = document.querySelector('#spatialModal');
  const animated = createAnimatedSpatialDialog(modal, trigger);
  const scene = modal.querySelector('#spatialScene');
  const path = modal.querySelector('#spatialPath');
  const pointLayer = modal.querySelector('#spatialPointLayer');
  const list = modal.querySelector('#spatialWaypointList');
  const addButton = modal.querySelector('#spatialAddPoint');
  const applyButton = modal.querySelector('#spatialApplyButton');
  const heightInput = modal.querySelector('#spatialHeight');
  const heightOutput = modal.querySelector('#spatialHeightValue');
  let waypoints = clonePoints(DEFAULT_SPATIAL_WAYPOINTS.slice(0, 2));
  let selectedIndex = 0;
  let draggingPointer = null;

  const screenPosition = point => ({ x: 320 + point.x * 218, y: 185 + point.z * 84 - point.y * 42 });
  const sceneCoordinates = event => {
    const svgPoint = scene.createSVGPoint();
    svgPoint.x = event.clientX;
    svgPoint.y = event.clientY;
    const point = svgPoint.matrixTransform(scene.getScreenCTM().inverse());
    return { x: Math.max(-1, Math.min(1, (point.x - 320) / 218)), z: Math.max(-1, Math.min(1, (point.y - 185 + waypoints[selectedIndex].y * 42) / 84)) };
  };
  const render = () => {
    const positions = waypoints.map(screenPosition);
    const line = positions.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    path.setAttribute('d', waypoints.length > 1 ? `${line} Z` : line);
    pointLayer.innerHTML = waypoints.map((point, index) => {
      const position = positions[index];
      const selected = index === selectedIndex;
      return `<g class="spatial-source-point${selected ? ' is-selected' : ''}" data-spatial-point="${index}" transform="translate(${position.x.toFixed(1)} ${position.y.toFixed(1)})" tabindex="0" role="button" aria-label="${t('spatial.sourcePosition', { number: index + 1 })}" aria-pressed="${selected}"><circle class="spatial-source-halo" r="23"/><circle class="spatial-source-core" r="13"/><text y="4">${index + 1}</text></g>`;
    }).join('');
    list.innerHTML = waypoints.map((point, index) => `<div class="spatial-waypoint-card${index === selectedIndex ? ' is-selected' : ''}"><button class="spatial-waypoint-select" type="button" data-select-spatial-point="${index}" aria-pressed="${index === selectedIndex}"><span class="spatial-waypoint-index">${String(index + 1).padStart(2, '0')}</span><span>${t('spatial.position')}</span><small>${point.x < -0.25 ? t('spatial.left') : point.x > 0.25 ? t('spatial.right') : t('spatial.center')} · ${point.z < -0.18 ? t('spatial.front') : point.z > 0.18 ? t('spatial.back') : t('spatial.center')}</small></button>${waypoints.length > 1 ? `<button class="spatial-waypoint-remove" type="button" data-remove-spatial-point="${index}" title="${t('spatial.removePoint')}" aria-label="${t('spatial.removePosition', { number: index + 1 })}"><svg class="lucide" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>` : ''}</div>`).join('');
    addButton.disabled = waypoints.length >= 3;
    heightInput.value = String(Math.round(waypoints[selectedIndex].y * 100));
    heightOutput.value = `${heightInput.value > 0 ? '+' : ''}${heightInput.value}`;
    heightOutput.textContent = heightOutput.value;
  };

  const open = () => {
    const saved = getInitialWaypoints?.();
    waypoints = clonePoints(Array.isArray(saved) && saved.length ? saved : DEFAULT_SPATIAL_WAYPOINTS.slice(0, 2));
    if (!waypoints.length) waypoints = clonePoints(DEFAULT_SPATIAL_WAYPOINTS.slice(0, 2));
    selectedIndex = 0;
    render();
    animated.show();
  };

  trigger.addEventListener('click', open);
  addButton.addEventListener('click', () => {
    if (waypoints.length >= 3) return;
    const preset = DEFAULT_SPATIAL_WAYPOINTS[waypoints.length];
    waypoints.push({ ...preset });
    selectedIndex = waypoints.length - 1;
    render();
  });
  list.addEventListener('click', event => {
    const select = event.target.closest('[data-select-spatial-point]');
    const remove = event.target.closest('[data-remove-spatial-point]');
    if (select) selectedIndex = Number(select.dataset.selectSpatialPoint);
    else if (remove && waypoints.length > 1) {
      const index = Number(remove.dataset.removeSpatialPoint);
      waypoints.splice(index, 1);
      selectedIndex = Math.min(selectedIndex > index ? selectedIndex - 1 : selectedIndex, waypoints.length - 1);
    } else return;
    render();
  });
  pointLayer.addEventListener('click', event => {
    const point = event.target.closest('[data-spatial-point]');
    if (!point || draggingPointer !== null) return;
    selectedIndex = Number(point.dataset.spatialPoint);
    render();
  });
  pointLayer.addEventListener('pointerdown', event => {
    const point = event.target.closest('[data-spatial-point]');
    if (!point || event.button !== 0) return;
    selectedIndex = Number(point.dataset.spatialPoint);
    draggingPointer = event.pointerId;
    pointLayer.setPointerCapture(event.pointerId);
    event.preventDefault();
    render();
  });
  pointLayer.addEventListener('pointermove', event => {
    if (draggingPointer !== event.pointerId) return;
    const { x, z } = sceneCoordinates(event);
    waypoints[selectedIndex].x = x;
    waypoints[selectedIndex].z = z;
    render();
  });
  const finishDrag = event => {
    if (draggingPointer !== event.pointerId) return;
    draggingPointer = null;
    try { pointLayer.releasePointerCapture(event.pointerId); } catch {}
  };
  pointLayer.addEventListener('pointerup', finishDrag);
  pointLayer.addEventListener('pointercancel', finishDrag);
  pointLayer.addEventListener('keydown', event => {
    const point = event.target.closest('[data-spatial-point]');
    if (!point) return;
    selectedIndex = Number(point.dataset.spatialPoint);
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); render(); }
    const step = event.shiftKey ? 0.15 : 0.05;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') waypoints[selectedIndex].x = Math.max(-1, Math.min(1, waypoints[selectedIndex].x + (event.key === 'ArrowLeft' ? -step : step)));
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') waypoints[selectedIndex].z = Math.max(-1, Math.min(1, waypoints[selectedIndex].z + (event.key === 'ArrowUp' ? -step : step)));
    else return;
    event.preventDefault();
    render();
  });
  heightInput.addEventListener('input', () => {
    waypoints[selectedIndex].y = Number(heightInput.value) / 100;
    render();
  });
  applyButton.addEventListener('click', async () => {
    applyButton.disabled = true;
    try {
      const applied = await onApply(clonePoints(waypoints));
      if (applied !== false) animated.close();
    } finally {
      applyButton.disabled = false;
    }
  });

  return { open, close: animated.close };
}
