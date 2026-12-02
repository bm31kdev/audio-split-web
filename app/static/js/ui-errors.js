import { t } from './i18n.js?v=1.8.12';

export class StudioUiError extends Error {
  constructor(code, message = '', { reference, fromServer = false } = {}) {
    super(message);
    this.code = code;
    this.reference = reference;
    this.fromServer = fromServer;
  }
}

export function decodeApiResponse(body, status) {
  const ok = status >= 200 && status < 300;
  let data;
  try { data = body ? JSON.parse(body) : {}; }
  catch { throw new StudioUiError('unexpected'); }
  if (ok) return data;
  if (typeof data?.error?.code === 'string' && typeof data.detail === 'string') {
    throw new StudioUiError(data.error.code, data.detail, { reference: data.error.reference, fromServer: true });
  }
  if (typeof data?.detail === 'string') {
    throw new StudioUiError(status === 400 ? 'invalid_request' : 'unexpected', data.detail, { fromServer: true });
  }
  throw new StudioUiError('unexpected');
}

function browserCode(error) {
  if (error instanceof StudioUiError) return error.code;
  const message = String(error?.message || '');
  if (/out of memory|insufficient memory|array buffer allocation failed|allocation failed/i.test(message)) return 'memory';
  if (error?.name === 'EncodingError' || /unable to decode audio data/i.test(message)) return 'file';
  return 'unexpected';
}

const browserMessages = { memory: 'errors.memory', file: 'errors.file', network: 'errors.network', cancelled: 'errors.cancelled' };

export function userFacingError(error, fallbackKey) {
  const key = browserMessages[browserCode(error)] || fallbackKey;
  const message = error instanceof StudioUiError && error.message ? error.message : t(key);
  return error?.reference ? `${message} ${t('errors.reference', { id: error.reference })}` : message;
}

let diagnosticsSupport;

export function supportsDiagnostics() {
  diagnosticsSupport ??= fetch('/openapi.json', { cache: 'no-store', signal: AbortSignal.timeout(2500) })
    .then(async response => {
      if (!response.ok) throw new Error('Local server schema unavailable');
      const { paths } = await response.json();
      return Boolean(paths?.['/api/diagnostics']?.get && paths?.['/api/diagnostics/browser']?.post);
    })
    .catch(() => { diagnosticsSupport = undefined; return false; });
  return diagnosticsSupport;
}

export function reportBrowserError(error, operation) {
  if (error?.fromServer || ['cancelled', 'network'].includes(browserCode(error))) return;
  const description = String(error?.stack || error?.message || error || 'Unknown browser error');
  const detail = description.length <= 12_000 ? description : (description.slice(-12_000).split('\n').slice(1).join('\n') || '[long line omitted]');
  // Diagnostics are best-effort. A stopped local server must not cause a loop.
  void supportsDiagnostics().then(async supported => {
    if (!supported) return;
    const response = await fetch('/api/diagnostics/browser', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-AudioSplit-Diagnostics': '1' },
      body: JSON.stringify({ operation, code: browserCode(error), detail }),
    });
    if (response.status === 404 || response.status === 405) diagnosticsSupport = Promise.resolve(false);
  }).catch(() => {});
}
