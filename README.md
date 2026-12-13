# The Last Signal

An offline first-person horror game set in the Orpheus underground listening station. You are June Vale, Patient Six. The voice on a blank reel knows your name.

## Play

Open **The Last Signal.html** in a current browser with WebGL 2 enabled. Choose **New Game → Open Eyes**. The game runs locally. It needs no server and no installation. It also runs on phones and tablets in landscape, with touch controls.

The game is in English and Simplified Chinese (简体中文). It starts in Chinese when the browser language is Chinese, and **Settings → Language** switches at any time, including mid-game. Signs on the walls are repainted in the chosen language.

Use headphones. Most of what you know about the Listener comes from sound: footsteps through a wall, something crawling in the ducts overhead, a grate swinging open. The game includes sudden sounds, pursuit and flickering lights. The Settings menu can reduce flicker, turn off head motion and raise the brightness.

| Input | Action |
|---|---|
| WASD, mouse | Move and look |
| Arrow keys | Look without mouse capture |
| E or left click | Interact with a door, item, terminal, locker, drawer or cabinet. Press E again to leave a locker. |
| E on a loose object | Pick it up; E again sets it down |
| Left click while holding | Throw it |
| F | Toggle the flashlight |
| Hold Shift | Sprint |
| Hold C | Crouch |
| Tab or M | Read the field log, map, objectives and inventory |
| Esc or P | Pause |

On a touchscreen: the left half of the screen is a floating stick, dragging on the right half looks around, and a tap on the view interacts. The buttons on the right are Use, Light, Crouch (toggles), Run (hold) and Throw (shown while carrying something); Map and Pause sit at the top.

### The station is physical

Boxes, cans, bottles, binders, buckets and toolboxes are rigid bodies. You can push them by walking into them, pick up the light ones, and throw them. Filing-cabinet drawers slide open, medicine and supply cabinets swing open, and what is inside can be taken out. None of this is needed to finish the game, but it makes noise: a knocked-over can is heard nearby, glass breaks, and **a thrown object that lands hard draws the Listener to where it landed**, which can lure it away from you.

### Graphics quality

**Settings → Graphics quality** picks Low, Medium, High, Ultra or Auto. Auto picks Low on phones and tablets, Medium on machines with four cores or less, and High otherwise. The tiers change resolution cap, shadows, the number of real lights (the rest become baked floor pools), bloom depth, dust particles, volumetric fog quality and prop density.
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

- `npm test` checks translations, builds an instrumented copy (`sim/game-test.html`), checks that every item, terminal and locker is reachable (`sim/reach.cjs`), runs an end-to-end UI smoke test (`sim/smoke.cjs`) and the physics check, plays a short balance batch and rebuilds the release.
- `npm run balance` plays 24 games each with three bots and prints win rate, deaths, chases and hiding per style. Results are written to `sim/last.json`.
  - **rush** sprints everywhere with the light on and ignores the creature.
  - **beam** does the same but stares the creature down with the torch, the winning move in the previous version.
  - **careful** uses only what a player could perceive. It turns the light off when it hears the creature, crouches, holds still, backs away, hides in lockers and picks up batteries.
- `node sim/run.cjs --cfg '{"tune":{"chaseSpeed":5.3}}'` overrides any value in `TUNE` (src/presence.js) or `GAME` (src/main.js) for a batch, so a change can be measured before it is made.
- `npm run shots` renders the situations in `sim/scenes.json` to `shots/`.
- `node sim/physcheck.cjs` checks the props: none fall through the floor, they settle and sleep, thrown objects land and make sound, walking pushes them, drawers and cabinet doors open.
- `node sim/i18ncheck.cjs` checks that every string the game shows has a Chinese translation in `src/i18n.js`.
- `node sim/ui.cjs <dir>` screenshots the Chinese UI on desktop and the touch controls on a phone-sized viewport, and drives the touch stick.
- `node sim/tiers.cjs` prints the relative render cost of each quality tier.

## Art and audio

The built-in OpenAI image generation tool produced the title background in `assets/station.png`. The full generation prompt is in `assets/prompt.txt`. The 3D environment, creature, lettering, materials and effects are built at runtime.

Spoken dialogue is English only. In Chinese, the subtitles are translated. The bundled English dialogue was rendered with the Microsoft Zira Desktop synthetic voice and processed with FFmpeg. `voice.ps1` is the optional Windows regeneration script. All generated MP3s are supplied, so no speech engine is needed to play or build.

Three.js and the embedded fonts are credited in `licenses.txt`. Their licenses are also included inside the standalone HTML.
