import { lucideIcon } from './lucide.js?v=1.7.13.3';

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

function makeId() {
  return globalThis.crypto?.randomUUID?.().replaceAll('-', '')
    || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Keep global timeline markers aligned on every independently zoomable track. */
export function createTimelineMarkers({
  list, tracksRoot, durationForTrack, getPlayhead, seek, formatTime,
  onChange, labelForIndex, titleForAction, emptyLabel, duplicateLabel,
}) {
  let markers = [];

  function normalize(values) {
    if (!Array.isArray(values)) return [];
    return values.slice(0, 500).flatMap(marker => {
      const time = Number(marker?.time);
      const id = typeof marker?.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(marker.id) ? marker.id : makeId();
      const label = typeof marker?.label === 'string' ? marker.label.trim().slice(0, 60) : '';
      return Number.isFinite(time) && time >= 0 && label ? [{ id, time, label }] : [];
    }).sort((left, right) => left.time - right.time || left.id.localeCompare(right.id));
  }

  function set(values, { notify = false } = {}) {
    markers = normalize(values);
    render();
    if (notify) onChange();
  }

  function commitRename(id, input, original) {
    const marker = markers.find(item => item.id === id);
    if (!marker) return render();
    const label = input.value.trim().slice(0, 60);
    if (!label) {
      input.value = original;
      input.focus();
      return;
    }
    if (label !== marker.label) {
      marker.label = label;
      onChange();
    }
    render();
  }

  function renderList() {
    if (!markers.length) {
      list.innerHTML = `<p class="timeline-marker-empty">${escapeHtml(emptyLabel())}</p>`;
      return;
    }
    list.innerHTML = markers.map(marker => `<div class="timeline-marker-chip" data-marker-chip="${marker.id}">
      <button type="button" class="timeline-marker-jump" data-marker-jump="${marker.id}" title="${escapeHtml(titleForAction('jump', marker))}">
        <span class="timeline-marker-symbol" aria-hidden="true">${lucideIcon('map-pin', { size: 14 })}</span>
        <span class="timeline-marker-copy"><span class="timeline-marker-name">${escapeHtml(marker.label)}</span><time>${escapeHtml(formatTime(marker.time))}</time></span>
      </button>
      <div class="timeline-marker-actions">
        <button type="button" class="timeline-marker-action" data-marker-rename="${marker.id}" aria-label="${escapeHtml(titleForAction('rename', marker))}" title="${escapeHtml(titleForAction('rename', marker))}">${lucideIcon('pencil', { size: 14 })}</button>
        <button type="button" class="timeline-marker-action is-danger" data-marker-delete="${marker.id}" aria-label="${escapeHtml(titleForAction('delete', marker))}" title="${escapeHtml(titleForAction('delete', marker))}">${lucideIcon('trash-2', { size: 14 })}</button>
      </div>
    </div>`).join('');

    list.querySelectorAll('[data-marker-jump]').forEach(button => button.addEventListener('click', () => {
      const marker = markers.find(item => item.id === button.dataset.markerJump);
      if (marker) seek(marker.time);
    }));
    list.querySelectorAll('[data-marker-delete]').forEach(button => button.addEventListener('click', () => {
      markers = markers.filter(marker => marker.id !== button.dataset.markerDelete);
      render();
      onChange();
    }));
    list.querySelectorAll('[data-marker-rename]').forEach(button => button.addEventListener('click', () => {
      const marker = markers.find(item => item.id === button.dataset.markerRename);
      const chip = button.closest('.timeline-marker-chip');
      if (!marker || !chip) return;
      const original = marker.label;
      const name = chip.querySelector('.timeline-marker-name');
      const input = document.createElement('input');
      input.className = 'timeline-marker-edit';
      input.type = 'text';
      input.maxLength = 60;
      input.value = original;
      input.setAttribute('aria-label', titleForAction('rename', marker));
      name.replaceWith(input);
      input.focus();
      input.select();
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); commitRename(marker.id, input, original); }
        if (event.key === 'Escape') render();
      });
      input.addEventListener('blur', () => commitRename(marker.id, input, original), { once: true });
    }));
  }

  function renderWaveformOverlays() {
    const firstTrack = tracksRoot.querySelector('[data-track]')?.dataset.track;
    tracksRoot.querySelectorAll('[data-wave-content]').forEach(content => {
      const trackName = content.dataset.waveContent;
      const duration = Number(durationForTrack(trackName)) || 0;
      let overlay = content.querySelector('.timeline-marker-overlay');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'timeline-marker-overlay';
        overlay.setAttribute('aria-hidden', 'false');
        content.append(overlay);
      }
      overlay.innerHTML = duration > 0 ? markers.filter(marker => marker.time <= duration).map(marker => {
        const position = Math.max(0, Math.min(100, marker.time / duration * 100));
        const label = trackName === firstTrack ? `<span>${escapeHtml(marker.label)}</span>` : '';
        return `<button type="button" class="timeline-marker-pin" data-wave-marker="${marker.id}" style="left:${position}%" title="${escapeHtml(`${marker.label} · ${formatTime(marker.time)}`)}" aria-label="${escapeHtml(titleForAction('jump', marker))}">${label}</button>`;
      }).join('') : '';
      overlay.querySelectorAll('[data-wave-marker]').forEach(button => {
        button.addEventListener('pointerdown', event => event.stopPropagation());
        button.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          const marker = markers.find(item => item.id === button.dataset.waveMarker);
          if (marker) seek(marker.time);
        });
      });
    });
  }

  function render() {
    renderList();
    renderWaveformOverlays();
  }

  function addAtPlayhead() {
    const time = Math.max(0, Number(getPlayhead()) || 0);
    if (markers.some(marker => Math.abs(marker.time - time) < 0.1)) return false;
    const marker = { id: makeId(), time, label: labelForIndex(markers.length + 1) };
    markers.push(marker);
    markers.sort((left, right) => left.time - right.time);
    render();
    onChange();
    return true;
  }

  function scale(factor) {
    const safeFactor = Number(factor);
    if (!Number.isFinite(safeFactor) || safeFactor <= 0 || safeFactor === 1) return;
    markers = normalize(markers.map(marker => ({ ...marker, time: marker.time * safeFactor })));
    render();
  }

  return { addAtPlayhead, get: () => markers.map(marker => ({ ...marker })), render, scale, set };
}
