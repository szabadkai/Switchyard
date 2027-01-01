# Switchyard

A one-thumb train-routing puzzle game about timing track switches and avoiding yard jams.

**Play online:** https://szabadkai.github.io/Switchyard/

## Gameplay

Colored trains (**red**, **blue**, **yellow**) stage at track tunnels with a short launch countdown before entering a 7×7 switchyard. Flip the round track junctions to guide every train into its matching station (`R`, `B`, `Y`).

- **Scoring:** `10` points per delivered train plus a `+3` combo bonus for each consecutive delivery. Best score is saved locally in `localStorage`.
- **Fail states:** Routing a train into the wrong station, running onto a dead track, colliding with another train, or letting more than 12 trains accumulate on the board ends the run.

## Modes

- **Campaign (30 levels):** Scripted train waves across rotated and mirrored variations of the 7×7 yard. Later levels unlock more switches, shorten spawn delays, and introduce simultaneous two-tunnel waves starting at Level 9.
- **Endless Yard:** Unlocked after completing Level 30, spawning trains continuously while the spawn interval tightens from `4.2s` down to `1.35s`.
- **Watch mode:** Toggle **Watch** in the header to have the built-in solver flip switches automatically during campaign runs.

## Controls

- **Click / Tap a switch** (`N`, `E`, `S`, `W`) during an active run to toggle its active branch direction.
- **Primary action button** (`Start` / `Restart` / `Next` / `Retry` / `Endless`) manages runs and level progression.
- **Watch** toggles live automated switch routing.

## Local Development

Requires Node.js 22+.

```bash
npm ci
npm run dev
```

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm test` | Run unit and component tests with Vitest |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run lint` | Run ESLint (`--max-warnings=0`) |
| `npm run build` | Type-check (`tsc -b`) and build production assets to `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run size` | Check brotli bundle size budgets via `size-limit` |
| `npm run check` | Run lint, tests, build, and bundle-size checks (matches GitHub Pages CI) |
