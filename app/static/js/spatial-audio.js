// Browser-native HRTF panning keeps 3D playback and WAV rendering local.
const TAU = Math.PI * 2;
const ORBIT_SECONDS = 10;

export function createBinauralPanner(context) {
  const panner = context.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.refDistance = 1;
  panner.maxDistance = 4;
  panner.rolloffFactor = 0.22;
  panner.coneInnerAngle = 360;
  panner.coneOuterAngle = 360;
  return panner;
}

/** Schedule a smooth orbit around the listener, including front/back and height. */
export function scheduleBinauralOrbit(panner, state, startAt, offset, duration, panAtTime = () => 0) {
  if (!panner || !state?.enabled || duration <= 0) return;
  const phase = Math.max(0, Math.min(1, Number(state.phase) || 0));
  const sampleCount = Math.max(2, Math.min(8192, Math.ceil(duration * 24) + 1));
  const x = new Float32Array(sampleCount), y = new Float32Array(sampleCount), z = new Float32Array(sampleCount);

  for (let index = 0; index < sampleCount; index += 1) {
    const time = offset + duration * index / (sampleCount - 1);
    const angle = TAU * (time / ORBIT_SECONDS + phase);
    const radius = 1.08 + 0.36 * (0.5 + 0.5 * Math.sin(angle * 2 - 0.7));
    const horizontal = Math.max(-1, Math.min(1, Number(panAtTime(time)) || 0));
    x[index] = horizontal * radius;
    // Web Audio's listener faces -Z: negative Z is in front, positive Z behind.
    z[index] = -Math.cos(angle) * radius;
    y[index] = 0.62 * Math.sin(angle * 2 + phase * TAU);
  }

  const positionParams = [panner.positionX, panner.positionY, panner.positionZ];
  const curves = [x, y, z];
  positionParams.forEach((parameter, index) => {
    parameter.cancelScheduledValues(startAt);
    if (duration < 0.02) parameter.setValueAtTime(curves[index][0], startAt);
    else parameter.setValueCurveAtTime(curves[index], startAt, duration);
  });
}
