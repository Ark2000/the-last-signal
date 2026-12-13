# The Last Signal · Technical report (v3, with v4 additions)

**Launch:** open `The Last Signal.html` in desktop Chrome and choose **New Game → Open Eyes**. It runs offline. Use WASD and the mouse, E to interact or hide, F for the torch, Shift to sprint, C to crouch and Tab for the map.

## What changed from v2, and why

Playtest feedback on v2: too easy and linear, a map with no structure, an invulnerable player (endless torch, and the torch scared the creature off), a creature that vanished in plain view, scenes too bright and too repetitive, and "if a script can beat it easily, it is not fun". v3 answers each point, and uses scripted players to measure difficulty instead of guessing.

| Problem in v2 | v3 |
|---|---|
| One spine with rooms off it | A 28-region station on a 3 m grid: concourses, an atrium, wings, a sealed annex, two crawlways, a deep corridor and a receiver vault. Several routes connect most areas. Doors are locked by badge, power and the security gate. |
| Endless torch that repels the creature | A finite battery, about 85 s from the starting charge. Seven spare cells sit among 14 possible places, drawn at random each game. The torch now **attracts** the creature and makes you visible from 26 m. |
| Invulnerable player | The only defences are darkness, silence, breaking line of sight, closed doors and lockers. A locker is safe unless the creature watched you climb in. If it did, it opens that locker. It also checks lockers while searching. |
| Creature vanished in view | The creature is one physical body. It travels through ceiling ducts between 23 hatches. It drops out of a grate, with sound and an unfolding animation, and climbs back in only when it is out of your sight or behind you. Crawling in the ducts is positioned at its real location. |
| Too bright | Ambient light cut by about 90%. Mains lamps stay dark until you restore power, and then they make you visible. Red emergency beacons are the only light before that. Black levels are no longer lifted. Your eyes adapt over a few seconds when the torch is off. |
| Repetitive scenes | Each region has its own wall and floor treatment, props, decals and lamp layout: plant, stores, canteen, atrium, quarters, relay, records, lab, isolation, cold storage, pump room, security office, crawlways and receiver. |
| Pausing to read | Documents, terminals and the field log no longer stop time. The creature can reach you mid-sentence. |
| Forgiving saves | Checkpoints only at milestones. Picking up the link or the tape no longer saves, so a death sends you back for it. |

## Systems

| Module | Responsibility |
|---|---|
| layout.js | The station as data: regions, fills on the grid, doorways and locks. Walls, partitions, open corridor joins, collision rectangles, the map and navigation all derive from it. |
| facility.js | Builds the geometry and dresses each region. It places lamps by kind (mains, dead, emergency), lockers with hinged doors, vent hatches with swinging grates, and fuse and battery slots. The navigation graph has one node per cell, a denser grid in cluttered cells, and a node in front of every usable object. |
| presence.js | The Listener. States: vent, emerge, roam, investigate, search, chase, take, leave. **Sight:** range depends on your torch (26 m), standing near a lit lamp (10 m), sprinting (11 m), walking (6.5 m), standing still (4.2 m), crouched (2.6 m) or crouched and still (1.6 m), within a field of view. Pointing the beam at its face is always seen. **Hearing:** sprinting carries 26 m in the open, 14 m through walls and 16 m up into the ducts. Walking carries 40% of that, crouching 7%. **Director:** keeps it near you but not on top of you when it is unaware. *Menace* sends it away for a respite. *Heat*, built by sprinting and torch use, brings it closer, sooner and faster. Every number is in the exported `TUNE` object. |
| main.js | Battery, lockers, live modals, alarms (restoring power, the relay, the gate, the lab and isolation call it to that spot), checkpoints, the finale (it drops from the receiver duct and chases you to the lift), HUD and the field log. `GAME` holds the battery economy. |
| render.js | Dark grade, lamp levels by kind and power, only lit lamps given real lights, battery-dependent torch strength and guttering, eye adaptation. |
| audio.js | New room presets, plus the grate drop, the locker door and the klaxon. The creature's own sounds are silent while it is in a duct. Only the crawling there is heard. |

## Difficulty, measured

`sim/run.cjs` plays the real simulation headless, at 30 steps a second with no rendering, through the same input paths as the keyboard. Terminals take 15 ± 4 s of game time while the world runs. Each batch below is 24 games per bot, capped at 40 minutes of game time. Deaths reload the last checkpoint.

| Bot | v2 wins | v2 deaths | **v3 wins** | **v3 deaths, median (IQR)** | v3 time to win |
|---|---|---|---|---|---|
| rush: sprint and light everywhere, ignore it | 100% | 1 | **75%** | **10 (8 – 101)** | 6.8 min |
| beam: v2's winning move, stare it down | 100% | 0 | **71%** | **9 (6 – 98)** | 6.8 min |
| careful: dark, crouch, hide and back away | – | – | **100%** | **5 (3 – 8)** | 8.8 min |

A quarter of rush and beam games never finish: the creature reaches a lit, sprinting player at the same checkpoint over and over. The careful bot acts only on what a player could perceive. It sees the creature in view, hears footfalls within 9 m through walls or 18 m in the open, and hears crawling overhead. It wins every game, but it still dies about five times. Its typical deaths are bumping into the creature while it checks out a noise, and crouching under a lit lamp.

The harness also counts any frame where the creature disappears while it is inside the player's view cone with line of sight. That count is 0 across 72 games. One earlier case, a vent entry during a fast turn, was found this way and fixed.

Other automated checks:

- `sim/reach.cjs`: every item, terminal, locker and fuse slot is reachable on foot. Each fuse slot is reachable before the power is restored.
- `sim/smoke.cjs`: the real UI end to end. It covers starting, walking, the live field log, picking up with E, entering and leaving a locker, and the battery dying, with no page errors.
- The production HTML makes no network requests and logs no page errors. It renders about 70 frames a second at 1280 × 720 in headless Chrome.

## Limits

Bots know where objectives are and never get lost. A first-time player will spend three to four times as long, and exposure grows with time. Expect noticeably more deaths than the careful bot's five, and the game may feel too hard for some players. `TUNE` and `GAME` are the levers. `chaseSpeed`, `hearWall`, `respawn`, `heatSprint` and `GAME.drain` are the most direct. Fear, readability in the dark on different monitors, and headphone balance need human playtesting. The story text was carried over and only lightly adjusted to the new layout and rules. v3 testing covered desktop Chrome only.

## v4: look, touch, physics, language and phones

Feedback on v3: dust that moved with the camera looked fake, glowing materials looked cheap, the world could not be touched, and the game was English-only and desktop-only.

| Problem in v3 | v4 |
|---|---|
| Dust was a screen-space overlay that moved with the camera | Dust is a world-space particle volume that wraps around the player, so each mote stays put as you move. It is lit only by the torch cone (with forward scattering, so it glows when you look along the beam) and by nearby lamps. Motes below a pixel fade out instead of flickering. |
| Flat, cheap emissive materials | HDR render target, a mip-chain bloom with a soft threshold, and emitters with real structure: fluorescent tubes, lensed door LEDs, ribbed beacon lenses and lit sign panels. Emitters throw coloured light onto the surfaces around them (door frames, ceilings, floors), and lamps that have no real light get a floor light pool. |
| Nothing to touch | A small rigid-body engine (`src/physics.js`): boxes and cylinders against the station's walls, floors and doors, friction, sleeping, stacking. 260 props across the station (`src/clutter.js`), on floors, desks and shelves. Walking into props pushes them, and the creature shoves them aside. Light props can be picked up, carried and thrown. Glass breaks. Filing cabinets have sliding drawers; medicine and supply cabinets have hinged doors with stock inside. Impacts make sound by material, and a hard landing draws the creature to where the object fell. |
| English only | `src/i18n.js`: full Simplified Chinese for menus, HUD, objectives, documents, subtitles, terminals and wall signs, switchable live. `sim/i18ncheck.cjs` fails if any shown string is missing a translation. Voice acting stays English. |
| Desktop only, one quality level | Four quality tiers plus Auto (`src/quality.js`). Touch controls (`src/touch.js`): floating stick, drag to look, tap to interact, thumb buttons, fullscreen and landscape lock on start, a rotate hint in portrait. |

The creature also had a rare deadlock, present in v3 too: when the player hid in a locker that could see the only nearby hatch, the creature waited at the hatch for the player to look away, and the player waited for it to leave. In one v3 batch a game spent 33 minutes like this. It now gives up waiting after 10 s and climbs in anyway. The careful bot is back to 100% wins over 48 games, and the longest leave state is 19 s.

Balance after v4 (48 games each, same settings as above): careful wins 100%; rush wins 63–79% across batches, against 61–92% for the unchanged v3 code on the same harness. Rush losses are the same pattern in both versions: dying again and again at the power checkpoint.

### Second pass: lightboxes, dust, camcorder

Playtest feedback on the first v4 build: lit signs still looked pasted on, and the dust read as a starfield.

- **Signs are lightboxes now.** A lit sign is a lit material (`MeshStandardMaterial`) with an emissive map, so the room's red light and the torch fall on its face. Only the lettering passes much light; the film behind it leaks a little; the steel rim and the grime pass none. The backlight falls off toward the ends and corners. About a fifth of the signs have one end burnt out, and about a third have a failing starter that drops out now and then (dims instead of flashing when *Flickering lights* is off). Signs follow the mains: on battery they keep about half their light (`tickSigns` in `src/surfaces.js`).
- **Dust is sub-millimetre.** Motes were drawn as 1.6 cm balls bright enough to cross the bloom threshold, so each one bloomed into a star. Now they are 3.5 mm, held under the threshold, and mostly a faint shimmer. Each one glints only briefly as it tumbles face-on to the light. Motes close to the lens are drawn as wide, dim, out-of-focus discs that carry the same total light.
- **Camcorder look** (setting *Camcorder look*, on by default): camcorder edge sharpening, sensor noise refreshed at 30 fps (heavier and blotchier in the dark), desaturated colour with cold shadows and hard-clipped whites, a REC/timecode overlay with viewfinder corners, and a small vertical jolt on each footfall (scaled by *Head motion*). A first version also had a rolling-shutter lean, smear on pans, barrel distortion, a roll into turns and hand-held rotational wander. Playtesting showed that anything which warps or rotates the image while the player turns the view causes motion sickness, so all of it was removed. Nothing in the camcorder pass reacts to looking around.

**Not tested:** real phones and tablets. Touch controls were tested in phone emulation in desktop Chrome (stick, buttons, layout, portrait hint), and all rendering was tested with software WebGL only. Frame rates on real phone GPUs, Safari on iOS, and how the controls feel need a test on a real device.
