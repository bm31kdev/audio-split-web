import {
  $, tracks, effectsByTrack, automationByTrack, MAX_DECODED_STEM_BYTES,
  effectDefaults, ensureAudioContext, getAudioContext, stemInfo, status,
  setTransportState, setPlaybackLabel, apiJson, drawWaveform, refreshAutomation,
  autosaveNotice,
} from '../audio-engine.js';
import { getLanguage, t } from '../i18n.js';
import { reportBrowserError, StudioUiError, userFacingError } from '../ui-errors.js';
import { setSmoothingOptions } from './smoothing-state.js';

export function createProjectLoader({ state, deps }) {
  const {
    getInteractionModal, saveCurrentProject, normalizeSeparationEngine,
    getSavedSeparationEngine, clearMixerForReplacement, defaultPitchTrack,
    updateStudioProjectButton, renderTracks, setTransformInputs, syncTransformUi,
    sameRenderParameters, renderTransform, showAppPage, navigateToProject, undoHistory,
  } = deps;

  async function confirmCurrentMixReplacement() {
    if (state.transformBusy) {
      status(getLanguage() === 'en' ? 'Wait for the tempo/pitch render to finish before replacing the current mix.' : 'Attendez la fin du rendu tempo/tonalité avant de remplacer le mix actuel.', true);
      return false;
    }
    if (state.activeProjectId) {
      if (!state.projectDirty) return true;
      if (state.projectSaving) {
        status(getLanguage() === 'en' ? 'The current project is still saving. Try again in a moment.' : 'Le projet actuel est encore en cours de sauvegarde. Réessayez dans un instant.', true);
        return false;
      }
      return saveCurrentProject({ automatic: true });
    }
    if (state.currentJobId) {
      const dialogs = await getInteractionModal();
      return dialogs.confirm({ title: t('interaction.replaceTitle'), description: t('interaction.replaceMessage') });
    }
    return true;
  }

  async function openSavedProject(projectId) {
    try {
      if (!(await confirmCurrentMixReplacement())) return;
      const project = await apiJson(`/api/library/projects/${projectId}`);
      const decodedStemBytes = Object.values(project.stemDecodedBytes || {}).reduce((sum, value) => sum + Number(value || 0), 0);
      const largestDownloadBytes = Math.max(0, ...Object.values(project.stemFileBytes || {}).map(value => Number(value || 0)));
      if (decodedStemBytes + largestDownloadBytes > MAX_DECODED_STEM_BYTES) throw new StudioUiError('memory', t('status.decodeMemoryLimit'));
      ensureAudioContext();
      clearMixerForReplacement();
      setSmoothingOptions(project.smoothing || {});
      status(getLanguage() === 'en' ? 'Loading project audio…' : 'Chargement de l’audio du projet…');
      const decoded = [];
      for (const name of project.stems) {
        const response = await fetch(project.audio[name]);
        if (!response.ok) throw new StudioUiError('file', t('status.trackMissing', { track: t(stemInfo[name].titleKey) }));
        const bytes = await response.arrayBuffer();
        decoded.push([name, await getAudioContext().decodeAudioData(bytes)]);
      }
      state.currentMixTransform = { tempoRatio: 1, pitchSemitones: 0, sourceBpm: null, targetBpm: null, ...(project.transform || {}) };
      state.currentMixTransform.pitchTrack = defaultPitchTrack(project.stems, state.currentMixTransform.pitchTrack);
      decoded.forEach(([name, buffer]) => {
        tracks[name] = buffer;
        effectsByTrack[name] = { ...effectDefaults, ...(project.effects?.[name] || {}) };
        const curve = project.automation?.[name] || { points: [{ time: 0, pan: 0 }, { time: buffer.duration, pan: 0 }], selected: 0 };
        const ratio = Number(state.currentMixTransform.tempoRatio) || 1;
        const automationScale = time => time / ratio;
        automationByTrack[name] = { ...curve, points: curve.points.map(point => ({ ...point, time: automationScale(point.time) })), lanes: Object.fromEntries(Object.entries(curve.lanes || {}).map(([parameter, points]) => [parameter, points.map(point => ({ ...point, time: automationScale(point.time) }))])) };
      });
      state.renderedTransform = { ...state.currentMixTransform, tempoRatio: 1, pitchSemitones: 0 };
      setTransformInputs(state.currentMixTransform);
      state.currentSourceName = project.sourceName || project.name;
      setPlaybackLabel(project.name || state.currentSourceName);
      state.currentMode = project.mode || 'simple';
      state.currentEngine = normalizeSeparationEngine(project.engine || getSavedSeparationEngine());
      document.querySelector(`input[name="splitMode"][value="${state.currentMode}"]`).checked = true;
      state.currentJobId = null;
      state.activeProjectId = project.id;
      state.selectedFolderId = project.folderId || state.selectedFolderId;
      state.projectDirty = false;
      updateStudioProjectButton();
      $('#fileName').textContent = state.currentSourceName;
      $('#projectNameInput').value = project.name;
      renderTracks(project.stems, project.settings || {});
      $('#mixer').classList.remove('hidden');
      $('#exportButton').disabled = false;
      setTransportState();
      syncTransformUi();
      if (!sameRenderParameters(state.currentMixTransform, state.renderedTransform)) {
        status(getLanguage() === 'en' ? 'Restoring saved tempo and pitch settings…' : 'Restauration du tempo et de la tonalité du projet…');
        try { await renderTransform(state.currentMixTransform); }
        catch (error) {
          reportBrowserError(error, 'transform');
          const detail = userFacingError(error, 'transform.error');
          state.currentMixTransform = { tempoRatio: 1, pitchSemitones: 0, sourceBpm: state.currentMixTransform.sourceBpm, targetBpm: state.currentMixTransform.sourceBpm, pitchTrack: state.currentMixTransform.pitchTrack };
          state.renderedTransform = { ...state.currentMixTransform };
          setTransformInputs(state.currentMixTransform);
          syncTransformUi();
          status(getLanguage() === 'en' ? `Saved tempo/pitch settings could not be restored: ${detail}. The original project audio is loaded.` : `Les réglages de tempo/tonalité n’ont pas pu être restaurés : ${detail}. L’audio original du projet est chargé.`, true);
        }
      }
      autosaveNotice('ready');
      requestAnimationFrame(() => { project.stems.forEach(name => drawWaveform(name, tracks[name])); project.stems.forEach(refreshAutomation); });
      showAppPage('studio', { updateUrl: false });
      const canonicalProjectPath = `/studio/${encodeURIComponent(project.id)}`;
      if (location.pathname !== canonicalProjectPath) navigateToProject(project.id);
      status(getLanguage() === 'en' ? 'Project loaded from local storage.' : 'Projet chargé depuis le stockage local.');
      undoHistory.reset();
    } catch (error) {
      console.error('Could not load local project.', error);
      reportBrowserError(error, 'project');
      status(userFacingError(error, 'status.actionError'), true);
    }
  }

  return { confirmCurrentMixReplacement, openSavedProject };
}
