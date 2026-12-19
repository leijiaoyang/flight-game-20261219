// Flight model for the little mail plane: throttle, drag, lift and stall,
// coordinated turns, ground roll, touchdown grading, fuel and damage.
// Deliberately forgiving but honest: speed is life, bank costs altitude,
// and the ground always collects its debt.

import { clamp, lerp, wrapAngle, valueNoise } from './util.js';
import { terrainHeight, overRunway, FIELD_ELEVATION } from './terrain.js';
import { obstacleHeightAt } from './world.js';

export const PLANE = {
  stallSpeedClean: 23, // m/s, flaps up
  stallSpeedFlaps: 18.5,
  maxSpeed: 82,
  neverExceed: 92,
  gearHeight: 1.6, // fuselage datum above the wheels
};

export function newPlaneState() {
  return {
    x: 0, y: FIELD_ELEVATION + PLANE.gearHeight, z: 420, // on the strip, facing north
    heading: 0, pitch: 0, roll: 0,
    speed: 0, verticalSpeed: 0,
    throttle: 0, rpm: 0.12,
    flaps: 0, // 0 up, 1 half, 2 full
    brake: false,
    fuel: 100, damage: 0,
    onGround: true, airborneTime: 0,
    gLoad: 1, buffet: 0, slip: 0,
    crashed: false, crashReason: '',
    touchdown: null, // last landing report for the debrief
    distanceFlown: 0,
  };
}

// Place the plane airborne with a tidy trim, for mission starts and screenshots.
export function placeAirborne(p, { x, y, z, heading, pitch = 0, roll = 0, speed, throttle }) {
  p.x = x; p.y = y; p.z = z;
  p.heading = heading; p.pitch = pitch; p.roll = roll;
  p.speed = speed; p.throttle = throttle; p.rpm = 0.25 + throttle * 0.75;
  p.verticalSpeed = Math.sin(pitch) * speed;
  p.onGround = false; p.airborneTime = 1;
  return p;
}

export function stallSpeed(p) {
  return lerp(PLANE.stallSpeedClean, PLANE.stallSpeedFlaps, p.flaps / 2);
}

// Evening breeze from the west with gentle gusts that grow with altitude.
export function windAt(x, z, y, t) {
  const gust = valueNoise(t * 14 + x * 0.01, z * 0.01, 60, 5) - 0.5;
  const base = 3.2 + clamp(y / 220, 0, 2.4);
  return { x: base + gust * 3.4, z: 1.1 + gust * 1.6, speed: base, gust };
}

// One physics step. `input` carries pitch/roll demands in [-1, 1] plus
// throttle direction; returns event flags the game layer reacts to.
export function stepPlane(p, input, dt, t) {
  const events = { stalled: false, touchedDown: null, crashed: false, scraped: false };
  if (p.crashed) return events;

  // Throttle lever moves, engine spools after it.
  p.throttle = clamp(p.throttle + input.throttleRate * dt, 0, 1);
  const targetRpm = p.fuel > 0 ? 0.14 + p.throttle * 0.86 : 0;
  p.rpm += clamp(targetRpm - p.rpm, -dt * 0.55, dt * 0.8);

  const groundY = terrainHeight(p.x, p.z);
  const agl = p.y - PLANE.gearHeight - groundY;
  const vStall = stallSpeed(p);
  const liftRatio = clamp(p.speed / vStall, 0, 1.6);

  if (p.onGround) {
    stepGroundRoll(p, input, dt, groundY, liftRatio, events);
  } else {
    stepAirborne(p, input, dt, t, agl, liftRatio, events);
  }

  // Fuel burn follows the throttle; an empty tank means a quiet glide home.
  if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - dt * (0.05 + p.throttle * p.throttle * 0.30));

  // Overspeed shakes the airframe and, held long enough, bends it.
  if (p.speed > PLANE.neverExceed) {
    p.buffet = Math.min(1, p.buffet + dt * 2);
    p.damage = Math.min(100, p.damage + dt * 4);
  }
  if (p.damage >= 100 && !p.crashed) {
    p.crashed = true;
    p.crashReason = 'The airframe gave up under the strain.';
    events.crashed = true;
  }
  return events;
}

function stepGroundRoll(p, input, dt, groundY, liftRatio, events) {
  const thrust = p.rpm * 6.4;
  const drag = 0.0016 * p.speed * p.speed + (p.brake ? 3.4 : 0.35);
  p.speed = Math.max(0, p.speed + (thrust - drag) * dt);

  // Rudder steering works once there is airflow; the tailwheel does the rest.
  const steerAuthority = clamp(p.speed / 14, 0.25, 1);
  p.heading = wrapAngle(p.heading + input.roll * 0.42 * steerAuthority * dt * (p.speed > 0.4 ? 1 : 0));
  p.roll = lerp(p.roll, input.roll * 0.03 * clamp(p.speed / 20, 0, 1), dt * 6);

  // Rotate: pulling back past flying speed lifts her off, gently or not.
  const wantPitch = input.pitch > 0.25 ? (input.pitch - 0.25) * 0.32 : 0;
  p.pitch = lerp(p.pitch, wantPitch, dt * 3.2);
  const flying = liftRatio > 1.02 && p.pitch > 0.045;
  const forced = p.speed > stallSpeed(p) * 1.35; // she will not stay down forever

  p.x += Math.sin(p.heading) * p.speed * dt;
  p.z += -Math.cos(p.heading) * p.speed * dt;
  p.y = terrainHeight(p.x, p.z) + PLANE.gearHeight;
  p.verticalSpeed = 0;
  p.gLoad = 1;
  p.buffet = p.speed > 6 ? 0.08 : 0;

  if (flying || forced) {
    p.onGround = false;
    p.airborneTime = 0;
    p.verticalSpeed = Math.sin(Math.max(p.pitch, 0.06)) * p.speed;
    p.touchdown = null;
  }
  // Rolling into a building at speed ends the argument.
  const roof = obstacleHeightAt(p.x, p.z);
  if (roof > p.y && p.speed > 7) {
    p.crashed = true;
    p.crashReason = 'You taxied straight into a building.';
    events.crashed = true;
  }
}

function stepAirborne(p, input, dt, t, agl, liftRatio, events) {
  p.airborneTime += dt;
  const authority = clamp(p.speed / 34, 0.32, 1.15); // controls bite with airflow

  // Pitch and roll answer the stick; the nose drops by itself in a stall.
  const stalled = liftRatio < 1;
  events.stalled = stalled;
  let pitchRate = input.pitch * 0.85 * authority;
  if (stalled) pitchRate -= (1 - liftRatio) * 1.15;
  p.pitch = clamp(p.pitch + pitchRate * dt, -1.05, 0.85);

  const rollRate = input.roll * 2.1 * authority;
  p.roll = clamp(p.roll + rollRate * dt, -1.85, 1.85);
  // A touch of spiral stability: hands off, she slowly levels her wings.
  if (Math.abs(input.roll) < 0.05) p.roll = lerp(p.roll, 0, dt * 0.35);

  // Coordinated turn: bank tilts the lift, heading follows.
  const turnRate = (9.81 * Math.tan(clamp(p.roll, -1.25, 1.25))) / Math.max(p.speed, 16);
  p.heading = wrapAngle(p.heading + turnRate * dt * clamp(liftRatio, 0.25, 1));
  p.slip = lerp(p.slip, -Math.sin(p.roll) * 0.35, dt * 2);

  // Energy: thrust fights drag, gravity trades height for speed and back.
  const thrust = p.rpm * 7.6;
  const parasite = 0.00105 * p.speed * p.speed;
  const induced = 26 / Math.max(p.speed * p.speed, 120) * (1 + Math.tan(clamp(p.roll, -1.2, 1.2)) ** 2);
  const flapDrag = p.flaps * 0.42;
  const brakeDrag = p.brake ? 1.1 : 0;
  const gravityAlongPath = -9.81 * Math.sin(p.pitch);
  p.speed = clamp(
    p.speed + (thrust - parasite - induced - flapDrag - brakeDrag + gravityAlongPath) * dt,
    4, 118,
  );

  // Vertical motion: flight path plus the sink a stalled wing cannot prevent.
  const stallSink = stalled ? (1 - liftRatio) * 13 : 0;
  const liftSink = Math.max(0, (1 - Math.cos(clamp(p.roll, -1.3, 1.3))) * 2.2) * clamp(30 / p.speed, 0.4, 1.4);
  p.verticalSpeed = Math.sin(p.pitch) * p.speed - stallSink - liftSink;
  p.gLoad = clamp(1 / Math.max(Math.cos(clamp(p.roll, -1.35, 1.35)), 0.28) * clamp(liftRatio, 0, 1.25), 0.2, 4.2);
  p.buffet = stalled ? clamp((1 - liftRatio) * 2.4, 0.25, 1) : Math.max(0, p.buffet - dt * 2.5);

  const wind = windAt(p.x, p.z, p.y, t);
  const vx = Math.sin(p.heading) * Math.cos(p.pitch) * p.speed + wind.x;
  const vz = -Math.cos(p.heading) * Math.cos(p.pitch) * p.speed + wind.z;
  p.x += vx * dt;
  p.z += vz * dt;
  p.y += p.verticalSpeed * dt;
  p.distanceFlown += p.speed * dt;

  // Ground contact: a landing, a scrape, or a crash, judged by sink and bank.
  const groundY = terrainHeight(p.x, p.z);
  const roof = obstacleHeightAt(p.x, p.z);
  const floorY = Math.max(groundY, roof > -Infinity ? roof : groundY);
  if (p.y - PLANE.gearHeight <= floorY) {
    gradeTouchdown(p, floorY, roof, events);
  }
  // Tree strike at low level: damage and a nasty jolt, not always fatal.
  if (agl < 11 && agl > 0 && p.speed > 20 && valueNoise(p.x, p.z, 26, 91) > 0.86) {
    p.damage = Math.min(100, p.damage + dt * 26);
    p.buffet = 0.7;
    events.scraped = true;
  }
}

function gradeTouchdown(p, floorY, roof, events) {
  const sink = -p.verticalSpeed;
  const bank = Math.abs(p.roll);
  const onStrip = overRunway(p.x, p.z);
  const report = {
    sink, speed: p.speed, bank, onStrip,
    centerOffset: Math.abs(p.x), alongStrip: p.z,
    headingError: Math.abs(wrapAngle(p.heading)) < Math.PI / 2
      ? Math.abs(wrapAngle(p.heading))
      : Math.abs(wrapAngle(p.heading - Math.PI)),
  };
  events.touchedDown = report;
  p.touchdown = report;

  const hitRoof = roof > -Infinity && floorY === roof && roof > terrainHeight(p.x, p.z) + 2;
  if (hitRoof || sink > 6.5 || bank > 0.62 || p.pitch < -0.34) {
    p.crashed = true;
    p.crashReason = hitRoof
      ? 'You came down on a rooftop.'
      : sink > 6.5
        ? 'The ground arrived all at once.'
        : 'A wingtip dug in and she cartwheeled.';
    p.y = floorY + PLANE.gearHeight;
    events.crashed = true;
    return;
  }
  // A survivable arrival: firm ones cost damage and bounce a little.
  if (sink > 3.2) {
    p.damage = Math.min(100, p.damage + (sink - 3.2) * 9);
    p.verticalSpeed = sink * 0.28; // bounce
    p.y = floorY + PLANE.gearHeight + 0.4;
    p.pitch = Math.max(p.pitch, 0.02);
    return;
  }
  p.onGround = true;
  p.y = floorY + PLANE.gearHeight;
  p.verticalSpeed = 0;
  p.pitch = Math.min(p.pitch, 0.05);
  p.roll = lerp(p.roll, 0, 0.7);
  if (!onStrip && p.speed > 26) p.damage = Math.min(100, p.damage + 6); // rough field
}
