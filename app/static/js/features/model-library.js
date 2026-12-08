function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function modelLabel(model, language) {
  return model.label?.[language] || model.label?.fr || model.id;
}

export function createModelLibrary({
  $,
  apiJson,
  enhanceStyledDropdowns,
  getLanguage,
  getSavedSeparationEngine,
  getInteractionModal,
  onEngineSelectionChange,
  onLanguageChange,
  t,
  updateTaskNotice,
  userFacingError,
}) {
  const engineSelect = $('#separationEngineSelect');
  const installedList = $('#installedModels');
  const availableList = $('#availableModels');
  const status = $('#modelLibraryStatus');
  const downloads = new Map();
  const removals = new Set();
  let inventory = null;

  function setStatus(message) {
    status.textContent = message;
  }

  function updateDownloadNotice(model, download) {
    const taskId = `model-download-${model.id}`;
    if (download.status === 'complete') {
      updateTaskNotice(taskId, t('engine.islandDownloadComplete', { model: modelLabel(model, getLanguage()) }), {
        state: 'complete',
        duration: 5000,
        progress: 100,
      });
    } else if (download.status === 'failed') {
      updateTaskNotice(taskId, t('engine.islandDownloadError', { model: modelLabel(model, getLanguage()) }), {
        state: 'error',
        duration: 7000,
      });
    } else {
      const progress = Math.max(0, Math.min(100, Number(download.progress) || 0));
      updateTaskNotice(taskId, t('engine.islandDownload', {
        model: modelLabel(model, getLanguage()),
        progress,
      }), { state: 'progress', progress });
    }
  }

  function renderEngineOptions() {
    const engines = inventory?.engines?.filter(engine => engine.downloaded) || [];
    engineSelect.replaceChildren(...(engines.length
      ? engines.map(engine => {
        const option = document.createElement('option');
        option.value = engine.id;
        option.textContent = modelLabel(engine, getLanguage());
        return option;
      })
      : [new Option(t('engine.noDownloadedModels'), '')]));
    const preferred = getSavedSeparationEngine();
    engineSelect.value = engines.some(engine => engine.id === preferred) ? preferred : (engines[0]?.id || '');
    engineSelect.disabled = engines.length === 0;
    enhanceStyledDropdowns($('#settingsPage'));
  }

  function renderCard(model, downloaded) {
    const activeDownload = downloads.get(model.id);
    const card = makeElement('article', 'settings-model-card');
    card.dataset.modelId = model.id;
    card.append(makeElement('h5', '', modelLabel(model, getLanguage())));
    card.append(makeElement('p', 'settings-model-size', t('engine.estimatedSize', {
      size: (model.estimatedBytes / 1_000_000_000).toFixed(1),
    })));

    if (downloaded) {
      const actions = makeElement('div', 'settings-model-actions');
      actions.append(makeElement('span', 'settings-model-badge', t('engine.downloadedBadge')));
      const button = makeElement('button', '', removals.has(model.id)
        ? t('engine.deletePending')
        : t('engine.deleteButton'));
      button.type = 'button';
      button.dataset.buttonVariant = 'danger';
      button.dataset.deleteModel = model.id;
      button.disabled = removals.has(model.id);
      button.addEventListener('click', () => void deleteModel(model));
      actions.append(button);
      card.append(actions);
    } else if (activeDownload) {
      const progress = Math.max(0, Math.min(100, Number(activeDownload.progress) || 0));
      const message = activeDownload.status === 'starting'
        ? t('engine.downloadPending')
        : t('engine.downloadProgress', { progress });
      card.append(makeElement('p', 'settings-model-download-state', message));
      const progressBar = makeElement('progress', 'settings-model-progress');
      progressBar.max = 100;
      progressBar.value = progress;
      progressBar.setAttribute('aria-label', message);
      card.append(progressBar);
    } else {
      const button = makeElement('button', '', t('engine.downloadButton'));
      button.type = 'button';
      button.dataset.downloadModel = model.id;
      button.addEventListener('click', () => void startDownload(model));
      card.append(button);
    }
    return card;
  }

  function renderModels() {
    if (!inventory) return;
    const models = Array.isArray(inventory.models) ? inventory.models : [];
    const installed = models.filter(model => model.downloaded);
    const available = models.filter(model => !model.downloaded);
    installedList.replaceChildren(...(installed.length
      ? installed.map(model => renderCard(model, true))
      : [makeElement('p', 'settings-model-status', t('engine.noModelsInstalled'))]));
    availableList.replaceChildren(...(available.length
      ? available.map(model => renderCard(model, false))
      : [makeElement('p', 'settings-model-status', t('engine.allModelsInstalled'))]));
    renderEngineOptions();
  }

  async function refresh() {
    inventory = await apiJson('/api/separation/models');
    renderModels();
  }

  async function monitorDownload(model, download) {
    try {
      while (download.status === 'downloading') {
        await new Promise(resolve => setTimeout(resolve, 750));
        download = await apiJson(`/api/separation/model-downloads/${encodeURIComponent(download.id)}`);
        downloads.set(model.id, download);
        updateDownloadNotice(model, download);
        renderModels();
      }
      downloads.delete(model.id);
      if (download.status === 'complete') {
        setStatus('');
        try {
          await refresh();
        } catch (error) {
          console.error('Model inventory could not be refreshed after a completed download.', error);
          setStatus(t('engine.catalogUnavailable'));
        }
      } else {
        renderModels();
        updateDownloadNotice(model, download);
        setStatus(t('engine.downloadError'));
      }
    } catch (error) {
      console.error(`Model download status could not be retrieved for ${model.id}.`, error);
      downloads.delete(model.id);
      updateDownloadNotice(model, { status: 'failed' });
      renderModels();
      setStatus(t('engine.downloadError'));
    }
  }

  async function startDownload(model) {
    downloads.set(model.id, { status: 'starting', progress: 0 });
    renderModels();
    setStatus('');
    try {
      const download = await apiJson(`/api/separation/models/${encodeURIComponent(model.id)}/download`, {
        method: 'POST',
      });
      if (download.status === 'complete') {
        downloads.delete(model.id);
        updateDownloadNotice(model, download);
        await refresh();
        return;
      }
      downloads.set(model.id, download);
      updateDownloadNotice(model, download);
      renderModels();
      void monitorDownload(model, download);
    } catch (error) {
      console.error(`Model download could not be started for ${model.id}.`, error);
      downloads.delete(model.id);
      updateDownloadNotice(model, { status: 'failed' });
      renderModels();
      setStatus(t('engine.downloadError'));
    }
  }

  async function deleteModel(model) {
    if (removals.has(model.id)) return;
    removals.add(model.id);
    renderModels();

    try {
      const dialogs = await getInteractionModal();
      const confirmed = await dialogs.confirm({
        title: t('engine.deleteConfirmTitle'),
        description: t('engine.deleteConfirmDescription', { model: modelLabel(model, getLanguage()) }),
        danger: true,
        acceptLabel: t('engine.deleteButton'),
      });
      if (!confirmed) return;

      const preferredEngine = inventory?.engines?.find(engine => engine.id === getSavedSeparationEngine());
      const deletingPreferredModel = preferredEngine?.model === model.id;
      await apiJson(`/api/separation/models/${encodeURIComponent(model.id)}?lang=${encodeURIComponent(getLanguage())}`, {
        method: 'DELETE',
      });
      try {
        await refresh();
      } catch (error) {
        console.error(`Model inventory could not be refreshed after deleting ${model.id}.`, error);
        setStatus(t('engine.catalogUnavailable'));
        return;
      }
      if (deletingPreferredModel && engineSelect.value) onEngineSelectionChange();
      setStatus(t('engine.deleteComplete', { model: modelLabel(model, getLanguage()) }));
    } catch (error) {
      console.error(`Model could not be deleted: ${model.id}.`, error);
      setStatus(userFacingError(error, 'engine.deleteError'));
    } finally {
      removals.delete(model.id);
      renderModels();
    }
  }

  onLanguageChange(() => {
    renderModels();
    downloads.forEach((download, modelId) => {
      const model = inventory?.models?.find(item => item.id === modelId);
      if (model) updateDownloadNotice(model, download);
    });
    if (!inventory) {
      engineSelect.replaceChildren(new Option(t('engine.catalogUnavailable'), ''));
      engineSelect.disabled = true;
    }
  });

  return {
    async initialize() {
      try {
        await refresh();
      } catch (error) {
        console.error('Model inventory could not be loaded.', error);
        engineSelect.replaceChildren(new Option(t('engine.catalogUnavailable'), ''));
        engineSelect.disabled = true;
        enhanceStyledDropdowns($('#settingsPage'));
        setStatus(t('engine.catalogUnavailable'));
      }
    },
    refresh,
  };
}
