import {
  $, tracks, autosaveNotice, playing, paused, playStartedAt,
  getAudioContext, updatePlayheads, setTransportState, drawWaveform,
  refreshAutomation,
} from '../audio-engine.js';
import { getLanguage, onLanguageChange } from '../i18n.js';
import { snapshotTrackControls, renderTracks } from '../track-state.js';
import { enhanceStyledDropdowns } from '../styled-dropdowns.js';

export function createLanguageSync({ state, deps }) {
  const {
    setAnalysisStatus, syncTransformUi, setupAnalysisKeyOptions,
    updateAnalysisOrigins, renderLibrary,
  } = deps;

  onLanguageChange(() => {
    enhanceStyledDropdowns(document);
    $('#libraryButton').textContent = getLanguage() === 'en' ? 'Projects' : 'Projets';
    setAnalysisStatus(state.currentAnalysisStatusKey, $('#analysisStatus').dataset.state || '');
    syncTransformUi();
    setupAnalysisKeyOptions();
    updateAnalysisOrigins();
    if (state.activeProjectId) autosaveNotice(state.projectServerUnavailable ? 'networkError' : state.projectDirty ? 'dirty' : 'ready');
    else if (state.currentJobId) autosaveNotice('waiting');
    if ($('#libraryModal')) renderLibrary();
    const names = Object.keys(tracks);
    if (names.length) {
      const savedControls = snapshotTrackControls(names);
      state.fxModal?.close();
      renderTracks(names, savedControls);
      requestAnimationFrame(() => {
        names.forEach(name => { if (tracks[name]) drawWaveform(name, tracks[name]); });
        names.forEach(refreshAutomation);
        updatePlayheads(Math.max(0, getAudioContext() ? getAudioContext().currentTime - playStartedAt : 0));
      });
    }
    setTransportState(playing ? (paused ? 'paused' : 'playing') : 'stopped');
  });
}
