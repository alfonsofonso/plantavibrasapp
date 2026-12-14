# Plantavibras · performance web app

A web app for the shower performance. It reuses the Android app's code, styles and
assets from `src/` and `public/` without changing them. It has three buttons:

- **Test**: the app's tuners → the mail ask (optional, with a consent box) → the
  feeling map with the start, the goal and the point halfway, plus the
  **shower code** → *Next* (back to the menu for the next person). There is no trip:
  the sound happens in the shower.
- **Shower**: type a code, or tap the feeling map where you want to be (no code
  needed) → that vibration on the speaker. One minute by default; −10 s / +10 s
  change it, from 0:30 to 10:00. The minimum covers the 20-second end fade.

- **Wood**: the end of the performance. An empty ground; type a code bottom right
  (or tap **Random seed**) and a seed falls and grows that person's plant. All
  the plants keep growing together; the same code twice grows a sister plant;
  at most 100. One sound plays the median of every planted vibration and
  glides as the wood fills, without stopping (the Wood is the exception to the
  60-minute stop). The wood is kept on the device (codes only) until
  **Reset** top left is pressed and confirmed. **Save** asks for a name and
  downloads the wood as the performance's result (a JSON file: the name, the
  save time, where it was saved if the browser may tell, and every plant in
  order, with time, position and vibration); **Load** replays a saved wood: its seeds fall
  again one by one, in order, 3–10 s apart.
  Plan: `docs/wood-plan.md`.
- **Globe** (Globus / Globo, also at `…/#globe`): the saved woods of past
  performances on a slowly turning Earth drawn in lime dots, each pinned where
  it was saved. Drag to turn, wheel or pinch to zoom; zoom in close on a pin,
  or tap it or its name bottom left, and you go into that wood, grown as it
  was when saved (its sound starts as you enter, with **Mute**; **Replay** lets its seeds fall again).
  Fireflies glow slowly along Lissajous orbits around the Earth.
  Back, Esc or zooming out returns to the globe. To add a wood, put its Save
  file (`bosc-….json`, with a location) in `performance/src/woods/` and push.

The code holds the point **halfway between the test's start and goal**, plus its
inner weather, landscape and a seed. That is 6 letters (`G4G-GAM`), and a check
letter catches most typos (see `src/showerCode.ts`). The shower plays that point
for 1 minute with the app's own engine. It uses the speaker, so there is no
binaural and no headphone check, and all safety limits stay on.

The device is shared, so the app stores nothing personal: no history and no
saved profile. Only the email (with consent) leaves the device, never the answers.

## Commands

```bash
npm run perf:dev      # http://localhost:5173 (or --port)
npm run perf:test     # shower code, signup and wood tests
npm run perf:build    # → performance/dist (static files, host anywhere over HTTPS)
```

## Google Group signup (ordinary @googlegroups.com group)

Google gives no way to add people to an ordinary group automatically, so the
signup works like this:

1. The person types their email and ticks the consent box.
2. `apps-script/Code.gs` saves the address in a Google Sheet (each address once)
   and emails them in their language. The email has a **Join** button that sends
   an empty message to `GROUP+subscribe@googlegroups.com` from their own address,
   and Google then asks them to confirm. They confirm their own address, and
   nobody is added without saying yes.
3. The mail step also shows that `+subscribe` address, for anyone who would
   rather write to it from their own phone straight away.
4. For people who never tapped the button: in the script editor, run
   `listPending()`, paste the list into the group's *People → Invite members*,
   then run `markInvited()`.

Setup: the steps are at the top of `Code.gs`. Then copy `.env.example` to
`performance/.env.local`, fill in the three values, and rebuild. Without
`VITE_SIGNUP_URL`, the mail step still works but sends nothing (a console
warning says so).

Apps Script on a Gmail account can email about 100 people a day. Past that,
signups are still saved (status `quota`), ready for the Invite paste.

## Live on GitHub Pages

`.github/workflows/performance-pages.yml` runs the tests, builds and publishes on
every push to `main`: https://mrhumildad.github.io/plantavibrasapp/

The privacy policy is a plain page in the app's `public/`, so the performance
site also serves a copy at
https://mrhumildad.github.io/plantavibrasapp/privacy.html. The Play listing uses
the standalone public repo instead:
https://mrhumildad.github.io/plantavibras-privacy/ (see `privacy-repo/`). The
same file is bundled into the Android app, and every menu links to it
(version + Privacy, bottom left).

**Repo visibility:** GitHub Pages can publish from a private repository only on
GitHub Pro, Team or Enterprise, and the published site is still public. On
GitHub Free, switching this repo to private disables Pages, taking both this app
and the privacy URL offline. For that case, `privacy-repo/` is prepared as a
standalone public repo for the policy: push its contents to a public
`plantavibras-privacy` repo and use
https://mrhumildad.github.io/plantavibras-privacy/ (see
`privacy-repo/README.md`). `npm run privacy:sync` keeps its `index.html`
identical to `public/privacy.html`; `npm test` fails if they drift. The in-app
link is bundled, so it keeps working either way.

- Once: *Settings → Pages → Build and deployment → Source: GitHub Actions*.
- Signup settings for the live site go in *Settings → Secrets and variables →
  Actions → Variables* (`VITE_SIGNUP_URL`, `VITE_SIGNUP_KEY`, `VITE_GROUP_NAME`).
- To try the Pages build locally: `PERF_BASE=/plantavibrasapp/ npm run perf:build`,
  then `PERF_BASE=/plantavibrasapp/ npm run perf:preview` and open `/plantavibrasapp/`.
