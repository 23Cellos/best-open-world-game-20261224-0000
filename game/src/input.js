// Keyboard, mouse and touch input in one place. Movement comes from held
// keys or the touch joystick vector; one-shot actions (attack, interact,
// pause…) are queued as flags and consumed once per frame by main, so a
// press between frames is never lost or double-counted.

export const ACT = {
  attack: 1, interact: 2, pause: 4, help: 8, inventory: 16,
  berry: 32, potion: 64, mount: 128, mute: 256, confirm: 512,
};

const MOVE_KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
};

export function createInput(canvas) {
  const held = new Set();
  let queued = 0;
  let mouseX = 0, mouseY = 0, mouseSeen = false, mouseDown = false;
  let joy = { x: 0, y: 0, active: false };
  let sprintTouch = false;
  let attackHeld = false;

  window.addEventListener('keydown', (e) => {
    if (MOVE_KEYS[e.code]) { held.add(MOVE_KEYS[e.code]); e.preventDefault(); return; }
    if (e.repeat) return;
    switch (e.code) {
      case 'ShiftLeft': case 'ShiftRight': held.add('sprint'); break;
      case 'Space': case 'KeyJ': queued |= ACT.attack; e.preventDefault(); break;
      case 'MouseClick': break;
      case 'KeyE': case 'Enter': queued |= ACT.interact; break;
      case 'KeyP': case 'Escape': queued |= ACT.pause; break;
      case 'KeyH': case 'Slash': queued |= ACT.help; break;
      case 'KeyI': case 'Tab': queued |= ACT.inventory; if (e.code === 'Tab') e.preventDefault(); break;
      case 'Digit1': queued |= ACT.berry; break;
      case 'Digit2': queued |= ACT.potion; break;
      case 'KeyR': queued |= ACT.mount; break;
      case 'KeyM': queued |= ACT.mute; break;
      case 'KeyF': queued |= ACT.attack; break;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (MOVE_KEYS[e.code]) held.delete(MOVE_KEYS[e.code]);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') held.delete('sprint');
  });
  window.addEventListener('blur', () => { held.clear(); mouseDown = false; attackHeld = false; });

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouseX = e.clientX - r.left; mouseY = e.clientY - r.top; mouseSeen = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') {
      const r = canvas.getBoundingClientRect();
      mouseX = e.clientX - r.left; mouseY = e.clientY - r.top; mouseSeen = true;
      if (e.button === 0) { mouseDown = true; queued |= ACT.attack; }
    }
  });
  window.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') mouseDown = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Touch joystick: a floating stick on the left half of the screen.
  const joyBase = document.getElementById('joy-base');
  const joyKnob = document.getElementById('joy-knob');
  let joyId = null, joyOx = 0, joyOy = 0;
  function joyStart(e) {
    if (joyId !== null) return;
    joyId = e.pointerId; joyOx = e.clientX; joyOy = e.clientY; joy.active = true;
    if (joyBase) { joyBase.style.display = 'block'; joyBase.style.left = (joyOx - 55) + 'px'; joyBase.style.top = (joyOy - 55) + 'px'; }
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* synthetic/stale pointer: window-level moves still track */ }
  }
  function joyMove(e) {
    if (e.pointerId !== joyId) return;
    let dx = e.clientX - joyOx, dy = e.clientY - joyOy;
    const len = Math.hypot(dx, dy), max = 52;
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    joy.x = dx / max; joy.y = dy / max;
    if (Math.hypot(joy.x, joy.y) < 0.14) { joy.x = 0; joy.y = 0; }
    if (joyKnob) joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  function joyEnd(e) {
    if (e.pointerId !== joyId) return;
    joyId = null; joy.active = false; joy.x = 0; joy.y = 0;
    if (joyBase) joyBase.style.display = 'none';
    if (joyKnob) joyKnob.style.transform = 'translate(0px,0px)';
  }
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') joyStart(e); });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') joyMove(e); });
  canvas.addEventListener('pointerup', joyEnd);
  canvas.addEventListener('pointercancel', joyEnd);

  function bindButton(id, flag, toggleSprint = false) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (toggleSprint) { sprintTouch = !sprintTouch; el.classList.toggle('on', sprintTouch); }
      else {
        queued |= flag;
        if (flag === ACT.attack) attackHeld = true; // hold-to-swing on touch
      }
    });
    if (flag === ACT.attack) {
      const release = () => { attackHeld = false; };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('pointerleave', release);
    }
  }
  bindButton('btn-attack', ACT.attack);
  bindButton('btn-interact', ACT.interact);
  bindButton('btn-heal', ACT.potion);
  bindButton('btn-sprint', 0, true);

  return {
    movement() {
      let x = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      let y = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
      if (joy.active) { x = joy.x; y = joy.y; }
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      return { x, y, len: Math.min(1, len) };
    },
    sprinting() { return held.has('sprint') || sprintTouch; },
    mouse() { return { x: mouseX, y: mouseY, seen: mouseSeen, down: mouseDown }; },
    attackHeld: () => attackHeld,
    take() { const t = queued; queued = 0; return t; },
    /** Touch without a mouse: face the move direction. */
    usingTouch: () => joy.active,
  };
}
