let supportRequest;
let checkAgainAt = 0;

// Static files can update on disk before the local Python server restarts.
export function supportsSpatialSettings() {
  if (checkAgainAt && Date.now() >= checkAgainAt) {
    checkAgainAt = 0;
    supportRequest = undefined;
  }
  supportRequest ??= fetch('/openapi.json', { cache: 'no-store', signal: AbortSignal.timeout(2500) })
    .then(async response => {
      if (!response.ok) throw new Error('AudioSplit schema unavailable.');
      const schema = await response.json();
      const [major, minor, patch] = String(schema.info?.version || '').split('.').map(Number);
      const supported = major > 1 || (major === 1 && (minor > 7 || (minor === 7 && patch >= 9)));
      if (!supported) checkAgainAt = Date.now() + 25_000;
      return supported;
    })
    .catch(() => { supportRequest = undefined; return null; });
  return supportRequest;
}
