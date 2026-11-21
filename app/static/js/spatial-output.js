let capabilitiesRequest;
let checkAgainAt = 0;

// The frontend is served from disk and can update before Python restarts.
// Check the running server's schema before using its optional endpoints.
export function spatialCapabilities() {
  if (checkAgainAt && Date.now() >= checkAgainAt) {
    checkAgainAt = 0;
    capabilitiesRequest = undefined;
  }
  capabilitiesRequest ??= fetch('/openapi.json', { cache: 'no-store', signal: AbortSignal.timeout(2500) })
    .then(async response => {
      if (!response.ok) throw new Error('AudioSplit schema unavailable.');
      const schema = await response.json();
      const audioOutput = Boolean(schema.paths?.['/api/audio-output']?.get);
      const [major, minor, patch] = String(schema.info?.version || '').split('.').map(Number);
      const sceneSettings = major > 1 || (major === 1 && (minor > 7 || (minor === 7 && patch >= 9)));
      if (!audioOutput || !sceneSettings) checkAgainAt = Date.now() + 25_000;
      return { audioOutput, sceneSettings };
    })
    .catch(() => { capabilitiesRequest = undefined; return null; });
  return capabilitiesRequest;
}

async function detectWindowsOutput() {
  const capabilities = await spatialCapabilities();
  if (!capabilities?.audioOutput) return null;
  const response = await fetch('/api/audio-output', {
    cache: 'no-store',
    headers: { 'X-AudioSplit-Local': '1' },
    signal: AbortSignal.timeout(2500),
  });
  if (response.status === 404 || response.status === 403) {
    capabilitiesRequest = Promise.resolve({ ...capabilities, audioOutput: false });
    checkAgainAt = Date.now() + 25_000;
  }
  return response.ok ? response.json() : null;
}

// The browser may hide output labels. Windows can still report the default
// multimedia endpoint through the local server without probing a microphone.
export async function detectSpatialOutput() {
  const [browser, windows] = await Promise.allSettled([
    navigator.mediaDevices?.enumerateDevices(),
    detectWindowsOutput(),
  ]);
  const outputs = browser.status === 'fulfilled' ? browser.value || [] : [];
  const label = outputs.find(device => device.kind === 'audiooutput' && device.deviceId === 'default')?.label || '';
  const match = label.match(/\bair\s*pods\b(?:\s+(pro|max)\b)?(?:\s*\(?\s*([1-5])\b)?/i);
  const windowsModel = windows.status === 'fulfilled' ? windows.value?.model : null;
  if (windowsModel) return windowsModel;
  if (!match) return null;
  const [, family, generation] = match;
  return ['AirPods', family && (family.toLowerCase() === 'pro' ? 'Pro' : 'Max'), generation].filter(Boolean).join(' ');
}
