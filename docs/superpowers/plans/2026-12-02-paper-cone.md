# Paper Cone (Diagonal Page Movements) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The sheet of the `rod` paper model bends as a cone whose tilt follows the direction of the finger, and a sheet taken by its edge and pulled diagonally slips off the finger.

**Architecture:** The rod chain keeps solving the cross-section along the line where the finger took the sheet. A new pure module turns the chain's joint angles into a fan of flat wedges that meet in an apex on the spine line, and places the 49 × 57 mesh on it. The model derives the cone's curvature from the finger's direction, and decides for an edge touch whether it is a grip or a push from the first 12 units of travel.

**Tech Stack:** TypeScript, Playwright test runner (`npx playwright test`), Vite. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-paper-cone-design.md` (Russian). The spike it mentions is in `git stash` and is not to be used as a base.

## Global Constraints

- `PaperModel` in `src/paper/model.ts` and its rules do not change: deterministic, fixed step 1/120 s, a flat sheet is exactly flat, the spine never moves.
- The model works in its own units: the page is 600 wide, its height is the real height divided by `k = real width / 600`. Pointer `y` is divided by `k` like `x`.
- With `cone = 0, follow = 0, peel = 90` every existing scenario gives the mesh it gives today, bit for bit.
- `src/render/sheet-renderer.ts` is not changed. The mesh stays 49 × 57 on the regular lattice of the flat sheet.
- Only travel toward the spine pushes the page: the chain receives the finger's `x` and nothing else.
- The apex is never within the page's height: `ya ≤ −40` or `ya ≥ height + 40` (model units).
- No mesh vertex is below the page plane (tolerance 0.5 model units).
- Commits: author `leechy <andrey@lechev.me>` (check `git config user.email` before, `git log -1` after), message in English, at most 500 characters in all, ending with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. No push, no deploy: those need the customer's word.
- Test command for the model: `npx playwright test tests/paper --project=chromium --reporter=line`. Whole suite: `npx playwright test --reporter=line`.

## Review Focus

- A recording made before this change (events with constant `y`, values without `cone`/`follow`/`peel`) replays without NaN and settles — Task 3.
- A finger that trembles 1–2 units in `y` while moving toward the spine: the fold's tilt changes smoothly, no vertex jumps — Task 3.
- A sheet other than 600 wide and 800 high (e.g. 300 × 527): same shapes at scale, including `y` — Task 3.
- The finger changes its mind after the edge decision (goes diagonal, then straight): the decision does not flip mid-gesture — Task 4.
- A touch in the edge zone that never travels 12 units and lifts: the sheet stays exactly flat and settles `returned` — Task 4.

---

### Task 1: Reference of today's behaviour

**Files:**
- Create: `tests/paper/fixtures/rod-reference.json`
- Create: `tests/paper/rod-reference.spec.ts`
- Create: `tests/paper/reference.ts` (shared helper)

**Interfaces:**
- Produces: `referenceRun(scenario: string, values: Record<string, number>): { steps: number; settled: string | null; trail: string }` in `tests/paper/reference.ts` — runs the rod model on a 600 × 800 sheet through `scenarios[scenario].events` until settled (or 5 s past the last event) and returns `trail`: the FNV checksum (`checksum` from `src/paper`) of all `mesh.positions` sampled every 10th step, concatenated into one `Float32Array`.

- [ ] **Step 1: Write `tests/paper/reference.ts` with `referenceRun`.**

- [ ] **Step 2: Write `tests/paper/rod-reference.spec.ts`**

```ts
// For every scenario × every paper in PAPERS: referenceRun(name, { ...PAPERS[paper], ...NEUTRAL }) equals the fixture entry.
// NEUTRAL = { cone: 0, follow: 0, peel: 90 }  (unknown keys are ignored by today's model)
// With env UPDATE_REFERENCE=1 the test writes the fixture instead of comparing.
```

- [ ] **Step 3: Generate the fixture from the untouched model**

Run: `UPDATE_REFERENCE=1 npx playwright test tests/paper/rod-reference.spec.ts --project=chromium --reporter=line`
Expected: 1 passed; `tests/paper/fixtures/rod-reference.json` has one entry per scenario × paper.

- [ ] **Step 4: Run it as a comparison**

Run: `npx playwright test tests/paper/rod-reference.spec.ts --project=chromium --reporter=line`
Expected: PASS.

- [ ] **Step 5: Commit** (`tests/paper/reference.ts`, the spec, the fixture, and the two docs under `docs/superpowers/`).

### Task 2: The fan

**Files:**
- Create: `src/paper/cone.ts`
- Test: `tests/paper/cone.spec.ts`

**Interfaces:**
- Produces:

```ts
export interface Fan { readonly n: number; apexY: number; sign: 1 | -1; far: number; u: Float64Array; t: Float64Array; phi: Float64Array }
export function createFan(segments: number): Fan;
/** x, z: the chain, segments + 1 points from the spine; seg: segment length; k: signed curvature, 1 / (apexY − base), never 0; base: y of the base line. */
export function buildFan(fan: Fan, x: ArrayLike<number>, z: ArrayLike<number>, seg: number, k: number, base: number): void;
/** Writes the position of the flat-sheet point (X, Y) into out[o], out[o + 1], out[o + 2] (x, y, z). */
export function fanPoint(fan: Fan, seg: number, X: number, Y: number, out: Float32Array | Float64Array, o: number): void;
```

Geometry (spec, "Геометрия: веер клиньев"): apex `(0, apexY)` with `apexY = base + 1 / k`; ruling `i` passes through the base-line point `(i · seg, base)`; `phi[i]` is its flat angle from the spine; ruling 0 is the spine; wedge 0 is turned about the spine by the angle of the chain's first segment; at ruling `i` (1 ≤ i < n) the next wedge is turned about that ruling by the chain's joint angle at node `i`, in the sense that makes the fan equal the swept chain when the apex is far; beyond the last ruling the sheet continues in the last wedge's plane.

- [ ] **Step 1: Write the failing tests in `tests/paper/cone.spec.ts`**

```ts
// helpers: chain(shape) builds x, z for 48 segments of length 12.5: 'flat' | 'arc' (joint angle 0.05 each) | 'hump' (as rod's push-return at 300 ms)
test('the spine stays where it is', …)            // fanPoint(X = 0, Y) === (0, Y, 0) to 1e-9, for k = ±1/200, ±1/2000, Y in 0…800
test('a flat chain gives a flat sheet', …)        // every lattice point maps to (X, Y, 0) to 1e-9
test('distances along a ruling are kept', …)      // two flat points on one ray from the apex: 3-D distance === flat distance to 1e-9
test('distances inside a wedge are kept', …)      // two flat points between the same pair of rulings: same, to 1e-9
test('the angle between neighbouring wedges is the chain\'s joint angle', …) // normals of wedge i − 1 and i differ by the joint angle at node i, to 1e-9
test('with the apex far away the fan is the chain swept along the spine', …) // k = ±1e-7: fanPoint(i · seg, Y) within 0.01 of (x[i], Y, z[i]) for all i, Y
test('beyond the last ruling the sheet carries straight on', …) // a point with flat angle > phi[n] lies in the last wedge's plane, distance from apex kept
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx playwright test tests/paper/cone.spec.ts --project=chromium --reporter=line`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `createFan`, `buildFan`, `fanPoint` in `src/paper/cone.ts`.** No allocation in `buildFan` or `fanPoint`.

- [ ] **Step 4: Run to verify they pass.** Expected: 7 passed.

- [ ] **Step 5: Commit.**

### Task 3: The model draws the cone and follows the finger

**Files:**
- Modify: `src/paper/rod-model.ts` (params, `reset`, `step`, `publish`)
- Modify: `stand/scenarios.ts`
- Test: `tests/paper/rod-cone.spec.ts`; `tests/paper/rod-reference.spec.ts` keeps passing

**Interfaces:**
- Consumes: `createFan`, `buildFan`, `fanPoint` from Task 2; `referenceRun` from Task 1.
- Produces: params `cone` (−4 … 4, step 0.1, default 0: manual curvature × 1000) and `follow` (0 … 2, step 0.1, default 1) on the rod model and in every entry of `PAPERS`. Scenarios (600 × 800 sheet, built with the existing `path` helper):
  - `corner-peel`: `[560, 40] → [330, 360]` in 1200 ms, hold 300 ms
  - `middle-shift`: `[360, 360] → [210, 600]` in 1000 ms, hold 300 ms
  - `flick-wavy`: `[575, 740] → [300, 700] → [60, 760]`, 250 ms each, hold 100 ms
  - `straight-down`: `[360, 160] → [360, 640]` in 1000 ms, hold 200 ms

Rules (spec, "Откуда берётся вершина"): touch point `(xg, yg)`, displacement `(dx, dy)`; wanted `k = follow · dy / (xg · min(dx, −1))` when `dx < 0` and the finger has gone 12 units, else 0; the model's `k` follows it exponentially with a time constant of about 0.1 s, once per step; total `cone / 1000 + k` is clamped so that the apex stays 40 units outside the page; a new touch starts from 0; after release `k` is frozen until the sheet settles. The base line is `yg`. `publish` uses the old code when the clamped total is exactly 0, the fan otherwise, then sets any `z < 0` to 0.

- [ ] **Step 1: Add the four scenarios to `stand/scenarios.ts`.**

- [ ] **Step 2: Write the failing tests in `tests/paper/rod-cone.spec.ts`**

```ts
test('a finger that goes straight down leaves the sheet flat', …)          // straight-down: max |z| of the mesh === 0 at every step
test('down and toward the spine puts the apex above the page, up and toward it below', …)
  // corner-peel at 800 ms: the top-right corner is higher (z) than the bottom-right corner by > 20
  // its mirror (y → 800 − y): the bottom-right corner higher than the top-right by > 20
test('straight toward the spine there is no cone', …)                       // push-slip-flip: every mesh row has the same x and z as row 0, at every step
test('the spine never moves', …)                                            // all four new scenarios, cone ∈ {−4, 0, 4}: column 0 is (0, y, 0) exactly
test('nothing is under the page', …)                                        // all scenarios × PAPERS × cone ∈ {−4, 0, 4} × follow ∈ {0, 1, 2}: min z ≥ −0.5
test('the mesh is never longer than the sheet, and not much shorter', …)    // same matrix: every mesh edge ≤ 1.01 × flat, ≥ 0.85 × flat
test('a trembling finger tilts the fold smoothly', …)                       // push-slip-flip with y + [−2, 1, −1, 2][i % 4]: no vertex moves > 75 per step
test('the same on a small sheet', …)                                        // corner-peel on 300 × 400 at half scale: positions / 0.5 within 0.02 of the 600 × 800 run
test('a recording from before the cone still plays', …)                     // stand/data/recordings/mx55a893-jfdk5n.json with its review's values: finite, settles
test('the sheet settles exactly flat after a diagonal gesture', …)          // corner-peel, middle-shift: settled not null, isFlat
test('deterministic', …)                                                    // corner-peel twice: same steps, settled, checksum
test('building the fan costs little', …)                                    // 300 steps of corner-peel with follow 1 take < 1.15 × the time with follow 0, plus 60 ms slack
```

- [ ] **Step 3: Run to verify they fail.** Expected: FAIL (unknown params have no effect; sheet is the same at every height).

- [ ] **Step 4: Implement in `src/paper/rod-model.ts`:** the two params; `y / k` for pointers; touch point and smoothed curvature as private state; the fan in `publish` with the `z ≥ 0` clamp.

- [ ] **Step 5: Run the model tests**

Run: `npx playwright test tests/paper --project=chromium --reporter=line`
Expected: all pass, including `rod-reference.spec.ts` (bit-identical with `cone 0, follow 0, peel 90`) and the existing `rod-model.spec.ts`.

- [ ] **Step 6: Commit.**

### Task 4: The edge — hold or pull

**Files:**
- Modify: `src/paper/rod-model.ts`
- Modify: `stand/scenarios.ts`
- Test: `tests/paper/rod-cone.spec.ts`

**Interfaces:**
- Produces: param `peel` (0 … 90 degrees, step 1, default 27) on the rod model and in every entry of `PAPERS`. Scenario `corner-pull`: `[585, 30] → [330, 245]` in 1200 ms (40° to the horizontal), hold 600 ms.

Rule (spec, "Край: держу или тяну"): a touch in the edge zone with `peel < 90` waits — the sheet is not simulated and stays exactly flat — until the finger has gone 12 units from the touch point. Then, once per gesture: `|dy| < tan(peel) · |dx|` and `dx < 0` → `edge`; otherwise → `above`, held at the touch point. The chain then receives the finger's current position (the 12 units are not lost: the first simulated step moves the finger from the touch point to where it is, through the substeps, as any step does). `peel = 90`: no waiting, always `edge`, as today. A touch outside the edge zone: `above` at once, as today.

- [ ] **Step 1: Add `corner-pull` to `stand/scenarios.ts`.**

- [ ] **Step 2: Write the failing tests**

```ts
test('taken by the edge and pulled diagonally, the sheet slips off and the finger ends up under it', …) // corner-pull: contacts ['above', 'slipping', 'below']
test('taken by the edge and pulled toward the spine, it is held', …)        // edge-flip, and a 10° pull from [585, 400]: contacts ['edge']
test('with peel at 90 the edge is always held', …)                          // corner-pull with peel 90: contacts ['edge']
test('until the finger has gone 12 units the sheet is exactly flat', …)     // corner-pull: isFlat at every step while travel < 12; section.finger is null or contact undecided is not published
test('the decision is made once', …)                                        // 40° for 60 units, then straight toward the spine: contacts start with 'above', never 'edge'
test('a touch at the edge that goes nowhere lifts nothing', …)              // down at [585, 400], 5 units of tremble, up after 400 ms: flat throughout, settled 'returned'
test('the sheet does not jump when the decision is made', …)                // corner-pull, edge-flip: no vertex moves > 75 per step
```

- [ ] **Step 3: Run to verify they fail.** Expected: FAIL (`corner-pull` gives `['edge']`).

- [ ] **Step 4: Implement the waiting and the decision in `step`.** While waiting: `settled` stays null, `section.finger` is null, the mesh is the flat grid.

- [ ] **Step 5: Run the model tests.**

Run: `npx playwright test tests/paper --project=chromium --reporter=line`
Expected: all pass. Existing edge tests that assumed an immediate grip are updated only where they asserted timing of the first 12 units; behaviour assertions stay.

- [ ] **Step 6: Commit.**

### Task 5: Stand, whole suite

**Files:**
- Modify: `tests/stand/ui.spec.ts`, `tests/stand/tools.spec.ts` (only if they enumerate scenarios or params)
- Modify: `src/paper/rod-model.ts` header comment (the cone and the edge decision, in the style of the existing header)

- [ ] **Step 1: Update the model's header comment.**

- [ ] **Step 2: Run the whole suite**

Run: `npx playwright test --reporter=line`
Expected: all pass (currently 345 passed, 27 skipped, plus the new tests).

- [ ] **Step 3: Draw the storyboards and look at them**

Run: `npm run stand:side -- corner-peel corner-pull middle-shift flick-wavy`
Expected: each line ends `returned` or `flipped`, none `unsettled`.

- [ ] **Step 4: Commit.**
