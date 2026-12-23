// NEON VELOCITY — keyboard state with edge detection.
// Pressed edges fire once; held state is polled by physics and AI.
export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.onKey = null; // callback for menu-level keys
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = normalize(e);
      if (!k) return;
      this.down.add(k);
      this.pressed.add(k);
      if (this.onKey) this.onKey(k, e);
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      const k = normalize(e);
      if (k) this.down.delete(k);
    });
    addEventListener('blur', () => { this.down.clear(); this.pressed.clear(); });
  }
  isDown(...keys) { return keys.some((k) => this.down.has(k)); }
  wasPressed(...keys) { return keys.some((k) => this.pressed.has(k)); }
  endFrame() { this.pressed.clear(); }
}
function normalize(e) {
  const k = e.key.toLowerCase();
  if (k === ' ') return ' ';
  if (k === 'shift') return 'shift';
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') return 'shift';
  return k;
}