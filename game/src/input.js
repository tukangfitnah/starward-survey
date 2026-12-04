// Starward Survey — input.js
// Keyboard + mouse, nothing else. Each frame main.js reads a control snapshot:
// held keys (thrust/turn/brake/scan/mine), edge actions (confirm, pause, dock keys,
// station keys, upgrade keys), and the latest click in world coordinates (the
// renderer converts screen pixels to world units for us via toWorld).

export const ACTION_CONFIRM = 1 << 0;
export const ACTION_PAUSE = 1 << 1;
export const ACTION_CONTINUE = 1 << 2;
export const ACTION_MUTE = 1 << 3;

const KEYMAP = {
  KeyW: 'thrust', ArrowUp: 'thrust',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyE: 'scan',
  KeyF: 'mine',
};

export function createInput(canvas, toWorld) {
  const held = new Set();
  const pressed = new Set(); // edge: consumed by takeActions
  let click = null; // {x, y} world coords, consumed by takeClick
  let clickScreen = null;

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    held.add(e.code);
  }
  function onKeyUp(e) { held.delete(e.code); }
  function onMouseDown(e) {
    const rect = canvas.getBoundingClientRect();
    const sx = (e.clientX - rect.left) * (1280 / rect.width);
    const sy = (e.clientY - rect.top) * (720 / rect.height);
    clickScreen = { x: sx, y: sy };
    click = toWorld ? toWorld(sx, sy) : { x: sx, y: sy };
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);

  // One consumer per frame: returns the edge actions, the one-shot keys pressed
  // since the last call (KeyT, KeyR, KeyV, Digit1..5, KeyD...), and clears both.
  function takeActions() {
    let actions = 0;
    if (pressed.has('Enter') || pressed.has('Space')) actions |= ACTION_CONFIRM;
    if (pressed.has('KeyP') || pressed.has('Escape')) actions |= ACTION_PAUSE;
    if (pressed.has('KeyC')) actions |= ACTION_CONTINUE;
    if (pressed.has('KeyM')) actions |= ACTION_MUTE;
    const keys = [...pressed];
    pressed.clear();
    return { actions, keys };
  }

  function takeClick() {
    const c = click; click = null;
    const s = clickScreen; clickScreen = null;
    return c ? { world: c, screen: s } : null;
  }

  function controls() {
    return {
      thrust: held.has('KeyW') || held.has('ArrowUp'),
      turn: (held.has('KeyA') || held.has('ArrowLeft') ? -1 : 0) + (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0),
      brake: held.has('KeyS') || held.has('ArrowDown'),
      scan: held.has('KeyE'),
      mine: held.has('KeyF'),
    };
  }

  function destroy() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('mousedown', onMouseDown);
  }

  return { takeActions, takeClick, controls, destroy };
}
