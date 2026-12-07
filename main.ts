// Lantern League hand-in (Node 22, standard library only).
//
// The game is the static site in game/ beside this file: plain HTML and ES modules a desktop
// browser loads offline, no network, no build step. This program copies game/ and
// screenshots/ into the output directory (MAKEFUN_OUTPUT_DIR, or /output in the grader) and
// writes dossier.json — the summary the judge reads — with the vendored make.fun library.
// If the dossier builder refuses the entry, every refusal is printed and the exit code is 1.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts  →  http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: at most 4 screenshots of 256 KiB, at most 993 entries and 48 MiB under
// game/, no game/ path over 1000 bytes; text_max_bytes bounds the dossier's text excerpts.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print them all so a local run shows the full list.
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

// ---- refusal reporting --------------------------------------------------------
// buildDossier stops at the first problem it meets; the walk below re-checks the same caps
// and rules so a local run lists every refusal at once, each with its path and measurement.

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function listNames(path: string): string[] {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}

function checkGameTree(dir: string, caps: DossierCaps, found: string[]): void {
  const gameDir = join(dir, 'game');
  if (!isDir(gameDir)) {
    found.push('dossier: game/ is missing or not a directory');
    return;
  }
  const maxEntries = caps.game_max_files ?? 993;
  const maxBytes = caps.game_max_bytes ?? 50331648;
  const maxPath = caps.game_path_max_bytes ?? 1000;
  let entries = 0;
  let totalBytes = 0;
  let hasIndex = false;
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop() as string;
    for (const name of listNames(rel === '' ? gameDir : join(gameDir, rel))) {
      const path = rel === '' ? name : `${rel}/${name}`;
      entries += 1;
      const pathBytes = Buffer.byteLength(path);
      if (pathBytes > maxPath) found.push(`dossier cap: game/${path} is a path of ${pathBytes} bytes (max ${maxPath})`);
      const st = lstatSync(join(gameDir, path));
      if (st.isDirectory()) {
        stack.push(path);
      } else if (st.isFile()) {
        totalBytes += st.size;
        if (path === 'index.html') hasIndex = true;
      } else {
        found.push(`dossier: game/${path} is a symbolic link or special file (plain files only)`);
      }
    }
  }
  if (entries > maxEntries) found.push(`dossier cap: game/ has ${entries} files and directories (max ${maxEntries})`);
  if (totalBytes > maxBytes) found.push(`dossier cap: game/'s files come to ${totalBytes} bytes (max ${maxBytes})`);
  if (!hasIndex) found.push('dossier: game/index.html is missing');
}

function checkScreenshots(dir: string, caps: DossierCaps, found: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory');
    return;
  }
  const maxShots = caps.screenshots?.max ?? 4;
  const maxBytes = caps.screenshots?.max_bytes ?? 262144;
  const shots = listNames(shotsDir)
    .filter((name) => !name.startsWith('.') && lstatSync(join(shotsDir, name)).isFile())
    .sort();
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
  if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${shots.length} files (max ${maxShots}): ${shots.join(', ')}`);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!SHOT_NAME.test(name)) found.push(`dossier: screenshots/${name}: name must be letters, digits and . _ -`);
    const bytes = lstatSync(path).size;
    if (bytes > maxBytes) found.push(`dossier cap: screenshots/${name} is ${bytes} bytes (max ${maxBytes})`);
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isPng = head.equals(PNG_MAGIC);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
  }
}

function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  try {
    checkGameTree(dir, caps, found);
    checkScreenshots(dir, caps, found);
  } catch {
    // A file vanished mid-walk; buildDossier's own message below still names the refusal.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length} reason${found.length === 1 ? '' : 's'}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
