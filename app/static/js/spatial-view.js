const TAU = Math.PI * 2;
const ORIGIN = { x: 300, y: 145 };
const SCALE = 128;

export const DEFAULT_SPATIAL_VIEW = { yaw: -0.35, pitch: 0.55 };

export function projectSpatial(point, { yaw, pitch }) {
  const side = point.x * Math.cos(yaw) - point.z * Math.sin(yaw);
  const depth = point.x * Math.sin(yaw) + point.z * Math.cos(yaw);
  return {
    x: ORIGIN.x + side * SCALE,
    y: ORIGIN.y + (depth * Math.sin(pitch) - point.y * Math.cos(pitch)) * SCALE,
    depth: depth * Math.cos(pitch) + point.y * Math.sin(pitch),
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

export function spatialPath(points, view, closed = false) {
  return points.map((point, index) => {
    const { x, y } = projectSpatial(point, view);
    return `${index ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ') + (closed ? ' Z' : '');
}

export function drawSpatialGrid(grid, view) {
  const ring = radius => Array.from({ length: 64 }, (_, index) => {
    const angle = index / 64 * TAU;
    return { x: Math.cos(angle) * radius, y: 0, z: Math.sin(angle) * radius };
  });
  const path = (points, className, closed) => `<path class="${className}" d="${spatialPath(points, view, closed)}"/>`;
  grid.innerHTML = [
    path(ring(1), 'spatial-grid-disc', true),
    ...[0.32, 0.64, 1].map(radius => path(ring(radius), 'spatial-grid-ring', true)),
    path([{ x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }], 'spatial-grid-ring'),
    path([{ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }], 'spatial-grid-facing'),
    path([{ x: 0, y: -1, z: 0 }, { x: 0, y: 1, z: 0 }], 'spatial-grid-ring spatial-grid-height'),
  ].join('');
}

function ellipsoid(center, radii, color, tilt = 0) {
  const rows = 8, columns = 12;
  const vertex = (row, col) => {
    const elevation = (row / rows - 0.5) * Math.PI;
    const angle = col / columns * TAU;
    const x = radii[0] * Math.cos(elevation) * Math.cos(angle);
    const y = radii[1] * Math.sin(elevation);
    return {
      x: center[0] + x * Math.cos(tilt) - y * Math.sin(tilt),
      y: center[1] + x * Math.sin(tilt) + y * Math.cos(tilt),
      z: center[2] + radii[2] * Math.cos(elevation) * Math.sin(angle),
    };
  };
  return Array.from({ length: rows * columns }, (_, index) => {
    const row = Math.floor(index / columns), col = index % columns;
    return {
      vertices: [vertex(row, col), vertex(row + 1, col), vertex(row + 1, col + 1), vertex(row, col + 1)],
      color,
    };
  });
}

// Original 3D meshes. The broad silhouettes represent the families, and the
// classic buds change stem length for the first two generations.
export function listenerMesh(model) {
  const steel = [178, 196, 230], shell = [228, 235, 242], dark = [44, 53, 68];
  const parts = [
    ellipsoid([0, 0.065, 0], [0.12, 0.15, 0.105], [110, 130, 166]),
    ellipsoid([0, 0.025, -0.099], [0.023, 0.036, 0.038], [122, 144, 180]),
    ellipsoid([0, -0.069, 0.002], [0.066, 0.06, 0.069], [78, 96, 127]),
  ];
  for (const side of [-1, 1]) {
    if (!model || /\bmax\b/i.test(model)) {
      parts.push(ellipsoid([side * 0.118, 0.026, 0.002], [0.034, 0.075, 0.064], dark, -side * 0.12));
      parts.push(ellipsoid([side * 0.143, 0.028, 0.002], [0.029, 0.066, 0.055], model ? steel : [119, 157, 221], -side * 0.12));
    } else {
      const pro = /\bpro\b/i.test(model);
      const pro3 = /\bPro 3\b/.test(model);
      const longStem = /AirPods [12]$/.test(model);
      const stemLength = longStem ? 0.063 : pro3 ? 0.038 : pro ? 0.043 : 0.037;
      parts.push(ellipsoid([side * 0.126, 0.041, -0.005], [0.036, 0.034, 0.033], shell));
      parts.push(ellipsoid([side * 0.144, 0.01, -0.008], [0.017, stemLength, 0.018], shell, -side * 0.20));
      parts.push(ellipsoid([side * 0.142, 0.045, -0.032], [0.014, 0.012, pro3 ? 0.022 : pro ? 0.018 : 0.007], pro ? steel : dark));
    }
  }
  return { faces: parts.flat(), band: !model || /\bmax\b/i.test(model) };
}

export function drawSpatialListener(layer, mesh, view) {
  const faces = [];
  for (const { vertices, color } of mesh.faces) {
    const polygon = vertices.map(vertex => projectSpatial(vertex, view));
    const [a, b, c] = polygon;
    const facing = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (facing <= 0.001) continue;
    const shade = Math.min(1.1, 0.60 + Math.sqrt(facing) * 0.08 + (ORIGIN.y - a.y) * 0.005);
    const fill = color.map(channel => Math.min(255, Math.max(0, Math.round(channel * shade)))).join(' ');
    const depth = polygon.reduce((sum, vertex) => sum + vertex.depth, 0) / 4;
    const points = polygon.map(vertex => `${vertex.x.toFixed(2)},${vertex.y.toFixed(2)}`).join(' ');
    faces.push({ depth, markup: `<polygon fill="rgb(${fill})" stroke="rgb(${fill})" stroke-width=".35" points="${points}"/>` });
  }
  if (mesh.band) {
    const band = Array.from({ length: 25 }, (_, index) => {
      const angle = index / 24 * Math.PI;
      return { x: Math.cos(angle) * 0.145, y: 0.045 + Math.sin(angle) * 0.193, z: 0.012 };
    });
    for (let index = 1; index < band.length; index += 1) {
      const depth = projectSpatial(band[index], view).depth;
      faces.push({ depth, markup: `<path class="spatial-headband" d="${spatialPath(band.slice(index - 1, index + 1), view)}"/>` });
    }
  }
  layer.innerHTML = faces.sort((a, b) => a.depth - b.depth).map(face => face.markup).join('');
}
