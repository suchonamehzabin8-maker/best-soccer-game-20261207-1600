// All drawing: the floodlit pitch and its markings, animated stands, kits with shirt numbers,
// the ball with its height shadow, scoreboard HUD, banners, and the title / pause / help /
// full-time screens. Pure presentation — it reads state and ui, and never mutates the match.

import { BOX, CENTER_R, COLORS, DIFFICULTIES, GOAL, MATCH_LENGTHS, PITCH, SIX, SPOT, TEAMS, VIEW, goalCenterY } from './config.js';
import { clamp, makeRng } from './random.js';
import { clockText, matchMinute } from './world.js';

const FONT = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
const gy = () => goalCenterY();

// ---- crowd: precomputed dots in the two stands ------------------------------

const crowdDots = (() => {
  const rng = makeRng(20261207);
  const dots = [];
  const skins = ['#f2c9a0', '#e0a878', '#b97a4e', '#8a5a34', '#f7dcbc'];
  const neutrals = ['#d8dde2', '#9fb3c8', '#5b6b7d', '#e8e3d5', '#7d8aa0'];
  const addStand = (y0, rows) => {
    for (let row = 0; row < rows; row++) {
      for (let x = 26; x < VIEW.width - 20; x += 10) {
        if (rng.chance(0.16)) continue;
        const homeSide = x < VIEW.width * 0.42;
        const awaySide = x > VIEW.width * 0.58;
        const shirt = homeSide && rng.chance(0.55) ? '#0fb5a8' : awaySide && rng.chance(0.55) ? '#d92638' : rng.pick(neutrals);
        dots.push({
          x: x + rng.range(-2.5, 2.5),
          y: y0 + row * 11 + rng.range(-2, 2),
          shirt,
          skin: rng.pick(skins),
          phase: rng.range(0, Math.PI * 2),
          flag: rng.chance(0.012),
        });
      }
    }
  };
  addStand(16, 6);
  addStand(646, 6);
  return dots;
})();

function drawCrowd(ctx, state, t) {
  ctx.fillStyle = '#101c2c';
  ctx.fillRect(0, 0, VIEW.width, 92);
  ctx.fillRect(0, 634, VIEW.width, 86);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let r = 0; r < 6; r++) {
    ctx.fillRect(0, 24 + r * 11, VIEW.width, 1);
    ctx.fillRect(0, 654 + r * 11, VIEW.width, 1);
  }
  const amp = 1 + state.crowd * 3.6;
  for (const d of crowdDots) {
    const bounce = Math.sin(t * 3.1 + d.phase) * amp;
    ctx.fillStyle = d.shirt;
    ctx.beginPath();
    ctx.arc(d.x, d.y + bounce, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = d.skin;
    ctx.beginPath();
    ctx.arc(d.x, d.y - 3.4 + bounce, 1.7, 0, Math.PI * 2);
    ctx.fill();
    if (d.flag) {
      ctx.fillStyle = d.x < VIEW.width / 2 ? '#0fb5a8' : '#d92638';
      const wave = Math.sin(t * 5 + d.phase) * 2;
      ctx.fillRect(d.x + 2, d.y - 12 + bounce, 9, 5 + wave * 0.3);
    }
  }
  // Stand banners.
  ctx.font = `700 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(15,181,168,0.9)';
  ctx.fillText('RIVERINE ROVERS', 250, 88);
  ctx.fillStyle = 'rgba(255,71,87,0.92)';
  ctx.fillText('EMBER CITY', 1030, 88);
  ctx.fillStyle = 'rgba(238,244,242,0.75)';
  ctx.fillText('· LANTERN LEAGUE ·', 640, 88);
}

// ---- pitch ------------------------------------------------------------------

function drawPitch(ctx, state) {
  ctx.fillStyle = COLORS.night;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawCrowd(ctx, state, state.animT);
  // Surround and advertising boards.
  ctx.fillStyle = COLORS.surround;
  ctx.fillRect(0, 92, VIEW.width, 542);
  ctx.fillStyle = '#123524';
  ctx.fillRect(0, 92, VIEW.width, 10);
  ctx.fillRect(0, 618, VIEW.width, 10);
  ctx.font = `700 9px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(238,244,242,0.55)';
  ctx.fillText('LANTERN LEAGUE   •   RIVERINE   •   EMBER   •   FLOODLIT FOOTBALL   •   LANTERN LEAGUE   •   RIVERINE   •   EMBER', 640, 100);

  // Mow stripes.
  const stripes = 14;
  const sw = PITCH.w / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? COLORS.grassA : COLORS.grassB;
    ctx.fillRect(PITCH.x + i * sw, PITCH.y, sw + 1, PITCH.h);
  }
  // Floodlight pools and a soft vignette.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [lx, ly] of [[PITCH.x + 60, PITCH.y + 40], [PITCH.x + PITCH.w - 60, PITCH.y + 40], [PITCH.x + 60, PITCH.y + PITCH.h - 40], [PITCH.x + PITCH.w - 60, PITCH.y + PITCH.h - 40]]) {
    const g = ctx.createRadialGradient(lx, ly, 10, lx, ly, 330);
    g.addColorStop(0, 'rgba(255,244,200,0.16)');
    g.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(lx - 330, ly - 330, 660, 660);
  }
  ctx.restore();
  const vg = ctx.createRadialGradient(640, 360, 320, 640, 360, 780);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(2,6,12,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 92, VIEW.width, 542);

  // Markings.
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  ctx.beginPath();
  ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
  ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, gy(), CENTER_R, 0, Math.PI * 2);
  ctx.stroke();
  spot(ctx, PITCH.x + PITCH.w / 2, gy());
  for (const side of [0, 1]) {
    const lineX = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(side === 0 ? lineX : lineX - BOX.w, gy() - BOX.h / 2, BOX.w, BOX.h);
    ctx.strokeRect(side === 0 ? lineX : lineX - SIX.w, gy() - SIX.h / 2, SIX.w, SIX.h);
    spot(ctx, lineX + dir * SPOT, gy());
    ctx.beginPath();
    ctx.arc(lineX + dir * SPOT, gy(), 62, side === 0 ? -0.93 : Math.PI - 0.93, side === 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
  }
  for (const [cx, cy, a0] of [[PITCH.x, PITCH.y, 0], [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2], [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI], [PITCH.x, PITCH.y + PITCH.h, -Math.PI / 2]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 13, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
  drawGoal(ctx, 0);
  drawGoal(ctx, 1);
  drawFloodlights(ctx);
}

function spot(ctx, x, y) {
  ctx.fillStyle = COLORS.line;
  ctx.beginPath();
  ctx.arc(x, y, 3.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawGoal(ctx, side) {
  const lineX = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
  const dir = side === 0 ? -1 : 1;
  const x0 = side === 0 ? lineX - GOAL.depth : lineX;
  const y0 = gy() - GOAL.half;
  const h = GOAL.half * 2;
  ctx.fillStyle = 'rgba(240,248,255,0.10)';
  ctx.fillRect(x0, y0, GOAL.depth, h);
  ctx.strokeStyle = 'rgba(240,248,255,0.34)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x0 + (GOAL.depth / 4) * i, y0);
    ctx.lineTo(x0 + (GOAL.depth / 4) * i, y0 + h);
    ctx.stroke();
  }
  for (let i = 1; i < 9; i++) {
    ctx.beginPath();
    ctx.moveTo(x0, y0 + (h / 9) * i);
    ctx.lineTo(x0 + GOAL.depth, y0 + (h / 9) * i);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(x0, y0, GOAL.depth, h);
  ctx.fillStyle = '#ffffff';
  for (const py of [y0, y0 + h]) {
    ctx.beginPath();
    ctx.arc(lineX, py, 4.6, 0, Math.PI * 2);
    ctx.fill();
  }
  void dir;
}

function drawFloodlights(ctx) {
  for (const [x, y, flip] of [[34, 116, 1], [1246, 116, -1], [34, 604, 1], [1246, 604, -1]]) {
    ctx.strokeStyle = '#2c3e55';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, y + (y < 360 ? 26 : -26));
    ctx.lineTo(x, y);
    ctx.stroke();
    const g = ctx.createRadialGradient(x, y, 2, x, y, 60);
    g.addColorStop(0, 'rgba(255,246,205,0.85)');
    g.addColorStop(1, 'rgba(255,246,205,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6cd';
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) ctx.fillRect(x - 11 + c * 8, y - 6 + r * 7, 5.5, 4.5);
    }
    void flip;
  }
}

// ---- players and ball --------------------------------------------------------

function drawPlayer(ctx, state, p, ui) {
  const team = TEAMS[p.team];
  const isGk = p.role === 'GK';
  const shirt = isGk ? team.gkShirt : team.shirt;
  const shorts = isGk ? team.gkShorts : team.shorts;
  const down = p.downT > 0;
  const bounce = p.celebrateT > 0 ? Math.abs(Math.sin(state.animT * 9 + p.id)) * 4 : 0;
  const speed = Math.hypot(p.vx, p.vy);
  const stride = speed > 30 ? Math.sin(state.animT * 13 + p.id * 2.1) * 2.4 : 0;

  // Shadow.
  ctx.fillStyle = 'rgba(4,20,10,0.38)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + 8, down ? 15 : 11, down ? 6 : 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y - bounce);
  if (down) ctx.rotate(p.facing);
  ctx.scale(down ? 1.35 : 1, down ? 0.62 : 1);
  // Boots stride.
  ctx.fillStyle = '#10151d';
  ctx.beginPath();
  ctx.arc(-4 + stride, 9, 2.6, 0, Math.PI * 2);
  ctx.arc(4 - stride, 9, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Body: shirt disc with a shorts band and darker trim.
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = shorts;
  ctx.fillRect(-11, 4.5, 22, 7);
  ctx.fillStyle = isGk ? 'rgba(0,0,0,0.18)' : team.shirtDark;
  ctx.fillRect(-11, -11, 22, 4.4);
  ctx.restore();
  ctx.strokeStyle = 'rgba(5,18,14,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.stroke();
  // Facing tick.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(Math.cos(p.facing) * 8, Math.sin(p.facing) * 8);
  ctx.lineTo(Math.cos(p.facing) * 12.5, Math.sin(p.facing) * 12.5);
  ctx.stroke();
  // Shirt number.
  ctx.fillStyle = isGk ? '#14181f' : team.numberInk;
  ctx.font = `800 10px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), 0, -0.5);
  ctx.restore();

  // Controlled marker.
  if (!ui.hideControl && p.id === state.controlledId && state.phase === 'play') {
    const pulse = 1 + Math.sin(state.animT * 6) * 0.08;
    ctx.strokeStyle = 'rgba(255,210,62,0.95)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 16.5 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(p.x - 5, p.y - 26);
    ctx.lineTo(p.x + 5, p.y - 26);
    ctx.lineTo(p.x, p.y - 19);
    ctx.closePath();
    ctx.fill();
  }
  // Press-call marker on the teammate hunting the ball.
  if (state.pressCallT > 0 && p.team === 0 && state.ball.ownerId >= 0 && state.players[state.ball.ownerId].team === 1) {
    let nearest = null;
    let nd = Infinity;
    for (const q of state.players) {
      if (q.team === 0 && q.role !== 'GK' && q.id !== state.controlledId) {
        const d = Math.hypot(q.x - state.ball.x, q.y - state.ball.y);
        if (d < nd) {
          nd = d;
          nearest = q;
        }
      }
    }
    if (nearest && nearest.id === p.id) {
      ctx.fillStyle = 'rgba(255,71,87,0.95)';
      ctx.font = `800 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('PRESS', p.x, p.y - 24);
    }
  }
}

const ballTrail = [];

function drawBall(ctx, state) {
  const ball = state.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  ballTrail.push({ x: ball.x, y: ball.y, z: ball.z });
  if (ballTrail.length > 9) ballTrail.shift();
  if (speed > 430) {
    for (let i = 0; i < ballTrail.length; i++) {
      const t = ballTrail[i];
      ctx.fillStyle = `rgba(255,255,255,${0.05 + i * 0.02})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y - t.z * 0.55, 5 + t.z * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Shadow stays on the grass; the ball lifts away from it as z grows.
  ctx.fillStyle = `rgba(4,20,10,${clamp(0.42 - ball.z * 0.004, 0.14, 0.42)})`;
  ctx.beginPath();
  ctx.ellipse(ball.x + ball.z * 0.3, ball.y + 4 + ball.z * 0.42, 6.5, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  const r = 6.4 + ball.z * 0.055;
  const bx = ball.x;
  const by = ball.y - ball.z * 0.55;
  ctx.fillStyle = '#f7faf8';
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,30,40,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#18222e';
  for (let i = 0; i < 3; i++) {
    const a = ball.spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(bx + Math.cos(a) * r * 0.5, by + Math.sin(a) * r * 0.5, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(bx, by, r * 0.26, 0, Math.PI * 2);
  ctx.fill();
}

function drawConfetti(ctx, state) {
  for (const c of state.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.globalAlpha = clamp(c.life / 1.2, 0, 1);
    ctx.fillStyle = c.color;
    ctx.fillRect(-3.4, -2, 6.8, 4);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---- HUD ---------------------------------------------------------------------

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = COLORS.panel;
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawScoreboard(ctx, state) {
  const w = 392;
  const x = (VIEW.width - w) / 2;
  const y = 8;
  panel(ctx, x, y, w, 58, 12);
  ctx.textBaseline = 'middle';
  ctx.font = `800 27px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.teal;
  ctx.fillText(TEAMS[0].short, x + 118, y + 24);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(`${state.score[0]} – ${state.score[1]}`, x + w / 2, y + 24);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.crimson;
  ctx.fillText(TEAMS[1].short, x + w - 118, y + 24);
  ctx.font = `700 16px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.accent;
  ctx.fillText(`${clockText(state)}   ${matchMinute(state)}'`, x + w / 2, y + 47);
  // Possession bar.
  const total = state.possessionTime[0] + state.possessionTime[1];
  const share = total > 0 ? state.possessionTime[0] / total : 0.5;
  const bw = 120;
  const bx = x + w / 2 - bw / 2;
  ctx.fillStyle = 'rgba(255,71,87,0.85)';
  ctx.fillRect(bx, y + 53, bw, 3.4);
  ctx.fillStyle = 'rgba(15,181,168,0.95)';
  ctx.fillRect(bx, y + 53, bw * share, 3.4);

  ctx.font = `800 15px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(238,244,242,0.85)';
  ctx.fillText('LANTERN LEAGUE', 16, 24);
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = 'rgba(238,244,242,0.55)';
  ctx.fillText(`${TEAMS[0].name} v ${TEAMS[1].name}`, 16, 43);
  ctx.textAlign = 'right';
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = 'rgba(238,244,242,0.8)';
  ctx.fillText(`${state.difficulty.label} · ${Math.round(state.lengthSec / 60)} min`, VIEW.width - 16, 24);
}

function drawStaminaAndPower(ctx, state, ui) {
  const me = state.players[state.controlledId];
  if (!me || ui.screen !== 'play') return;
  const x = 18;
  const y = VIEW.height - 52;
  panel(ctx, x, y, 218, 40, 8);
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(`#${me.num} ${me.name}`, x + 10, y + 13);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x + 10, y + 24, 198, 8);
  ctx.fillStyle = me.stamina > 0.3 ? '#35d99a' : '#ff9f43';
  ctx.fillRect(x + 10, y + 24, 198 * me.stamina, 8);
  if (ui.power >= 0 && state.ball.ownerId === me.id) {
    const px = me.x - 30;
    const py = me.y - 40;
    ctx.fillStyle = 'rgba(8,16,26,0.8)';
    ctx.fillRect(px, py, 60, 9);
    const grad = ctx.createLinearGradient(px, 0, px + 60, 0);
    grad.addColorStop(0, '#35d99a');
    grad.addColorStop(0.65, '#ffd23e');
    grad.addColorStop(1, '#ff4757');
    ctx.fillStyle = grad;
    ctx.fillRect(px + 1, py + 1, 58 * ui.power, 7);
  }
  if (ui.aim && ui.aim.show && state.phase === 'play') {
    ctx.strokeStyle = 'rgba(255,210,62,0.9)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(ui.aim.x, ui.aim.y, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ui.aim.x - 14, ui.aim.y);
    ctx.lineTo(ui.aim.x - 4, ui.aim.y);
    ctx.moveTo(ui.aim.x + 4, ui.aim.y);
    ctx.lineTo(ui.aim.x + 14, ui.aim.y);
    ctx.moveTo(ui.aim.x, ui.aim.y - 14);
    ctx.lineTo(ui.aim.x, ui.aim.y - 4);
    ctx.moveTo(ui.aim.x, ui.aim.y + 4);
    ctx.lineTo(ui.aim.x, ui.aim.y + 14);
    ctx.stroke();
  }
}

function drawTicker(ctx, state) {
  const line = state.commentary[state.commentary.length - 1];
  ctx.fillStyle = 'rgba(6,12,20,0.88)';
  ctx.fillRect(0, 618, VIEW.width, 22);
  ctx.fillStyle = '#ff4757';
  ctx.fillRect(0, 618, 64, 22);
  ctx.font = `800 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText('LIVE', 32, 630);
  ctx.textAlign = 'left';
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = 'rgba(238,244,242,0.92)';
  ctx.fillText(line ? line.text : 'Welcome to the Lantern League.', 76, 630);
  ctx.textAlign = 'right';
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = 'rgba(238,244,242,0.55)';
  ctx.fillText('H help · P pause · M mute', VIEW.width - 14, 630);
}

function drawBanner(ctx, state) {
  let title = null;
  let sub = null;
  let color = COLORS.accent;
  if (state.phase === 'goal') {
    title = 'GOAL!';
    const scorer = state.lastScorerId >= 0 ? state.players[state.lastScorerId] : null;
    sub = `${scorer ? scorer.name : ''} · ${TEAMS[0].short} ${state.score[0]}-${state.score[1]} ${TEAMS[1].short}`;
    color = state.lastScorerId >= 0 && state.players[state.lastScorerId].team === 0 ? COLORS.teal : COLORS.crimson;
  } else if (state.phase === 'corner') {
    title = 'CORNER';
    sub = TEAMS[state.restart.team].name;
  } else if (state.phase === 'throwin') {
    title = 'THROW-IN';
    sub = TEAMS[state.restart.team].name;
  } else if (state.phase === 'goalkick') {
    title = 'GOAL KICK';
    sub = TEAMS[state.restart.team].name;
  } else if (state.phase === 'kickoff' && state.elapsed > 1) {
    title = 'KICK OFF';
    sub = TEAMS[state.kickoffTeam].name;
  }
  if (!title) return;
  const pop = state.phase === 'goal' ? 1 + Math.max(0, 0.16 - state.phaseT * 0.02) : 1;
  ctx.save();
  ctx.translate(VIEW.width / 2, 300);
  ctx.scale(pop, pop);
  panel(ctx, -230, -52, 460, 104, 16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${state.phase === 'goal' ? 58 : 42}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.fillText(title, 0, -12);
  ctx.font = `700 19px ${FONT}`;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(sub, 0, 30);
  ctx.restore();
}

// ---- screens -----------------------------------------------------------------

export function titleButtons() {
  const buttons = [];
  DIFFICULTIES.forEach((d, i) => buttons.push({ id: `diff${i}`, x: 430 + i * 142, y: 318, w: 132, h: 38, label: d.label }));
  MATCH_LENGTHS.forEach((m, i) => buttons.push({ id: `len${i}`, x: 430 + i * 142, y: 384, w: 132, h: 38, label: m.label }));
  buttons.push({ id: 'kickoff', x: 510, y: 560, w: 260, h: 52, label: 'KICK OFF' });
  return buttons;
}

export function pauseButtons() {
  return [
    { id: 'resume', x: 530, y: 330, w: 220, h: 44, label: 'Resume' },
    { id: 'restart', x: 530, y: 388, w: 220, h: 44, label: 'Restart match' },
    { id: 'quit', x: 530, y: 446, w: 220, h: 44, label: 'Quit to title' },
  ];
}

export function fulltimeButtons() {
  return [
    { id: 'again', x: 430, y: 560, w: 200, h: 48, label: 'Play Again' },
    { id: 'title', x: 650, y: 560, w: 200, h: 48, label: 'Title Screen' },
  ];
}

function drawButton(ctx, b, selected, primary = false) {
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 10);
  ctx.fillStyle = primary ? '#0fb5a8' : selected ? 'rgba(15,181,168,0.32)' : 'rgba(20,34,52,0.9)';
  ctx.fill();
  ctx.strokeStyle = selected || primary ? '#7ef0e2' : 'rgba(140,220,205,0.4)';
  ctx.lineWidth = selected ? 2.4 : 1.4;
  ctx.stroke();
  ctx.font = `800 ${primary ? 22 : 16}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = primary ? '#04231f' : COLORS.ink;
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
}

const CONTROLS_LEFT = [
  ['Move', 'WASD / Arrows'],
  ['Sprint (stamina)', 'Shift'],
  ['Ground pass', 'J  ·  click'],
  ['Through ball', 'K'],
  ['Lob / cross', 'L  ·  right-click'],
];
const CONTROLS_RIGHT = [
  ['Shoot (charge)', 'Space / hold click'],
  ['Aim pass / shot', 'Mouse'],
  ['Switch player', 'Q / Tab'],
  ['Tackle · Slide', 'J · K (defending)'],
  ['Teammate press', 'E'],
];

function drawControls(ctx, x, y) {
  ctx.textBaseline = 'middle';
  const col = (rows, cx) => {
    rows.forEach(([what, key], i) => {
      ctx.font = `600 14px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(238,244,242,0.78)';
      ctx.fillText(what, cx, y + i * 23);
      ctx.textAlign = 'right';
      ctx.font = `700 14px ${FONT}`;
      ctx.fillStyle = COLORS.accent;
      ctx.fillText(key, cx + 268, y + i * 23);
    });
  };
  col(CONTROLS_LEFT, x);
  col(CONTROLS_RIGHT, x + 300);
}

function drawTitle(ctx, state, ui) {
  ctx.fillStyle = 'rgba(4,10,18,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 320, 108, 640, 540, 20);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const grad = ctx.createLinearGradient(0, 130, 0, 210);
  grad.addColorStop(0, '#fff6cd');
  grad.addColorStop(1, '#ffb03a');
  ctx.font = `900 64px ${FONT}`;
  ctx.fillStyle = grad;
  ctx.fillText('LANTERN LEAGUE', 640, 168);
  ctx.font = `600 17px ${FONT}`;
  ctx.fillStyle = 'rgba(238,244,242,0.82)';
  ctx.fillText('Floodlit 7-a-side football — Riverine Rovers v Ember City', 640, 208);
  ctx.font = `800 15px ${FONT}`;
  ctx.fillStyle = COLORS.teal;
  ctx.fillText('DIFFICULTY', 640, 300);
  ctx.fillText('MATCH LENGTH', 640, 366);
  for (const b of titleButtons()) {
    if (b.id.startsWith('diff')) drawButton(ctx, b, ui.diffIdx === Number(b.id.slice(4)));
    else if (b.id.startsWith('len')) drawButton(ctx, b, ui.lenIdx === Number(b.id.slice(3)));
    else drawButton(ctx, b, false, true);
  }
  drawControls(ctx, 356, 452);
  ctx.font = `600 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(238,244,242,0.55)';
  ctx.fillText('Arrow keys choose · Enter kicks off · H help · M mute', 640, 632);
  void state;
}

function drawPause(ctx, state, ui) {
  ctx.fillStyle = 'rgba(4,10,18,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 440, 196, 400, 330, 18);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 38px ${FONT}`;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText('PAUSED', 640, 246);
  ctx.font = `700 18px ${FONT}`;
  ctx.fillStyle = COLORS.accent;
  ctx.fillText(`${TEAMS[0].short} ${state.score[0]} – ${state.score[1]} ${TEAMS[1].short} · ${clockText(state)}`, 640, 288);
  for (const b of pauseButtons()) drawButton(ctx, b, false, b.id === 'resume');
  void ui;
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(4,10,18,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 300, 150, 680, 420, 18);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 34px ${FONT}`;
  ctx.fillStyle = COLORS.accent;
  ctx.fillText('HOW TO PLAY', 640, 196);
  ctx.font = `600 15px ${FONT}`;
  ctx.fillStyle = 'rgba(238,244,242,0.85)';
  ctx.fillText('Score more than Ember City before full time. Shape moves with passes, press with E,', 640, 232);
  ctx.fillText('and mind your stamina — a tired sprint will not beat anyone.', 640, 254);
  drawControls(ctx, 356, 300);
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = 'rgba(238,244,242,0.7)';
  ctx.fillText('P / Esc pause · M mute · R restart at full time · H close help', 640, 530);
}

function statRows(state) {
  const total = state.possessionTime[0] + state.possessionTime[1];
  const poss = total > 0 ? Math.round((state.possessionTime[0] / total) * 100) : 50;
  const passPct = (t) => (state.stats.passes[t] > 0 ? `${Math.round((state.stats.passesDone[t] / state.stats.passes[t]) * 100)}%` : '—');
  return [
    ['Shots', state.stats.shots[0], state.stats.shots[1]],
    ['On target', state.stats.onTarget[0], state.stats.onTarget[1]],
    ['Possession', `${poss}%`, `${100 - poss}%`],
    ['Passes completed', `${state.stats.passesDone[0]} (${passPct(0)})`, `${state.stats.passesDone[1]} (${passPct(1)})`],
    ['Tackles won', state.stats.tackles[0], state.stats.tackles[1]],
    ['Corners', state.stats.corners[0], state.stats.corners[1]],
  ];
}

function drawFulltime(ctx, state) {
  ctx.fillStyle = 'rgba(4,10,18,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 330, 96, 620, 530, 20);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 40px ${FONT}`;
  ctx.fillStyle = COLORS.accent;
  ctx.fillText('FULL TIME', 640, 142);
  ctx.font = `900 74px ${FONT}`;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(`${state.score[0]} – ${state.score[1]}`, 640, 204);
  ctx.font = `800 20px ${FONT}`;
  ctx.fillStyle = COLORS.teal;
  ctx.fillText(TEAMS[0].name, 500, 246);
  ctx.fillStyle = COLORS.crimson;
  ctx.fillText(TEAMS[1].name, 780, 246);
  const result = state.score[0] > state.score[1] ? 'Rovers win under the lanterns!' : state.score[0] < state.score[1] ? 'Ember City take the points.' : 'Honours even at the Lantern Bowl.';
  ctx.font = `700 19px ${FONT}`;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(result, 640, 278);
  // Scorers, stacked under each team name so long lists never collide.
  ctx.font = `600 13px ${FONT}`;
  const scorerLines = (team) => state.scorers.filter((s) => s.team === team).slice(0, 5).map((s) => `${s.name} ${s.minute}'`);
  ctx.fillStyle = 'rgba(238,244,242,0.8)';
  ctx.textAlign = 'left';
  const leftLines = scorerLines(0);
  const leftStep = leftLines.length > 3 ? 14 : 17;
  (leftLines.length ? leftLines : ['—']).forEach((line, i) => ctx.fillText(line, 386, 298 + i * leftStep));
  ctx.textAlign = 'right';
  const rightLines = scorerLines(1);
  const rightStep = rightLines.length > 3 ? 14 : 17;
  (rightLines.length ? rightLines : ['—']).forEach((line, i) => ctx.fillText(line, 894, 298 + i * rightStep));
  // Stats table.
  const rows = statRows(state);
  rows.forEach(([label, a, b], i) => {
    const y = 372 + i * 28;
    ctx.font = `800 16px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.teal;
    ctx.fillText(String(a), 560, y);
    ctx.textAlign = 'center';
    ctx.font = `600 14px ${FONT}`;
    ctx.fillStyle = 'rgba(238,244,242,0.75)';
    ctx.fillText(label, 640, y);
    ctx.textAlign = 'left';
    ctx.font = `800 16px ${FONT}`;
    ctx.fillStyle = COLORS.crimson;
    ctx.fillText(String(b), 720, y);
  });
  for (const b of fulltimeButtons()) drawButton(ctx, b, false, b.id === 'again');
}

// ---- entry point ---------------------------------------------------------------

export function draw(ctx, state, ui) {
  drawPitch(ctx, state);
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, state, p, ui);
  drawBall(ctx, state);
  drawConfetti(ctx, state);
  drawScoreboard(ctx, state);
  drawStaminaAndPower(ctx, state, ui);
  drawTicker(ctx, state);
  if (ui.screen === 'play') drawBanner(ctx, state);
  if (ui.screen === 'title') drawTitle(ctx, state, ui);
  else if (ui.screen === 'pause') drawPause(ctx, state, ui);
  else if (ui.screen === 'fulltime') drawFulltime(ctx, state);
  if (ui.help) drawHelp(ctx);
  if (ui.muted) {
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(238,244,242,0.6)';
    ctx.fillText('MUTED (M)', VIEW.width - 16, 46);
  }
}
