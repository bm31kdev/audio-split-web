// Track leveling uses gentle compression and remains separate from the user's
// creative compressor settings.
export function smoothingParameters(intensity, preserveTransients = true) {
  const amount = Math.max(0, Math.min(100, Number(intensity) || 0)) / 100;
  return {
    threshold: -8 - amount * 20,
    ratio: 1 + amount * 3.5,
    knee: 24 + amount * 8,
    attack: preserveTransients ? 0.018 + amount * 0.018 : 0.004 + amount * 0.008,
    release: 0.12 + amount * 0.28,
    makeup: amount * 2.8,
  };
}

export function updateSmoothing(effect, options, context, smooth = false) {
  if (!effect?.node || !context) return;
  const enabled = options?.enabled === true;
  const values = enabled
    ? smoothingParameters(options.intensity, options.preserveTransients)
    : { threshold: 0, ratio: 1, knee: 0, attack: 0.003, release: 0.1, makeup: 0 };
  const at = context.currentTime || 0;
  const apply = (parameter, value) => smooth
    ? parameter.setTargetAtTime(value, at, 0.03)
    : parameter.setValueAtTime(value, at);
  for (const key of ['threshold', 'ratio', 'knee', 'attack', 'release']) apply(effect.node[key], values[key]);
  if (effect.makeup) apply(effect.makeup.gain, values.makeup);
  if (effect.clarity) apply(effect.clarity.gain, enabled && options.preserveClarity ? 0.8 : 0);
}

export function createSmoothing(context, input, options) {
  const node = context.createDynamicsCompressor();
  const makeup = context.createGain();
  const clarity = context.createBiquadFilter();
  clarity.type = 'highshelf';
  clarity.frequency.setValueAtTime(5200, context.currentTime || 0);
  clarity.gain.setValueAtTime(0, context.currentTime || 0);
  input.connect(node);
  node.connect(makeup);
  makeup.connect(clarity);
  const effect = { node, makeup, clarity, output: clarity };
  updateSmoothing(effect, options, context);
  return effect;
}
