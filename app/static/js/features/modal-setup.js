import { createAnimatedModal } from '../modal-manager.js?v=1.8.12';
import { createSmoothingControls } from './smoothing-controls.js?v=1.9.0';

export function createModalSetup({ appState, deps }) {
  const {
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
    setPlaybackLabel, rebuildPlaybackGraph, updateSmoothingGraph,
  } = deps;
// Modal HTML is loaded separately so individual dialogs can evolve independently.
async function initializeModalComponents() {
  try {
    await mountModalComponents($('#modalRoot'));
    const separationEngineSelect = $('#separationEngineSelect');
    try {
      const catalog = await apiJson('/api/separation/engines');
      const engines = Array.isArray(catalog.engines) ? catalog.engines : [];
      separationEngineSelect.replaceChildren(...engines.map(engine => {
        const option = document.createElement('option');
        option.value = engine.id;
        option.dataset.labelFr = engine.label?.fr || engine.id;
        option.dataset.labelEn = engine.label?.en || engine.id;
        option.textContent = option.dataset[getLanguage() === 'en' ? 'labelEn' : 'labelFr'];
        return option;
      }));
      const preferred = getSavedSeparationEngine();
      separationEngineSelect.value = engines.some(engine => engine.id === preferred) ? preferred : (engines[0]?.id || '');
      separationEngineSelect.disabled = engines.length === 0;
      if (!engines.length) throw new Error('The local separation engine catalog is empty.');
    } catch (error) {
      console.warn('Separation engine catalog could not be loaded.', error);
      separationEngineSelect.replaceChildren(new Option(t('engine.catalogUnavailable'), ''));
      separationEngineSelect.disabled = true;
    }
    onLanguageChange(language => {
      Array.from(separationEngineSelect.options).forEach(option => {
        option.textContent = option.dataset[language === 'en' ? 'labelEn' : 'labelFr'] || option.textContent;
      });
      enhanceStyledDropdowns($('#modalRoot'));
    });
    enhanceStyledDropdowns($('#modalRoot'));
    applyTranslations();
    $('#analysisBpm').oninput = updateAnalysisOrigins;
    $('#analysisKey').onchange = updateAnalysisOrigins;
    appState.musicAnalysisModal = createMusicAnalysisModal({
      validate: () => {
        const bpm = $('#analysisBpm');
        return !bpm.value || bpm.reportValidity();
      },
    });
    appState.resolveAnalysisModalReady(appState.musicAnalysisModal);
    $('#clearCacheButton').onclick = () => { void confirmClearAudioSplitCache(); };
    separationEngineSelect.onchange = () => {
      try { localStorage.setItem('audiosplit.separationEngine', separationEngineSelect.value); }
      catch (error) { console.warn('Could not persist the separation model preference.', error); }
    };
    const separationDeviceSelect = $('#separationDeviceSelect');
    try { separationDeviceSelect.value = localStorage.getItem('audiosplit.computeDevice') || 'auto'; }
    catch { separationDeviceSelect.value = 'auto'; }
    separationDeviceSelect.onchange = () => {
      try { localStorage.setItem('audiosplit.computeDevice', separationDeviceSelect.value); }
      catch (error) { console.warn('Could not persist the compute device preference.', error); }
    };
    try {
      const lastDevice = localStorage.getItem('audiosplit.lastDeviceUsed');
      if (lastDevice) $('#separationDeviceLastUsed').textContent = t('engine.deviceLastUsed', { device: lastDevice });
    } catch { /* the settings panel remains usable without local storage */ }
    appState.transformModal = createTransformModal($('#transformOpenButton'));
    createRefineModal($('#refineOpenButton'), {
      getSource: getRefineSource,
      onApply: applyRefinedStems,
      onAudition: async () => { if (appState.playing && !appState.paused) await playMix(); },
    });
    const smoothTracksModal = createAnimatedModal($('#smoothTracksModal'), '.smooth-tracks-close', $('#smoothTracksButton'));
    const syncSmoothingControls = createSmoothingControls({
      getTrackCount: () => Object.keys(appState.tracks).length,
      t,
      onChange: async (options, action) => {
        try {
          markProjectDirty();
          if (action === 'settings') updateSmoothingGraph(options);
          else if (appState.playing) await rebuildPlaybackGraph();
        } catch (error) {
          status(userFacingError(error, 'status.actionError'), true);
        }
      },
    });
    onLanguageChange(() => syncSmoothingControls());
    $('#smoothTracksButton').onclick = () => {
      syncSmoothingControls();
      smoothTracksModal.show();
    };
    createSpatialSceneModal($('#spatialize8dButton'), {
      getInitialScene: (targetTrack) => targetTrack === 'all'
        ? Object.values(automationByTrack).find(state => state.spatial3d?.enabled && state.spatial3d.waypoints?.length)?.spatial3d
        : automationByTrack[targetTrack]?.spatial3d,
      getTrackOptions: () => Object.keys(appState.tracks).map(name => ({
        name,
        label: t(stemInfo[name]?.titleKey || 'stem.accompaniment'),
      })),
      onApply: transformMixTo8D,
      onReset: resetMix8D,
      getAuditionTracks: (targetTrack) => ({
        offset: appState.playheadOffset,
        entries: Object.entries(appState.tracks).filter(([name]) => targetTrack === 'all' || name === targetTrack).map(([name, buffer]) => {
          const config = settings(name, appState.playheadOffset);
          return { buffer, volume: config.muted ? 0 : config.volume };
        }),
      }),
      onPreviewStart: async () => {
        if (!appState.playing || appState.paused) return false;
        await playMix();
        return appState.paused;
      },
      onPreviewEnd: async () => { if (appState.playing && appState.paused) await playMix(); },
    });
    appState.fxModal = createFxModal({
      stemInfo,
      getSaturationTarget,
      getWidthTarget,
      getActiveEffects: (name) => automationByTrack[name]?.activeEffects || [],
    });
    setFxModal(appState.fxModal);
    appState.panCurvesModal = createPanCurveModal({
      getTrackLabel: name => t(stemInfo[name]?.titleKey || 'stem.accompaniment'),
      getActiveLane: name => automationByTrack[name]?.activeLane || 'pan',
      onApply: (name, preset, lane) => {
        const points = generateAutomationCurvePoints(name, preset, lane);
        if (!points || !automationByTrack[name]) return false;
        if (lane === 'pan') automationByTrack[name].points = points;
        else { automationByTrack[name].lanes ||= {}; automationByTrack[name].lanes[lane] = points; }
        automationByTrack[name].activeLane = lane;
        automationByTrack[name].selected = 0;
        refreshAutomation(name);
        markProjectDirty();
        status(t('panCurves.applied', { parameter: t(`automation.param.${lane}`) }));
        return true;
      },
    });
    setPanCurveModal(appState.panCurvesModal);
    appState.automationEffectModal = createAutomationEffectModal({
      getTrackLabel: name => t(stemInfo[name]?.titleKey || 'stem.accompaniment'),
      onRemove: (name, lane) => {
        if (removeTrackEffect(name, lane)) status(t('automation.effectRemoved'));
      },
    });
    setAutomationEffectModal(appState.automationEffectModal);
    const curveResetModal = createCurveResetModal({
      getTrackLabel: name => t(stemInfo[name].titleKey),
      getLanes: automationLanesForTrack,
      getActiveLane: name => automationByTrack[name]?.activeLane,
      onReset: (name, lane) => {
        if (!resetTrackCurves(name, lane)) return false;
        status(lane === null ? t('curveReset.allDone') : t('curveReset.singleDone', { parameter: t(`automation.param.${lane}`) }));
        return true;
      },
    });
    $('#tracks').addEventListener('click', event => {
      const button = event.target.closest('[data-track-reset]');
      if (button) curveResetModal.open(button.dataset.trackReset, button);
    });
    appState.keyModal = createKeyModal($('#chooseKeyButton'), {
      getKeys: sourceKey => {
        const mode = String(sourceKey || '').toLowerCase().endsWith('minor') ? 'minor' : 'major';
        return musicalKeys.flatMap(note => ['major', 'minor'].map(keyMode => ({ value: `${note} ${keyMode}`, label: `${note} ${t(`analysis.${keyMode}`)}`, disabled: !sourceKey || keyMode !== mode })));
      },
      getAllKeys: () => musicalKeys.flatMap(note => ['major', 'minor'].map(mode => ({ value: `${note} ${mode}`, label: `${note} ${t(`analysis.${mode}`)}` }))),
      getSourceKey: () => appState.currentMixTransform.sourceKey || (appState.currentJobId ? $('#analysisKey').value || appState.currentMusicAnalysis?.key : null),
      onSourceChoose: sourceKey => { appState.currentMixTransform = { ...appState.currentMixTransform, sourceKey, targetKey: sourceKey, pitchSemitones: 0 }; $('#transformSemitones').value = '0'; setTransformInputs(appState.currentMixTransform); markProjectDirty(); },
      getCurrentKey: () => appState.currentMixTransform.targetKey,
      onChoose: chooseTargetKey,
    });
    appState.languageModal = createLanguageModal($('#languageButton'));
    appState.shortcutsModal = createShortcutsModal($('#shortcutsButton'));
    appState.settingsModal = createSettingsModal($('#settingsButton'));
    appState.accountModal = createAccountModal($('#accountButton'));
    const diagnosticsButton = $('#diagnosticsButton');
    if (diagnosticsButton) appState.diagnosticsModal = bindDiagnosticsButton(diagnosticsButton, $('#settingsButton'), appState.settingsModal.close, $('#modalRoot'));
    appState.releaseDetailsModal = createReleaseDetailsModal($('#releaseDetailsButton'));
    appState.interactionModal = createInteractionModal();
    appState.resolveInteractionModalReady(appState.interactionModal);
    $('#libraryButton').textContent = getLanguage() === 'en' ? 'Projects' : 'Projets';
    $('#projectsBackButton').onclick = () => showAppPage('home');
    $('#projectsBackButton').onclick = () => showAppPage('home');
    $('#projectNameInput').value = appState.currentSourceName.replace(/\.[^.]+$/, '');
    $('#projectNameInput').oninput = () => {
      markProjectDirty();
      setPlaybackLabel($('#projectNameInput').value.trim() || appState.currentSourceName.replace(/\.[^.]+$/, ''));
    };
    $('#createFolderButton').onclick = async () => {
      const input = $('#newFolderName'), name = input.value.trim();
      if (!name) { input.focus(); return; }
      try { const folder = await apiJson('/api/library/folders', { method: 'POST', body: JSON.stringify({ name }) }); appState.selectedFolderId = folder.id; input.value = ''; await refreshLibrary(); }
      catch (error) { status(userFacingError(error, 'status.actionError'), true); }
    };
    $('#importProjectButton').onclick = () => $('#projectArchiveInput').click();
    $('#importFolderButton').onclick = () => $('#folderArchiveInput').click();
    $('#folderArchiveInput').onchange = async event => {
      const file = event.target.files[0];
      if (!file) return;
      const form = new FormData();
      form.append('file', file);
      $('#importFolderButton').disabled = true;
      try {
        const imported = await apiJson('/api/library/folders/import', { method: 'POST', body: form });
        appState.selectedFolderId = imported.id;
        await refreshLibrary();
        status(libraryLabels().importedFolder(imported.name, imported.projectCount));
      } catch (error) {
        console.error('Folder archive import failed.', error);
        reportBrowserError(error, 'project');
        status(error instanceof StudioUiError && error.message ? userFacingError(error, 'status.actionError') : libraryLabels().folderImportError, true);
      } finally {
        $('#importFolderButton').disabled = false;
        event.target.value = '';
      }
    };

    $('#projectArchiveInput').onchange = async event => {
      const file = event.target.files[0], folderId = appState.selectedFolderId || $('#saveFolderSelect').value;
      if (!file) return;
      if (!folderId) { status(libraryLabels().needFolder, true); event.target.value = ''; return; }
      const form = new FormData();
      form.append('file', file);
      $('#importProjectButton').disabled = true;
      try {
        const imported = await apiJson(`/api/library/folders/${folderId}/projects/import`, { method: 'POST', body: form });
        appState.selectedFolderId = folderId;
        await refreshLibrary();
        status(imported.renamed ? libraryLabels().importedDuplicate(imported.name) : libraryLabels().imported);
      } catch (error) {
        console.error('Project archive import failed.', error);
        reportBrowserError(error, 'project');
        status(error instanceof StudioUiError && error.message ? userFacingError(error, 'status.actionError') : libraryLabels().importError, true);
      } finally {
        $('#importProjectButton').disabled = false;
        event.target.value = '';
      }
    };
    $('#saveProjectButton').onclick = () => void saveCurrentProject();
    $('#saveMixAsProjectButton').onclick = () => {
      if (appState.activeProjectId) void saveCurrentProject();
      else void openProjectSavePanel();
    };
    $('#saveFolderSelect').onchange = event => { appState.selectedFolderId = event.target.value || null; };
    $('#projectSearchInput').oninput = () => renderLibrary();
    $('#projectSortSelect').onchange = () => renderLibrary();
    bindFxButtons();
    try { await refreshLibrary(); } catch (error) { console.info('Local project library is not available yet.', error); }
    // Page routing is handled once by app.js after modal initialization.
    // Do not force the library page here: it would overwrite /studio/<project-id>
    // while a direct project URL is being restored.
    // The library component is mounted asynchronously, so reveal the current
    // route again after its DOM exists.
    const path = location.pathname;
    const page = path === '/projects' ? 'projects' : path === '/account' ? 'account' : path === '/studio' || path.startsWith('/studio/') ? 'studio' : path === '/' || path === '/home' ? 'home' : null;
    if (page) showAppPage(page, { updateUrl: false, updateHash: false, allowEmptyStudio: page === 'studio' });
  } catch (error) {
    // A missing component should not block audio separation or mixing.
    console.error('Modal components could not be loaded.', error);
    reportBrowserError(error, 'startup');
    appState.resolveAnalysisModalReady(null);
  }
}

  return initializeModalComponents;
}

