import { apiJson, stemInfo, updateTaskNotice } from './audio-engine.js';
import { getLanguage, onLanguageChange, t } from './i18n.js';
import { createAnimatedModal } from './modal-manager.js';
import { reportBrowserError, userFacingError } from './ui-errors.js';

export function createRefineModal(trigger, { getSource, onApply, onAudition }) {
  const modal = document.querySelector('#refineModal');
  const find = selector => modal.querySelector(selector);
  const run = find('#refineRun'), cancel = find('#refineCancel'), apply = find('#refineApply');
  const status = find('#refineStatus'), progress = find('#refineProgress'), comparison = find('#refineComparison');
  const trackSelect = find('#refineTrack'), qualitySelect = find('#refineQuality');
  const audio = find('#refineAudio'), copyHint = find('#refineCopyHint');
  const playButton = find('#refinePlay'), seek = find('#refineSeek');
  const currentTimeOutput = find('#refineCurrentTime'), durationOutput = find('#refineDuration');
  const discard = find('#refineDiscard'), originalMixHint = find('#refineOriginalMixHint');
  const versionButtons = [...modal.querySelectorAll('[data-refine-version]')];
  let source, candidate, requestId, pollTimer, islandNotice, queuedTime = 0;
  let version = 'refined', opened = false, submitted = false, cancelling = false, applying = false;

  function shareSource(a, b) {
    return Boolean(a && b && a.projectId === b.projectId && a.jobId === b.jobId);
  }

  function refreshIsland() {
    if (!islandNotice) { updateTaskNotice('refinement', ''); return; }
    const { key, values, state, duration, interactive, error } = islandNotice;
    updateTaskNotice('refinement', error ? userFacingError(error, key) : t(key, values), {
      state, duration, onOpen: interactive ? openTask : undefined,
      actionLabel: t(state === 'complete' ? 'refine.compare' : 'refine.openTask'),
    });
  }

  function taskNotice(key, values, { state = 'progress', duration = 0, interactive = true, error } = {}) {
    islandNotice = key ? { key, values, state, duration, interactive, error } : undefined;
    refreshIsland();
  }

  function message(key, values, error = false) {
    status.textContent = t(key, values);
    status.dataset.error = String(error);
    // Progress text also includes live values and should not be retranslated as a template.
    if (!values) status.dataset.i18n = key; else delete status.dataset.i18n;
  }

  function reportProgress(key, values) {
    message(key, values);
    taskNotice(key, values);
  }

  function problem(error, fallback) {
    reportBrowserError(error, 'refinement');
    delete status.dataset.i18n;
    status.textContent = userFacingError(error, fallback);
    status.dataset.error = 'true';
  }

  function stopAudio() {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    queuedTime = 0;
    syncPlayer();
  }

  function formatPlayerTime(value) {
    if (!Number.isFinite(value) || value < 0) return '0:00';
    const seconds = Math.floor(value);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function syncPlayer() {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    if (seek) {
      seek.max = String(duration || 100);
      seek.value = String(Math.min(current, duration || 100));
      seek.disabled = !duration;
    }
    if (currentTimeOutput) currentTimeOutput.textContent = formatPlayerTime(current);
    if (durationOutput) durationOutput.textContent = formatPlayerTime(duration);
    if (playButton) {
      playButton.dataset.playing = String(!audio.paused);
      playButton.setAttribute('aria-label', t(!audio.paused ? 'refine.pause' : 'refine.play'));
      playButton.setAttribute('title', t(!audio.paused ? 'refine.pause' : 'refine.play'));
    }
  }

  const clearProgress = () => {
    clearInterval(pollTimer);
    progress.hidden = true;
  };

  function setControls() {
    const busy = Boolean(requestId);
    const sourceAvailable = Boolean(candidate && shareSource(source, getSource()));
    run.hidden = busy || Boolean(candidate);
    cancel.hidden = !busy;
    cancel.disabled = cancelling;
    qualitySelect.disabled = busy || Boolean(candidate);
    apply.hidden = !candidate;
    apply.disabled = applying || !sourceAvailable;
    discard.hidden = !candidate;
    discard.disabled = applying;
    originalMixHint.hidden = !candidate || sourceAvailable;
    comparison.hidden = !candidate;
    trackSelect.disabled = applying;
    versionButtons.forEach(button => { button.disabled = applying; });
  }

  async function cancelRequest() {
    if (!requestId || cancelling) return;
    const id = requestId;
    cancelling = true;
    setControls();
    reportProgress('refine.cancelling');
    if (!submitted) return;
    try {
      await apiJson('/api/separations/' + id + '/cancel?lang=' + getLanguage(), { method: 'POST' });
    } catch (error) {
      if (requestId !== id) return;
      cancelling = false;
      setControls();
      problem(error, 'refine.error');
      taskNotice('refine.cancelError', null, { state: 'error', error });
    }
  }

  const animated = createAnimatedModal(modal, '.changelog-close', trigger, () => {
    if (applying) return false;
    opened = false;
    stopAudio();
    return true;
  });

  function openTask(focusFrom) {
    if (opened) return;
    opened = true;
    setControls();
    if (candidate) updateAudio();
    animated.show({ focusFrom });
  }

  function resetSource(current) {
    source = current;
    version = 'refined';
    trackSelect.replaceChildren();
    copyHint.hidden = !source.projectId;
    setControls();
    message('refine.idle');
  }

  function updateAudio(nextVersion = version) {
    if (!candidate) return;
    const previousTime = audio.readyState ? audio.currentTime : queuedTime;
    const wasPlaying = !audio.paused;
    version = nextVersion;
    versionButtons.forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.refineVersion === version));
    });
    const files = version === 'original' ? source.audio : candidate.stems;
    const url = new URL(files[trackSelect.value], location.origin).href;
    if (audio.src === url) return;
    queuedTime = previousTime;
    audio.src = url;
    if (wasPlaying) void audio.play().catch(() => {});
  }

  function labelOptions() {
    const selected = trackSelect.value;
    trackSelect.replaceChildren(...Object.keys(source.audio).map(name => new Option(t(stemInfo[name].titleKey), name)));
    if (selected) trackSelect.value = selected;
  }

  async function pollProgress(id) {
    try {
      const response = await fetch('/api/separations/' + id, { cache: 'no-store' });
      if (!response.ok) return;
      const state = await response.json();
      if (requestId !== id || cancelling) return;
      if (state.status === 'queued') {
        reportProgress('refine.queued');
        return;
      }
      if (!['running', 'downloading_model', 'model_loading'].includes(state.status)) return;
      progress.hidden = false;
      if (state.status === 'model_loading') {
        progress.removeAttribute('value');
        reportProgress('refine.modelLoading');
      } else {
        progress.value = state.progress;
        reportProgress(state.status === 'running' ? 'refine.running' : 'refine.downloading', { percent: state.progress });
      }
    } catch { /* A failed status request must not interrupt the local model. */ }
  }

  trigger.addEventListener('click', () => {
    if (requestId || candidate) { openTask(); return; }
    const current = getSource();
    if (!current) return;
    if (!shareSource(source, current)) {
      taskNotice('');
      resetSource(current);
    }
    openTask();
  });

  run.addEventListener('click', async () => {
    if (requestId || !source) return;
    const current = getSource();
    if (!current) { message('refine.sourceChanged', null, true); return; }
    if (!shareSource(source, current)) resetSource(current);
    const id = requestId = crypto.randomUUID().replaceAll('-', '');
    cancelling = false;
    setControls();
    reportProgress('refine.preparing');
    progress.hidden = false;
    progress.removeAttribute('value');
    animated.close();
    try {
      // Static files can update while the existing Python process still serves the old routes.
      const schema = await apiJson('/openapi.json', { cache: 'no-store', signal: AbortSignal.timeout(3500) });
      if (cancelling) return;
      if (!schema.paths?.['/api/separations/refine']?.post) {
        message('refine.serverOutdated', null, true);
        taskNotice('refine.restartRequired', null, { state: 'error' });
        return;
      }
      const { projectId, jobId } = source;
      submitted = true;
      pollTimer = setInterval(() => void pollProgress(id), 750);
      const result = await apiJson('/api/separations/refine', {
        method: 'POST', body: JSON.stringify({
          projectId, jobId, requestId: id, language: getLanguage(),
          device: localStorage.getItem('audiosplit.computeDevice') || 'auto',
          quality: qualitySelect.value,
        }),
      });
      if (cancelling) return;
      if (!result.jobId || !Object.keys(source.audio).every(name => result.stems?.[name])) {
        message('refine.error', null, true);
        taskNotice('refine.error', null, { state: 'error' });
        return;
      }
      candidate = result;
      labelOptions();
      if (opened) updateAudio();
      message('refine.ready');
      taskNotice('refine.taskReady', null, { state: 'complete' });
    } catch (error) {
      if (!cancelling && error?.code !== 'cancelled') {
        problem(error, 'refine.error');
        taskNotice('refine.error', null, { state: 'error', error });
      }
    } finally {
      clearProgress();
      requestId = undefined;
      submitted = false;
      if (cancelling) {
        message('refine.cancelled');
        taskNotice('refine.cancelled', null, { state: 'complete', duration: 4200, interactive: false });
      }
      cancelling = false;
      setControls();
      if (opened && (document.activeElement === cancel || document.activeElement === document.body)) {
        (candidate && !apply.disabled ? apply : candidate ? discard : run).focus();
      }
    }
  });

  cancel.addEventListener('click', () => void cancelRequest());
  discard.addEventListener('click', () => {
    stopAudio();
    candidate = undefined;
    taskNotice('');
    const current = getSource();
    if (!current) { source = undefined; animated.close(); return; }
    resetSource(current);
    run.focus();
  });
  trackSelect.addEventListener('change', () => updateAudio());
  versionButtons.forEach(button => button.addEventListener('click', () => updateAudio(button.dataset.refineVersion)));
  audio.addEventListener('loadedmetadata', () => {
    audio.currentTime = Math.min(queuedTime, audio.duration);
    queuedTime = 0;
    syncPlayer();
  });
  audio.addEventListener('play', onAudition);
  audio.addEventListener('play', syncPlayer);
  audio.addEventListener('pause', syncPlayer);
  audio.addEventListener('ended', syncPlayer);
  audio.addEventListener('timeupdate', syncPlayer);
  audio.addEventListener('error', () => {
    if (candidate && audio.hasAttribute('src')) message('refine.audioError', null, true);
  });
  playButton?.addEventListener('click', () => {
    if (!audio.src) return;
    if (audio.paused) void audio.play().catch(() => message('refine.audioError', null, true));
    else audio.pause();
  });
  seek?.addEventListener('input', () => {
    if (Number.isFinite(audio.duration)) audio.currentTime = Number(seek.value);
    syncPlayer();
  });

  apply.addEventListener('click', async () => {
    if (!candidate || applying) return;
    applying = true;
    audio.pause();
    setControls();
    message('refine.applying');
    try {
      await onApply(candidate, source);
      candidate = undefined;
      source = undefined;
      taskNotice('');
      applying = false;
      animated.close();
    } catch (error) {
      problem(error, 'refine.error');
    } finally {
      applying = false;
      setControls();
    }
  });

  modal.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    animated.close();
  });
  onLanguageChange(() => {
    if (candidate) labelOptions();
    if (islandNotice && !islandNotice.duration) refreshIsland();
  });
}
