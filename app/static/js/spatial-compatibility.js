let supportRequest;
let checkAgainAt = 0;

// Static files can update on disk before the local Python server restarts.
function spatialServerVersion() {
  if (checkAgainAt && Date.now() >= checkAgainAt) {
    checkAgainAt = 0;
    supportRequest = undefined;
  }
  supportRequest ??= fetch('/openapi.json', { cache: 'no-store', signal: AbortSignal.timeout(2500) })
    .then(async response => {
      if (!response.ok) throw new Error('AudioSplit schema unavailable.');
      const schema = await response.json();
      const [major, minor, patch] = String(schema.info?.version || '').split('.').map(Number);
      const supportedPatch = major > 1 || (major === 1 && minor > 7)
        ? Infinity : major === 1 && minor === 7 ? patch || 0 : 0;
      if (supportedPatch < 14) checkAgainAt = Date.now() + 25_000;
      return supportedPatch;
    })
    .catch(() => { supportRequest = undefined; return null; });
  return supportRequest;
}

export async function supportsSpatialSettings(enhanced = false) {
  const version = await spatialServerVersion();
  return version === null ? null : version >= (enhanced ? 14 : 9);
}
