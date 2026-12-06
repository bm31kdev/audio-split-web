import {
  $, tracks, automationByTrack, status, stemInfo, updateLiveMix,
  rebuildPlaybackGraph, playing, paused, playMix, refreshAutomation, stop,
} from '../audio-engine.js';
import { t } from '../i18n.js';
import { reportBrowserError, userFacingError } from '../ui-errors.js';

export function createSpatialActions({ state, deps }) {
  const { undoHistory, markProjectDirty } = deps;

  async function transformMixTo8D({ targetTrack = 'all', waypoints, ...settings }) {
    const button = $('#spatialize8dButton');
    const loadedNames = Object.keys(tracks);
    const names = targetTrack === 'all' ? loadedNames : loadedNames.includes(targetTrack) ? [targetTrack] : [];
    if (!names.length) { status(t('spatial.noTracks'), true); return false; }
    if (state.transformBusy) { status(t('spatial.waitForTransform'), true); return false; }

    button.disabled = true;
    button.dataset.busy = 'true';
    undoHistory.beginInteraction('spatialize-8d');
    try {
      status(t('spatial.analyzing', { count: names.length }), false, true);
      await new Promise(resolve => requestAnimationFrame(resolve));
      for (const [index, name] of names.entries()) {
        status(t('spatial.processing', { current: index + 1, total: names.length, track: t(stemInfo[name]?.titleKey || 'stem.accompaniment') }), false, true);
        const automation = automationByTrack[name] ||= { points: [], lanes: {}, selected: 0, activeEffects: [] };
        automation.spatial3d = { enabled: true, phase: 0, waypoints: waypoints.map(point => ({ ...point })), ...settings };
        automation.activeLane = 'pan';
        automation.selected = 0;
        refreshAutomation(name);
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      updateLiveMix();
      if (playing) await rebuildPlaybackGraph();
      markProjectDirty();
      status('', false, true);
      status(t('spatial.done', { count: names.length }));
      if (!playing || paused) await playMix();
      return true;
    } catch (error) {
      console.error('8D track transformation failed.', error);
      reportBrowserError(error, 'spatial');
      status('', false, true);
      status(userFacingError(error, 'spatial.failed'), true);
      return false;
    } finally {
      undoHistory.endInteraction('spatialize-8d');
      delete button.dataset.busy;
      button.disabled = !Object.keys(tracks).length;
    }
  }

  async function resetMix8D(targetTrack = 'all') {
    if (state.transformBusy) { status(t('spatial.waitForTransform'), true); return false; }
    const names = (targetTrack === 'all' ? Object.keys(tracks) : [targetTrack])
      .filter(name => tracks[name] && automationByTrack[name]?.spatial3d);
    if (names.length) {
      for (const name of names) delete automationByTrack[name].spatial3d;
      markProjectDirty();
      if (playing) {
        try { await rebuildPlaybackGraph(); }
        catch (error) {
          console.error('Could not rebuild playback after removing 8D.', error);
          stop();
          status(t('status.playbackChange'), true);
          return true;
        }
      }
    }
    status(t('spatial.resetDone'));
    return true;
  }

  return { transformMixTo8D, resetMix8D };
}
