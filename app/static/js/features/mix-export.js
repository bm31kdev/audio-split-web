import {
  $, tracks, automationByTrack, MAX_EXPORT_WORKING_BYTES, WAV_RIFF_MAX_BYTES, status,
  settings, combinedPan, getAutomationPan, createTrackNodes, updateTrackEffects,
  schedulePan, createMasterLimiter, effectTailSeconds, scheduleBinauralOrbit, stop,
} from '../audio-engine.js';
import { getLanguage, t } from '../i18n.js';
import { reportBrowserError, StudioUiError, userFacingError } from '../ui-errors.js';
import { scheduleOfflineDeEsser } from '../effects/de-esser.js';
import { scheduleOfflineNoiseGate } from '../effects/noise-gate.js';
import { scheduleOfflineVoiceDucking } from '../effects/voice-ducking.js';

function encodeWavInWorker(buffer, confirmPeak) {
  const worker = new Worker(new URL('../wav-encoder-worker.js', import.meta.url), { type: 'module' });
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => new Float32Array(buffer.getChannelData(channel)));
  return new Promise((resolve, reject) => {
    worker.onmessage = async ({ data }) => {
      if (Number.isFinite(data.peak)) {
        try { worker.postMessage({ type: await confirmPeak(data.peak) ? 'continue' : 'cancel' }); }
        catch (error) { worker.terminate(); reject(error); }
        return;
      }
      worker.terminate();
      if (data.error) reject(new Error(data.error)); else resolve(data);
    };
    worker.onerror = (event) => { worker.terminate(); reject(new Error(event.message || 'WAV encoding worker failed.')); };
    worker.postMessage({ channels, sampleRate: buffer.sampleRate }, channels.map(channel => channel.buffer));
  });
}

export function createMixExporter({ getInteractionModal }) {
  async function exportMix() {
    if (!Object.keys(tracks).length) return;
    const button = $('#exportButton');
    if (button.disabled) return;
    button.disabled = true;
    try {
      stop();
      const duration = Math.max(...Object.values(tracks).map(buffer => buffer.duration));
      const rate = tracks.vocals.sampleRate;
      const renderDuration = duration + effectTailSeconds();
      const renderLength = Math.ceil(renderDuration * rate);
      const decodedBytes = Object.values(tracks).reduce((total, buffer) => total + buffer.length * buffer.numberOfChannels * 4, 0);
      const renderBytes = renderLength * 2 * 4;
      const wavBytes = renderLength * 2 * 2 + 44;
      const workingBytes = decodedBytes + renderBytes * 2 + wavBytes * 2;
      if (workingBytes > MAX_EXPORT_WORKING_BYTES) throw new StudioUiError('memory', t('status.exportMemoryLimit'));
      if (wavBytes - 44 + 36 > WAV_RIFF_MAX_BYTES) throw new StudioUiError('file', t('status.exportTooLarge'));
      const offline = new OfflineAudioContext(2, renderLength, rate);
      const master = createMasterLimiter(offline);
      const offlineNodes = new Map();
      for (const [name, buffer] of Object.entries(tracks)) {
        const source = offline.createBufferSource();
        const config = settings(name, 0);
        const nodes = createTrackNodes(offline, source, name, config, master);
        source.buffer = buffer;
        schedulePan(nodes.panner, name, config, 0, 0, buffer.duration);
        scheduleBinauralOrbit(nodes.spatializer, automationByTrack[name]?.spatial3d, 0, 0, buffer.duration, time => combinedPan(getAutomationPan(name, time), config));
        source.start();
        offlineNodes.set(name, nodes);
      }
      if (tracks.vocals) {
        const vocalSettings = settings('vocals', 0);
        const vocalGain = vocalSettings.muted ? 0 : vocalSettings.volume;
        for (const [name, nodes] of offlineNodes) {
          if (nodes.effects.ducking) scheduleOfflineVoiceDucking(nodes.effects.ducking, tracks.vocals, settings(name, 0).effects.ducking, offline, vocalGain);
        }
      }
      for (const [name, nodes] of offlineNodes) if (nodes.effects.deEsser) scheduleOfflineDeEsser(nodes.effects.deEsser, tracks[name], settings(name, 0).effects.deEsser);
      for (const [name, nodes] of offlineNodes) if (nodes.effects.gate) scheduleOfflineNoiseGate(nodes.effects.gate, tracks[name], settings(name, 0).effects.gate, offline);
      for (const [name, nodes] of offlineNodes) {
        const lanes = automationByTrack[name]?.lanes || {};
        if (lanes.volume?.length && tracks[name].duration > 0.02) {
          const trackDuration = tracks[name].duration;
          const sampleCount = Math.min(120_001, Math.max(2, Math.ceil(trackDuration * 60) + 1));
          const curve = new Float32Array(sampleCount);
          const base = settings(name, 0);
          for (let index = 0; index < sampleCount; index += 1) {
            const time = trackDuration * index / (sampleCount - 1);
            curve[index] = base.muted ? 0 : settings(name, time).volume;
          }
          nodes.gain.gain.cancelScheduledValues(0);
          nodes.gain.gain.setValueCurveAtTime(curve, 0, trackDuration);
        }
        const keyframeTimes = [...new Set(Object.entries(lanes).filter(([key]) => key !== 'volume').flatMap(([, points]) => points.map(point => Math.max(0, Math.min(tracks[name].duration, point.time)))))].sort((a, b) => a - b);
        for (const time of keyframeTimes) updateTrackEffects(nodes, settings(name, time).effects, { currentTime: time }, 0);
      }
      status(t('status.rendering'));
      const rendered = await offline.startRendering();
      const result = await encodeWavInWorker(rendered, async peak => {
        if (peak < 0.98) return true;
        const peakDb = 20 * Math.log10(peak);
        const formattedPeak = new Intl.NumberFormat(getLanguage() === 'en' ? 'en-US' : 'fr-FR', { maximumFractionDigits: 1 }).format(peakDb);
        const dialogs = await getInteractionModal();
        return dialogs.confirm({ title: t('interaction.exportWarningTitle'), description: t('status.exportPeakWarning', { peak: formattedPeak }), acceptLabel: t('interaction.exportAnyway'), cancelLabel: t('interaction.cancel') });
      });
      if (result.cancelled) { status(t('status.exportCancelled')); return; }
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'audiosplit-mix-stereo.wav';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status(result.normalized ? t('status.exportedNormalized') : t('status.exported'));
    } catch (error) {
      console.error('Audio export failed.', error);
      reportBrowserError(error, 'export');
      status(userFacingError(error, 'status.exportError'), true);
    } finally {
      button.disabled = !Object.keys(tracks).length;
    }
  }

  return { exportMix };
}
