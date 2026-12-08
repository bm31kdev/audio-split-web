import {
  $, tracks, automationByTrack, audioCtx, playStartedAt, playheadOffset,
  playing, paused, status, stemInfo, automationValue, refreshAutomation,
  playMix, seekMix, timelineDuration,
} from '../audio-engine.js';
import { formatShortcut, getShortcutAction, getShortcutBindings, getShortcutVolumeTargets } from '../keyboard-shortcuts.js';
import { getLanguage, t } from '../i18n.js';

export function createShortcutController({ state, deps }) {
  const { markProjectDirty } = deps;

  function rememberActiveTrack(event) {
    const target = event.target instanceof Element ? event.target : null;
    const track = target?.closest('.track[data-track]');
    if (track && tracks[track.dataset.track]) state.activeTrackName = track.dataset.track;
  }

  document.addEventListener('pointermove', event => {
    state.lastPointerPosition = { x: event.clientX, y: event.clientY };
    rememberActiveTrack(event);
  });
  document.addEventListener('pointerdown', event => {
    state.lastPointerPosition = { x: event.clientX, y: event.clientY };
    rememberActiveTrack(event);
  });
  document.addEventListener('focusin', rememberActiveTrack);
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.key === 'Escape') return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    const action = getShortcutAction(event);
    if (!action) return;
    if (target?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')) return;
    if (action === 'playPause' && target?.closest('button, a') && !target.closest('#playButton, #stopButton')) return;
    if (document.querySelector('.fx-modal[aria-hidden="false"], .language-modal[aria-hidden="false"], .changelog-modal[aria-hidden="false"], .interaction-modal[aria-hidden="false"], .key-modal[aria-hidden="false"]')) return;
    if ($('#studioPage')?.classList.contains('hidden') || $('#mixer')?.classList.contains('hidden') || !Object.keys(tracks).length) return;

    if (action === 'vocalCut' || action === 'vocalRestore') {
      event.preventDefault();
      if (!playing || paused || !audioCtx) { state.trackCutStart = null; return; }
      const isRestore = action === 'vocalRestore';
      const actionKey = isRestore ? 'shortcuts.restore' : 'shortcuts.cut';
      const shortcut = formatShortcut(getShortcutBindings()[action], getLanguage());
      if (state.lastPointerPosition) rememberActiveTrack({ target: document.elementFromPoint(state.lastPointerPosition.x, state.lastPointerPosition.y) });
      const trackName = state.activeTrackName || (Object.keys(tracks).length === 1 ? Object.keys(tracks)[0] : null);
      if (!trackName) {
        state.trackCutStart = null;
        status(t(`${actionKey}HoverRequired`, { shortcut }));
        return;
      }
      const targetTrack = tracks[trackName];
      if (!targetTrack) {
        state.trackCutStart = null;
        status(t('shortcuts.cutTrackUnavailable', { track: t(stemInfo[trackName]?.titleKey || 'stem.vocals') }), true);
        return;
      }
      const duration = targetTrack.duration;
      const now = Math.max(0, Math.min(duration, audioCtx.currentTime - playStartedAt));
      if (state.trackCutStart === null || state.trackCutStart.track !== trackName || state.trackCutStart.action !== action) {
        state.trackCutStart = { time: now, track: trackName, action };
        document.querySelector(`[data-track="${trackName}"]`)?.classList.add('is-shortcut-cut-target');
        window.setTimeout(() => document.querySelector(`[data-track="${trackName}"]`)?.classList.remove('is-shortcut-cut-target'), 900);
        const promptKey = isRestore ? 'shortcuts.restoreFirstPress' : 'shortcuts.cutFirstPress';
        status(t(promptKey, { track: t(stemInfo[trackName]?.titleKey || 'stem.vocals'), shortcut }));
        return;
      }

      const start = state.trackCutStart.time;
      state.trackCutStart = null;
      const end = now;
      if (end - start < 0.06) {
        status(t(isRestore ? 'shortcuts.restoreTooShort' : 'shortcuts.cutTooShort', { shortcut }));
        return;
      }

      const volumeInput = document.querySelector(`[data-control="${trackName}"][data-param="volume"]`);
      const automation = automationByTrack[trackName];
      if (!volumeInput || !automation) return;
      automation.lanes ||= {};
      const lane = automation.lanes.volume || [];
      const baseAtStart = automationValue(trackName, 'volume', start, Number(volumeInput.value));
      const baseAtEnd = automationValue(trackName, 'volume', end, Number(volumeInput.value));
      const fade = Math.min(0.045, (end - start) / 3);
      const targetVolume = getShortcutVolumeTargets()[action];
      const volumePoints = [
        { time: start, value: baseAtStart },
        { time: start + fade, value: targetVolume },
        { time: end - fade, value: targetVolume },
        { time: end, value: baseAtEnd },
      ];
      automation.lanes.volume = lane.filter(point => point.time < start || point.time > end).concat(volumePoints).sort((a, b) => a.time - b.time);
      automation.activeLane = 'volume';
      automation.selected = automation.lanes.volume.indexOf(volumePoints[0]);
      refreshAutomation(trackName);
      markProjectDirty();
      document.querySelector(`[data-track="${trackName}"]`)?.classList.add('is-shortcut-cut-target');
      window.setTimeout(() => document.querySelector(`[data-track="${trackName}"]`)?.classList.remove('is-shortcut-cut-target'), 900);
      const appliedKey = isRestore ? 'shortcuts.restoreAppliedTrack' : 'shortcuts.cutAppliedTrack';
      status(t(appliedKey, { track: t(stemInfo[trackName]?.titleKey || 'stem.vocals'), volume: targetVolume }));
    } else if (action === 'playPause') {
      event.preventDefault();
      state.trackCutStart = null;
      void playMix();
    } else if (action === 'seekBack10' || action === 'seekForward10') {
      event.preventDefault();
      const now = playing && !paused && audioCtx ? Math.max(0, audioCtx.currentTime - playStartedAt) : playheadOffset;
      seekMix(now + (action === 'seekForward10' ? 10 : -10));
    } else if (action === 'seekBack30' || action === 'seekForward30') {
      event.preventDefault();
      const now = playing && !paused && audioCtx ? Math.max(0, audioCtx.currentTime - playStartedAt) : playheadOffset;
      seekMix(now + (action === 'seekForward30' ? 30 : -30));
    } else if (action === 'goToStart') {
      event.preventDefault();
      seekMix(0);
    } else if (action === 'goToEnd') {
      event.preventDefault();
      seekMix(timelineDuration());
    }
  });
}
