// Keyboard and mouse controls. Held keys become smooth pitch/roll/throttle
// demands; one-shot actions (flaps, camera, drop, pause) queue up as events
// the main loop drains each frame.

import { clamp } from './util.js';

export class Controls {
  constructor(canvas) {
    this.keys = new Set();
    this.events = [];
    this.mouseSteer = false;
    this.mouseX = 0; // -1..1 from screen centre
    this.mouseY = 0;
    this.pitchDemand = 0;
    this.rollDemand = 0;

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
      if (!e.repeat) {
        const action = ACTION_KEYS[code];
        if (action) this.events.push(action);
      }
      this.keys.add(code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      this.mouseY = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    });
    canvas.addEventListener('pointerdown', () => this.events.push('pointer'));
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  // Smooth demands for this frame. Stick convention: pull back (Down/S) to
  // climb, push forward (Up/W) to descend, like a real yoke.
  sample(dt) {
    const k = this.keys;
    let pitch = 0;
    let roll = 0;
    if (k.has('ArrowDown') || k.has('KeyS')) pitch += 1;
    if (k.has('ArrowUp') || k.has('KeyW')) pitch -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) roll += 1;
    if (k.has('ArrowLeft') || k.has('KeyA')) roll -= 1;
    if (this.mouseSteer) {
      roll += clamp(this.mouseX * 1.7, -1, 1);
      pitch += clamp(this.mouseY * 1.7, -1, 1); // mouse down = pull = climb
    }
    // Ease toward the demand so taps are gentle and holds are decisive.
    const ease = 1 - Math.exp(-dt * 9);
    this.pitchDemand += (clamp(pitch, -1, 1) - this.pitchDemand) * ease;
    this.rollDemand += (clamp(roll, -1, 1) - this.rollDemand) * ease;

    let throttleRate = 0;
    if (k.has('ShiftLeft') || k.has('ShiftRight') || k.has('Equal')) throttleRate += 0.85;
    if (k.has('ControlLeft') || k.has('ControlRight') || k.has('Minus')) throttleRate -= 0.85;

    return {
      pitch: this.pitchDemand,
      roll: this.rollDemand,
      throttleRate,
      brake: k.has('Space'),
    };
  }
}

const ACTION_KEYS = {
  KeyF: 'flaps',
  KeyB: 'drop',
  KeyC: 'camera',
  KeyR: 'restart',
  KeyP: 'pause',
  KeyH: 'help',
  KeyM: 'mute',
  KeyT: 'mousesteer',
  Enter: 'confirm',
  Digit1: 'mission1',
  Digit2: 'mission2',
  Digit3: 'mission3',
  Digit4: 'mission4',
  Escape: 'back',
};
