# The Last Signal · Technical report

**Launch** — Open `The Last Signal.html` in desktop Chrome, then choose **New Game → Open Eyes**. The game runs offline in English. Use WASD and the mouse, E to interact, F for light, Shift to sprint, C to crouch and Tab for the map. Settings include volume, mouse sensitivity, brightness, field of view, motion, flicker and rendering controls.

## Implementation

| Module | Responsibility |
|---|---|
| main.js, title.js | Pointer lock, keyboard fallback, locomotion, stamina, checkpoints, inventory, journal, narrative and two ending paths |
| facility.js, props.js, surfaces.js | Eight numbered areas, a transit spine, four service passages and 15 sliding doors. Room geometry, fixtures, medical equipment, corrosion, paint and roughness maps are generated in JavaScript. |
| render.js | Three.js r174, WebGL 2, physically based materials, a hand-held flashlight with a 1024² dynamic shadow map, five nearby point lights, depth-based fog scattering, bloom, dust, spark and grit particles, camera shake and animated grain |
| presence.js | A skinned, procedurally animated creature. Graph navigation checks door clearance. Sight, hearing and last-known position drive stalking, investigation, observation, pursuit and retreat. It batters closed doors that stand between it and your last known position, and replays fragments of voices you have heard. |
| audio.js | Web Audio synthesis, positional HRTF processing, attenuation, a generated convolution response, adaptive mechanical layers, breathing, false steps and periods of silence. The creature's breathing and footfalls are low-passed when walls or closed doors are in the way. Fifteen locally bundled synthetic voice clips carry the announcements. |
| puzzles.js | Load balancing, frequency and phase alignment, access code, auditory sequence recall and a neighbor-switching grid. A separate three-stop directional listening task uses the 3D scene, sound and a visual meter. |

The director tracks player movement, view changes, room visits, dwell time and recent scares. It paces tension through build, anticipation and release phases, and draws from a shared event vocabulary:

- **Sightings** — the creature appears for a moment at the edge of the frame, under a lamp, and is gone when you look straight at it, taking the lights with it for a few frames. The first is near-certain after the badge; later ones scale with tension.
- **Light** — lamp cascades that fail one tube at a time from the far end of a corridor toward you and stop just short, often followed by the creature. Ballasts near the creature sag and arc, the flashlight browns out when it is close and unseen, and faulty tubes spread through the facility as the story escalates.
- **Sound** — echoing footsteps that copy yours, whispers, impacts, structural groans, a deep rumble that shakes grit from the ceiling, and something crawling through the ducts overhead that stops when you stop and settles above you if you wait.
- **Space** — furniture moves while out of view, doors slam, and once per playthrough a side door lets out into the wrong section of the spine.
- **The Listener** — mimics voices from where it actually stands, muffled through walls, and forces unlocked doors after several blows if you keep making noise behind them.

Story milestones also change the environment. The creature can be deterred by a steady beam, or evaded by breaking sight and reducing noise. Captures and the final lift play short in-engine beats before the result screens.

## Verification

- **Production HTML** — Launched from the local filesystem in offline Chrome at 1600 × 900. The starting item persisted through reload and appeared in the field log. No external network requests or page errors were recorded.
- **Full journey** — Playwright exercised the instrumented build using keyboard, pointer and puzzle controls, with read-only state feedback. It traversed the facility, passed under the shutter, solved all five terminals, traced three speakers, experienced capture and completed both ending paths. The script used known solutions. No teleportation, invulnerability or progression edits were used.
- **Component checks** — Tested locked-door collision, standing versus crouching, flashlight switching, pause and audio resume. Separate tests covered puzzle errors and retries, entity navigation, perception and retreat, plus stereo rendering and audio fade behavior. Reviewed screenshots from the menu, level, terminals, encounter and conclusions.
- **Polish pass** — `polish.cjs` loads checkpoints in the game's own save format and checks each new system through input events and diagnostic hooks: a sighting appears in peripheral view and vanishes with a blink when faced, the wrong door moves the player one section and closes behind them, lamp cascades cut and restore, mimicry captions the audible fragment, an unlocked door gives after three to five blows, and the capture and lift beats lead to the correct screens. The full journey was re-run on the polished build and completed both endings.
- **Performance sample** — Two 200-frame samples in the starting ward at 1280 × 720 yielded approximately 109 and 121 browser animation callbacks per second. The 95th-percentile intervals were 16.6 and 11.2 ms respectively. This was headless Chrome on Windows with an Intel graphics adapter using ANGLE and Direct3D 11. Other browser activity varied. The game batches static geometry and can reduce render resolution automatically.

## Limits

The 15–25 minute first-play target remains unmeasured with new players. The timing and frequency of the new director events were tuned by reasoning and short automated runs, not by playtesting. A scripted run with known solutions takes only a few minutes. Fear, headphone balance and perceived difficulty need human evaluation. Testing covered desktop Chrome. Mobile controls, other browser engines and low-end GPUs were outside this test. Local save persistence depends on the file path and browser storage settings. Reflections use wet-surface specular shading and the lamp fog uses an analytical approximation. Only the flashlight casts live shadow maps.

The title background and its original generation prompt are included under `assets/station.png` and `assets/prompt.txt` in the source archive. The README covers source builds, tests, speech generation and licenses.
