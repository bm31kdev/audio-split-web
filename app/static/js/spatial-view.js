const TAU = Math.PI * 2;
const ORIGIN = { x: 216, y: 140 };
const SCALE = 101;

export const DEFAULT_SPATIAL_VIEW = { yaw: -0.37, pitch: 0.63 };
export const TOP_SPATIAL_VIEW = { yaw: 0, pitch: Math.PI / 2 };

export function projectSpatial(point, { yaw, pitch }) {
  const side = point.x * Math.cos(yaw) - point.z * Math.sin(yaw);
  const depth = point.x * Math.sin(yaw) + point.z * Math.cos(yaw);
  return {
    x: ORIGIN.x + side * SCALE,
    y: ORIGIN.y + (depth * Math.sin(pitch) - point.y * Math.cos(pitch)) * SCALE,
  };
}

export function unprojectSpatial(x, y, height, { yaw, pitch }) {
  const side = (x - ORIGIN.x) / SCALE;
  const depth = ((y - ORIGIN.y) / SCALE + height * Math.cos(pitch)) / Math.sin(pitch);
  const floor = Math.hypot(side, depth);
  const scale = Math.min(1, Math.sqrt(Math.max(0, 1 - height * height)) / (floor || 1));
  return {
    x: scale * (side * Math.cos(yaw) + depth * Math.sin(yaw)),
    y: height,
    z: scale * (depth * Math.cos(yaw) - side * Math.sin(yaw)),
  };
}

function spatialPath(points, view, closed = false) {
  return points.map((point, index) => {
    const { x, y } = projectSpatial(point, view);
    return `${index ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ') + (closed ? ' Z' : '');
}

export function splitSpatialPath(points, view) {
  const front = [], rear = [];
  let run = points.slice(0, 1);
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1], point = points[index];
    const inFront = previous.z <= 0;
    if (inFront !== (point.z <= 0)) {
      const fraction = previous.z / (previous.z - point.z);
      const crossing = {
        x: previous.x + (point.x - previous.x) * fraction,
        y: previous.y + (point.y - previous.y) * fraction,
        z: 0,
      };
      run.push(crossing);
      (inFront ? front : rear).push(spatialPath(run, view));
      run = [crossing];
    }
    run.push(point);
  }
  if (run.length > 1) (points.at(-1).z <= 0 ? front : rear).push(spatialPath(run, view));
  return { front: front.join(' '), rear: rear.join(' ') };
}

export function drawSpatialGrid(grid, view) {
  const floorPoint = (radius, angle) => ({ x: radius * Math.sin(angle), y: 0, z: -radius * Math.cos(angle) });
  const arc = (radius, start, sweep) => Array.from({ length: 49 }, (_, index) =>
    floorPoint(radius, start + index / 48 * sweep));
  const path = (points, className, closed) => `<path class="${className}" d="${spatialPath(points, view, closed)}"/>`;
  const ticks = Array.from({ length: 24 }, (_, index) => {
    const angle = index / 24 * TAU;
    return path([floorPoint(index % 6 ? 1.034 : 1.025, angle), floorPoint(1.08, angle)], 'spatial-grid-tick');
  });
  grid.innerHTML = [
    path(arc(1, 0, TAU), 'spatial-grid-disc', true),
    path(arc(1, Math.PI / 2, Math.PI), 'spatial-grid-rear', true),
    ...[0.34, 0.67].map(radius => path(arc(radius, 0, TAU), 'spatial-grid-ring', true)),
    path(arc(1, -Math.PI / 2, Math.PI), 'spatial-grid-rim'),
    path(arc(1, Math.PI / 2, Math.PI), 'spatial-grid-rim spatial-grid-rim-rear'),
    path([floorPoint(1, -Math.PI / 2), floorPoint(1, Math.PI / 2)], 'spatial-grid-ring'),
    path([floorPoint(1, Math.PI), floorPoint(1, 0)], 'spatial-grid-axis'),
    ...ticks,
  ].join('');
}

export function drawSpatialListener(listener, view) {
  const { x, y } = projectSpatial({ x: 0, y: 0, z: -1 }, view);
  const heading = Math.atan2(y - ORIGIN.y, x - ORIGIN.x) * 180 / Math.PI;
  listener.setAttribute('transform', `translate(${ORIGIN.x} ${ORIGIN.y})`);
  listener.querySelector('.spatial-listener-direction').setAttribute('transform', `rotate(${heading})`);
}
