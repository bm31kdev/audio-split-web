// Browser-native HRTF panning keeps 3D playback and WAV rendering local.
const TAU = Math.PI * 2;
const ORBIT_SECONDS = 10;
export const DEFAULT_SPATIAL_WAYPOINTS = [
  { x: -0.82, y: 0.18, z: -0.78 },
  { x: 0.88, y: -0.12, z: 0.52 },
  { x: 0.64, y: 0.72, z: -0.42 },
];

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

function interpolateWaypoints(points, progress) {
  const scaled = progress * points.length;
  const index = Math.floor(scaled) % points.length;
  const next = (index + 1) % points.length;
  const linear = scaled - Math.floor(scaled);
  const amount = linear * linear * (3 - 2 * linear);
  return ['x', 'y', 'z'].map(axis => points[index][axis] + (points[next][axis] - points[index][axis]) * amount);
}

/** Schedule a smooth path through 3D waypoints around the listener. */
export function scheduleBinauralOrbit(panner, state, startAt, offset, duration, panAtTime = () => 0) {
  if (!panner || !state?.enabled || duration <= 0) return;
  const phase = Math.max(0, Math.min(1, Number(state.phase) || 0));
  const waypoints = Array.isArray(state.waypoints) && state.waypoints.length
    ? state.waypoints.slice(0, 3).map(point => ({
      x: Math.max(-1, Math.min(1, Number(point.x) || 0)),
      y: Math.max(-1, Math.min(1, Number(point.y) || 0)),
      z: Math.max(-1, Math.min(1, Number(point.z) || 0)),
    }))
    : null;
  const sampleCount = Math.max(2, Math.min(8192, Math.ceil(duration * 24) + 1));
  const x = new Float32Array(sampleCount), y = new Float32Array(sampleCount), z = new Float32Array(sampleCount);

  for (let index = 0; index < sampleCount; index += 1) {
    const time = offset + duration * index / (sampleCount - 1);
    const angle = TAU * (time / ORBIT_SECONDS + phase);
    if (waypoints) {
      const [horizontal, elevation, depth] = interpolateWaypoints(waypoints, ((time / ORBIT_SECONDS + phase) % 1 + 1) % 1);
      // The visible pan lane still adjusts the 3D source's horizontal position.
      const panOffset = Math.max(-1, Math.min(1, Number(panAtTime(time)) || 0));
      x[index] = Math.max(-1.8, Math.min(1.8, (horizontal + panOffset * 0.35) * 1.8));
      y[index] = elevation * 1.2;
      // In Web Audio coordinates, -Z is in front of the listener and +Z is behind.
      z[index] = depth * 2;
    } else {
      const radius = 1.08 + 0.36 * (0.5 + 0.5 * Math.sin(angle * 2 - 0.7));
      const horizontal = Math.max(-1, Math.min(1, Number(panAtTime(time)) || 0));
      x[index] = horizontal * radius;
      z[index] = -Math.cos(angle) * radius;
      y[index] = 0.62 * Math.sin(angle * 2 + phase * TAU);
    }
  }

  const positionParams = [panner.positionX, panner.positionY, panner.positionZ];
  const curves = [x, y, z];
  positionParams.forEach((parameter, index) => {
    parameter.cancelScheduledValues(startAt);
    if (duration < 0.02) parameter.setValueAtTime(curves[index][0], startAt);
    else parameter.setValueCurveAtTime(curves[index], startAt, duration);
  });
}
