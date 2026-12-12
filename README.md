# Thumper

A small 3D desert toy. Plant a thumper in the sand, tap a steady beat, and something huge answers from under the dunes.

**Play:** https://mariiateslia.github.io/thumper/

- Click or tap the sand to plant the thumper. The worm drums the tempo from under the sand: four beats.
- Keep that tempo yourself (tap, click or press Space). Within ±10 BPM it counts; the closer, the faster the worm comes.
- Drift off the beat or go quiet and it loses interest and leaves.
- Each worm you call is a level: 80 BPM, then 95, 110… Your best run is saved.

Works on desktop and mobile. Sound is synthesized in the browser.

## How it's made

- React 19 + [React Three Fiber](https://r3f.docs.pmnd.rs/) + three.js, built with Vite.
- The dunes are a height field in a custom shader, with the worm's trail, the pre-breach swell and the craters baked into it.
- The worm's head is a 3D model generated with Magnific from an original concept, cleaned up for the web by `tools/process.mjs`. The body is procedural: a ringed tube posed along a curve, textured from the head's own hide.
- Sand and dust are CPU particles; all audio is WebAudio synthesis.
- `record.mjs` renders a deterministic video (virtual clock, seeded randomness, scripted clicks) with Playwright and ffmpeg.

## Run locally

```bash
npm install
npm run dev
```

A fan-made toy inspired by desert sci-fi. Not affiliated with any film or studio; all art, geometry and lettering are original.
