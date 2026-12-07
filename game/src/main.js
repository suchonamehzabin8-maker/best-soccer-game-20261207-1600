// Boot and wiring: canvas, input, audio, the fixed-step loop, and the screens around the
// match (title, pause, help, full time). Also hosts the ?shot= screenshot scenes and the
// ?selftest=1 headless check, both of which run the same simulation a player gets.

import { DIFFICULTIES, MATCH_LENGTHS, PITCH } from './config.js';
import { computeIntents } from './ai.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { draw, fulltimeButtons, pauseButtons, titleButtons } from './render.js';
import { stageShot } from './shots.js';
import { createMatch, stepMatch } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);

const input = createInput(canvas);
const audio = createAudio();

const ui = {
  screen: 'title',
  diffIdx: 1,
  lenIdx: 1,
  power: -1,
  muted: false,
  help: false,
  aim: null,
  hideControl: false,
};

let state = null;
let accumulator = 0;
let lastTime = performance.now();
const STEP = 1 / 60;

function newMatch() {
  state = createMatch({
    seed: (Date.now() % 100000) + 1,
    difficulty: ui.diffIdx,
    lengthSec: MATCH_LENGTHS[ui.lenIdx].seconds,
    aiHome: false,
  });
}

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function refreshStatus() {
  if (!state) return;
  const phaseText = state.phase === 'fulltime' ? 'Full time' : `Minute ${Math.min(90, Math.floor((state.elapsed / state.lengthSec) * 90) + 1)}`;
  setStatus(`Lantern League: Riverine Rovers ${state.score[0]}-${state.score[1]} Ember City. ${phaseText}.`);
}

function drainEvents() {
  for (const ev of state.events) audio.play(ev);
  audio.setCrowd(state.crowd);
  if (state.phase === 'fulltime' && ui.screen === 'play') {
    ui.screen = 'fulltime';
    refreshStatus();
  }
}

function humanIntent() {
  input.pollSpaceRelease();
  const intent = input.intent(state);
  intent.direct = true;
  ui.power = state.ball.ownerId === state.controlledId ? input.chargePower() : -1;
  if (ui.power >= 0) intent.aiming = true;
  ui.aim = input.mouse.seen ? { x: input.mouse.x, y: input.mouse.y, show: true } : null;
  if (intent.switchPlayer) switchControlled();
  if (intent.pressCall) state.pressCallT = 3;
  return intent;
}

function switchControlled() {
  if (state.ball.ownerId >= 0 && state.players[state.ball.ownerId].team === 0) return;
  let best = null;
  let bestD = Infinity;
  for (const p of state.players) {
    if (p.team !== 0 || p.role === 'GK' || p.id === state.controlledId) continue;
    const d = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) {
    state.controlledId = best.id;
    audio.play({ type: 'ui' });
  }
}

function stepGame(dt) {
  const intents = computeIntents(state, dt);
  intents[state.controlledId] = humanIntent();
  stepMatch(state, dt, intents);
  drainEvents();
  refreshStatus();
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  input.tick(dt);
  if (ui.screen === 'play' && state) {
    accumulator += dt;
    while (accumulator >= STEP) {
      stepGame(STEP);
      accumulator -= STEP;
      if (ui.screen !== 'play') break;
    }
  } else if (state) {
    state.animT += dt; // keep the crowd alive behind the menus
  }
  handleScreenKeys();
  draw(ctx, state, ui);
  input.endFrame();
}

// ---- screens: keys and buttons ------------------------------------------------

function kickOff() {
  newMatch();
  ui.screen = 'play';
  ui.help = false;
  audio.unlock();
  audio.play({ type: 'ui' });
  refreshStatus();
}

function handleScreenKeys() {
  if (input.menuHit('KeyM')) {
    ui.muted = !ui.muted;
    audio.setMuted(ui.muted);
  }
  if (input.menuHit('KeyH')) ui.help = !ui.help;
  if (ui.screen === 'title') {
    if (input.menuHit('ArrowLeft', 'KeyA')) ui.diffIdx = (ui.diffIdx + DIFFICULTIES.length - 1) % DIFFICULTIES.length;
    if (input.menuHit('ArrowRight', 'KeyD')) ui.diffIdx = (ui.diffIdx + 1) % DIFFICULTIES.length;
    if (input.menuHit('ArrowUp', 'KeyW')) ui.lenIdx = (ui.lenIdx + MATCH_LENGTHS.length - 1) % MATCH_LENGTHS.length;
    if (input.menuHit('ArrowDown', 'KeyS')) ui.lenIdx = (ui.lenIdx + 1) % MATCH_LENGTHS.length;
    if (input.menuHit('Enter', 'Space')) kickOff();
  } else if (ui.screen === 'play') {
    if (input.menuHit('KeyP', 'Escape')) ui.screen = 'pause';
  } else if (ui.screen === 'pause') {
    if (input.menuHit('KeyP', 'Escape', 'Enter')) ui.screen = 'play';
    if (input.menuHit('KeyR')) kickOff();
  } else if (ui.screen === 'fulltime') {
    if (input.menuHit('KeyR', 'Enter')) kickOff();
    if (input.menuHit('Escape')) ui.screen = 'title';
  }
}

function buttonAt(buttons, x, y) {
  return buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
}

canvas.addEventListener('mousedown', (e) => {
  audio.unlock();
  const r = canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * canvas.width;
  const y = ((e.clientY - r.top) / r.height) * canvas.height;
  if (ui.screen === 'title') {
    const b = buttonAt(titleButtons(), x, y);
    if (!b) return;
    audio.play({ type: 'ui' });
    if (b.id.startsWith('diff')) ui.diffIdx = Number(b.id.slice(4));
    else if (b.id.startsWith('len')) ui.lenIdx = Number(b.id.slice(3));
    else if (b.id === 'kickoff') kickOff();
  } else if (ui.screen === 'pause') {
    const b = buttonAt(pauseButtons(), x, y);
    if (!b) return;
    audio.play({ type: 'ui' });
    if (b.id === 'resume') ui.screen = 'play';
    else if (b.id === 'restart') kickOff();
    else if (b.id === 'quit') ui.screen = 'title';
  } else if (ui.screen === 'fulltime') {
    const b = buttonAt(fulltimeButtons(), x, y);
    if (!b) return;
    audio.play({ type: 'ui' });
    if (b.id === 'again') kickOff();
    else if (b.id === 'title') ui.screen = 'title';
  }
});

// ---- headless modes -------------------------------------------------------------

function runSelftest() {
  const sim = createMatch({ seed, difficulty: 1, lengthSec: 180, aiHome: true });
  const dt = 1 / 30;
  let steps = 0;
  while (sim.phase !== 'fulltime' && steps < 30 * 600) {
    stepMatch(sim, dt, computeIntents(sim, dt));
    steps += 1;
  }
  const goals = sim.score[0] + sim.score[1];
  const shots = sim.stats.shots[0] + sim.stats.shots[1];
  const passes = sim.stats.passesDone[0] + sim.stats.passesDone[1];
  const ok = sim.phase === 'fulltime' && goals >= 1 && shots >= 6 && passes >= 15;
  const summary = `SELFTEST ${ok ? 'OK' : 'FAIL'} ROV ${sim.score[0]}-${sim.score[1]} EMB shots ${sim.stats.shots[0]}-${sim.stats.shots[1]} passes ${passes} goals ${goals}`;
  document.title = summary;
  setStatus(summary);
  state = sim;
  ui.screen = 'fulltime';
  draw(ctx, state, ui);
  console.log(summary);
}

// ---- boot -----------------------------------------------------------------------

if (params.has('selftest')) {
  runSelftest();
} else if (params.has('shot')) {
  const staged = stageShot(params.get('shot'), seed);
  state = staged.state;
  Object.assign(ui, staged.ui);
  draw(ctx, state, ui);
  setStatus(`Lantern League screenshot scene: ${params.get('shot')}.`);
  // Keep redrawing the staged frame so the crowd breathes without the sim moving on.
  const still = () => {
    state.animT += 1 / 60;
    draw(ctx, state, ui);
    requestAnimationFrame(still);
  };
  requestAnimationFrame(still);
} else {
  newMatch();
  ui.screen = 'title';
  refreshStatus();
  requestAnimationFrame(frame);
}

void PITCH;
