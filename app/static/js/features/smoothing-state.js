const DEFAULT_OPTIONS = Object.freeze({
  enabled: false,
  intensity: 45,
  preserveClarity: true,
  preserveTransients: true,
});

let currentOptions = { ...DEFAULT_OPTIONS };

export function normalizeSmoothingOptions(value = {}) {
  const rawIntensity = Number(value.intensity);
  return {
    enabled: value.enabled === true,
    intensity: Math.max(0, Math.min(100, Math.round(Number.isFinite(rawIntensity) ? rawIntensity : DEFAULT_OPTIONS.intensity))),
    preserveClarity: value.preserveClarity !== false,
    preserveTransients: value.preserveTransients !== false,
  };
}

export function getSmoothingOptions() {
  return { ...currentOptions };
}

export function setSmoothingOptions(value) {
  currentOptions = normalizeSmoothingOptions(value);
  return getSmoothingOptions();
}

export function resetSmoothingOptions() {
  currentOptions = { ...DEFAULT_OPTIONS };
  return getSmoothingOptions();
}
