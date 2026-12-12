import { createBassSaturation, updateBassSaturation } from './effects/bass-saturation.js';
import { createBassBoost, updateBassBoost } from './effects/bass-boost.js';
import { createCompressor, updateCompressor } from './effects/compressor.js';
import { createThreeBandEq, updateThreeBandEq } from './effects/three-band-eq.js';
import { createReverb, updateReverb } from './effects/reverb.js';
import { createDelay, updateDelay } from './effects/delay.js';
import { createFilters, updateFilters } from './effects/filters.js';
import { createStereoWidth, updateStereoWidth } from './effects/stereo-width.js';
import { createChorus, updateChorus } from './effects/chorus.js';
import { createFlanger, updateFlanger } from './effects/flanger.js';
import { createPhaser, updatePhaser } from './effects/phaser.js';
import { createTremolo, updateTremolo } from './effects/tremolo.js';
import { createBitcrusher, updateBitcrusher } from './effects/bitcrusher.js';
import { createNoiseGate, scheduleOfflineNoiseGate, updateNoiseGate } from './effects/noise-gate.js';
import { createDeEsser, scheduleOfflineDeEsser, updateDeEsser } from './effects/de-esser.js';
import { createLimiter, updateLimiter } from './effects/limiter.js';
import { createExciter, updateExciter } from './effects/exciter.js';
import { effectCatalog, effectIsAvailable } from './effects/catalog.js';
import { createVoiceDucker, createVoiceMeter, readVoiceLevel, scheduleOfflineVoiceDucking, updateVoiceDucking } from './effects/voice-ducking.js';
import { getLanguage, onLanguageChange, t } from './i18n.js';
import { decodeApiResponse, reportBrowserError, StudioUiError, userFacingError } from './ui-errors.js';
import { lucideIcon } from './lucide.js';
import { generateCurveTemplatePoints } from './pan-curves.js';
import { createBinauralPanner, scheduleBinauralOrbit } from './spatial-audio.js';
import { createTaskIsland } from './ui/task-island.js';
import { createSmoothing, updateSmoothing } from './effects/smoothing.js';
import { getSmoothingOptions } from './features/smoothing-state.js';
import { calculateZoomScrollLeft, formatTimelineTick, getNextTimelineZoom, timelineTickStep } from './timeline-units.mjs';
export { scheduleBinauralOrbit };

// Small DOM helper kept in the entry module so the UI code stays readable.
export const $ = (sel) => document.querySelector(sel);
export const tracks = {};
export const automationByTrack = {};
export const effectDefaults = { saturation: 0, bassBoost: 0, compressor: 0, eqLow: 0, eqMid: 0, eqHigh: 0, reverb: 0, delay: 0, highPass: 0, lowPass: 0, width: 100, ducking: 0, chorus: 0, flanger: 0, phaser: 0, tremolo: 0, bitcrusher: 0, gate: 0, deEsser: 0, limiter: 0, exciter: 0 };
export const MAX_DECODED_STEM_BYTES = 1024 * 1024 * 1024;
export const MAX_EXPORT_WORKING_BYTES = 2 * 1024 * 1024 * 1024;
export const WAV_RIFF_MAX_BYTES = 0xffffffff;
export const effectsByTrack = {};
// Keep polling state inside this ES module; app.js has its own request state.
let activeSeparationRequestId = null;
let separationPollTimer = null;
let separationPollBusy = false;
export function setTrackTargets(hasBass, hasOther) { saturationTarget = hasBass ? 'bass' : 'accompaniment'; widthTarget = hasOther ? 'other' : 'accompaniment'; }
export function getSaturationTarget() { return saturationTarget; }
export function getWidthTarget() { return widthTarget; }
export let audioCtx, liveNodes = new Map(), liveMaster, playing = false, paused = false, playStartedAt = 0, playheadOffset = 0, playheadDragging = false, playheadWasPlaying = false, automationDragging = false, playheadFrame, playbackEndTimer, playbackSignalTimer, playbackSignalChecks = 0, playbackToken = 0, saturationTarget = 'accompaniment', widthTarget = 'accompaniment', voiceMeter;
let draggedPlayhead = null, playheadPointerId = null, automationDragState = null;
const taskIsland = createTaskIsland({
  $,
  timelineDuration,
  formatTime,
  getPlaybackSnapshot: () => ({ audioCtx, playStartedAt, playheadOffset, playing, paused }),
});
export const autosaveNotice = taskIsland.autosaveNotice;
export const markProjectDirty = taskIsland.markProjectDirty;
export const clockTime = taskIsland.clockTime;
export const updateTaskNotice = taskIsland.updateTaskNotice;
export const setPlaybackLabel = taskIsland.setPlaybackLabel;
export const syncPlaybackTask = taskIsland.syncPlaybackTask;
export const status = taskIsland.status;

export function startSeparationProgressPolling(requestId) {
  if (separationPollTimer) clearInterval(separationPollTimer);
  activeSeparationRequestId = requestId;
  separationPollTimer = setInterval(async () => {
    if (separationPollBusy || activeSeparationRequestId !== requestId) return;
    separationPollBusy = true;
    try {
      const progress = await apiJson(`/api/separations/${requestId}`);
      if (activeSeparationRequestId !== requestId) return;
      if (progress.status === 'canceling') status(t('status.canceling'), false, true);
      else if (progress.status === 'uploading') {
        // XMLHttpRequest reports the actual transfer percentage in app.js.
        // Do not overwrite it with a generic message on each poll.
      }
      else if (progress.status === 'cancelled') status(t('status.cancelled'));
      else if (progress.status === 'downloading_model') {
        const percent = Math.max(0, Math.min(99, Math.round(progress.progress || 0)));
        status(t('status.downloadingModel', { percent }), false, true);
      } else if (progress.status === 'model_loading') status(t('status.loadingModel'), false, true);
      else if (progress.status === 'preparing') status(t('status.preparing'), false, true);
      else if (progress.status === 'queued') status(t('status.queued'), false, true);
      else if (progress.status === 'finalizing') status(t('status.finalizing'), false, true);
      else if (progress.status === 'running' && Number.isFinite(progress.progress)) {
        // 100% is reserved for a completed response, including saved stems.
        const percent = Math.max(0, Math.min(99, Math.round(progress.progress)));
        status(t('status.progress', { percent }), false, true);
      }
    } catch { /* The route becomes visible once the upload reaches the server handler. */ }
    finally { separationPollBusy = false; }
  }, 700);
}
export function stopSeparationProgressPolling() {
  if (separationPollTimer) clearInterval(separationPollTimer);
  separationPollTimer = undefined;
  activeSeparationRequestId = null;
  separationPollBusy = false;
  updateTaskNotice('operation', '');
}
export function ensureAudioContext() { if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AudioContext(); return audioCtx; }
export function getAudioContext() { return audioCtx; }
export function automationValue(name, parameter, time, fallback) {
  const points = automationByTrack[name]?.lanes?.[parameter];
  if (!points?.length) return fallback;
  const ordered = [...points].sort((a, b) => a.time - b.time);
  if (time <= ordered[0].time) return ordered[0].value;
  if (time >= ordered.at(-1).time) return ordered.at(-1).value;
  const rightIndex = ordered.findIndex(point => point.time >= time);
  const left = ordered[rightIndex - 1], right = ordered[rightIndex];
  const progress = (time - left.time) / Math.max(0.001, right.time - left.time);
  return left.value + (right.value - left.value) * progress;
}
export function settings(name, offset = playheadOffset) {
  // Read the native controls on demand so live playback and offline export agree.
  const volumeControl = document.querySelector(`[data-control="${name}"][data-param="volume"]`);
  const panControl = document.querySelector(`[data-control="${name}"][data-param="pan"]`);
  const muteControl = document.querySelector(`[data-mute="${name}"]`);
  const rawVolumeValue = Number(volumeControl?.value ?? 100);
  const rawVolume = Number.isFinite(rawVolumeValue) ? rawVolumeValue : 100;
  const automatedVolume = Number(automationValue(name, 'volume', offset, rawVolume));
  const volume = Math.max(0, Math.min(2, (Number.isFinite(automatedVolume) ? automatedVolume : rawVolume) / 100));
  const rawPan = Number(panControl?.value ?? 0);
  const pan = Math.max(-1, Math.min(1, (Number.isFinite(rawPan) ? rawPan : 0) / 100));
  const solo = document.querySelector(`[data-solo="${name}"]`)?.getAttribute('aria-pressed') === 'true';
  const anySolo = document.querySelector('[data-solo][aria-pressed="true"]') !== null;
  const muted = muteControl?.getAttribute('aria-pressed') === 'true';
  const effects = { ...(effectsByTrack[name] || effectDefaults) };
  Object.keys(effects).forEach(key => { effects[key] = automationValue(name, key, offset, effects[key]); });
  return { volume, pan, solo, muted: muted || (anySolo && !solo), effects };
}
export function updateLiveMix() {
  // Browser AudioParams are updated while the existing sources keep playing.
  if (!audioCtx || !playing) return;
  const voiceLevel = voiceMeter ? readVoiceLevel(voiceMeter) : 0;
  for (const [name, nodes] of liveNodes) {
    const cfg = settings(name), now = audioCtx.currentTime;
    nodes.gain.gain.setTargetAtTime(cfg.muted ? 0 : cfg.volume, now, 0.012);
    schedulePan(nodes.panner, name, cfg, now, Math.max(0, now - playStartedAt));
    const spatial = automationByTrack[name]?.spatial3d;
    if (spatial?.enabled && !spatial.waypoints?.length) {
      const offset = Math.max(0, now - playStartedAt);
      scheduleBinauralOrbit(nodes.spatializer, spatial, now, offset, tracks[name].duration - offset, time => combinedPan(getAutomationPan(name, time), cfg));
    }
    updateTrackEffects(nodes, cfg.effects, audioCtx, voiceLevel);
  }
}
export function updateOutputs() {
  document.querySelectorAll('[data-control]').forEach(input => {
    const name = input.dataset.control, param = input.dataset.param, value = +input.value;
    const output = $(`#${name}${param === 'volume' ? 'Volume' : 'Pan'}Out`);
    output.textContent = value;
    const gauge = input.closest('.gauge');
    if (gauge) gauge.style.setProperty('--level', `${((value - +input.min) / (+input.max - +input.min)) * 100}%`);
  });
  updateLiveMix();
}
function meterElements(name) {
  return {
    bar: document.querySelector(`[data-track-meter-bar="${name}"]`),
    value: document.querySelector(`[data-track-meter-value="${name}"]`),
    meter: document.querySelector(`[data-track-meter="${name}"]`),
  };
}
export function updateTrackMeters() {
  for (const [name, nodes] of liveNodes) {
    if (!nodes.meterAnalyser || !nodes.meterSamples) continue;
    nodes.meterAnalyser.getFloatTimeDomainData(nodes.meterSamples);
    let peak = 0;
    for (const sample of nodes.meterSamples) peak = Math.max(peak, Math.abs(sample));
    const db = peak > 0 ? Math.max(-60, 20 * Math.log10(peak)) : -60;
    const { bar, value, meter } = meterElements(name);
    if (!bar || !value || !meter) continue;
    const level = Math.max(0, Math.min(100, ((db + 60) / 66) * 100));
    bar.style.width = `${level}%`;
    bar.classList.toggle('is-hot', db >= -1);
    value.textContent = db <= -59.5 ? '−∞' : `${db.toFixed(1)} dB`;
    meter.setAttribute('aria-valuenow', db.toFixed(1));
    meter.setAttribute('aria-valuetext', value.textContent);
  }
}
export function clearTrackMeters() {
  document.querySelectorAll('[data-track-meter-bar]').forEach(bar => { bar.style.width = '0%'; bar.classList.remove('is-hot'); });
  document.querySelectorAll('[data-track-meter-value]').forEach(value => { value.textContent = '−∞'; });
  document.querySelectorAll('[data-track-meter]').forEach(meter => { meter.setAttribute('aria-valuenow', '-60'); meter.setAttribute('aria-valuetext', '−∞'); });
}
export function formatTime(seconds) { const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60); return `${m}:${String(s).padStart(2, '0')}`; }
export const tickStep = timelineTickStep;
export function getAutomationPan(name, time) {
  const points = automationByTrack[name]?.points || [];
  if (!points.length || time <= points[0].time) return points[0]?.pan || 0;
  for (let i = 1; i < points.length; i++) {
    const next = points[i], previous = points[i - 1];
    if (time <= next.time) {
      const before = points[i - 2] || previous, after = points[i + 1] || next;
      const span = next.time - previous.time, ratio = (time - previous.time) / span;
      const slopeStart = before === previous ? (next.pan - previous.pan) / span : (next.pan - before.pan) / (next.time - before.time);
      const slopeEnd = after === next ? (next.pan - previous.pan) / span : (after.pan - previous.pan) / (after.time - previous.time);
      const u2 = ratio * ratio, u3 = u2 * ratio;
      const value = (2 * u3 - 3 * u2 + 1) * previous.pan
        + (u3 - 2 * u2 + ratio) * slopeStart * span
        + (-2 * u3 + 3 * u2) * next.pan
        + (u3 - u2) * slopeEnd * span;
      return Math.max(-100, Math.min(100, value));
    }
  }
  return points.at(-1).pan;
}
export function combinedPan(pointPan, cfg) { return Math.max(-1, Math.min(1, pointPan / 100 + cfg.pan)); }
export function trackHasEffect(key, name) { return effectIsAvailable(effectCatalog.find(effect => effect.key === key), name, { saturation: saturationTarget, width: widthTarget }); }
export function disposeTrackNodes(nodes) {
  nodes?.panner?.disconnect();
  nodes?.spatializer?.disconnect();
  nodes?.gain?.disconnect();
  nodes?.meterAnalyser?.disconnect();
  Object.values(nodes?.effects || {}).forEach(effect => effect?.oscillators?.forEach(oscillator => { try { oscillator.stop(); } catch {} }));
  Object.values(nodes?.effects || {}).forEach(effect => {
    effect?.detector?.disconnect();
    effect?.analyser?.disconnect();
    effect?.silentOutput?.disconnect();
  });
}
// Each track keeps a dry signal. Only the selected bass source gets an extra
// low-frequency saturated branch, so other stems remain untouched.
export function createTrackNodes(context, source, name, cfg, destination) {
  const gain = context.createGain();
  const panner = context.createStereoPanner();
  gain.gain.value = cfg.muted ? 0 : cfg.volume;
  source.connect(gain);

  // Serial processors shape the main signal before panning it in the mix.
  const eq = createThreeBandEq(context, gain, cfg.effects);
  const filters = createFilters(context, eq.output, cfg.effects);
  // Keep the smoothing stage in every track graph. It is neutral when disabled,
  // so toggling it never requires rebuilding the graph or restarting playback.
  const smoothing = createSmoothing(context, filters.output, getSmoothingOptions());
  const creativeInput = smoothing?.output || filters.output;
  const compressor = trackHasEffect('compressor', name) ? createCompressor(context, creativeInput, cfg.effects.compressor) : null;
  let processedOutput = compressor?.output || creativeInput;
  const modulationEffects = {};
  for (const [key, create] of [['chorus', createChorus], ['flanger', createFlanger], ['phaser', createPhaser], ['tremolo', createTremolo], ['bitcrusher', createBitcrusher], ['gate', createNoiseGate], ['deEsser', createDeEsser], ['limiter', createLimiter], ['exciter', createExciter]]) {
    const effect = trackHasEffect(key, name) ? create(context, processedOutput, cfg.effects[key]) : null;
    if (effect) processedOutput = effect.output;
    modulationEffects[key] = effect;
  }
  const width = trackHasEffect('width', name) ? createStereoWidth(context, processedOutput, cfg.effects.width) : null;
  const widthOutput = width?.output || processedOutput;
  const bassBoost = trackHasEffect('bassBoost', name) ? createBassBoost(context, widthOutput, cfg.effects.bassBoost) : null;
  const mainOutput = bassBoost?.output || widthOutput;
  mainOutput.connect(panner);

  // Parallel processors add ambience or grit without replacing the dry track.
  const saturation = trackHasEffect('saturation', name) ? createBassSaturation(context, mainOutput, panner, cfg.effects.saturation) : null;
  const reverb = trackHasEffect('reverb', name) ? createReverb(context, mainOutput, panner, cfg.effects.reverb) : null;
  const delay = trackHasEffect('delay', name) ? createDelay(context, mainOutput, panner, cfg.effects.delay) : null;
  const spatial = automationByTrack[name]?.spatial3d;
  const spatializer = spatial?.enabled ? createBinauralPanner(context, panner, spatial) : null;
  const spatialOutput = spatializer?.output || panner;
  const ducking = name !== 'vocals' ? createVoiceDucker(context, spatialOutput) : null;
  const meterAnalyser = context.createAnalyser();
  meterAnalyser.fftSize = 2048;
  const dryOutput = context.createGain();
  dryOutput.gain.value = 0;
  source.connect(dryOutput);
  dryOutput.connect(meterAnalyser);
  (ducking?.gain || spatialOutput).connect(meterAnalyser);
  meterAnalyser.connect(destination);

  return { gain, panner, spatializer, dryOutput, meterAnalyser, meterSamples: new Float32Array(meterAnalyser.fftSize), effects: { eq, filters, smoothing, compressor, width, bassBoost, saturation, reverb, delay, ducking, ...modulationEffects } };
}

// A malformed saved effect must not silence every other track. Keep a small
// dry graph available so playback can continue while the project is repaired.
function createDryTrackNodes(context, source, cfg, destination) {
  const gain = context.createGain();
  const panner = context.createStereoPanner();
  const meterAnalyser = context.createAnalyser();
  meterAnalyser.fftSize = 2048;
  gain.gain.value = Number.isFinite(cfg.volume) && !cfg.muted ? cfg.volume : 0;
  panner.pan.value = Number.isFinite(cfg.pan) ? cfg.pan : 0;
  source.connect(gain).connect(panner).connect(meterAnalyser).connect(destination);
  return { gain, panner, spatializer: null, meterAnalyser, meterSamples: new Float32Array(meterAnalyser.fftSize), effects: {} };
}

function monitorPlaybackSignal() {
  if (!playing || !liveNodes.size) return;
  let peak = 0;
  let expectsSignal = false;
  for (const [name, nodes] of liveNodes) {
    const cfg = settings(name);
    if (!cfg.muted && cfg.volume > 0.001) expectsSignal = true;
    if (!nodes.meterAnalyser || !nodes.meterSamples) continue;
    nodes.meterAnalyser.getFloatTimeDomainData(nodes.meterSamples);
    for (const sample of nodes.meterSamples) peak = Math.max(peak, Math.abs(sample));
  }
  if (!expectsSignal || peak > 0.00001) {
    playbackSignalChecks = 0;
    return;
  }
  playbackSignalChecks += 1;
  if (playbackSignalChecks < 3) return;
  clearInterval(playbackSignalTimer);
  playbackSignalTimer = undefined;
  const error = new Error('Audio playback started but produced no signal. Check the output device and track graph.');
  console.error('Audio playback produced no signal.', error);
  reportBrowserError(error, 'playback-silent');
  let recovered = false;
  for (const [name, nodes] of liveNodes) {
    if (!nodes.dryOutput) continue;
    const cfg = settings(name);
    nodes.dryOutput.gain.setTargetAtTime(cfg.muted ? 0 : cfg.volume, audioCtx.currentTime, 0.015);
    recovered = true;
  }
  status(getLanguage() === 'en'
    ? (recovered ? 'No signal was detected in the effect graph. Direct track playback was enabled.' : 'Playback started but no audio signal was detected. Check the output device and track settings.')
    : (recovered ? 'Aucun signal n’a été détecté dans la chaîne d’effets. La lecture directe des pistes a été activée.' : 'La lecture a démarré mais aucun signal audio n’a été détecté. Vérifiez la sortie audio et les réglages des pistes.'), true);
}
export function updateTrackEffects(nodes, values, context, voiceLevel = 0) {
  updateThreeBandEq(nodes.effects.eq, values, context, true);
  updateFilters(nodes.effects.filters, values, context, true);
  if (nodes.effects.smoothing) updateSmoothing(nodes.effects.smoothing, getSmoothingOptions(), context, true);
  if (nodes.effects.compressor) updateCompressor(nodes.effects.compressor, values.compressor, context, true);
  if (nodes.effects.width) updateStereoWidth(nodes.effects.width, values.width, context, true);
  if (nodes.effects.bassBoost) updateBassBoost(nodes.effects.bassBoost, values.bassBoost, context, true);
  if (nodes.effects.saturation) updateBassSaturation(nodes.effects.saturation, values.saturation, context, true);
  if (nodes.effects.reverb) updateReverb(nodes.effects.reverb, values.reverb, context, true);
  if (nodes.effects.delay) updateDelay(nodes.effects.delay, values.delay, context, true);
  if (nodes.effects.ducking) updateVoiceDucking(nodes.effects.ducking, voiceLevel, values.ducking, context, true);
  if (nodes.effects.chorus) updateChorus(nodes.effects.chorus, values.chorus, context, true);
  if (nodes.effects.flanger) updateFlanger(nodes.effects.flanger, values.flanger, context, true);
  if (nodes.effects.phaser) updatePhaser(nodes.effects.phaser, values.phaser, context, true);
  if (nodes.effects.tremolo) updateTremolo(nodes.effects.tremolo, values.tremolo, context, true);
  if (nodes.effects.bitcrusher) updateBitcrusher(nodes.effects.bitcrusher, values.bitcrusher);
  if (nodes.effects.gate) updateNoiseGate(nodes.effects.gate, values.gate, context, true);
  if (nodes.effects.deEsser) updateDeEsser(nodes.effects.deEsser, values.deEsser, context, true);
  if (nodes.effects.limiter) updateLimiter(nodes.effects.limiter, values.limiter, context, true);
  if (nodes.effects.exciter) updateExciter(nodes.effects.exciter, values.exciter, context, true);
}
export function updateSmoothingGraph(options = getSmoothingOptions()) {
  if (!audioCtx) return;
  for (const nodes of liveNodes.values()) {
    if (nodes.effects.smoothing) updateSmoothing(nodes.effects.smoothing, options, audioCtx, true);
  }
}
export function schedulePan(panner, name, cfg, startAt, offset = 0, remainingDuration = timelineDuration() - offset) {
  const canHold = typeof panner.pan.cancelAndHoldAtTime === 'function';
  if (canHold) panner.pan.cancelAndHoldAtTime(startAt);
  else panner.pan.cancelScheduledValues(startAt);
  const spatial = automationByTrack[name]?.spatial3d;
  if (spatial?.enabled && !spatial.waypoints?.length) {
    panner.pan.setValueAtTime(0, startAt);
    return;
  }
  const automation = automationByTrack[name];
  if (!automation?.points.length) { panner.pan.setValueAtTime(cfg.pan, startAt); return; }
  const duration = Math.max(0, remainingDuration);
  if (duration < 0.01) { panner.pan.setValueAtTime(combinedPan(getAutomationPan(name, offset), cfg), startAt); return; }
  // A hold event and a replacement curve at the exact same timestamp can
  // overlap in Web Audio because of floating-point rounding.
  const holdGap = canHold ? Math.min(0.01, duration / 2) : 0;
  const curveStartAt = startAt + holdGap;
  const curveOffset = offset + holdGap;
  const curveDuration = duration - holdGap;
  const sampleCount = Math.min(8192, Math.max(2, Math.ceil(curveDuration * 60) + 1));
  const curve = new Float32Array(sampleCount);
  for (let index = 0; index < sampleCount; index += 1) {
    const time = curveOffset + curveDuration * index / (sampleCount - 1);
    curve[index] = combinedPan(getAutomationPan(name, time), cfg);
  }
  panner.pan.setValueCurveAtTime(curve, curveStartAt, curveDuration);
}
export function drawWaveform(name, buffer) {
  // The waveform is drawn only on load/resize; the playhead is a lightweight CSS overlay.
  const canvas = document.querySelector(`[data-waveform="${name}"]`), ratio = devicePixelRatio || 1;
  const width = Math.max(120, canvas.clientWidth), height = Math.max(40, canvas.clientHeight);
  canvas.width = width * ratio; canvas.height = height * ratio;
  const ctx = canvas.getContext('2d'), graphHeight = height - 20; ctx.scale(ratio, ratio); ctx.clearRect(0, 0, width, height);
  const data = buffer.getChannelData(0), step = Math.max(1, Math.floor(data.length / width));
  ctx.strokeStyle = name === 'vocals' ? '#f2a9e1' : '#8cdbff'; ctx.globalAlpha = .9; ctx.lineWidth = 1;
  ctx.beginPath(); for (let x = 0; x < width; x++) { let min = 1, max = -1; const start = x * step; for (let i = 0; i < step && start + i < data.length; i++) { const value = data[start + i]; if (value < min) min = value; if (value > max) max = value; } const y1 = (1 + min) * graphHeight / 2, y2 = (1 + max) * graphHeight / 2; ctx.moveTo(x, y1); ctx.lineTo(x, y2); } ctx.stroke();
  ctx.globalAlpha = .42; ctx.strokeStyle = '#69717e'; ctx.fillStyle = '#aeb5c0'; ctx.font = '9px DM Mono, monospace'; ctx.lineWidth = 1;
  const stepSeconds = tickStep(buffer.duration, width);
  const tickRatio = buffer.duration / stepSeconds;
  const tickCount = Math.floor(tickRatio + Number.EPSILON * Math.max(1, tickRatio) * 4);
  for (let index = 0; index <= tickCount; index += 1) {
    const time = index * stepSeconds, x = (time / buffer.duration) * width;
    ctx.beginPath(); ctx.moveTo(x + .5, graphHeight + 1); ctx.lineTo(x + .5, graphHeight + 5); ctx.stroke();
    if (x < width - 56) ctx.fillText(formatTimelineTick(time, stepSeconds), x + 3, height - 5);
  }
  const automation = automationByTrack[name]; if (automation) {
    const lane = automation.activeLane || 'pan';
    const points = lane === 'pan' ? automation.points : (automation.lanes?.[lane] || []);
    const [min, max] = automationRanges[lane] || [0, 100];
    const base = automationBaseValue(name, lane);
    const pointValue = point => lane === 'pan' ? point.pan : point.value;
    const valueAt = time => lane === 'pan' ? getAutomationPan(name, time) : automationValue(name, lane, time, base);
    const pointsOnGraph = points.map(point => ({ x: (point.time / buffer.duration) * width, y: graphHeight * (1 - (pointValue(point) - min) / Math.max(0.001, max - min)) }));
    ctx.globalAlpha = .92; ctx.strokeStyle = lane === 'pan' ? '#a78bfa' : '#d7ff54'; ctx.lineWidth = 2; ctx.beginPath();
    for (let x = 0; x < width; x += 1) {
      const time = (x / Math.max(1, width - 1)) * buffer.duration;
      const value = Math.max(min, Math.min(max, valueAt(time)));
      const y = graphHeight * (1 - (value - min) / Math.max(0.001, max - min));
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const markerStride = Math.max(1, Math.ceil(pointsOnGraph.length / 80));
    pointsOnGraph.forEach((point, index) => {
      if (index !== automation.selected && index !== pointsOnGraph.length - 1 && index % markerStride !== 0) return;
      if (index === automation.selected) {
        ctx.beginPath(); ctx.arc(point.x, point.y, 10, 0, Math.PI * 2);
        ctx.fillStyle = lane === 'pan' ? '#a78bfa35' : '#d7ff5435'; ctx.fill();
      }
      ctx.fillStyle = index === automation.selected ? '#ffffff' : (lane === 'pan' ? '#a78bfa' : '#d7ff54');
      ctx.beginPath(); ctx.arc(point.x, point.y, index === automation.selected ? 6 : 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111318'; ctx.lineWidth = 1.5; ctx.stroke();
    });
  }
}
export function bindTrackTimelineZoom() {
  const tracksRoot = $('#tracks');
  if (!tracksRoot) return;
  const updatePinnedControls = track => {
    const waveArea = track.querySelector('.wave-area');
    const controls = track.querySelector('.automation-tools');
    if (!waveArea || !controls) return;
    controls.style.width = track.classList.contains('is-timeline-zoomed') ? `${waveArea.clientWidth}px` : '';
    const current = Number(track.dataset.timelineZoom || 1);
    const zoomOut = track.querySelector('[data-timeline-zoom-out]');
    const zoomIn = track.querySelector('[data-timeline-zoom-in]');
    if (zoomOut) zoomOut.disabled = current <= 1;
    if (zoomIn) zoomIn.disabled = current >= 4;
  };
  const applyTimelineZoom = (track, direction, anchorRatio, pointerOffset) => {
    const waveArea = track.querySelector('.wave-area');
    if (!waveArea) return;
    const current = Number(track.dataset.timelineZoom || 1);
    const next = getNextTimelineZoom(current, direction);
    if (next === current) return;
    const previousWidth = Math.max(waveArea.scrollWidth, 1);
    const viewportPointerOffset = pointerOffset ?? (anchorRatio === undefined
      ? waveArea.clientWidth / 2
      : Math.max(0, Math.min(waveArea.clientWidth, anchorRatio * previousWidth - waveArea.scrollLeft)));
    const ratio = anchorRatio === undefined
      ? (waveArea.scrollLeft + waveArea.clientWidth / 2) / previousWidth
      : anchorRatio;
    track.dataset.timelineZoom = String(next);
    track.classList.toggle('is-timeline-zoomed', next > 1);
    const content = track.querySelector('[data-wave-content]');
    if (content) content.style.width = next > 1 ? `${next * 100}%` : '';
    updatePinnedControls(track);
    requestAnimationFrame(() => {
      const name = track.dataset.track, buffer = tracks[name];
      if (!track.isConnected) return;
      if (buffer) drawWaveform(name, buffer);
      waveArea.scrollLeft = calculateZoomScrollLeft({
        scrollLeft: waveArea.scrollLeft,
        viewportWidth: waveArea.clientWidth,
        pointerOffset: viewportPointerOffset,
        previousContentWidth: previousWidth,
        nextContentWidth: waveArea.scrollWidth,
        anchorRatio: ratio,
      });
      updatePlayheads();
    });
  };
  let observer = tracksRoot._timelineZoomObserver;
  if (!observer) {
    observer = new ResizeObserver(entries => entries.forEach(entry => updatePinnedControls(entry.target.closest('[data-track]'))));
    tracksRoot._timelineZoomObserver = observer;
  }
  observer.disconnect();
  tracksRoot.querySelectorAll('.wave-area').forEach(area => observer.observe(area));
  tracksRoot.querySelectorAll('.wave-area').forEach(area => {
    if (area.dataset.wheelPanBound) return;
    area.dataset.wheelPanBound = 'true';
    area.addEventListener('wheel', event => {
      if (event.ctrlKey || area.scrollWidth <= area.clientWidth) return;
      area.scrollLeft += Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      event.preventDefault();
    }, { passive: false });
  });
  tracksRoot.querySelectorAll('[data-track]').forEach(track => {
    track.querySelector('[data-timeline-zoom-out]')?.addEventListener('click', () => applyTimelineZoom(track, -1));
    track.querySelector('[data-timeline-zoom-in]')?.addEventListener('click', () => applyTimelineZoom(track, 1));
  });
  tracksRoot.querySelectorAll('[data-track]').forEach(updatePinnedControls);
  tracksRoot.onwheel = event => {
    if (!event.ctrlKey) return;
    const track = event.target.closest?.('[data-track]');
    if (!track || !tracksRoot.contains(track)) return;
    const waveArea = track.querySelector('.wave-area');
    if (!waveArea) return;
    event.preventDefault();
    const bounds = waveArea.getBoundingClientRect();
    const pointerX = Math.max(0, Math.min(waveArea.clientWidth, event.clientX - bounds.left));
    const previousWidth = Math.max(waveArea.scrollWidth, 1);
    const selectionAnchor = Number(track.dataset.timelineSelectionAnchor);
    const anchorRatio = Number.isFinite(selectionAnchor)
      ? Math.max(0, Math.min(1, selectionAnchor))
      : (waveArea.scrollLeft + pointerX) / previousWidth;
    applyTimelineZoom(track, event.deltaY < 0 ? 1 : -1, anchorRatio, pointerX);
  };
}
export const stemInfo = {
  vocals: { titleKey: 'stem.vocals', detailKey: 'stem.vocalsDetail', icon: 'mic' },
  accompaniment: { titleKey: 'stem.accompaniment', detailKey: 'stem.accompanimentDetail', icon: 'wave' },
  drums: { titleKey: 'stem.drums', detailKey: 'stem.drumsDetail', icon: 'drum' },
  bass: { titleKey: 'stem.bass', detailKey: 'stem.bassDetail', icon: 'bass' },
  guitar: { titleKey: 'stem.guitar', detailKey: 'stem.guitarDetail', icon: 'guitar' },
  piano: { titleKey: 'stem.piano', detailKey: 'stem.pianoDetail', icon: 'piano' },
  other: { titleKey: 'stem.other', detailKey: 'stem.otherDetail', icon: 'spark' },
};
export function icon(name) {
  const names = { mic: 'mic', wave: 'audio-lines', drum: 'drum', bass: 'bass', guitar: 'guitar', piano: 'piano', spark: 'sparkles' };
  return lucideIcon(names[name] || name);
}
export function speakerIcon(muted = false) { return lucideIcon(muted ? 'volume-x' : 'volume-2'); }
export function playIcon() { return lucideIcon('play'); }
export function pauseIcon() { return lucideIcon('pause'); }
export function stopIcon() { return lucideIcon('stop', { className: 'transport-stop-icon' }); }
export function setTransportState(state = 'stopped') {
  const playButton = $('#playButton'), stopButton = $('#stopButton');
  const isPlaying = state === 'playing', isPaused = state === 'paused';
  const hasTracks = Object.keys(tracks).length > 0;
  playButton.disabled = !hasTracks;
  const spatialButton = $('#spatialize8dButton');
  if (spatialButton && !spatialButton.dataset.busy) spatialButton.disabled = !hasTracks;
  playButton.innerHTML = isPlaying ? pauseIcon() : playIcon();
  stopButton.innerHTML = stopIcon();
  const playLabel = isPlaying ? t('pause.title') : isPaused ? t('resume.title') : t('play.title');
  playButton.setAttribute('aria-label', playLabel);
  playButton.title = playLabel;
  stopButton.disabled = !isPlaying && !isPaused;
  syncPlaybackTask(state);
}
const automationRanges = {
  pan: [-100, 100], volume: [0, 200], saturation: [0, 200], bassBoost: [0, 200], compressor: [0, 200],
  eqLow: [-12, 12], eqMid: [-12, 12], eqHigh: [-12, 12], reverb: [0, 200], delay: [0, 200],
  highPass: [0, 200], lowPass: [0, 200], width: [0, 200], ducking: [0, 200], chorus: [0, 200],
  flanger: [0, 200], phaser: [0, 200], tremolo: [0, 200], bitcrusher: [0, 200], gate: [0, 200],
  deEsser: [0, 200], limiter: [0, 200], exciter: [0, 200],
};
export function generateAutomationCurvePoints(name, preset, lane = 'pan') {
  const duration = tracks[name]?.duration;
  const template = generateCurveTemplatePoints(preset, duration);
  if (!template) return null;
  if (lane === 'pan') return template;
  const range = automationRanges[lane];
  if (!range) return null;
  const [min, max] = range;
  return template.map(point => ({
    time: point.time,
    value: Math.round((min + ((point.pan + 100) / 200) * (max - min)) * 10) / 10,
  }));
}
const effectAutomationLanes = {
  eq: ['eqLow', 'eqMid', 'eqHigh'], filters: ['highPass', 'lowPass'],
  compressor: ['compressor'], reverb: ['reverb'], delay: ['delay'], width: ['width'], ducking: ['ducking'],
  saturation: ['saturation'], bassBoost: ['bassBoost'], chorus: ['chorus'], flanger: ['flanger'], phaser: ['phaser'],
  tremolo: ['tremolo'], bitcrusher: ['bitcrusher'], gate: ['gate'], deEsser: ['deEsser'], limiter: ['limiter'], exciter: ['exciter'],
};
const automationLaneEffect = Object.fromEntries(Object.entries(effectAutomationLanes).flatMap(([effect, lanes]) => lanes.map(lane => [lane, effect])));
export function automationLanesForTrack(name) {
  return ['pan', 'volume', ...(automationByTrack[name]?.activeEffects || []).flatMap(effect => effectAutomationLanes[effect] || [])];
}
function automationBaseValue(name, lane) {
  if (lane === 'pan') return 0;
  if (lane === 'volume') return Number(document.querySelector(`[data-control="${name}"][data-param="volume"]`)?.value ?? 100);
  return Number(effectsByTrack[name]?.[lane] ?? (lane === 'width' ? 100 : 0));
}
function automationPointsFor(name, lane, duration = tracks[name]?.duration || 0) {
  const state = automationByTrack[name];
  if (lane === 'pan') return state.points;
  state.lanes ||= {};
  state.lanes[lane] ||= [{ time: 0, value: automationBaseValue(name, lane) }, { time: duration, value: automationBaseValue(name, lane) }];
  return state.lanes[lane];
}
export function ensureAutomation(name, duration) {
  const state = automationByTrack[name] ||= {};
  Object.assign(state, { points: [{ time: 0, pan: 0 }, { time: duration, pan: 0 }], selected: 0, activeLane: 'pan', activeEffects: [], lanes: {} });
}
export function activateTrackEffect(name, key) {
  if (!trackHasEffect(key, name)) return false;
  const state = automationByTrack[name];
  if (!state) return false;
  state.activeEffects ||= [];
  if (!state.activeEffects.includes(key)) state.activeEffects.push(key);
  const values = effectsByTrack[name] ||= { ...effectDefaults };
  const defaults = { saturation: 16, bassBoost: 24, compressor: 20, eqLow: 2, eqMid: 0, eqHigh: 0, highPass: 2, lowPass: 0, reverb: 18, delay: 18, width: 130, ducking: 20, chorus: 18, flanger: 18, phaser: 18, tremolo: 18, bitcrusher: 18, gate: 18, deEsser: 18, limiter: 18, exciter: 18 };
  for (const lane of effectAutomationLanes[key] || []) {
    if (!values[lane] && lane !== 'width') values[lane] = defaults[lane] ?? 18;
    const points = automationPointsFor(name, lane);
    if (!points.length) points.push({ time: 0, value: values[lane] }, { time: tracks[name].duration, value: values[lane] });
  }
  state.activeLane = (effectAutomationLanes[key] || [])[0] || 'pan';
  refreshAutomation(name);
  markProjectDirty();
  return true;
}
export function removeTrackEffect(name, lane) {
  const effect = automationLaneEffect[lane];
  const state = automationByTrack[name];
  const values = effectsByTrack[name];
  if (!effect || !state || !state.activeEffects?.includes(effect)) return false;
  state.activeEffects = state.activeEffects.filter(active => active !== effect);
  for (const effectLane of effectAutomationLanes[effect] || []) {
    if (values) values[effectLane] = effectDefaults[effectLane];
    if (state.lanes) delete state.lanes[effectLane];
  }
  state.activeLane = 'pan';
  state.selected = 0;
  refreshAutomation(name);
  markProjectDirty();
  return true;
}
export function automationCoordinates(event, canvas) {
  const name = canvas?.dataset.waveform, buffer = tracks[name];
  if (!canvas || !buffer || !Number.isFinite(buffer.duration) || buffer.duration <= 0) return null;
  const rect = canvas.getBoundingClientRect(), graphHeight = Math.max(1, rect.height - 20);
  if (rect.width <= 0) return null;
  const lane = automationByTrack[name]?.activeLane || 'pan', [min, max] = automationRanges[lane] || [0, 100];
  const y = Math.max(0, Math.min(graphHeight, event.clientY - rect.top));
  const step = lane === 'pan' ? 5 : lane.startsWith('eq') ? .5 : 1;
  const value = Math.max(min, Math.min(max, Math.round((max - y / graphHeight * (max - min)) / step) * step));
  return { time: Math.max(0, Math.min(buffer.duration, ((event.clientX - rect.left) / rect.width) * buffer.duration)), value, lane };
}
function closestAutomationPoint(event, canvas, maxDistance = 18) {
  const name = canvas.dataset.waveform, buffer = tracks[name], automation = automationByTrack[name];
  if (!buffer || !automation || !Number.isFinite(buffer.duration) || buffer.duration <= 0) return -1;
  const lane = automation.activeLane || 'pan';
  const points = automationPointsFor(name, lane, buffer.duration);
  if (!points?.length) return -1;
  const rect = canvas.getBoundingClientRect(), graphHeight = rect.height - 20;
  const [min, max] = automationRanges[lane] || [0, 100];
  return points.reduce((closest, point, index) => {
    const x = (point.time / buffer.duration) * rect.width;
    const pointValue = lane === 'pan' ? point.pan : point.value;
    const y = graphHeight * (1 - (pointValue - min) / Math.max(0.001, max - min));
    const distance = Math.hypot(event.clientX - rect.left - x, event.clientY - rect.top - y);
    return distance <= maxDistance && distance < closest.distance ? { index, distance } : closest;
  }, { index: -1, distance: Infinity }).index;
}
export function selectAutomationPoint(event, canvas = event.currentTarget) {
  const name = canvas?.dataset.waveform, buffer = tracks[name];
  if (!canvas || !buffer || !Number.isFinite(buffer.duration) || buffer.duration <= 0) return null;
  if (!automationByTrack[name]) ensureAutomation(name, buffer.duration);
  const coordinates = automationCoordinates(event, canvas);
  if (!coordinates) return null;
  const { time, value, lane } = coordinates, automation = automationByTrack[name];
  const points = automationPointsFor(name, lane);
  const closeIndex = closestAutomationPoint(event, canvas);
  if (closeIndex >= 0) automation.selected = closeIndex;
  else {
    const point = lane === 'pan' ? { time, pan: value } : { time, value };
    points.push(point); points.sort((a, b) => a.time - b.time); automation.selected = points.indexOf(point);
  }
  refreshAutomation(name);
  markProjectDirty();
  return points[automation.selected];
}
export function moveAutomationPoint(event) {
  if (!automationDragging) return;
  const canvas = event.currentTarget, name = canvas.dataset.waveform, automation = automationByTrack[name], drag = automationDragState;
  if (!drag || drag.canvas !== canvas || drag.pointerId !== event.pointerId) return;
  const buffer = tracks[name];
  if (!buffer || !automation) { automationDragging = false; automationDragState = null; return; }
  const deltaX = event.clientX - drag.startX, deltaY = event.clientY - drag.startY;
  if (!drag.moved && Math.hypot(deltaX, deltaY) < 5) return;
  drag.moved = true;
  const { lane, point } = drag, points = automationPointsFor(name, lane), pointIndex = points.indexOf(point);
  if (pointIndex < 0) return;
  const [min, max] = automationRanges[lane] || [0, 100];
  const graphHeight = Math.max(1, drag.rect.height - 20);
  const step = lane === 'pan' ? 5 : lane.startsWith('eq') ? .5 : 1;
  const nextValue = Math.max(min, Math.min(max, drag.startValue - deltaY / graphHeight * (max - min)));
  const value = deltaY === 0 ? drag.startValue : Math.round(nextValue / step) * step;
  if (lane === 'pan') point.pan = value; else point.value = value;
  const duration = buffer.duration, before = points[pointIndex - 1], after = points[pointIndex + 1];
  const gap = Math.min(.05, ((after?.time ?? duration) - (before?.time ?? 0)) / 2);
  const earliest = before ? Math.min(drag.startTime, before.time + gap) : 0;
  const latest = after ? Math.max(drag.startTime, after.time - gap) : duration;
  const nextTime = drag.startTime + deltaX / Math.max(1, drag.rect.width) * duration;
  point.time = Math.max(earliest, Math.min(latest, nextTime));
  refreshAutomation(name);
  markProjectDirty();
}
export function refreshAutomation(name) {
  // Refresh the selected lane, its points, and the effect chips below the shared track curve.
  const automation = automationByTrack[name]; if (!automation) return;
  automation.activeLane ||= 'pan';
  automation.activeEffects ||= [];
  const panCurveButton = document.querySelector(`[data-pan-curves="${name}"]`);
  if (panCurveButton) {
    const parameter = t(`automation.param.${automation.activeLane}`);
    const label = t('panCurves.openFor', { parameter });
    panCurveButton.hidden = false;
    panCurveButton.setAttribute('aria-label', label);
    panCurveButton.title = label;
  }
  const laneButtons = document.querySelector(`[data-automation-lanes="${name}"]`);
  if (laneButtons) {
    const lanes = automationLanesForTrack(name);
    const laneSignature = lanes.join('|');
    if (laneButtons.dataset.renderedLanes !== laneSignature) {
      laneButtons.innerHTML = lanes.map(lane => `<button type="button" class="automation-lane" data-select-automation-lane="${name}" data-lane="${lane}">${t(`automation.param.${lane}`)}</button>`).join('');
      laneButtons.dataset.renderedLanes = laneSignature;
      laneButtons.querySelectorAll('[data-select-automation-lane]').forEach(button => {
        button.onclick = event => {
          if (event.button !== 0) return;
          const currentAutomation = automationByTrack[name];
          if (!currentAutomation) return;
          const lane = button.dataset.lane;
          currentAutomation.activeLane = lane;
          currentAutomation.selected = 0;
          refreshAutomation(name);
        };
        button.oncontextmenu = event => {
          const lane = button.dataset.lane;
          if (lane === 'pan' || lane === 'volume') return;
          event.preventDefault();
          event.stopPropagation();
          automationEffectModalInstance?.open(name, lane);
        };
      });
    }
    laneButtons.querySelectorAll('[data-select-automation-lane]').forEach(button => button.classList.toggle('active', button.dataset.lane === automation.activeLane));
  }
  const points = automationPointsFor(name, automation.activeLane);
  const point = points[automation.selected];
  const time = document.querySelector(`[data-automation-time="${name}"]`);
  if (time) {
    const value = automation.activeLane === 'pan' ? point?.pan : point?.value;
    time.textContent = point ? `${formatTime(point.time)} · ${value}${automation.activeLane === 'volume' ? '%' : ''}` : '—';
  }
  const remove = document.querySelector(`[data-automation-remove="${name}"]`);
  if (remove) remove.disabled = !point;
  if (tracks[name]) drawWaveform(name, tracks[name]);
  updateLiveMix();
}
function startAutomationDrag(event, canvas) {
  if (event.button !== 0 || playheadDragging || automationDragging) return;
  event.preventDefault();
  const point = selectAutomationPoint(event, canvas);
  if (!point) return;
  const lane = automationByTrack[canvas.dataset.waveform]?.activeLane || 'pan';
  automationDragState = {
    canvas, pointerId: event.pointerId, lane, point,
    startX: event.clientX, startY: event.clientY,
    startTime: point.time,
    startValue: lane === 'pan' ? point.pan : point.value,
    rect: canvas.getBoundingClientRect(), moved: false,
  };
  automationDragging = true;
  try { canvas.setPointerCapture(event.pointerId); } catch {}
}
export function bindAutomation() {
  document.querySelectorAll('[data-waveform]').forEach(canvas => {
    canvas.addEventListener('pointerdown', event => startAutomationDrag(event, canvas));
    canvas.addEventListener('pointermove', moveAutomationPoint);
    const finishAutomationDrag = event => {
      if (!automationDragState || automationDragState.canvas !== canvas || automationDragState.pointerId !== event.pointerId) return;
      automationDragging = false;
      automationDragState = null;
      try { canvas.releasePointerCapture(event.pointerId); } catch {}
    };
    canvas.addEventListener('pointerup', finishAutomationDrag);
    canvas.addEventListener('pointercancel', finishAutomationDrag);
    canvas.addEventListener('lostpointercapture', finishAutomationDrag);
    canvas.addEventListener('dragover', event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; canvas.classList.add('is-drop-target'); });
    canvas.addEventListener('dragleave', () => canvas.classList.remove('is-drop-target'));
    canvas.addEventListener('drop', event => {
      event.preventDefault(); canvas.classList.remove('is-drop-target');
      let curvePreset;
      try { curvePreset = JSON.parse(event.dataTransfer.getData('application/x-audiosplit-automation-curve')); } catch {}
      if (curvePreset) {
        const name = canvas.dataset.waveform;
        const lane = curvePreset.lane || 'pan';
        const points = generateAutomationCurvePoints(name, curvePreset.preset, lane);
        if (!points) {
          status(getLanguage() === 'en' ? 'Could not apply this curve to the selected track parameter.' : 'Impossible d’appliquer cette courbe au paramètre de cette piste.', true);
          return;
        }
        const automation = automationByTrack[name];
        if (lane === 'pan') automation.points = points;
        else { automation.lanes ||= {}; automation.lanes[lane] = points; }
        automation.activeLane = lane;
        automation.selected = 0;
        refreshAutomation(name);
        markProjectDirty();
        status(t('panCurves.applied', { parameter: t(`automation.param.${lane}`) }));
        return;
      }
      let payload;
      try { payload = JSON.parse(event.dataTransfer.getData('application/x-audiosplit-effect')); } catch { return; }
      if (!payload?.effect || payload.track !== canvas.dataset.waveform || !activateTrackEffect(canvas.dataset.waveform, payload.effect)) {
        status(getLanguage() === 'en' ? 'That effect is not available on this track.' : 'Cet effet n’est pas disponible sur cette piste.', true);
        return;
      }
      status(getLanguage() === 'en' ? 'Effect added to the track curve.' : 'Effet ajouté à la courbe de la piste.');
    });
  });
  document.querySelectorAll('[data-pan-curves]').forEach(button => button.onclick = () => {
    if (!panCurveModalInstance) {
      console.error('Pan curve modal is not ready yet.');
      return;
    }
    panCurveModalInstance.open(button.dataset.panCurves);
  });
  document.querySelectorAll('[data-automation-remove]').forEach(remove => remove.onclick = () => {
    const name = remove.dataset.automationRemove, automation = automationByTrack[name], lane = automation.activeLane || 'pan', points = automationPointsFor(name, lane);
    if (!points[automation.selected]) return;
    points.splice(automation.selected, 1);
    automation.selected = Math.max(0, Math.min(automation.selected, points.length - 1));
    refreshAutomation(name);
    markProjectDirty();
  });
}
export let fxModalInstance;
export function setFxModal(modal) { fxModalInstance = modal; bindFxButtons(); }
export let panCurveModalInstance;
export function setPanCurveModal(modal) { panCurveModalInstance = modal; }
export let automationEffectModalInstance;
export function setAutomationEffectModal(modal) { automationEffectModalInstance = modal; }
export function bindFxButtons() {
  // Track buttons are generated after a separation, so bind them after every render.
  document.querySelectorAll('[data-fx]').forEach(button => button.onclick = () => {
    if (!fxModalInstance) {
      console.error('Fx modal is not ready yet.');
      return;
    }
    fxModalInstance.open(button.dataset.fx);
  });
}
export function timelineDuration() {
  return Math.max(0, ...Object.values(tracks).map(buffer => buffer.duration));
}
export function updatePlayheads(offset = playheadOffset) {
  const duration = timelineDuration();
  const position = duration ? Math.min(100, Math.max(0, (offset / duration) * 100)) : 0;
  document.querySelectorAll('[data-playhead]').forEach(playhead => {
    playhead.style.left = `${position}%`;
    playhead.classList.toggle('is-playing', playing);
    playhead.classList.toggle('is-ready', duration > 0);
    playhead.setAttribute('aria-valuenow', String(Math.round(position)));
    playhead.setAttribute('aria-valuetext', formatTime(offset));
  });
}
export function seekMix(offset, restartPlayback = true) {
  const duration = timelineDuration();
  if (!duration) return;
  playheadOffset = Math.min(Math.max(0, duration - 0.02), Math.max(0, offset));
  updatePlayheads(playheadOffset);
  if (!restartPlayback || !playing || !audioCtx) return;

  // Recreate every source at the same offset so all stems stay aligned.
  try {
    playbackToken += 1;
    if (playheadFrame) cancelAnimationFrame(playheadFrame);
    playheadFrame = undefined;
    voiceMeter = undefined;
    liveNodes.forEach(({ source, effects }) => {
      source.onended = null;
      try { source.stop(); } catch {}
      disposeTrackNodes({ effects });
    });
    liveNodes = new Map();
    liveMaster?.disconnect();
    liveMaster = undefined;
    playStartedAt = audioCtx.currentTime - playheadOffset;
    startPlaybackSources(playheadOffset);
    updatePlayheads(playheadOffset);
    if (!paused) playheadFrame = requestAnimationFrame(animatePlayheads);
  } catch (error) {
    console.error('Could not seek the live mix.', error);
    reportBrowserError(error, 'playback');
    stop();
    status(userFacingError(error, 'status.playbackStart'), true);
  }
}
export function seekFromPlayhead(event, playhead) {
  const rect = playhead.parentElement.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  seekMix(ratio * timelineDuration(), false);
}
export function bindPlayheadSeeking() {
  document.querySelectorAll('[data-playhead]').forEach(playhead => {
    const waveContent = playhead.closest('.wave-content');
    if (!waveContent || waveContent.dataset.playheadDragBound === 'true') return;
    waveContent.dataset.playheadDragBound = 'true';
    // Start from the visible line or its immediate area. This lets a user
    // grab the playhead without having to hit a one-pixel stroke precisely.
    waveContent.addEventListener('pointerdown', event => {
      if (event.button !== 0 || playheadDragging) return;
      const rect = playhead.getBoundingClientRect();
      const grabPadding = 9;
      if (event.clientX < rect.left - grabPadding || event.clientX > rect.right + grabPadding
        || event.clientY < rect.top || event.clientY > rect.bottom) return;
      event.preventDefault();
      event.stopPropagation();
      const canvas = waveContent.querySelector('[data-waveform]');
      // The playhead's grab area always seeks. Curve points are edited from
      // the waveform canvas, so overlapping the playhead can never steal its drag.
      playheadDragging = true;
      playheadWasPlaying = playing;
      draggedPlayhead = playhead;
      playheadPointerId = event.pointerId;
      try { waveContent.setPointerCapture(event.pointerId); } catch {}
      seekFromPlayhead(event, playhead);
    }, true);
    waveContent.addEventListener('pointermove', event => {
      if (!playheadDragging || event.pointerId !== playheadPointerId || !draggedPlayhead) return;
      seekFromPlayhead(event, draggedPlayhead);
    });
    const finishDrag = event => {
      if (!playheadDragging || event.pointerId !== playheadPointerId) return;
      const capturedPlayhead = draggedPlayhead;
      playheadDragging = false;
      draggedPlayhead = null;
      playheadPointerId = null;
      try { waveContent.releasePointerCapture(event.pointerId); } catch {}
      if (playheadWasPlaying) seekMix(playheadOffset, true);
      playheadWasPlaying = false;
      capturedPlayhead?.blur();
    };
    waveContent.addEventListener('pointerup', finishDrag);
    waveContent.addEventListener('pointercancel', finishDrag);
    playhead.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const duration = timelineDuration();
      const step = event.shiftKey ? 10 : 5;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? duration : playheadOffset + (event.key === 'ArrowRight' ? step : -step);
      seekMix(next);
    });
  });
}
export function startPlaybackSources(offset = playheadOffset) {
  const token = playbackToken;
  const entries = Object.entries(tracks);
  let completedSources = 0;
  if (playbackEndTimer) clearTimeout(playbackEndTimer);
  playbackEndTimer = undefined;
  liveMaster = createMasterLimiter(audioCtx);
  for (const [name, buffer] of entries) {
    const source = audioCtx.createBufferSource(), cfg = settings(name, offset);
    let nodes;
    try {
      nodes = createTrackNodes(audioCtx, source, name, cfg, liveMaster);
      schedulePan(nodes.panner, name, cfg, audioCtx.currentTime, offset, Math.max(0, buffer.duration - offset));
      scheduleBinauralOrbit(nodes.spatializer, automationByTrack[name]?.spatial3d, audioCtx.currentTime, offset, Math.max(0, buffer.duration - offset), time => combinedPan(getAutomationPan(name, time), cfg));
    } catch (error) {
      console.warn(`Falling back to a dry graph for ${name}.`, error);
      try { disposeTrackNodes(nodes); } catch {}
      nodes = createDryTrackNodes(audioCtx, source, cfg, liveMaster);
    }
    source.buffer = buffer;
    source.onended = () => {
      if (token !== playbackToken) return;
      completedSources += 1;
      if (completedSources === entries.length) {
        playbackEndTimer = setTimeout(() => { if (token === playbackToken) stop(); }, effectTailSeconds() * 1000);
      }
    };
    const sourceOffset = Math.min(offset, Math.max(0, buffer.duration - 1 / buffer.sampleRate));
    source.start(0, sourceOffset);
    liveNodes.set(name, { source, ...nodes });
  }
  if (liveNodes.has('vocals')) voiceMeter = createVoiceMeter(audioCtx, liveNodes.get('vocals').gain);
  if (!liveNodes.size) throw new Error('No decoded audio track is available for playback.');
  playbackSignalChecks = 0;
  clearInterval(playbackSignalTimer);
  playbackSignalTimer = setInterval(monitorPlaybackSignal, 500);
}
export function createMasterLimiter(context) {
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-1, context.currentTime);
  limiter.knee.setValueAtTime(0, context.currentTime);
  limiter.ratio.setValueAtTime(20, context.currentTime);
  limiter.attack.setValueAtTime(0.003, context.currentTime);
  limiter.release.setValueAtTime(0.16, context.currentTime);
  limiter.connect(context.destination);
  return limiter;
}
export function effectTailSeconds() {
  let tail = 0;
  for (const name of Object.keys(tracks)) {
    const values = effectsByTrack[name] || effectDefaults;
    if (automationByTrack[name]?.spatial3d?.waypoints?.length) tail = Math.max(tail, 0.1);
    if (values.reverb > 0 && trackHasEffect('reverb', name)) tail = Math.max(tail, 1.7);
    if (values.delay > 0 && trackHasEffect('delay', name)) tail = Math.max(tail, 4.5);
  }
  return tail;
}
export function animatePlayheads() {
  if (!playing || !audioCtx) { playheadFrame = undefined; updatePlayheads(); return; }
  if (paused) { playheadFrame = undefined; updatePlayheads(playheadOffset); return; }
  try {
    // Ducking shares the animation clock with the playhead to avoid another loop.
    const voiceLevel = voiceMeter ? readVoiceLevel(voiceMeter) : 0;
    updateTrackMeters();
    for (const [name, nodes] of liveNodes) {
      const offset = Math.max(0, audioCtx.currentTime - playStartedAt);
      const config = settings(name, offset);
      nodes.gain.gain.setTargetAtTime(config.muted ? 0 : config.volume, audioCtx.currentTime, 0.018);
      if (nodes.effects.ducking) updateVoiceDucking(nodes.effects.ducking, voiceLevel, config.effects.ducking, audioCtx, true);
      if (nodes.effects.deEsser) updateDeEsser(nodes.effects.deEsser, config.effects.deEsser, audioCtx, true);
      if (nodes.effects.gate) updateNoiseGate(nodes.effects.gate, config.effects.gate, audioCtx, true);
      if (Object.keys(automationByTrack[name]?.lanes || {}).some(key => key !== 'volume' && !['ducking', 'deEsser', 'gate'].includes(key))) updateTrackEffects(nodes, config.effects, audioCtx, voiceLevel);
    }
    if (!playheadDragging) playheadOffset = Math.min(timelineDuration(), Math.max(0, audioCtx.currentTime - playStartedAt));
    updatePlayheads(playheadOffset);
    playheadFrame = requestAnimationFrame(animatePlayheads);
  } catch (error) {
    console.error('Live mixer update failed.', error);
    reportBrowserError(error, 'playback');
    stop();
    status(userFacingError(error, 'status.playbackChange'), true);
  }
}
export async function apiJson(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  headers.set('Accept-Language', getLanguage());
  let response, body;
  try {
    response = await fetch(url, { ...options, headers });
    body = await response.text();
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new StudioUiError('network');
  }
  return decodeApiResponse(body, response.status);
}

export function uploadFormDataWithProgress(url, form, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', url);
    request.setRequestHeader('Accept-Language', getLanguage());
    request.upload.addEventListener('progress', event => {
      if (event.lengthComputable) onProgress(Math.max(0, Math.min(100, Math.round(event.loaded / event.total * 100))));
    });
    request.addEventListener('load', () => {
      try { resolve(decodeApiResponse(request.responseText, request.status)); }
      catch (error) { reject(error); }
    });
    request.addEventListener('error', () => reject(new StudioUiError('network')));
    request.addEventListener('abort', () => reject(new StudioUiError('cancelled')));
    request.send(form);
  });
}

export function stop() {
  playbackToken += 1;
  if (playbackEndTimer) clearTimeout(playbackEndTimer);
  playbackEndTimer = undefined;
  if (playbackSignalTimer) clearInterval(playbackSignalTimer);
  playbackSignalTimer = undefined;
  playbackSignalChecks = 0;
  if (playheadFrame) cancelAnimationFrame(playheadFrame);
  playheadFrame = undefined;
  voiceMeter = undefined;
  liveNodes.forEach(nodes => {
    nodes.source.onended = null;
    try { nodes.source.stop(); } catch {}
    disposeTrackNodes(nodes);
  });
  liveNodes = new Map();
  clearTrackMeters();
  liveMaster?.disconnect();
  liveMaster = undefined;
  playing = false;
  paused = false;
  playheadOffset = 0;
  updatePlayheads();
  setTransportState();
}
export async function rebuildPlaybackGraph() {
  if (!playing || !audioCtx) return;
  const offset = paused ? playheadOffset : Math.max(0, audioCtx.currentTime - playStartedAt);
  const preservePause = paused;
  stop();
  playheadOffset = offset;
  if (!preservePause) return playMix();

  // Recreate paused sources while the audio context stays suspended.
  playStartedAt = audioCtx.currentTime - offset;
  playing = true;
  paused = true;
  setTransportState('paused');
  startPlaybackSources(offset);
  updatePlayheads(offset);
}
export async function playMix() {
  if (playing && audioCtx) {
    try {
      if (paused || audioCtx.state !== 'running') {
        await audioCtx.resume();
        if (audioCtx.state !== 'running') throw new Error('The audio context did not resume.');
        paused = false;
        setTransportState('playing');
        playheadFrame ??= requestAnimationFrame(animatePlayheads);
      } else {
        await audioCtx.suspend();
        paused = true;
        playheadOffset = Math.max(0, audioCtx.currentTime - playStartedAt);
        updatePlayheads(playheadOffset);
        setTransportState('paused');
      }
    } catch (error) {
      console.error('Could not change playback state.', error);
      reportBrowserError(error, 'playback');
      status(userFacingError(error, 'status.playbackChange'), true);
    }
    return;
  }

  if (!Object.keys(tracks).length) return;
  const startOffset = playheadOffset;
  stop();
  playheadOffset = startOffset;
  try {
    ensureAudioContext();
    // A context created after a long Demucs task is commonly suspended by Chrome.
    await audioCtx.resume();
    if (audioCtx.state !== 'running') throw new Error('The audio context did not resume.');
    playStartedAt = audioCtx.currentTime - playheadOffset;
    playbackToken += 1;
    playing = true;
    paused = false;
    setTransportState('playing');
    startPlaybackSources(playheadOffset);
    updatePlayheads(playheadOffset);
    playheadFrame = requestAnimationFrame(animatePlayheads);
  } catch (error) {
    stop();
    console.error('Audio playback could not start.', error);
    reportBrowserError(error, 'playback');
    status(userFacingError(error, 'status.playbackStart'), true);
  }
}
