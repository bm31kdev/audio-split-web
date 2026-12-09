export function createMusicEditor({ state: appState, analysisModalReady, deps }) {
  const {
    $, tracks, automationByTrack, stemInfo, t, getLanguage,
    StudioUiError, userFacingError, reportBrowserError,
    analyzeAudioFile, formatDbfs, formatDuration, ensureAudioContext,
    apiJson, MAX_DECODED_STEM_BYTES, snapshotTrackControls, renderTracks,
    getAudioContext, drawWaveform, refreshAutomation, setTransportState,
    seekMix, playMix, stop, updateUndoButtons, status, timelineDuration,
    formatTime, audioCtx, playing, paused, playStartedAt, playheadOffset,
    markProjectDirty,
  } = deps;
let reanalysisBusy = false;
function bufferDuration(buffer) { return Number(buffer?.duration) || 0; }
$('#chooseButton').onclick = () => $('#fileInput').click();
const musicalKeys = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
function setupAnalysisKeyOptions() {
  const select = $('#analysisKey'), current = select.value;
  select.innerHTML = `<option value="">${t('analysis.unknown')}</option>${musicalKeys.flatMap(note => ['major', 'minor'].map(mode => `<option value="${note} ${mode}">${note} ${t(`analysis.${mode}`)}</option>`)).join('')}`;
  if (current) select.value = current;
}
function setAnalysisStatus(key, state = '') {
  appState.currentAnalysisStatusKey = key;
  const target = $('#analysisStatus');
  target.textContent = t(key);
  target.dataset.state = state;
}
function confidenceLabel(value) {
  if (value >= 0.45) return t('analysis.confidenceHigh');
  if (value >= 0.2) return t('analysis.confidenceMedium');
  return t('analysis.confidenceLow');
}
function formatRate(value) { return `${(value / 1000).toFixed(value % 1000 ? 1 : 0)} kHz`; }
function updateAnalysisOrigins() {
  if (!appState.currentMusicAnalysis) return;
  const bpm = Number($('#analysisBpm').value);
  const changedBpm = Number.isFinite(bpm) && bpm !== appState.currentMusicAnalysis.bpm;
  $('#analysisBpmOrigin').textContent = changedBpm ? t('analysis.corrected') : `${t('analysis.estimated')} · ${confidenceLabel(appState.currentMusicAnalysis.confidence)}`;
  const key = $('#analysisKey').value;
  const changedKey = key !== (appState.currentMusicAnalysis.key || '');
  $('#analysisKeyOrigin').textContent = changedKey ? t('analysis.corrected') : `${t('analysis.estimated')} · ${confidenceLabel(appState.currentMusicAnalysis.keyConfidence)}`;
}
function setTransformStatus(key, state = '') {
  const target = $('#transformStatus');
  target.textContent = key ? t(key) : '';
  target.dataset.state = state;
}
function pitchableTracks(names = Object.keys(tracks)) {
  return names.filter(name => !['vocals', 'drums'].includes(name) && Boolean(stemInfo[name]));
}
function defaultPitchTrack(names = Object.keys(tracks), preferred = null) {
  const available = pitchableTracks(names);
  if (available.includes(preferred)) return preferred;
  return ['other', 'accompaniment', 'bass'].find(name => available.includes(name)) || available[0] || '';
}
function syncPitchTrackOptions(preferred = appState.currentMixTransform.pitchTrack) {
  const select = $('#transformPitchTrack');
  if (!select) return '';
  const available = pitchableTracks();
  const selected = defaultPitchTrack(available, preferred);
  const signature = available.join('|');
  if (select.dataset.trackOptions !== signature) {
    select.innerHTML = available.length
      ? available.map(name => `<option value="${name}">${t(stemInfo[name].titleKey)}</option>`).join('')
      : `<option value="">${t('transform.noPitchTracks')}</option>`;
    select.dataset.trackOptions = signature;
  }
  select.disabled = !available.length;
  select.value = selected;
  return selected;
}
function setTransformInputs(transform) {
  $('#transformSourceBpm').value = transform.sourceBpm ?? '';
  $('#transformTargetBpm').value = transform.targetBpm ?? transform.sourceBpm ?? '';
  $('#transformSemitones').value = String(transform.pitchSemitones ?? 0);
  syncPitchTrackOptions(transform.pitchTrack);
  $('#chooseKeyButton').textContent = `${t('transform.chooseKey')}${transform.targetKey ? ` · ${transform.targetKey}` : ''}`;
  syncTransformUi();
}
function readTransformInputs() {
  const sourceText = $('#transformSourceBpm').value.trim();
  const targetText = $('#transformTargetBpm').value.trim();
  const sourceBpm = sourceText ? Number(sourceText) : null;
  const targetBpm = targetText ? Number(targetText) : sourceBpm;
  const pitchSemitones = Number($('#transformSemitones').value);
  if (sourceBpm !== null && (!Number.isFinite(sourceBpm) || sourceBpm < 40 || sourceBpm > 240)) throw new StudioUiError('invalid_request', t('transform.sourceBpmMissing'));
  if (targetText && (!Number.isFinite(targetBpm) || targetBpm < 40 || targetBpm > 240)) throw new StudioUiError('invalid_request', t('transform.tempoRangeError'));
  if (sourceBpm === null && targetBpm !== null) throw new StudioUiError('invalid_request', t('transform.sourceBpmMissing'));
  const tempoRatio = sourceBpm !== null && targetBpm !== null ? targetBpm / sourceBpm : 1;
  if (tempoRatio < 0.5 || tempoRatio > 2) throw new StudioUiError('invalid_request', t('transform.tempoRangeError'));
  if (!Number.isInteger(pitchSemitones) || pitchSemitones < -12 || pitchSemitones > 12) throw new StudioUiError('invalid_request', t('transform.pitchRangeError'));
  const sourceKey = appState.currentMixTransform.sourceKey || (appState.currentJobId ? $('#analysisKey').value || appState.currentMusicAnalysis?.key : null) || null;
  const pitchTrack = syncPitchTrackOptions($('#transformPitchTrack').value || appState.currentMixTransform.pitchTrack);
  return { tempoRatio, pitchSemitones, pitchTrack, sourceBpm, targetBpm, sourceKey, targetKey: appState.currentMixTransform.targetKey || null };
}
function sameRenderParameters(a, b) {
  return Math.abs(Number(a.tempoRatio || 1) - Number(b.tempoRatio || 1)) < 0.0001
    && Number(a.pitchSemitones || 0) === Number(b.pitchSemitones || 0)
    && (!(Number(a.pitchSemitones || 0) || Number(b.pitchSemitones || 0)) || (a.pitchTrack || '') === (b.pitchTrack || ''));
}
function sameTransform(a, b) {
  return sameRenderParameters(a, b) && (a.sourceBpm ?? null) === (b.sourceBpm ?? null)
    && (a.targetBpm ?? null) === (b.targetBpm ?? null);
}
function updateTransformSummary(transform) {
  const originalBpm = transform?.sourceBpm;
  const targetBpm = transform?.targetBpm ?? originalBpm;
  const pitch = Number(transform?.pitchSemitones || 0);
  const locale = getLanguage() === 'en' ? 'en-US' : 'fr-FR';
  const formatBpm = value => Number.isFinite(value) ? `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)} BPM` : `— BPM`;
  const signedPitch = pitch > 0 ? `+${pitch}` : String(pitch);
  const sourceTonic = transform?.sourceKey ? ` · ${transform.sourceKey}` : '';
  const targetTonic = transform?.targetKey ? ` · ${transform.targetKey}` : '';
  const targetTrack = Number(transform?.pitchSemitones || 0) && transform?.pitchTrack && stemInfo[transform.pitchTrack]
    ? ` · ${t(stemInfo[transform.pitchTrack].titleKey)}` : '';
  const baseDuration = timelineDuration() / (Number(appState.renderedTransform.tempoRatio) || 1);
  const resultDuration = Number.isFinite(baseDuration) ? baseDuration * (Number(transform?.tempoRatio) || 1) : 0;
  const durationLabel = seconds => seconds > 0 ? ` · ${formatTime(seconds)}` : '';
  $('#transformOriginalSummary').textContent = `${formatBpm(originalBpm)}${sourceTonic}${durationLabel(baseDuration)} · ${t('transform.semitonesValue', { value: 0 })}`;
  $('#transformResultSummary').textContent = `${formatBpm(targetBpm)}${targetTonic}${targetTrack}${durationLabel(resultDuration)} · ${t('transform.semitonesValue', { value: signedPitch })}`;
  const warning = $('#transformQualityWarning');
  const tempoChange = Math.abs(Number(transform?.tempoRatio || 1) - 1);
  const qualityMayDrop = Math.abs(pitch) >= 5 || tempoChange >= 0.1;
  warning.textContent = qualityMayDrop ? t('transform.qualityWarning') : '';
  warning.classList.toggle('hidden', !qualityMayDrop);
}
function syncTransformUi() {
  const panel = $('#transformPanel');
  if (!panel) return;
  const available = Object.keys(tracks).length > 0 && Boolean(appState.currentJobId || appState.activeProjectId);
  $('#transformOpenButton').disabled = !available;
  if (!available) appState.transformModal?.close();
  const reanalyzeButton = $('#reanalyzeMusicButton');
  const canReanalyze = Boolean(appState.currentJobId && appState.currentAnalysisFile && !appState.activeProjectId);
  reanalyzeButton.disabled = !canReanalyze || appState.transformBusy || reanalysisBusy || Boolean(appState.activeSeparationRequestId);
  reanalyzeButton.title = canReanalyze ? '' : t('transform.reanalyzeUnavailable');
  syncPitchTrackOptions($('#transformPitchTrack')?.value || appState.currentMixTransform.pitchTrack);
  panel.classList.toggle('hidden', !available);
  const mismatch = !sameRenderParameters(appState.renderedTransform, appState.currentMixTransform);
  $('#refineOpenButton').disabled = !available || mismatch || appState.transformBusy || Boolean(appState.activeSeparationRequestId);
  $('#exportButton').disabled = !Object.keys(tracks).length || mismatch;
  try {
    const selected = readTransformInputs();
    updateTransformSummary(selected);
    if (appState.transformBusy) return;
    if (sameTransform(selected, appState.currentMixTransform) && !mismatch) setTransformStatus('transform.applied');
    else if (sameTransform(selected, appState.renderedTransform)) setTransformStatus('transform.previewReady', 'preview');
    else setTransformStatus('transform.pending');
  } catch (error) {
    updateTransformSummary(null);
    if (!appState.transformBusy) setTransformStatus(userFacingError(error, 'transform.error'), 'error');
  }
}
function decodedMemoryBytes(buffers) {
  return Object.values(buffers).reduce((total, buffer) => total + buffer.numberOfChannels * buffer.length * 4, 0);
}
async function renderTransform(transform, { startPreview = false, sourceJobId } = {}) {
  if (appState.transformBusy) return false;
  if (!appState.currentJobId && !appState.activeProjectId) throw new StudioUiError('file', t('transform.noSource'));
  appState.transformBusy = true;
  updateUndoButtons();
  setTransformStatus('transform.rendering');
  $('#previewTransformButton').disabled = true;
  $('#applyTransformButton').disabled = true;
  $('#resetTransformButton').disabled = true;
  const requestId = window.crypto?.randomUUID
    ? window.crypto.randomUUID().replaceAll('-', '')
    : Array.from(window.crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
  let progressTimer;
  const refreshProgress = async () => {
    try {
      const response = await fetch(`/api/transforms/progress/${requestId}`);
      if (!response.ok) return;
      const progress = await response.json();
      if (progress.status === 'rendering' && progress.total) {
        const target = $('#transformStatus');
        target.textContent = `${t('transform.rendering')} ${progress.completed}/${progress.total}`;
        target.dataset.state = '';
      }
    } catch { /* Progress is helpful but must never interrupt the render. */ }
  };
  try {
    const request = { tempoRatio: transform.tempoRatio, pitchSemitones: transform.pitchSemitones, language: getLanguage(), requestId };
    if (transform.pitchSemitones) request.pitchTargets = transform.pitchTrack ? [transform.pitchTrack] : [];
    if (sourceJobId) request.jobId = sourceJobId;
    else if (appState.activeProjectId) request.projectId = appState.activeProjectId;
    else request.jobId = appState.currentJobId;
    progressTimer = window.setInterval(refreshProgress, 500);
    void refreshProgress();
    const result = await apiJson('/api/transforms', { method: 'POST', body: JSON.stringify(request) });
    if (!result.cacheHit) setTransformStatus('transform.decoding');
    const names = Object.keys(result.stems);
    const oldMemory = decodedMemoryBytes(tracks);
    const rendered = {};
    for (const name of names) {
      const response = await fetch(result.stems[name]);
      if (!response.ok) throw new StudioUiError('file', t('transform.noSource'));
      const bytes = await response.arrayBuffer();
      if (oldMemory + decodedMemoryBytes(rendered) + bytes.byteLength * 2 > MAX_DECODED_STEM_BYTES) throw new StudioUiError('memory', t('transform.memoryLimit'));
      rendered[name] = await getAudioContext().decodeAudioData(bytes);
    }
    const controls = snapshotTrackControls(Object.keys(tracks));
    const currentOffset = playing && !paused && audioCtx ? Math.max(0, audioCtx.currentTime - playStartedAt) : playheadOffset;
    const alignedOffset = currentOffset * (Number(appState.renderedTransform.tempoRatio) || 1) / (Number(transform.tempoRatio) || 1);
    stop();
    Object.keys(rendered).forEach(name => {
      const oldDuration = tracks[name]?.duration || rendered[name].duration;
      const scale = rendered[name].duration / oldDuration;
      const curve = automationByTrack[name];
      if (curve?.points?.length) curve.points = curve.points.map(point => ({ ...point, time: point.time * scale }));
      if (curve?.lanes) Object.values(curve.lanes).forEach(points => points.forEach(point => { point.time *= scale; }));
    });
    Object.keys(tracks).forEach(name => delete tracks[name]);
    Object.entries(rendered).forEach(([name, buffer]) => { tracks[name] = buffer; });
    appState.renderedTransform = { ...transform };
    renderTracks(names, controls);
    seekMix(alignedOffset, false);
    setTransportState();
    requestAnimationFrame(() => {
      names.forEach(name => drawWaveform(name, tracks[name]));
      names.forEach(refreshAutomation);
    });
    syncTransformUi();
    if (startPreview) {
      setTransformStatus('transform.previewReady', 'preview');
      await playMix();
    }
    return true;
  } finally {
    if (progressTimer) window.clearInterval(progressTimer);
    appState.transformBusy = false;
    updateUndoButtons();
    $('#previewTransformButton').disabled = false;
    $('#applyTransformButton').disabled = false;
    $('#resetTransformButton').disabled = false;
    syncTransformUi();
  }
}
async function previewTransform() {
  try { await renderTransform(readTransformInputs(), { startPreview: true }); }
  catch (error) { showTransformError(error); }
}
async function applyTransform() {
  try {
    const selected = readTransformInputs();
    if (!sameRenderParameters(selected, appState.renderedTransform)) await renderTransform(selected);
    appState.currentMixTransform = { ...selected };
    syncTransformUi();
    markProjectDirty();
    status(getLanguage() === 'en' ? 'Tempo applied to all tracks; pitch shift applied only to the selected track.' : 'Tempo appliqué à toutes les pistes ; tonalité modifiée uniquement sur la piste choisie.');
  } catch (error) { showTransformError(error); }
}
function showTransformError(error) {
  console.error('Audio transform failed.', error);
  reportBrowserError(error, 'transform');
  const message = userFacingError(error, 'transform.error');
  setTransformStatus(message, 'error');
  status(message, true);
}
$('#transformSourceBpm').oninput = syncTransformUi;
$('#transformTargetBpm').oninput = syncTransformUi;
document.querySelectorAll('[data-tempo-factor]').forEach(button => button.onclick = () => {
  const source = Number($('#transformSourceBpm').value);
  if (!Number.isFinite(source) || source < 40 || source > 240) { setTransformStatus('transform.sourceBpmMissing', 'error'); $('#transformSourceBpm').focus(); return; }
  $('#transformTargetBpm').value = (source * Number(button.dataset.tempoFactor)).toFixed(1).replace(/\.0$/, '');
  syncTransformUi();
});
$('#transformSemitones').onchange = syncTransformUi;
$('#transformPitchTrack').onchange = syncTransformUi;
function normalizedKey(value) { return String(value || '').replace('♯', '#').trim(); }
function keySemitone(value) {
  const note = normalizedKey(value).split(/\s+/)[0];
  const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return notes.indexOf(note);
}
function transposeKey(key, semitones) {
  const source = keySemitone(key);
  if (source < 0) return null;
  const mode = String(key).split(/\s+/).slice(1).join(' ');
  if (mode !== 'major' && mode !== 'minor') return null;
  return `${musicalKeys[(source + semitones + 120) % 12]} ${mode}`;
}
function chooseTargetKey(value) {
  if (!Object.keys(tracks).some(name => !['vocals', 'drums'].includes(name))) { status(t('key.noInstrumentTracks'), true); return false; }
  const sourceKey = appState.currentMixTransform.sourceKey || (appState.currentJobId ? $('#analysisKey').value || appState.currentMusicAnalysis?.key : null);
  const sourceMode = String(sourceKey || '').toLowerCase().endsWith('minor') ? 'minor' : 'major';
  if (!String(value).toLowerCase().endsWith(sourceMode)) { status(t('key.modeMismatch'), true); return false; }
  const from = keySemitone(sourceKey), to = keySemitone(value);
  if (from < 0 || to < 0) { status(t('key.sourceMissing'), true); return false; }
  let shift = (to - from + 12) % 12;
  if (shift > 6) shift -= 12;
  appState.currentMixTransform = { ...appState.currentMixTransform, pitchSemitones: shift, sourceKey, targetKey: value };
  $('#transformSemitones').value = String(shift);
  setTransformInputs(appState.currentMixTransform);
  void applyTransform();
  return true;
}
$('#previewTransformButton').onclick = () => void previewTransform();
$('#applyTransformButton').onclick = () => void applyTransform();
$('#resetTransformButton').onclick = () => {
  const sourceBpm = Number($('#transformSourceBpm').value) || null;
  $('#transformTargetBpm').value = sourceBpm ?? '';
  $('#transformSemitones').value = '0';
  appState.currentMixTransform = { ...appState.currentMixTransform, tempoRatio: 1, pitchSemitones: 0, targetBpm: sourceBpm, targetKey: appState.currentMixTransform.sourceKey || null };
  setTransformInputs(appState.currentMixTransform);
  void applyTransform();
};
function displayMusicAnalysis(result) {
  appState.currentMusicAnalysis = result;
  $('#analysisDuration').textContent = formatDuration(result.duration);
  $('#analysisChannels').textContent = result.channels === 1 ? t('analysis.mono') : `${result.channels} ${t('analysis.channelsShort')}`;
  $('#analysisSampleRate').textContent = formatRate(result.sampleRate);
  $('#analysisBitDepth').textContent = result.bitDepth ? `${result.bitDepth} bits` : t('analysis.notAvailable');
  $('#analysisPeak').textContent = formatDbfs(result.peakDbfs);
  $('#analysisRms').textContent = formatDbfs(result.rmsDbfs);
  $('#analysisMeter').textContent = result.meter ? `${result.meter} · ${confidenceLabel(result.meterConfidence)}` : '—';
  $('#analysisBpm').value = result.bpm ?? '';
  $('#analysisBpm').disabled = false;
  setupAnalysisKeyOptions();
  $('#analysisKey').value = result.key || '';
  $('#analysisKey').disabled = false;
  updateAnalysisOrigins();
  setAnalysisStatus(result.confidence >= 0.2 && result.keyConfidence >= 0.05 ? 'analysis.complete' : 'analysis.lowConfidence', result.confidence >= 0.2 && result.keyConfidence >= 0.05 ? '' : 'uncertain');
}
async function reanalyzeCurrentAudio() {
  const file = appState.currentAnalysisFile;
  if (!file || !appState.currentJobId || appState.activeProjectId || reanalysisBusy || appState.transformBusy) return;
  const requestId = ++appState.analysisRequestId;
  const previousSourceText = $('#transformSourceBpm').value.trim();
  const previousTargetText = $('#transformTargetBpm').value.trim();
  const parsedSourceBpm = previousSourceText ? Number(previousSourceText) : null;
  const previousSourceBpm = Number.isFinite(parsedSourceBpm) ? parsedSourceBpm : null;
  const parsedTargetBpm = previousTargetText ? Number(previousTargetText) : previousSourceBpm;
  const previousTargetBpm = Number.isFinite(parsedTargetBpm) ? parsedTargetBpm : null;
  const targetWasUnchanged = previousTargetBpm === previousSourceBpm;
  const previousSourceKey = appState.currentMixTransform.sourceKey || $('#analysisKey').value || appState.currentMusicAnalysis?.key || null;
  const pitchSemitones = Number($('#transformSemitones').value) || 0;
  let finalStatus = null;
  reanalysisBusy = true;
  syncTransformUi();
  try {
    const result = await analyzeAudioFile(file, ensureAudioContext(), stage => {
      if (requestId === appState.analysisRequestId) {
        setTransformStatus(stage === 'decoding' ? 'analysis.decoding' : 'analysis.calculating');
      }
    });
    if (requestId !== appState.analysisRequestId || appState.currentAnalysisFile !== file) return;
    displayMusicAnalysis(result);
    const detectedBpm = Number.isFinite(result.bpm) ? result.bpm : null;
    const sourceBpm = detectedBpm ?? previousSourceBpm;
    const targetBpm = detectedBpm !== null && targetWasUnchanged ? detectedBpm : previousTargetBpm;
    const sourceKey = result.key || previousSourceKey;
    const targetKey = result.key ? transposeKey(result.key, pitchSemitones) : appState.currentMixTransform.targetKey || previousSourceKey;
    const tempoRatio = sourceBpm && targetBpm ? targetBpm / sourceBpm : appState.currentMixTransform.tempoRatio || 1;
    appState.currentMixTransform = {
      ...appState.currentMixTransform,
      tempoRatio,
      sourceBpm,
      targetBpm,
      pitchSemitones,
      sourceKey,
      targetKey,
    };
    setTransformInputs(appState.currentMixTransform);
    finalStatus = 'transform.reanalyzed';
  } catch (error) {
    console.warn('Local music analysis could not be recalculated.', error);
    reportBrowserError(error, 'analysis');
    status(userFacingError(error, 'analysis.error'), true);
    setAnalysisStatus('analysis.error', 'error');
    finalStatus = 'analysis.error';
  } finally {
    reanalysisBusy = false;
    syncTransformUi();
    if (requestId === appState.analysisRequestId && finalStatus) {
      setTransformStatus(finalStatus, finalStatus === 'analysis.error' ? 'error' : '');
    }
  }
}
$('#reanalyzeMusicButton').onclick = () => void reanalyzeCurrentAudio();
$('#fileInput').onchange = async (event) => {
  const file = event.target.files[0];
  await analysisModalReady;
  const requestId = ++appState.analysisRequestId;
  appState.currentAnalysisFile = file || null;
  appState.analysisPromise = Promise.resolve(null);
  appState.currentMusicAnalysis = null;
  $('#analysisBpm').value = '';
  $('#analysisKey').value = '';
  $('#fileName').textContent = file ? file.name : '';
  $('#separateButton').disabled = !file;
  $('#analysisBpm').disabled = true;
  $('#analysisKey').disabled = true;
  if (file) {
    $('#analysisDuration').textContent = $('#analysisChannels').textContent = $('#analysisSampleRate').textContent = $('#analysisBitDepth').textContent = $('#analysisPeak').textContent = $('#analysisRms').textContent = $('#analysisMeter').textContent = '—';
    setAnalysisStatus('analysis.decoding');
    appState.analysisPromise = (async () => {
      try {
        const result = await analyzeAudioFile(file, ensureAudioContext(), stage => {
          if (requestId === appState.analysisRequestId) setAnalysisStatus(stage === 'decoding' ? 'analysis.decoding' : 'analysis.calculating');
        });
        if (requestId === appState.analysisRequestId) displayMusicAnalysis(result);
        return result;
      } catch (error) {
        console.warn('Local music analysis could not complete.', error);
        if (requestId === appState.analysisRequestId) {
          reportBrowserError(error, 'analysis');
          $('#analysisBpm').disabled = false;
          setupAnalysisKeyOptions();
          $('#analysisKey').disabled = false;
          setAnalysisStatus('analysis.error', 'error');
        }
        return null;
      }
    })();
    await appState.analysisPromise;
  }
  status('');
};
  return {
    setupAnalysisKeyOptions, setAnalysisStatus, updateAnalysisOrigins,
    setTransformStatus, defaultPitchTrack, setTransformInputs, readTransformInputs,
    sameRenderParameters, sameTransform, syncTransformUi, renderTransform,
    previewTransform, applyTransform, showTransformError, chooseTargetKey,
    displayMusicAnalysis, musicalKeys,
  };
}
