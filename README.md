# Amber Vale Air Mail

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/leijiaoyang/flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/leijiaoyang/flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A golden-hour flight game in one small valley. You fly the evening post in a
cream-and-red mail plane over the Amber Vale: a river, two villages with lit
windows, a lake, pine woods and one grass-strip airfield with PAPI lights, a
windsock and a rotating beacon. Everything — terrain, aircraft, instruments,
sound — is generated in code; there are no assets and no libraries, just
Canvas 2D and WebAudio.

## Sorties

1. **Ring Run** — thread eight glowing harvest rings down the vale against
   the clock. Centre hits and fast times score more.
2. **Mail Drop** — drop parachute crates onto three village greens. Lead the
   target: low and slow drops true, high and fast drifts east on the breeze.
3. **Golden Landing** — a graded final approach: sink rate, centreline,
   touchdown zone and speed all count.
4. **Free Flight** — take off from the strip and wander until the fuel gauge
   argues otherwise.

The flight model is forgiving but honest: bank turns you and costs altitude,
flaps lower the stall speed and add drag, fuel burns with throttle, hard
arrivals bend the airframe, and below the red arc the wing stalls, the horn
sounds and the nose drops. Chase view and a full cockpit with a lit six-pack
of gauges are both one key away.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Any static file server pointed at `game/` works too; the game makes no
network requests.

## Controls

| Keys | Action |
| --- | --- |
| ↑ / W · ↓ / S | Push to descend · pull to climb |
| ← → / A D | Bank left and right |
| Shift / Ctrl (or + / −) | Throttle up / down |
| F | Flaps: up · half · full |
| Space | Wheel brake / air brake |
| B | Drop a mail crate |
| C | Chase view / cockpit view |
| T + mouse | Toggle mouse steering |
| P · R · M · H | Pause · restart · mute · help |
| 1–4 / click | Choose a sortie on the title board |

## Layout

- `game/` — the static game (open `game/index.html` via any static server)
  - `src/terrain.js` — seeded heightfield, river, lake, airfield, palette
  - `src/world.js` — villages, hangars, woods, clouds, windsock
  - `src/physics.js` — flight model, stall, ground roll, touchdown grading
  - `src/missions.js` — the four sorties and their scoring
  - `src/render.js` — camera, sky, terrain, runway, scenery, rings
  - `src/aircraft.js` — the mail plane from behind, and the cockpit
  - `src/hud.js` — tapes, heading ribbon, minimap, banners, screens
  - `src/input.js`, `src/audio.js`, `src/util.js`, `src/main.js`
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`, writes
  `dossier.json` via `vendor/makefun-game.ts`)
- `serve.ts` — tiny local static server for `game/`
- `screenshots/` — the four entry screenshots (`?shot=1..4` stages each state)
