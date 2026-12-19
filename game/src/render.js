// The 3D view, hand-rolled on Canvas 2D: a perspective camera, golden-hour
// sky with ridge silhouettes, a painter-sorted heightfield, the runway with
// its markings and lights, villages, woods, clouds, rings and drop zones.

import { clamp, lerp, smoothstep, wrapAngle, hash2, fbm, cssColor, mixColor } from './util.js';
import {
  terrainHeight, groundColor, shadeColor, applyHaze, PALETTE, SUN_DIR,
  RUNWAY, FIELD_ELEVATION, WATER_LEVEL,
} from './terrain.js';
import { WORLD } from './world.js';
import { RING_RADIUS } from './missions.js';

// --- Camera -----------------------------------------------------------------
// Chase view sits behind and above the plane and takes a little over half
// the bank, so the horizon tilts but the plane still visibly rolls.
// Cockpit view is rigid with the airframe. Scenic view is for the title.
export function makeCamera(plane, mode, w, h, t) {
  const focal = h * 0.98 * (mode === 'chase' ? 1 - clamp(plane.speed / 900, 0, 0.07) : 1);
  let pos;
  let heading;
  let pitch;
  let roll;
  if (mode === 'cockpit') {
    pos = {
      x: plane.x + Math.sin(plane.heading) * 1.4,
      y: plane.y + 1.05,
      z: plane.z - Math.cos(plane.heading) * 1.4,
    };
    heading = plane.heading;
    pitch = plane.pitch * 0.92;
    roll = plane.roll;
  } else if (mode === 'scenic') {
    const a = -0.68 + Math.sin(t * 0.021) * 0.07;
    pos = { x: 880, y: 480, z: 1380 };
    heading = a;
    pitch = -0.15;
    roll = Math.sin(t * 0.017) * 0.012;
  } else {
    const back = 27;
    const up = 8.2;
    pos = {
      x: plane.x - Math.sin(plane.heading) * back,
      y: plane.y + up - Math.sin(plane.pitch) * back * 0.55,
      z: plane.z + Math.cos(plane.heading) * back,
    };
    heading = plane.heading;
    pitch = plane.pitch * 0.72 - 0.055;
    roll = plane.roll * 0.55;
  }
  // Camera basis: forward from heading/pitch, then roll around forward.
  const fwd = [
    Math.sin(heading) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(heading) * Math.cos(pitch),
  ];
  let right = [Math.cos(heading), 0, Math.sin(heading)];
  let upv = cross(right, fwd);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const rightRolled = add(scale(right, cr), scale(upv, sr));
  const upRolled = add(scale(upv, cr), scale(right, -sr));
  right = rightRolled;
  upv = upRolled;
  return { pos, fwd, right, up: upv, focal, heading, pitch, roll, w, h };
}

const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Project a world point; returns {x, y, depth} in screen pixels or null
// when the point is behind the near plane.
export function project(cam, x, y, z) {
  const rx = x - cam.pos.x;
  const ry = y - cam.pos.y;
  const rz = z - cam.pos.z;
  const depth = rx * cam.fwd[0] + ry * cam.fwd[1] + rz * cam.fwd[2];
  if (depth < 1.2) return null;
  const cx = rx * cam.right[0] + ry * cam.right[1] + rz * cam.right[2];
  const cy = rx * cam.up[0] + ry * cam.up[1] + rz * cam.up[2];
  return {
    x: cam.w / 2 + (cx / depth) * cam.focal,
    y: cam.h / 2 - (cy / depth) * cam.focal,
    depth,
  };
}

// --- Sky --------------------------------------------------------------------
export function drawSky(ctx, cam, t) {
  const { w, h } = cam;
  // Haze everywhere first: any gap past the heightfield melts into it.
  ctx.fillStyle = cssColor(PALETTE.haze);
  ctx.fillRect(0, 0, w, h);
  const horizonY = h / 2 + Math.tan(cam.pitch) * cam.focal;
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-cam.roll);
  ctx.translate(-w / 2, -h / 2);

  const sky = ctx.createLinearGradient(0, -h * 0.4, 0, horizonY + 40);
  sky.addColorStop(0, cssColor(PALETTE.skyTop));
  sky.addColorStop(0.45, cssColor(PALETTE.skyMid));
  sky.addColorStop(0.82, cssColor([238, 190, 128]));
  sky.addColorStop(1, cssColor(PALETTE.horizon));
  ctx.fillStyle = sky;
  ctx.fillRect(-w * 0.4, -h * 0.6, w * 1.8, horizonY + h * 0.6 + 60);

  // Sun disc and glow, placed by projecting the sun direction.
  const sunPoint = project(cam, cam.pos.x + SUN_DIR[0] * 8000, cam.pos.y + SUN_DIR[1] * 8000, cam.pos.z + SUN_DIR[2] * 8000);
  if (sunPoint) {
    // Undo the roll transform for the sun so it sits where the light is.
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(cam.roll);
    ctx.translate(-w / 2, -h / 2);
    const glow = ctx.createRadialGradient(sunPoint.x, sunPoint.y, 4, sunPoint.x, sunPoint.y, h * 0.55);
    glow.addColorStop(0, 'rgba(255,226,170,0.95)');
    glow.addColorStop(0.12, 'rgba(255,205,140,0.55)');
    glow.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunPoint.x - h * 0.55, sunPoint.y - h * 0.55, h * 1.1, h * 1.1);
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(sunPoint.x, sunPoint.y, h * 0.032, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Two hazy ridge lines on the horizon hide the edge of the heightfield.
  drawRidgeLine(ctx, cam, horizonY, 0.075, 3.1, [182, 146, 142], 0.42);
  drawRidgeLine(ctx, cam, horizonY, 0.045, 7.7, [158, 128, 128], 0.48);

  // Warm haze band where land meets sky.
  const haze = ctx.createLinearGradient(0, horizonY - h * 0.09, 0, horizonY + h * 0.16);
  haze.addColorStop(0, 'rgba(244,198,138,0)');
  haze.addColorStop(0.55, 'rgba(244,198,138,0.5)');
  haze.addColorStop(1, 'rgba(240,196,138,0.92)');
  ctx.fillStyle = haze;
  ctx.fillRect(-w * 0.4, horizonY - h * 0.09, w * 1.8, h * 0.25);
  ctx.restore();
  void t;
}

function drawRidgeLine(ctx, cam, horizonY, heightScale, seed, color, alpha) {
  const { w, h } = cam;
  ctx.fillStyle = cssColor(color, alpha);
  ctx.beginPath();
  ctx.moveTo(-w * 0.4, horizonY + h * 0.2);
  for (let sx = -w * 0.4; sx <= w * 1.4; sx += 26) {
    const azimuth = cam.heading + Math.atan((sx - w / 2) / cam.focal);
    const ridge = fbm(Math.cos(azimuth) * 3 + seed, Math.sin(azimuth) * 3, 0.62, 3, seed * 10);
    const y = horizonY - ridge * h * heightScale * 2.4 + h * 0.012;
    ctx.lineTo(sx, y);
  }
  ctx.lineTo(w * 1.4, horizonY + h * 0.2);
  ctx.closePath();
  ctx.fill();
}

// --- Terrain ----------------------------------------------------------------
const CELL = 54;
const RADIUS = 36; // cells each way: about 1.8 km of ground
const heightCache = new Map();

function cachedHeight(gx, gz) {
  const key = gx * 100003 + gz;
  let v = heightCache.get(key);
  if (v === undefined) {
    v = terrainHeight(gx * CELL, gz * CELL);
    if (heightCache.size > 60000) heightCache.clear();
    heightCache.set(key, v);
  }
  return v;
}

export function drawTerrain(ctx, cam) {
  const cgx = Math.round(cam.pos.x / CELL);
  const cgz = Math.round(cam.pos.z / CELL);
  const nodes = new Map();
  const nodeAt = (gx, gz) => {
    const key = gx * 100003 + gz;
    let n = nodes.get(key);
    if (!n) {
      const x = gx * CELL;
      const z = gz * CELL;
      const y = Math.max(cachedHeight(gx, gz), WATER_LEVEL - 0.6);
      // Camera-space coordinates, so quads can be clipped at the near plane
      // instead of exploding across the screen when a corner passes the lens.
      const rx = x - cam.pos.x;
      const ry = y - cam.pos.y;
      const rz = z - cam.pos.z;
      n = {
        x, y, z,
        cx: rx * cam.right[0] + ry * cam.right[1] + rz * cam.right[2],
        cy: rx * cam.up[0] + ry * cam.up[1] + rz * cam.up[2],
        cz: rx * cam.fwd[0] + ry * cam.fwd[1] + rz * cam.fwd[2],
      };
      nodes.set(key, n);
    }
    return n;
  };

  const quads = [];
  for (let gz = cgz - RADIUS; gz < cgz + RADIUS; gz++) {
    for (let gx = cgx - RADIUS; gx < cgx + RADIUS; gx++) {
      const a = nodeAt(gx, gz);
      const b = nodeAt(gx + 1, gz);
      const c = nodeAt(gx + 1, gz + 1);
      const d = nodeAt(gx, gz + 1);
      if (a.cz < NEAR && b.cz < NEAR && c.cz < NEAR && d.cz < NEAR) continue;
      const depth = Math.max(a.cz, b.cz, c.cz, d.cz);
      quads.push({ a, b, c, d, gx, gz, depth });
    }
  }
  quads.sort((p, q) => q.depth - p.depth);

  for (const quad of quads) {
    const { a, b, c, d } = quad;
    const polygon = clipNearPlane([a, b, c, d]);
    if (polygon.length < 3) continue;
    const cx = (a.x + c.x) / 2;
    const cz = (a.z + c.z) / 2;
    const ch = (a.y + b.y + c.y + d.y) / 4;
    // Normal from the diagonals; slope from its tilt.
    const d1 = [c.x - a.x, c.y - a.y, c.z - a.z];
    const d2 = [d.x - b.x, d.y - b.y, d.z - b.z];
    let n = cross(d2, d1);
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
    const slope = 1 - n[1];
    let color = groundColor(cx, cz, ch, slope * 1.9);
    // Water keeps its sky reflection; only land takes slope shading.
    if (ch >= WATER_LEVEL + 0.4) color = shadeColor(color, n[0], n[1], n[2]);
    // Per-quad tint breaks up the grid like real field texture.
    const tint = 0.94 + hash2(quad.gx, quad.gz, 3) * 0.12;
    color = [color[0] * tint, color[1] * tint, color[2] * tint];
    color = applyHaze(color, quad.depth);
    ctx.fillStyle = cssColor(color);
    ctx.beginPath();
    polygon.forEach((p, i) => {
      const sx = cam.w / 2 + (p.cx / p.cz) * cam.focal;
      const sy = cam.h / 2 - (p.cy / p.cz) * cam.focal;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fill();
    // Hairline stroke in the same colour hides seams between quads.
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

const NEAR = 3;

// Sutherland-Hodgman clip of a camera-space polygon against cz >= NEAR.
function clipNearPlane(points) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const cur = points[i];
    const prev = points[(i + points.length - 1) % points.length];
    const curIn = cur.cz >= NEAR;
    const prevIn = prev.cz >= NEAR;
    if (curIn !== prevIn) {
      const t = (NEAR - prev.cz) / (cur.cz - prev.cz);
      out.push({
        cx: prev.cx + (cur.cx - prev.cx) * t,
        cy: prev.cy + (cur.cy - prev.cy) * t,
        cz: NEAR,
      });
    }
    if (curIn) out.push(cur);
  }
  return out;
}

// --- Runway -----------------------------------------------------------------
function groundQuad(ctx, cam, corners, y, fill) {
  const pts = corners.map(([x, z]) => project(cam, x, y, z));
  if (pts.some((p) => !p)) return null;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
  return pts;
}

export function drawRunway(ctx, cam, plane, t) {
  const y = FIELD_ELEVATION + 0.35;
  const hw = RUNWAY.halfWidth;
  const hl = RUNWAY.halfLength;
  // Apron and taxiway east of the strip.
  groundQuad(ctx, cam, [[hw, 380], [170, 380], [170, 680], [hw, 680]], y - 0.05, '#5c5a52');
  groundQuad(ctx, cam, [[hw, 500], [120, 500], [120, 545], [hw, 545]], y - 0.02, '#55534c');
  // The strip itself, warm asphalt.
  const strip = groundQuad(ctx, cam, [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]], y, '#43464d');
  if (!strip) return;
  // Mown shoulders.
  groundQuad(ctx, cam, [[-hw - 9, -hl - 14], [-hw, -hl - 14], [-hw, hl + 14], [-hw - 9, hl + 14]], y - 0.08, '#7d9a4e');
  groundQuad(ctx, cam, [[hw, -hl - 14], [hw + 9, -hl - 14], [hw + 9, hl + 14], [hw, hl + 14]], y - 0.08, '#7d9a4e');

  const paint = 'rgba(245,242,230,0.92)';
  // Edge lines.
  groundQuad(ctx, cam, [[-hw + 1.2, -hl], [-hw + 2.4, -hl], [-hw + 2.4, hl], [-hw + 1.2, hl]], y + 0.06, paint);
  groundQuad(ctx, cam, [[hw - 2.4, -hl], [hw - 1.2, -hl], [hw - 1.2, hl], [hw - 2.4, hl]], y + 0.06, paint);
  // Centreline dashes.
  for (let z = -hl + 30; z < hl - 40; z += 62) {
    groundQuad(ctx, cam, [[-0.9, z], [0.9, z], [0.9, z + 30], [-0.9, z + 30]], y + 0.06, paint);
  }
  // Threshold piano keys at both ends.
  for (const endZ of [-hl, hl]) {
    const dir = endZ < 0 ? 1 : -1;
    for (let i = 0; i < 6; i++) {
      const x = -hw + 4 + i * ((hw * 2 - 8) / 6);
      groundQuad(ctx, cam, [
        [x, endZ + dir * 6], [x + 3.4, endZ + dir * 6],
        [x + 3.4, endZ + dir * 42], [x, endZ + dir * 42],
      ], y + 0.06, paint);
    }
    // Runway numbers, laid flat and foreshortened by the projection.
    const near = project(cam, 0, y + 0.1, endZ + dir * 86);
    const far = project(cam, 0, y + 0.1, endZ + dir * 52);
    if (near && far) {
      const size = clamp(Math.abs(near.y - far.y) * 0.92, 4, 90);
      ctx.save();
      ctx.translate(near.x, near.y);
      ctx.rotate(Math.atan2(far.y - near.y, far.x - near.x) + Math.PI / 2);
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = paint;
      ctx.fillText(endZ > 0 ? '36' : '18', 0, size * 0.34);
      ctx.restore();
    }
  }
  // Touchdown zone bars.
  for (const z of [-hl + 150, -hl + 215, hl - 150, hl - 215]) {
    groundQuad(ctx, cam, [[-13, z], [-6, z], [-6, z + 26], [-13, z + 26]], y + 0.06, paint);
    groundQuad(ctx, cam, [[6, z], [13, z], [13, z + 26], [6, z + 26]], y + 0.06, paint);
  }
  // Edge lights, amber in the dusk.
  for (let z = -hl; z <= hl; z += 76) {
    for (const x of [-hw - 3.5, hw + 3.5]) {
      const p = project(cam, x, y + 0.8, z);
      if (!p || p.depth > 2400) continue;
      const r = clamp(320 / p.depth, 1.2, 5);
      ctx.fillStyle = 'rgba(255,190,90,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd9a0';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawPapiLights(ctx, cam, plane);
  drawWindsock(ctx, cam, t);
  drawBeacon(ctx, cam, t);
}

// Four glidepath lights beside the north threshold: two white, two red is
// the sweet spot; all white means high, all red means the hedge is near.
function drawPapiLights(ctx, cam, plane) {
  const thresholdZ = RUNWAY.halfLength - 60;
  const dist = Math.max(plane.z - thresholdZ, 40);
  const glide = Math.atan2(plane.y - FIELD_ELEVATION, dist) / (Math.PI / 180);
  const whites = glide > 3.4 ? 4 : glide > 3.0 ? 3 : glide > 2.6 ? 2 : glide > 2.2 ? 1 : 0;
  for (let i = 0; i < 4; i++) {
    const p = project(cam, -RUNWAY.halfWidth - 12 - i * 5, FIELD_ELEVATION + 1.2, thresholdZ);
    if (!p || p.depth > 2600) continue;
    const r = clamp(460 / p.depth, 1.8, 7);
    ctx.fillStyle = i < whites ? 'rgba(255,250,235,0.4)' : 'rgba(255,70,50,0.4)';
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = i < whites ? '#fffbe9' : '#ff5040';
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawWindsock(ctx, cam, t) {
  const { x, z, y } = WORLD.windsock;
  const base = project(cam, x, y, z);
  const top = project(cam, x, y + 9, z);
  if (!base || !top || base.depth > 1600) return;
  ctx.strokeStyle = '#e8e2d4';
  ctx.lineWidth = Math.max(1, 90 / base.depth);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  // The sock streams downwind (east) and flutters.
  const flutter = Math.sin(t * 6.3) * 0.14;
  const tip = project(cam, x + 6.5, y + 8.1 + flutter, z + 1.6);
  if (!tip) return;
  for (let i = 0; i < 4; i++) {
    const a = { x: lerp(top.x, tip.x, i / 4), y: lerp(top.y, tip.y, i / 4) };
    const b = { x: lerp(top.x, tip.x, (i + 1) / 4), y: lerp(top.y, tip.y, (i + 1) / 4) };
    const wdt = (1 - i / 5) * clamp(150 / base.depth, 1.5, 7);
    ctx.strokeStyle = i % 2 ? '#f2ede0' : '#e8641e';
    ctx.lineWidth = wdt;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}

function drawBeacon(ctx, cam, t) {
  const { x, z, y } = WORLD.beacon;
  const base = project(cam, x, y, z);
  const top = project(cam, x, y + 17, z);
  if (!base || !top || base.depth > 2600) return;
  ctx.strokeStyle = '#4a4d52';
  ctx.lineWidth = Math.max(1.2, 130 / base.depth);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const sweep = Math.sin(t * 1.5);
  const beamLen = clamp(9000 / base.depth, 26, 190);
  for (const dir of [1, -1]) {
    const grad = ctx.createLinearGradient(top.x, top.y, top.x + dir * sweep * beamLen, top.y - beamLen * 0.14);
    grad.addColorStop(0, dir > 0 ? 'rgba(160,255,190,0.5)' : 'rgba(255,240,200,0.5)');
    grad.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + dir * sweep * beamLen, top.y - beamLen * 0.2);
    ctx.lineTo(top.x + dir * sweep * beamLen, top.y + beamLen * 0.02);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#eaffea';
  ctx.beginPath(); ctx.arc(top.x, top.y, clamp(170 / base.depth, 1.6, 5), 0, Math.PI * 2); ctx.fill();
}

// --- Buildings and trees ----------------------------------------------------
export function drawScenery(ctx, cam, t) {
  const items = [];
  for (const b of WORLD.buildings) {
    const dx = b.x - cam.pos.x;
    const dz = b.z - cam.pos.z;
    const dist2 = dx * dx + dz * dz;
    if (dist2 < 2300 * 2300) items.push({ obj: b, dist: Math.sqrt(dist2) });
  }
  for (const tree of WORLD.trees) {
    const dx = tree.x - cam.pos.x;
    const dz = tree.z - cam.pos.z;
    const dist2 = dx * dx + dz * dz;
    if (dist2 < 1750 * 1750) items.push({ obj: tree, dist: Math.sqrt(dist2) });
  }
  items.sort((a, b) => b.dist - a.dist);
  for (const { obj, dist } of items) {
    if (obj.kind === 'tree') drawTree(ctx, cam, obj, dist, t);
    else drawBuilding(ctx, cam, obj, dist);
  }
}

function drawTree(ctx, cam, tree, dist, t) {
  const base = project(cam, tree.x, tree.y, tree.z);
  if (!base) return;
  const px = (tree.size / base.depth) * cam.focal;
  if (px < 2.2) return;
  const sway = Math.sin(t * 1.4 + tree.sway) * px * 0.012;
  const hazeF = clamp(1 - Math.exp(-dist / 1650), 0, 0.9);
  const trunk = cssColor(mixColor([92, 66, 44], PALETTE.haze, hazeF));
  ctx.strokeStyle = trunk;
  ctx.lineWidth = Math.max(1, px * 0.07);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(base.x + sway, base.y - px * 0.34);
  ctx.stroke();
  if (tree.pine) {
    const dark = mixColor([38, 78, 46], PALETTE.haze, hazeF);
    const lit = mixColor([74, 118, 62], PALETTE.haze, hazeF);
    for (let i = 0; i < 3; i++) {
      const wdt = px * (0.52 - i * 0.13) * tree.tone;
      const yBase = base.y - px * (0.24 + i * 0.24);
      const yTop = base.y - px * (0.62 + i * 0.24);
      const cx = base.x + sway * (1 + i * 0.4);
      ctx.fillStyle = cssColor(dark);
      ctx.beginPath();
      ctx.moveTo(cx - wdt / 2, yBase);
      ctx.lineTo(cx, yTop);
      ctx.lineTo(cx + wdt / 2, yBase);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cssColor(lit, 0.75); // sunlit west flank
      ctx.beginPath();
      ctx.moveTo(cx - wdt / 2, yBase);
      ctx.lineTo(cx, yTop);
      ctx.lineTo(cx - wdt * 0.08, yBase);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const dark = mixColor([66, 108, 52], PALETTE.haze, hazeF);
    const lit = mixColor([116, 152, 70], PALETTE.haze, hazeF);
    const cy = base.y - px * 0.62;
    ctx.fillStyle = cssColor(dark);
    ctx.beginPath();
    ctx.arc(base.x + sway, cy, px * 0.34 * tree.tone, 0, Math.PI * 2);
    ctx.arc(base.x - px * 0.24 + sway, cy + px * 0.1, px * 0.24, 0, Math.PI * 2);
    ctx.arc(base.x + px * 0.24 + sway, cy + px * 0.08, px * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cssColor(lit, 0.8);
    ctx.beginPath();
    ctx.arc(base.x - px * 0.13 + sway, cy - px * 0.12, px * 0.22 * tree.tone, 0, Math.PI * 2);
    ctx.fill();
  }
}

// A building as a shaded box with a pitched roof. Faces are drawn far to
// near; the roof ridge runs along the building's facing.
function drawBuilding(ctx, cam, b, dist) {
  const cosF = Math.cos(b.facing);
  const sinF = Math.sin(b.facing);
  const corner = (lx, ly, lz) => project(
    cam,
    b.x + lx * cosF + lz * sinF,
    b.y + ly,
    b.z - lx * sinF + lz * cosF,
  );
  const hw = b.w / 2;
  const hd = b.d / 2;
  const c = [
    corner(-hw, 0, -hd), corner(hw, 0, -hd), corner(hw, 0, hd), corner(-hw, 0, hd),
    corner(-hw, b.h, -hd), corner(hw, b.h, -hd), corner(hw, b.h, hd), corner(-hw, b.h, hd),
  ];
  if (c.some((p) => !p)) return;
  const ridgeA = corner(0, b.h + b.roofH, -hd);
  const ridgeB = corner(0, b.h + b.roofH, hd);
  if (!ridgeA || !ridgeB) return;
  const hazeF = clamp(1 - Math.exp(-dist / 1650), 0, 0.9);
  const tone = (base, light) => cssColor(applyHaze(
    [base[0] * light, base[1] * light, base[2] * light], dist,
  ));
  const faces = [
    { pts: [c[0], c[1], c[5], c[4]], fill: tone(b.wall, 0.82) }, // north
    { pts: [c[1], c[2], c[6], c[5]], fill: tone(b.wall, 0.62) }, // east (shade)
    { pts: [c[2], c[3], c[7], c[6]], fill: tone(b.wall, 0.95) }, // south
    { pts: [c[3], c[0], c[4], c[7]], fill: tone(b.wall, 1.12) }, // west (sun)
    { pts: [c[4], ridgeA, ridgeB, c[7]], fill: tone(b.roof, 1.08) },
    { pts: [ridgeA, c[5], c[6], ridgeB], fill: tone(b.roof, 0.66) },
    { pts: [c[4], c[5], ridgeA], fill: tone(b.wall, 0.88) },
    { pts: [c[7], ridgeB, c[6]], fill: tone(b.wall, 0.98) },
  ];
  faces.sort((f1, f2) => avgDepth(f2.pts) - avgDepth(f1.pts));
  for (const face of faces) {
    ctx.fillStyle = face.fill;
    ctx.beginPath();
    ctx.moveTo(face.pts[0].x, face.pts[0].y);
    for (let i = 1; i < face.pts.length; i++) ctx.lineTo(face.pts[i].x, face.pts[i].y);
    ctx.closePath();
    ctx.fill();
  }
  if (b.kind === 'church') {
    const towerTop = corner(0, b.h + b.roofH + 15, -hd + 3);
    const towerL = corner(-3.4, b.h + b.roofH - 2, -hd + 3);
    const towerR = corner(3.4, b.h + b.roofH - 2, -hd + 3);
    if (towerTop && towerL && towerR) {
      ctx.fillStyle = tone([96, 104, 118], 0.95);
      ctx.beginPath();
      ctx.moveTo(towerL.x, towerL.y);
      ctx.lineTo(towerTop.x, towerTop.y);
      ctx.lineTo(towerR.x, towerR.y);
      ctx.closePath();
      ctx.fill();
    }
  }
  // A lit window or two once close enough to see them.
  if (b.lit && dist < 750) {
    const win = corner(-hw * 0.4, b.h * 0.55, hd + 0.1);
    const win2 = corner(hw * 0.35, b.h * 0.55, hd + 0.1);
    const r = clamp(90 / dist, 1, 4);
    ctx.fillStyle = 'rgba(255,196,100,0.95)';
    for (const p of [win, win2]) {
      if (p) ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r * 1.3);
    }
  }
  void hazeF;
}

const avgDepth = (pts) => pts.reduce((s, p) => s + p.depth, 0) / pts.length;

// --- Clouds -----------------------------------------------------------------
export function drawClouds(ctx, cam, t) {
  const sorted = WORLD.clouds
    .map((cloud) => ({ cloud, p: project(cam, cloud.x + (t * 4.5) % 700 - 350, cloud.y, cloud.z) }))
    .filter((entry) => entry.p && entry.p.depth < 9000)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { cloud, p } of sorted) {
    const scalePx = cam.focal / p.depth;
    for (const puff of cloud.puffs) {
      const x = p.x + puff.dx * scalePx;
      const y = p.y + puff.dy * scalePx;
      const r = puff.r * scalePx;
      if (r < 3) continue;
      // Shaded belly first, then the sunlit crown offset toward the light.
      ctx.fillStyle = `rgba(196,168,168,${0.34 * cloud.shade})`;
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.16, r, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,238,218,${0.5 * cloud.shade})`;
      ctx.beginPath();
      ctx.ellipse(x - r * 0.14, y - r * 0.1, r * 0.92, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- Rings, drop zones, crates ----------------------------------------------
export function drawRings(ctx, cam, mission, t) {
  if (mission.id !== 'rings') return;
  const rings = mission.rings
    .map((ring, i) => ({ ring, i, p: project(cam, ring.x, ring.y, ring.z) }))
    .filter((e) => e.p)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { ring, i, p } of rings) {
    const isNext = i === mission.nextRing;
    // Light pillar so the next ring reads from across the vale.
    if (isNext) {
      const ground = project(cam, ring.x, terrainHeight(ring.x, ring.z), ring.z);
      if (ground) {
        const grad = ctx.createLinearGradient(0, p.y, 0, ground.y);
        grad.addColorStop(0, 'rgba(255,190,80,0.34)');
        grad.addColorStop(1, 'rgba(255,190,80,0)');
        ctx.fillStyle = grad;
        const wdt = clamp(2400 / p.depth, 3, 26);
        ctx.fillRect(p.x - wdt / 2, p.y, wdt, ground.y - p.y);
      }
    }
    // The hoop itself: a circle of points in the plane across the course.
    const rightX = Math.cos(ring.heading);
    const rightZ = Math.sin(ring.heading);
    const pulse = isNext ? 1 + Math.sin(t * 4.2) * 0.035 : 1;
    const pts = [];
    for (let s = 0; s <= 36; s++) {
      const a = (s / 36) * Math.PI * 2;
      const lx = Math.cos(a) * RING_RADIUS * pulse;
      const ly = Math.sin(a) * RING_RADIUS * pulse;
      pts.push(project(cam, ring.x + rightX * lx, ring.y + ly, ring.z + rightZ * lx));
    }
    if (pts.some((pt) => !pt)) continue;
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s].x, pts[s].y);
      ctx.closePath();
    };
    if (isNext) {
      ctx.fillStyle = 'rgba(255,196,80,0.15)';
      trace(); ctx.fill();
    }
    const width = clamp(1500 / p.depth, 2.4, 13);
    ctx.lineJoin = 'round';
    if (ring.passed) {
      ctx.strokeStyle = 'rgba(120,230,150,0.4)';
      ctx.lineWidth = width * 0.7;
      trace(); ctx.stroke();
    } else if (isNext) {
      ctx.strokeStyle = 'rgba(255,170,40,0.5)';
      ctx.lineWidth = width * 3.0;
      trace(); ctx.stroke();
      ctx.strokeStyle = '#ffc44d';
      ctx.lineWidth = width;
      trace(); ctx.stroke();
      ctx.strokeStyle = '#fff3d0';
      ctx.lineWidth = Math.max(1, width * 0.38);
      trace(); ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(255,214,150,0.55)';
      ctx.lineWidth = width * 0.8;
      trace(); ctx.stroke();
    }
  }
}

export function drawDropZones(ctx, cam, mission, t) {
  if (mission.id !== 'mail') return;
  for (const zone of mission.zones) {
    const centre = project(cam, zone.x, zone.y + 0.6, zone.z);
    if (!centre || centre.depth > 3200) continue;
    const pulse = zone.delivered ? 1 : 1 + Math.sin(t * 3.4) * 0.05;
    for (const [radius, fill] of [
      [zone.radius * pulse, zone.delivered ? 'rgba(110,220,140,0.30)' : 'rgba(255,120,70,0.30)'],
      [zone.radius * 0.62 * pulse, zone.delivered ? 'rgba(110,220,140,0.34)' : 'rgba(255,170,80,0.34)'],
      [zone.radius * 0.3 * pulse, 'rgba(255,240,210,0.35)'],
    ]) {
      const pts = [];
      for (let s = 0; s <= 28; s++) {
        const a = (s / 28) * Math.PI * 2;
        pts.push(project(cam, zone.x + Math.cos(a) * radius, zone.y + 0.6, zone.z + Math.sin(a) * radius));
      }
      if (pts.some((p) => !p)) continue;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s].x, pts[s].y);
      ctx.closePath();
      ctx.fill();
    }
    // Flag pole with a waving pennant at the centre.
    const top = project(cam, zone.x, zone.y + 13, zone.z);
    if (top) {
      ctx.strokeStyle = '#f2ede0';
      ctx.lineWidth = Math.max(1, 70 / centre.depth);
      ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      const wave = Math.sin(t * 7 + zone.x) * 0.2;
      const flagLen = clamp(2600 / centre.depth, 6, 34);
      ctx.fillStyle = zone.delivered ? '#5fd68a' : '#ff7a3c';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x + flagLen, top.y + flagLen * (0.16 + wave * 0.3));
      ctx.lineTo(top.x, top.y + flagLen * 0.42);
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function drawCrates(ctx, cam, mission, t) {
  if (mission.id !== 'mail') return;
  for (const crate of mission.crates) {
    const p = project(cam, crate.x, crate.y, crate.z);
    if (!p) continue;
    const size = clamp((3.4 / p.depth) * cam.focal, 2, 52);
    if (!crate.landed && crate.chute > 0.15) {
      // Canopy and shroud lines above the swinging crate.
      const swing = Math.sin(t * 2.1 + crate.spin) * size * 0.35;
      const canopyY = p.y - size * 3.1;
      ctx.strokeStyle = 'rgba(245,240,225,0.85)';
      ctx.lineWidth = Math.max(1, size * 0.06);
      for (const dx of [-1, -0.4, 0.4, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x + swing + dx * size * 1.5, canopyY + size * 0.32);
        ctx.lineTo(p.x, p.y - size * 0.4);
        ctx.stroke();
      }
      ctx.fillStyle = '#e8641e';
      ctx.beginPath();
      ctx.ellipse(p.x + swing, canopyY + size * 0.3, size * 1.6, size * 0.72, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2ede0';
      ctx.beginPath();
      ctx.ellipse(p.x + swing, canopyY + size * 0.3, size * 0.8, size * 0.72, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
    // The crate itself, mail-bag brown with a pale stencil stripe.
    ctx.fillStyle = '#a87f4e';
    ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size * 0.86);
    ctx.fillStyle = '#8a6538';
    ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size * 0.2);
    ctx.fillStyle = 'rgba(250,244,228,0.9)';
    ctx.fillRect(p.x - size * 0.3, p.y - size * 0.05, size * 0.6, size * 0.22);
  }
}

// Wingtip contrails and exhaust puffs, stored as fading world points.
export function drawParticles(ctx, cam, particles) {
  for (const particle of particles) {
    const p = project(cam, particle.x, particle.y, particle.z);
    if (!p) continue;
    const r = clamp((particle.size / p.depth) * cam.focal, 0.6, 24);
    ctx.fillStyle = `rgba(${particle.tone},${particle.alpha})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export { wrapAngle, smoothstep, lerp };
