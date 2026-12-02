// Track leveling uses gentle compression and remains separate from the user's
// creative compressor settings.
export function smoothingParameters(intensity, preserveTransients = true) {
  const amount = Math.max(0, Math.min(100, Number(intensity) || 0)) / 100;
  return {
    threshold: -12 - amount * 12,
    ratio: 1 + amount * 1.8,
    knee: 24,
    attack: preserveTransients ? 0.025 : 0.008,
    release: 0.18 + amount * 0.12,
  };
}

export function updateSmoothing(effect, options, context, smooth = false) {
  if (!effect?.node || !options?.enabled) return;
  const values = smoothingParameters(options.intensity, options.preserveTransients);
  const at = context.currentTime || 0;
  const apply = (parameter, value) => smooth
    ? parameter.setTargetAtTime(value, at, 0.03)
    : parameter.setValueAtTime(value, at);
  for (const [key, value] of Object.entries(values)) apply(effect.node[key], value);
  if (effect.clarity) apply(effect.clarity.gain, options.preserveClarity ? 1.2 : 0);
}

export function createSmoothing(context, input, options) {
  const node = context.createDynamicsCompressor();
  const clarity = context.createBiquadFilter();
  clarity.type = 'highshelf';
  clarity.frequency.setValueAtTime(5200, context.currentTime || 0);
  clarity.gain.setValueAtTime(0, context.currentTime || 0);
  input.connect(node);
  node.connect(clarity);
  const effect = { node, clarity, output: clarity };
  updateSmoothing(effect, options, context);
  return effect;
}
