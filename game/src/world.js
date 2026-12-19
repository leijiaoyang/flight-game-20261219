// Scenery that stands on the terrain: villages, hangars, trees, clouds and the
// windsock. Everything is placed once from a seed, so the vale is the same
// every sortie and the minimap can draw it faithfully.

import { makeRng, clamp, fbm } from './util.js';
import { terrainHeight, riverCenterX, WATER_LEVEL } from './terrain.js';

const rng = makeRng(20261219);

// A house: footprint, wall height, roof colour, facing. Rendered as a shaded
// box with a pitched roof by render.js.
function makeHouse(x, z, scale = 1) {
  const wallTones = [[232, 220, 196], [222, 198, 168], [238, 228, 210], [214, 186, 158]];
  const roofTones = [[166, 74, 54], [146, 66, 52], [120, 84, 66], [176, 92, 60]];
  return {
    kind: 'house',
    x, z,
    y: terrainHeight(x, z),
    w: (9 + rng() * 6) * scale,
    d: (11 + rng() * 7) * scale,
    h: (5 + rng() * 3) * scale,
    roofH: (3 + rng() * 2) * scale,
    facing: rng() * Math.PI,
    wall: wallTones[(rng() * wallTones.length) | 0],
    roof: roofTones[(rng() * roofTones.length) | 0],
    lit: rng() > 0.45, // a warm window or two for the evening
  };
}

function scatterVillage(cx, cz, count, spread) {
  const houses = [];
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * spread;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r * 0.8;
    if (Math.abs(x) < 90 && Math.abs(z) < 560) continue; // keep the strip clear
    houses.push(makeHouse(x, z));
  }
  // A church with a spire anchors each village skyline.
  houses.push({
    kind: 'church', x: cx + 18, z: cz - 24, y: terrainHeight(cx + 18, cz - 24),
    w: 12, d: 26, h: 9, roofH: 6, facing: 0.2,
    wall: [226, 214, 192], roof: [96, 104, 118], lit: true,
  });
  return houses;
}

// Trees: pines on the slopes, round oaks on the valley floor. Stored as
// billboards; only their position, size and tone matter.
function scatterTrees(count) {
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const x = (rng() * 2 - 1) * 2600;
    const z = (rng() * 2 - 1) * 3200;
    const h = terrainHeight(x, z);
    if (h < WATER_LEVEL + 2 || h > 330) continue;
    if (Math.abs(x) < 110 && z > -600 && z < 2450) continue; // strip + approach clearway
    if (Math.abs(x - riverCenterX(z)) < 60) continue; // riverbanks stay open
    const slope = Math.abs(terrainHeight(x + 24, z) - h) + Math.abs(terrainHeight(x, z + 24) - h);
    if (slope > 26) continue;
    const forest = fbm(x, z, 700, 3, 53);
    if (forest < 0.34 && rng() > 0.16) continue; // clump into woods
    const pine = h > 120 || rng() > 0.55;
    trees.push({
      kind: 'tree', x, z, y: h, pine,
      size: pine ? 13 + rng() * 9 : 9 + rng() * 6,
      tone: 0.82 + rng() * 0.4,
      sway: rng() * Math.PI * 2,
    });
  }
  return trees;
}

// Hangars and the clubhouse beside the apron, east of the strip.
function airfieldBuildings() {
  const buildings = [];
  const hangarAt = (x, z, facing) => ({
    kind: 'hangar', x, z, y: terrainHeight(x, z),
    w: 30, d: 24, h: 10, roofH: 5, facing,
    wall: [150, 142, 128], roof: [104, 96, 88], lit: false,
  });
  buildings.push(hangarAt(150, 470, Math.PI / 2));
  buildings.push(hangarAt(155, 545, Math.PI / 2));
  buildings.push(hangarAt(148, 625, Math.PI / 2));
  buildings.push({
    kind: 'house', x: 132, z: 395, y: terrainHeight(132, 395),
    w: 16, d: 12, h: 6.5, roofH: 4, facing: Math.PI / 2,
    wall: [240, 230, 206], roof: [166, 74, 54], lit: true,
  }); // the clubhouse, kettle always on
  // Parked mail sacks and crates on the apron.
  for (let i = 0; i < 7; i++) {
    const x = 96 + rng() * 26;
    const z = 420 + rng() * 160;
    buildings.push({
      kind: 'crate', x, z, y: terrainHeight(x, z),
      w: 2.4, d: 2.4, h: 2.0, roofH: 0, facing: rng() * Math.PI,
      wall: [168, 128, 84], roof: [146, 108, 68], lit: false,
    });
  }
  return buildings;
}

// Clouds drift slowly east on the evening breeze; each is a cluster of puffs.
function makeClouds(count) {
  const clouds = [];
  for (let i = 0; i < count; i++) {
    const puffs = [];
    const n = 5 + ((rng() * 5) | 0);
    for (let j = 0; j < n; j++) {
      puffs.push({
        dx: (j - n / 2) * (26 + rng() * 22),
        dy: (rng() - 0.5) * 16,
        r: 30 + rng() * 42,
      });
    }
    clouds.push({
      x: (rng() * 2 - 1) * 3400,
      y: 620 + rng() * 420,
      z: (rng() * 2 - 1) * 3800,
      puffs,
      shade: 0.86 + rng() * 0.2,
    });
  }
  return clouds;
}

export const WORLD = {
  buildings: [
    ...scatterVillage(430, 300, 46, 210), // Bramblewick
    ...scatterVillage(-540, -980, 30, 170), // Upper Ford
    ...airfieldBuildings(),
  ],
  trees: scatterTrees(1500),
  clouds: makeClouds(42),
  windsock: { x: 62, z: -330, y: terrainHeight(62, -330) },
  beacon: { x: 120, z: 360, y: terrainHeight(120, 360) }, // rotating airfield beacon
};

// Nearest scenery height at a point, for tree-strike and rooftop checks.
export function obstacleHeightAt(x, z) {
  let top = -Infinity;
  for (const b of WORLD.buildings) {
    if (Math.abs(b.x - x) < b.w && Math.abs(b.z - z) < b.d) {
      top = Math.max(top, b.y + b.h + b.roofH);
    }
  }
  return top;
}

export const clampWorld = (v) => clamp(v, -4200, 4200);
