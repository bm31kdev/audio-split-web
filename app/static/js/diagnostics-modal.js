import { apiJson } from './audio-engine.js?v=1.7.15.20';
import { applyTranslations, t } from './i18n.js?v=1.7.15.23';
import { createAnimatedModal, loadComponent } from './modal-manager.js?v=1.7.15.18';
import { supportsDiagnostics, userFacingError } from './ui-errors.js?v=1.7.15.18';

export function bindDiagnosticsButton(trigger, settingsTrigger, closeSettings, root) {
  let diagnosticsModal;
  const feedback = document.querySelector('#diagnosticsAvailability');
  const announce = key => { if (feedback) feedback.textContent = key ? t(key) : ''; };

  trigger.onclick = async () => {
    trigger.disabled = true;
    announce('');
    try {
      if (!(await supportsDiagnostics())) {
        announce('diagnostics.restart');
        return;
      }
      if (!diagnosticsModal) {
        const template = document.createElement('template');
        template.innerHTML = await loadComponent('diagnostics-modal.html');
        const modal = template.content.querySelector('#diagnosticsModal');
        diagnosticsModal = createDiagnosticsModal(modal, settingsTrigger);
        root.append(modal);
        applyTranslations(modal);
      }
      if (!trigger.closest('#settingsModal').classList.contains('is-open')) return;
      closeSettings();
      diagnosticsModal.open();
    } catch {
      announce('diagnostics.error');
    } finally {
      trigger.disabled = false;
    }
  };

  return { close: () => diagnosticsModal?.close() };
}

function createDiagnosticsModal(modal, settingsTrigger) {
  const find = selector => modal.querySelector(selector);
  const redact = find('#diagnosticsRedact'), preview = find('#diagnosticsPreview');
  const download = find('#diagnosticsDownload'), status = find('#diagnosticsStatus');
  let pending;

  const animated = createAnimatedModal(modal, '.changelog-close', settingsTrigger, () => {
    pending?.abort();
    preview.textContent = '';
    download.disabled = true;
    return true;
  });

  async function refresh() {
    pending?.abort();
    const request = new AbortController();
    pending = request;
    preview.textContent = '';
    download.disabled = true;
    status.textContent = t('diagnostics.loading');
    try {
      const { text } = await apiJson(`/api/diagnostics?redact=${redact.checked}`, {
        headers: { 'X-AudioSplit-Diagnostics': '1' }, signal: request.signal,
      });
      if (request.signal.aborted) return;
      preview.textContent = text;
      preview.scrollTop = preview.scrollHeight;
      download.disabled = !text;
      status.textContent = text ? '' : t('diagnostics.empty');
    } catch (error) {
      if (!request.signal.aborted) status.textContent = userFacingError(error, 'diagnostics.error');
    }
  }

  find('#diagnosticsRefresh').onclick = refresh;
  redact.onchange = refresh;
  download.onclick = () => {
    if (download.disabled || !preview.textContent) return;
    const url = URL.createObjectURL(new Blob([preview.textContent], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = redact.checked ? 'audiosplit-diagnostics-redacted.txt' : 'audiosplit-diagnostics.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return {
    open() {
      redact.checked = true;
      animated.show();
      void refresh();
    },
    close: animated.close,
  };
}
