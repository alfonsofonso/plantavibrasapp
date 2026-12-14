# Plan: Wood, the generative performance forest

*Draft 2, 10 Dec 2026. Plan only, nothing built yet. Doc's decisions and the questions still open are in section 7.*

## 1. What it is

A third button on the performance web app's home, next to **Test** and **Shower**: **Wood**.

Wood is used in the performance after the personalised showers. It opens on an **empty ground**. In the **bottom right corner** there is one input for the same six-letter code that the Test gives and the Shower accepts (`G4G-GAM`). Each time a code is entered, **a seed falls** onto the ground and **that person's plant starts growing** where it lands. Codes keep arriving for the length of the performance, so plants are born one at a time but **all of them grow at once**, each at its own stage, until the wood is full.

## 2. The flow on screen

1. Home → **Wood**. Full-screen dark ground, gentle light, slow camera. Nothing else on screen except the code box (bottom right) and a very small reset button (top left).
2. Someone types a code. The box checks it while typing, with the same rules as the Shower (O reads as 0, I/L as 1, dash optional, check letter).
   - Wrong or incomplete code: the box shakes softly and stays, nothing falls.
   - Valid code: Enter (or the 6th letter) plants it, and the box clears for the next person.
3. The **seed falls** from above the camera onto the next free spot (about 2–3 s, eased, no flash), with a small puff of pollen where it lands.
4. The **plant grows** from that seed: trunk, branches, leaves, then the tips flower, exactly like the trip's Garden plant, over a growth time (proposal: 90 s, see 7.2).
5. Grown plants stay, swaying in the wind. New seeds keep falling between them. The camera slowly pulls back as the wood widens so every plant stays in view.
6. **No end.** The wood keeps growing and the sound keeps playing for as long as the performance lasts. Only the reset button clears it (see 4.3).

## 3. What we reuse (already in the repo)

| Need | Existing code |
| --- | --- |
| Read and check the code | `performance/src/showerCode.ts`: `normalizeCode`, `decodeShowerCode` → `ShowerSeed` (point, inner weather, landscape, seed 0–1023) |
| Turn a code into a full check-in | `performance/src/showerTrip.ts`: `showerCheckIn(seed)` |
| Plant shape, palette, stars from a check-in | `src/scape/personalize.ts`: `visualOptions(result, null)` → `garden` (GardenForm per landscape), `palette`, `stars`, `seed` |
| The plant's sound look (branching, opening, bloom, leaf size) | `src/forest/forest.ts`: `plantLookFrom(visualFromScape(buildScapes(result, null).b))` |
| Branch plan and growth timing | `src/trip/garden.ts`: `growPlan`, `grownAt`, `allowed`, `bloomAt` (deterministic: same code, same plant) |
| Bark, leaf, petal, ground textures and branch placement | `src/trip/gardenParts.ts` |
| Many plants on one ground, one renderer, instanced, wind on the GPU, rain/stars/pollen, 30 fps cap | `src/trip/forestScene.ts` (My forest) |
| Where each plant stands, ground radius | `src/forest/forest.ts`: `forestSpot(i, spacing)`, `forestRadius(count, spacing)` (sunflower spiral) |
| Strings in en / es / ca / it | `performance/src/strings.ts` |

So the Wood is **My forest, but live**: the same plants and the same scene, except that plants are added while it runs and each one grows from its own seed time.

## 4. What is new

### 4.1 Pure model: `performance/src/wood.ts` (+ `wood.test.ts`)

No React, no Three.js, tested in Node like `showerCode.ts`.

- `WoodPlant`: `{ code, index, plantedAt (ms), spot {x,z}, form, seed, look, from, to, palette, stars }`, built from the code via `decodeShowerCode` → `showerCheckIn` → `visualOptions` / `plantLookFrom`.
- `plantCode(wood, raw, now)` → `{ wood, plant } | { error: 'incomplete' | 'mistyped' | 'full' }`.
- **The same code again plants a variation**: same landscape form, colours and sound look, but a new seed from the code and how many times it was planted (`seedFrom(code + '#' + n)`), so it is a sister plant, never an identical twin.
- **At most 100 plants** (`WOOD_MAX = 100`). What the 101st code does is still open (7.2).
- `medianPoint(wood)` → the median valence and the median arousal of all planted codes (each axis on its own), for the sound (4.4).
- `progressOf(plant, now, growSeconds)` → 0…1, fed to the same `grownAt` / `bloomAt` as the trip, with a short fall phase before 0.
- `saveWood` / `loadWood`: the list of `{ code, plantedAt }` in `localStorage` (`pv.wood`), so the wood survives a reload or a crash and the next performance can carry on. Only codes are kept: no answers, no emails.
- Tests: same code → same family, different seed; a mistyped code plants nothing; spots never overlap; the cap holds; the median moves as expected; save → load gives the same wood; progress is monotonic and reaches 1.

### 4.2 Scene: `woodScene.ts` (performance side, built on `forestScene.ts` parts)

`forestScene.ts` builds all geometry once with every plant fully grown. The Wood needs plants that appear and grow. Proposal:

- **Growing plants** (at most a handful at a time) are drawn the way the trip's Garden draws its one plant: instance matrices updated each frame from `grownAt(progress)`. Cost is small (≤ 400 branches each).
- When a plant has **finished growing**, it is folded into the static, instanced "grown wood" batches (one draw call each for bark, leaves, petals, flower centres), so 100 grown plants cost the same as My forest.
- To do this cleanly, extract the shared building blocks from `forestScene.ts` (`buildForest`, `addWind`, lights, particles) into a small module both scenes import, without changing how My forest looks. Grown-plant batches are rebuilt only when a plant finishes (a few times a minute at most).
- **The falling seed**: one small textured sprite or sphere per falling seed, eased fall, a soft pollen puff on landing. No flashing; at most 3 new events a second (house rule).
- **Camera**: slow orbit like My forest, distance follows `forestRadius(count)` smoothly (never jumps). No drag needed in performance (maybe disabled so a stray touch does not spin the projection).
- Budgets from `forestScene`: 30 fps cap, nothing drawn while hidden, adaptive resolution.

### 4.3 Screen: `WoodScreen` in `performance/src/screens.tsx`, stage `'wood'` in `PerformanceApp.tsx`

- Full-screen canvas, code box fixed bottom right, keyboard focus always returns to it (a hardware keyboard can plant codes without touching anything else).
- **Very small reset button, top left**: labelled Reset; it asks "Clear the wood?" with Yes / No (Doc, 14 Dec: the first, hold-only icon was too hard to find), so a stray touch never clears the show. Reset empties the ground, clears the saved wood, and fades the sound back to its starting point.
- Leaving the Wood (Esc, back to home) keeps the wood saved; coming back restores it, with every plant at its true growth stage.
- Optional fullscreen toggle and hidden cursor for projection.
- New strings (en/es/ca/it): button label, input placeholder, "code not valid", "wood full", reset confirm, counter if wanted (7.2).

### 4.4 Sound: the median of all the vibrations, shifting without a stop

Decided by Doc: the wood plays **one continuous sound at the median of every planted vibration**, and it **glides** each time a new code moves the median. It never stops or restarts.

- **Where it sits**: the median valence and the median arousal of all codes in the wood (`medianPoint`). The tone comes from `toneForPoint(median)`, the pad and rain from `buildScapes` of a check-in at that point, as the Shower does.
- **How it moves**: a new code shifts the median a little (less and less as the wood fills). The engine glides to the new tone and scape values through the slew limiter (AS-4), over about 20 to 40 s, so nobody hears a step.
- **Weather and landscape** (they colour the pad and rain): the most common ones among the planted codes, changed only with a slow crossfade (open detail in 7.2).
- **New engine piece**: today the Shower plays a fixed plan for a set number of minutes (`ListenScreen` + `showerPlan`). The Wood needs a **live, open-ended plan** whose target point can be changed while it plays. This is the main new audio work (W4).
- **Safety kept**: a tap starts the sound (no autoplay), speaker only and no binaural, the loudness programme and the limiter stay in place, and the sound fades out if the page is hidden.
- **Performance exception (decided by Doc)**: the app's safety rules include a **60-minute hard stop with a fade (AS-10)**. The Wood on the speaker is exempt and never stops. The rule stays for the Android app and the Shower, and the exception is recorded in DEVELOPMENT.md when it is built.

## 5. Phases

| Phase | Work | Done when |
| --- | --- | --- |
| W1 | `wood.ts` model + tests | `npm run perf:test` green with the tests in 4.1 |
| W2 | Shared forest parts extracted; `woodScene.ts` with growing + grown batches, falling seed | A debug page plants 50 random codes and they fall, grow and flower at 30 fps on the performance laptop |
| W3 | Wood button, screen, code box, strings, exit | A full rehearsal from home → Wood → 20 typed codes → exit works in all four languages |
| W4 | Live median sound: open-ended plan, glide to the new median on each code | Starts on a tap, glides with no audible step across 100 codes, loudness re-measured, keeps playing past 60 minutes |
| W5 | Performance polish: reset button, saved wood, fullscreen, cursor, rehearsal "demo" mode, offline if needed | A reload mid-show restores the wood; reset clears it; rehearsal on the real laptop and projector |

Each phase ends with `npm test`, `npm run lint`, `npm run build`, `npm run perf:build`, and a note in `DEVELOPMENT.md` §1. Pushing to `main` also republishes the GitHub Pages site, so W2 debug tools stay out of the live build.

## 6. Risks

- **GPU on the performance machine**: unknown. W2 measures it with 100 plants before the screen is built.
- **Rebuilding batches** when a plant finishes may stutter on a weak GPU; fallback is to keep the last few grown plants in the "growing" path a little longer and rebuild in one go.
- **A long show**: after hours of running, the saved wood and the sound must stay steady (no memory growth); W5 runs a 2-hour soak test.
- **Typing in the dark**: the code box needs to be readable on a projection without lighting up the room.

## 7. Decisions and open questions

### 7.1 Decided by Doc (10 Dec 2026)

| Topic | Decision |
| --- | --- |
| Who types the codes | One laptop, connected to the screen or projector |
| Same code twice | A variation: a sister plant with a new seed |
| How many plants | No more than 100 |
| Sound | The median of all the vibrations, shifting seamlessly |
| End | No stop: the wood carries on |
| Keeping the wood | It is kept (survives a reload); a very small reset button top left clears it |
| 60-minute safety stop | Performance exception: the Wood on the speaker never stops; the rule stays everywhere else |

### 7.2 Still open

1. **The 101st code**: refuse it ("the wood is full"), or let the oldest plant fade into the ground to make room?
2. **Before the first code**: silence, or a quiet sound at the centre of the map until the first seed falls?
3. **Growth time per plant**: 90 s from seed to flowers, the same for all?
4. **Screen**: projector, 16:9? Typing only on the laptop keyboard (no touch)? Camera fixed during the show?
5. **On-screen text**: only the code box, or also a counter ("37 plants") or the landscape name of each new plant?
6. **Internet at the venue**: reliable? If not, we add offline caching so the site works with no connection.
7. **Map showers** have no code: should they get a way into the wood, or is it codes only?
8. **Button name**: "Wood" in every language, or translated (Bosc / Bosque / Bosco)?
