# clockwork-greenhouse-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![make.fun rank](https://make.fun/badge/best-maze-game-20261212-1200/duyplus2022/clockwork-greenhouse-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard)
[![make.fun reward](https://make.fun/badge/best-maze-game-20261212-1200/duyplus2022/clockwork-greenhouse-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

**Clockwork Greenhouse** is a top-down maze game set in a glass greenhouse whose living hedges are wound by brass gears. Every 18 seconds the greenhouse clock winds up — gears spin, ratchets click — and its brass gates swing: shortcuts open while others close, so the best route keeps changing under your feet. Gather the **3 brass seeds** hidden in each wing to unlock the exit gate, then slip out through the green arch. Three wings grow larger and more tangled, and your run is timed and step-counted from the first seed to the final escape.

## How to play

1. Press **Wind the clock & start** (or Enter) on the title screen.
2. Walk the terracotta paths and collect all **3 brass seeds** in the wing. The exit gate stays locked — padlock showing — until you carry all three.
3. Reach the **EXIT** arch in the bottom-right corner to clear the wing.
4. Clear all three wings to escape the greenhouse. Your total time and total steps are shown on the win screen.

The **greenhouse map** (top right) fills in as you explore: explored paths appear in terracotta, seeds you have charted glow gold, and the exit arch is faintly charted from the start. The **hedge clock** bar counts down to the next gate shift and flashes red while the gears wind up, so a closing shortcut never surprises you without warning. Brass gates are pure shortcuts — the wing is always solvable, but the *fast* route depends on which way the clock has swung them.

## Controls

| Input | Action |
|---|---|
| `W` `A` `S` `D` or Arrow keys | Walk one tile (interrupts auto-walk) |
| Mouse click on a tile | Auto-walk there along the shortest open route |
| `P` | Pause / resume (the clock holds too) |
| `R` | Restart the current wing |
| `Enter` | Start the game / confirm the level-complete banner |

Sound is generated in code with WebAudio — soft footstep ticks, seed chimes, ratchet clicks during wind-up, and a heavy clunk when the gates swing. Use the **Sound** button under the board to mute.

## The three wings

- **Wing I — Seedling Rows** (15×11, 6 gates): learn the clock.
- **Wing II — The Fern Court** (19×13, 8 gates): longer detours, more gate play.
- **Wing III — The Grand Glasshouse** (23×15, 10 gates): the full tangle.

## Gardener's tips

- A shut brass gate is only ever 18 seconds from swinging — sometimes waiting beside a gate beats a long detour.
- Click-to-move always takes the shortest *currently open* route, and it replans by itself when a gate closes mid-walk.
- Seeds sit far from the entrance by design; chart them on the map first, then plan one loop that sweeps all three.
- Wrong turns cost time, not lives — but the clock never stops, so every dead end is paid for in seconds.

## Run it

The game is plain static files with no build step and no network requests. Serve the `game/` folder with any static server and open it in a desktop browser:

```sh
npx serve game
# or: python3 -m http.server --directory game 8080
```

To produce the make.fun hand-in locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json`.

## Project layout

- `game/index.html` — page shell: HUD (level, time, steps, seeds, exit state), board, minimap, hedge clock, title and banner overlays.
- `game/style.css` — brass-and-leaf greenhouse styling.
- `game/game.js` — the whole game: seeded maze generation, clockwork gates, BFS click-to-move, canvas rendering (hedges, terracotta, glass light), minimap, WebAudio sound.
- `main.ts` — the make.fun hand-in program (copies `game/` + `screenshots/`, writes `dossier.json`).
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `screenshots/` — four real browser renders of the game (cover first).

## Screenshots

- `screenshots/01-cover.png` — mid-run in Wing I: the gardener on the terracotta paths, brass seeds glowing, the EXIT arch in the corner, the map partly filled, timer and steps counting.
- `screenshots/02-title.png` — the title card with the full how-to-play brief.
- `screenshots/03-level2.png` — Wing II at the moment the gears wind up and the brass gates swing.
- `screenshots/04-win.png` — the escape screen with total time and total steps.

## License

MIT — see `LICENSE`.
