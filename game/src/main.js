// Amber Vale Air Mail: a golden-hour flight game over one small valley.
// This file glues everything together: screens (title, flying, debrief),
// the frame loop, particles, and the staged states used for screenshots.

import { Controls } from './input.js';
import { SoundBank } from './audio.js';
import { newPlaneState, stepPlane, placeAirborne } from './physics.js';
import { MISSIONS, newMissionState, startMission, stepMission, dropCrate } from './missions.js';
import {
  makeCamera, drawSky, drawTerrain, drawRunway, drawScenery,
  drawClouds, drawRings, drawDropZones, drawCrates, drawParticles,
} from './render.js';
import { drawChasePlane, drawCockpit } from './aircraft.js';
import {
  drawHud, drawTitleScreen, drawDebrief, drawHelpOverlay, drawPauseOverlay, titleCardRects,
} from './hud.js';
import { terrainHeight } from './terrain.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const controls = new Controls(canvas);
const sound = new SoundBank();

const game = {
  screen: 'title', // title | flying | debrief
  selected: 0,
  plane: newPlaneState(),
  mission: newMissionState('rings'),
  cameraMode: 'chase', // chase | cockpit
  cam: null,
  t: 0,
  paused: false,
  help: false,
  stalled: false,
  banner: '',
  bannerUntil: 0,
  particles: [],
  debriefAt: 0,
  input: { pitch: 0, roll: 0, throttleRate: 0, brake: false },
  shot: null,
};

function say(text, seconds = 3.2) {
  game.banner = text;
  game.bannerUntil = game.t + seconds;
  statusLine.textContent = text;
}

function beginMission(index) {
  game.selected = index;
  game.plane = newPlaneState();
  game.mission = newMissionState(MISSIONS[index].id);
  startMission(game.mission, game.plane);
  game.screen = 'flying';
  game.paused = false;
  game.help = false;
  game.particles = [];
  game.debriefAt = 0;
  say(game.mission.banner, 4);
  sound.unlock();
  sound.click();
}

function handleAction(action) {
  sound.unlock();
  if (game.help) {
    if (action === 'help' || action === 'back' || action === 'confirm') game.help = false;
    return;
  }
  if (game.screen === 'title') {
    if (action.startsWith('mission')) beginMission(Number(action.slice(-1)) - 1);
    else if (action === 'confirm') beginMission(game.selected);
    else if (action === 'help') game.help = true;
    return;
  }
  if (game.screen === 'debrief') {
    if (action === 'confirm' || action === 'restart') beginMission(game.selected);
    else if (action === 'back') game.screen = 'title';
    return;
  }
  // Flying.
  switch (action) {
    case 'flaps':
      game.plane.flaps = (game.plane.flaps + 1) % 3;
      say(`Flaps ${['up', 'half', 'full'][game.plane.flaps]}`, 1.4);
      sound.click();
      break;
    case 'drop':
      if (dropCrate(game.mission, game.plane)) {
        say('Mail away!', 1.8);
        sound.tone(392, 0.3, 'triangle', 0.1);
      }
      break;
    case 'camera':
      game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
      sound.click();
      break;
    case 'pause':
      game.paused = !game.paused;
      break;
    case 'restart':
      beginMission(game.selected);
      break;
    case 'help':
      game.help = true;
      break;
    case 'mute':
      sound.setMuted(!sound.muted);
      say(sound.muted ? 'Sound off' : 'Sound on', 1.4);
      break;
    case 'mousesteer':
      controls.mouseSteer = !controls.mouseSteer;
      say(controls.mouseSteer ? 'Mouse steering on' : 'Mouse steering off', 1.8);
      break;
    case 'back':
      game.screen = 'title';
      break;
    default:
      break;
  }
}

canvas.addEventListener('pointerdown', (event) => {
  sound.unlock();
  if (game.screen !== 'title') return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const cards = titleCardRects(rect.width, rect.height);
  const hit = cards.findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
  if (hit >= 0) beginMission(hit);
});

// --- Particles: wingtip trails, exhaust, touchdown smoke --------------------
function emitParticles(dt) {
  const p = game.plane;
  const rightX = Math.cos(p.heading);
  const rightZ = Math.sin(p.heading);
  // Contrails when she is working hard in a turn.
  if (!p.onGround && p.gLoad > 1.55 && p.speed > 34) {
    for (const side of [-1, 1]) {
      game.particles.push({
        x: p.x + rightX * side * 9.4,
        y: p.y + 0.6,
        z: p.z + rightZ * side * 9.4,
        vx: 0, vy: -0.4, vz: 0,
        size: 0.8, alpha: 0.34, tone: '255,246,230', life: 1.5,
      });
    }
  }
  // Exhaust puffs at high throttle.
  if (p.rpm > 0.55 && Math.random() < dt * 22) {
    game.particles.push({
      x: p.x - Math.sin(p.heading) * 2.5,
      y: p.y - 0.7,
      z: p.z + Math.cos(p.heading) * 2.5,
      vx: -Math.sin(p.heading) * 4, vy: -1.2, vz: Math.cos(p.heading) * 4,
      size: 0.55, alpha: 0.2, tone: '120,110,104', life: 0.9,
    });
  }
  // Dust and grass on the ground roll.
  if (p.onGround && p.speed > 9 && Math.random() < dt * 30) {
    game.particles.push({
      x: p.x + (Math.random() - 0.5) * 3,
      y: p.y - 1.2,
      z: p.z + (Math.random() - 0.5) * 3,
      vx: (Math.random() - 0.5) * 2, vy: 1.4, vz: (Math.random() - 0.5) * 2,
      size: 0.9, alpha: 0.26, tone: '196,172,128', life: 1.1,
    });
  }
}

function stepParticles(dt) {
  for (const particle of game.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.size += dt * 2.4;
    particle.alpha *= Math.exp(-dt * 1.7);
  }
  game.particles = game.particles.filter((particle) => particle.life > 0 && particle.alpha > 0.01);
  if (game.particles.length > 420) game.particles.splice(0, game.particles.length - 420);
}

// --- Frame step -------------------------------------------------------------
function stepFlying(dt) {
  const input = controls.sample(dt);
  input.brake = input.brake;
  game.plane.brake = input.brake;
  game.input = input;
  const events = stepPlane(game.plane, input, dt, game.t);
  game.stalled = events.stalled;
  if (events.touchedDown && !game.plane.crashed) {
    sound.thud(Math.min(1, events.touchedDown.sink / 5));
    if (events.touchedDown.onStrip) say('Down on the strip', 2);
  }
  if (events.crashed) sound.thud(1);
  if (events.scraped) sound.thud(0.4);
  stepMission(game.mission, game.plane, dt, events, say, (step) => sound.chime(step));
  emitParticles(dt);
  sound.update(game.plane.rpm, game.plane.speed, game.stalled, game.t);

  if (game.mission.done && !game.debriefAt) {
    game.debriefAt = game.t + 2.4; // let the moment land before the paperwork
  }
  if (game.debriefAt && game.t >= game.debriefAt) {
    game.screen = 'debrief';
    game.debriefAt = 0;
  }
  // Safety net: a plane that somehow ends up under the world is recovered.
  const floor = terrainHeight(game.plane.x, game.plane.z);
  if (game.plane.y < floor - 30) game.plane.y = floor + 40;
}

function draw(w, h) {
  const mode = game.screen === 'title' ? 'scenic' : game.cameraMode;
  game.cam = makeCamera(game.plane, mode, w, h, game.t);
  drawSky(ctx, game.cam, game.t);
  drawClouds(ctx, game.cam, game.t);
  drawTerrain(ctx, game.cam);
  drawRunway(ctx, game.cam, game.plane, game.t);
  drawScenery(ctx, game.cam, game.t);
  if (game.screen !== 'title') {
    drawDropZones(ctx, game.cam, game.mission, game.t);
    drawRings(ctx, game.cam, game.mission, game.t);
    drawCrates(ctx, game.cam, game.mission, game.t);
  }
  drawParticles(ctx, game.cam, game.particles);

  if (game.screen === 'title') {
    drawTitleScreen(ctx, w, h, game.selected, game.t);
  } else {
    if (game.cameraMode === 'chase') drawChasePlane(ctx, game.plane, game.input, w, h, game.t);
    else drawCockpit(ctx, game.plane, game.input, w, h, game.t, game.stalled);
    drawHud(ctx, game, w, h);
    if (game.screen === 'debrief') drawDebrief(ctx, game.mission, game.plane, w, h);
    if (game.paused) drawPauseOverlay(ctx, w, h);
  }
  if (game.help) drawHelpOverlay(ctx, w, h);
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

let lastTime = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  for (const action of controls.drainEvents()) {
    if (action !== 'pointer') handleAction(action);
  }
  if (!game.shot) {
    game.t += dt;
    if (game.screen === 'flying' && !game.paused && !game.help) {
      // Two half-steps keep the ground handling honest at low frame rates.
      stepFlying(dt / 2);
      stepFlying(dt / 2);
    }
    stepParticles(dt);
  }
  draw(window.innerWidth, window.innerHeight);
}

// --- Staged screenshot states ------------------------------------------------
// ?shot=1..4 freezes a real game state so the entry screenshots are honest
// renders of the game itself: cover chase shot, cockpit final, title board,
// and a mail crate under its parachute.
function stageShot(which) {
  game.shot = which;
  game.t = 12.4;
  if (which === 1) {
    game.screen = 'flying';
    game.cameraMode = 'chase';
    game.mission = newMissionState('rings');
    game.mission.nextRing = 1;
    game.mission.rings[0].passed = true;
    game.mission.score = 420;
    game.mission.time = 38;
    game.plane = newPlaneState();
    placeAirborne(game.plane, {
      x: -300, y: 245, z: -700, heading: -0.36, pitch: 0.035, roll: -0.52,
      speed: 52, throttle: 0.78,
    });
    game.plane.fuel = 74;
    game.plane.gLoad = 1.14;
    game.input = { pitch: 0.18, roll: -0.55, throttleRate: 0, brake: false };
    game.banner = 'Ring 2 of 8 — through the glow!';
    game.bannerUntil = game.t + 10;
    // A short contrail history behind the wingtips.
    for (let i = 0; i < 26; i++) {
      const back = 36 + i * 7.5;
      for (const side of [-1, 1]) {
        game.particles.push({
          x: game.plane.x - Math.sin(game.plane.heading) * back + Math.cos(game.plane.heading) * side * 9.4,
          y: game.plane.y + 0.6 - i * 0.12,
          z: game.plane.z + Math.cos(game.plane.heading) * back + Math.sin(game.plane.heading) * side * 9.4,
          vx: 0, vy: 0, vz: 0,
          size: 0.55 + i * 0.07, alpha: 0.22 * (1 - i / 30), tone: '255,246,230', life: 9,
        });
      }
    }
  } else if (which === 2) {
    game.screen = 'flying';
    game.cameraMode = 'cockpit';
    game.mission = newMissionState('landing');
    game.mission.time = 74;
    game.plane = newPlaneState();
    placeAirborne(game.plane, {
      x: 9, y: 128, z: 1080, heading: 0.012, pitch: -0.11, roll: 0.04,
      speed: 32, throttle: 0.34,
    });
    game.plane.flaps = 2;
    game.plane.fuel = 63;
    game.plane.verticalSpeed = -3.4;
    game.input = { pitch: 0.12, roll: 0.08, throttleRate: 0, brake: false };
    game.banner = 'Final approach — two red, two white';
    game.bannerUntil = game.t + 10;
  } else if (which === 3) {
    game.screen = 'title';
    game.selected = 0;
    game.plane = newPlaneState();
  } else if (which === 4) {
    game.screen = 'flying';
    game.cameraMode = 'chase';
    game.mission = newMissionState('mail');
    game.mission.score = 1240;
    game.mission.time = 96;
    game.mission.zones[0].delivered = false;
    game.mission.cratesLeft = 3;
    game.plane = newPlaneState();
    placeAirborne(game.plane, {
      x: 150, y: 265, z: 700, heading: 0.62, pitch: 0.02, roll: 0.55,
      speed: 43, throttle: 0.66,
    });
    game.plane.fuel = 58;
    game.input = { pitch: 0.1, roll: 0.4, throttleRate: 0, brake: false };
    // One crate already away, swinging under its canopy toward the green.
    game.mission.crates.push({
      x: 235, y: 180, z: 500, vx: 6, vy: -6, vz: -8,
      landed: false, chute: 1, spin: 1.7,
    });
    game.banner = 'Mail away — Bramblewick green below!';
    game.bannerUntil = game.t + 10;
  }
  // Objective markers need one mission step to settle.
  stepMission(game.mission, game.plane, 0.0001, {}, () => {}, () => {});
}

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) stageShot(Number(shotParam));

// Exposed for scripted playtests; harmless in normal play.
window.__amberVale = game;

requestAnimationFrame(frame);
