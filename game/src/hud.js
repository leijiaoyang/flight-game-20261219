// Head-up display and screens: speed and altitude tapes, heading ribbon,
// mission banner, minimap, warnings, plus the title, debrief and help
// overlays. Big amber-on-dark type so it reads at a glance, shrunk or not.

import { clamp, headingDeg, wrapAngle } from './util.js';
import { stallSpeed, windAt } from './physics.js';
import { riverCenterX, terrainHeight } from './terrain.js';
import { MISSIONS, formatTime } from './missions.js';
import { project } from './render.js';

const AMBER = '#ffc44d';
const GREEN = '#7dff9a';
const RED = '#ff6a55';
const PAPER = '#f5eedd';
const PANEL = 'rgba(12,16,22,0.58)';
const PANEL_LINE = 'rgba(255,196,77,0.4)';

function panel(ctx, x, y, w, h, radius = 10) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();
}

export function drawHud(ctx, game, w, h) {
  const { plane, mission, cam, t } = game;
  drawHeadingRibbon(ctx, plane, mission, w);
  drawSpeedTape(ctx, plane, w, h);
  drawAltitudeTape(ctx, plane, w, h);
  drawMissionBanner(ctx, mission, w, t);
  drawScoreBlock(ctx, mission, plane, w);
  drawSystemsBlock(ctx, plane, w, h, t);
  drawMinimap(ctx, plane, mission, w, h);
  drawTargetMarker(ctx, plane, mission, cam, w, h, t);
  drawWarnings(ctx, game, w, h, t);
  if (game.banner && t < game.bannerUntil) drawCentreBanner(ctx, game.banner, w, h);
}

function drawHeadingRibbon(ctx, plane, mission, w) {
  const width = Math.min(460, w * 0.42);
  const x = w / 2 - width / 2;
  const y = 14;
  panel(ctx, x, y, width, 44, 9);
  const deg = headingDeg(plane.heading);
  const pxPerDeg = width / 90;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, width - 6, 38, 7);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = Math.floor((deg - 48) / 5) * 5; d <= deg + 48; d += 5) {
    const value = ((d % 360) + 360) % 360;
    const sx = w / 2 + (d - deg) * pxPerDeg;
    const major = value % 30 === 0;
    ctx.strokeStyle = major ? PAPER : 'rgba(245,238,221,0.55)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, y + (major ? 24 : 30));
    ctx.lineTo(sx, y + 40);
    ctx.stroke();
    if (major) {
      const label = value === 0 ? 'N' : value === 90 ? 'E' : value === 180 ? 'S' : value === 270 ? 'W' : String(value / 10).padStart(2, '0');
      ctx.font = `700 ${value % 90 === 0 ? 19 : 15}px system-ui, sans-serif`;
      ctx.fillStyle = value % 90 === 0 ? AMBER : PAPER;
      ctx.fillText(label, sx, y + 21);
    }
  }
  // Bearing bug for the current objective.
  if (mission.objective) {
    const bearing = headingDeg(Math.atan2(mission.objective.x - plane.x, -(mission.objective.z - plane.z)));
    let delta = bearing - deg;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (Math.abs(delta) < 46) {
      const sx = w / 2 + delta * pxPerDeg;
      ctx.fillStyle = GREEN;
      ctx.beginPath();
      ctx.moveTo(sx, y + 38);
      ctx.lineTo(sx - 6, y + 48);
      ctx.lineTo(sx + 6, y + 48);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
  // Centre caret and digital readout.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + 2);
  ctx.lineTo(w / 2 + 8, y + 2);
  ctx.lineTo(w / 2, y + 13);
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.fillText(`${String(Math.round(deg)).padStart(3, '0')}°`, w / 2, y + 66);
}

function drawSpeedTape(ctx, plane, w, h) {
  const knots = plane.speed * 1.944;
  const x = 18;
  const tapeH = Math.min(336, h * 0.42);
  const y = h / 2 - tapeH / 2;
  panel(ctx, x, y, 86, tapeH, 10);
  const pxPerKt = tapeH / 90;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, 80, tapeH - 6, 8);
  ctx.clip();
  // Stall band and flap arc.
  const stallKt = stallSpeed(plane) * 1.944;
  ctx.fillStyle = 'rgba(255,80,60,0.4)';
  const stallY = h / 2 + (knots - stallKt) * pxPerKt;
  ctx.fillRect(x + 62, stallY, 20, tapeH);
  ctx.fillStyle = 'rgba(125,255,154,0.35)';
  ctx.fillRect(x + 62, h / 2 + (knots - 140) * pxPerKt, 20, (140 - 52) * pxPerKt);
  ctx.textAlign = 'right';
  for (let kt = Math.floor((knots - 48) / 10) * 10; kt <= knots + 48; kt += 10) {
    if (kt < 0) continue;
    const sy = h / 2 + (knots - kt) * pxPerKt;
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 50, sy);
    ctx.lineTo(x + 62, sy);
    ctx.stroke();
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = PAPER;
    ctx.fillText(String(kt), x + 46, sy + 5);
  }
  ctx.restore();
  // Digital readout box.
  ctx.fillStyle = '#0d1117';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x + 8, h / 2 - 21, 70, 42, 7);
  ctx.fill();
  ctx.stroke();
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = knots < stallKt + 4 ? RED : PAPER;
  ctx.fillText(String(Math.round(knots)), x + 43, h / 2 + 10);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,238,221,0.75)';
  ctx.fillText('KNOTS', x + 43, y - 8);
  void w;
}

function drawAltitudeTape(ctx, plane, w, h) {
  const feet = plane.y * 3.281;
  const aglFeet = Math.max(0, (plane.y - terrainHeight(plane.x, plane.z)) * 3.281);
  const tapeH = Math.min(336, h * 0.42);
  const x = w - 104;
  const y = h / 2 - tapeH / 2;
  panel(ctx, x, y, 86, tapeH, 10);
  const pxPerFt = tapeH / 900;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, 80, tapeH - 6, 8);
  ctx.clip();
  ctx.textAlign = 'left';
  for (let ft = Math.floor((feet - 480) / 100) * 100; ft <= feet + 480; ft += 100) {
    if (ft < 0) continue;
    const sy = h / 2 + (feet - ft) * pxPerFt;
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 24, sy);
    ctx.lineTo(x + 36, sy);
    ctx.stroke();
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = PAPER;
    ctx.fillText(String(ft), x + 40, sy + 5);
  }
  ctx.restore();
  ctx.fillStyle = '#0d1117';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x + 8, h / 2 - 21, 70, 42, 7);
  ctx.fill();
  ctx.stroke();
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PAPER;
  ctx.fillText(String(Math.round(feet / 10) * 10), x + 43, h / 2 + 9);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,238,221,0.75)';
  ctx.fillText('ALT FT', x + 43, y - 8);
  // Vertical speed and height above ground under the tape.
  const fpm = Math.round(plane.verticalSpeed * 196.85 / 10) * 10;
  panel(ctx, x - 6, y + tapeH + 10, 98, 46, 9);
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillStyle = fpm < -600 ? RED : GREEN;
  ctx.fillText(`${fpm > 0 ? '+' : ''}${fpm}`, x + 43, y + tapeH + 32);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,238,221,0.8)';
  ctx.fillText(`FT/MIN · AGL ${Math.round(aglFeet)}`, x + 43, y + tapeH + 46);
}

function drawMissionBanner(ctx, mission, w, t) {
  const def = MISSIONS.find((m) => m.id === mission.id);
  panel(ctx, 18, 14, 308, 74, 10);
  ctx.textAlign = 'left';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillStyle = AMBER;
  ctx.fillText(def.name.toUpperCase(), 34, 40);
  ctx.font = '600 14.5px system-ui, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.fillText(mission.objective ? mission.objective.label : def.blurb.slice(0, 38), 34, 62);
  // Progress pips.
  let total = 0;
  let doneCount = 0;
  if (mission.id === 'rings') {
    total = mission.rings.length;
    doneCount = mission.nextRing;
  } else if (mission.id === 'mail') {
    total = mission.zones.length;
    doneCount = mission.zones.filter((z) => z.delivered).length;
  }
  for (let i = 0; i < total; i++) {
    ctx.fillStyle = i < doneCount ? GREEN : 'rgba(245,238,221,0.35)';
    ctx.beginPath();
    ctx.arc(40 + i * 22, 78, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  if (mission.id === 'mail') {
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = PAPER;
    ctx.fillText(`Crates left: ${mission.cratesLeft}  (B to drop)`, 34 + total * 22 + 14, 83);
  }
  void w;
  void t;
}

function drawScoreBlock(ctx, mission, plane, w) {
  panel(ctx, w - 196, 14, 178, 74, 10);
  ctx.textAlign = 'right';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.fillText(String(mission.score), w - 34, 46);
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,238,221,0.8)';
  ctx.fillText(`SCORE · ${formatTime(mission.time)}`, w - 34, 68);
  void plane;
}

function drawSystemsBlock(ctx, plane, w, h, t) {
  const x = 18;
  const y = h - 128;
  panel(ctx, x, y, 218, 110, 10);
  const bar = (label, value, color, row) => {
    const by = y + 18 + row * 30;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(245,238,221,0.85)';
    ctx.fillText(label, x + 14, by + 4);
    ctx.fillStyle = 'rgba(245,238,221,0.16)';
    ctx.beginPath();
    ctx.roundRect(x + 74, by - 7, 128, 13, 6);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x + 74, by - 7, 128 * clamp(value, 0, 1), 13, 6);
    ctx.fill();
  };
  bar('THROTTLE', plane.throttle, AMBER, 0);
  bar('FUEL', plane.fuel / 100, plane.fuel < 18 ? RED : '#e8a33c', 1);
  bar('DAMAGE', plane.damage / 100, plane.damage > 55 ? RED : '#b8c4cc', 2);
  ctx.font = '700 12.5px system-ui, sans-serif';
  ctx.fillStyle = PAPER;
  const wind = windAt(plane.x, plane.z, plane.y, t);
  ctx.fillText(
    `FLAPS ${['UP', 'HALF', 'FULL'][plane.flaps]} · G ${plane.gLoad.toFixed(1)} · WIND W ${Math.round(wind.speed * 1.944)}KT`,
    x + 14, y + 102,
  );
  void w;
}

function drawMinimap(ctx, plane, mission, w, h) {
  const r = Math.min(78, h * 0.105);
  const cx = w - r - 20;
  const cy = h - r - 16;
  const range = 2800; // metres to the rim
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(24,38,30,0.82)';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // Heading-up: rotate the world so the nose points to the top.
  const toMap = (wx, wz) => {
    const dx = wx - plane.x;
    const dz = wz - plane.z;
    const cosH = Math.cos(-plane.heading);
    const sinH = Math.sin(-plane.heading);
    const rx = dx * cosH - dz * sinH;
    const rz = dx * sinH + dz * cosH;
    return { x: cx + (rx / range) * r, y: cy + (rz / range) * r };
  };
  // River.
  ctx.strokeStyle = 'rgba(96,164,205,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -3400; z <= 3400; z += 170) {
    const p = toMap(riverCenterX(z), z);
    if (z === -3400) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  // Lake.
  const lake = toMap(1050, 1550);
  ctx.fillStyle = 'rgba(96,164,205,0.75)';
  ctx.beginPath();
  ctx.ellipse(lake.x, lake.y, (520 / range) * r, (420 / range) * r, 0, 0, Math.PI * 2);
  ctx.fill();
  // Villages.
  for (const [vx, vz] of [[430, 300], [-540, -980]]) {
    const p = toMap(vx, vz);
    ctx.fillStyle = 'rgba(245,220,170,0.85)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Runway strip.
  const r1 = toMap(0, -460);
  const r2 = toMap(0, 460);
  ctx.strokeStyle = '#f5eedd';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r1.x, r1.y);
  ctx.lineTo(r2.x, r2.y);
  ctx.stroke();
  // Objective and remaining marks.
  if (mission.id === 'rings') {
    mission.rings.forEach((ring, i) => {
      const p = toMap(ring.x, ring.z);
      ctx.fillStyle = ring.passed ? GREEN : i === mission.nextRing ? AMBER : 'rgba(245,238,221,0.55)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, i === mission.nextRing ? 5.5 : 3.6, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (mission.id === 'mail') {
    for (const zone of mission.zones) {
      const p = toMap(zone.x, zone.z);
      ctx.fillStyle = zone.delivered ? GREEN : '#ff8a50';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (mission.objective) {
    const p = toMap(mission.objective.x, mission.objective.z);
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 10 + Math.sin(performance.now() / 240) * 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Range rings.
  ctx.strokeStyle = 'rgba(245,238,221,0.18)';
  ctx.lineWidth = 1;
  for (const frac of [0.5, 1]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Plane symbol, nose up.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx + 8, cy + 8);
  ctx.lineTo(cx, cy + 3.5);
  ctx.lineTo(cx - 8, cy + 8);
  ctx.closePath();
  ctx.fill();
  // North tick on the rim.
  const northAngle = -plane.heading - Math.PI / 2;
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PAPER;
  ctx.fillText('N', cx + Math.cos(northAngle) * (r - 13), cy + Math.sin(northAngle) * (r - 13) + 5);
}

function drawTargetMarker(ctx, plane, mission, cam, w, h, t) {
  if (!mission.objective) return;
  const o = mission.objective;
  const p = project(cam, o.x, o.y, o.z);
  const dist = Math.hypot(o.x - plane.x, o.y - plane.y, o.z - plane.z);
  const label = `${Math.round(dist)} m`;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  if (p && p.x > 30 && p.x < w - 30 && p.y > 30 && p.y < h - 30) {
    const s = 13 + Math.sin(t * 4) * 2;
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s);
    ctx.lineTo(p.x + s, p.y);
    ctx.lineTo(p.x, p.y + s);
    ctx.lineTo(p.x - s, p.y);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = 'rgba(12,16,22,0.65)';
    const tw = ctx.measureText(label).width + 16;
    ctx.beginPath();
    ctx.roundRect(p.x - tw / 2, p.y + s + 6, tw, 24, 6);
    ctx.fill();
    ctx.fillStyle = AMBER;
    ctx.fillText(label, p.x, p.y + s + 23);
  } else {
    // Off-screen: an edge arrow pointing the way (down counts too).
    const bearing = Math.atan2(o.x - plane.x, -(o.z - plane.z));
    const rel = wrapAngle(bearing - plane.heading);
    let ex;
    let ey;
    if (p) {
      ex = clamp(p.x, 46, w - 46);
      ey = clamp(p.y, 90, h - 70);
    } else {
      ex = clamp(w / 2 + Math.sin(rel) * w * 0.42, 46, w - 46);
      ey = clamp(h / 2 - Math.cos(rel) * h * 0.36, 90, h - 90);
    }
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(rel);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(11, 10);
    ctx.lineTo(0, 3);
    ctx.lineTo(-11, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = AMBER;
    ctx.fillText(label, ex, ey + 32);
  }
}

function drawWarnings(ctx, game, w, h, t) {
  const { plane } = game;
  const warnings = [];
  if (game.stalled && !plane.onGround) warnings.push(['STALL', RED]);
  const agl = plane.y - terrainHeight(plane.x, plane.z);
  if (!plane.onGround && agl < 55 && plane.verticalSpeed < -7) warnings.push(['PULL UP', RED]);
  if (plane.fuel <= 0) warnings.push(['ENGINE OUT — GLIDE', RED]);
  else if (plane.fuel < 14) warnings.push(['LOW FUEL', AMBER]);
  if (plane.damage > 65) warnings.push(['AIRFRAME DAMAGED', AMBER]);
  warnings.forEach(([text, color], i) => {
    if (Math.sin(t * 9 + i) < -0.55) return; // blink
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(text).width + 44;
    const x = w / 2 - tw / 2;
    const y = h * 0.30 + i * 52;
    ctx.fillStyle = 'rgba(20,10,8,0.72)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, tw, 44, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, y + 31);
  });
}

function drawCentreBanner(ctx, text, w, h) {
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const tw = ctx.measureText(text).width + 52;
  panel(ctx, w / 2 - tw / 2, h * 0.155, tw, 50, 11);
  ctx.fillStyle = AMBER;
  ctx.fillText(text, w / 2, h * 0.155 + 34);
}

// --- Screens ----------------------------------------------------------------
export function titleCardRects(w, h) {
  const cardW = Math.min(272, (w - 90) / 4);
  const cardH = 148;
  const gap = 16;
  const total = cardW * 4 + gap * 3;
  const x0 = w / 2 - total / 2;
  const y = h - cardH - 64;
  return MISSIONS.map((mission, i) => ({
    mission, x: x0 + i * (cardW + gap), y, w: cardW, h: cardH,
  }));
}

export function drawTitleScreen(ctx, w, h, selected, t) {
  // Soft darkening at the foot so the cards sit on the scenery.
  const grad = ctx.createLinearGradient(0, h * 0.42, 0, h);
  grad.addColorStop(0, 'rgba(16,18,28,0)');
  grad.addColorStop(1, 'rgba(16,18,28,0.62)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h * 0.42, w, h * 0.58);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(20,16,10,0.35)';
  ctx.font = '800 76px Georgia, serif';
  ctx.fillText('AMBER VALE', w / 2 + 3, h * 0.185 + 3);
  ctx.fillStyle = '#fff3d6';
  ctx.fillText('AMBER VALE', w / 2, h * 0.185);
  ctx.font = '700 30px Georgia, serif';
  ctx.fillStyle = AMBER;
  ctx.fillText('A I R   M A I L', w / 2, h * 0.185 + 46);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,238,221,0.92)';
  ctx.fillText('Evening post over the vale — rings, crates and one greased landing.', w / 2, h * 0.185 + 80);

  const cards = titleCardRects(w, h);
  cards.forEach((card, i) => {
    const isSelected = i === selected;
    ctx.fillStyle = isSelected ? 'rgba(46,34,18,0.88)' : 'rgba(14,18,24,0.72)';
    ctx.strokeStyle = isSelected ? AMBER : 'rgba(245,238,221,0.35)';
    ctx.lineWidth = isSelected ? 2.6 : 1.3;
    ctx.beginPath();
    ctx.roundRect(card.x, card.y, card.w, card.h, 13);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillStyle = isSelected ? AMBER : PAPER;
    ctx.fillText(`${i + 1}. ${card.mission.name}`, card.x + 16, card.y + 34);
    ctx.font = '500 14px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,238,221,0.88)';
    wrapText(ctx, card.mission.blurb, card.x + 16, card.y + 58, card.w - 30, 19, 3);
    ctx.font = '600 12.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,196,77,0.85)';
    wrapText(ctx, card.mission.detail, card.x + 16, card.y + card.h - 34, card.w - 30, 16, 2);
  });

  ctx.textAlign = 'center';
  ctx.font = '700 16.5px system-ui, sans-serif';
  ctx.fillStyle = PAPER;
  const prompt = 'Press 1–4 or click a sortie · Enter to fly · H for controls';
  ctx.fillText(prompt, w / 2, h - 26 + Math.sin(t * 2.6) * 1.6);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '';
  let lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else {
      line = trial;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

export function drawDebrief(ctx, mission, plane, w, h) {
  ctx.fillStyle = 'rgba(12,14,20,0.45)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(560, w - 60);
  const ph = 340;
  const x = w / 2 - pw / 2;
  const y = h / 2 - ph / 2;
  ctx.fillStyle = 'rgba(22,20,16,0.94)';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, 16);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  const def = MISSIONS.find((m) => m.id === mission.id);
  ctx.font = '800 34px Georgia, serif';
  ctx.fillStyle = mission.failed ? RED : '#fff3d6';
  ctx.fillText(mission.failed ? 'Sortie Lost' : 'Sortie Complete', w / 2, y + 56);
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillStyle = AMBER;
  ctx.fillText(def.name.toUpperCase(), w / 2, y + 84);
  // Stars.
  for (let i = 0; i < 3; i++) {
    drawStar(ctx, w / 2 + (i - 1) * 64, y + 128, 24, i < mission.stars ? AMBER : 'rgba(245,238,221,0.22)');
  }
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.fillText(String(mission.score), w / 2, y + 196);
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,238,221,0.75)';
  ctx.fillText(`SCORE · TIME ${formatTime(mission.time)} · FUEL ${Math.round(plane.fuel)}% · DAMAGE ${Math.round(plane.damage)}%`, w / 2, y + 220);
  ctx.font = '500 16.5px system-ui, sans-serif';
  ctx.fillStyle = PAPER;
  mission.lines.forEach((line, i) => ctx.fillText(line, w / 2, y + 254 + i * 24));
  ctx.font = '700 15.5px system-ui, sans-serif';
  ctx.fillStyle = AMBER;
  ctx.fillText('Enter — fly it again · Esc — back to the board', w / 2, y + ph - 24);
}

function drawStar(ctx, cx, cy, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

export function drawHelpOverlay(ctx, w, h) {
  ctx.fillStyle = 'rgba(12,14,20,0.55)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(620, w - 60);
  const ph = 452;
  const x = w / 2 - pw / 2;
  const y = h / 2 - ph / 2;
  ctx.fillStyle = 'rgba(22,20,16,0.95)';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, 16);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = '800 30px Georgia, serif';
  ctx.fillStyle = '#fff3d6';
  ctx.fillText('Flying the Mail Plane', w / 2, y + 50);
  const rows = [
    ['↑ / W · ↓ / S', 'Push to descend · pull to climb'],
    ['← → / A D', 'Bank left and right (bank turns her)'],
    ['Shift / Ctrl', 'Throttle up / down  (or + / −)'],
    ['F', 'Flaps: up · half · full'],
    ['Space', 'Wheel brake on the ground, air brake aloft'],
    ['B', 'Drop a mail crate'],
    ['C', 'Chase view / cockpit view'],
    ['T + Mouse', 'Toggle mouse steering (move to bank/climb)'],
    ['P · R · M', 'Pause · restart sortie · mute'],
    ['H · Esc', 'This help · back to the board'],
  ];
  ctx.font = '600 16px system-ui, sans-serif';
  rows.forEach(([keys, what], i) => {
    const ry = y + 94 + i * 33;
    ctx.textAlign = 'right';
    ctx.fillStyle = AMBER;
    ctx.fillText(keys, x + pw * 0.38, ry);
    ctx.textAlign = 'left';
    ctx.fillStyle = PAPER;
    ctx.fillText(what, x + pw * 0.42, ry);
  });
  ctx.textAlign = 'center';
  ctx.font = '500 14.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(245,238,221,0.85)';
  ctx.fillText('Speed is life: below the red arc she stalls and the nose drops.', w / 2, y + ph - 52);
  ctx.fillText('Press H to return to the sky.', w / 2, y + ph - 26);
}

export function drawPauseOverlay(ctx, w, h) {
  ctx.fillStyle = 'rgba(12,14,20,0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.font = '800 44px Georgia, serif';
  ctx.fillStyle = '#fff3d6';
  ctx.fillText('Paused', w / 2, h / 2 - 8);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.fillText('P to resume · R to restart · Esc for the board', w / 2, h / 2 + 34);
}
