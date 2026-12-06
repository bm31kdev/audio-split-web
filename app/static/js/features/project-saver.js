import {
  $, tracks, apiJson, status, autosaveNotice,
  clockTime, setPlaybackLabel,
} from '../audio-engine.js';
import { getLanguage, t } from '../i18n.js';
import { libraryLabels } from '../library-text.js';
import { savePayload } from '../track-state.js';
import { hasSpatialStyle } from '../spatial-audio.js';
import { supportsSpatialSettings } from '../spatial-compatibility.js';
import { reportBrowserError, StudioUiError, userFacingError } from '../ui-errors.js';

export function createProjectSaver({ state, deps }) {
  const { sameRenderParameters, updateStudioProjectButton, refreshLibrary, showAppPage } = deps;

  async function saveCurrentProject({ automatic = false } = {}) {
    if (state.transformBusy) {
      status(getLanguage() === 'en' ? 'Wait for the tempo/pitch render to finish before saving.' : 'Attendez la fin du rendu tempo/tonalité avant d’enregistrer.', true);
      return false;
    }
    if (!sameRenderParameters(state.renderedTransform, state.currentMixTransform)) {
      status(getLanguage() === 'en' ? 'Apply the current tempo/pitch preview before saving this project.' : 'Appliquez la préécoute de tempo/tonalité avant d’enregistrer le projet.', true);
      return false;
    }
    const labels = libraryLabels();
    const name = $('#projectNameInput').value.trim() || state.currentSourceName.replace(/\.[^.]+$/, '') || 'AudioSplit project';
    if (state.projectSaving || !Object.keys(tracks).length) return false;
    state.projectSaving = true;
    const savedRevision = state.projectRevision;
    const payload = savePayload();
    payload.transform = { ...state.currentMixTransform };
    try {
      const hasSpatialSettings = Object.values(payload.automation).some(({ spatial3d }) =>
        spatial3d?.speed !== undefined || spatial3d?.intensity !== undefined);
      const hasEnhancedSpatialSettings = Object.values(payload.automation).some(({ spatial3d }) => hasSpatialStyle(spatial3d));
      if ((hasSpatialSettings || hasEnhancedSpatialSettings) && (await supportsSpatialSettings(hasEnhancedSpatialSettings)) === false) {
        if (!automatic || state.incompatibleSaveRevision !== savedRevision) {
          state.incompatibleSaveRevision = savedRevision;
          const message = t('spatial.serverOutdated');
          status(message, true);
          autosaveNotice(automatic ? 'error' : 'manualError', message);
        }
        return false;
      }
      autosaveNotice('saving');
      let result;
      const replacesProjectStems = Boolean(state.activeProjectId && state.currentJobId);
      if (state.activeProjectId) result = await apiJson(`/api/library/projects/${state.activeProjectId}`, { method: 'PUT', body: JSON.stringify({ name, ...(replacesProjectStems ? { jobId: state.currentJobId, engine: state.currentEngine } : {}), ...payload }) });
      else {
        const folderId = $('#saveFolderSelect').value;
        if (!folderId) throw new StudioUiError('invalid_request', labels.needFolder);
        if (!state.currentJobId) throw new StudioUiError('file', labels.noAudio);
        result = await apiJson(`/api/library/folders/${folderId}/projects`, { method: 'POST', body: JSON.stringify({ jobId: state.currentJobId, name, sourceName: state.currentSourceName, mode: state.currentMode, engine: state.currentEngine, ...payload }) });
        state.activeProjectId = result.id;
      }
      if (replacesProjectStems || result.id) state.currentJobId = null;
      $('#projectNameInput').value = result.name || name;
      setPlaybackLabel(result.name || name);
      state.projectServerUnavailable = false;
      state.autosaveRetryDelay = 10_000;
      state.nextAutosaveAt = 0;
      if (state.projectRevision === savedRevision) state.projectDirty = false;
      await refreshLibrary();
      if (state.projectDirty) autosaveNotice('dirty'); else autosaveNotice('saved', clockTime());
      return true;
    } catch (error) {
      const networkUnavailable = error instanceof StudioUiError && error.code === 'network';
      if (networkUnavailable) {
        state.projectServerUnavailable = true;
        state.nextAutosaveAt = Date.now() + state.autosaveRetryDelay;
        state.autosaveRetryDelay = Math.min(60_000, state.autosaveRetryDelay * 2);
        console.warn('Project save paused because the local AudioSplit server is unreachable.');
      } else console.error('Project save failed.', error);
      reportBrowserError(error, 'project');
      const message = userFacingError(error, 'status.actionError');
      status(message, true);
      autosaveNotice(networkUnavailable ? 'networkError' : automatic ? 'error' : 'manualError', message);
      return false;
    } finally { state.projectSaving = false; }
  }

  async function openProjectSavePanel() {
    if (!Object.keys(tracks).length) return;
    try {
      await refreshLibrary();
      if (!state.libraryData.folders.length) {
        const folder = await apiJson('/api/library/folders', { method: 'POST', body: JSON.stringify({ name: libraryLabels().defaultFolder }) });
        state.selectedFolderId = folder.id;
        await refreshLibrary();
      }
      showAppPage('projects');
      requestAnimationFrame(() => {
        $('#saveProjectPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
        $('#projectNameInput').focus();
        if (!state.activeProjectId) $('#projectNameInput').select();
      });
    } catch (error) {
      status(userFacingError(error, 'status.actionError'), true);
    }
  }

  return { saveCurrentProject, openProjectSavePanel };
}
