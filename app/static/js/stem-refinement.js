import { apiJson, stemInfo } from './audio-engine.js?v=1.7.13';
import { getLanguage, onLanguageChange, t } from './i18n.js?v=1.7.13';
import { createAnimatedModal } from './modal-manager.js?v=1.7.13';
import { userFacingError } from './ui-errors.js?v=1.7.13';

export function createRefineModal(trigger, { getSource, onApply, onAudition }) {
  const modal = document.querySelector('#refineModal');
  const find = selector => modal.querySelector(selector);
  const run = find('#refineRun'), cancel = find('#refineCancel'), apply = find('#refineApply');
  const status = find('#refineStatus'), progress = find('#refineProgress'), comparison = find('#refineComparison');
  const trackSelect = find('#refineTrack'), audio = find('#refineAudio'), copyHint = find('#refineCopyHint');
  const versionButtons = [...modal.querySelectorAll('[data-refine-version]')];
  let source, candidate, requestId, pollTimer, queuedTime = 0;
  let version = 'refined', cancelling = false, applying = false;

  function message(key, values, error = false) {
    status.textContent = t(key, values);
    status.dataset.error = String(error);
    // Progress text also includes live values and should not be retranslated as a template.
    if (!values) status.dataset.i18n = key; else delete status.dataset.i18n;
  }

  function problem(error, fallback) {
    delete status.dataset.i18n;
    status.textContent = userFacingError(error, fallback);
    status.dataset.error = 'true';
  }

  function stopAudio() {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    queuedTime = 0;
  }

  const clearProgress = () => {
    clearInterval(pollTimer);
    progress.hidden = true;
  };

  function setControls() {
    const busy = Boolean(requestId);
    run.hidden = busy || Boolean(candidate);
    cancel.hidden = !busy;
    cancel.disabled = cancelling;
    apply.hidden = !candidate;
    apply.disabled = applying;
    comparison.hidden = !candidate;
    trackSelect.disabled = applying;
    versionButtons.forEach(button => { button.disabled = applying; });
  }

  async function cancelRequest() {
    if (!requestId || cancelling) return;
    const id = requestId;
    cancelling = true;
    setControls();
    message('refine.cancelling');
    try {
      await apiJson('/api/separations/' + id + '/cancel?lang=' + getLanguage(), { method: 'POST' });
    } catch (error) {
      if (requestId !== id) return;
      cancelling = false;
      setControls();
      problem(error, 'refine.error');
    }
  }

  const animated = createAnimatedModal(modal, '.changelog-close', trigger, () => {
    if (applying) return false;
    if (requestId) { void cancelRequest(); return false; }
    stopAudio();
    candidate = undefined;
    return true;
  });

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
        message('refine.queued');
        return;
      }
      if (!['running', 'downloading_model', 'model_loading'].includes(state.status)) return;
      progress.hidden = false;
      if (state.status === 'model_loading') {
        progress.removeAttribute('value');
        message('refine.modelLoading');
      } else {
        progress.value = state.progress;
        message(state.status === 'running' ? 'refine.running' : 'refine.downloading', { percent: state.progress });
      }
    } catch { /* A failed status request must not interrupt the local model. */ }
  }

  trigger.addEventListener('click', () => {
    source = getSource();
    if (!source) return;
    candidate = undefined;
    version = 'refined';
    trackSelect.replaceChildren();
    copyHint.hidden = !source.projectId;
    setControls();
    message('refine.idle');
    animated.show();
  });

  run.addEventListener('click', async () => {
    if (requestId || !source) return;
    const id = requestId = crypto.randomUUID().replaceAll('-', '');
    cancelling = false;
    setControls();
    cancel.focus();
    message('refine.preparing');
    progress.hidden = false;
    progress.removeAttribute('value');
    pollTimer = setInterval(() => void pollProgress(id), 750);
    try {
      const { projectId, jobId } = source;
      const result = await apiJson('/api/separations/refine', {
        method: 'POST', body: JSON.stringify({ projectId, jobId, requestId: id, language: getLanguage() }),
      });
      if (cancelling) { message('refine.cancelled'); return; }
      if (!result.jobId || !Object.keys(source.audio).every(name => result.stems?.[name])) {
        message('refine.error', null, true);
        return;
      }
      candidate = result;
      labelOptions();
      updateAudio();
      message('refine.ready');
    } catch (error) {
      if (cancelling) message('refine.cancelled');
      else problem(error, 'refine.error');
    } finally {
      clearProgress();
      requestId = undefined;
      cancelling = false;
      setControls();
      (candidate ? apply : run).focus();
    }
  });

  cancel.addEventListener('click', () => void cancelRequest());
  trackSelect.addEventListener('change', () => updateAudio());
  versionButtons.forEach(button => button.addEventListener('click', () => updateAudio(button.dataset.refineVersion)));
  audio.addEventListener('loadedmetadata', () => {
    audio.currentTime = Math.min(queuedTime, audio.duration);
    queuedTime = 0;
  });
  audio.addEventListener('play', onAudition);
  audio.addEventListener('error', () => {
    if (candidate && audio.hasAttribute('src')) message('refine.audioError', null, true);
  });

  apply.addEventListener('click', async () => {
    if (!candidate || applying) return;
    applying = true;
    audio.pause();
    setControls();
    message('refine.applying');
    try {
      await onApply(candidate, source);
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
  onLanguageChange(() => { if (candidate) labelOptions(); });
}
