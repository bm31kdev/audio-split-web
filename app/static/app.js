import { $, tracks, automationByTrack, automationLanesForTrack, effectDefaults, MAX_DECODED_STEM_BYTES, MAX_EXPORT_WORKING_BYTES, WAV_RIFF_MAX_BYTES, effectsByTrack, audioCtx, autosaveNotice, clockTime, status, startSeparationProgressPolling, stopSeparationProgressPolling, ensureAudioContext, getAudioContext, settings, updateLiveMix, updateOutputs, formatTime, tickStep, getAutomationPan, automationValue, combinedPan, disposeTrackNodes, createTrackNodes, updateTrackEffects, schedulePan, drawWaveform, stemInfo, icon, speakerIcon, playIcon, pauseIcon, setTransportState, setPlaybackLabel, ensureAutomation, automationCoordinates, selectAutomationPoint, moveAutomationPoint, refreshAutomation, bindAutomation, bindTrackTimelineZoom, fxModalInstance, setFxModal, panCurveModalInstance, setPanCurveModal, setAutomationEffectModal, removeTrackEffect, rebuildPlaybackGraph, bindFxButtons, getSaturationTarget, getWidthTarget, timelineDuration, updatePlayheads, seekMix, seekFromPlayhead, bindPlayheadSeeking, startPlaybackSources, createMasterLimiter, effectTailSeconds, animatePlayheads, stop, playMix, playing, paused, playStartedAt, playheadOffset, apiJson, uploadFormDataWithProgress, generateAutomationCurvePoints, scheduleBinauralOrbit, updateSmoothingGraph } from './js/audio-engine.js?v=1.9.14';
import { createAutomationEffectModal, createAccountModal, createCurveResetModal, createFxModal, createInteractionModal, createKeyModal, createLanguageModal, createMusicAnalysisModal, createPanCurveModal, createReleaseDetailsModal, createSettingsModal, createShortcutsModal, createTransformModal, mountModalComponents } from './js/modal-manager.js?v=1.9.2';
import { applyTranslations, onLanguageChange, getLanguage, t } from './js/i18n.js?v=1.9.0';
import { libraryLabels } from './js/library-text.js?v=1.7.15.18';
import { mountButtonComponent } from './js/button-component.js?v=1.7.15';
import { snapshotTrackControls, savePayload, renderTracks, resetTrackCurves } from './js/track-state.js?v=1.9.13';
import { reportBrowserError, StudioUiError, userFacingError } from './js/ui-errors.js?v=1.7.15.18';
import { bindDiagnosticsButton } from './js/diagnostics-modal.js?v=1.7.15.20';
import { lucideIcon } from './js/lucide.js?v=1.7.15';
import { scheduleOfflineDeEsser } from './js/effects/de-esser.js?v=1.7.15';
import { scheduleOfflineNoiseGate } from './js/effects/noise-gate.js?v=1.7.15';
import { scheduleOfflineVoiceDucking } from './js/effects/voice-ducking.js?v=1.7.15';
import { analyzeAudioFile, formatDbfs, formatDuration } from './js/music-analysis.js?v=1.7.15';
import { enhanceStyledDropdowns } from './js/styled-dropdowns.js?v=1.7.15';
import { getShortcutAction } from './js/keyboard-shortcuts.js?v=1.7.15';
import { createUndoHistory } from './js/undo-history.js?v=1.7.15';
import { createSpatialSceneModal } from './js/spatial-scene.js?v=1.8.3';
import { hasSpatialStyle } from './js/spatial-audio.js?v=1.7.15.4';
import { supportsSpatialSettings } from './js/spatial-compatibility.js?v=1.7.15';
import { createRefineModal } from './js/stem-refinement.js?v=1.9.0';
import { createMusicEditor } from './js/features/music-editor.js?v=1.7.15.9';
import { createModalSetup } from './js/features/modal-setup.js?v=1.9.12';
import { setSmoothingOptions } from './js/features/smoothing-state.js?v=1.9.0';
import { createCacheActions } from './js/features/cache-actions.js?v=1.9.1';
window.addEventListener('error', event => { if (event.error) reportBrowserError(event.error, 'interface'); });
window.addEventListener('unhandledrejection', event => reportBrowserError(event.reason, 'interface'));
enhanceStyledDropdowns(document);
await mountButtonComponent($('#buttonComponentRoot'));
let fxModal, languageModal, settingsModal, accountModal, releaseDetailsModal, diagnosticsModal, interactionModal, keyModal, transformModal, automationEffectModal, musicAnalysisModal, shortcutsModal;
let panCurvesModal;
let resolveInteractionModalReady;
const interactionModalReady = new Promise(resolve => { resolveInteractionModalReady = resolve; });
let resolveAnalysisModalReady;
const analysisModalReady = new Promise(resolve => { resolveAnalysisModalReady = resolve; });
const getInteractionModal = () => interactionModal ? Promise.resolve(interactionModal) : interactionModalReady;
const { clearAudioSplitCache, confirmClearAudioSplitCache } = createCacheActions({
  apiJson, t, status, getLanguage,
  formatBytes: value => formatBytes(value),
  getInteractionModal, userFacingError,
});
let currentJobId = null, currentSourceName = '', currentMode = 'simple', currentEngine = 'mdx', activeProjectId = null;
let projectDirty = false, projectSaving = false, projectRevision = 0;
let projectServerUnavailable = false, autosaveRetryDelay = 10_000, nextAutosaveAt = 0;
let incompatibleSaveRevision = -1;
let trackCutStart = null;
let activeTrackName = null;
let lastPointerPosition = null;
let activeSeparationRequestId = null, separationCancelRequested = false;
let analysisRequestId = 0, currentMusicAnalysis = null, currentAnalysisStatusKey = 'analysis.waiting', currentAnalysisFile = null, analysisPromise = Promise.resolve(null);
let currentMixTransform = { tempoRatio: 1, pitchSemitones: 0, sourceBpm: null, targetBpm: null };
let renderedTransform = { ...currentMixTransform }, transformBusy = false;
const musicState = {
  get currentAnalysisStatusKey() { return currentAnalysisStatusKey; }, set currentAnalysisStatusKey(value) { currentAnalysisStatusKey = value; },
  get currentMusicAnalysis() { return currentMusicAnalysis; }, set currentMusicAnalysis(value) { currentMusicAnalysis = value; },
  get currentAnalysisFile() { return currentAnalysisFile; }, set currentAnalysisFile(value) { currentAnalysisFile = value; },
  get analysisPromise() { return analysisPromise; }, set analysisPromise(value) { analysisPromise = value; },
  get analysisRequestId() { return analysisRequestId; }, set analysisRequestId(value) { analysisRequestId = value; },
  get currentMixTransform() { return currentMixTransform; }, set currentMixTransform(value) { currentMixTransform = value; },
  get renderedTransform() { return renderedTransform; }, set renderedTransform(value) { renderedTransform = value; },
  get transformBusy() { return transformBusy; }, set transformBusy(value) { transformBusy = value; },
  get currentJobId() { return currentJobId; },
  get activeProjectId() { return activeProjectId; },
  get activeSeparationRequestId() { return activeSeparationRequestId; },
  get transformModal() { return transformModal; },
};
const musicEditor = createMusicEditor({
  state: musicState,
  analysisModalReady,
  deps: {
    $, tracks, automationByTrack, stemInfo, t, getLanguage, StudioUiError,
    userFacingError, reportBrowserError, analyzeAudioFile, formatDbfs,
    formatDuration, ensureAudioContext, apiJson, MAX_DECODED_STEM_BYTES,
    snapshotTrackControls, renderTracks, getAudioContext, drawWaveform,
    refreshAutomation, setTransportState, seekMix, playMix, stop,
    updateUndoButtons, status, timelineDuration, formatTime, markProjectDirty,
    audioCtx, playing, paused, playStartedAt, playheadOffset,
  },
});
const {
  setupAnalysisKeyOptions, setAnalysisStatus, updateAnalysisOrigins,
  setTransformStatus, defaultPitchTrack, setTransformInputs, readTransformInputs,
  sameRenderParameters, sameTransform, syncTransformUi, renderTransform,
  previewTransform, applyTransform, showTransformError, chooseTargetKey,
  displayMusicAnalysis, musicalKeys,
} = musicEditor;
const modalState = {
  get fxModal() { return fxModal; }, set fxModal(value) { fxModal = value; },
  get languageModal() { return languageModal; }, set languageModal(value) { languageModal = value; },
  get settingsModal() { return settingsModal; }, set settingsModal(value) { settingsModal = value; },
  get accountModal() { return accountModal; }, set accountModal(value) { accountModal = value; },
  get releaseDetailsModal() { return releaseDetailsModal; }, set releaseDetailsModal(value) { releaseDetailsModal = value; },
  get diagnosticsModal() { return diagnosticsModal; }, set diagnosticsModal(value) { diagnosticsModal = value; },
  get interactionModal() { return interactionModal; }, set interactionModal(value) { interactionModal = value; },
  get keyModal() { return keyModal; }, set keyModal(value) { keyModal = value; },
  get transformModal() { return transformModal; }, set transformModal(value) { transformModal = value; },
  get automationEffectModal() { return automationEffectModal; }, set automationEffectModal(value) { automationEffectModal = value; },
  get musicAnalysisModal() { return musicAnalysisModal; }, set musicAnalysisModal(value) { musicAnalysisModal = value; },
  get shortcutsModal() { return shortcutsModal; }, set shortcutsModal(value) { shortcutsModal = value; },
  get panCurvesModal() { return panCurvesModal; }, set panCurvesModal(value) { panCurvesModal = value; },
  get resolveAnalysisModalReady() { return resolveAnalysisModalReady; }, get resolveInteractionModalReady() { return resolveInteractionModalReady; },
  get currentSourceName() { return currentSourceName; }, get currentMixTransform() { return currentMixTransform; },
  set currentMixTransform(value) { currentMixTransform = value; }, get currentJobId() { return currentJobId; },
  get currentMusicAnalysis() { return currentMusicAnalysis; }, get activeProjectId() { return activeProjectId; },
  get playing() { return playing; }, get paused() { return paused; }, get playheadOffset() { return playheadOffset; },
  get tracks() { return tracks; }, get libraryData() { return libraryData; },
  get selectedFolderId() { return selectedFolderId; }, set selectedFolderId(value) { selectedFolderId = value; },
};
const initializeModalComponents = createModalSetup({
  appState: modalState,
  deps: {
    $, mountModalComponents, enhanceStyledDropdowns, applyTranslations, onLanguageChange, confirmClearAudioSplitCache,
    updateAnalysisOrigins, createMusicAnalysisModal, getSavedSeparationEngine,
    createTransformModal, createRefineModal, getRefineSource, applyRefinedStems,
    playMix, automationByTrack, createSpatialSceneModal, transformMixTo8D,
    resetMix8D, settings, getAudioContext, createFxModal, stemInfo,
    getSaturationTarget, getWidthTarget, setFxModal, createPanCurveModal,
    generateAutomationCurvePoints, refreshAutomation, markProjectDirty, status,
    setPanCurveModal, createAutomationEffectModal, removeTrackEffect,
    setAutomationEffectModal, createCurveResetModal, automationLanesForTrack,
    resetTrackCurves, t, createKeyModal, musicalKeys, chooseTargetKey,
    setTransformInputs, createLanguageModal, createShortcutsModal,
    createSettingsModal, createAccountModal, bindDiagnosticsButton, createReleaseDetailsModal,
    createInteractionModal, getLanguage, showAppPage, apiJson, libraryLabels,
    renderLibrary, refreshLibrary, saveCurrentProject, openProjectSavePanel,
    bindFxButtons, userFacingError, StudioUiError, reportBrowserError,
    setPlaybackLabel, rebuildPlaybackGraph,
  },
});

function captureUndoState() {
  return { payload: savePayload(), currentMixTransform: { ...currentMixTransform }, renderedTransform: { ...renderedTransform } };
}
async function restoreUndoState(snapshot) {
  const targetTransform = snapshot.renderedTransform || snapshot.currentMixTransform;
  if (!sameRenderParameters(targetTransform, renderedTransform)) await renderTransform(targetTransform);
  currentMixTransform = { ...snapshot.currentMixTransform };
  renderedTransform = { ...targetTransform };
  setTransformInputs(currentMixTransform);
  syncTransformUi();
  Object.keys(effectsByTrack).forEach(name => delete effectsByTrack[name]);
  Object.keys(automationByTrack).forEach(name => delete automationByTrack[name]);
  setSmoothingOptions(snapshot.payload.smoothing || {});
  Object.entries(snapshot.payload.effects || {}).forEach(([name, values]) => { effectsByTrack[name] = { ...values }; });
  Object.entries(snapshot.payload.automation || {}).forEach(([name, state]) => {
    automationByTrack[name] = {
      ...state,
      points: (state.points || []).map(point => ({ ...point })),
      lanes: Object.fromEntries(Object.entries(state.lanes || {}).map(([lane, points]) => [lane, points.map(point => ({ ...point }))])),
    };
  });
  const names = Object.keys(tracks);
  const viewState = Object.fromEntries(names.map(name => {
    const track = document.querySelector(`[data-track="${name}"]`);
    return [name, { zoom: track?.dataset.timelineZoom || '1', scrollLeft: track?.querySelector('.wave-area')?.scrollLeft || 0 }];
  }));
  renderTracks(names, snapshot.payload.settings || {});
  updateLiveMix();
  names.forEach(name => {
    const track = document.querySelector(`[data-track="${name}"]`);
    if (track) {
      const zoom = Number(viewState[name]?.zoom || 1);
      track.dataset.timelineZoom = String(zoom);
      track.classList.toggle('is-timeline-zoomed', zoom > 1);
      const content = track.querySelector('[data-wave-content]');
      if (content) content.style.width = zoom > 1 ? `${zoom * 100}%` : '';
    }
  });
  bindTrackTimelineZoom();
  names.forEach(name => {
    if (tracks[name]) drawWaveform(name, tracks[name]);
  });
  requestAnimationFrame(() => names.forEach(name => {
    const area = document.querySelector(`[data-track="${name}"] .wave-area`);
    if (area) area.scrollLeft = viewState[name]?.scrollLeft || 0;
  }));
  names.forEach(refreshAutomation);
  if (playing) await rebuildPlaybackGraph();
  markProjectDirty();
}
function updateUndoButtons({ canUndo = false, canRedo = false, busy = false } = {}) {
  const disabled = transformBusy || busy || !Object.keys(tracks).length;
  $('#undoButton').disabled = disabled || !canUndo;
  $('#redoButton').disabled = disabled || !canRedo;
}
const undoHistory = createUndoHistory({ capture: captureUndoState, restore: restoreUndoState, onChange: updateUndoButtons });
document.addEventListener('pointerdown', event => {
  if (event.target instanceof Element && event.target.closest('input[type="range"], canvas[data-waveform], [data-playhead]')) undoHistory.beginInteraction('pointer');
}, true);
document.addEventListener('pointerup', () => undoHistory.endInteraction('pointer'), true);
document.addEventListener('pointercancel', () => undoHistory.endInteraction('pointer'), true);
document.addEventListener('keydown', event => {
  if (event.target instanceof Element && event.target.closest('input[type="range"]') && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) undoHistory.beginInteraction('keyboard-range');
}, true);
document.addEventListener('keyup', () => undoHistory.endInteraction('keyboard-range'), true);
window.addEventListener('audiosplit:project-dirty', () => undoHistory.recordChange());
$('#undoButton').addEventListener('click', () => { void undoHistory.undo().catch(error => { console.error('Could not undo mix change.', error); status(t('history.undoFailed'), true); }); });
$('#redoButton').addEventListener('click', () => { void undoHistory.redo().catch(error => { console.error('Could not redo mix change.', error); status(t('history.redoFailed'), true); }); });
document.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.repeat) return;
  const key = event.key.toLowerCase();
  const redo = key === 'y' || (key === 'z' && event.shiftKey);
  if (key !== 'z' && key !== 'y') return;
  if (event.target instanceof Element && event.target.closest('input:not([type="range"]), textarea, [contenteditable="true"], .key-modal[aria-hidden="false"]')) return;
  if (transformBusy || !Object.keys(tracks).length || $('#studioPage').classList.contains('hidden')) return;
  event.preventDefault();
  void (redo ? undoHistory.redo() : undoHistory.undo()).catch(error => { console.error(`Could not ${redo ? 'redo' : 'undo'} mix change.`, error); status(t(redo ? 'history.redoFailed' : 'history.undoFailed'), true); });
});
const pageRoutes = { home: '/', projects: '/projects', studio: '/studio', account: '/account' };
function pageFromLocation() {
  const hashPage = location.hash.replace(/^#/, '').split('/')[0];
  if (['home', 'projects', 'studio', 'account'].includes(hashPage)) return hashPage;
  if (/^\/studio\/[^/]+$/.test(location.pathname)) return 'studio';
  if (/^\/projects\/[^/]+$/.test(location.pathname)) return 'projects';
  return Object.entries(pageRoutes).find(([, route]) => route === location.pathname)?.[0] || 'projects';
}
function projectIdFromLocation() {
  const match = location.pathname.match(/^\/(?:studio|projects)\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}
function navigateToPage(page, { replace = false } = {}) {
  const url = new URL(location.href);
  url.pathname = pageRoutes[page] || pageRoutes.projects;
  url.hash = '';
  url.searchParams.delete('launch');
  history[replace ? 'replaceState' : 'pushState'](null, '', `${url.pathname}${url.search}`);
}
function navigateToProject(projectId, { replace = false } = {}) {
  const url = new URL(location.href);
  url.pathname = `/studio/${encodeURIComponent(projectId)}`;
  url.hash = '';
  url.searchParams.delete('launch');
  history[replace ? 'replaceState' : 'pushState'](null, '', `${url.pathname}${url.search}`);
}
function showAppPage(page, { updateHash = true, updateUrl = updateHash, replace = false, allowEmptyStudio = false } = {}) {
  const requested = ['home', 'projects', 'studio', 'account'].includes(page) ? page : 'projects';
  // Audio buffers only live in memory. After a browser reload, never reveal an empty studio shell.
  const emptyStudio = requested === 'studio' && !Object.keys(tracks).length && !allowEmptyStudio;
  const target = emptyStudio ? 'projects' : requested;
  const pageVisibility = { home: '#homePage', studio: '#studioPage', projects: '#libraryModal', account: '#accountPage' };
  Object.entries(pageVisibility).forEach(([pageName, selector]) => {
    const pageElement = $(selector);
    if (!pageElement) return;
    const hidden = pageName !== target;
    pageElement.hidden = hidden;
    pageElement.classList.toggle('hidden', hidden);
  });
  document.querySelectorAll('[data-page]').forEach(button => {
    const active = button.dataset.page === target;
    button.classList.toggle('is-current', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  if (updateUrl || emptyStudio || location.hash) navigateToPage(target, { replace: emptyStudio || Boolean(location.hash) || replace });
  if (emptyStudio) {
    requestAnimationFrame(() => status(getLanguage() === 'en'
      ? 'The studio session was cleared when the page reloaded. Reopen a saved project from Projects.'
      : 'La session du studio a été réinitialisée au rechargement. Rouvrez un projet enregistré depuis Projets.'));
  }
}
document.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', async () => {
  const page = button.dataset.page;
  if (page === 'studio' && !Object.keys(tracks).length) {
    showAppPage('home');
    status(getLanguage() === 'en' ? 'Open a project or separate a track to enter the studio.' : 'Ouvrez un projet ou séparez un morceau pour accéder au studio.', true);
    return;
  }
  if (page === 'projects') {
    showAppPage('projects');
    try { await refreshLibrary(); } catch (error) { status(userFacingError(error, 'status.actionError'), true); }
    return;
  }
  showAppPage(page);
}));
function markProjectDirty() { window.dispatchEvent(new Event('audiosplit:project-dirty')); }
window.addEventListener('audiosplit:project-dirty', () => {
  if (!activeProjectId && !currentJobId) return;
  projectDirty = true; projectRevision += 1; autosaveNotice(activeProjectId ? (projectServerUnavailable ? 'networkError' : 'dirty') : 'waiting');
});

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
function formatBytes(value) { let size = Number(value || 0), unit = 'B'; for (const next of ['KiB', 'MiB', 'GiB']) { if (size < 1024) break; size /= 1024; unit = next; } return `${size.toFixed(unit === 'B' ? 0 : 1)} ${unit}`; }
function normalizeSeparationEngine(engine) {
  const legacyAliases = { fast: 'mdx', studio: 'htdemucs' };
  return legacyAliases[engine] || engine || 'mdx';
}
function getSavedSeparationEngine() {
  try { return normalizeSeparationEngine(localStorage.getItem('audiosplit.separationEngine') || 'mdx'); }
  catch { return 'mdx'; }
}
function libraryActionIcon(action) {
  const names = { open: 'folder-open', duplicate: 'copy', export: 'download', rename: 'pencil', delete: 'trash-2' };
  return lucideIcon(names[action], { size: 17 });
}
let libraryData = { folders: [] }, selectedFolderId = null;
function updateStudioProjectButton() {
  const button = $('#saveMixAsProjectButton');
  const label = button?.querySelector('span');
  if (label) label.textContent = activeProjectId ? libraryLabels().manageProject : libraryLabels().saveFromStudio;
}
async function refreshLibrary() {
  libraryData = await apiJson('/api/library');
  if (!libraryData.folders.some(folder => folder.id === selectedFolderId)) selectedFolderId = libraryData.folders[0]?.id || null;
  renderLibrary();
}
function renderLibrary() {
  const labels = libraryLabels(), workspace = $('#libraryWorkspace'), select = $('#saveFolderSelect');
  const warnings = libraryData.warnings || [];
  const recovery = libraryData.recovery || {};
  const warningHtml = warnings.length ? `<p class="library-warning" role="alert">${getLanguage() === 'en' ? `${warnings.length} local item${warnings.length === 1 ? '' : 's'} could not be read. A manifest backup was checked when available.` : `${warnings.length} élément${warnings.length === 1 ? '' : 's'} local${warnings.length === 1 ? '' : 'aux'} n’a pu être lu. Une sauvegarde de manifeste a été essayée lorsqu’elle était disponible.`}</p>` : '';
  const recoveryHtml = recovery.restored ? `<p class="library-recovery" role="status">${t('library.recovered', { count: recovery.restored })}</p>` : recovery.discarded ? `<p class="library-recovery" role="status">${t('library.cleaned', { count: recovery.discarded })}</p>` : '';
  $('#libraryTitle').textContent = labels.title;
  $('#libraryDescription').textContent = labels.description;
  $('#newFolderName').placeholder = labels.folder;
  $('#createFolderButton').textContent = labels.create;
  $('#importProjectButton').textContent = labels.importArchive;
  $('#saveProjectHeading').textContent = labels.currentTitle;
  $('#saveProjectHint').textContent = labels.hint || (getLanguage() === 'en' ? 'A project includes separated tracks and all mixer settings.' : 'Un projet contient les pistes séparées et tous les réglages du mixeur.');
  updateStudioProjectButton();
  $('#projectNameInput').placeholder = labels.name;
  $('#saveProjectButton').textContent = activeProjectId ? labels.update : labels.save;
  $('#saveProjectPanel').classList.toggle('hidden', !Object.keys(tracks).length || (!currentJobId && !activeProjectId));
  const storage = libraryData.storage || {};
  const storageLabel = getLanguage() === 'en' ? 'Projects' : 'Projets';
  $('#libraryStorage').innerHTML = `<span>${storageLabel} : <strong>${formatBytes(storage.libraryBytes)}</strong> / ${formatBytes(storage.libraryLimitBytes)}</span><span>${getLanguage() === 'en' ? 'Separations to clear' : 'Séparations temporaires'} : <strong>${formatBytes(storage.jobBytes)}</strong></span><span>${getLanguage() === 'en' ? 'Imported audio copies to clear' : 'Copies audio temporaires'} : <strong>${formatBytes(storage.uploadBytes)}</strong> / ${formatBytes(storage.cacheLimitBytes)} ${getLanguage() === 'en' ? 'cache limit total' : 'limite cache totale'}</span><span>${getLanguage() === 'en' ? 'Free disk space' : 'Espace disque libre'} : <strong>${formatBytes(storage.freeBytes)}</strong></span>`;
  $('#projectSearchInput').placeholder = getLanguage() === 'en' ? 'Search projects…' : 'Rechercher un projet…';
  const sortSelect = $('#projectSortSelect');
  const previousSort = sortSelect.value;
  sortSelect.setAttribute('aria-label', getLanguage() === 'en' ? 'Sort projects' : 'Trier les projets');
  sortSelect.innerHTML = getLanguage() === 'en' ? '<option value="updated">Recently updated</option><option value="name">Name</option><option value="size">Size</option><option value="created">Created</option>' : '<option value="updated">Plus récents</option><option value="name">Nom</option><option value="size">Taille</option><option value="created">Date de création</option>';
  sortSelect.value = previousSort || 'updated';
  select.innerHTML = libraryData.folders.length ? libraryData.folders.map(folder => `<option value="${folder.id}" ${folder.id === selectedFolderId ? 'selected' : ''}>${escapeHtml(folder.name)}</option>`).join('') : `<option value="">${labels.select}</option>`;
  const current = libraryData.folders.find(folder => folder.id === selectedFolderId);
  const query = $('#projectSearchInput').value.trim().toLocaleLowerCase();
  const allProjects = libraryData.folders.flatMap(folder => folder.projects.map(project => ({ ...project, folderName: folder.name })));
  const matches = allProjects.filter(project => !query || `${project.name} ${project.sourceName || ''} ${project.folderName}`.toLocaleLowerCase().includes(query));
  const sortBy = sortSelect.value || 'updated';
  matches.sort((a, b) => sortBy === 'name' ? a.name.localeCompare(b.name) : sortBy === 'size' ? (b.sizeBytes || 0) - (a.sizeBytes || 0) : sortBy === 'created' ? String(b.createdAt).localeCompare(String(a.createdAt)) : String(b.updatedAt).localeCompare(String(a.updatedAt)));
  if (!current) { workspace.innerHTML = `${warningHtml}${recoveryHtml}<p class="library-empty">${labels.empty}</p>`; return; }
  const projectCards = query ? [...matches] : [...current.projects];
  projectCards.sort((a, b) => sortBy === 'name'
    ? a.name.localeCompare(b.name)
    : sortBy === 'size'
      ? (b.sizeBytes || 0) - (a.sizeBytes || 0)
      : sortBy === 'created'
        ? String(b.createdAt).localeCompare(String(a.createdAt))
        : String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const projectsWithFolder = projectCards.map(project => ({ ...project, folderName: project.folderName || current.name }));
  const actionButton = (projectId, action, label, variant = 'modal') => `<button type="button" class="library-action" data-button-size="library-action" data-button-variant="${variant}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" data-${action}-project="${projectId}">${libraryActionIcon(action)}</button>`;
  const projectHtml = projectsWithFolder.length ? projectsWithFolder.map(project => `<article class="library-project"><div class="library-project-info"><h4>${escapeHtml(project.name)}</h4><p>${escapeHtml(project.folderName)} · ${escapeHtml(project.sourceName || '')} · ${formatBytes(project.sizeBytes)} · ${new Date(project.updatedAt).toLocaleDateString(getLanguage() === 'en' ? 'en-US' : 'fr-FR')}</p></div><div class="library-project-actions">${actionButton(project.id, 'open', labels.open)}${actionButton(project.id, 'duplicate', getLanguage() === 'en' ? 'Duplicate project' : 'Dupliquer le projet')}${actionButton(project.id, 'export', labels.exportArchive)}${actionButton(project.id, 'rename', labels.rename)}${actionButton(project.id, 'delete', labels.remove, 'danger')}</div></article>`).join('') : `<p class="library-empty">${query ? (getLanguage() === 'en' ? 'No projects match your search.' : 'Aucun projet ne correspond à cette recherche.') : labels.noProjects}</p>`;
  workspace.innerHTML = `${warningHtml}${recoveryHtml}<nav class="library-folders">${libraryData.folders.map(folder => `<button type="button" data-button-variant="modal" data-folder="${folder.id}" class="library-folder ${folder.id === current.id ? 'active' : ''}"><span>${escapeHtml(folder.name)}</span><small>${folder.projects.length}</small></button>`).join('')}</nav><section class="library-projects"><div class="library-folder-heading"><h3>${query ? (getLanguage() === 'en' ? 'Search results' : 'Résultats de recherche') : escapeHtml(current.name)}</h3><div>${!query ? `<button type="button" data-button-variant="modal" data-export-folder="${current.id}">${libraryActionIcon('export')}<span>${labels.exportFolder}</span></button><button type="button" data-button-variant="modal" data-rename-folder="${current.id}">${labels.rename}</button><button type="button" data-button-variant="danger" data-delete-folder="${current.id}">${labels.remove}</button>` : ''}</div></div>${projectHtml}</section>`;
  workspace.querySelectorAll('[data-folder]').forEach(button => button.onclick = () => { selectedFolderId = button.dataset.folder; renderLibrary(); });
  workspace.querySelectorAll('[data-export-folder]').forEach(button => button.onclick = () => { window.location.href = `/api/library/folders/${button.dataset.exportFolder}/archive`; });
  workspace.querySelectorAll('[data-rename-folder]').forEach(button => button.onclick = () => void renameLibraryItem(`/api/library/folders/${button.dataset.renameFolder}`, current.name));
  workspace.querySelectorAll('[data-delete-folder]').forEach(button => button.onclick = async () => {
    const dialogs = await getInteractionModal();
    const confirmation = await dialogs.prompt({ title: labels.remove, description: labels.confirmFolder, inputLabel: t('interaction.folderExact'), expectedValue: current.name, exactHint: t('interaction.exactHint'), danger: true, acceptLabel: labels.remove });
    if (confirmation !== current.name) return;
    try {
      await apiJson(`/api/library/folders/${button.dataset.deleteFolder}`, { method: 'DELETE', body: JSON.stringify({ confirmation }) });
      if (activeProjectId && current.projects.some(project => project.id === activeProjectId)) { activeProjectId = null; currentJobId = null; }
      selectedFolderId = null;
      await refreshLibrary();
    } catch (error) { status(userFacingError(error, 'status.actionError'), true); }
  });
  workspace.querySelectorAll('[data-open-project]').forEach(button => button.onclick = () => void openSavedProject(button.dataset.openProject));
  workspace.querySelectorAll('[data-export-project]').forEach(button => button.onclick = () => { window.location.href = `/api/library/projects/${button.dataset.exportProject}/archive`; });
  workspace.querySelectorAll('[data-rename-project]').forEach(button => button.onclick = () => { const project = allProjects.find(item => item.id === button.dataset.renameProject); void renameLibraryItem(`/api/library/projects/${project.id}`, project.name); });
  workspace.querySelectorAll('[data-duplicate-project]').forEach(button => button.onclick = async () => { try { if (activeProjectId === button.dataset.duplicateProject && projectDirty && !(await saveCurrentProject())) return; const copy = await apiJson(`/api/library/projects/${button.dataset.duplicateProject}/duplicate`, { method: 'POST', body: '{}' }); selectedFolderId = copy.folderId; await refreshLibrary(); status(getLanguage() === 'en' ? 'Project duplicated.' : 'Projet dupliqué.'); } catch (error) { status(userFacingError(error, 'status.actionError'), true); } });
  workspace.querySelectorAll('[data-delete-project]').forEach(button => button.onclick = async () => {
    const project = allProjects.find(item => item.id === button.dataset.deleteProject);
    if (!project) return;
    const dialogs = await getInteractionModal();
    const confirmation = await dialogs.prompt({ title: labels.remove, description: labels.confirmProject, inputLabel: t('interaction.projectExact'), expectedValue: project.name, exactHint: t('interaction.exactHint'), danger: true, acceptLabel: labels.remove });
    if (confirmation !== project.name) return;
    try {
      await apiJson(`/api/library/projects/${project.id}`, { method: 'DELETE', body: JSON.stringify({ confirmation }) });
      if (activeProjectId === project.id) { activeProjectId = null; currentJobId = null; projectDirty = false; }
      await refreshLibrary();
    } catch (error) { status(userFacingError(error, 'status.actionError'), true); }
  });
}
async function renameLibraryItem(url, oldName) {
  const dialogs = await getInteractionModal();
  const value = await dialogs.prompt({ title: t('interaction.renameTitle'), description: t('interaction.renameDescription'), inputLabel: t('interaction.newName'), value: oldName, acceptLabel: t('interaction.rename') });
  if (!value?.trim()) return;
  try { await apiJson(url, { method: 'PATCH', body: JSON.stringify({ name: value.trim() }) }); await refreshLibrary(); }
  catch (error) { status(userFacingError(error, 'status.actionError'), true); }
}
async function confirmCurrentMixReplacement() {
  if (transformBusy) {
    status(getLanguage() === 'en' ? 'Wait for the tempo/pitch render to finish before replacing the current mix.' : 'Attendez la fin du rendu tempo/tonalité avant de remplacer le mix actuel.', true);
    return false;
  }
  if (activeProjectId) {
    if (!projectDirty) return true;
    if (projectSaving) {
      status(getLanguage() === 'en' ? 'The current project is still saving. Try again in a moment.' : 'Le projet actuel est encore en cours de sauvegarde. Réessayez dans un instant.', true);
      return false;
    }
    return saveCurrentProject({ automatic: true });
  }
  if (currentJobId) {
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
    currentMixTransform = { tempoRatio: 1, pitchSemitones: 0, sourceBpm: null, targetBpm: null, ...(project.transform || {}) };
    currentMixTransform.pitchTrack = defaultPitchTrack(project.stems, currentMixTransform.pitchTrack);
    decoded.forEach(([name, buffer]) => {
      tracks[name] = buffer; effectsByTrack[name] = { ...effectDefaults, ...(project.effects?.[name] || {}) };
      const curve = project.automation?.[name] || { points: [{ time: 0, pan: 0 }, { time: buffer.duration, pan: 0 }], selected: 0 };
      const ratio = Number(currentMixTransform.tempoRatio) || 1;
      // Saved automation points use the transformed timeline; restore source time before rendering it again.
      const automationScale = time => time / ratio;
      automationByTrack[name] = { ...curve, points: curve.points.map(point => ({ ...point, time: automationScale(point.time) })), lanes: Object.fromEntries(Object.entries(curve.lanes || {}).map(([parameter, points]) => [parameter, points.map(point => ({ ...point, time: automationScale(point.time) }))])) };
    });
    renderedTransform = { ...currentMixTransform, tempoRatio: 1, pitchSemitones: 0 };
    setTransformInputs(currentMixTransform);
    currentSourceName = project.sourceName || project.name;
    setPlaybackLabel(project.name || currentSourceName);
    currentMode = project.mode || 'simple'; currentEngine = normalizeSeparationEngine(project.engine || getSavedSeparationEngine());
    document.querySelector(`input[name="splitMode"][value="${currentMode}"]`).checked = true;
    currentJobId = null; activeProjectId = project.id; selectedFolderId = project.folderId || selectedFolderId; projectDirty = false;
    updateStudioProjectButton();
    $('#fileName').textContent = currentSourceName;
    $('#projectNameInput').value = project.name;
    renderTracks(project.stems, project.settings || {});
    $('#mixer').classList.remove('hidden'); $('#exportButton').disabled = false;
    setTransportState();
    syncTransformUi();
    if (!sameRenderParameters(currentMixTransform, renderedTransform)) {
      status(getLanguage() === 'en' ? 'Restoring saved tempo and pitch settings…' : 'Restauration du tempo et de la tonalité du projet…');
      try { await renderTransform(currentMixTransform); }
      catch (error) {
        reportBrowserError(error, 'transform');
        const detail = userFacingError(error, 'transform.error');
        currentMixTransform = { tempoRatio: 1, pitchSemitones: 0, sourceBpm: currentMixTransform.sourceBpm, targetBpm: currentMixTransform.sourceBpm, pitchTrack: currentMixTransform.pitchTrack };
        renderedTransform = { ...currentMixTransform };
        setTransformInputs(currentMixTransform);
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
async function saveCurrentProject({ automatic = false } = {}) {
  if (transformBusy) {
    status(getLanguage() === 'en' ? 'Wait for the tempo/pitch render to finish before saving.' : 'Attendez la fin du rendu tempo/tonalité avant d’enregistrer.', true);
    return false;
  }
  if (!sameRenderParameters(renderedTransform, currentMixTransform)) {
    status(getLanguage() === 'en' ? 'Apply the current tempo/pitch preview before saving this project.' : 'Appliquez la préécoute de tempo/tonalité avant d’enregistrer le projet.', true);
    return false;
  }
  const labels = libraryLabels(), name = $('#projectNameInput').value.trim() || currentSourceName.replace(/\.[^.]+$/, '') || 'AudioSplit project';
  if (projectSaving || !Object.keys(tracks).length) return false;
  projectSaving = true;
  const savedRevision = projectRevision;
  const payload = savePayload();
  payload.transform = { ...currentMixTransform };
  try {
    const hasSpatialSettings = Object.values(payload.automation).some(({ spatial3d }) =>
      spatial3d?.speed !== undefined || spatial3d?.intensity !== undefined);
    const hasEnhancedSpatialSettings = Object.values(payload.automation).some(({ spatial3d }) => hasSpatialStyle(spatial3d));
    if ((hasSpatialSettings || hasEnhancedSpatialSettings) && (await supportsSpatialSettings(hasEnhancedSpatialSettings)) === false) {
      if (!automatic || incompatibleSaveRevision !== savedRevision) {
        incompatibleSaveRevision = savedRevision;
        const message = t('spatial.serverOutdated');
        status(message, true);
        autosaveNotice(automatic ? 'error' : 'manualError', message);
      }
      return false;
    }
    autosaveNotice('saving');
    let result;
    const replacesProjectStems = Boolean(activeProjectId && currentJobId);
    if (activeProjectId) result = await apiJson(`/api/library/projects/${activeProjectId}`, { method: 'PUT', body: JSON.stringify({ name, ...(replacesProjectStems ? { jobId: currentJobId, engine: currentEngine } : {}), ...payload }) });
    else {
      const folderId = $('#saveFolderSelect').value;
      if (!folderId) throw new StudioUiError('invalid_request', labels.needFolder);
      if (!currentJobId) throw new StudioUiError('file', labels.noAudio);
      result = await apiJson(`/api/library/folders/${folderId}/projects`, { method: 'POST', body: JSON.stringify({ jobId: currentJobId, name, sourceName: currentSourceName, mode: currentMode, engine: currentEngine, ...payload }) });
      activeProjectId = result.id;
    }
    if (replacesProjectStems || result.id) currentJobId = null;
    $('#projectNameInput').value = result.name || name;
    setPlaybackLabel(result.name || name);
    projectServerUnavailable = false;
    autosaveRetryDelay = 10_000;
    nextAutosaveAt = 0;
    if (projectRevision === savedRevision) projectDirty = false;
    await refreshLibrary();
    if (projectDirty) autosaveNotice('dirty'); else autosaveNotice('saved', clockTime());
    return true;
  } catch (error) {
    const networkUnavailable = error instanceof StudioUiError && error.code === 'network';
    if (networkUnavailable) {
      projectServerUnavailable = true;
      nextAutosaveAt = Date.now() + autosaveRetryDelay;
      autosaveRetryDelay = Math.min(60_000, autosaveRetryDelay * 2);
      console.warn('Project save paused because the local AudioSplit server is unreachable.');
    } else console.error('Project save failed.', error);
    reportBrowserError(error, 'project');
    const message = userFacingError(error, 'status.actionError');
    status(message, true);
    autosaveNotice(networkUnavailable ? 'networkError' : automatic ? 'error' : 'manualError', message);
    return false;
  } finally { projectSaving = false; }
}
function clearMixerForReplacement() {
  // Release decoded buffers before loading a replacement so both mixes are
  // never resident in memory at the same time.
  stop();
  undoHistory.reset();
  Object.keys(tracks).forEach(name => delete tracks[name]);
  Object.keys(effectsByTrack).forEach(name => delete effectsByTrack[name]);
  Object.keys(automationByTrack).forEach(name => delete automationByTrack[name]);
  setSmoothingOptions({});
  projectServerUnavailable = false;
  autosaveRetryDelay = 10_000;
  nextAutosaveAt = 0;
  currentJobId = null;
  activeProjectId = null;
  updateStudioProjectButton();
  projectDirty = false;
  currentMixTransform = { tempoRatio: 1, pitchSemitones: 0, sourceBpm: null, targetBpm: null };
  renderedTransform = { ...currentMixTransform };
  setTransformInputs(currentMixTransform);
  $('#mixer').classList.add('hidden');
  $('#transformPanel').classList.add('hidden');
  transformModal?.close();
  $('#tracks').replaceChildren();
  $('#exportButton').disabled = true;
}
function encodeWavInWorker(buffer, confirmPeak) {
  const worker = new Worker(new URL('./js/wav-encoder-worker.js?v=1.7.15', import.meta.url), { type: 'module' });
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
async function openProjectSavePanel() {
  if (!Object.keys(tracks).length) return;
  try {
    await refreshLibrary();
    if (!libraryData.folders.length) {
      const folder = await apiJson('/api/library/folders', { method: 'POST', body: JSON.stringify({ name: libraryLabels().defaultFolder }) });
      selectedFolderId = folder.id;
      await refreshLibrary();
    }
    showAppPage('projects');
    requestAnimationFrame(() => {
      $('#saveProjectPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('#projectNameInput').focus();
      if (!activeProjectId) $('#projectNameInput').select();
    });
  } catch (error) {
    status(userFacingError(error, 'status.actionError'), true);
  }
}
async function exportMix() {
  // OfflineAudioContext renders the current mix without recording speaker output.
  if (!Object.keys(tracks).length) return;
  const button = $('#exportButton');
  if (button.disabled) return;
  button.disabled = true;
  try {
    stop(); const duration = Math.max(...Object.values(tracks).map(b => b.duration)), rate = tracks.vocals.sampleRate;
    const renderDuration = duration + effectTailSeconds(), renderLength = Math.ceil(renderDuration * rate);
    const decodedBytes = Object.values(tracks).reduce((total, buffer) => total + buffer.length * buffer.numberOfChannels * 4, 0);
    const renderBytes = renderLength * 2 * 4, wavBytes = renderLength * 2 * 2 + 44;
    const workingBytes = decodedBytes + renderBytes * 2 + wavBytes * 2;
    if (workingBytes > MAX_EXPORT_WORKING_BYTES) throw new StudioUiError('memory', t('status.exportMemoryLimit'));
    if (wavBytes - 44 + 36 > WAV_RIFF_MAX_BYTES) throw new StudioUiError('file', t('status.exportTooLarge'));
    const offline = new OfflineAudioContext(2, renderLength, rate), master = createMasterLimiter(offline);
    const offlineNodes = new Map();
    for (const [name, buffer] of Object.entries(tracks)) {
      const source = offline.createBufferSource(), cfg = settings(name, 0), nodes = createTrackNodes(offline, source, name, cfg, master);
      source.buffer = buffer;
      schedulePan(nodes.panner, name, cfg, 0, 0, buffer.duration);
      scheduleBinauralOrbit(nodes.spatializer, automationByTrack[name]?.spatial3d, 0, 0, buffer.duration, time => combinedPan(getAutomationPan(name, time), cfg));
      source.start();
      offlineNodes.set(name, nodes);
    }
    // Offline rendering has no animation frame, so schedule the vocal envelope in advance.
    if (tracks.vocals) {
      const vocalSettings = settings('vocals', 0);
      const vocalGain = vocalSettings.muted ? 0 : vocalSettings.volume;
      for (const [name, nodes] of offlineNodes) {
        if (nodes.effects.ducking) scheduleOfflineVoiceDucking(nodes.effects.ducking, tracks.vocals, settings(name, 0).effects.ducking, offline, vocalGain);
      }
    }
    for (const [name, nodes] of offlineNodes) if (nodes.effects.deEsser) scheduleOfflineDeEsser(nodes.effects.deEsser, tracks[name], settings(name, 0).effects.deEsser);
    for (const [name, nodes] of offlineNodes) if (nodes.effects.gate) scheduleOfflineNoiseGate(nodes.effects.gate, tracks[name], settings(name, 0).effects.gate, offline);
    // Schedule keyframed faders and processors on the same offline timeline as playback.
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
    const url = URL.createObjectURL(result.blob), link = document.createElement('a');
    link.href = url; link.download = 'audiosplit-mix-stereo.wav'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    status(result.normalized ? t('status.exportedNormalized') : t('status.exported'));
  } catch (error) {
    console.error('Audio export failed.', error);
    reportBrowserError(error, 'export');
    status(userFacingError(error, 'status.exportError'), true);
  } finally {
    button.disabled = !Object.keys(tracks).length;
  }
}
async function separateAudio() {
  const file = $('#fileInput').files[0];
  if (!file) return;
  const fileAnalysisPromise = currentAnalysisFile === file ? analysisPromise : Promise.resolve(null);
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
  separationCancelRequested = false;
  activeSeparationRequestId = window.crypto?.randomUUID
    ? window.crypto.randomUUID().replaceAll('-', '')
    : Array.from(window.crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
  const requestId = activeSeparationRequestId;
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
    // The server is done separating. Do not keep showing its 100% state while
    // the browser downloads and decodes the generated stems.
    stopSeparationProgressPolling();
    cancelButton.disabled = true;
    cancelButton.classList.add('hidden');
    const estimatedDecodedBytes = data.duration * 44_100 * 2 * 4 * Object.keys(data.stems).length;
    const estimatedPeakDecodeBytes = estimatedDecodedBytes * (1 + 0.5 / Object.keys(data.stems).length);
    if (estimatedPeakDecodeBytes > MAX_DECODED_STEM_BYTES) throw new StudioUiError('memory', t('status.decodeMemoryLimit'));

    // Decoding completes before the mixer is rendered, preventing a half-ready UI.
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

    // Keep the import screen quiet during separation; let the user review the
    // analysis only when the separated audio is ready to enter the Studio.
    await fileAnalysisPromise;
    const analysisAccepted = currentAnalysisFile === file && musicAnalysisModal
      ? await musicAnalysisModal.open()
      : false;

    currentJobId = data.jobId;
    currentSourceName = file.name;
    setPlaybackLabel(file.name.replace(/\.[^.]+$/, ''));
    currentMode = mode;
    currentEngine = engine;
    activeProjectId = null;
    updateStudioProjectButton();
    projectDirty = false;
    const detectedBpm = analysisAccepted ? Number($('#analysisBpm').value) : NaN;
    const sourceBpm = Number.isFinite(detectedBpm) && detectedBpm >= 40 && detectedBpm <= 240 ? detectedBpm : null;
    const sourceKey = analysisAccepted ? ($('#analysisKey').value || currentMusicAnalysis?.key || null) : null;
    currentMixTransform = { tempoRatio: 1, pitchSemitones: 0, pitchTrack: defaultPitchTrack(decoded.map(([name]) => name)), sourceBpm, targetBpm: sourceBpm, sourceKey, targetKey: sourceKey };
    renderedTransform = { ...currentMixTransform };
    setTransformInputs(currentMixTransform);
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
    const cancelled = error?.code === 'cancelled' || separationCancelRequested;
    if (!cancelled) {
      console.error('Audio separation failed.', error);
      reportBrowserError(error, 'separation');
    }
    status(cancelled ? t('status.cancelled') : userFacingError(error, 'status.separationError'), !cancelled);
  } finally {
    stopSeparationProgressPolling();
    activeSeparationRequestId = null;
    syncTransformUi();
    cancelButton.disabled = true;
    cancelButton.classList.add('hidden');
    button.disabled = !$('#fileInput').files[0];
    if (cacheButton) cacheButton.disabled = false;
  }
}

$('#cancelSeparationButton').onclick = async () => {
  const button = $('#cancelSeparationButton'), requestId = activeSeparationRequestId;
  if (!requestId || button.disabled) return;
  button.disabled = true;
  try {
    await apiJson(`/api/separations/${requestId}/cancel?lang=${getLanguage()}`, { method: 'POST' });
    separationCancelRequested = true;
    status(t('status.canceling'), false, true);
  } catch (error) {
    console.error('Could not cancel separation.', error);
    button.disabled = false;
    status(userFacingError(error, 'status.cancelError'), true);
  }
};

$('#separateButton').onclick = () => { void separateAudio(); };
$('#playButton').onclick = () => { trackCutStart = null; void playMix(); };
$('#stopButton').onclick = () => { trackCutStart = null; stop(); };
$('#exportButton').onclick = exportMix;
function getRefineSource() {
  if ((!currentJobId && !activeProjectId) || transformBusy || activeSeparationRequestId) return null;
  const projectIsSource = Boolean(activeProjectId && !currentJobId);
  const base = currentJobId ? `/api/jobs/${currentJobId}` : `/api/library/projects/${activeProjectId}`;
  return {
    projectId: projectIsSource ? activeProjectId : null,
    jobId: currentJobId || null,
    saveProjectId: activeProjectId,
    audio: Object.fromEntries(Object.keys(tracks).map(name => [name, `${base}/${name}`])),
  };
}

async function applyRefinedStems(result, source) {
  const current = getRefineSource();
  if (!current || current.projectId !== source.projectId || current.jobId !== source.jobId || current.saveProjectId !== source.saveProjectId
      || !sameRenderParameters(renderedTransform, currentMixTransform)) throw new StudioUiError('conflict', t('refine.sourceChanged'));
  if (projectSaving || (activeProjectId && projectDirty && !(await saveCurrentProject({ automatic: true })))) {
    throw new StudioUiError('conflict', t('refine.savePending'));
  }
  if (!(await renderTransform(currentMixTransform, { sourceJobId: result.jobId }))) throw new Error(t('refine.error'));
  const sourceProjectId = source.saveProjectId || source.projectId;
  currentJobId = result.jobId;
  currentEngine = 'htdemucs_ft';
  activeProjectId = sourceProjectId || null;
  if (sourceProjectId) {
    const originalFolder = libraryData.folders.find(folder => folder.projects.some(project => project.id === sourceProjectId));
    if (originalFolder) selectedFolderId = originalFolder.id;
  }
  updateStudioProjectButton();
  undoHistory.reset();
  markProjectDirty();
  status(t('refine.applied'));
}

async function transformMixTo8D({ targetTrack = 'all', waypoints, ...settings }) {
  const button = $('#spatialize8dButton');
  const loadedNames = Object.keys(tracks);
  const names = targetTrack === 'all' ? loadedNames : loadedNames.includes(targetTrack) ? [targetTrack] : [];
  if (!names.length) { status(t('spatial.noTracks'), true); return false; }
  if (transformBusy) { status(t('spatial.waitForTransform'), true); return false; }

  button.disabled = true;
  button.dataset.busy = 'true';
  undoHistory.beginInteraction('spatialize-8d');
  try {
    status(t('spatial.analyzing', { count: names.length }), false, true);
    await new Promise(resolve => requestAnimationFrame(resolve));
    for (const [index, name] of names.entries()) {
      status(t('spatial.processing', { current: index + 1, total: names.length, track: t(stemInfo[name]?.titleKey || 'stem.accompaniment') }), false, true);
      const automation = automationByTrack[name] ||= { points: [], lanes: {}, selected: 0, activeEffects: [] };
      // Keep every stem aligned at the same 3D source position and preserve
      // any custom pan curve the user has already drawn on that track.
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
  if (transformBusy) { status(t('spatial.waitForTransform'), true); return false; }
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

function rememberActiveTrack(event) {
  const target = event.target instanceof Element ? event.target : null;
  const track = target?.closest('.track[data-track]');
  if (track && tracks[track.dataset.track]) activeTrackName = track.dataset.track;
}
document.addEventListener('pointermove', event => {
  lastPointerPosition = { x: event.clientX, y: event.clientY };
  rememberActiveTrack(event);
});
document.addEventListener('pointerdown', event => {
  lastPointerPosition = { x: event.clientX, y: event.clientY };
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

  if (action === 'vocalCut') {
    event.preventDefault();
    // Infer the active track from the pointer or the last track the user touched.
    if (!playing || paused || !audioCtx) { trackCutStart = null; return; }
    if (lastPointerPosition) rememberActiveTrack({ target: document.elementFromPoint(lastPointerPosition.x, lastPointerPosition.y) });
    const trackName = activeTrackName || (Object.keys(tracks).length === 1 ? Object.keys(tracks)[0] : null);
    if (!trackName) {
      trackCutStart = null;
      status(t('shortcuts.cutHoverRequired'));
      return;
    }
    const targetTrack = tracks[trackName];
    if (!targetTrack) {
      trackCutStart = null;
      status(t('shortcuts.cutTrackUnavailable', { track: t(stemInfo[trackName]?.titleKey || 'stem.vocals') }), true);
      return;
    }
    const duration = targetTrack.duration;
    const now = Math.max(0, Math.min(duration, audioCtx.currentTime - playStartedAt));
    if (trackCutStart === null || trackCutStart.track !== trackName) {
      trackCutStart = { time: now, track: trackName };
      document.querySelector(`[data-track="${trackName}"]`)?.classList.add('is-shortcut-cut-target');
      window.setTimeout(() => document.querySelector(`[data-track="${trackName}"]`)?.classList.remove('is-shortcut-cut-target'), 900);
      status(t('shortcuts.cutFirstPress', { track: t(stemInfo[trackName]?.titleKey || 'stem.vocals') }));
      return;
    }

    const start = trackCutStart.time;
    trackCutStart = null;
    const end = now;
    if (end - start < 0.06) { status(t('shortcuts.cutTooShort')); return; }

    const volumeInput = document.querySelector(`[data-control="${trackName}"][data-param="volume"]`);
    const automation = automationByTrack[trackName];
    if (!volumeInput || !automation) return;
    automation.lanes ||= {};
    const lane = automation.lanes.volume || [];
    const baseAtStart = automationValue(trackName, 'volume', start, Number(volumeInput.value));
    const baseAtEnd = automationValue(trackName, 'volume', end, Number(volumeInput.value));
    const fade = Math.min(0.045, (end - start) / 3);
    const cutPoints = [
      { time: start, value: baseAtStart },
      { time: start + fade, value: 0 },
      { time: end - fade, value: 0 },
      { time: end, value: baseAtEnd },
    ];
    automation.lanes.volume = lane.filter(point => point.time < start || point.time > end).concat(cutPoints).sort((a, b) => a.time - b.time);
    automation.activeLane = 'volume';
    automation.selected = automation.lanes.volume.indexOf(cutPoints[0]);
    refreshAutomation(trackName);
    markProjectDirty();
    document.querySelector(`[data-track="${trackName}"]`)?.classList.add('is-shortcut-cut-target');
    window.setTimeout(() => document.querySelector(`[data-track="${trackName}"]`)?.classList.remove('is-shortcut-cut-target'), 900);
    status(t('shortcuts.cutAppliedTrack', { track: t(stemInfo[trackName]?.titleKey || 'stem.vocals') }));
  } else if (action === 'playPause') {
    event.preventDefault();
    trackCutStart = null;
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
applyTranslations();
setTransportState();
onLanguageChange(() => {
  enhanceStyledDropdowns(document);
  $('#libraryButton').textContent = getLanguage() === 'en' ? 'Projects' : 'Projets';
  setAnalysisStatus(currentAnalysisStatusKey, $('#analysisStatus').dataset.state || '');
  syncTransformUi();
  setupAnalysisKeyOptions();
  updateAnalysisOrigins();
  if (activeProjectId) autosaveNotice(projectServerUnavailable ? 'networkError' : projectDirty ? 'dirty' : 'ready');
  else if (currentJobId) autosaveNotice('waiting');
  if ($('#libraryModal')) renderLibrary();
  const names = Object.keys(tracks);
  if (names.length) {
    const savedControls = snapshotTrackControls(names);
    fxModal?.close();
    renderTracks(names, savedControls);
    requestAnimationFrame(() => {
      names.forEach((name) => { if (tracks[name]) drawWaveform(name, tracks[name]); });
      names.forEach(refreshAutomation);
      updatePlayheads(Math.max(0, getAudioContext() ? getAudioContext().currentTime - playStartedAt : 0));
    });
  }
  setTransportState(playing ? (paused ? 'paused' : 'playing') : 'stopped');
});
const modalInitialization = initializeModalComponents();
window.addEventListener('popstate', () => showAppPage(pageFromLocation(), { updateUrl: false, updateHash: false }));
window.addEventListener('hashchange', () => showAppPage(pageFromLocation(), { updateUrl: true, updateHash: true, replace: true }));
let initialRouteStarted = false;
async function restoreInitialRoute() {
  if (initialRouteStarted) return;
  initialRouteStarted = true;
  const directProjectId = projectIdFromLocation();
  showAppPage(directProjectId ? 'studio' : pageFromLocation(), { updateUrl: !directProjectId, updateHash: !directProjectId, replace: true, allowEmptyStudio: Boolean(directProjectId) });
  if (!directProjectId) return;
  try {
    await modalInitialization.catch(error => console.warn('Modal initialization did not complete before direct project loading.', error));
    await openSavedProject(directProjectId);
  } catch (error) {
    console.error('Could not open project from URL.', error);
    status(userFacingError(error, 'status.actionError'), true);
    showAppPage('studio', { updateUrl: false, allowEmptyStudio: true });
  }
}
window.addEventListener('DOMContentLoaded', restoreInitialRoute, { once: true });
window.addEventListener('load', restoreInitialRoute, { once: true });
if (document.readyState === 'interactive' || document.readyState === 'complete') void restoreInitialRoute();
setInterval(() => {
  if (activeProjectId && projectDirty && !projectSaving && Date.now() >= nextAutosaveAt) void saveCurrentProject({ automatic: true });
}, 10000);
window.addEventListener('beforeunload', (event) => {
  if ((activeProjectId && projectDirty) || (currentJobId && !activeProjectId)) {
    event.preventDefault();
    event.returnValue = '';
  }
});
document.addEventListener('keydown', event => { if (event.key === 'Escape') { fxModal?.close(); languageModal?.close(); settingsModal?.close(); accountModal?.close(); releaseDetailsModal?.close(); diagnosticsModal?.close(); shortcutsModal?.close(); keyModal?.close(); panCurvesModal?.close(); interactionModal?.close(); transformModal?.close(); } });
window.addEventListener('resize',()=>Object.entries(tracks).forEach(([name, buffer])=>buffer&&drawWaveform(name,buffer)));
