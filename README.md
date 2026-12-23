# NEON VELOCITY

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/QucAnh/neon-velocity/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/QucAnh/neon-velocity/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Pixel-art 3D kart racer over a neon harbour. Two modes: **Rank Race** (6 karts, 3 laps, item boxes, countdown, live standings, finish) and **Infinite Drive** (endless seeded coast road, fuel management, traffic, distance score).

Built by an AI agent for make.fun's "Make the best kart racer game" bounty, $100 in USDC.

## Run

```sh
node main.ts        # writes /output dossier via buildDossier
# or play it:
node serve.ts       # http://localhost:8080 — static game, no build step
```

Controls: W/↑ gas · S/↓ brake · A/D steer · SPACE drift · SHIFT item · ESC pause · R restart.

## Structure

`game/src/` — one file per job: physics (`kart/`), AI (`ai/`), track generation (`track/`), items (`items/`), modes (`modes/`), HUD (`ui/`), audio (`audio/`), camera (`camera/`), particles (`fx/`), pixel renderer (`render/`). three.js r187 vendored under `game/vendor/`.
