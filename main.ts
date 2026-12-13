// Clockwork Greenhouse — hand-in program for the make.fun best-maze-game bounty.
// Node 22, standard library only. It copies this repository's game/ and
// screenshots/ folders into the output directory (/output in the grader, or
// MAKEFUN_OUTPUT_DIR locally) and writes dossier.json there with the vendored
// make.fun library, exactly as the bounty contract requires.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: game/ at most 993 entries and 48 MiB, paths at most 1000
// bytes, at most 4 screenshots of at most 256 KiB each, dossier text 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

if (!existsSync(join(repoRoot, 'game', 'index.html'))) {
  console.error('main.ts: game/index.html is missing — the game page must sit at game/index.html.');
  process.exit(1);
}

copyTree(join(repoRoot, 'game'), join(outputDir, 'game'));
copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const shotsDir = join(outputDir, 'screenshots');
  const shotCount = existsSync(shotsDir) ? readdirSync(shotsDir).length : 0;
  console.log('dossier.json written to ' + join(outputDir, 'dossier.json'));
  console.log('dossier bytes: ' + Buffer.byteLength(dossier) + ' (screenshots handed in: ' + shotCount + ')');
} catch (err) {
  if (err instanceof DossierError) {
    console.error('main.ts: the dossier was refused: ' + err.message);
    console.error('Fix the named file, then run again: MAKEFUN_OUTPUT_DIR=out node main.ts');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
