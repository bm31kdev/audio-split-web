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
  onLanguageChange,
  t,
}) {
  const engineSelect = $('#separationEngineSelect');
  const installedList = $('#installedModels');
  const availableList = $('#availableModels');
  const status = $('#modelLibraryStatus');
  const downloads = new Map();
  let inventory = null;

  function setStatus(message) {
    status.textContent = message;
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
      card.append(makeElement('span', 'settings-model-badge', t('engine.downloadedBadge')));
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
        renderModels();
      }
      downloads.delete(model.id);
      if (download.status === 'complete') {
        setStatus('');
        await refresh();
      } else {
        renderModels();
        setStatus(t('engine.downloadError'));
      }
    } catch (error) {
      console.error(`Model download status could not be retrieved for ${model.id}.`, error);
      downloads.delete(model.id);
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
        await refresh();
        return;
      }
      downloads.set(model.id, download);
      renderModels();
      void monitorDownload(model, download);
    } catch (error) {
      console.error(`Model download could not be started for ${model.id}.`, error);
      downloads.delete(model.id);
      renderModels();
      setStatus(t('engine.downloadError'));
    }
  }

  onLanguageChange(() => {
    renderModels();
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
