// The browser may hide output labels. Windows can still report the default
// multimedia endpoint through the local server without probing a microphone.
export async function detectSpatialOutput() {
  const [browser, windows] = await Promise.allSettled([
    navigator.mediaDevices?.enumerateDevices(),
    fetch('/api/audio-output', { cache: 'no-store', headers: { 'X-AudioSplit-Local': '1' }, signal: AbortSignal.timeout(2500) })
      .then(response => response.ok ? response.json() : null),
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
