// NEON VELOCITY hand-in program (Node 22, standard library only).
//
// The game itself is the static file tree under game/ (index.html and its ES
// modules, three.js vendored under game/vendor/, no build step, no network).
// This program copies game/ and screenshots/ into the output directory and
// writes dossier.json — the summary the judge reads — with buildDossier from
// vendor/makefun-game.ts, the kit's library kept byte for byte unchanged.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The caps the bounty's scorer applies: the dossier text, the screenshots and
// the game tree. buildDossier stops at the first refusal, so report it.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}