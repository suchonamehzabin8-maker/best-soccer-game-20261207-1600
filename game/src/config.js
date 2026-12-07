// Lantern League — shared constants: view, pitch geometry, kits, formations, difficulty tables.
// Everything geometric lives here so world, ai and render agree on the same floodlit pitch.

export const VIEW = { width: 1280, height: 720 };

// The playing rectangle in canvas pixels. Goals sit just outside the left/right lines.
export const PITCH = { x: 80, y: 104, w: 1120, h: 512 };
export const GOAL = { half: 62, depth: 30, barZ: 44 }; // mouth half-height, net depth, crossbar height in ball-z units
export const BOX = { w: 152, h: 304 }; // penalty box
export const SIX = { w: 62, h: 172 }; // six-yard box
export const SPOT = 102; // penalty spot distance from the line
export const CENTER_R = 78;

export const goalCenterY = () => PITCH.y + PITCH.h / 2;
export const goalLineX = (team) => (team === 0 ? PITCH.x : PITCH.x + PITCH.w); // line a team defends
export const attackGoalX = (team) => (team === 0 ? PITCH.x + PITCH.w : PITCH.x); // line a team attacks

// Team 0 is the player's Riverine Rovers (attack right); team 1 is Ember City (attack left).
export const TEAMS = [
  {
    name: 'Riverine Rovers', short: 'ROV',
    shirt: '#0fb5a8', shirtDark: '#07847a', shorts: '#f4f7f5', socks: '#0fb5a8',
    gkShirt: '#ffd23e', gkShorts: '#1c2430', numberInk: '#06302c',
    players: [
      { num: 1, name: 'D. Rahman', role: 'GK' },
      { num: 2, name: 'S. Park', role: 'DF' },
      { num: 5, name: 'T. Lindqvist', role: 'DF' },
      { num: 4, name: 'J. Okafor', role: 'DF' },
      { num: 6, name: 'R. Costa', role: 'MF' },
      { num: 8, name: 'A. Diallo', role: 'MF' },
      { num: 9, name: 'K. Mensah', role: 'FW' },
    ],
  },
  {
    name: 'Ember City', short: 'EMB',
    shirt: '#d92638', shirtDark: '#9e1424', shorts: '#14181f', socks: '#d92638',
    gkShirt: '#8b5cf6', gkShorts: '#14181f', numberInk: '#ffffff',
    players: [
      { num: 1, name: 'V. Petrov', role: 'GK' },
      { num: 2, name: 'L. Fischer', role: 'DF' },
      { num: 5, name: 'O. Ndiaye', role: 'DF' },
      { num: 3, name: 'H. Brandt', role: 'DF' },
      { num: 7, name: 'I. Sokolov', role: 'MF' },
      { num: 10, name: 'D. Marino', role: 'MF' },
      { num: 9, name: 'E. Kovac', role: 'FW' },
    ],
  },
];

// Formation homes as fractions of the pitch, measured from the team's own goal (fx 0 = own line).
export const FORMATION = [
  { fx: 0.035, fy: 0.5 }, // GK
  { fx: 0.17, fy: 0.22 }, // DF right
  { fx: 0.14, fy: 0.5 }, // DF centre
  { fx: 0.17, fy: 0.78 }, // DF left
  { fx: 0.37, fy: 0.32 }, // MF
  { fx: 0.37, fy: 0.68 }, // MF
  { fx: 0.47, fy: 0.5 }, // FW
];

export function homePoint(team, slot) {
  const f = FORMATION[slot];
  const fx = team === 0 ? f.fx : 1 - f.fx;
  return { x: PITCH.x + fx * PITCH.w, y: PITCH.y + f.fy * PITCH.h };
}

// Difficulty shapes only the opponent (and its keeper): pace, reaction, shooting error, press, saves.
export const DIFFICULTIES = [
  { id: 'amateur', label: 'Amateur', oppSpeed: 0.84, oppReact: 0.3, oppShotErr: 46, oppPress: 0.45, gkReach: 17, gkReact: 0.3, tackleWin: 0.42 },
  { id: 'pro', label: 'Pro', oppSpeed: 0.96, oppReact: 0.2, oppShotErr: 26, oppPress: 0.7, gkReach: 21, gkReact: 0.19, tackleWin: 0.55 },
  { id: 'legend', label: 'Legend', oppSpeed: 1.05, oppReact: 0.13, oppShotErr: 13, oppPress: 0.92, gkReach: 25, gkReact: 0.11, tackleWin: 0.66 },
];

export const MATCH_LENGTHS = [
  { label: '2 min', seconds: 120 },
  { label: '3 min', seconds: 180 },
  { label: '5 min', seconds: 300 },
];

// Player and ball tuning, in pixels and seconds.
export const TUNING = {
  playerRadius: 11,
  ballRadius: 6,
  baseSpeed: 150,
  sprintMul: 1.44,
  dribbleMul: 0.93,
  accel: 980,
  ballFriction: 0.55, // exponential decay rate on the ground
  gravityZ: 920,
  catchRadius: 15,
  gkCatchRadius: 21,
  staminaDrain: 0.24, // per second of sprinting
  staminaRegen: 0.11,
};

export const COLORS = {
  night: '#0a1220',
  surround: '#0e2a1c',
  grassA: '#1d7a3f',
  grassB: '#176b36',
  line: 'rgba(245,250,247,0.92)',
  ink: '#eef4f2',
  panel: 'rgba(8,16,26,0.86)',
  panelEdge: 'rgba(140,220,205,0.35)',
  accent: '#ffd23e',
  teal: '#0fb5a8',
  crimson: '#ff4757',
};
