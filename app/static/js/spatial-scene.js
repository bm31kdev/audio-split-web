import { createSpatialAudition, DEFAULT_SPATIAL_STYLE, DEFAULT_SPATIAL_WAYPOINTS, hasSpatialStyle, limitSpatialPoint, MAX_SPATIAL_WAYPOINTS, ORBIT_SECONDS, spatialDistance, spatialIntensity, spatialPointAt, spatialSpeed, spatialStyle } from './spatial-audio.js?v=1.7.15.4';
import { DEFAULT_SPATIAL_VIEW, TOP_SPATIAL_VIEW, drawSpatialGrid, drawSpatialListener, projectSpatial, splitSpatialPath, unprojectSpatial } from './spatial-view.js?v=1.7.15';
import { getLanguage, onLanguageChange, t } from './i18n.js?v=1.8.10';
import { bindModalAccessibility } from './modal-manager.js?v=1.8.10';

const AXES = {
  front: { x: 0, y: 0, z: -1.20 }, back: { x: 0, y: 0, z: 1.20 },
  left: { x: -1.32, y: 0, z: 0 }, right: { x: 1.32, y: 0, z: 0 },
};
const DIRECTIONS = ['front', 'frontRight', 'right', 'backRight', 'back', 'backLeft', 'left', 'frontLeft'];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const elevation = point => Math.atan2(point.y, Math.hypot(point.x, point.z));
const angle = point => Math.hypot(point.x, point.z) < 0.00001 ? 0 : Math.atan2(point.x, -point.z);
const spherical = (radius, yaw, pitch) => ({
  x: radius * Math.cos(pitch) * Math.sin(yaw),
  y: radius * Math.sin(pitch),
  z: -radius * Math.cos(pitch) * Math.cos(yaw),
});

function describeDirection(point) {
  if (Math.hypot(point.x, point.z) < 0.08) return point.y > 0.08 ? 'above' : point.y < -0.08 ? 'below' : 'center';
  const sector = Math.round(angle(point) * 4 / Math.PI);
  return DIRECTIONS[(sector + DIRECTIONS.length) % DIRECTIONS.length];
}

export function createSpatialSceneModal(trigger, { getInitialScene, getTrackOptions, onApply, onReset, getAuditionTracks, onPreviewStart, onPreviewEnd }) {
  const modal = document.querySelector('#spatialModal');
  const find = selector => modal.querySelector(selector);
  const scene = find('#spatialScene'), grid = find('#spatialGrid'), listener = find('#spatialListener');
  const frontPath = find('#spatialFrontPath'), rearPath = find('#spatialRearPath');
  const routeHit = find('#spatialRouteHit');
  const layer = find('#spatialPointLayer'), playDot = find('#spatialPlayDot');
  const list = find('#spatialWaypointList'), add = find('#spatialAddPoint'), apply = find('#spatialApplyButton');
  const targetSelect = find('#spatialTargetTrack');
  const height = find('#spatialHeight'), distance = find('#spatialDistance');
  const speedInput = find('#spatialSpeed'), intensityInput = find('#spatialIntensity');
  const speedOutput = find('#spatialSpeedValue'), intensityOutput = find('#spatialIntensityValue');
  const styleFields = [...modal.querySelectorAll('[data-spatial-style]')].map(input => ({
    input, output: input.parentElement.querySelector('output'), key: input.dataset.spatialStyle,
  }));
  const perspectiveButton = find('#spatialPerspective'), topButton = find('#spatialTopView'), sceneHint = find('#spatialSceneHint');
  const preview = find('#spatialPreviewButton'), previewError = find('#spatialPreviewError');
  const compare = find('#spatialCompareButton');
  const reset = find('#spatialResetButton');
  const emptyScene = find('#spatialEmptyScene'), pointSettings = find('.spatial-point-settings'), motionSettings = find('.spatial-motion');
  let view = { ...DEFAULT_SPATIAL_VIEW }, topView = false;
  let points = [], bends = [], selected = 0, drag, targetTrack = 'all';
  let speed = spatialSpeed(), intensity = spatialIntensity(), style = DEFAULT_SPATIAL_STYLE;
  let closeTimer, opened = false, applying = false, previewStarting = false;
  let previewContext, audition, previewFrame, resumeMix = false, listenToSelectedUntil = 0;
  let previewPhase = 0, previewTime = 0;

  const pointFocus = index => layer.querySelector(`[data-point="${index}"]`)?.focus();
  const formatMeters = meters => `${meters.toLocaleString(getLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m`;
  const percent = value => value.toLocaleString(getLanguage(), { style: 'percent' });
  const auditionSettings = () => ({ intensity, ...style });
  function syncButtons() {
    reset.disabled = applying || previewStarting;
    preview.disabled = apply.disabled = reset.disabled || !points.length;
    add.disabled = applying || previewStarting || points.length >= MAX_SPATIAL_WAYPOINTS;
    targetSelect.disabled = applying || previewStarting;
  }
  function syncTrackOptions() {
    const tracks = getTrackOptions();
    if (targetTrack !== 'all' && !tracks.some(track => track.name === targetTrack)) targetTrack = 'all';
    targetSelect.replaceChildren(
      new Option(t('spatial.allTracks'), 'all'),
      ...tracks.map(track => new Option(track.label, track.name)),
    );
    targetSelect.value = targetTrack;
  }
  const refreshSettings = () => {
    speedInput.value = speed;
    intensityInput.value = Math.round(intensity * 100);
    speedOutput.value = `${speed.toLocaleString(getLanguage())}×`;
    intensityOutput.value = percent(intensity);
    for (const { input, output, key } of styleFields) {
      const value = style[key];
      input.value = key === 'gainDb' ? value : Math.round(value * 100);
      output.value = key === 'gainDb'
        ? `${value.toLocaleString(getLanguage(), { signDisplay: 'exceptZero' })} dB` : percent(value);
    }
  };
  const updatedPoint = () => {
    listenToSelectedUntil = performance.now() + 650;
    paint();
  };
  function paint() {
    const route = points.length > 1
      ? Array.from({ length: 97 }, (_, index) => spatialPointAt(points, index / 96, style.transition, bends)) : [];
    const routePath = route.map((point, index) => {
      const projected = projectSpatial(point, view);
      return `${index ? 'L' : 'M'}${projected.x.toFixed(1)},${projected.y.toFixed(1)}`;
    }).join(' ');
    const { rear } = splitSpatialPath(route, view);
    // Keep the entire route as the stable base stroke. The rear segment is
    // only a depth cue; splitting the primary line at camera-plane crossings
    // could leave a bent path looking empty while the user is dragging it.
    frontPath.setAttribute('d', routePath);
    rearPath.setAttribute('d', rear);
    routeHit.setAttribute('d', routePath);
    routeHit.setAttribute('aria-disabled', String(points.length < 2));
    [...layer.children].forEach((node, index) => {
      const point = points[index], position = projectSpatial(point, view);
      const ground = projectSpatial({ ...point, y: 0 }, view);
      const dx = ground.x - position.x, dy = ground.y - position.y;
      node.classList.toggle('is-selected', index === selected);
      node.classList.toggle('is-below', point.y < 0);
      node.setAttribute('aria-pressed', String(index === selected));
      const stem = node.querySelector('.spatial-stem');
      stem.setAttribute('x2', dx);
      stem.setAttribute('y2', dy);
      const anchor = node.querySelector('.spatial-anchor');
      anchor.setAttribute('cx', dx);
      anchor.setAttribute('cy', dy);
      node.setAttribute('transform', `translate(${position.x} ${position.y})`);
      const card = list.children[index];
      card.classList.toggle('is-selected', index === selected);
      card.querySelector('[data-select-point]').setAttribute('aria-pressed', String(index === selected));
      card.querySelector('.spatial-waypoint-direction').textContent = t(`spatial.${describeDirection(point)}`);
      card.querySelector('small').textContent = formatMeters(spatialDistance(point));
    });
    const current = points[selected];
    if (!current) return;
    const degrees = Math.round(elevation(current) * 180 / Math.PI);
    const meters = spatialDistance(current);
    height.value = degrees;
    distance.value = meters;
    find('#spatialHeightValue').value = `${degrees > 0 ? '+' : ''}${degrees}°`;
    find('#spatialDistanceValue').value = formatMeters(meters);
  }

  function repaintView() {
    drawSpatialGrid(grid, view);
    drawSpatialListener(listener, view);
    for (const label of find('#spatialAxes').children) {
      const { x, y } = projectSpatial(AXES[label.dataset.axis], view);
      label.setAttribute('x', x);
      label.setAttribute('y', y + 3);
    }
    paint();
  }

  function changeView(fromAbove) {
    topView = fromAbove;
    view = { ...(topView ? TOP_SPATIAL_VIEW : DEFAULT_SPATIAL_VIEW) };
    perspectiveButton.setAttribute('aria-pressed', String(!topView));
    topButton.setAttribute('aria-pressed', String(topView));
    scene.classList.toggle('is-top-view', topView);
    sceneHint.dataset.i18n = topView ? 'spatial.pointHint' : 'spatial.cameraHint';
    sceneHint.textContent = t(sceneHint.dataset.i18n);
    repaintView();
  }

  function rebuildPoints() {
    layer.innerHTML = points.map((_, index) => `
      <g class="spatial-source-point" data-point="${index}" tabindex="0" role="button"
         aria-label="${t('spatial.sourcePosition', { number: index + 1 })}">
        <line class="spatial-stem" x1="0" y1="0"/>
        <circle class="spatial-anchor" r="3"/>
        <circle class="spatial-source-halo" r="19"/>
        <circle class="spatial-source-core" r="12"/>
        <text y="4">${index + 1}</text>
      </g>`).join('');
    list.innerHTML = points.map((_, index) => `
      <div class="spatial-waypoint-card">
        <button class="spatial-waypoint-select" type="button" data-button-variant="modal" data-select-point="${index}">
          <b>${index + 1}</b>
          <span class="spatial-waypoint-copy">
            <span class="spatial-waypoint-direction"></span>
            <small></small>
          </span>
        </button>
        ${points.length > 1 ? `
          <button class="spatial-waypoint-remove" type="button" data-button-variant="danger" data-button-size="small-icon" data-remove-point="${index}"
                  aria-label="${t('spatial.removePosition', { number: index + 1 })}">
            <svg class="lucide" viewBox="0 0 24 24" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg>
          </button>` : ''}
      </div>`).join('');
    emptyScene.hidden = points.length > 0;
    list.hidden = pointSettings.hidden = motionSettings.hidden = !points.length;
    speedInput.disabled = points.length < 2;
    find('#spatialTransition').disabled = points.length < 2;
    syncButtons();
    paint();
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
    previewStarting = false;
    syncButtons();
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
      ? points[selected] : spatialPointAt(points, previewPhase, style.transition, bends);
    audition.setPosition(position, auditionSettings());
    const projected = projectSpatial(position, view);
    playDot.setAttribute('cx', projected.x);
    playDot.setAttribute('cy', projected.y);
    playDot.classList.toggle('is-playing', compare.getAttribute('aria-pressed') !== 'true');
    previewFrame = requestAnimationFrame(animatePreview);
  }

  preview.addEventListener('click', async () => {
    if (!points.length) return;
    if (previewContext) { stopPreview(); return; }
    previewError.hidden = true;
    const { entries, offset } = getAuditionTracks(targetTrack);
    if (!entries.some(track => track.volume > 0)) return;
    previewStarting = true;
    syncButtons();
    let context;
    try {
      context = previewContext = new AudioContext();
      const session = await createSpatialAudition(context, entries, offset, points[0], auditionSettings());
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
        previewError.hidden = false;
      }
    } finally {
      if (context === previewContext) {
        previewStarting = false;
        syncButtons();
      }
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
    stopPreview();
    modal.classList.remove('is-open');
    trigger.focus();
    closeTimer = setTimeout(() => modal.setAttribute('aria-hidden', 'true'), 240);
  };

  function loadScene(saved) {
    selected = 0;
    drag = undefined;
    previewError.hidden = true;
    listenToSelectedUntil = 0;
    points = (saved?.waypoints || []).slice(0, MAX_SPATIAL_WAYPOINTS).map(limitSpatialPoint);
    bends = points.map((_, index) => {
      const bend = saved?.bends?.[index];
      return bend ? {
        x: clamp(Number(bend.x) || 0, -0.7, 0.7),
        y: clamp(Number(bend.y) || 0, -0.7, 0.7),
        z: clamp(Number(bend.z) || 0, -0.7, 0.7),
      } : { x: 0, y: 0, z: 0 };
    });
    speed = saved ? spatialSpeed(saved.speed) : 1.5;
    intensity = spatialIntensity(saved?.intensity);
    style = hasSpatialStyle(saved) ? spatialStyle(saved) : DEFAULT_SPATIAL_STYLE;
    refreshSettings();
    rebuildPoints();
  }

  trigger.addEventListener('click', () => {
    clearTimeout(closeTimer);
    opened = true;
    syncTrackOptions();
    loadScene(getInitialScene(targetTrack));
    repaintView();
    modal.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => { if (opened) modal.classList.add('is-open'); });
    find('.spatial-close').focus();
  });
  modal.querySelectorAll('[data-modal-close]').forEach(control => control.addEventListener('click', close));
  modal.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    close();
  });
  bindModalAccessibility(modal);
  onLanguageChange(() => {
    if (!opened) return;
    syncTrackOptions();
    rebuildPoints();
    refreshSettings();
  });

  targetSelect.addEventListener('change', () => {
    targetTrack = targetSelect.value || 'all';
    stopPreview();
    loadScene(getInitialScene(targetTrack));
    repaintView();
  });

  perspectiveButton.addEventListener('click', () => changeView(false));
  topButton.addEventListener('click', () => changeView(true));
  add.addEventListener('click', () => {
    if (points.length >= MAX_SPATIAL_WAYPOINTS) return;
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
  function closestRoutePosition(position) {
    let closest, closestProgress = 0, closestDistance = Infinity;
    for (let sample = 0; sample <= 96; sample += 1) {
      const progress = sample / 96;
      const candidate = spatialPointAt(points, progress, style.transition, bends);
      const projected = projectSpatial(candidate, view);
      const distance = (projected.x - position.x) ** 2 + (projected.y - position.y) ** 2;
      if (distance < closestDistance) {
        closest = candidate;
        closestProgress = progress;
        closestDistance = distance;
      }
    }
    const segment = Math.min(points.length - 1, Math.floor((closestProgress % 1) * points.length));
    return { point: closest, segment };
  }

  routeHit.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) || points.length < 2) return;
    event.preventDefault();
    const segment = Math.min(points.length - 1, Number(routeHit.dataset.segment) || 0);
    const current = bends[segment] || { x: 0, y: 0, z: 0 };
    const step = event.shiftKey ? 0.12 : 0.04;
    const axis = event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? 'x' : 'y';
    const sign = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1;
    bends[segment] = { ...current, [axis]: clamp(current[axis] + sign * step, -0.7, 0.7) };
    updatedPoint();
  });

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
    } else if (event.target.closest('#spatialRouteHit')) {
      if (points.length < 2) return;
      const waypoint = closestRoutePosition(position);
      routeHit.dataset.segment = waypoint.segment;
      drag = {
        id: event.pointerId,
        curveSegment: waypoint.segment,
        start: unprojectSpatial(position.x, position.y, 0, view),
        base: { ...(bends[waypoint.segment] || { x: 0, y: 0, z: 0 }) },
      };
      updatedPoint();
    } else {
      if (topView) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, ...view };
    }
    scene.setPointerCapture(event.pointerId);
    scene.classList.add('is-dragging');
    event.preventDefault();
  });
  scene.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.point !== undefined) {
      const position = local(event);
      const pointIndex = drag.point;
      points[pointIndex] = unprojectSpatial(position.x - drag.x, position.y - drag.y, points[pointIndex].y, view);
      updatedPoint();
    } else if (drag.curveSegment !== undefined) {
      const position = local(event);
      const current = unprojectSpatial(position.x, position.y, 0, view);
      const segment = drag.curveSegment;
      bends[segment] = {
        x: clamp(drag.base.x + (current.x - drag.start.x) * 1.8, -0.7, 0.7),
        y: clamp(drag.base.y + (current.y - drag.start.y) * 1.8, -0.7, 0.7),
        z: clamp(drag.base.z + (current.z - drag.start.z) * 1.8, -0.7, 0.7),
      };
      updatedPoint();
    } else {
      view.yaw = drag.yaw + (event.clientX - drag.x) * 0.012;
      view.pitch = clamp(drag.pitch + (event.clientY - drag.y) * 0.008, 0.35, 1.4);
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
  for (const { input, key } of styleFields) {
    input.addEventListener('input', () => {
      const value = input.valueAsNumber;
      style = spatialStyle({ ...style, [key]: key === 'gainDb' ? value : value / 100 });
      refreshSettings();
      paint();
    });
  }

  function setBusy(busy) {
    applying = busy;
    syncButtons();
  }

  reset.addEventListener('click', async () => {
    const resumePlayback = resumeMix;
    setBusy(true);
    stopPreview(false);
    try {
      if (await onReset(targetTrack) !== false) {
        loadScene(getInitialScene(targetTrack));
        changeView(false);
      }
      if (resumePlayback) await onPreviewEnd();
    } finally {
      setBusy(false);
      reset.focus();
    }
  });

  apply.addEventListener('click', async () => {
    if (!points.length) return;
    stopPreview(false);
    setBusy(true);
    try {
      const settings = { targetTrack, waypoints: points.map(point => ({ ...point })), bends: bends.map(point => ({ ...point })), speed, ...auditionSettings() };
      if (await onApply(settings) !== false) {
        setBusy(false);
        close();
      }
    } finally {
      setBusy(false);
    }
  });
}
