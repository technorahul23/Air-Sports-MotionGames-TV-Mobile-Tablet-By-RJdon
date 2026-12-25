# Air Sports TV

- Read `HANDOFF.md` first (where things stand), then `GAME_PROMPT.md` (the full brief and rules).
- On 2026-12-25 the user asked for all milestones back to back, with one test by them at the end. After that, stop for their check on the real TV and phone.
- `site/` is the whole website and the only folder that gets uploaded. No build step.
- After any change to `site/`, raise `VERSION` in `site/js/config.js` and run `node run.mjs` in `tests/`.
- Don't publish, push, open tunnels or change computer settings. Give the user the steps.
- Keep `HANDOFF.md` current.
