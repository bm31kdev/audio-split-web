// Keep temporary-cache operations separate from project-library actions.
export function createCacheActions({ apiJson, t, status, getLanguage, formatBytes, getInteractionModal, userFacingError }) {
  async function clearAudioSplitCache() {
    const button = document.querySelector('#clearCacheButton');
    if (button) button.disabled = true;
    try {
      const data = await apiJson(`/api/cache?lang=${getLanguage()}`, { method: 'DELETE' });
      const total = data.removedJobs + data.removedUploads;
      status(t('status.cacheCleared', { count: total, plural: total > 1 ? 's' : '' }));
    } catch (error) {
      console.error('AudioSplit cache could not be cleared.', error);
      status(userFacingError(error, 'status.actionError'), true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function confirmClearAudioSplitCache() {
    let confirmationText = t('cache.confirm').split('\n\n').slice(1).join('\n\n');
    try {
      const { storage = {} } = await apiJson('/api/library');
      const details = getLanguage() === 'en'
        ? `\n\nCurrent AudioSplit temporary data:\n• Previous separations: ${formatBytes(storage.jobBytes)}\n• Temporary imported audio copies: ${formatBytes(storage.uploadBytes)}\n• Total cache limit: ${formatBytes(storage.cacheLimitBytes)}\n\nSaved projects (${formatBytes(storage.libraryBytes)}) will be kept.`
        : `\n\nDonnées temporaires AudioSplit actuelles :\n• Séparations déjà calculées : ${formatBytes(storage.jobBytes)}\n• Copies temporaires des musiques importées : ${formatBytes(storage.uploadBytes)}\n• Limite totale du cache : ${formatBytes(storage.cacheLimitBytes)}\n\nLes projets enregistrés (${formatBytes(storage.libraryBytes)}) seront conservés.`;
      confirmationText += details;
    } catch (error) {
      console.warn('Could not read cache size before confirmation.', error);
    }
    const dialogs = await getInteractionModal();
    if (await dialogs.confirm({
      title: t('cache.clear'),
      description: t('interaction.cacheDescription'),
      message: confirmationText,
      preserveLines: true,
      danger: true,
      acceptLabel: t('cache.clear'),
    })) void clearAudioSplitCache();
  }

  return { clearAudioSplitCache, confirmClearAudioSplitCache };
}
