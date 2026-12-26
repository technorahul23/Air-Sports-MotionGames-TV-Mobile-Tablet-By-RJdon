# Update plan after the first TV test

Written 2026-12-25 from the user's 10 observations. Site version tested: M6.3. Built in M7.1 on 2026-12-26, ready for the user's test.

For each point: the cause found in the code, what to change, and how the user will notice it.

## 1 and 7. Laptop camera doesn't follow the body

**Cause.** The tracker itself keeps up: with a clean test camera this laptop followed 28–29 pictures a second in Smooth graphics. The real webcam was never measured. In room light a webcam often sends fewer, blurred pictures, but that is still a guess. Two delays in the game are certain, and they affect the phone too:

- The player on screen trails a side-step by about 0.2 seconds, because of a soft spring.
- On Easy, the computer moves the player to the shuttle, so your own step changes nothing while it flies to you.

**Change.**
- The player on screen follows your steps almost at once. The computer helps only with what is out of your reach.
- Lighter smoothing on the arms.
- The set-up screen shows three lights with one line of advice each: Camera (pictures a second), Light, and Place.
- Ask the webcam for its wide picture.
- Optional: a short fixed exposure for sharper pictures (needs a yes, see Decisions).
- When tracking falls behind the camera, the graphics give way first.

**You notice.** Step left, and the player steps left with you. The set-up screen tells you if the camera is the problem.

## 2. Slow motion, not realistic

**Cause.** Built in on purpose. On Easy a high shot flies at about two thirds of its real speed, and every shot brakes again as it reaches you. The game itself ran at 60 FPS on this laptop's own screen; with the TV connected it wasn't measured.

**Change.**
- The shuttle flies at close to real speed. Easier levels get softer shots from the rival, not slower time.
- The timing ring closes a little early, by the measured delay of your camera. If you swing on the ring, you hit on time.
- The game remembers that delay for the next match.
- A mark on the floor shows where the rival is aiming, so you have time to move.

**You notice.** You swing at your natural speed, and the shuttle leaves when you swing.

## 3. Messages in the middle of the screen

**Cause.** Every shout is a band across the whole screen, exactly where the shuttle flies.

**Change.** One layout for all sports. The middle stays empty while the shuttle or ball is in the air.

| Place | What |
|---|---|
| Top | Score |
| Left edge | Shot names, TOO EARLY, TOO LATE, rally count |
| Bottom | Step hints, RUN! or STAY, workout time and calories |
| Middle | Only the 3-2-1 count and the final result |

A coloured flash where racket meets shuttle shows how good the hit was: gold, green, orange or red.

## 4. Forward and backward not detected

**Cause.** It was never built. The game chose your distance from the net by itself.

**Change.** Read the distance from your body's size in the picture, and send it to the game. Step forward to reach drops, step back for high shots. Being in the right place gives a stronger hit. Stepping close to the camera no longer pauses the match at once.

**You notice.** Half a metre forward moves the player about 1.2 metres towards the net.

## 5. Cartoon look

**Cause.** Built that way, because the first brief asked for a bright, stylised look. Heads are 1.5 times too high and 1.8 times too wide, the hall is purple, and the crowd is as bright as the court.

**Change, at no cost to speed.**
- Adult body proportions, no child players among the rivals, longer sleeves and shorts, plainer faces.
- Real hall and stadium colours: bright court, dark crowd, no neon and no glowing outlines.
- On laptops, shadows in the shape of the player's body.
- Flat TV-style score graphics and menus.
- Helmets and long trousers in cricket.

**Limit.** This gives a clean sports-game look, not film-like people.

## 6. How to play isn't clear

**Cause.** Three sentences and a still picture. They never say what a swing is or where it starts and ends.

**Change.** A moving lesson on the court before the first match:
- A coach beside your player, both seen from behind, so right is right.
- An arrow from START to END for each swing, first slowly, then at real speed.
- Your turn, with an answer at once: "Yes, that's a smash" or "Start higher".
- Serve, smash, high clear and one step. About 30 seconds, and you can skip it.
- Cricket: three practice balls that don't count.

## 8. Cricket

**Cause.**
- The ball is already 1.4 to 2.2 metres past the bat when the hit shows.
- The batter jumps into a ready-made stroke and stops following your arms after the hit.
- Every four and six plays in slow motion.
- The bowler slides, and caught balls hang in the air.

**Change.**
- The same early ring as in badminton, so bat and ball meet.
- The batter holds the bat your way and follows your hands through the whole ball.
- The stroke shown matches the swing you made.
- No slow motion, except for the winning hit.
- Bowler's run, catches and bowled balls repaired.

## 9. Exercise shows no movement

**Cause.** During exercises the game disconnects your player from the camera. 7 of the 12 exercises have no counter at all, and the first one is among them.

**Change.**
- Your own player, large, beside the coach, moving like a mirror: arms, back, squats, knee lifts and jumps.
- A live count for every exercise.
- One short tip when something is missing, such as "Step back so I can see your knees".

## 10. Connecting the phone

**Cause.** 7 presses the first time and 5 every time after. The TV makes a new code on each visit, and the phone doesn't remember it.

**Change.**
- The QR code is on the first page.
- The code stays the same. After the first scan the phone joins by itself when you open the game on it.
- One press on the phone, or a hand held up, starts the last game.
- If the TV is a second screen, the game goes full screen on the TV by itself after one press.

**Limits set by browsers.** The phone's camera needs an https address. Full screen and sound need one press on the laptop or TV.

## Order

1. Badminton: following your steps, real speed, early ring, forward and back, messages.
2. Cricket: the same timing, the batter, the repaired animations.
3. Workout: the mirror and the counts.
4. Look: people, colours, score graphics.
5. Lesson, connecting, set-up screen.
6. All tests, new pictures, new version number, `HANDOFF.md`.

## Left for later

A match score in percent for exercises, legs copied during rallies, cloth folds, a crowd made from the 3D people, and downloaded human models.

## Decisions

The user's answers, 2026-12-25:

- Build all 10 points, then one test by the user.
- TV sports look, made in code, no downloads. This replaces the "bright, stylised" and "glowing rackets" lines in `GAME_PROMPT.md`.
- Sharp camera (short fixed exposure): add it as a setting, switched off. The game puts the old setting back when it closes.
- The TV showed the same picture as the laptop (Duplicate). So choosing a second screen isn't built now.
