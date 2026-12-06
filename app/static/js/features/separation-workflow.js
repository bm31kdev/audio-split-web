import {
  $, tracks, MAX_DECODED_STEM_BYTES, status, startSeparationProgressPolling,
  stopSeparationProgressPolling, ensureAudioContext, getAudioContext, stemInfo,
  setTransportState, setPlaybackLabel, ensureAutomation, drawWaveform,
  refreshAutomation, apiJson, uploadFormDataWithProgress,
} from '../audio-engine.js';
import { getLanguage, t } from '../i18n.js';
import { reportBrowserError, StudioUiError, userFacingError } from '../ui-errors.js';

export function createSeparationWorkflow({ state, deps }) {
  const {
    confirmCurrentMixReplacement, normalizeSeparationEngine, getSavedSeparationEngine,
    clearMixerForReplacement, defaultPitchTrack, setTransformInputs, renderTracks,
    undoHistory, showAppPage, syncTransformUi, autosaveNotice, updateStudioProjectButton,
  } = deps;

  async function separateAudio() {
    const file = $('#fileInput').files[0];
    if (!file) return;
    const fileAnalysisPromise = state.currentAnalysisFile === file ? state.analysisPromise : Promise.resolve(null);
    const button = $('#separateButton');
    if (button.disabled) return;
    button.disabled = true;
    if (!(await confirmCurrentMixReplacement())) {
      button.disabled = !$('#fileInput').files[0];
      return;
    }
    const cacheButton = $('#clearCacheButton');
    const cancelButton = $('#cancelSeparationButton');
    const mode = document.querySelector('input[name="splitMode"]:checked').value;
    const engine = mode === 'six_stems' ? 'htdemucs_6s' : normalizeSeparationEngine($('#separationEngineSelect')?.value || getSavedSeparationEngine());
    let computeDevice = 'auto';
    try { computeDevice = localStorage.getItem('audiosplit.computeDevice') || 'auto'; } catch { /* use automatic device selection */ }
    if (cacheButton) cacheButton.disabled = true;
    state.separationCancelRequested = false;
    state.activeSeparationRequestId = window.crypto?.randomUUID
      ? window.crypto.randomUUID().replaceAll('-', '')
      : Array.from(window.crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
    const requestId = state.activeSeparationRequestId;
    syncTransformUi();
    cancelButton.disabled = false;
    cancelButton.classList.remove('hidden');
    startSeparationProgressPolling(requestId);
    const engineNames = { mdx: 'MDX', mdx_fast: 'MDX rapide', mdx_extra: 'MDX Extra', mdx_extra_fast: 'MDX Extra rapide', htdemucs: 'HTDemucs', htdemucs_fast: 'HTDemucs rapide', htdemucs_ft: 'HTDemucs FT', hdemucs_mmi: 'HDemucs MMI', htdemucs_6s: 'HTDemucs 6 pistes (expérimental)' };
    status(t('status.separatingEngine', { engine: engineNames[engine] }), false, true);
    const form = new FormData();
    form.append('file', file);
    form.append('mode', mode);
    form.append('engine', engine);
    form.append('device', computeDevice);
    form.append('language', getLanguage());
    form.append('request_id', requestId);

    try {
      status(t('status.uploadingProgress', { percent: 0 }), false, true);
      const data = await uploadFormDataWithProgress('/api/separate', form, percent => {
        status(percent >= 100 ? t('status.uploadReceived') : t('status.uploadingProgress', { percent }), false, true);
      });
      stopSeparationProgressPolling();
      cancelButton.disabled = true;
      cancelButton.classList.add('hidden');
      const estimatedDecodedBytes = data.duration * 44_100 * 2 * 4 * Object.keys(data.stems).length;
      const estimatedPeakDecodeBytes = estimatedDecodedBytes * (1 + 0.5 / Object.keys(data.stems).length);
      if (estimatedPeakDecodeBytes > MAX_DECODED_STEM_BYTES) throw new StudioUiError('memory', t('status.decodeMemoryLimit'));

      ensureAudioContext();
      clearMixerForReplacement();
      status(getLanguage() === 'en' ? 'Loading separated tracks…' : 'Chargement des pistes séparées…', false, true);
      const names = Object.keys(data.stems);
      const decoded = [];
      for (const name of names) {
        const stemResponse = await fetch(`${data.stems[name]}?lang=${getLanguage()}`);
        if (!stemResponse.ok) throw new StudioUiError('file', t('status.trackMissing', { track: t(stemInfo[name].titleKey) }));
        const bytes = await stemResponse.arrayBuffer();
        decoded.push([name, await getAudioContext().decodeAudioData(bytes)]);
      }

      await fileAnalysisPromise;
      const analysisAccepted = state.currentAnalysisFile === file && state.musicAnalysisModal
        ? await state.musicAnalysisModal.open()
        : false;

      state.currentJobId = data.jobId;
      state.currentSourceName = file.name;
      setPlaybackLabel(file.name.replace(/\.[^.]+$/, ''));
      state.currentMode = mode;
      state.currentEngine = engine;
      state.activeProjectId = null;
      updateStudioProjectButton();
      state.projectDirty = false;
      const detectedBpm = analysisAccepted ? Number($('#analysisBpm').value) : NaN;
      const sourceBpm = Number.isFinite(detectedBpm) && detectedBpm >= 40 && detectedBpm <= 240 ? detectedBpm : null;
      const sourceKey = analysisAccepted ? ($('#analysisKey').value || state.currentMusicAnalysis?.key || null) : null;
      state.currentMixTransform = { tempoRatio: 1, pitchSemitones: 0, pitchTrack: defaultPitchTrack(decoded.map(([name]) => name)), sourceBpm, targetBpm: sourceBpm, sourceKey, targetKey: sourceKey };
      state.renderedTransform = { ...state.currentMixTransform };
      setTransformInputs(state.currentMixTransform);
      if ($('#projectNameInput')) $('#projectNameInput').value = file.name.replace(/\.[^.]+$/, '');
      decoded.forEach(([name, buffer]) => {
        tracks[name] = buffer;
        ensureAutomation(name, buffer.duration);
      });
      renderTracks(names);
      undoHistory.reset();
      setTransportState();
      $('#mixer').classList.remove('hidden');
      showAppPage('studio');
      syncTransformUi();
      requestAnimationFrame(() => {
        decoded.forEach(([name, buffer]) => drawWaveform(name, buffer));
        names.forEach(refreshAutomation);
      });
      $('#exportButton').disabled = false;
      autosaveNotice('waiting');
      const deviceName = data.device?.name || (data.device?.type === 'cuda' ? 'NVIDIA GPU' : 'CPU');
      try { localStorage.setItem('audiosplit.lastDeviceUsed', deviceName); } catch { /* session status is still shown */ }
      const deviceLabel = $('#separationDeviceLastUsed');
      if (deviceLabel) deviceLabel.textContent = t('engine.deviceLastUsed', { device: deviceName });
      status(t(data.cacheHit ? 'status.cachedOnDevice' : 'status.finishedOnDevice', { device: deviceName }));
    } catch (error) {
      const cancelled = error?.code === 'cancelled' || state.separationCancelRequested;
      if (!cancelled) {
        console.error('Audio separation failed.', error);
        reportBrowserError(error, 'separation');
      }
      status(cancelled ? t('status.cancelled') : userFacingError(error, 'status.separationError'), !cancelled);
    } finally {
      stopSeparationProgressPolling();
      state.activeSeparationRequestId = null;
      syncTransformUi();
      cancelButton.disabled = true;
      cancelButton.classList.add('hidden');
      button.disabled = !$('#fileInput').files[0];
      if (cacheButton) cacheButton.disabled = false;
    }
  }

  async function cancelSeparation() {
    const button = $('#cancelSeparationButton');
    const requestId = state.activeSeparationRequestId;
    if (!requestId || button.disabled) return;
    button.disabled = true;
    try {
      await apiJson(`/api/separations/${requestId}/cancel?lang=${getLanguage()}`, { method: 'POST' });
      state.separationCancelRequested = true;
      status(t('status.canceling'), false, true);
    } catch (error) {
      console.error('Could not cancel separation.', error);
      button.disabled = false;
      status(userFacingError(error, 'status.cancelError'), true);
    }
  }

  return { separateAudio, cancelSeparation };
}
