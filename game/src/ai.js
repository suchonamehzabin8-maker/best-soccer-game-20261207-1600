// Decision-making for everyone the human is not steering: Ember City's build-up and press,
// Rovers' supporting runs, both keepers, and where bodies stand at restarts. Each frame it
// returns one intent per player; world.js turns intents into motion and ball actions.

import { BOX, GOAL, PITCH, SPOT, attackGoalX, goalCenterY, goalLineX, homePoint } from './config.js';
import { clamp, dist } from './random.js';
import { ballOwner, nearestPlayer } from './world.js';

const CENTER = { x: PITCH.x + PITCH.w / 2, y: goalCenterY() };

function shiftedHome(state, p, strength = 0.3) {
  const home = homePoint(p.team, p.slot);
  const ball = state.ball;
  return {
    x: clamp(home.x + (ball.x - CENTER.x) * strength, PITCH.x + 16, PITCH.x + PITCH.w - 16),
    y: clamp(home.y + (ball.y - CENTER.y) * strength * 0.72, PITCH.y + 16, PITCH.y + PITCH.h - 16),
  };
}

function laneClearance(state, from, to, againstTeam) {
  // Smallest distance from any opponent to the pass segment; bigger is a cleaner lane.
  let min = Infinity;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len2 = dx * dx + dy * dy || 1;
  for (const o of state.players) {
    if (o.team !== againstTeam || o.role === 'GK') continue;
    const t = clamp(((o.x - from.x) * dx + (o.y - from.y) * dy) / len2, 0, 1);
    const px = from.x + dx * t;
    const py = from.y + dy * t;
    min = Math.min(min, dist(px, py, o.x, o.y));
  }
  return min;
}

function openness(state, p) {
  const near = nearestPlayer(state, p.x, p.y, (o) => o.team !== p.team);
  return near ? dist(p.x, p.y, near.x, near.y) : 300;
}

function chooseReceiver(state, passer, { throughBias = false } = {}) {
  let best = null;
  let bestScore = -Infinity;
  for (const m of state.players) {
    if (m.team !== passer.team || m.id === passer.id || m.role === 'GK') continue;
    const d = dist(passer.x, passer.y, m.x, m.y);
    if (d < 40) continue;
    const forward = (passer.team === 0 ? m.x - passer.x : passer.x - m.x) / PITCH.w;
    const lane = laneClearance(state, passer, m, 1 - passer.team);
    let score = forward * 1.9 + clamp(openness(state, m), 0, 160) / 160 + clamp(lane, 0, 90) / 90 - d / 1400;
    if (throughBias && m.role === 'FW') score += 0.45;
    if (m.role === 'FW') score += 0.12;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

function interceptPoint(state, p) {
  const ball = state.ball;
  const d = dist(p.x, p.y, ball.x, ball.y);
  const t = clamp(d / 430, 0, 0.65);
  return {
    x: clamp(ball.x + ball.vx * t, PITCH.x + 8, PITCH.x + PITCH.w - 8),
    y: clamp(ball.y + ball.vy * t, PITCH.y + 8, PITCH.y + PITCH.h - 8),
  };
}

function goalkeeperIntent(state, gk) {
  const ball = state.ball;
  const gy = goalCenterY();
  const lineX = goalLineX(gk.team);
  const dir = gk.team === 0 ? 1 : -1;
  if (ball.ownerId === gk.id) {
    if (gk.holdT > 0) return { tx: gk.x, ty: gk.y, sprint: false };
    // Distribute: mostly to a defender or midfielder in space, sometimes long to the striker.
    const receiver = chooseReceiver(state, gk);
    const longBall = receiver && receiver.role === 'FW' && state.rng.chance(0.5);
    return {
      tx: gk.x, ty: gk.y, sprint: false,
      action: longBall ? 'lob' : 'pass',
      receiverId: receiver ? receiver.id : -1,
      aimX: receiver ? receiver.x : CENTER.x, aimY: receiver ? receiver.y : gy,
    };
  }
  // A shot is coming: once the reaction delay passes, dive at the predicted crossing point.
  if (ball.isShot && ball.shotTeam !== gk.team && Math.sign(ball.vx) === (gk.team === 0 ? -1 : 1)) {
    if (gk.reactT > 0) return { tx: gk.x, ty: gk.y, sprint: false };
    const planeX = lineX + dir * 10;
    const t = Math.abs(ball.vx) > 1 ? (planeX - ball.x) / ball.vx : 0;
    const yAt = clamp(ball.y + ball.vy * Math.max(0, t), gy - GOAL.half - 16, gy + GOAL.half + 16);
    return { tx: planeX, ty: yAt, sprint: true, dive: true };
  }
  // Loose ball close to goal with nobody nearer: come and claim it.
  if (ball.ownerId < 0) {
    const dBall = dist(gk.x, gk.y, ball.x, ball.y);
    const nearestOpp = nearestPlayer(state, ball.x, ball.y, (o) => o.team !== gk.team);
    const oppD = nearestOpp ? dist(ball.x, ball.y, nearestOpp.x, nearestOpp.y) : 999;
    if (dBall < 150 && dBall < oppD + 30 && Math.abs(ball.x - lineX) < BOX.w) {
      const ip = interceptPoint(state, gk);
      return { tx: ip.x, ty: ip.y, sprint: true };
    }
  }
  const ballDist = Math.abs(ball.x - lineX);
  const advance = 14 + clamp((340 - ballDist) / 14, 0, 24);
  return {
    tx: lineX + dir * advance,
    ty: clamp(gy + (ball.y - gy) * 0.52, gy - GOAL.half - 8, gy + GOAL.half + 8),
    sprint: Math.abs(ball.y - gk.y) > 70,
  };
}

function carrierIntent(state, p, dt) {
  const ball = state.ball;
  const gy = goalCenterY();
  const gx = attackGoalX(p.team);
  const distGoal = dist(p.x, p.y, gx, gy);
  const presser = nearestPlayer(state, p.x, p.y, (o) => o.team !== p.team);
  const pressure = presser ? dist(p.x, p.y, presser.x, presser.y) : 999;
  p.thinkT -= dt;
  const canDecide = p.thinkT <= 0;
  if (canDecide) p.thinkT = (p.team === 1 ? state.difficulty.oppReact : 0.17) + state.rng.range(0, 0.09);

  if (canDecide && (distGoal < 332 || (distGoal < 384 && pressure > 85)) && Math.abs(p.y - gy) < 235) {
    const gk = state.players[(1 - p.team) * 7];
    const cornerY = gy + (gk.y > gy ? -1 : 1) * (GOAL.half - 13);
    const err = p.team === 1 ? state.difficulty.oppShotErr : 19;
    return {
      tx: p.x, ty: p.y, sprint: false, action: 'shoot',
      aimX: gx, aimY: cornerY + state.rng.range(-err, err),
      power: clamp(0.5 + distGoal / 620 + state.rng.range(-0.06, 0.1), 0.4, 0.97),
    };
  }
  if (canDecide && (pressure < 52 || (distGoal > 340 && state.rng.chance(0.35)))) {
    const receiver = chooseReceiver(state, p, { throughBias: true });
    if (receiver) {
      const lane = laneClearance(state, p, receiver, 1 - p.team);
      const d = dist(p.x, p.y, receiver.x, receiver.y);
      const fwRun = receiver.role === 'FW' && (p.team === 0 ? receiver.x > p.x + 60 : receiver.x < p.x - 60);
      const action = fwRun && lane > 34 ? 'through' : lane < 26 && d > 170 ? 'lob' : 'pass';
      return { tx: p.x, ty: p.y, sprint: false, action, receiverId: receiver.id, aimX: receiver.x, aimY: receiver.y };
    }
  }
  // Dribble: head for goal, bending away from the nearest defender.
  let tx = gx;
  let ty = gy + clamp(p.y - gy, -120, 120) * 0.4;
  if (presser && pressure < 120) {
    const away = p.y >= presser.y ? 1 : -1;
    ty = clamp(p.y + away * 130, PITCH.y + 30, PITCH.y + PITCH.h - 30);
    tx = p.x + (p.team === 0 ? 150 : -150);
  }
  void ball;
  return { tx, ty, sprint: pressure > 60 && distGoal > 170 };
}

function supportIntent(state, p) {
  const ball = state.ball;
  const owner = ballOwner(state);
  const gy = goalCenterY();
  const gx = attackGoalX(p.team);
  if (p.role === 'FW' && owner && owner.team === p.team) {
    // Run in behind when a midfielder has it in the middle third.
    const inMiddle = Math.abs(ball.x - CENTER.x) < PITCH.w * 0.24;
    if (inMiddle || Math.abs(ball.x - gx) < PITCH.w * 0.42) {
      return {
        tx: clamp(gx + (p.team === 0 ? -120 : 120), PITCH.x + 30, PITCH.x + PITCH.w - 30),
        ty: clamp(gy + (p.slot % 2 ? 66 : -66), PITCH.y + 30, PITCH.y + PITCH.h - 30),
        sprint: true,
      };
    }
  }
  const home = shiftedHome(state, p, 0.34);
  // Offer a passing angle: sidestep when the lane from the carrier is blocked.
  if (owner && owner.team === p.team && laneClearance(state, owner, p, 1 - p.team) < 24) {
    home.y = clamp(home.y + (p.y >= owner.y ? 56 : -56), PITCH.y + 20, PITCH.y + PITCH.h - 20);
  }
  return { tx: home.x, ty: home.y, sprint: dist(p.x, p.y, home.x, home.y) > 130 };
}

function defendIntent(state, p, pressRank, dt) {
  const ball = state.ball;
  const carrier = ballOwner(state);
  const gy = goalCenterY();
  const ownGoalX = goalLineX(p.team);
  if (carrier && carrier.team !== p.team) {
    const pressLimit = p.team === 1 ? (state.difficulty.oppPress > 0.6 ? 2 : 1) : state.pressCallT > 0 ? 2 : 1;
    if (pressRank < pressLimit) {
      const t = clamp(dist(p.x, p.y, carrier.x, carrier.y) / 300, 0, 0.4);
      const tx = carrier.x + carrier.vx * t;
      const ty = carrier.y + carrier.vy * t;
      const d = dist(p.x, p.y, carrier.x, carrier.y);
      let action = null;
      p.thinkT -= dt;
      if (p.thinkT <= 0) {
        p.thinkT = 0.2 + state.rng.range(0, 0.12);
        if (d < 26) action = 'tackle';
        else if (d < 42 && state.rng.chance(0.35)) action = 'slide';
      }
      return { tx, ty, sprint: d > 46, action };
    }
    if (pressRank === pressLimit) {
      // Second man cuts the lane to the most dangerous receiver.
      const danger = chooseReceiver(state, carrier);
      if (danger) {
        return {
          tx: carrier.x + (danger.x - carrier.x) * 0.45,
          ty: carrier.y + (danger.y - carrier.y) * 0.45,
          sprint: false,
        };
      }
    }
    // Mark goal-side of the nearest opponent, anchored to a shifted home.
    const home = shiftedHome(state, p, 0.42);
    const mark = nearestPlayer(state, p.x, p.y, (o) => o.team !== p.team && o.role !== 'GK');
    if (mark && dist(p.x, p.y, mark.x, mark.y) < 190) {
      return {
        tx: mark.x + (ownGoalX - mark.x) * 0.22,
        ty: mark.y + (gy - mark.y) * 0.18,
        sprint: dist(p.x, p.y, mark.x, mark.y) > 90,
      };
    }
    return { tx: home.x, ty: home.y, sprint: dist(p.x, p.y, home.x, home.y) > 120 };
  }
  // Loose ball: the two nearest chase, everyone else holds shape.
  if (ball.ownerId < 0) {
    if (ball.passTargetId === p.id || pressRank < 2) {
      const ip = interceptPoint(state, p);
      return { tx: ip.x, ty: ip.y, sprint: true };
    }
    const home = shiftedHome(state, p, 0.36);
    return { tx: home.x, ty: home.y, sprint: false };
  }
  const home = shiftedHome(state, p, 0.3);
  return { tx: home.x, ty: home.y, sprint: false };
}

function restartIntent(state, p) {
  const r = state.restart;
  const ball = state.ball;
  if (state.phase === 'kickoff') return { tx: p.kickSpot.x, ty: p.kickSpot.y, sprint: false };
  if (state.phase === 'goal') {
    const scorerTeam = state.lastScorerId >= 0 ? state.players[state.lastScorerId].team : -1;
    if (p.id === state.lastScorerId) {
      const gx = attackGoalX(p.team);
      return { tx: gx + (p.team === 0 ? -40 : 40), ty: PITCH.y + 46, sprint: true };
    }
    if (p.team === scorerTeam && p.celebrateT > 0) {
      const scorer = state.players[state.lastScorerId];
      return { tx: scorer.x + (p.slot - 3) * 22, ty: scorer.y + 26, sprint: true };
    }
    const home = shiftedHome(state, p, 0.1);
    return { tx: home.x, ty: home.y, sprint: false };
  }
  if (!r) return { tx: p.x, ty: p.y, sprint: false };
  if (p.id === r.takerId) return { tx: r.x, ty: r.y, sprint: dist(p.x, p.y, r.x, r.y) > 60 };
  if (r.kind === 'corner') {
    const gy = goalCenterY();
    const gx = attackGoalX(r.team);
    const spotX = gx + (r.team === 0 ? -SPOT : SPOT);
    if (p.team === r.team) {
      const spots = [
        { x: spotX, y: gy - 30 }, { x: spotX + (r.team === 0 ? -36 : 36), y: gy + 44 },
        { x: gx + (r.team === 0 ? -52 : 52), y: gy + 8 }, { x: spotX + (r.team === 0 ? -90 : 90), y: gy - 70 },
      ];
      const s = spots[p.slot % spots.length];
      return { tx: s.x, ty: s.y, sprint: true };
    }
    const mark = nearestPlayer(state, p.x, p.y, (o) => o.team === r.team && o.role !== 'GK');
    if (mark) return { tx: mark.x + (gx - mark.x) * 0.16, ty: mark.y, sprint: true };
    return { tx: spotX, ty: gy, sprint: true };
  }
  if (r.kind === 'throwin') {
    if (p.team === r.team) {
      const home = shiftedHome(state, p, 0.2);
      const near = dist(p.x, p.y, r.x, r.y) < 240;
      return near
        ? { tx: clamp(r.x + (p.slot - 3) * 46, PITCH.x + 20, PITCH.x + PITCH.w - 20), ty: r.y + (r.y < goalCenterY() ? 52 : -52), sprint: false }
        : { tx: home.x, ty: home.y, sprint: false };
    }
    const home = shiftedHome(state, p, 0.3);
    return { tx: home.x, ty: home.y, sprint: false };
  }
  // Goal kick: spread out for the keeper's distribution.
  const home = shiftedHome(state, p, 0.12);
  void ball;
  return { tx: home.x, ty: home.y, sprint: false };
}

export function computeIntents(state, dt = 1 / 60) {
  const intents = new Array(state.players.length);
  const carrier = ballOwner(state);
  // Press ranks per team, by distance to the carrier (or to the loose ball).
  const ranks = new Map();
  for (let team = 0; team < 2; team++) {
    const sorted = state.players
      .filter((p) => p.team === team && p.role !== 'GK')
      .sort((a, b) => dist(a.x, a.y, state.ball.x, state.ball.y) - dist(b.x, b.y, state.ball.x, state.ball.y));
    sorted.forEach((p, i) => ranks.set(p.id, i));
  }
  for (const p of state.players) {
    if (state.phase !== 'play') {
      intents[p.id] = restartIntent(state, p);
    } else if (p.role === 'GK') {
      intents[p.id] = goalkeeperIntent(state, p);
    } else if (carrier && carrier.id === p.id) {
      intents[p.id] = carrierIntent(state, p, dt);
    } else if (carrier && carrier.team === p.team) {
      intents[p.id] = supportIntent(state, p);
    } else {
      intents[p.id] = defendIntent(state, p, ranks.get(p.id) ?? 5, dt);
    }
  }
  return intents;
}
