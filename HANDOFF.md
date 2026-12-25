# Handoff

Updated 2026-12-25. Site version M6.3.

## Where things stand

All six milestones are built and **ready for the user's test**. None is finished until the user says it passed on their own TV and phone.

The code is in a private GitHub repo, `technorahul23/air-sports-tv`, pushed on 2026-12-25 because the user asked. The game itself isn't published on any web address. Push again only when the user asks. `tests/shots/` and `node_modules/` stay out of it.

The user's instruction from 2026-12-25, 00:00: "complete all milestones , back to back. I'll test it in morning once complete program is over. Ensure its a enterprise level game with good graphics and compatibility with TV, mobile or tab. in the end i'll use camera of phone/tablet/laptop and project game on TV. no lag, smooth game and good graphics is the key of success measurement."

Also from the user: don't judge the code by their first shot-test score. They couldn't understand the instructions then. Each sport now opens with a "How to play" card, and the game says in plain words what each shot was.

## Next

1. The user tests it. Their steps, in short: charger, light, 2 m of clear floor, `node tests/serve.mjs`, http://localhost:8080, **This device only**, laptop on HDMI.
2. For a phone or tablet as the camera, `site/` must be on an https address. The user uploads it (Netlify by drag and drop, or GitHub Pages).
3. Fix what they find. If shots are read wrongly, ask for a saved recording, run `node replay.mjs <file>` in `tests/`, fix `swing.js` or `bat.js`, and keep the recording as a test.
4. On the TV: **Screen check** on the first page gives the result lines from milestone 1.

## What exists

| File in `site/` | Job |
|---|---|
| `index.html`, `js/main.js` | First page, code entry. The security rule here blocks all outside servers except PeerJS: keep it |
| `sw.js`, `js/install.js`, `manifest.webmanifest`, `icons/` | Install, playing without internet, new versions |
| `js/game/app.js` | The game's flow: screens, pairing, start, pause, results. Screens are plain data; `menu.js` draws them on the TV and `remote.js` on the phone |
| `js/game/badminton.js`, `court.js`, `arena.js` | Badminton: the rules and rivals, what you see and hear, the hall |
| `js/game/cricket.js`, `ground.js`, `stadium*.js`, `cricket-moves.js` | The same for cricket |
| `js/game/workout.js`, `effort.js` | Workout plan; steps, jumps and calories |
| `js/game/athlete*.js`, `puppet.js` | The people, and the real players' bodies on them |
| `js/game/stage.js` | Drawing, picture size, shadows and glow |
| `js/game/clock.js`, `replay.js`, `view.js`, `effects.js`, `hud.js`, `audio.js`, `art.js`, `store.js` | Match time, replay, camera, effects, score, sound, drawings, settings and bests |
| `js/game/feed.js` | Where movements come from: a phone, this device's camera, or mouse and keys |
| `js/eyes.js`, `tracker.js`, `tracker-worker.js`, `pose.js` | Camera and body tracking, in the background where possible |
| `js/swing.js`, `bat.js`, `motion.js` | **Racket swings, bat swings, and steps, jumps and running** |
| `js/body.js`, `calibrate.js`, `pipeline.js` | Who is who, getting in place, and the path from body points to swings |
| `js/net.js`, `packets.js`, `phone.js` | The link, and the phone's page |
| `js/shottest.js`, `lesson.js`, `practice.js`, `recorder.js` | Learn the shots, and recordings (body points only) |
| `js/tv.js`, `scene.js`, `check.js` | Screen check |
| `lib/` | Pinned three 0.188.0, peerjs 1.5.5, qrcode-generator 2.0.4, MediaPipe tasks-vision 1.5.0 |

## Tests

In `tests/` (`npm install` once):

- `node run.mjs`: everything except the matches, about 4 minutes. Add names for a part, such as `node run.mjs game innings alone`.
- `node matches.mjs`: plays 8 whole matches in a browser, about 3 minutes. Run it after any change to `js/game/`.
- `node cricket.mjs --list` and `node badminton.mjs`: the rules only.
- `node install.mjs --fix`: after adding or removing a file in `site/`. If a library changes, change `lib/VERSIONS.txt` and the PINNED line in `install.mjs` too.
- `node replay.mjs <file>`: a user's recording through the current detector.
- `node serve.mjs`: the site at http://localhost:8080. **Changed files show only after raising `VERSION`**, or with `?nocache`.

`figure` and `solo` use the real tracker, so they depend on how fast this laptop is at that moment. When one fails, look at its FPS and run it again by name.

Last runs, 2026-12-25 about 11:00: all tests and all 8 matches pass except `figure`, which made 1 false swing (scratching the head) at 13 FPS. Windows Explorer was using about 3.6 processor cores then; the old code was just as slow at that moment. Early that morning the same laptop tracked at 29 FPS and everything passed. Run `node run.mjs figure` again after a restart. After M6.2 only a style line changed (M6.3), checked with `game innings install help` and pictures.

## Decisions

- Computers track on the processor, phones on the graphics chip, because a laptop's graphics chip is busy with the game.
- Auto graphics picks Best only for NVIDIA, Radeon RX or Pro, Arc and Apple chips. Everything else gets the light level: under 60 draw calls and 50,000 triangles.
- The picture size goes down when a screen is too slow, and up again between rallies after 20 good checks.
- Cricket judges a swing by when it was made. A ball on the stumps waits a moment for a late camera before the batter is out.
- In cricket, `safe` in `cricket.js` decides both the words RUN! and STAY and whether the batters set off. Keep it one rule.
- Three outs or 12 balls end an innings.
- When the camera stops, the phone is lost or a player leaves, the match pauses. The score is kept, also between two cricket innings.
- On the QR screen no button is lit at first, because a second OK chose the TV's own camera.
- Codes use consonants only. Once paired, other phones are refused; 10 s after a phone is lost, any phone may join.
- After a lock of more than 3 s the phone asks for one tap.
- MediaPipe reports usage to Google and has no off switch. The page's security rule blocks it, and a test checks that.
- Player 1 stands on the right of the camera's picture. Cricket players take turns, so only one stands there.
- `?peerport=`, `?seconds=` and `?nocache` are test switches.

## Known limits

- **Never tried on a real TV, phone, tablet, iPhone or Safari.** Speeds in the test browser say nothing about them.
- No person has listened to the sounds yet.
- Cricket strokes, running and workout moves were tuned on made-up people only.
- Under about 15 camera pictures a second, fast arm raises can be read as swings and many smashes are missed. The page says when tracking is slow.
- Very quick swings (under about 0.4 s in all) can be missed. Putting the bat down quickly may read as a push.
- Drops are the weakest shot: small and slow, close to everyday movements.
- Walking sideways counts as steps.
- The umpire's finger is always out, and the batters have no helmets.
- Casting adds delay. The game learns it, but HDMI is better.
- When a device takes the graphics chip away from the tracker, it starts again by itself. That was tested by force, not on a real phone.

## Review of 2026-12-25

Four reviewers looked at flow, play, smoothness and words, and four others tried to disprove their 35 findings. All 35 were real and have been fixed. Checks were added for the worst: good cricket swings given as bowled, being run out for obeying RUN!, and tracking that never came back.
