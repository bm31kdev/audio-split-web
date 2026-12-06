import { tracks, status } from '../audio-engine.js';
import { t } from '../i18n.js';
import { StudioUiError } from '../ui-errors.js';

export function createRefinementWorkflow({ state, deps }) {
  const {
    sameRenderParameters, saveCurrentProject, renderTransform,
    updateStudioProjectButton, undoHistory, markProjectDirty,
  } = deps;

  function getRefineSource() {
    if ((!state.currentJobId && !state.activeProjectId) || state.transformBusy || state.activeSeparationRequestId) return null;
    const projectIsSource = Boolean(state.activeProjectId && !state.currentJobId);
    const base = state.currentJobId ? `/api/jobs/${state.currentJobId}` : `/api/library/projects/${state.activeProjectId}`;
    return {
      projectId: projectIsSource ? state.activeProjectId : null,
      jobId: state.currentJobId || null,
      saveProjectId: state.activeProjectId,
      audio: Object.fromEntries(Object.keys(tracks).map(name => [name, `${base}/${name}`])),
    };
  }

  async function applyRefinedStems(result, source) {
    const current = getRefineSource();
    if (!current || current.projectId !== source.projectId || current.jobId !== source.jobId || current.saveProjectId !== source.saveProjectId
        || !sameRenderParameters(state.renderedTransform, state.currentMixTransform)) throw new StudioUiError('conflict', t('refine.sourceChanged'));
    if (state.projectSaving || (state.activeProjectId && state.projectDirty && !(await saveCurrentProject({ automatic: true })))) {
      throw new StudioUiError('conflict', t('refine.savePending'));
    }
    if (!(await renderTransform(state.currentMixTransform, { sourceJobId: result.jobId }))) throw new Error(t('refine.error'));
    const sourceProjectId = source.saveProjectId || source.projectId;
    state.currentJobId = result.jobId;
    state.currentEngine = 'htdemucs_ft';
    state.activeProjectId = sourceProjectId || null;
    if (sourceProjectId) {
      const originalFolder = state.libraryData.folders.find(folder => folder.projects.some(project => project.id === sourceProjectId));
      if (originalFolder) state.selectedFolderId = originalFolder.id;
    }
    updateStudioProjectButton();
    undoHistory.reset();
    markProjectDirty();
    status(t('refine.applied'));
  }

  return { getRefineSource, applyRefinedStems };
}
