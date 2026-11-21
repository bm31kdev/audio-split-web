// Each vertex carries its position, smooth normal, RGB material and gloss.
const TAU = Math.PI * 2;
const ceramic = [0.87, 0.89, 0.92, 0.85];
const silicone = [0.80, 0.82, 0.85, 0.18];
const grille = [0.033, 0.042, 0.057, 0.15];
const metal = [0.68, 0.72, 0.77, 0.48];
const fabric = [0.71, 0.74, 0.77, 0.08];

function surface(vertices, rows, columns, sample, material) {
  const rings = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: columns + 1 }, (_, column) => sample(row / rows, column / columns)));
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const a = rings[row][col], b = rings[row + 1][col];
      const c = rings[row + 1][col + 1], d = rings[row][col + 1];
      for (const vertex of [a, b, c, a, c, d]) vertices.push(...vertex, ...material);
    }
  }
}

function ellipsoid(vertices, center, radii, material, { tilt = 0, stretch = 0, roundness = 1 } = {}) {
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  surface(vertices, 18, 30, (u, v) => {
    const latitude = (u - 0.5) * Math.PI;
    const angle = v * TAU;
    const sphere = [Math.cos(latitude) * Math.cos(angle), Math.sin(latitude), Math.cos(latitude) * Math.sin(angle)];
    const axes = sphere.map((value, index) => Math.sign(value) * Math.abs(value) ** roundness * radii[index]);
    const [x, y, z] = axes;
    const [nx, ny, nz] = sphere.map((value, index) => Math.sign(value) * Math.abs(value) ** (2 - roundness) / radii[index]);
    const extended = y + stretch * Math.sign(y);
    return [center[0] + x * cos - extended * sin, center[1] + x * sin + extended * cos, center[2] + z,
      nx * cos - ny * sin, nx * sin + ny * cos, nz];
  }, material);
}

function tip(vertices, center, side) {
  const [x, y, z] = center;
  surface(vertices, 16, 28, (u, v) => {
    const tube = u * TAU, ring = v * TAU;
    const outer = 0.154 + Math.cos(tube) * 0.060;
    return [x + side * Math.sin(tube) * 0.072, y + Math.cos(ring) * outer, z + Math.sin(ring) * outer,
      side * Math.sin(tube), Math.cos(ring) * Math.cos(tube), Math.sin(ring) * Math.cos(tube)];
  }, silicone);
  ellipsoid(vertices, [x - side * 0.042, y, z], [0.021, 0.116, 0.116], grille);
}

function makeEarbuds(vertices, pro, longStem) {
  for (const side of [-1, 1]) {
    const stagger = side * 0.045;
    const bodyX = side * 0.55;
    const bodyY = 0.24 + stagger;
    const stemX = side * 0.60;
    const tilt = side * 0.15;
    ellipsoid(vertices, [bodyX, bodyY, 0.025], [0.32, 0.26, 0.255], ceramic, { tilt: -side * 0.36, roundness: 0.86 });
    ellipsoid(vertices, [stemX, -0.22 + stagger, -0.045], [0.113, 0.19, 0.124], ceramic, { tilt, stretch: longStem ? 0.25 : 0.15, roundness: 0.82 });
    ellipsoid(vertices, [stemX - side * 0.04, (longStem ? -0.61 : -0.51) + stagger, -0.045], [0.087, 0.063, 0.098], ceramic, { tilt });
    ellipsoid(vertices, [stemX - side * 0.045, (longStem ? -0.665 : -0.565) + stagger, -0.043], [0.060, 0.017, 0.067], metal, { tilt });
    ellipsoid(vertices, [bodyX + side * 0.06, bodyY + 0.079, 0.243], [0.129, 0.053, 0.019], grille, { tilt: side * 0.31, roundness: 0.73 });
    ellipsoid(vertices, [bodyX - side * 0.043, bodyY - 0.071, -0.211], [0.077, 0.046, 0.015], grille, { tilt: -side * 0.37 });
    if (pro) {
      const center = [side * 0.86, bodyY - 0.035, 0.095];
      ellipsoid(vertices, [side * 0.76, center[1], center[2]], [0.13, 0.213, 0.207], silicone);
      tip(vertices, center, side);
    } else {
      ellipsoid(vertices, [side * 0.74, bodyY - 0.039, 0.055], [0.14, 0.174, 0.165], ceramic, { tilt: -tilt });
      ellipsoid(vertices, [side * 0.855, bodyY - 0.041, 0.074], [0.022, 0.111, 0.098], grille, { roundness: 0.75 });
    }
  }
}

function makeHeadphones(vertices) {
  surface(vertices, 36, 20, (u, v) => {
    const arc = 0.17 + u * (Math.PI - 0.34), angle = v * TAU;
    const radius = 0.64 + Math.cos(angle) * 0.047;
    return [Math.cos(arc) * radius, -0.23 + Math.sin(arc) * (radius + 0.35), 0.12 + Math.sin(angle) * 0.132,
      Math.cos(arc) * Math.cos(angle), Math.sin(arc) * Math.cos(angle), Math.sin(angle)];
  }, fabric);
  for (const side of [-1, 1]) {
    ellipsoid(vertices, [side * 0.628, 0.019, 0.11], [0.064, 0.263, 0.067], metal, { tilt: side * 0.11 });
    ellipsoid(vertices, [side * 0.651, -0.342, 0.075], [0.167, 0.31, 0.25], metal, { tilt: -side * 0.13, roundness: 0.76 });
    ellipsoid(vertices, [side * 0.497, -0.349, 0.073], [0.12, 0.287, 0.228], fabric, { tilt: -side * 0.13, roundness: 0.76 });
    ellipsoid(vertices, [side * 0.402, -0.349, 0.073], [0.029, 0.175, 0.127], grille, { tilt: -side * 0.13, roundness: 0.76 });
  }
  ellipsoid(vertices, [0.704, -0.056, 0.174], [0.055, 0.031, 0.055], metal);
}

export function productGeometry(model) {
  const vertices = [];
  if (/\bmax\b/i.test(model)) makeHeadphones(vertices);
  else makeEarbuds(vertices, /\bpro\b/i.test(model), /^AirPods [12]$/i.test(model));
  return new Float32Array(vertices);
}
