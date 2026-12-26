# Handoff

Updated 2026-12-26. Site version M7.1.

## Where things stand

The user played M6.3 on the TV on 2026-12-25 (laptop on HDMI, same picture on both screens, and once with a phone as the camera) and gave 10 observations. **M7.1 answers all 10 and is ready for their second test.** Nothing is finished until the user says it passed on their own TV and phone. `UPDATE_PLAN.md` has each observation, its cause, the change and the user's decisions.

The code is in a public GitHub repo, `technorahul23/Air-Sports-MotionGames-TV-Mobile-Tablet-By-RJdon` (made public on 2026-12-26 because the user asked). Never commit private details. M7.1 was pushed on 2026-12-26 because the user asked. They will update the program another time. Push only when the user asks. The user puts `site/` on an https address by themselves.

The user's measure of success: no lag, a smooth game, good graphics, on the TV, with a phone, tablet or laptop as the camera.

## Next

1. The user tests M7.1. For the phone, the new `site/` has to be uploaded again.
2. Ask them to press **P** in a match and read out the speed numbers with the real webcam, once in Smooth graphics: camera pictures a second, tracked pictures a second, light, on screen after, swing after. The real webcam has never been measured.
3. Fix what they find. If shots are read wrongly, ask for a saved recording, run `node replay.mjs <file>` in `tests/`, fix `swing.js` or `bat.js`, and keep the recording as a test.
4. If the webcam is slow or blurred in their room, let them try Settings, **Sharp camera**.

## What exists

| File in `site/` | Job |
|---|---|
| `index.html`, `js/main.js` | First page, code entry. The security rule here blocks all outside servers except PeerJS: keep it |
| `sw.js`, `js/install.js`, `manifest.webmanifest`, `icons/` | Install, playing without internet, new versions |
| `js/game/app.js` | The game's flow: screens, pairing, start, pause, results. Screens are plain data; `menu.js` draws them on the TV and `remote.js` on the phone |
| `js/camera.js`, `lobby.js` | The laptop camera's picture and Sharp camera; the QR code on the first page |
| `js/game/timing.js` | How late swings are seen. It closes the timing ring that much earlier, in both sports |
| `js/game/lesson3d.js` | The badminton lesson on the court |
| `js/game/gym.js`, `reps.js` | The coached exercises, the player as a mirror, and the counting |
| `js/game/look.js`, `athlete-skin.js` | Colours of the TV look, and the material of the bodies |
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

- `node run.mjs`: everything except the matches, about 8 minutes. Add names for a part, such as `node run.mjs game innings alone`.
- `node matches.mjs [name]`: plays 10 whole matches in a browser, about 6 minutes. It also checks that the middle of the screen stays free and that the winner is shown. Run it after any change to `js/game/`.
- `node cricket.mjs --list` and `node badminton.mjs`: the rules only.
- `node install.mjs --fix`: after adding or removing a file in `site/`. If a library changes, change `lib/VERSIONS.txt` and the PINNED line in `install.mjs` too.
- `node replay.mjs <file>`: a user's recording through the current detector.
- `node serve.mjs`: the site at http://localhost:8080. **Changed files show only after raising `VERSION`**, or with `?nocache`.

`figure` and `solo` use the real tracker, so they depend on how fast this laptop is at that moment. When one fails, look at its FPS and run it again by name.

New test names since M7: `camera`, `whole-body`, `coach-rules`, `ground`, `look`, and in the browser `lesson`, `coach`, `remember`, `switching`, `back`.

Last runs, 2026-12-26, on the final M7.1 files: every test and all 10 matches pass. `figure` read 14 of 15 shots. In a side-by-side test on this laptop, with a made-up camera at 1920x1080, M7.1 and M6.3 were equally fast: 60 FPS and 28 tracked pictures a second.

## Decisions

- The look is a TV sports broadcast, made in code without downloads. The user chose this on 2026-12-25 instead of the bright cartoon look.
- One screen layout for all sports: score at the top, words at the left edge, prompts at the bottom, the middle free while something is in the air.
- The timing ring closes before the shuttle or ball arrives, by the learned delay (`meet.cue`, `cue.at`). Only the camera's and screen's part is remembered, not a person's habit.
- Rivals on easier levels hit softer. Time itself isn't slowed. The numbers are in `LEVELS` in `badminton.js`: `least` is the shortest time a player gets.
- Forward and back come from the size of the body in the picture (`z` in `motion.js`). About 0.8 of a real step is read.
- Packets are version 2: 65 bytes a player. An older phone or TV still works, without forward and back.
- The TV keeps its code (with a token at the pairing server) and the phone remembers it. If the server doesn't answer in 4 s, there is a new code for that visit, and the phone has to scan again.
- The first page contacts the pairing server before any press, except when the last game used this device's own camera.
- **Sharp camera** (short fixed exposure) is off by default, because a webcam can keep such a setting. The game puts the old one back when it closes, and after a crash at its next start.
- Body shadows are off when the laptop is its own camera, so that the tracker gets the graphics chip.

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

- **M7.1 was never tried on a real TV, webcam, phone, tablet, iPhone or Safari.** The levels, exercises and forward and back were tuned on made-up people and one recording.
- The lasting code was tested only with a pairing server on this computer (`node run.mjs public` would try the real one).
- Smashes still fly at about 0.7 of real speed, because a real one leaves too little time in a living room.
- With the feet out of view, some lunges are read as squats. Which way a body twist goes is partly a guess.
- In a match for two, the lesson is for player 1 only.
- No person has listened to the sounds yet.
- Cricket strokes, running and workout moves were tuned on made-up people only.
- Under about 15 camera pictures a second, fast arm raises can be read as swings and many smashes are missed. The page says when tracking is slow.
- Very quick swings (under about 0.4 s in all) can be missed. Putting the bat down quickly may read as a push.
- Drops are the weakest shot: small and slow, close to everyday movements.
- Walking sideways counts as steps.
- The umpire's finger is always out.
- Casting adds delay. The game learns it, but HDMI is better.
- When a device takes the graphics chip away from the tracker, it starts again by itself. That was tested by force, not on a real phone.

## Reviews

- 2026-12-25 (M6): 35 findings, all real, all fixed.
- 2026-12-26 (M7): four reviewers found 36 problems and four others tried to disprove them. All were real and have been fixed. The worst: a slow camera could block the start for good, Sharp camera could stay on the webcam, serves went into the net from too far forward, and the winner's moment was skipped.
