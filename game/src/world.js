// The match simulation: state, movement, ball physics, possession, tackles, shots, and the
// laws that turn crossings into goals, corners, throw-ins and goal kicks. Rendering and AI
// read this state; only stepMatch mutates it. Intents arrive from ai.js (and the human via
// main.js), so the same step drives a real game, the screenshot scenes, and the selftest.

import { BOX, DIFFICULTIES, GOAL, PITCH, SPOT, TEAMS, TUNING, attackGoalX, goalCenterY, goalLineX, homePoint } from './config.js';
import { clamp, dist, makeRng } from './random.js';

const ROLE_SPEED = { GK: 1.0, DF: 0.97, MF: 1.0, FW: 1.06 };
// The home keeper and home tacklers use fixed Pro-level reflexes; difficulty tunes Ember City.
const HOME_GK = { reach: 20, react: 0.17 };
const HOME_TACKLE = 0.56;

export function createMatch({ seed = 7, difficulty = 1, lengthSec = 180, aiHome = false } = {}) {
  const players = [];
  for (let team = 0; team < 2; team++) {
    TEAMS[team].players.forEach((def, slot) => {
      const home = homePoint(team, slot);
      players.push({
        id: team * 7 + slot, team, slot, role: def.role, num: def.num, name: def.name,
        x: home.x, y: home.y, vx: 0, vy: 0, facing: team === 0 ? 0 : Math.PI,
        stamina: 1, downT: 0, tackleCd: 0, thinkT: 0, celebrateT: 0, holdT: 0, reactT: 0,
        kickSpot: { x: home.x, y: home.y }, ai: {},
      });
    });
  }
  const state = {
    rng: makeRng(seed),
    seed,
    difficulty: DIFFICULTIES[difficulty],
    lengthSec,
    aiHome,
    elapsed: 0,
    animT: 0,
    phase: 'kickoff',
    phaseT: 1.6,
    players,
    ball: freshBall(),
    score: [0, 0],
    stats: { shots: [0, 0], onTarget: [0, 0], passes: [0, 0], passesDone: [0, 0], tackles: [0, 0], corners: [0, 0] },
    possessionTime: [0, 0],
    scorers: [],
    controlledId: 5,
    pressCallT: 0,
    kickoffTeam: 0,
    restart: null,
    events: [],
    commentary: [],
    crowd: 0.3,
    confetti: [],
    lastScorerId: -1,
    fullTime: false,
  };
  resetKickoff(state, 0);
  return state;
}

function freshBall() {
  return {
    x: PITCH.x + PITCH.w / 2, y: goalCenterY(), vx: 0, vy: 0, z: 0, vz: 0,
    ownerId: -1, lastTouchTeam: 0, lastTouchId: -1, passTargetId: -1, passTeam: -1,
    isShot: false, shotTeam: -1, shooterId: -1, shotPower: 0, noCatchT: 0, beatenGk: false, spin: 0,
  };
}

export const playerById = (state, id) => state.players[id];
export const ballOwner = (state) => (state.ball.ownerId >= 0 ? state.players[state.ball.ownerId] : null);
export const matchMinute = (state) => Math.min(90, Math.floor((state.elapsed / state.lengthSec) * 90) + 1);

export function clockText(state) {
  const s = Math.floor(state.elapsed);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function nearestPlayer(state, x, y, filter) {
  let best = null;
  let bestD = Infinity;
  for (const p of state.players) {
    if (filter && !filter(p)) continue;
    const d = dist(x, y, p.x, p.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function say(state, text) {
  state.commentary.push({ text, t: 0 });
  if (state.commentary.length > 3) state.commentary.shift();
}

function emit(state, type, data = {}) {
  state.events.push({ type, ...data });
}

// ---- set pieces -------------------------------------------------------------

export function resetKickoff(state, team) {
  state.kickoffTeam = team;
  state.phase = 'kickoff';
  state.phaseT = 1.6;
  state.restart = null;
  const cx = PITCH.x + PITCH.w / 2;
  const cy = goalCenterY();
  for (const p of state.players) {
    const home = homePoint(p.team, p.slot);
    p.kickSpot = { ...home };
    p.vx = 0;
    p.vy = 0;
    p.downT = 0;
    p.celebrateT = 0;
    p.holdT = 0;
  }
  const taker = state.players[team * 7 + 6];
  taker.kickSpot = { x: cx, y: cy };
  const partner = state.players[team * 7 + 4];
  partner.kickSpot = { x: cx + (team === 0 ? -26 : 26), y: cy + 30 };
  const otherFw = state.players[(1 - team) * 7 + 6];
  otherFw.kickSpot = { x: cx + (team === 0 ? 60 : -60), y: cy };
  for (const p of state.players) {
    p.x = p.kickSpot.x;
    p.y = p.kickSpot.y;
    p.facing = p.team === 0 ? 0 : Math.PI;
  }
  state.ball = freshBall();
  state.ball.lastTouchTeam = team;
  say(state, team === 0 ? 'Rovers to kick off under the lanterns.' : 'Ember City restart at the centre spot.');
}

function setupThrowIn(state, team, x, y) {
  state.phase = 'throwin';
  state.phaseT = 1.5;
  const spot = { x: clamp(x, PITCH.x + 14, PITCH.x + PITCH.w - 14), y: y < goalCenterY() ? PITCH.y + 4 : PITCH.y + PITCH.h - 4 };
  const taker = nearestPlayer(state, spot.x, spot.y, (p) => p.team === team && p.role !== 'GK');
  state.restart = { kind: 'throwin', team, x: spot.x, y: spot.y, takerId: taker.id };
  state.ball = freshBall();
  state.ball.x = spot.x;
  state.ball.y = spot.y;
  state.ball.lastTouchTeam = team;
  emit(state, 'throwin', { team });
  say(state, `Throw-in to ${TEAMS[team].name}.`);
}

function setupCorner(state, team, fromY) {
  state.phase = 'corner';
  state.phaseT = 1.8;
  state.stats.corners[team] += 1;
  const gx = attackGoalX(team);
  const spot = { x: gx + (team === 0 ? -6 : 6), y: fromY < goalCenterY() ? PITCH.y + 6 : PITCH.y + PITCH.h - 6 };
  const taker = nearestPlayer(state, spot.x, spot.y, (p) => p.team === team && (p.role === 'MF' || p.role === 'FW'));
  state.restart = { kind: 'corner', team, x: spot.x, y: spot.y, takerId: taker.id };
  state.ball = freshBall();
  state.ball.x = spot.x;
  state.ball.y = spot.y;
  state.ball.lastTouchTeam = team;
  emit(state, 'corner', { team });
  say(state, `Corner to ${TEAMS[team].name} — bodies into the box.`);
}

function setupGoalKick(state, team) {
  state.phase = 'goalkick';
  state.phaseT = 1.3;
  const gx = goalLineX(team);
  const spot = { x: gx + (team === 0 ? 44 : -44), y: goalCenterY() };
  state.restart = { kind: 'goalkick', team, x: spot.x, y: spot.y, takerId: team * 7 };
  state.ball = freshBall();
  state.ball.x = spot.x;
  state.ball.y = spot.y;
  state.ball.lastTouchTeam = team;
  emit(state, 'goalkick', { team });
  say(state, `Goal kick — ${TEAMS[team].players[0].name} to restart.`);
}

// ---- ball actions -----------------------------------------------------------

function giveBall(state, player, { completedPass = false } = {}) {
  const ball = state.ball;
  ball.ownerId = player.id;
  ball.vx = 0;
  ball.vy = 0;
  ball.z = 0;
  ball.vz = 0;
  ball.isShot = false;
  ball.beatenGk = false;
  ball.lastTouchTeam = player.team;
  ball.lastTouchId = player.id;
  if (completedPass) state.stats.passesDone[player.team] += 1;
  if (player.role === 'GK') player.holdT = state.rng.range(0.9, 1.5);
  if (player.team === 0 && !state.aiHome && player.role !== 'GK') state.controlledId = player.id;
  emit(state, 'gain', { team: player.team, playerId: player.id });
}

function launchPass(state, passer, kind, aimX, aimY, receiverId) {
  const ball = state.ball;
  const rng = state.rng;
  const mates = state.players.filter((p) => p.team === passer.team && p.id !== passer.id);
  let receiver = receiverId >= 0 ? state.players[receiverId] : null;
  if (!receiver) {
    // Best-aligned teammate to the aim direction, favouring forward, open options.
    const ax = aimX - passer.x;
    const ay = aimY - passer.y;
    const aLen = Math.hypot(ax, ay) || 1;
    let bestScore = -Infinity;
    for (const m of mates) {
      if (m.role === 'GK' && kind !== 'lob') continue;
      const dx = m.x - passer.x;
      const dy = m.y - passer.y;
      const d = Math.hypot(dx, dy) || 1;
      const align = (dx * ax + dy * ay) / (d * aLen);
      const forward = passer.team === 0 ? dx / PITCH.w : -dx / PITCH.w;
      const score = align * 2.2 + forward * 0.7 - d / 900 + (kind === 'through' && m.role === 'FW' ? 0.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        receiver = m;
      }
    }
  }
  let tx;
  let ty;
  let speed;
  let vz = 0;
  const gx = attackGoalX(passer.team);
  if (kind === 'through' && receiver) {
    tx = clamp(receiver.x + (passer.team === 0 ? 135 : -135), PITCH.x + 30, PITCH.x + PITCH.w - 30);
    ty = clamp(receiver.y + (goalCenterY() - receiver.y) * 0.25, PITCH.y + 24, PITCH.y + PITCH.h - 24);
    const d = dist(ball.x, ball.y, tx, ty);
    speed = clamp(d * 1.85, 320, 620);
  } else if (kind === 'lob' && receiver) {
    const d = dist(ball.x, ball.y, receiver.x, receiver.y);
    const flight = clamp(d / 330, 0.45, 1.25);
    tx = receiver.x + receiver.vx * flight * 0.7;
    ty = receiver.y + receiver.vy * flight * 0.7;
    speed = clamp(d / flight, 240, 560);
    vz = 0.5 * TUNING.gravityZ * flight;
  } else if (receiver) {
    const d = dist(ball.x, ball.y, receiver.x, receiver.y);
    const lead = clamp(d / 430, 0, 0.8);
    tx = receiver.x + receiver.vx * lead;
    ty = receiver.y + receiver.vy * lead;
    speed = clamp(d * 1.4, 245, 510);
  } else {
    tx = aimX;
    ty = aimY;
    speed = 380;
  }
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.ownerId = -1;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.z = kind === 'lob' ? 2 : 0;
  ball.vz = vz;
  ball.passTargetId = receiver ? receiver.id : -1;
  ball.passTeam = passer.team;
  ball.lastTouchTeam = passer.team;
  ball.lastTouchId = passer.id;
  ball.noCatchT = 0.14;
  ball.isShot = false;
  state.stats.passes[passer.team] += 1;
  emit(state, kind === 'lob' ? 'lob' : 'pass', { team: passer.team });
  void gx;
  void rng;
}

function launchShot(state, shooter, aimX, aimY, power) {
  const ball = state.ball;
  const gx = attackGoalX(shooter.team);
  const gy = goalCenterY();
  // Project the aim onto the goal line; wild aims stay wild, inside a sane band.
  let ay = gy;
  const dxAim = aimX - ball.x;
  if (Math.abs(dxAim) > 4 && Math.sign(dxAim) === Math.sign(gx - ball.x)) {
    ay = ball.y + ((aimY - ball.y) * (gx - ball.x)) / dxAim;
  }
  ay = clamp(ay, gy - GOAL.half - 30, gy + GOAL.half + 30);
  const dx = gx - ball.x;
  const dy = ay - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = 545 + 435 * power;
  ball.ownerId = -1;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.z = 2;
  ball.vz = 26 + 185 * power;
  ball.isShot = true;
  ball.shotTeam = shooter.team;
  ball.shooterId = shooter.id;
  ball.shotPower = power;
  ball.passTargetId = -1;
  ball.passTeam = -1;
  ball.lastTouchTeam = shooter.team;
  ball.lastTouchId = shooter.id;
  ball.noCatchT = 0.1;
  ball.beatenGk = false;
  const tLine = d / speed;
  const zAt = ball.vz * tLine - 0.5 * TUNING.gravityZ * tLine * tLine;
  state.stats.shots[shooter.team] += 1;
  if (Math.abs(ay - gy) <= GOAL.half && zAt < GOAL.barZ) state.stats.onTarget[shooter.team] += 1;
  const gk = state.players[(1 - shooter.team) * 7];
  gk.reactT = gk.team === 1 ? state.difficulty.gkReact : HOME_GK.react;
  state.crowd = Math.min(1, state.crowd + 0.35);
  emit(state, 'shot', { team: shooter.team, playerId: shooter.id, power });
  say(state, `${shooter.name} lets fly!`);
}

function attemptTackle(state, tackler, slide) {
  const ball = state.ball;
  const carrier = ballOwner(state);
  if (!carrier || carrier.team === tackler.team || tackler.tackleCd > 0 || tackler.downT > 0) return;
  const d = dist(tackler.x, tackler.y, carrier.x, carrier.y);
  const range = slide ? 47 : 28;
  tackler.tackleCd = slide ? 1.25 : 0.55;
  if (slide) {
    const dx = carrier.x - tackler.x;
    const dy = carrier.y - tackler.y;
    const len = Math.hypot(dx, dy) || 1;
    tackler.vx += (dx / len) * 240;
    tackler.vy += (dy / len) * 240;
  }
  if (d > range) {
    if (slide) {
      tackler.downT = 1.1;
      emit(state, 'slideMiss', { team: tackler.team });
    }
    return;
  }
  let win = tackler.team === 1 ? state.difficulty.tackleWin : HOME_TACKLE;
  if (state.controlledId === tackler.id && !state.aiHome) win = 0.64;
  if (Math.hypot(carrier.vx, carrier.vy) > 170) win -= 0.1;
  if (slide) win += 0.08;
  if (state.rng.chance(clamp(win, 0.15, 0.85))) {
    const dx = carrier.x - tackler.x;
    const dy = carrier.y - tackler.y;
    const len = Math.hypot(dx, dy) || 1;
    ball.ownerId = -1;
    ball.vx = (dx / len) * 130 + tackler.vx * 0.35;
    ball.vy = (dy / len) * 130 + tackler.vy * 0.35;
    ball.lastTouchTeam = tackler.team;
    ball.lastTouchId = tackler.id;
    ball.isShot = false;
    ball.passTargetId = -1;
    state.stats.tackles[tackler.team] += 1;
    emit(state, 'tackle', { team: tackler.team, playerId: tackler.id });
    say(state, `${tackler.name} wins it back for ${TEAMS[tackler.team].name}.`);
  } else if (slide) {
    tackler.downT = 1.15;
    emit(state, 'slideMiss', { team: tackler.team });
  } else {
    tackler.vx *= 0.35;
    tackler.vy *= 0.35;
  }
}

// ---- goal + out-of-bounds ---------------------------------------------------

function onGoal(state, team) {
  const ball = state.ball;
  state.score[team] += 1;
  const scorerId = ball.shooterId >= 0 ? ball.shooterId : ball.lastTouchId;
  const scorer = scorerId >= 0 ? state.players[scorerId] : null;
  state.lastScorerId = scorerId;
  state.scorers.push({ team, name: scorer ? scorer.name : TEAMS[team].name, minute: matchMinute(state) });
  state.phase = 'goal';
  state.phaseT = 3.4;
  state.crowd = 1;
  ball.vx *= 0.15;
  ball.vy *= 0.15;
  if (scorer) scorer.celebrateT = 3.2;
  for (const p of state.players) {
    if (p.team === team && p.id !== scorerId && dist(p.x, p.y, ball.x, ball.y) < 320) p.celebrateT = 2.6;
  }
  spawnConfetti(state, team);
  emit(state, 'goal', { team, playerId: scorerId });
  say(state, `GOAL! ${scorer ? scorer.name : TEAMS[team].name} scores — ${TEAMS[0].short} ${state.score[0]}-${state.score[1]} ${TEAMS[1].short}.`);
}

function spawnConfetti(state, team) {
  const gx = attackGoalX(team);
  const gy = goalCenterY();
  const colors = team === 0 ? ['#0fb5a8', '#f4f7f5', '#ffd23e', '#7ef0e2'] : ['#d92638', '#f4f7f5', '#ffd23e', '#ff8fa3'];
  for (let i = 0; i < 110; i++) {
    state.confetti.push({
      x: gx + state.rng.range(-70, 70),
      y: gy + state.rng.range(-90, 40),
      vx: state.rng.range(-90, 90),
      vy: state.rng.range(-160, -30),
      rot: state.rng.range(0, Math.PI * 2),
      vr: state.rng.range(-6, 6),
      color: state.rng.pick(colors),
      life: state.rng.range(1.8, 3.2),
    });
  }
}

function checkBounds(state) {
  const ball = state.ball;
  const gy = goalCenterY();
  const inMouth = Math.abs(ball.y - gy) <= GOAL.half;
  if (ball.x < PITCH.x - 3) {
    if (inMouth && ball.z < GOAL.barZ) return onGoal(state, 1);
    if (ball.lastTouchTeam === 1) return setupGoalKick(state, 0);
    return setupCorner(state, 1, ball.y);
  }
  if (ball.x > PITCH.x + PITCH.w + 3) {
    if (inMouth && ball.z < GOAL.barZ) return onGoal(state, 0);
    if (ball.lastTouchTeam === 0) return setupGoalKick(state, 1);
    return setupCorner(state, 0, ball.y);
  }
  if (ball.y < PITCH.y - 3 || ball.y > PITCH.y + PITCH.h + 3) {
    return setupThrowIn(state, 1 - ball.lastTouchTeam, ball.x, ball.y);
  }
  return undefined;
}

// ---- ball contact: catches, blocks, saves -----------------------------------

function resolveBallContact(state) {
  const ball = state.ball;
  if (ball.ownerId >= 0) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  let best = null;
  let bestD = Infinity;
  for (const p of state.players) {
    if (p.downT > 0) continue;
    if (ball.noCatchT > 0 && p.id === ball.lastTouchId) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    let reach = p.role === 'GK' ? (p.team === 1 ? state.difficulty.gkReach : HOME_GK.reach) : TUNING.catchRadius;
    if (ball.isShot && p.role !== 'GK') reach = 11; // a block needs the body right in the line of the shot
    if (p.id === ball.passTargetId) reach += 5; // the intended receiver stretches to meet the pass
    const zMax = p.role === 'GK' ? 42 : 24;
    if (d < reach && ball.z < zMax && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  if (!best) return;
  const p = best;

  if (ball.isShot && p.team !== ball.shotTeam) {
    if (p.role === 'GK') {
      const reach = p.team === 1 ? state.difficulty.gkReach : HOME_GK.reach;
      const edge = bestD / reach;
      if (edge > 0.8 && state.rng.chance(0.32)) {
        ball.beatenGk = true; // fingertips, but it squirms past
        ball.noCatchT = 0.25;
        return;
      }
      if (state.rng.chance(0.42)) {
        giveBall(state, p);
        emit(state, 'save', { team: p.team, caught: true });
        say(state, `Held by ${p.name}! Strong hands.`);
      } else {
        const away = ball.y >= p.y ? 1 : -1;
        ball.vx = -ball.vx * 0.32;
        ball.vy = away * state.rng.range(140, 280);
        ball.vz = state.rng.range(70, 170);
        ball.isShot = false;
        ball.lastTouchTeam = p.team;
        ball.lastTouchId = p.id;
        ball.noCatchT = 0.3;
        emit(state, 'save', { team: p.team, caught: false });
        say(state, `Parried away by ${p.name}!`);
      }
      state.crowd = Math.min(1, state.crowd + 0.3);
      return;
    }
    // A defender's block: the shot cannons away loose.
    ball.vx = -ball.vx * 0.3 + state.rng.range(-60, 60);
    ball.vy = -ball.vy * 0.3 + state.rng.range(-160, 160);
    ball.vz = state.rng.range(40, 130);
    ball.isShot = false;
    ball.lastTouchTeam = p.team;
    ball.lastTouchId = p.id;
    ball.noCatchT = 0.25;
    emit(state, 'block', { team: p.team });
    say(state, `Blocked by ${p.name}!`);
    return;
  }

  if (speed > 650 && p.id !== ball.passTargetId && p.role !== 'GK') {
    // Too hot to control: a heavy touch squirts away.
    ball.vx *= 0.32;
    ball.vy *= 0.32;
    ball.lastTouchTeam = p.team;
    ball.lastTouchId = p.id;
    ball.noCatchT = 0.2;
    return;
  }
  const completed = ball.passTeam === p.team && ball.passTargetId === p.id;
  const intercepted = ball.passTeam >= 0 && ball.passTeam !== p.team;
  giveBall(state, p, { completedPass: completed });
  if (intercepted) say(state, `Intercepted by ${p.name}.`);
}

// ---- the step ----------------------------------------------------------------

export function stepMatch(state, dt, intents) {
  state.events.length = 0;
  state.animT += dt;
  const ball = state.ball;
  for (const c of state.commentary) c.t += dt;
  if (state.pressCallT > 0) state.pressCallT -= dt;
  if (ball.noCatchT > 0) ball.noCatchT -= dt;

  // Phase clock: celebrations and kickoff pauses stop the match clock; restarts do not.
  if (state.phase !== 'fulltime') {
    if (state.phase === 'play' || state.phase === 'throwin' || state.phase === 'corner' || state.phase === 'goalkick') {
      state.elapsed += dt;
      const holder = ballOwner(state);
      state.possessionTime[holder ? holder.team : ball.lastTouchTeam] += dt;
    }
    if (state.phase !== 'play') {
      state.phaseT -= dt;
      if (state.phaseT <= 0) finishPhase(state);
    }
    if (state.elapsed >= state.lengthSec && state.phase !== 'goal' && state.phase !== 'kickoff') {
      state.phase = 'fulltime';
      state.fullTime = true;
      emit(state, 'fulltime', {});
      emit(state, 'whistle', { kind: 'fulltime' });
      say(state, `Full time: ${TEAMS[0].name} ${state.score[0]}-${state.score[1]} ${TEAMS[1].name}.`);
    }
  }

  // Players act on their intents.
  for (const p of state.players) {
    const intent = intents[p.id] || {};
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.celebrateT > 0) p.celebrateT -= dt;
    if (p.reactT > 0) p.reactT -= dt;
    if (p.holdT > 0) p.holdT -= dt;
    movePlayer(state, p, intent, dt);
    if (state.phase === 'play') {
      if (ball.ownerId === p.id) {
        if (intent.action === 'pass') launchPass(state, p, 'ground', intent.aimX ?? p.x, intent.aimY ?? p.y, intent.receiverId ?? -1);
        else if (intent.action === 'through') launchPass(state, p, 'through', intent.aimX ?? p.x, intent.aimY ?? p.y, intent.receiverId ?? -1);
        else if (intent.action === 'lob') launchPass(state, p, 'lob', intent.aimX ?? p.x, intent.aimY ?? p.y, intent.receiverId ?? -1);
        else if (intent.action === 'shoot') launchShot(state, p, intent.aimX ?? attackGoalX(p.team), intent.aimY ?? goalCenterY(), intent.power ?? 0.7);
      } else if (intent.action === 'tackle') attemptTackle(state, p, false);
      else if (intent.action === 'slide') attemptTackle(state, p, true);
    }
  }
  separatePlayers(state);

  // Ball.
  const owner = ballOwner(state);
  if (owner) {
    const bob = Math.sin(state.animT * 11) * (Math.hypot(owner.vx, owner.vy) > 180 ? 2.2 : 0.8);
    const px = -Math.sin(owner.facing) * bob;
    const py = Math.cos(owner.facing) * bob;
    ball.x = owner.x + Math.cos(owner.facing) * 15 + px;
    ball.y = owner.y + Math.sin(owner.facing) * 15 + py;
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.z = 0;
    ball.vz = 0;
  } else if (state.phase === 'play' || state.phase === 'goal') {
    stepLooseBall(state, dt);
    if (state.phase === 'play') {
      resolveBallContact(state);
      if (ball.ownerId < 0) checkBounds(state);
    } else {
      // Let the ball settle in the net during the celebration.
      const gx = attackGoalX(state.lastScorerId >= 0 ? state.players[state.lastScorerId].team : 0);
      ball.x = clamp(ball.x, Math.min(gx, gx + (gx === PITCH.x ? -GOAL.depth : GOAL.depth)), Math.max(gx, gx + (gx === PITCH.x ? -GOAL.depth : GOAL.depth)));
      ball.y = clamp(ball.y, goalCenterY() - GOAL.half + 4, goalCenterY() + GOAL.half - 4);
    }
  }

  // Crowd and confetti.
  const inFinalThird = ball.x > PITCH.x + PITCH.w * 0.66 || ball.x < PITCH.x + PITCH.w * 0.34;
  const crowdTarget = state.phase === 'goal' ? 1 : inFinalThird && state.phase === 'play' ? 0.55 : 0.3;
  state.crowd += (crowdTarget - state.crowd) * Math.min(1, dt * 1.6);
  for (let i = state.confetti.length - 1; i >= 0; i--) {
    const c = state.confetti[i];
    c.life -= dt;
    c.vy += 130 * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
    if (c.life <= 0) state.confetti.splice(i, 1);
  }
}

function finishPhase(state) {
  const r = state.restart;
  if (state.phase === 'goal') {
    const conceding = 1 - (state.lastScorerId >= 0 ? state.players[state.lastScorerId].team : 0);
    resetKickoff(state, conceding);
    return;
  }
  if (state.phase === 'kickoff') {
    state.phase = 'play';
    const taker = state.players[state.kickoffTeam * 7 + 6];
    giveBall(state, taker);
    emit(state, 'whistle', { kind: 'kickoff' });
    emit(state, 'kickoff', { team: state.kickoffTeam });
    return;
  }
  if (!r) {
    state.phase = 'play';
    return;
  }
  if (r.kind === 'throwin') {
    state.phase = 'play';
    giveBall(state, state.players[r.takerId]);
  } else if (r.kind === 'goalkick') {
    state.phase = 'play';
    giveBall(state, state.players[r.takerId]);
  } else if (r.kind === 'corner') {
    state.phase = 'play';
    const taker = state.players[r.takerId];
    const gx = attackGoalX(r.team);
    const spotX = gx + (r.team === 0 ? -SPOT : SPOT);
    const target = nearestPlayer(state, spotX, goalCenterY(), (p) => p.team === r.team && p.role === 'FW') || taker;
    state.ball.x = r.x;
    state.ball.y = r.y;
    giveBall(state, taker);
    launchPass(state, taker, 'lob', spotX + state.rng.range(-24, 24), goalCenterY() + state.rng.range(-40, 40), target.id);
    emit(state, 'cornerCross', { team: r.team });
    say(state, `${taker.name} swings it in…`);
  }
  state.restart = null;
}

function movePlayer(state, p, intent, dt) {
  const ball = state.ball;
  let speed = TUNING.baseSpeed * ROLE_SPEED[p.role];
  if (p.team === 1) speed *= state.difficulty.oppSpeed;
  const isOwner = ball.ownerId === p.id;
  if (isOwner) speed *= TUNING.dribbleMul;
  const sprinting = intent.sprint && p.stamina > 0.03 && p.downT <= 0;
  if (sprinting) {
    speed *= TUNING.sprintMul * (0.74 + 0.26 * p.stamina);
    p.stamina = Math.max(0, p.stamina - TUNING.staminaDrain * dt);
  } else {
    p.stamina = Math.min(1, p.stamina + TUNING.staminaRegen * dt * (Math.hypot(p.vx, p.vy) < 40 ? 1.5 : 1));
  }
  if (intent.dive) speed *= 1.55;

  let dvx = 0;
  let dvy = 0;
  if (p.downT > 0) {
    p.downT -= dt;
  } else if (intent.direct) {
    const mx = intent.moveX || 0;
    const my = intent.moveY || 0;
    const len = Math.hypot(mx, my);
    if (len > 0) {
      dvx = (mx / len) * speed;
      dvy = (my / len) * speed;
    }
  } else if (intent.tx !== undefined) {
    const dx = intent.tx - p.x;
    const dy = intent.ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 2) {
      const arrive = clamp(d / 34, 0, 1);
      dvx = (dx / d) * speed * arrive;
      dvy = (dy / d) * speed * arrive;
    }
  }
  const accel = TUNING.accel * dt;
  p.vx += clamp(dvx - p.vx, -accel, accel);
  p.vy += clamp(dvy - p.vy, -accel, accel);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = clamp(p.x, PITCH.x - 26, PITCH.x + PITCH.w + 26);
  p.y = clamp(p.y, PITCH.y - 18, PITCH.y + PITCH.h + 18);

  if (intent.aiming && intent.aimX !== undefined) {
    p.facing = Math.atan2(intent.aimY - p.y, intent.aimX - p.x);
  } else if (Math.hypot(p.vx, p.vy) > 24) {
    const target = Math.atan2(p.vy, p.vx);
    let d = target - p.facing;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    p.facing += d * Math.min(1, dt * 14);
  } else if (isOwner) {
    p.facing = Math.atan2(ball.y - p.y, ball.x - p.x);
  }
}

function separatePlayers(state) {
  const ps = state.players;
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const b = ps[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 19) {
        const push = ((19 - d) / d) * 0.5;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
  }
}

function stepLooseBall(state, dt) {
  const ball = state.ball;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= TUNING.gravityZ * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) > 90 ? -ball.vz * 0.42 : 0;
      if (ball.vz > 0) emit(state, 'bounce', {});
    }
    const drag = Math.exp(-0.08 * dt);
    ball.vx *= drag;
    ball.vy *= drag;
  } else {
    const f = Math.exp(-TUNING.ballFriction * dt);
    ball.vx *= f;
    ball.vy *= f;
    if (Math.hypot(ball.vx, ball.vy) < 4) {
      ball.vx = 0;
      ball.vy = 0;
    }
  }
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.06;
  // Posts: four circles at the mouth corners.
  const gy = goalCenterY();
  const posts = [
    [PITCH.x, gy - GOAL.half], [PITCH.x, gy + GOAL.half],
    [PITCH.x + PITCH.w, gy - GOAL.half], [PITCH.x + PITCH.w, gy + GOAL.half],
  ];
  for (const [px, py] of posts) {
    const dx = ball.x - px;
    const dy = ball.y - py;
    const d = Math.hypot(dx, dy);
    if (d < TUNING.ballRadius + 4 && d > 0.01 && ball.z < GOAL.barZ + 10) {
      const nx = dx / d;
      const ny = dy / d;
      const dot = ball.vx * nx + ball.vy * ny;
      ball.vx = (ball.vx - 2 * dot * nx) * 0.55;
      ball.vy = (ball.vy - 2 * dot * ny) * 0.55;
      ball.x = px + nx * (TUNING.ballRadius + 5);
      ball.y = py + ny * (TUNING.ballRadius + 5);
      ball.isShot = false;
      emit(state, 'post', {});
      state.crowd = Math.min(1, state.crowd + 0.3);
      // commentary handled by caller via events
      state.commentary.push({ text: 'Off the woodwork!', t: 0 });
      if (state.commentary.length > 3) state.commentary.shift();
    }
  }
  void BOX;
}
