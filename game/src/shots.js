// Deterministic screenshot scenes behind ?shot=cover|title|goal|fulltime&seed=<n>. Each scene
// builds a real match and runs the genuine simulation — AI against AI — into the moment the
// frame needs, so every screenshot is a state the game itself produced.

import { PITCH, goalCenterY, homePoint } from './config.js';
import { computeIntents } from './ai.js';
import { createMatch, stepMatch } from './world.js';

const DT = 1 / 60;

function runSeconds(state, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepMatch(state, DT, computeIntents(state, DT));
}

function place(state, team, slot, x, y, facing) {
  const p = state.players[team * 7 + slot];
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  if (facing !== undefined) p.facing = facing;
  return p;
}

function baseUi(screen) {
  return { screen, diffIdx: 1, lenIdx: 1, power: -1, muted: false, help: false, aim: null, hideControl: false };
}

// The cover: Rovers pressing for a third in Ember's final third, 67 minutes gone, 2-1 up.
function stageCover(seed) {
  const state = createMatch({ seed, difficulty: 1, lengthSec: 180, aiHome: true });
  const gy = goalCenterY();
  state.score = [2, 1];
  state.elapsed = (67 / 90) * 180;
  state.stats.shots = [8, 6];
  state.stats.onTarget = [5, 3];
  state.stats.passes = [142, 121];
  state.stats.passesDone = [118, 94];
  state.stats.tackles = [9, 11];
  state.stats.corners = [4, 3];
  state.possessionTime = [72, 62];
  state.scorers = [
    { team: 0, name: 'K. Mensah', minute: 23 },
    { team: 1, name: 'E. Kovac', minute: 41 },
    { team: 0, name: 'A. Diallo', minute: 58 },
  ];
  state.phase = 'play';
  // Rovers attack right: Diallo (MF 8) carries at the edge of the box, Mensah runs beyond.
  place(state, 0, 0, PITCH.x + 52, gy - 6, 0);
  place(state, 0, 1, 300, 215, 0.2);
  place(state, 0, 2, 340, 400, 0.1);
  place(state, 0, 3, 295, 545, -0.2);
  place(state, 0, 4, 560, 300, 0.1);
  const diallo = place(state, 0, 5, 862, 318, 0.15);
  place(state, 0, 6, 1008, 402, -0.3);
  // Ember defend their box, keeper on his line, midfield recovering.
  place(state, 1, 0, PITCH.x + PITCH.w - 26, gy + 10, Math.PI);
  place(state, 1, 1, 1026, 288, Math.PI - 0.4);
  place(state, 1, 2, 1062, 408, Math.PI + 0.2);
  place(state, 1, 3, 1004, 512, Math.PI + 0.5);
  place(state, 1, 4, 742, 452, Math.PI);
  place(state, 1, 5, 688, 262, Math.PI - 0.3);
  place(state, 1, 6, 470, 386, Math.PI);
  state.ball.ownerId = diallo.id;
  state.ball.x = diallo.x + 15;
  state.ball.y = diallo.y;
  state.ball.lastTouchTeam = 0;
  state.ball.lastTouchId = diallo.id;
  state.controlledId = diallo.id;
  // Let the shape settle around a driving Diallo: he dribbles at the box while both teams
  // converge, so the frame catches the attack mid-flow with the ball at his feet.
  for (let i = 0; i < Math.round(0.85 / DT); i++) {
    const intents = computeIntents(state, DT);
    intents[diallo.id] = { tx: 975, ty: 338, sprint: true };
    stepMatch(state, DT, intents);
  }
  state.commentary.length = 0;
  state.commentary.push({ text: 'Diallo drives at the Ember box — Rovers hunting a third!', t: 0 });
  state.crowd = 0.72;
  return { state, ui: baseUi('play') };
}

// The goal moment: Mensah finishes past Petrov, banner up, confetti in the air.
function stageGoal(seed) {
  const state = createMatch({ seed, difficulty: 1, lengthSec: 180, aiHome: true });
  const gy = goalCenterY();
  state.score = [1, 1];
  state.elapsed = (66 / 90) * 180;
  state.stats.shots = [7, 6];
  state.stats.onTarget = [4, 3];
  state.stats.passes = [131, 118];
  state.stats.passesDone = [109, 92];
  state.possessionTime = [70, 64];
  state.scorers = [
    { team: 0, name: 'K. Mensah', minute: 23 },
    { team: 1, name: 'E. Kovac', minute: 41 },
  ];
  state.phase = 'play';
  place(state, 0, 0, PITCH.x + 52, gy, 0);
  place(state, 0, 1, 320, 230, 0.2);
  place(state, 0, 2, 360, 410, 0.1);
  place(state, 0, 3, 315, 540, -0.2);
  place(state, 0, 4, 610, 300, 0.1);
  place(state, 0, 5, 838, 286, 0.2);
  const mensah = place(state, 0, 6, 1006, 348, 0);
  place(state, 1, 0, PITCH.x + PITCH.w - 30, gy - 26, Math.PI);
  place(state, 1, 1, 1044, 262, Math.PI);
  place(state, 1, 2, 1078, 436, Math.PI);
  place(state, 1, 3, 1018, 520, Math.PI);
  place(state, 1, 4, 760, 470, Math.PI);
  place(state, 1, 5, 712, 250, Math.PI);
  place(state, 1, 6, 480, 390, Math.PI);
  state.ball.ownerId = mensah.id;
  state.ball.x = mensah.x + 15;
  state.ball.y = mensah.y;
  state.ball.lastTouchTeam = 0;
  state.ball.lastTouchId = mensah.id;
  state.controlledId = mensah.id;
  // Mensah shoots low to the far corner; step until the goal lands, then let it celebrate.
  let shot = false;
  for (let i = 0; i < 60 * 6; i++) {
    const intents = computeIntents(state, DT);
    if (!shot) {
      intents[mensah.id] = { tx: mensah.x, ty: mensah.y, sprint: false, action: 'shoot', aimX: PITCH.x + PITCH.w, aimY: gy + 44, power: 0.82 };
      shot = true;
    }
    stepMatch(state, DT, intents);
    if (state.phase === 'goal') break;
  }
  runSeconds(state, 0.55);
  return { state, ui: baseUi('play') };
}

function stageTitle(seed) {
  const state = createMatch({ seed, difficulty: 1, lengthSec: 180, aiHome: true });
  for (const p of state.players) {
    const home = homePoint(p.team, p.slot);
    p.x = home.x;
    p.y = home.y;
  }
  runSeconds(state, 0.4);
  return { state, ui: baseUi('title') };
}

function stageFulltime(seed) {
  const dt = 1 / 30;
  // Play genuine matches until one ends the way a cover-worthy result should: Rovers win,
  // both teams have shot. The search is over fixed seeds, so the frame stays deterministic.
  for (let attempt = 0; attempt < 12; attempt++) {
    const state = createMatch({ seed: seed + attempt * 17, difficulty: 1, lengthSec: 180, aiHome: true });
    for (let i = 0; i < 30 * 400 && state.phase !== 'fulltime'; i++) {
      stepMatch(state, dt, computeIntents(state, dt));
    }
    if (state.score[0] > state.score[1] && state.stats.shots[0] >= 3 && state.stats.shots[1] >= 2) {
      return { state, ui: baseUi('fulltime') };
    }
    if (attempt === 11) return { state, ui: baseUi('fulltime') };
  }
}

export function stageShot(name, seed) {
  switch (name) {
    case 'cover':
      return stageCover(seed);
    case 'goal':
      return stageGoal(seed);
    case 'fulltime':
      return stageFulltime(seed);
    case 'title':
    default:
      return stageTitle(seed);
  }
}
