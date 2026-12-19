// The Amber Vale itself: a seeded heightfield with a river, a lake, one grass-
// strip airfield flattened into the valley floor, and golden-hour colouring.
// World axes: x east, z south, y up, all in metres. Heading 0 is north (-z).

import { clamp, lerp, smoothstep, fbm, valueNoise, mixColor, distToSegment } from './util.js';

export const FIELD_ELEVATION = 12; // runway surface height, metres
export const RUNWAY = {
  centerX: 0,
  centerZ: 0,
  halfLength: 460, // strip runs z = -460 .. +460
  halfWidth: 23,
  heading: 0, // north
};
export const WATER_LEVEL = 7.5;

// The river meanders down the west side of the valley.
export function riverCenterX(z) {
  return -720 + 300 * Math.sin(z * 0.00042) + 130 * Math.sin(z * 0.00135 + 2.1);
}

// Lake basin south-east of the field.
const LAKE = { x: 1050, z: 1550, radius: 620 };

// Raw height before the airfield and village flattening masks are applied.
function wildHeight(x, z) {
  const broad = fbm(x, z, 1500, 4, 11); // rolling valley floor
  const detail = fbm(x, z, 380, 4, 23); // knolls and gullies
  const ridgeNoise = fbm(x, z, 2100, 3, 37);
  // Hills climb away from the valley axis and toward the far north/south ends.
  const sideRise = Math.pow(clamp(Math.abs(x) / 2400, 0, 1.6), 1.7) * 520;
  // The valley floor runs out to the south so final approach stays clear.
  const corridor = clamp(Math.abs(x) / 950, 0.12, 1);
  const endRise = Math.pow(clamp(Math.abs(z) / 3400, 0, 1.4), 2.0) * 300 * (z > 0 ? corridor : 1);
  let h = 16 + broad * 46 + detail * 34 + (sideRise + endRise) * (0.45 + ridgeNoise * 0.95);

  // Carve the river channel down to the water.
  const riverDist = Math.abs(x - riverCenterX(z));
  const riverMask = 1 - smoothstep(55, 300, riverDist);
  h = lerp(h, 4.5 + detail * 3, riverMask * 0.92);

  // Scoop the lake basin.
  const lakeDist = Math.hypot(x - LAKE.x, z - LAKE.z);
  const lakeMask = 1 - smoothstep(LAKE.radius * 0.45, LAKE.radius, lakeDist);
  h = lerp(h, 3.5 + detail * 2.5, lakeMask * 0.94);
  return h;
}

// Flattened pads: the airfield strip and the two villages sit on gentle ground.
const PADS = [
  { x: 430, z: 300, radius: 240, height: 26 }, // Bramblewick village
  { x: -540, z: -980, radius: 200, height: 34 }, // Upper Ford hamlet
  { x: 150, z: 560, radius: 170, height: 16 }, // hangars and apron
];

export function terrainHeight(x, z) {
  let h = wildHeight(x, z);
  for (const pad of PADS) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    const m = 1 - smoothstep(pad.radius * 0.55, pad.radius, d);
    if (m > 0) h = lerp(h, pad.height + (h - pad.height) * 0.12, m);
  }
  // The strip and its shoulders are billiard-flat at field elevation.
  const stripDist = distToSegment(x, z, 0, -RUNWAY.halfLength, 0, RUNWAY.halfLength);
  const stripMask = 1 - smoothstep(70, 330, stripDist);
  if (stripMask > 0) h = lerp(h, FIELD_ELEVATION, stripMask);
  // Approach corridor south of the threshold: gentle meadows, no surprises.
  if (z > 380 && Math.abs(x) < 340) {
    const target = lerp(15, 58, clamp((z - 460) / 2100, 0, 1));
    const mask = (1 - smoothstep(130, 340, Math.abs(x))) * smoothstep(380, 760, z);
    h = lerp(h, target + (h - target) * 0.18, mask);
  }
  return h;
}

// True when (x,z) is over the paved strip itself (for touchdown grading).
export function overRunway(x, z) {
  return Math.abs(x - RUNWAY.centerX) <= RUNWAY.halfWidth &&
    Math.abs(z - RUNWAY.centerZ) <= RUNWAY.halfLength;
}

// --- Colour -----------------------------------------------------------------
// One warm palette for the whole valley so terrain, sky and haze agree.
export const PALETTE = {
  skyTop: [38, 66, 118],
  skyMid: [110, 152, 196],
  horizon: [247, 199, 120],
  sunGlow: [255, 214, 150],
  haze: [240, 196, 138],
  water: [72, 140, 170],
  waterGlint: [250, 205, 140],
  sand: [216, 188, 132],
  meadow: [146, 168, 82],
  dryGrass: [190, 172, 96],
  pasture: [104, 152, 74],
  forest: [58, 102, 56],
  rock: [138, 120, 102],
  snow: [246, 238, 226],
};

// Sun low in the west-northwest: long shadows, lit west faces.
export const SUN_DIR = (() => {
  const v = [-0.72, 0.34, -0.38];
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
})();

// Base (unlit) colour of a patch of ground from its height, slope and moisture.
export function groundColor(x, z, h, slope) {
  if (h < WATER_LEVEL + 0.4) {
    // Water with a warm sun path where the surface would catch the light.
    const glint = valueNoise(x, z, 90, 71);
    return mixColor(PALETTE.water, PALETTE.waterGlint, smoothstep(0.55, 0.95, glint) * 0.6);
  }
  const moisture = fbm(x, z, 700, 3, 53);
  let c = mixColor(PALETTE.dryGrass, PALETTE.meadow, smoothstep(0.3, 0.7, moisture));
  c = mixColor(c, PALETTE.pasture, smoothstep(60, 26, h) * 0.55);
  // Forest takes the mid slopes where it is damp enough.
  const forestMask = smoothstep(0.42, 0.68, moisture) * smoothstep(300, 190, h) * smoothstep(0.75, 0.35, slope);
  c = mixColor(c, PALETTE.forest, forestMask * 0.85);
  // Field patchwork near the valley floor: hedged rectangles of two greens.
  if (h < 70 && slope < 0.22) {
    const field = valueNoise(Math.floor(x / 190) * 190, Math.floor(z / 190) * 190, 1, 97);
    c = mixColor(c, field > 0.5 ? [168, 178, 92] : [118, 158, 80], 0.38);
  }
  c = mixColor(c, PALETTE.sand, smoothstep(WATER_LEVEL + 5, WATER_LEVEL + 0.8, h));
  c = mixColor(c, PALETTE.rock, smoothstep(0.55, 0.95, slope));
  c = mixColor(c, PALETTE.rock, smoothstep(300, 430, h) * 0.6);
  c = mixColor(c, PALETTE.snow, smoothstep(430, 540, h));
  return c;
}

// Lit colour: diffuse from the sun plus a warm ambient bounce.
export function shadeColor(base, normalX, normalY, normalZ) {
  const diffuse = Math.max(0, normalX * SUN_DIR[0] + normalY * SUN_DIR[1] + normalZ * SUN_DIR[2]);
  const light = 0.52 + 0.62 * diffuse;
  return [
    clamp(base[0] * light + 14 * diffuse, 0, 255),
    clamp(base[1] * light + 7 * diffuse, 0, 255),
    clamp(base[2] * light, 0, 255),
  ];
}

// Warm distance haze: far ground melts into the horizon colour.
export function applyHaze(color, depth) {
  const f = clamp(1 - Math.exp(-depth / 1650), 0, 0.93);
  return mixColor(color, PALETTE.haze, f);
}
