# The Last Signal

An offline first-person horror game set in the Orpheus underground listening station. You are June Vale, Patient Six. The voice on a blank reel knows your name.

## Play

Open **The Last Signal.html** in desktop Chrome with WebGL 2 enabled. Choose **New Game → Open Eyes**. The browser runs the game locally. No server or software installation is needed for the standalone HTML.

Use headphones at a comfortable volume. The game includes sudden sounds, pursuit and flickering lights. The Settings menu lets you reduce flicker and turn off head motion.

| Input | Action |
|---|---|
| WASD, mouse | Move and look |
| Arrow keys | Look without mouse capture |
| E or left click | Interact with a door, item or terminal |
| F | Toggle the flashlight |
| Hold Shift | Sprint |
| Hold C | Crouch |
| Tab or M | Read the field log, map, objectives and inventory |
| Esc or P | Pause during exploration |

If the pointer is released, click the scene to recapture it. You can also drag to look. Approach an amber diamond and face it until the E prompt appears. Terminal hints are progressive. Equipment is used automatically when needed.

Progress is saved on pickups, discoveries, successful tests and the final decision. Continue uses the last checkpoint. Local file storage depends on the browser profile and file location. Moving the HTML may start a separate save. Starting a new game replaces the checkpoint after confirmation.

## Rebuild from source

Use a current Node.js installation and npm. Development used Node 24.18.0 and npm 11.16.0 on Windows. From the folder containing package.json run

```sh
npm ci
npm run build
```

The output is `dist/The Last Signal.html`. The first dependency installation requires access to the npm registry. The browser game contains the renderer, fonts, art and audio data.

## Tests

With desktop Google Chrome installed, run `npm test`. This builds an instrumented version with a state reader, runs two Playwright scripts and rebuilds the standalone game after success. On interruption, run `npm run build` to return to the release bundle. During testing the scripts write screenshots to the source directory.

- `checks.cjs` covers input, gate collision, pause, a save across reload and frame sampling.
- `polish.cjs` starts from saved checkpoints and checks the director's sightings, lamp cascades, voice mimicry, door attacks, the wrong-door anomaly and the capture and lift sequences. Run it after `node build.cjs --test`.
- `journey.cjs` contains spoilers. It navigates by input events, uses the puzzle controls and follows both endings. Pursuit timing varies. An especially early capture or a door slamming in the middle of a movement can interrupt the automated route.

## Art and audio

The built-in OpenAI image generation tool produced the title background in `assets/station.png`. The full generation prompt is in `assets/prompt.txt`. The 3D environment, creature, title lettering treatments, materials and effects are built at runtime.

The bundled English dialogue was rendered with the Microsoft Zira Desktop synthetic voice and processed with FFmpeg. `voice.ps1` is the optional Windows regeneration script. It overwrites the dialogue clips and uses a temporary WAV in the current folder. All generated MP3s are supplied, so no speech engine or FFmpeg is needed to play or build.

Three.js and the embedded fonts are credited in `licenses.txt`. Their licenses are included inside the standalone HTML as well.
