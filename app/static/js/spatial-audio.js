const TAU = Math.PI * 2;
export const ORBIT_SECONDS = 10;
export const MIN_SPATIAL_SPEED = 0.5;
export const MAX_SPATIAL_SPEED = 4;
export const MIN_SPATIAL_INTENSITY = 0.6;
export const MAX_SPATIAL_INTENSITY = 1.8;
export const DEFAULT_SPATIAL_INTENSITY = 1.3;
export const DEFAULT_SPATIAL_WAYPOINTS = [
  { x: -0.13, y: 0.09, z: -0.14 },
  { x: 0.62, y: -0.37, z: 0.56 },
  { x: 0.24, y: 0.59, z: -0.37 },
];
const curveStarts = new WeakMap();

export function spatialSpeed(value) {
  return Number.isFinite(value) ? Math.max(MIN_SPATIAL_SPEED, Math.min(MAX_SPATIAL_SPEED, value)) : 1;
}

export function spatialIntensity(value) {
  return Number.isFinite(value) ? Math.max(MIN_SPATIAL_INTENSITY, Math.min(MAX_SPATIAL_INTENSITY, value)) : DEFAULT_SPATIAL_INTENSITY;
}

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
  // One point represents one emitter. Downmix before the dry and reflection
  // paths so the wide, unpositioned portion of a stereo stem cannot mask it.
  const emitter = context.createGain();
  emitter.channelCount = 1;
  emitter.channelCountMode = 'explicit';
  const air = context.createBiquadFilter();
  air.type = 'highshelf';
  air.frequency.value = 3150;
  const presence = context.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 3650;
  presence.Q.value = 0.64;
  const elevation = context.createBiquadFilter();
  elevation.type = 'peaking';
  elevation.Q.value = 2.1;
  const direct = context.createGain();
  const ears = context.createChannelSplitter(2);
  const left = context.createGain();
  const right = context.createGain();
  const stereoOutput = context.createChannelMerger(2);
  const room = context.createGain();
  const roomTone = context.createBiquadFilter();
  roomTone.type = 'lowpass';
  roomTone.Q.value = -3;
  const output = context.createGain();
  input.connect(emitter);
  emitter.connect(air).connect(presence).connect(elevation).connect(panner).connect(direct).connect(ears);
  ears.connect(left, 0).connect(stereoOutput, 0, 0);
  ears.connect(right, 1).connect(stereoOutput, 0, 1);
  stereoOutput.connect(output);
  emitter.connect(roomTone).connect(room);
  const reflections = [[0.014, -0.81, 0.48], [0.026, 0.78, 0.43], [0.043, 0.49, 0.32], [0.079, -0.56, 0.24]].flatMap(([time, side, level]) => {
    const delay = context.createDelay(0.1);
    delay.delayTime.value = time;
    const stereo = context.createStereoPanner();
    stereo.pan.value = side;
    const gain = context.createGain();
    gain.gain.value = level;
    room.connect(delay).connect(stereo).connect(gain).connect(output);
    return [delay, stereo, gain];
  });
  return {
    panner, output,
    cues: {
      air: air.gain, presence: presence.gain, elevationGain: elevation.gain,
      elevationFrequency: elevation.frequency, direct: direct.gain, room: room.gain,
      roomTone: roomTone.frequency, left: left.gain, right: right.gain,
    },
    disconnect() {
      const nodes = [emitter, air, presence, elevation, panner, direct, ears, left, right, stereoOutput, roomTone, room, ...reflections, output];
      nodes.forEach(node => node.disconnect());
    },
  };
}

function spatialValues(point, strength) {
  const meters = spatialDistance(point);
  const { azimuth, elevation } = direction(point);
  const side = Math.sin(azimuth) * Math.cos(elevation);
  const front = Math.cos(azimuth) * Math.cos(elevation);
  const vertical = Math.sin(elevation);
  const rear = Math.max(0, -front);
  const distance = (meters - 0.65) / 9.35;
  return {
    x: side * meters, y: vertical * meters, z: -front * meters,
    // Relative color cues complement the generic HRTF. Above and below use
    // separate notch ranges while the rear has less upper-mid presence.
    presence: (2 * Math.max(0, front) - 8 * rear) * strength,
    elevationGain: -11 * Math.abs(vertical) * strength,
    elevationFrequency: 7100 + 3100 * vertical,
    air: (-13 * distance - 6 * rear - 3 * Math.max(0, -vertical)) * strength,
    direct: 0.94 * (0.65 / meters) ** (0.46 + 0.16 * strength),
    room: 0.018 + (0.15 + 0.05 * strength) * distance ** 0.72,
    roomTone: 5500 - 2800 * distance,
    // The HRTF still provides the timing cue. Reinforce the far ear's
    // attenuation without adding a second, potentially conflicting delay.
    left: 1 - 0.42 * strength * Math.max(0, side),
    right: 1 - 0.42 * strength * Math.max(0, -side),
  };
}

function spatialParams(graph) {
  return { x: graph.panner.positionX, y: graph.panner.positionY, z: graph.panner.positionZ, ...graph.cues };
}

function setSpatialPreviewPosition(params, point, intensity, now, instant = false) {
  const values = spatialValues(point, intensity);
  for (const [key, parameter] of Object.entries(params)) {
    if (instant) parameter.setValueAtTime(values[key], now);
    else parameter.setTargetAtTime(values[key], now, 0.025);
  }
}

/** An independent loop lets the editor audition a draft without saving it. */
export async function createSpatialAudition(context, trackEntries, offset, point, intensity) {
  const bus = context.createGain();
  const graph = createBinauralPanner(context, bus, { waypoints: [point] });
  const params = spatialParams(graph);
  const wet = context.createGain();
  const stereo = context.createGain();
  stereo.gain.value = 0;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -7;
  graph.output.connect(wet).connect(limiter);
  bus.connect(stereo).connect(limiter);
  limiter.connect(context.destination);
  setSpatialPreviewPosition(params, point, spatialIntensity(intensity), context.currentTime, true);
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
    setPosition: (position, strength) => setSpatialPreviewPosition(params, position, spatialIntensity(strength), context.currentTime),
    setBypass(bypassed) {
      const now = context.currentTime;
      wet.gain.setTargetAtTime(bypassed ? 0 : 1, now, 0.015);
      stereo.gain.setTargetAtTime(bypassed ? 1 : 0, now, 0.015);
    },
  };
}

export function scheduleBinauralOrbit(graph, state, startAt, offset, duration, panAtTime) {
  if (!graph || !state?.enabled || duration <= 0) return;
  const phase = Math.max(0, Math.min(1, Number(state.phase) || 0));
  const points = state.waypoints?.map(limitSpatialPoint);
  const speed = spatialSpeed(state.speed);
  const intensity = spatialIntensity(state.intensity);
  const params = Object.entries(spatialParams(graph));
  const sampleCount = points?.length === 1 || duration < 0.02
    ? 1 : Math.max(2, Math.min(21601, Math.ceil(duration * 24) + 1));
  const curves = params.map(([key, parameter]) => ({ key, parameter, samples: new Float32Array(sampleCount) }));
  for (let index = 0; index < sampleCount; index += 1) {
    const time = offset + duration * index / Math.max(1, sampleCount - 1);
    const progress = time * speed / ORBIT_SECONDS + phase;
    let values;
    if (points?.length) {
      values = spatialValues(spatialPointAt(points, progress), intensity);
    } else {
      // Retain the original orbit for projects saved before waypoint editing.
      const angle = TAU * progress;
      const radius = 1.08 + 0.36 * (0.5 + 0.5 * Math.sin(angle * 2 - 0.7));
      values = {
        x: panAtTime(time) * radius, y: 0.62 * Math.sin(angle * 2 + phase * TAU), z: -Math.cos(angle) * radius,
      };
    }
    for (const { key, samples } of curves) samples[index] = values[key];
  }
  const previousStart = curveStarts.get(graph) ?? startAt;
  for (const { parameter, samples } of curves) {
    parameter.cancelScheduledValues(previousStart);
    if (sampleCount === 1) parameter.setValueAtTime(samples[0], startAt);
    else parameter.setValueCurveAtTime(samples, startAt, duration);
  }
  curveStarts.set(graph, startAt);
}
