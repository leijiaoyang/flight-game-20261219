// The aeroplane herself, drawn twice: from the chase camera (cream and red
// mail plane, banking, prop blurred, scarf fluttering) and from the pilot's
// seat (a lit six-pack of gauges, yoke and throttle quadrant).

import { clamp, lerp, headingDeg } from './util.js';
import { stallSpeed } from './physics.js';

const CREAM = '#f4ead2';
const CREAM_SHADE = '#dcc9a4';
const RED = '#c23a2b';
const RED_DARK = '#9c2b20';
const INK = 'rgba(64,36,24,0.45)';

// --- Chase view -------------------------------------------------------------
// Screen-space hero shot: the camera already took half the bank, so the
// plane draws with the rest. `input` deflects ailerons and elevator.
export function drawChasePlane(ctx, plane, input, w, h, t) {
  const span = Math.min(w * 0.52, 660);
  const u = span / 620; // design units: wingspan 620
  const shake = plane.buffet * 3.2;
  const cx = w / 2 + plane.slip * 26 + (Math.random() - 0.5) * shake;
  const cy = h * 0.585 - plane.pitch * h * 0.055 + Math.sin(t * 1.7) * 2.2 + (Math.random() - 0.5) * shake;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.46);
  ctx.scale(u, u * (1 - Math.abs(plane.pitch) * 0.12));

  drawPropellerBlur(ctx, plane, t);
  drawTailUnit(ctx, plane, input, t);
  drawWing(ctx, plane, input, -1); // left wing
  drawWing(ctx, plane, input, 1); // right wing
  drawFuselage(ctx, plane, t);
  drawLandingGear(ctx, plane);
  drawNavigationLights(ctx, t);
  ctx.restore();
}

function drawPropellerBlur(ctx, plane, t) {
  const alpha = 0.10 + plane.rpm * 0.30;
  ctx.save();
  ctx.translate(0, -128);
  const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 74);
  grad.addColorStop(0, `rgba(40,36,34,${alpha * 0.4})`);
  grad.addColorStop(0.78, `rgba(52,46,44,${alpha})`);
  grad.addColorStop(0.94, `rgba(70,60,56,${alpha * 0.9})`);
  grad.addColorStop(1, 'rgba(70,60,56,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, 76, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  // Two ghost blades sweeping the disc.
  const a = t * (6 + plane.rpm * 46);
  ctx.strokeStyle = `rgba(30,26,24,${0.16 + plane.rpm * 0.2})`;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(a + off) * 8, Math.sin(a + off) * 2.4);
    ctx.lineTo(Math.cos(a + off) * 70, Math.sin(a + off) * 19);
    ctx.stroke();
  }
  // Spinner.
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,235,210,0.8)';
  ctx.beginPath();
  ctx.ellipse(-3, -3, 4, 2.6, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWing(ctx, plane, input, side) {
  const tipX = side * 310;
  const rootX = side * 34;
  const tipY = -44; // dihedral lifts the tips
  const aileron = input.roll * side * 13; // opposite deflection each side
  // Main panel with a sun-warm gradient.
  const grad = ctx.createLinearGradient(rootX, 0, tipX, 0);
  grad.addColorStop(0, CREAM);
  grad.addColorStop(0.72, '#efdfbc');
  grad.addColorStop(1, RED);
  ctx.fillStyle = grad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rootX, -40); // leading edge root
  ctx.quadraticCurveTo(side * 190, -52, tipX, tipY + 6);
  ctx.quadraticCurveTo(tipX + side * 6, tipY + 16, tipX - side * 4, tipY + 30);
  ctx.lineTo(side * 196, 6 + aileron); // trailing edge, aileron section
  ctx.lineTo(rootX, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Aileron hinge line.
  ctx.strokeStyle = 'rgba(64,36,24,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(side * 196, -16);
  ctx.lineTo(side * 196, 6 + aileron);
  ctx.lineTo(tipX - side * 14, tipY + 24 + aileron * 0.7);
  ctx.stroke();
  // Rib stitching hints.
  ctx.strokeStyle = 'rgba(120,90,50,0.20)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 5; i++) {
    const x = side * (70 + i * 42);
    const yTop = -40 - i * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.lineTo(x, yTop + 58 - i * 5);
    ctx.stroke();
  }
  // Amber sun emblem of the Amber Vale mail service.
  const ex = side * 168;
  const ey = -22;
  ctx.fillStyle = '#e8a33c';
  ctx.beginPath();
  ctx.arc(ex, ey, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = RED_DARK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(ex, ey, 21, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff0cd';
  ctx.beginPath();
  ctx.arc(ex, ey, 10.5, 0, Math.PI * 2);
  ctx.fill();
  // Strut from lower fuselage to mid-wing.
  ctx.strokeStyle = '#8a6a4a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(side * 26, 58);
  ctx.lineTo(side * 150, -6);
  ctx.stroke();
  void plane;
}

function drawTailUnit(ctx, plane, input, t) {
  // Horizontal stabiliser with elevator deflection.
  const elev = input.pitch * 10;
  ctx.fillStyle = CREAM;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 12, 118);
    ctx.quadraticCurveTo(side * 80, 108, side * 122, 116);
    ctx.quadraticCurveTo(side * 128, 126, side * 118, 134);
    ctx.lineTo(side * 14, 148 + elev);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.moveTo(side * 100, 113);
    ctx.quadraticCurveTo(side * 122, 116, side * 118, 134);
    ctx.lineTo(side * 98, 140 + elev * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = CREAM;
  }
  // Fin and rudder, red with cream flash and registration.
  const rudder = -plane.slip * 26;
  const grad = ctx.createLinearGradient(-16, 0, 16, 0);
  grad.addColorStop(0, RED_DARK);
  grad.addColorStop(0.5, RED);
  grad.addColorStop(1, '#d84a38');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-9, 152);
  ctx.quadraticCurveTo(-13, 92, -6, 56);
  ctx.quadraticCurveTo(0, 44, 8, 52);
  ctx.quadraticCurveTo(13 + rudder * 0.3, 96, 10 + rudder, 152);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(-8, 96);
  ctx.quadraticCurveTo(2, 88, 11, 94);
  ctx.lineTo(11, 108);
  ctx.quadraticCurveTo(1, 102, -8, 110);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(1.5, 128);
  ctx.rotate(Math.PI / 2);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,240,214,0.92)';
  ctx.fillText('G-VALE', 0, 4);
  ctx.restore();
  // Tail beacon pulse.
  const pulse = 0.35 + 0.65 * Math.max(0, Math.sin(t * 4.4));
  ctx.fillStyle = `rgba(255,60,50,${pulse})`;
  ctx.beginPath();
  ctx.arc(1, 50, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255,60,50,${pulse * 0.25})`;
  ctx.beginPath();
  ctx.arc(1, 50, 11, 0, Math.PI * 2);
  ctx.fill();
}

function drawFuselage(ctx, plane, t) {
  // Tapered body from spinner to tail post.
  ctx.fillStyle = '#e9d9b8';
  ctx.beginPath();
  ctx.moveTo(0, -126);
  ctx.bezierCurveTo(30, -118, 42, -84, 43, -44);
  ctx.bezierCurveTo(44, 6, 34, 66, 20, 112);
  ctx.bezierCurveTo(13, 134, 7, 148, 0, 154);
  ctx.bezierCurveTo(-7, 148, -13, 134, -20, 112);
  ctx.bezierCurveTo(-34, 66, -44, 6, -43, -44);
  ctx.bezierCurveTo(-42, -84, -30, -118, 0, -126);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(-44, 0, 44, 0);
  bodyGrad.addColorStop(0, CREAM_SHADE);
  bodyGrad.addColorStop(0.34, CREAM);
  bodyGrad.addColorStop(0.6, '#fbf3de');
  bodyGrad.addColorStop(1, '#d3ba8e');
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Red cheatline sweeping to the tail.
  ctx.fillStyle = RED;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 41, -30);
    ctx.bezierCurveTo(side * 42, 22, side * 30, 78, side * 15, 124);
    ctx.lineTo(side * 9, 118);
    ctx.bezierCurveTo(side * 22, 72, side * 32, 18, side * 33, -32);
    ctx.closePath();
    ctx.fill();
  }
  // Engine cowling cheeks.
  ctx.fillStyle = RED_DARK;
  ctx.beginPath();
  ctx.ellipse(0, -112, 27, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,220,190,0.5)';
  ctx.beginPath();
  ctx.ellipse(-9, -118, 10, 5.5, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // Canopy bubble with sky reflection and the pilot inside.
  const canopy = ctx.createLinearGradient(-24, -86, 24, -8);
  canopy.addColorStop(0, 'rgba(190,220,245,0.95)');
  canopy.addColorStop(0.45, 'rgba(110,160,205,0.92)');
  canopy.addColorStop(1, 'rgba(64,96,140,0.95)');
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.moveTo(0, -88);
  ctx.bezierCurveTo(23, -84, 27, -52, 25, -24);
  ctx.bezierCurveTo(24, -8, 13, 0, 0, 0);
  ctx.bezierCurveTo(-13, 0, -24, -8, -25, -24);
  ctx.bezierCurveTo(-27, -52, -23, -84, 0, -88);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(52,40,30,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Pilot: leather helmet, goggles strap, shoulders.
  ctx.fillStyle = '#5a4030';
  ctx.beginPath();
  ctx.arc(0, -34, 11.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a5a40';
  ctx.beginPath();
  ctx.ellipse(0, -13, 15, 8.5, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(240,200,150,0.9)';
  ctx.beginPath();
  ctx.arc(0, -31, 7.5, 0.25, Math.PI - 0.25);
  ctx.fill();
  // Canopy frame bars and glint.
  ctx.strokeStyle = 'rgba(52,40,30,0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-25, -46);
  ctx.quadraticCurveTo(0, -38, 25, -46);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,246,224,0.75)';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-16, -78);
  ctx.quadraticCurveTo(-21, -56, -18, -36);
  ctx.stroke();
  // The pilot's scarf streaming in the slipstream.
  const flutter = Math.sin(t * 11) * 4 + Math.sin(t * 23) * 2;
  ctx.strokeStyle = RED;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(6, -24);
  ctx.quadraticCurveTo(20 + flutter, -4, 15 + flutter * 1.6, 22 + Math.sin(t * 9) * 4);
  ctx.stroke();
  void plane;
}

function drawLandingGear(ctx, plane) {
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#6a5138';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 24, 34);
    ctx.lineTo(side * 62, 84);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 10, 52);
    ctx.lineTo(side * 62, 84);
    ctx.stroke();
    // Wheel spat in red with a cream flash.
    ctx.fillStyle = RED;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(side * 64, 92, 13, 19, side * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2c2c30';
    ctx.beginPath();
    ctx.ellipse(side * 64, 104, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = CREAM;
    ctx.beginPath();
    ctx.ellipse(side * 60, 84, 4.5, 9, side * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  void plane;
}

function drawNavigationLights(ctx, t) {
  const strobe = (t % 1.3) < 0.07 || ((t + 0.16) % 1.3) < 0.07;
  const lights = [
    { x: -312, y: -22, color: '255,64,52' },
    { x: 312, y: -22, color: '64,255,140' },
  ];
  for (const light of lights) {
    ctx.fillStyle = `rgba(${light.color},0.30)`;
    ctx.beginPath();
    ctx.arc(light.x, light.y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(${light.color},1)`;
    ctx.beginPath();
    ctx.arc(light.x, light.y, 4.6, 0, Math.PI * 2);
    ctx.fill();
    if (strobe) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(light.x, light.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.arc(light.x, light.y, 24, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- Cockpit view -----------------------------------------------------------
export function drawCockpit(ctx, plane, input, w, h, t, stalled) {
  // Prop arc ghosting across the top of the windshield.
  ctx.save();
  ctx.translate(w / 2, h * 0.34);
  const propGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, h * 0.42);
  propGrad.addColorStop(0.72, 'rgba(40,36,34,0)');
  propGrad.addColorStop(0.9, `rgba(40,36,34,${0.05 + plane.rpm * 0.13})`);
  propGrad.addColorStop(1, 'rgba(40,36,34,0)');
  ctx.fillStyle = propGrad;
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const panelTop = h * 0.60;
  // Glareshield.
  ctx.fillStyle = '#241d18';
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 26);
  ctx.quadraticCurveTo(w / 2, panelTop - 34, w, panelTop + 26);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  // Panel face with a warm instrument glow.
  const panelGrad = ctx.createLinearGradient(0, panelTop, 0, h);
  panelGrad.addColorStop(0, '#3a342c');
  panelGrad.addColorStop(0.25, '#2e2a24');
  panelGrad.addColorStop(1, '#1d1a16');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 44);
  ctx.quadraticCurveTo(w / 2, panelTop - 8, w, panelTop + 44);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,190,130,0.35)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Windshield pillars and centre post.
  ctx.fillStyle = '#241d18';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const x0 = side < 0 ? 0 : w;
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + side * -w * 0.055, 0);
    ctx.lineTo(w / 2 + side * w * 0.355, panelTop + 30);
    ctx.lineTo(w / 2 + side * w * 0.415, panelTop + 34);
    ctx.lineTo(x0, h * 0.30);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(w / 2 - 3, 0, 6, panelTop - 6);
  ctx.fillStyle = 'rgba(36,29,24,0.92)';
  ctx.fillRect(0, 0, w, h * 0.035);

  drawCompassBall(ctx, plane, w / 2, panelTop + 14, Math.min(31, h * 0.04));
  drawGaugeCluster(ctx, plane, w, h, panelTop, stalled, t);
  drawThrottleQuadrant(ctx, plane, w, h, panelTop);
  drawYoke(ctx, plane, input, w, h, panelTop);
}

function drawCompassBall(ctx, plane, cx, cy, r) {
  ctx.fillStyle = '#17140f';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,190,130,0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.clip();
  const deg = headingDeg(plane.heading);
  ctx.font = `700 ${r * 0.52}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 30) {
    const value = ((Math.round(deg / 15) * 15 + d) % 360 + 360) % 360;
    const x = cx + (value - deg > 180 ? value - deg - 360 : value - deg < -180 ? value - deg + 360 : value - deg) * (r / 30);
    const label = value === 0 ? 'N' : value === 90 ? 'E' : value === 180 ? 'S' : value === 270 ? 'W' : String(value / 10);
    ctx.fillStyle = value % 90 === 0 ? '#ffc44d' : '#e8e2d2';
    ctx.fillText(label, x, cy + r * 0.2);
  }
  ctx.restore();
  ctx.fillStyle = '#ffc44d';
  ctx.beginPath();
  ctx.moveTo(cx - 6, cy - r + 2);
  ctx.lineTo(cx + 6, cy - r + 2);
  ctx.lineTo(cx, cy - r + 12);
  ctx.closePath();
  ctx.fill();
}

function gaugeBezel(ctx, cx, cy, r, label) {
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.2, cx, cy, r * 1.12);
  grad.addColorStop(0, '#4c463c');
  grad.addColorStop(0.8, '#26221c');
  grad.addColorStop(1, '#14110d');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#101216';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // Warm backlight wash.
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
  glow.addColorStop(0, 'rgba(255,196,110,0.16)');
  glow.addColorStop(1, 'rgba(255,196,110,0.02)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `600 ${Math.max(9, r * 0.21)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(232,222,200,0.85)';
  ctx.fillText(label, cx, cy + r * 0.82);
}

function gaugeNeedle(ctx, cx, cy, r, angle, color = '#f5eedd') {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.055);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.16, cy - Math.sin(angle) * r * 0.16);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.82, cy + Math.sin(angle) * r * 0.82);
  ctx.stroke();
  ctx.fillStyle = '#d8cdb2';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

// Map a value onto a gauge sweep of 270 degrees starting at lower-left.
const sweep = (value, min, max) => Math.PI * 0.75 + clamp((value - min) / (max - min), 0, 1) * Math.PI * 1.5;

function drawGaugeCluster(ctx, plane, w, h, panelTop, stalled, t) {
  const r = Math.min(w * 0.047, h * 0.074);
  const cx = w / 2;
  const row1 = panelTop + h * 0.098;
  const row2 = row1 + r * 2.24;
  const col = r * 2.34;
  const knots = plane.speed * 1.944;
  const feet = plane.y * 3.281;

  // Airspeed with stall arc.
  gaugeBezel(ctx, cx - col, row1, r, 'KNOTS');
  ctx.strokeStyle = '#c23a2b';
  ctx.lineWidth = r * 0.09;
  ctx.beginPath();
  ctx.arc(cx - col, row1, r * 0.86, sweep(0, 0, 170), sweep(stallSpeed(plane) * 1.944, 0, 170));
  ctx.stroke();
  ctx.strokeStyle = '#5fd68a';
  ctx.beginPath();
  ctx.arc(cx - col, row1, r * 0.86, sweep(52, 0, 170), sweep(140, 0, 170));
  ctx.stroke();
  gaugeTicks(ctx, cx - col, row1, r, 0, 170, 20);
  gaugeNeedle(ctx, cx - col, row1, r, sweep(knots, 0, 170));

  // Attitude indicator: the ball rolls and pitches behind a fixed symbol.
  gaugeBezel(ctx, cx, row1, r, 'HORIZON');
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, row1, r * 0.96, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, row1);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.5;
  ctx.fillStyle = '#5d8fc0';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#f5eedd';
  ctx.fillRect(-r * 1.6, pitchPx - 1.4, r * 3.2, 2.8);
  ctx.strokeStyle = 'rgba(245,238,221,0.8)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const y = pitchPx - deg * r * 0.026;
    const half = deg % 20 === 0 ? r * 0.34 : r * 0.2;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(half, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffc44d';
  ctx.lineWidth = Math.max(2.4, r * 0.07);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, row1);
  ctx.lineTo(cx - r * 0.18, row1);
  ctx.lineTo(cx - r * 0.18, row1 + r * 0.14);
  ctx.moveTo(cx + r * 0.62, row1);
  ctx.lineTo(cx + r * 0.18, row1);
  ctx.lineTo(cx + r * 0.18, row1 + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffc44d';
  ctx.beginPath();
  ctx.arc(cx, row1, r * 0.07, 0, Math.PI * 2);
  ctx.fill();

  // Altimeter: long needle hundreds, short needle thousands.
  gaugeBezel(ctx, cx + col, row1, r, 'ALT FT');
  gaugeTicks(ctx, cx + col, row1, r, 0, 1000, 100, true);
  gaugeNeedle(ctx, cx + col, row1, r * 0.6, -Math.PI / 2 + (feet % 10000) / 10000 * Math.PI * 2, '#ffc44d');
  gaugeNeedle(ctx, cx + col, row1, r, -Math.PI / 2 + (feet % 1000) / 1000 * Math.PI * 2);

  // Heading gyro.
  gaugeBezel(ctx, cx - col, row2, r, 'HEADING');
  ctx.save();
  ctx.translate(cx - col, row2);
  ctx.rotate(-plane.heading);
  ctx.font = `700 ${r * 0.34}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (const [label, a] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]]) {
    ctx.fillStyle = label === 'N' ? '#ffc44d' : '#e8e2d2';
    ctx.fillText(label, Math.sin(a) * r * 0.68, -Math.cos(a) * r * 0.68 + r * 0.12);
  }
  ctx.strokeStyle = 'rgba(232,226,210,0.7)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * r * 0.84, -Math.cos(a) * r * 0.84);
    ctx.lineTo(Math.sin(a) * r * 0.94, -Math.cos(a) * r * 0.94);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#ffc44d';
  ctx.beginPath();
  ctx.moveTo(cx - col - 5, row2 - r * 0.98);
  ctx.lineTo(cx - col + 5, row2 - r * 0.98);
  ctx.lineTo(cx - col, row2 - r * 0.8);
  ctx.closePath();
  ctx.fill();

  // Vertical speed.
  gaugeBezel(ctx, cx, row2, r, 'CLIMB');
  const fpm = plane.verticalSpeed * 196.85;
  gaugeTicks(ctx, cx, row2, r, -2000, 2000, 1000);
  gaugeNeedle(ctx, cx, row2, r, sweep(fpm, -2000, 2000));

  // Tachometer.
  gaugeBezel(ctx, cx + col, row2, r, 'RPM x100');
  gaugeTicks(ctx, cx + col, row2, r, 0, 28, 7);
  gaugeNeedle(ctx, cx + col, row2, r, sweep(plane.rpm * 26, 0, 28));

  // Warning lamps above the cluster.
  const lampY = panelTop + h * 0.028;
  drawLamp(ctx, cx - col, lampY, 'STALL', stalled && Math.sin(t * 10) > -0.2, '#ff5040');
  drawLamp(ctx, cx, lampY, 'FUEL', plane.fuel < 18, '#ffb84d');
  drawLamp(ctx, cx + col, lampY, 'FLAPS', plane.flaps > 0, '#5fd68a');
}

function gaugeTicks(ctx, cx, cy, r, min, max, step, altimeterStyle = false) {
  ctx.font = `600 ${Math.max(8, r * 0.24)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (let v = min; v <= max; v += step) {
    const a = altimeterStyle ? -Math.PI / 2 + (v / max) * Math.PI * 2 : sweep(v, min, max);
    ctx.strokeStyle = 'rgba(232,226,210,0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
    const label = altimeterStyle ? String(v / 100) : String(Math.abs(v) >= 1000 ? v / 1000 : v);
    ctx.fillStyle = 'rgba(232,226,210,0.9)';
    ctx.fillText(label, cx + Math.cos(a) * r * 0.63, cy + Math.sin(a) * r * 0.63 + r * 0.09);
  }
}

function drawLamp(ctx, cx, cy, label, lit, color) {
  ctx.fillStyle = lit ? color : 'rgba(70,64,54,0.9)';
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  const wdt = 64;
  ctx.beginPath();
  ctx.roundRect(cx - wdt / 2, cy - 11, wdt, 22, 5);
  ctx.fill();
  ctx.stroke();
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = lit ? '#241a10' : 'rgba(220,210,190,0.55)';
  ctx.fillText(label, cx, cy + 4);
}

function drawThrottleQuadrant(ctx, plane, w, h, panelTop) {
  const x = w * 0.778;
  const top = panelTop + h * 0.09;
  const height = h * 0.24;
  ctx.fillStyle = '#17140f';
  ctx.strokeStyle = 'rgba(232,190,130,0.4)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x - 34, top - 16, 118, height + 52, 10);
  ctx.fill();
  ctx.stroke();
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(232,222,200,0.85)';
  ctx.fillText('THROTTLE', x + 25, top - 2);
  // Slot and lever.
  ctx.fillStyle = '#0c0a08';
  ctx.beginPath();
  ctx.roundRect(x - 6, top + 10, 14, height, 7);
  ctx.fill();
  const leverY = top + 10 + (1 - plane.throttle) * height;
  ctx.strokeStyle = '#c9b896';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 1, top + 10 + height);
  ctx.lineTo(x + 1, leverY);
  ctx.stroke();
  ctx.fillStyle = '#26221c';
  ctx.strokeStyle = 'rgba(232,190,130,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x - 17, leverY - 11, 37, 22, 8);
  ctx.fill();
  ctx.stroke();
  // Fuel gauge beside the quadrant.
  const fx = x + 52;
  ctx.fillStyle = '#0c0a08';
  ctx.beginPath();
  ctx.roundRect(fx - 9, top + 10, 18, height, 6);
  ctx.fill();
  const fuelH = height * clamp(plane.fuel / 100, 0, 1);
  ctx.fillStyle = plane.fuel < 18 ? '#ff7040' : '#e8a33c';
  ctx.beginPath();
  ctx.roundRect(fx - 6, top + 10 + height - fuelH, 12, fuelH, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(232,222,200,0.85)';
  ctx.save();
  ctx.translate(fx + 17, top + 10 + height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('FUEL', 0, 0);
  ctx.restore();
  // Flap indicator.
  ctx.fillText(`FLAPS ${['UP', 'HALF', 'FULL'][plane.flaps]}`, x + 16, top + height + 30);
}

function drawYoke(ctx, plane, input, w, h, panelTop) {
  const cx = w / 2;
  const cy = h * 1.015 + input.pitch * h * 0.018;
  const r = Math.min(w, h) * 0.068;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(input.roll * 0.55 + plane.roll * 0.1);
  ctx.strokeStyle = '#17140f';
  ctx.lineWidth = r * 0.16;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI * 0.95, Math.PI * 2.05);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232,190,130,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI * 0.95, Math.PI * 2.05);
  ctx.stroke();
  ctx.fillStyle = '#26221c';
  ctx.beginPath();
  ctx.roundRect(-r * 0.42, -r * 0.2, r * 0.84, r * 0.4, 8);
  ctx.fill();
  ctx.font = `700 ${r * 0.3}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8a33c';
  ctx.fillText('VALE', 0, r * 0.11);
  ctx.restore();
  void panelTop;
}

export { lerp };
