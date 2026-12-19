// Sorties over the vale: a ring run through the valley, mail drops onto
// village greens, a graded golden-hour landing, and free flight for the
// sheer pleasure of it. Each mission is a small state machine that watches
// the plane and keeps score; rendering lives elsewhere.

import { clamp, wrapAngle } from './util.js';
import { terrainHeight, RUNWAY } from './terrain.js';
import { placeAirborne, PLANE } from './physics.js';

export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    blurb: 'Thread eight harvest rings down the vale before the light goes.',
    detail: 'Bank early, mind your speed: tight turns bleed height.',
  },
  {
    id: 'mail',
    name: 'Mail Drop',
    blurb: 'Drop three mail crates onto the village greens. Lead the target!',
    detail: 'Press B to release. Low and slow drops true; high and fast drifts.',
  },
  {
    id: 'landing',
    name: 'Golden Landing',
    blurb: 'Bring her home onto the strip and grease it on for the clubhouse.',
    detail: 'Flaps with F, throttle with Shift/Ctrl. Sink under 200 ft/min wins.',
  },
  {
    id: 'free',
    name: 'Free Flight',
    blurb: 'No orders, no clock. The vale is yours until the fuel runs low.',
    detail: 'Take off from the strip and wander. Land anywhere you dare.',
  },
];

// Ring course: a flowing line that teaches bank, climb and descent in turn.
const RING_COURSE = [
  { x: -180, y: 210, z: -620, heading: -0.32 },
  { x: -560, y: 250, z: -1080, heading: -0.55 },
  { x: -880, y: 300, z: -1500, heading: -0.25 },
  { x: -760, y: 360, z: -2050, heading: 0.35 },
  { x: -240, y: 330, z: -2380, heading: 0.95 },
  { x: 380, y: 280, z: -2250, heading: 1.55 },
  { x: 760, y: 230, z: -1750, heading: 2.25 },
  { x: 520, y: 190, z: -1050, heading: 2.75 },
];
export const RING_RADIUS = 34;

const DROP_ZONES = [
  { x: 430, z: 300, name: 'Bramblewick green', radius: 46 },
  { x: -540, z: -980, name: 'Upper Ford green', radius: 46 },
  { x: 1050, z: 1180, name: 'Lakeside jetty', radius: 52 },
];

export function newMissionState(id) {
  const base = {
    id, time: 0, score: 0, done: false, failed: false,
    banner: '', bannerUntil: 0, lines: [], stars: 0,
    objective: null, // {x,y,z,label} for the HUD marker and minimap
  };
  if (id === 'rings') {
    base.rings = RING_COURSE.map((r) => ({ ...r, passed: false }));
    base.nextRing = 0;
    base.banner = 'Through the glowing ring!';
  } else if (id === 'mail') {
    base.zones = DROP_ZONES.map((z) => ({ ...z, y: terrainHeight(z.x, z.z), delivered: false, best: null }));
    base.cratesLeft = 5;
    base.crates = []; // falling crates {x,y,z,vx,vy,vz,landed,zone}
    base.banner = 'Drop a crate on the green — press B';
  } else if (id === 'landing') {
    base.banner = 'Final approach: land on the strip';
    base.graded = false;
  } else {
    base.banner = 'Free flight — enjoy the evening';
  }
  return base;
}

// Put the plane where the mission begins.
export function startMission(mission, plane) {
  if (mission.id === 'rings') {
    placeAirborne(plane, { x: 60, y: 205, z: 60, heading: -0.18, speed: 46, throttle: 0.72 });
  } else if (mission.id === 'mail') {
    placeAirborne(plane, { x: -60, y: 260, z: 1050, heading: 0.42, speed: 44, throttle: 0.68 });
  } else if (mission.id === 'landing') {
    placeAirborne(plane, { x: 26, y: 215, z: 1850, heading: 0, pitch: -0.055, speed: 33, throttle: 0.34 });
    plane.flaps = 1;
  }
  // Free flight starts parked on the strip (newPlaneState already did that).
  updateObjective(mission, plane);
}

function updateObjective(m, plane) {
  if (m.id === 'rings') {
    const ring = m.rings[m.nextRing];
    m.objective = ring ? { x: ring.x, y: ring.y, z: ring.z, label: `Ring ${m.nextRing + 1} of ${m.rings.length}` } : null;
  } else if (m.id === 'mail') {
    const zone = m.zones.find((z) => !z.delivered);
    m.objective = zone ? { x: zone.x, y: zone.y + 6, z: zone.z, label: zone.name } : null;
  } else if (m.id === 'landing') {
    m.objective = { x: 0, y: 14, z: -120, label: 'Touchdown zone' };
  } else {
    m.objective = null;
  }
  void plane;
}

// Release a mail crate from the belly hatch. Returns true if one went away.
export function dropCrate(m, plane) {
  if (m.id !== 'mail' || m.cratesLeft <= 0 || plane.onGround) return false;
  m.cratesLeft--;
  m.crates.push({
    x: plane.x, y: plane.y - 2, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed,
    vy: plane.verticalSpeed - 1,
    vz: -Math.cos(plane.heading) * plane.speed,
    landed: false, chute: 0, spin: Math.random() * 6.28,
  });
  return true;
}

// Advance the mission one step; `events` are physics flags, `say` shows a
// banner line, `chime` plays a success tone.
export function stepMission(m, plane, dt, events, say, chime) {
  if (m.done) return;
  m.time += dt;

  if (plane.crashed) {
    m.done = true;
    m.failed = true;
    m.lines = [plane.crashReason, 'The club will send the cart for the wreck.'];
    return;
  }

  if (m.id === 'rings') stepRings(m, plane, say, chime);
  else if (m.id === 'mail') stepMail(m, plane, dt, say, chime);
  else if (m.id === 'landing') stepLanding(m, plane, events, say, chime);

  updateObjective(m, plane);
}

function stepRings(m, plane, say, chime) {
  const ring = m.rings[m.nextRing];
  if (!ring) return;
  // Signed distance to the ring plane along its course heading.
  const nx = Math.sin(ring.heading);
  const nz = -Math.cos(ring.heading);
  const along = (plane.x - ring.x) * nx + (plane.z - ring.z) * nz;
  const was = ring.prevAlong ?? along;
  ring.prevAlong = along;
  if (was < 0 && along >= 0 && !plane.onGround) {
    const radial = Math.hypot(
      (plane.x - ring.x) - along * nx,
      plane.y - ring.y,
      (plane.z - ring.z) - along * nz,
    );
    if (radial <= RING_RADIUS) {
      ring.passed = true;
      m.nextRing++;
      const centreBonus = Math.round((1 - radial / RING_RADIUS) * 120);
      m.score += 300 + centreBonus;
      chime(m.nextRing);
      if (m.nextRing >= m.rings.length) {
        const timeBonus = Math.max(0, Math.round(2400 - m.time * 9));
        m.score += timeBonus;
        m.done = true;
        m.stars = m.score > 3600 ? 3 : m.score > 2900 ? 2 : 1;
        m.lines = [
          `All eight rings threaded in ${formatTime(m.time)}.`,
          `Time bonus ${timeBonus}. The vale applauds from the hedgerows.`,
        ];
      } else {
        say(`Ring ${m.nextRing} of ${m.rings.length} — ${radial < 12 ? 'dead centre!' : 'through!'}`);
      }
    } else if (radial <= RING_RADIUS * 2.1) {
      say('So close — circle back through the ring');
    }
  }
}

function stepMail(m, plane, dt, say, chime) {
  for (const crate of m.crates) {
    if (crate.landed) continue;
    crate.chute = Math.min(1, crate.chute + dt * 1.6);
    // Parachute drag kills forward speed and caps the descent.
    const dragK = 0.25 + crate.chute * 1.5;
    crate.vx -= crate.vx * dragK * dt;
    crate.vz -= crate.vz * dragK * dt;
    crate.vy = Math.max(crate.vy - 9.81 * dt * (1 - crate.chute * 0.82), -6.2);
    crate.x += (crate.vx + 3.4) * dt; // evening breeze pushes east
    crate.z += crate.vz * dt;
    crate.y += crate.vy * dt;
    const ground = terrainHeight(crate.x, crate.z);
    if (crate.y <= ground + 1) {
      crate.y = ground + 1;
      crate.landed = true;
      gradeCrate(m, crate, say, chime);
    }
  }
  const allDelivered = m.zones.every((z) => z.delivered);
  if (allDelivered) {
    m.score += Math.max(0, Math.round(1500 - m.time * 4)) + m.cratesLeft * 150;
    m.done = true;
    m.stars = m.score > 3200 ? 3 : m.score > 2300 ? 2 : 1;
    m.lines = [
      'Every village has its post before dark.',
      `${m.cratesLeft} crate${m.cratesLeft === 1 ? '' : 's'} to spare. Tea at the clubhouse.`,
    ];
  } else if (m.cratesLeft === 0 && m.crates.every((c) => c.landed)) {
    m.done = true;
    m.failed = true;
    m.lines = ['Out of crates with post still undelivered.', 'Someone will have to walk it over.'];
  }
  void plane;
}

function gradeCrate(m, crate, say, chime) {
  let nearest = null;
  let nearestDist = Infinity;
  for (const zone of m.zones) {
    const d = Math.hypot(crate.x - zone.x, crate.z - zone.z);
    if (d < nearestDist) { nearestDist = d; nearest = zone; }
  }
  if (nearest && nearestDist <= nearest.radius && !nearest.delivered) {
    nearest.delivered = true;
    nearest.best = nearestDist;
    const points = Math.round(700 + (1 - nearestDist / nearest.radius) * 500);
    m.score += points;
    chime(3);
    say(`${nearest.name}: delivered, ${Math.round(nearestDist)} m from the flag (+${points})`);
  } else if (nearest && nearestDist <= nearest.radius * 2.4) {
    m.score += 120;
    say(`Near miss at ${nearest.name} — ${Math.round(nearestDist)} m out`);
  } else {
    say('That crate is for the sheep, apparently');
  }
}

function stepLanding(m, plane, events, say, chime) {
  const td = events.touchedDown;
  if (!td || m.graded) return;
  if (!td.onStrip) {
    if (plane.onGround && plane.speed < 8) {
      m.done = true;
      m.failed = true;
      m.lines = ['Down safe, but not on the strip.', 'The farmer would like a word about his field.'];
    } else {
      say('That was not the strip — go around!');
    }
    return;
  }
  // Grade once she is rolling on the strip and staying there.
  if (plane.onGround && td.sink <= 3.2) {
    m.graded = true;
    const sinkFpm = Math.round(td.sink * 196.85);
    const sinkScore = clamp(1 - td.sink / 3.4, 0, 1) * 900;
    const centreScore = clamp(1 - td.centerOffset / RUNWAY.halfWidth, 0, 1) * 600;
    const zoneScore = td.alongStrip > -320 && td.alongStrip < 160 ? 500 : 180;
    const speedScore = clamp(1 - Math.abs(td.speed - 27) / 22, 0, 1) * 400;
    m.score = Math.round(sinkScore + centreScore + zoneScore + speedScore);
    m.stars = m.score > 2050 ? 3 : m.score > 1400 ? 2 : 1;
    m.done = true;
    chime(5);
    m.lines = [
      `Touchdown at ${sinkFpm} ft/min, ${td.centerOffset.toFixed(0)} m off centreline.`,
      sinkFpm < 120 ? 'A greaser. The clubhouse applauds.' : sinkFpm < 320 ? 'Firm but fair. She will forgive you.' : 'Arrived rather than landed, but home.',
    ];
  }
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export { PLANE };
export const wrap = wrapAngle;
