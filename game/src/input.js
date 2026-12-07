// Keyboard and mouse state, translated into one human intent per frame: move, sprint, aim,
// and edge-triggered actions (pass / through / lob / tackle / slide / switch / press-call),
// plus the hold-to-charge shot shared by Space and the mouse button.

import { clamp } from './random.js';

const CHARGE_SECONDS = 0.95; // hold time for a full-power shot

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set(); // keys that went down since the last frame
  const mouse = { x: 640, y: 360, down: false, seen: false, downAt: 0 };
  const clicks = []; // {x, y, button, held} completed mouse presses this frame
  let spaceDownAt = -1;
  let now = 0;

  const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);

  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
    if (e.code === 'Space' && spaceDownAt < 0) spaceDownAt = now;
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Space') spaceDownAt = -1;
  });
  window.addEventListener('blur', () => {
    keys.clear();
    mouse.down = false;
    spaceDownAt = -1;
  });

  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: clamp(((e.clientX - r.left) / r.width) * canvas.width, 0, canvas.width),
      y: clamp(((e.clientY - r.top) / r.height) * canvas.height, 0, canvas.height),
    };
  };
  canvas.addEventListener('mousemove', (e) => {
    const p = toCanvas(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.seen = true;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toCanvas(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.seen = true;
    mouse.down = true;
    mouse.downAt = now;
    mouse.button = e.button;
  });
  canvas.addEventListener('mouseup', (e) => {
    if (!mouse.down) return;
    mouse.down = false;
    clicks.push({ x: mouse.x, y: mouse.y, button: e.button, held: now - mouse.downAt });
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const down = (...codes) => codes.some((c) => keys.has(c));
  const hit = (...codes) => codes.some((c) => pressed.has(c));

  return {
    mouse,
    clicks,
    pressed,
    tick(dt) {
      now += dt;
    },
    endFrame() {
      pressed.clear();
      clicks.length = 0;
    },
    // Raw menu keys, read by main.js for screens (title, pause, full time).
    menuHit(...codes) {
      return hit(...codes);
    },
    chargePower() {
      if (spaceDownAt >= 0) return clamp((now - spaceDownAt) / CHARGE_SECONDS, 0, 1);
      if (mouse.down && mouse.button === 0) return clamp((now - mouse.downAt) / CHARGE_SECONDS, 0, 1);
      return -1; // not charging
    },
    /**
     * Build the human intent for the controlled player. `state` supplies the ball and the
     * controlled player so aim can fall back from mouse to movement to facing.
     */
    intent(state) {
      const me = state.players[state.controlledId];
      const mx = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
      const my = (down('KeyS', 'ArrowDown') ? 1 : 0) - (down('KeyW', 'ArrowUp') ? 1 : 0);
      const sprint = down('ShiftLeft', 'ShiftRight');
      const hasBall = state.ball.ownerId === me.id;

      // Aim: mouse reticle wins when the mouse has been used, else movement, else facing.
      let aimX = me.x + Math.cos(me.facing) * 160;
      let aimY = me.y + Math.sin(me.facing) * 160;
      if (mx !== 0 || my !== 0) {
        aimX = me.x + mx * 220;
        aimY = me.y + my * 220;
      }
      if (mouse.seen) {
        aimX = mouse.x;
        aimY = mouse.y;
      }

      let action = null;
      let power = 0;
      if (hasBall) {
        if (hit('KeyJ')) action = 'pass';
        else if (hit('KeyK')) action = 'through';
        else if (hit('KeyL')) action = 'lob';
        for (const c of clicks) {
          if (c.button === 2) action = 'lob';
          else if (c.held > 0.16) {
            action = 'shoot';
            power = clamp(c.held / CHARGE_SECONDS, 0.12, 1);
          } else action = 'pass';
        }
        // Space release fires the charged shot; the release is a click-like edge we track here.
        if (this._spaceReleased) {
          action = 'shoot';
          power = this._spacePower;
          this._spaceReleased = false;
        }
      } else {
        if (hit('KeyJ')) action = 'tackle';
        else if (hit('KeyK', 'KeyL')) action = 'slide';
      }

      return {
        tx: me.x + mx * 400,
        ty: me.y + my * 400,
        moveX: mx,
        moveY: my,
        sprint,
        action,
        aimX,
        aimY,
        power,
        switchPlayer: hit('KeyQ', 'Tab'),
        pressCall: hit('KeyE'),
      };
    },
    // Space release edge: main.js polls this each frame before building the intent.
    pollSpaceRelease() {
      if (spaceDownAt >= 0 && !keys.has('Space')) {
        this._spacePower = clamp((now - spaceDownAt) / CHARGE_SECONDS, 0.12, 1);
        this._spaceReleased = true;
        spaceDownAt = -1;
      }
    },
  };
}
