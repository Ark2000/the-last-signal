# The Last Signal

An offline first-person horror game set in the Orpheus underground listening station. You are June Vale, Patient Six. The voice on a blank reel knows your name.

## Play

Open **The Last Signal.html** in desktop Chrome with WebGL 2 enabled. Choose **New Game → Open Eyes**. The game runs locally. It needs no server and no installation.

Use headphones. Most of what you know about the Listener comes from sound: footsteps through a wall, something crawling in the ducts overhead, a grate swinging open. The game includes sudden sounds, pursuit and flickering lights. The Settings menu can reduce flicker, turn off head motion and raise the brightness.

| Input | Action |
|---|---|
| WASD, mouse | Move and look |
| Arrow keys | Look without mouse capture |
| E or left click | Interact with a door, item, terminal or locker. Press E again to leave a locker. |
| F | Toggle the flashlight |
| Hold Shift | Sprint |
| Hold C | Crouch |
| Tab or M | Read the field log, map, objectives and inventory |
| Esc or P | Pause |

### How to survive

- **Light draws it in.** The flashlight can be seen from across a room, and it does not scare the Listener off. The battery is finite. Spare cells are scattered around the station, and their positions change every game.
- **Dark and quiet keep you alive.** Walking is audible nearby, sprinting is heard through walls and up in the ducts, and crouching is close to silent. Standing still and crouched in the dark, you are almost invisible.
- **Lit lamps give you away.** Once the power is back, standing under a working lamp makes you visible from a distance.
- **Lockers hide you.** It cannot see or hear you inside one, unless it watched you climb in.
- **Doors buy time.** It has to batter a closed door before it gives.
- **Nothing pauses the world** except the pause menu. Documents, terminals and the field log keep the station running around you.
- Systems you bring back online sound an alarm. It will come to look.

Checkpoints are saved when you pick up the badge, restore a system, open the gate, trace a loop and make the final decision. A death returns you to the last one, without anything you picked up since. Local file storage depends on the browser profile and file location.

## Rebuild from source

Use a current Node.js and npm. Development used Node 24 on Windows. From the folder containing package.json run

```sh
npm ci
npm run build
```

The output is `dist/The Last Signal.html`. The first install needs access to the npm registry.

## Tests and balance

The level, its doors and the navigation graph are all generated from one description in `src/layout.js`. Difficulty is measured with scripted players that run the real simulation headless, through the same input paths as the keyboard. Desktop Google Chrome is required.

- `npm test` builds an instrumented copy (`sim/game-test.html`), checks that every item, terminal and locker is reachable (`sim/reach.cjs`), runs an end-to-end UI smoke test (`sim/smoke.cjs`), plays a short balance batch and rebuilds the release.
- `npm run balance` plays 24 games each with three bots and prints win rate, deaths, chases and hiding per style. Results are written to `sim/last.json`.
  - **rush** sprints everywhere with the light on and ignores the creature.
  - **beam** does the same but stares the creature down with the torch, the winning move in the previous version.
  - **careful** uses only what a player could perceive. It turns the light off when it hears the creature, crouches, holds still, backs away, hides in lockers and picks up batteries.
- `node sim/run.cjs --cfg '{"tune":{"chaseSpeed":5.3}}'` overrides any value in `TUNE` (src/presence.js) or `GAME` (src/main.js) for a batch, so a change can be measured before it is made.
- `npm run shots` renders the situations in `sim/scenes.json` to `shots/`.

## Art and audio

The built-in OpenAI image generation tool produced the title background in `assets/station.png`. The full generation prompt is in `assets/prompt.txt`. The 3D environment, creature, lettering, materials and effects are built at runtime.

The bundled English dialogue was rendered with the Microsoft Zira Desktop synthetic voice and processed with FFmpeg. `voice.ps1` is the optional Windows regeneration script. All generated MP3s are supplied, so no speech engine is needed to play or build.

Three.js and the embedded fonts are credited in `licenses.txt`. Their licenses are also included inside the standalone HTML.
