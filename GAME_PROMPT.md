# Air Sports TV: build prompt

Build a motion-controlled sports game for my living room. My phone or tablet camera tracks how I move, and the game plays on my Mi TV. Badminton comes first. Cricket batting is a second game for later. One or two people play, adults or children.

It must react the moment I swing, look and sound like a finished commercial game, connect with one scan, and give a real workout in 15 minutes.

## How to work with me

- Tell me your plan in a few lines, then build **one milestone at a time** (listed at the end) and stop after each.
- At each stop, give me baby steps to try it on the real TV and phone. The camera needs https, so include uploading the folder to a free host I sign in to (GitHub Pages or Netlify), at an address that never changes.
- Keep updates short. Ask one question at a time, with your best guess.
- Keep `HANDOFF.md` current: done, next, decisions, how to run, known problems. Update it at every milestone and before long work, so a new session can continue. Add a short `CLAUDE.md` that points to it and to this file.
- Don't publish, push, open tunnels or change settings on my computer. Give me the steps.
- Show evidence: test output, screenshots, measured numbers. You can't test my TV, my phone or my real swings, so a milestone is finished only when I say my checks passed. Until then, call it "ready for my test".

## Three ways to play

One website. Every device opens the same address.

| Mode | The game runs on | Camera | Use it for |
|---|---|---|---|
| **TV mode** (main) | The Mi TV's browser | Phone or tablet | Everyday play, no cables |
| **Laptop mode** | The same game page, in Chrome on a laptop connected to the TV by HDMI | Phone or tablet | Best graphics, or when the TV is too slow |
| **Cast mode** | The phone, with its screen mirrored to the TV | The same phone | A quick try. Casting lags, so say so on the button |

Milestone 1 tests my TV. Its result decides the mode:

| My TV shows | Use |
|---|---|
| WebGL 2, and 50+ FPS at 720p | TV mode |
| WebGL 2, but slower | TV mode at 540p with a lighter scene, if that reaches 50 FPS |
| No WebGL 2, or still under 50 FPS | Laptop mode, or Cast mode if I have no laptop |

If the frame rate drops during play, lower the resolution first, down to 540p on the TV. If it stays under 50 FPS, finish the rally, then suggest Laptop mode on screen. Never switch modes without asking.

## Connecting

The launch screen has three giant buttons: **Play on this screen**, **Phone only (Cast mode)** and **Enter a code**.

1. I press **Play on this screen** on the TV. Browsers allow full screen and sound only after a press, so neither can start by itself.
2. The TV shows a large QR code and a 4-letter code.
3. My phone scans it, opens the same site, asks for the camera, then pairs. Asking for the camera first lets Chrome share the phone's real local address, which helps on some networks. It's no guarantee, so handle relayed and failed connections too.
4. The phone shows "Connected to TV: place the phone facing you", a live skeleton and a dim-screen button. It's also the remote: sport, mode, difficulty, start, pause.

Also:

- TV menus work with arrow keys + OK **and** a moving pointer, because browsers like TV Bro turn the remote into a pointer.
- On menus only, holding the playing hand above the head for 2 seconds starts, resumes or restarts. Show a ring filling up.
- Keep both screens awake during play.
- Reconnecting is best-effort, because browsers pause the page and camera when a phone locks. After a short Wi-Fi drop, retry quietly. After a lock, pause the match and show one big **Tap to resume** button on the phone. If that fails, show the QR code again and keep the score.
- Show ping and whether the link is direct or relayed. If it's slow, suggest the same 5 GHz Wi-Fi, no guest network, and the TV's Game picture mode.
- Give plain-English help when the camera is blocked, the page isn't https, pairing fails, WebGL 2 is missing, the room is dark or a player is out of frame.

## No-lag rules

Camera and TV panel delay can't be removed, so the game must hide it. These are requirements.

1. **Detect swings on the phone**, on every camera frame. Send "swing started" at once so the TV reacts, then shot type, power and direction a few frames later.
2. **Open two PeerJS connections** with its normal `connect()` call: `{ label: 'events', reliable: true }` for swings and menus, and `{ label: 'pose', reliable: false, serialization: 'raw' }` for body positions. Keep positions off the reliable one, because one lost packet holds up everything behind it. If the pose connection doesn't open within 3 seconds, send positions on the reliable one and show "slow link".
3. **Repeat each "swing started" in the next three position packets.** The TV acts on the first copy and ignores the rest. Sent only once, a swing arrives about 400 ms late when its packet is lost. (Rules 2 and 3 were tested with PeerJS 1.5.5 in Chrome at 5% packet loss, except the 3-second fallback.)
4. Position packets are small and binary, with a sequence number and capture time. The TV ignores late ones.
5. **Sync the two clocks** and judge each hit by when I swung, not when the packet arrived.
6. Smooth with a **One Euro filter**, since a moving average lags on fast swings. The TV may predict the racket up to 60 ms ahead.
7. The TV page never loads the tracking library, and the phone page never loads the 3D engine except in Cast mode.
8. A hidden performance panel on both pages shows tracking FPS and time, ping, frame rate and draw calls.

| Target, read from that panel | Value |
|---|---|
| Phone tracking | 25+ FPS solo, 20+ FPS with two players |
| Camera frame reaches the page → racket moves on TV | Typically 80 ms or less |
| TV frame rate | 60 FPS, never under 50 in a rally |
| Scan to playing, after the first visit | Under 15 seconds |

## Body tracking

- MediaPipe Pose Landmarker Lite, VIDEO mode, GPU with CPU fallback, run once per new camera frame.
- Set `numPoses` to the number of players. At 2 with one person in view, it hunts for the second on every frame and slows solo play.
- Front camera by default, back camera optional.
- Aim for head to knees in view, and ankles if the room allows. In a small room, head to hips still works: read swings, side-steps and jumps from the shoulders and hips. Count squats, lunges and knee lifts only when the knees are visible, and tell me when they aren't.
- At calibration, the person on the left as we face the TV is Player 1 (blue) and the other is Player 2 (orange). Then follow each body by position and size, so crossed arms never swap them.
- Mirror only the preview, never the image being tracked, or left and right hands get swapped.
- Scale to each player's shoulder-to-hip length. Left- or right-handed is set per player.
- Fast swings blur the wrist, so carry a swing through 2–3 missing frames using the elbow, shoulder and last speed.
- Calibration is a 3-second silhouette that turns green when everyone is in frame, the light is good and two players are at least 1.5 m apart.
- A record button saves body points (never video) to a JSON file, so I can send you real swings.

## Badminton

- **Solo** against AI. **Co-op doubles**, two of us against two AI players. **Versus**, a vertical split screen (Player 1 left, Player 2 right) with one live shuttle.
- Fast downward swing above the shoulder = smash. Upward swing from below the waist = high clear. Gentle tap = drop. Any other clean swing = drive, so a real swing always does something.
- The shuttle flies like one: very fast off the racket, then heavy drag and a steep fall.
- A ring on the court shows where it will land. A shrinking ring shows when to swing.
- My body position moves my player, and the AI's shots make me side-step, reach and jump.
- Easy, Medium and Pro, set per player so a child and an adult can play together. Start with timing windows of ±250, ±170 and ±110 ms, then tune from my recordings.
- First to 11.

## Cricket

This is a full second game, not an add-on. Write no cricket code before milestone 5.

- I bat against an AI bowler: pace, spin, yorker and slower ball, with a pitch marker to read.
- Timing decides how clean the hit is, swing direction where it goes, swing speed how hard.
- Standing side-on hides one arm, so use whichever wrist is visible.
- I run on the spot to score runs while the fielders chase. Use knee lifts when the knees are visible, body bounce when they aren't.
- 0 to 4 or 6 runs, bowled, caught or run out. Two overs per innings. Two players take turns.
- Invented teams only, no real players or logos.

Cricket reuses the tracking, connection, sound and menus. Split those out when cricket starts, not before.

## Workout

- Quick Match, or a 10, 15 or 20-minute Workout that varies the pace and includes rest breaks. Optional warm-up and cool-down.
- Track active minutes, swings, side-steps, jumps and calories (labelled "estimate"). The end screen adds personal bests and a streak, saved only on the device.
- Safety: remind players to play empty-handed with about 2 m of clear space. Pause if someone leaves the frame or two players get too close. Never flash the whole screen more than 3 times a second.

## Look, animation and sound

Make it look like a real TV sports broadcast, not a toy (changed on 2026-12-25 after my first test on the TV): a brightly lit court or pitch in a dark, packed hall or stadium, floodlights, natural skin and grass, and calm team colours. People are grown-ups with natural proportions, 7.5 heads tall, with plain faces, folds in their shirts, helmets and long trousers in cricket, and white or dark rackets that don't glow. No purple, no neon, no coloured outlines, no crowd stickers with big heads. Everything is made in code, no downloaded models or pictures. No plain boxes, stick figures or default materials in the finished game.

- My player's arm follows my real shoulder, elbow and wrist. At contact, blend quickly into a clean, hand-made swing, so every hit looks good even when tracking is noisy. Animate the legs from my body movement.
- Give hits weight: wind-up, follow-through, a 50–70 ms freeze on contact, shuttle trail, impact spark, small camera push on a smash. Add slow motion on match point, crowd reactions and a replay of the best rally.
- Score, rally count, shot callouts ("P1 SMASH!") and calories are readable from 3 m, inside a 5% safe margin. Optional small skeleton view, bottom centre.
- Make all sound with Web Audio: racket hits, smash crack, net clip, bat on ball, point chimes, crowd, and music that lifts in long rallies. Speak the score where the browser has a voice. Include a mute button.

Two graphics levels:

- **TV:** assume a slow quad-core chip, Mali-G52 MC1 graphics and 2 GB of memory. Render at 720p and scale up, under 60 draw calls and 50,000 triangles. Simple materials, baked lighting, blob shadows, sprite glows, no post-processing. Create no new objects mid-rally, because that causes stutter.
- **High** (Laptop mode): real shadows, bloom, a fuller crowd, 1080p or higher.

Split screen draws the scene twice, so give it lighter settings.

## Tech

- Plain HTML, CSS and JavaScript modules in a static folder. No framework, build step, backend or accounts. Test tools may use npm, but the game must run without it.
- `index.html`, `sw.js` and `manifest.webmanifest` sit at the top of the folder. Leave the last two for milestone 6, because an early cache would show me old versions while testing.
- Keep pinned copies of the libraries in the project, not on a CDN: three 0.188.0 (needs WebGL 2), peerjs 1.5.5, @mediapipe/tasks-vision 1.5.0, a small QR generator, and the Lite model from `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`. These versions are recent, so check the installed source or docs instead of relying on memory.
- The public PeerJS server is shared by everyone, so prefix room IDs (`airsportstv-PLAY`), pick a new code on `unavailable-id`, and accept only my phone once it has paired.
- Support Chrome on Android first, then Safari on iPhone and iPad.
- Privacy: camera video never leaves the phone, only body points go to the TV. No analytics. The only outside servers are the ones PeerJS uses to connect the devices.

## Testing

- Mouse and keyboard mode: Player 1 uses the mouse, Player 2 the arrow keys + Space.
- Feed recorded or made-up body data through the real swing detector. Test every shot, and test that standing, walking and scratching my head trigger nothing.
- An automated browser test pairs the TV and phone pages through a local PeerJS server and plays a rally. Run it again with the pose connection blocked.
- Take screenshots of the menu, a rally, a smash, split screen, a cricket shot and the end screen. Judge them critically and improve them until they look like a finished game.
- Speed in a test browser says nothing about my TV, so never report it as TV performance.

## Milestones

"You check" is your job. "I check" is mine, on the real TV and phone.

1. **TV and link check**, first because it's the riskiest part. Two simple pages, with no game, body tracking or caching yet. The TV page shows WebGL 2 yes/no, graphics chip, browser version, FPS in a scene as heavy as the TV graphics level, and a remote and sound check. The phone page opens the camera, pairs by QR and moves a dot on the TV with my finger. The TV shows ping, and direct or relayed. Include steps to install a TV browser.
   - You check: the pages pair and exchange data in a browser test.
   - I check: I read you the results from my TV, and we choose the mode.
2. **Tracking.** Live skeleton, calibration, swing detection, recording.
   - You check: the swing detector passes every test with made-up body data.
   - I check: I do each shot 10 times and at least 9 are read correctly. If not, I send you recordings.
3. **Solo badminton, fully polished.**
   - You check: a full match runs in test mode, and the screenshots look finished.
   - I check: I play a match and a rematch without touching the phone, and read you the performance panel.
4. **Two players.** Co-op, then Versus.
   - You check: made-up data of two people crossing arms never swaps them.
   - I check: two of us play both modes, and the two-player targets are met.
5. **Cricket.** Start only after I say badminton is stable, and plan it with me first.
   - You check: a two-over match plays start to finish in test mode.
   - I check: I play it solo and taking turns.
6. **Workout mode, install and final polish.** Warm-up, end summary, install and caching, one last speed pass.
   - You check: the game opens from the cache, and a new upload replaces the old version.
   - I check: a 15-minute workout stays smooth and the phone doesn't overheat.

Not now: online play, accounts, an app-store version, more sports.

Start with Milestone 1 only.
