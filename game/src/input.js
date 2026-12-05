// input.js — keyboard (+ mouse buttons live in the DOM). No gameplay here,
// only key state: held keys and edge-triggered presses.

export function createInput() {
  const held = new Set();
  const pressedQueue = new Set();
  let anyGesture = false;

  const KEYMAP = {
    ArrowUp: 'thrust', KeyW: 'thrust',
    ArrowDown: 'brake', KeyS: 'brake',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    KeyE: 'mine', KeyQ: 'scan', KeyT: 'trade',
    KeyP: 'pause', Escape: 'pause', KeyM: 'mute',
    Enter: 'confirm',
  };

  function onKeyDown(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!held.has(action)) pressedQueue.add(action);
    held.add(action);
    anyGesture = true;
  }
  function onKeyUp(e) {
    const action = KEYMAP[e.code];
    if (action) held.delete(action);
  }
  function onPointerDown() { anyGesture = true; }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', onPointerDown);

  return {
    isHeld(action) { return held.has(action); },
    // True once, on the frame the key went down. Consumed by the caller.
    pressed(action) {
      if (pressedQueue.has(action)) { pressedQueue.delete(action); return true; }
      return false;
    },
    consumeGesture() {
      const g = anyGesture;
      anyGesture = false;
      return g;
    },
    // Called once per sim step so a press is never seen twice.
    endStep() { pressedQueue.clear(); },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerDown);
    },
  };
}
