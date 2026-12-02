import { getLanguage, onLanguageChange } from '../i18n.js?v=1.8.11';

export function createTaskIsland({ $, getPlaybackSnapshot, timelineDuration, formatTime }) {
  const islandTasks = new Map();
  const islandTaskTimers = new Map();
  let islandExpanded = false;
  let playbackLabel = '';
  let playbackIslandTimer = null;
  function autosaveNotice(state, detail = '') {
    const english = getLanguage() === 'en';
    const messages = {
      ready: english ? 'Autosave active · every 10 seconds' : 'Sauvegarde auto active · toutes les 10 s',
      waiting: english ? 'Save this project once to enable autosave.' : 'Enregistre le projet une fois pour activer la sauvegarde auto.',
      dirty: english ? 'Changes pending · autosave in 10 seconds' : 'Modifications en attente · sauvegarde auto sous 10 s',
      saving: english ? 'Saving project…' : 'Sauvegarde du projet…',
      saved: english ? `Project saved at ${detail}` : `Projet sauvegardé à ${detail}`,
      error: english ? 'Autosave failed. Your changes are still pending; try Save again.' : 'Échec de la sauvegarde auto. Vos changements restent en attente ; réessayez d’enregistrer.',
      manualError: english ? 'Could not save the project. Your changes are still pending; try again.' : 'Impossible d’enregistrer le projet. Vos changements restent en attente ; réessayez.',
      networkError: english ? 'AudioSplit local server is unreachable. Changes remain pending; keep this page open and autosave will retry.' : 'Le serveur local AudioSplit ne répond pas. Vos changements restent en attente ; gardez cette page ouverte, la sauvegarde réessaiera.',
    };
    const message = messages[state] || detail;
    if (state === 'ready') return updateTaskNotice('autosave', '');
    const completed = state === 'saved';
    updateTaskNotice('autosave', message, {
      state: state === 'saving' ? 'saving' : state === 'dirty' ? 'dirty' : state === 'waiting' ? 'waiting' : completed ? 'complete' : 'error',
      duration: completed ? 4500 : ['error', 'manualError'].includes(state) ? 7000 : 0,
    });
  }
  function markProjectDirty() { window.dispatchEvent(new Event('audiosplit:project-dirty')); }
  function clockTime() { return new Intl.DateTimeFormat(getLanguage() === 'en' ? 'en-US' : 'fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date()); }

  const islandStateLabel = state => {
    const english = getLanguage() === 'en';
    return ({
      progress: english ? 'In progress' : 'En cours',
      saving: english ? 'Saving' : 'En cours',
      dirty: english ? 'Pending' : 'En attente',
      waiting: english ? 'Waiting' : 'En attente',
      complete: english ? 'Complete' : 'Terminé',
      error: english ? 'Failed' : 'Échec',
      networkError: english ? 'Offline' : 'Hors ligne',
      playing: english ? 'Playing' : 'Lecture',
      paused: english ? 'Paused' : 'En pause',
    })[state] || (english ? 'Notice' : 'Info');
  };
  function renderTaskIsland() {
    const island = $('#status'), message = $('#statusText'), more = $('#statusMoreButton');
    if (!island || !message || !more) return;
    // Keep equal-priority tasks in their insertion order instead of making the island jump on every update.
    const tasks = [...islandTasks.values()].sort((a, b) => b.priority - a.priority);
    const primary = tasks[0];
    const secondary = tasks[1];
    const english = getLanguage() === 'en';
    const primaryMessage = primary?.message || '';
    if (message.textContent !== primaryMessage) message.textContent = primaryMessage;
    bindIslandAction($('#statusActionButton'), primary);
    island.setAttribute('aria-label', primary?.message || (english ? 'AudioSplit Studio is ready' : 'AudioSplit Studio est prêt'));
    island.classList.toggle('is-idle', !primary);
    island.classList.toggle('is-active', Boolean(primary));
    island.classList.toggle('is-expanded', islandExpanded && tasks.length > 1);
    island.classList.toggle('is-progress', primary?.state === 'progress' || primary?.state === 'dirty');
    island.classList.toggle('is-saving', primary?.state === 'saving');
    island.classList.toggle('is-error', primary?.state === 'error' || primary?.state === 'networkError');
    island.classList.toggle('is-complete', primary?.state === 'complete');
    island.classList.toggle('is-playing', primary?.state === 'playing');
    island.classList.toggle('is-paused', primary?.state === 'paused');
    island.classList.toggle('has-secondary-task', Boolean(secondary));
    island.title = primary?.message || (english ? 'AudioSplit Studio is ready' : 'AudioSplit Studio est prêt');
    const progressBar = $('#statusProgressBar');
    if (progressBar) {
      const match = primary?.message.match(/(\d+(?:[.,]\d+)?)\s*%/);
      const messageProgress = match ? Number(match[1].replace(',', '.')) : null;
      const progress = Number.isFinite(primary?.progress) ? primary.progress : messageProgress;
      progressBar.style.width = progress === null ? '14%' : `${Math.max(0, Math.min(100, progress))}%`;
      island.classList.toggle('is-indeterminate', Boolean(primary?.state === 'progress' && progress === null));
    }

    const hasSecondary = Boolean(secondary);
    more.classList.toggle('is-visible', hasSecondary);
    more.classList.toggle('is-absorbing', !hasSecondary);
    more.setAttribute('aria-hidden', String(!hasSecondary));
    more.tabIndex = hasSecondary ? 0 : -1;
    if (!hasSecondary && document.activeElement === more) more.blur();
    more.dataset.taskState = secondary?.state || '';
    const glyphs = {
      progress: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      saving: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
      dirty: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
      waiting: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      playing: '<path d="M4 10v4m4-8v12m4-15v18m4-14v10m4-7v4"/>',
      paused: '<path d="M8 5v14M16 5v14"/>',
      complete: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
      error: '<path d="M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/>',
    };
    const secondaryGlyph = $('#statusSecondaryGlyph');
    const secondaryState = secondary?.state === 'networkError' ? 'error' : secondary?.state || 'default';
    if (secondaryGlyph && secondaryGlyph.dataset.state !== secondaryState) {
      secondaryGlyph.innerHTML = `<svg viewBox="0 0 24 24">${glyphs[secondary?.state] || '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>'}</svg>`;
      secondaryGlyph.dataset.state = secondaryState;
    }
    const extraCount = Math.max(0, tasks.length - 2);
    more.title = secondary?.message || '';
    more.setAttribute('aria-label', secondary
      ? (english ? `Next: ${secondary.message}${extraCount ? `. ${extraCount} more tasks` : ''}. Show activity` : `Ensuite : ${secondary.message}${extraCount ? `. ${extraCount} autre${extraCount > 1 ? 's' : ''} tâche${extraCount > 1 ? 's' : ''}` : ''}. Afficher l’activité`)
      : (english ? 'Show studio activity' : 'Afficher l’activité du studio'));
    more.setAttribute('aria-expanded', String(islandExpanded && tasks.length > 1));
    const details = $('#statusDetails'), list = $('#statusTaskList'), title = $('#statusDetailsTitle');
    if (details && list && title) {
      title.textContent = english ? 'Studio activity' : 'Activité du studio';
      details.setAttribute('aria-label', title.textContent);
      const detailsOpen = islandExpanded && tasks.length > 1;
      details.classList.toggle('is-open', detailsOpen);
      details.setAttribute('aria-hidden', String(!detailsOpen));
      details.inert = !detailsOpen;
      const existingRows = new Map([...list.children].map(row => [row.dataset.taskId, row]));
      tasks.forEach((task, index) => {
        let row = existingRows.get(task.id);
        if (!row) {
          row = document.createElement('div');
          row.dataset.taskId = task.id;
          const light = document.createElement('span');
          light.className = 'dynamic-island-task-light';
          light.setAttribute('aria-hidden', 'true');
          const text = document.createElement('span');
          text.className = 'dynamic-island-task-text';
          const state = document.createElement('span');
          state.className = 'dynamic-island-task-state';
          const action = document.createElement('button');
          action.type = 'button';
          action.className = 'dynamic-island-action';
          action.setAttribute('aria-haspopup', 'dialog');
          action.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
          row.append(light, text, state, action);
        }
        const rowClass = `dynamic-island-task is-${task.state}`;
        if (row.className !== rowClass) row.className = rowClass;
        const rowText = row.querySelector('.dynamic-island-task-text');
        if (rowText.textContent !== task.message) rowText.textContent = task.message;
        const rowState = row.querySelector('.dynamic-island-task-state');
        const stateLabel = islandStateLabel(task.state);
        if (rowState.textContent !== stateLabel) rowState.textContent = stateLabel;
        bindIslandAction(row.querySelector('.dynamic-island-action'), task);
        const currentRow = list.children[index];
        if (currentRow !== row) list.insertBefore(row, currentRow || null);
        existingRows.delete(task.id);
      });
      existingRows.forEach(row => row.remove());
    }
  }
  function bindIslandAction(button, task) {
    if (!button) return;
    button.hidden = !task?.onOpen;
    if (!task?.onOpen) { button.onclick = null; return; }
    button.setAttribute('aria-label', `${task.actionLabel} · ${task.message}`);
    button.title = task.actionLabel;
    button.onclick = () => {
      islandExpanded = false;
      renderTaskIsland();
      task.onOpen(button.id === 'statusActionButton' ? button : $('#statusMoreButton'));
    };
  }

  function updateTaskNotice(id, message, { state = 'progress', duration = 0, progress = null, onOpen, actionLabel } = {}) {
    const timer = islandTaskTimers.get(id);
    if (timer) clearTimeout(timer);
    islandTaskTimers.delete(id);
    if (!message) islandTasks.delete(id);
    else {
      const priority = onOpen && state === 'complete' ? 85
        : ({ progress: 100, saving: 90, error: 80, playing: 75, paused: 75, dirty: 70, complete: 60, waiting: 20 })[state] || 50;
      islandTasks.set(id, { id, message, state, priority, progress, onOpen, actionLabel });
      if (duration > 0) islandTaskTimers.set(id, setTimeout(() => {
        islandTasks.delete(id);
        islandTaskTimers.delete(id);
        if (![...islandTasks.values()].some(task => task.id === id)) islandExpanded = false;
        renderTaskIsland();
      }, duration));
    }
    if (islandTasks.size < 2) islandExpanded = false;
    renderTaskIsland();
  }
  function playbackTaskMessage(state) {
    const english = getLanguage() === 'en';
    const title = playbackLabel || (english ? 'Current mix' : 'Mix actuel');
    const duration = timelineDuration();
    const playback = getPlaybackSnapshot();
    const offset = state === 'playing' && playback.audioCtx ? Math.max(0, playback.audioCtx.currentTime - playback.playStartedAt) : playback.playheadOffset;
    return state === 'playing'
      ? `${title} · ${formatTime(offset)} / ${formatTime(duration)}`
      : `${title} · ${english ? 'Paused' : 'En pause'} · ${formatTime(offset)}`;
  }
  function refreshPlaybackTask(state) {
    if (state !== 'playing' && state !== 'paused') return updateTaskNotice('playback', '');
    const duration = timelineDuration();
    const playback = getPlaybackSnapshot();
    const offset = state === 'playing' && playback.audioCtx ? Math.max(0, playback.audioCtx.currentTime - playback.playStartedAt) : playback.playheadOffset;
    const progress = duration > 0 ? Math.min(100, offset / duration * 100) : 0;
    updateTaskNotice('playback', playbackTaskMessage(state), { state, progress });
  }
  function syncPlaybackTask(state) {
    if (playbackIslandTimer) clearInterval(playbackIslandTimer);
    playbackIslandTimer = null;
    refreshPlaybackTask(state);
    if (state === 'playing') playbackIslandTimer = setInterval(() => refreshPlaybackTask('playing'), 1000);
  }
  function setPlaybackLabel(label) {
    playbackLabel = String(label || '').trim();
    if (getPlaybackSnapshot().playing) refreshPlaybackTask(getPlaybackSnapshot().paused ? 'paused' : 'playing');
  }
  $('#statusMoreButton')?.addEventListener('click', () => {
    islandExpanded = !islandExpanded;
    renderTaskIsland();
  });
  document.addEventListener('pointerdown', event => {
    if (!islandExpanded || $('#status')?.contains(event.target)) return;
    islandExpanded = false;
    renderTaskIsland();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !islandExpanded) return;
    islandExpanded = false;
    renderTaskIsland();
  });
  renderTaskIsland();
  onLanguageChange(() => { renderTaskIsland(); if (getPlaybackSnapshot().playing) refreshPlaybackTask(getPlaybackSnapshot().paused ? 'paused' : 'playing'); });
  function status(message, error = false, persistent = false) {
    if (!message) return updateTaskNotice(persistent ? 'operation' : 'notice', '');
    updateTaskNotice(persistent ? 'operation' : 'notice', message, {
      state: persistent ? (error ? 'error' : 'progress') : (error ? 'error' : 'complete'),
      duration: persistent ? 0 : error ? 6000 : 3600,
    });
  }

  return { autosaveNotice, markProjectDirty, clockTime, updateTaskNotice, setPlaybackLabel, syncPlaybackTask, status };
}
