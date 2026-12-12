# Thumper

A small 3D desert toy. Plant a thumper in the sand, tap a steady beat, and something huge answers from under the dunes.

**Play:** https://mariiateslia.github.io/thumper/

- Click or tap the sand to plant the thumper, then keep tapping (or press Space) in a steady rhythm.
- An even beat calls the worm faster; a ragged one confuses it.
- When it breaches you get a score card: beats, rhythm and time.

Works on desktop and mobile. Sound is synthesized in the browser.

## How it's made

- React 19 + [React Three Fiber](https://r3f.docs.pmnd.rs/) + three.js, built with Vite.
- The dunes are a height field in a custom shader, with the worm's trail, the pre-breach swell and the craters baked into it.
- The worm is procedural: a tube posed along a curve, with a hinged five-petal mouth and rings of teeth.
- Sand and dust are CPU particles; all audio is WebAudio synthesis.
- `record.mjs` renders a deterministic video (virtual clock, seeded randomness, scripted clicks) with Playwright and ffmpeg.

## Run locally

```bash
npm install
npm run dev
```

A fan-made toy inspired by desert sci-fi. Not affiliated with any film or studio; all art, geometry and lettering are original.
