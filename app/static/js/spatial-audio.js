const TAU = Math.PI * 2;
export const ORBIT_SECONDS = 10;
export const DEFAULT_SPATIAL_WAYPOINTS = [
  { x: -0.30, y: 0.13, z: -0.34 },
  { x: 0.54, y: -0.20, z: 0.50 },
  { x: 0.25, y: 0.67, z: -0.36 },
];
const curveStarts = new WeakMap();

export function limitSpatialPoint({ x, y, z }) {
  const radius = Math.max(1, Math.hypot(x, y, z));
  return { x: x / radius, y: y / radius, z: z / radius };
}

export function spatialDistance(point) {
  return 0.65 + 9.35 * Math.min(1, Math.hypot(point.x, point.y, point.z)) ** 1.6;
}

function direction(point) {
  return {
    azimuth: Math.atan2(point.x, -point.z),
    elevation: Math.atan2(point.y, Math.hypot(point.x, point.z)),
    radius: Math.min(1, Math.hypot(point.x, point.y, point.z)),
  };
}

export function spatialPointAt(points, progress) {
  if (points.length === 1) return points[0];
  const scaled = ((progress % 1 + 1) % 1) * points.length;
  const index = Math.floor(scaled);
  const start = direction(points[index]);
  const end = direction(points[(index + 1) % points.length]);
  const part = scaled - index;
  const easing = part * part * (3 - 2 * part);
  // Follow the shorter angular path without cutting through the listener.
  const turn = ((end.azimuth - start.azimuth + Math.PI * 3) % TAU) - Math.PI;
  const azimuth = start.azimuth + turn * easing;
  const elevation = start.elevation + (end.elevation - start.elevation) * easing;
  const radius = start.radius + (end.radius - start.radius) * easing;
  const floor = radius * Math.cos(elevation);
  return { x: Math.sin(azimuth) * floor, y: Math.sin(elevation) * radius, z: -Math.cos(azimuth) * floor };
}

export function createBinauralPanner(context, input, state) {
  const panner = context.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.refDistance = 1;
  panner.maxDistance = 4;
  panner.rolloffFactor = 0.22;
  if (!state.waypoints?.length) {
    input.connect(panner);
    return { panner, output: panner, disconnect: () => panner.disconnect() };
  }
  panner.rolloffFactor = 0; // The distance stage drives direct and reflected sound separately.
  const air = context.createBiquadFilter();
  air.type = 'highshelf';
  air.frequency.value = 2900;
  const presence = context.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 5400;
  presence.Q.value = 0.8;
  const direct = context.createGain();
  const room = context.createGain();
  const roomTone = context.createBiquadFilter();
  roomTone.type = 'lowpass';
  roomTone.frequency.value = 2500;
  const output = context.createGain();
  input.connect(air).connect(presence).connect(panner).connect(direct).connect(output);
  input.connect(roomTone).connect(room);
  const reflections = [[0.018, -0.72, 0.41], [0.032, 0.63, 0.36], [0.059, -0.18, 0.23]].flatMap(([time, side, level]) => {
    const delay = context.createDelay(0.1);
    delay.delayTime.value = time;
    const stereo = context.createStereoPanner();
    stereo.pan.value = side;
    const gain = context.createGain();
    gain.gain.value = level;
    room.connect(delay).connect(stereo).connect(gain).connect(output);
    return [delay, stereo, gain];
  });
  return { panner, air, presence, direct, room, output, disconnect() {
    [air, presence, panner, direct, roomTone, room, ...reflections, output].forEach(node => node.disconnect());
  } };
}

function spatialValues(point) {
  const meters = spatialDistance(point);
  const { azimuth, elevation } = direction(point);
  const floor = meters * Math.cos(elevation);
  const remoteness = (meters - 0.65) / 9.35;
  return [
    Math.sin(azimuth) * floor, Math.sin(elevation) * meters, -Math.cos(azimuth) * floor,
    -16 * remoteness, -3 * Math.max(0, -Math.cos(azimuth)) + 2 * Math.sin(elevation),
    (0.65 / meters) ** 0.67, 0.025 + 0.11 * remoteness,
  ];
}

function spatialParams(graph) {
  const params = [graph.panner.positionX, graph.panner.positionY, graph.panner.positionZ];
  if (graph.air) params.push(graph.air.gain, graph.presence.gain, graph.direct.gain, graph.room.gain);
  return params;
}

export function setSpatialPreviewPosition(graph, point, now, instant = false) {
  const values = spatialValues(point);
  spatialParams(graph).forEach((parameter, index) => {
    if (instant) parameter.setValueAtTime(values[index], now);
    else parameter.setTargetAtTime(values[index], now, 0.025);
  });
}

/** An independent loop lets the editor audition a draft without saving it. */
export async function createSpatialAudition(context, trackEntries, offset, point) {
  const bus = context.createGain();
  const graph = createBinauralPanner(context, bus, { waypoints: [point] });
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -7;
  graph.output.connect(limiter).connect(context.destination);
  setSpatialPreviewPosition(graph, point, context.currentTime, true);
  await context.resume();
  if (context.state !== 'running') throw new Error('The preview audio context did not resume.');

  const duration = Math.min(...trackEntries.map(({ buffer }) => buffer.duration));
  const loopLength = Math.min(duration, 10);
  const loopStart = Math.min(offset, Math.max(0, duration - loopLength));
  const start = context.currentTime + 0.025;
  for (const { buffer, volume } of trackEntries) {
    if (!volume) continue;
    const source = context.createBufferSource();
    const gain = context.createGain();
    gain.gain.value = volume;
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = loopStart;
    source.loopEnd = loopStart + loopLength;
    source.connect(gain).connect(bus);
    source.start(start, loopStart);
  }
  return {
    time: () => Math.max(0, context.currentTime - start),
    setPosition: position => setSpatialPreviewPosition(graph, position, context.currentTime),
  };
}

export function scheduleBinauralOrbit(graph, state, startAt, offset, duration, panAtTime) {
  if (!graph || !state?.enabled || duration <= 0) return;
  const phase = Math.max(0, Math.min(1, Number(state.phase) || 0));
  const points = state.waypoints?.map(limitSpatialPoint);
  const params = spatialParams(graph);
  const sampleCount = points?.length === 1 || duration < 0.02
    ? 1 : Math.max(2, Math.min(21601, Math.ceil(duration * 24) + 1));
  const curves = params.map(() => new Float32Array(sampleCount));
  for (let index = 0; index < sampleCount; index += 1) {
    const time = offset + duration * index / Math.max(1, sampleCount - 1);
    const progress = time / ORBIT_SECONDS + phase;
    let values;
    if (points?.length) {
      values = spatialValues(spatialPointAt(points, progress));
    } else {
      // Retain the original orbit for projects saved before waypoint editing.
      const angle = TAU * progress;
      const radius = 1.08 + 0.36 * (0.5 + 0.5 * Math.sin(angle * 2 - 0.7));
      values = [
        panAtTime(time) * radius, 0.62 * Math.sin(angle * 2 + phase * TAU), -Math.cos(angle) * radius,
      ];
    }
    values.forEach((value, parameter) => { curves[parameter][index] = value; });
  }
  const previousStart = curveStarts.get(graph) ?? startAt;
  params.forEach((parameter, index) => {
    parameter.cancelScheduledValues(previousStart);
    if (sampleCount === 1) parameter.setValueAtTime(curves[index][0], startAt);
    else parameter.setValueCurveAtTime(curves[index], startAt, duration);
  });
  curveStarts.set(graph, startAt);
}
