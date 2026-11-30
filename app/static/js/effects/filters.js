// Filter curves preserve their original 0–100 range and extend it smoothly to 200.

const exponential = (min, max, amount) => min * ((max / min) ** (amount / 100));

export function updateFilters(effect, values, context, smooth = false) {
  const highPass = Math.max(0, Math.min(200, Number(values.highPass) || 0));
  const lowPass = Math.max(0, Math.min(200, Number(values.lowPass) || 0));
  const highFrequency = highPass <= 100 ? exponential(20, 1000, highPass) : exponential(1000, 5000, highPass - 100);
  const lowFrequency = lowPass <= 100 ? exponential(20000, 300, lowPass) : exponential(300, 40, lowPass - 100);
  const at = context.currentTime;
  const apply = (parameter, value) => smooth ? parameter.setTargetAtTime(value, at, 0.012) : parameter.setValueAtTime(value, at);
  apply(effect.highPass.frequency, highFrequency);
  apply(effect.lowPass.frequency, lowFrequency);
}

export function createFilters(context, input, values) {
  const highPass = context.createBiquadFilter();
  const lowPass = context.createBiquadFilter();
  highPass.type = 'highpass'; highPass.Q.value = 0.7;
  lowPass.type = 'lowpass'; lowPass.Q.value = 0.7;
  input.connect(highPass).connect(lowPass);
  const effect = { highPass, lowPass, output: lowPass };
  updateFilters(effect, values, context);
  return effect;
}
