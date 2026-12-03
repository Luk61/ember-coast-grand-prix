# Ember Coast Grand Prix

[![make.fun bounty](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Luk61/ember-coast-grand-prix/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Luk61/ember-coast-grand-prix/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Bounty: Make the best racing game](https://img.shields.io/badge/bounty-best--racing--game-orange)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

A top-down 2D sunset coastal racer that runs offline in a desktop browser —
no build step, no libraries, no network. Six cars, three laps, one
unforgettable corner.

## The hook: the tide

The race clock drives a **coastal tide** (24-second cycle, deterministic).
At high tide two low sections flood — the sea-side sweeper and the
Lighthouse Hairpin cove: wet tarmac grips less (×0.7) but charges the drift
meter faster (×1.6), with a wet sheen on the road, spray off the wheels, a
HUD tide gauge and a "TIDE IN — WET ROAD" banner. Every lap feels different,
and the wet corners are a risk/reward call, not decoration.

## Drift to charge, draft to charge

- **Drift-to-charge boost.** Slide through a corner with a real slip angle
  and the boost meter fills. Weaving down a straight charges nothing — the
  drift has to be fast, sideways and sustained.
- **Slipstream.** Tuck in close behind a rival at full speed and the tow
  charges the meter too.
- **Boost pads.** Two glowing cyan pads on the main straight hand you 45
  meter each. SPACE spends it: top speed ×1.42.

## The track: Ember Coast Circuit

One loop you can recognise from a single screenshot: a long bottom straight
with the boost pads, a right sweeper, S-curves across the top, a left descent
past the 100 / 50 / 25 braking boards and into the **Lighthouse Hairpin** —
a tight 180° bowl with red-white apex curbs, the striped lighthouse inside
it, and a wide exit back onto the straight. Sea top-right, sand outside,
grass infield, palms on the beach.

## The cars

Three picks with real trade-offs, each a different silhouette:

| Car | Shape | Top speed | Accel | Grip | Plays like |
| --- | --- | --- | --- | --- | --- |
| EMBER | wedge | 445 | 300 | 7.0 | fastest down the straight |
| COBALT | coupe | 420 | 315 | 8.6 | holds the S-curves flat |
| VIOLET | prototype | 405 | 350 | 7.8 | quickest off the hairpin |

Five rivals — NOVA, JADE, ROSE, AZURE, ASH — each with its own pace, skill
and preferred side of the racing line, plus a bounded rubber-band so the
field stays close for all three laps.

## Play it

```sh
node serve.ts          # then open http://localhost:8080
```

- **↑/W** accelerate · **↓/S** brake / reverse · **←/→** steer
- **SPACE** boost · **P** pause · **R** restart · **M** mute
- **1/2/3** or click to pick a car on the menu, **ENTER** to start

Sounds are synthesised with WebAudio (engine hum, countdown beeps, boost
whoosh, finish fanfare) — no audio files.

## Screenshots

Staged with `?shot=`, same seed every time:

| Shot | Scene |
| --- | --- |
| `1-start.jpg` | Countdown grid, two lights lit |
| `2-hairpin.jpg` | Lap 2, tide HIGH — diving inside JADE at the flooded Lighthouse Hairpin, full drift, spray |
| `3-boost.jpg` | Final lap, boosting past NOVA for the lead on the straight |
| `4-finish.jpg` | Results panel — YOU WIN, P1, full standings, confetti |

## Files

```
game/
  index.html            the page
  src/
    config.js           every tuning number
    track.js            the Catmull-Rom circuit, racing line, curvature
    vehicle.js          car physics: grip, drift, wall, boost pads
    ai.js               rival drivers: racing line, braking, rubber-band
    race.js             grid, countdown, laps, positions, timing, effects
    render.js           coast, road, cars, HUD, menu, results
    input.js            keyboard + mouse
    sound.js            WebAudio synth sounds
    shots.js            the four staged screenshot scenes
    main.js             frame loop and wiring
    random.js           seeded RNG and small helpers
main.ts                 hands the entry in (copies game/ + screenshots/,
                        writes dossier.json with vendor/makefun-game.ts)
serve.ts                local static server for game/
```

## Bounty

Built for the make.fun bounty **Make the best racing game**
([best-racing-game-20261202-2000](https://make.fun/bounty/best-racing-game-20261202-2000)),
$100 across the top 50, judged pairwise by screenshots and source outline.

MIT licensed — see [LICENSE](LICENSE).
