# Car Doctor

A phone app that helps figure out what's wrong with a car or truck. Type what you hear, feel or smell (or a trouble code like `P0300`) and it gives its top 3 guesses with what to check, and shows **where to look** on an engine bay.

Live: https://caylor-made-technologies.github.io/car-doctor/

<p>
  <img src="docs/screenshots/after-chat.png" alt="Chat: six common problems to tap, or type it" width="200">
  <img src="docs/screenshots/after-result-3d.png" alt="A result: worn brake pads, can I drive it, and the engine bay in 3D with the front brakes lit in amber" width="200">
  <img src="docs/screenshots/after-result-2d.png" alt="The same result on a phone with Reduce Motion: a flat drawing of the engine bay with the brakes lit" width="200">
  <img src="docs/screenshots/after-codes.png" alt="Codes and lights tab" width="200">
</p>

- **Works offline.** Install it on your home screen and it runs with no signal.
- **No AI service, no costs.** The diagnosis model is a small machine-learning model trained in Python from `data/symptoms.csv`, saved as JSON, and run right in the browser.
- **VIN lookup.** The year and most makes are read from the VIN on the phone. Model and engine come from NHTSA's free decoder (vpic.nhtsa.dot.gov), only when you tap Look up; that's the only outside request, and the VIN isn't saved.
- **Private.** Your vehicle, repair log, reminders and training examples stay on your phone (localStorage). Nothing is sent anywhere (except a VIN, if you use VIN lookup): no accounts, cookies, analytics or trackers. "Delete all my data" in My Vehicle wipes it.

## What's in the app

| Tab | What it does |
|---|---|
| **Chat** | Tap what you notice (15 tiles: noise, shaking, smell, warning light, won't start, leak, running hot, heat & A/C, runs rough, brakes, tires, steering, inside & electric, 4WD & drivetrain, hybrid/EV & diesel), then *which* one (🔊 hear example sounds), *where* on the vehicle (tap a spot on a truck diagram), and *when*. Or just type it. When two problems look alike it asks **one simple question** anyone can answer ("Do the dash lights stay bright or go dim?"), up to 3 per problem. Answers come in plain English: **What's going on**, **Can I drive it?**, **What to do**, a severity badge, a gauge dial for the match %, and a note if the problem is **common on your vehicle**. Harder or dangerous problems get **Find a mechanic near me** (and **Roadside help** when it's critical). |
| **Codes** | Type a trouble code (`p0300` becomes `P0300`) for its meaning, causes and fix difficulty (113 codes, including turbo, throttle body, CVT, GM AFM, diesel DEF/DPF and hybrid codes). **What's that light?** explains 9 dashboard warning lights. |
| **Reminders** | Oil changes, tires, brakes and more, added to your phone's Calendar with alerts. |
| **Log** | Repair history, newest first. |
| **Vehicle** | **Look up by VIN** (fills in year, make, model and engine for people who don't know them), your vehicle (with make/model suggestions) and its **known problems**, **Look up any vehicle** (handy before buying), "Teach the model", privacy and terms. |

**Help** (red button, top right): 911, plus your state's official highway patrol or DOT roadside numbers (all 50 states and DC, in `app/roadside.js`), and find a tow truck or mechanic. The first time the app opens it asks which state you drive in; change it in My Vehicle or right in the Help sheet. Where a state's own advice is "call 911 if you're stranded", that's what it shows. Numbers were checked on state sites in October 2026; re-check them once a year.

### Easy for anyone
- **Asks before guessing.** "It makes a weird noise" gets "What does it sound like?" with tappable choices, the way a mechanic would ask, instead of a shaky guess.
- **"Can I drive it?" comes first** on every answer, color-coded by how serious it is. The match never shows more than 99%.
- **Works with no signal.** A note appears when the phone is offline, and a one-time tip shows how to add the app to the home screen.

### Keep it, share it
- **Note for the mechanic:** every answer has a button that turns it into a short note: your vehicle, what you noticed in your own words, any codes, the guesses with how sure it was, the first check, and four questions worth asking any shop (written estimate, old parts back, recalls, is it safe to drive). Share it in a text or email, copy it, or show the screen at the counter. Nothing is sent unless you share it (`app/share.js`).
- **Pick up where you left off:** the last diagnosis is kept for a week (the words only), so a phone call, a closed app or a reload doesn't lose it. "New problem" or "That was it" clears it.
- **Back up your data:** My Vehicle → **Save a backup file** puts your vehicle, repair log, reminders and saved answers in one small file (on iPhone the share sheet offers **Save to Files**). **Restore from a file** checks the file, says what's in it, and replaces what's on the phone; **Undo** puts it back. A nudge appears in the Log after 3 entries if you've never backed up (or not for 60 days). Undo after a restore lasts a day. The app also asks the browser to keep its data instead of clearing it on its own (`app/backup.js`).
- **Undo, not "are you sure":** deleting a log entry shows an Undo button instead of a pop-up.
- **Weak signal:** the app waits at most 3.5 seconds for the network, then opens from its saved copy (with its matching saved files) and updates in the background.

### Personal touches
- **Check-in:** next time you open the app (after 30+ minutes) it asks "Last time you said “it won't start” and I guessed a bad starter. Did I get it right?" 👍 / 👎 / 🤷. Answers are saved as training examples and to the repair log automatically. It asks at most twice per guess, and "Don't ask about this one" turns it off.
- **Memory:** if a new problem sounds like one you confirmed before, it leans toward it and says "This sounds like the bad starter you had on Oct 22."
- **Example sounds:** 🔊 buttons play rough examples (grinding, squealing, ticking, clicking, cranking...). They're generated by the phone's audio engine in `app/sounds.js`, so there are no audio files and nothing to license. Rough examples only; real sounds vary. On iPhone, the ring/silent switch must be on ring to hear them.
- **Other signs of this:** every problem lists everyday signs it can show up as.

### Known problems by vehicle
`model/build_vehicles.py` builds `app/vehicles.json` from two sources:
- **Hand-checked list** (`ISSUES` / `MODELS` in the script): 179 problems with hand-written text.
- **US vehicle list** (`data/us_vehicles.json`): 674 generations of US vehicles sold since 2000 (44 makes, with years, generation and engines) and their commonly reported problems. `model/problem_rules.py` gives each of its 849 problem titles plain-English **signs** and **what to do**, and links it to a diagnosis. A build fails if a title has no rule.

Together: 44 makes, 453 models in the pickers, 1,736 known problems on 965 year ranges (387 models have lists). When both sources cover the same vehicle, the hand-checked text wins and duplicates are dropped. Problems tied to an engine (like "5.4L 3-valve" or "2.5T") say **Only on: ...** and only show if your saved engine matches; the Vehicle tab suggests engines for your year, make and model and shows its generation. Your vehicle's known problems also get a small extra score in the diagnosis. These are widely reported problems, not a promise your vehicle has them; recall items point to nhtsa.gov/recalls.

**Checked against NHTSA (2026-10-22):** 20,876 recalls and about 500,000 owner complaints were pulled for every generation. 1,648 of the list's 2,013 problems match 10+ owner complaints or a recall. NHTSA complaints are about safety, so wear items (timing belts, water pumps, oil leaks, paint) rarely appear there; those were kept. Recall claims NHTSA doesn't show were reworded, and 3 unsupported problems were removed.

### Made for people who don't know cars
- Every answer starts with everyday words before any specs.
- **Tap any underlined word** (rotor, alternator, 12.6V, psi, mm...) for a one-line explanation. 107 terms and measurements live in `app/glossary.json` (CVT, lifter, DEF, transfer case, track bar...).
- Difficulty is said plainly: "Easy DIY fix", "DIY if you're handy", "Needs a shop".

### Where to look (engine bay)
- Every answer shows an engine bay with the likely part lit in amber, and the camera glides to it. 59 problems map to 24 parts (`app/parts.js`); problems that aren't tied to one part (like hybrid systems) show the whole bay and say so.
- On capable phones it's 3D (three.js, loaded only after the page has drawn, ~131 KB gzip, cached after first use). It draws only while moving, then stops (0 frames when idle).
- Without WebGL, with **Reduce Motion** on, or on phones with 4 GB memory or 4 cores or fewer, it's a flat drawing of the same bay from the same angle (no download).

### Look and feel
- Faint circuit traces in the background; the little lights run only while it "thinks". Buttons, tiles and messages pop in. Everything turns off with **Reduce Motion**.
- Caylor Made Technologies family look (`caylor-ui/`, shared with Controls Academy and the simulator): deep navy, **amber accent** for Car Doctor, Montserrat headings and Inter text. Light mode toggle (top right), remembered on the phone.
- The first screen shows the six most common problems; "More problems" shows the other nine.
- Fonts are stored in the app so it works offline (licenses in `app/fonts/`).
- Built for one hand: bottom tab bar, 44px+ tap targets, 16px+ inputs so iPhone doesn't zoom, iPhone safe areas respected.
- Smooth but subtle: tabs slide and fade, messages animate in after a "thinking" indicator, buttons press in, cards lift, skeleton loaders while the model loads. All motion turns off when the phone's **Reduce Motion** setting is on.
- Accessibility: screen reader labels, keyboard focus rings and arrow-key tabs, skip link, AA color contrast. Automated accessibility scan (axe) is clean on every tab in both themes.

## How the model works (plain English)

The model is **Naive Bayes**, one of the oldest and simplest text classifiers. It's the same idea early spam filters used.

1. **Clean the words.** "Grinding when I brake!" becomes `grind`, `brake`. Filler words like "the", "my" and "truck" are dropped. Words that mean the same thing are merged: *vibrate*, *wobble* and *shudder* all become `shake`. This synonym step matters a lot with a small dataset: it took accuracy from about 35% to 65% in testing. Endings are trimmed lightly (`leaking` → `leak`).
2. **Add word pairs.** Next to single words, it also uses pairs like `grind_brake`, because order carries meaning ("shake brake" is different from "shake highway").
3. **Count.** For each problem, count how often each word shows up in its example sentences. "Grind" shows up a lot for worn brake pads, rarely for the A/C.
4. **Score.** For a new sentence, each problem gets a score: *how common is this problem* × *how likely is each word, if it were this problem*. The problem whose examples best "explain" your words wins.
5. **Smooth.** A word never seen with a problem would give it a score of zero, so a small number (`alpha`) is added to every count. Training tries several values and keeps the best.
6. **Percentages.** Scores are turned into percentages that add up to 100% (softmax).

The 59 problems include specific ones, not just general areas: CVT judder, torque converter shudder, collapsed lifter (AFM/Hemi tick), rod knock, oil burning vs. oil leak, water pump, throttle body, turbo, diesel DEF/DPF/EGR, hybrid/EV, 4WD/AWD, differential, death wobble, air suspension, blend door actuator, gauges, touchscreen, windows, door locks, water leaks inside, rust and false automatic braking.

`model.json` stores, for each problem, the scores of the words it has seen plus one shared score for every unseen word (they're all the same after smoothing). Same math, about 300 KB instead of 3.5 MB.

It's called "naive" because it pretends each word is independent of the others. That's not true, but it works surprisingly well and the math is tiny: the browser does it in a few milliseconds.

**Trouble codes** get extra weight: a known code adds +3 to its related problem's log-score (roughly 20× more likely).

### How accurate is it?

`model/train.py` uses **5-fold cross-validation**: it hides 1/5 of the examples, trains on the rest, tests on the hidden part, and repeats 5 times. So these numbers are on sentences the model didn't see.

Current results (4,080 examples, 59 problems):

| alpha | top-1 | top-3 |
|---|---|---|
| **0.05 (picked)** | **96.6%** | **99.6%** |
| 0.1 | 96.5% | 99.6% |
| 0.3 | 96.0% | 99.5% |
| 0.5 | 95.3% | 99.5% |
| 1.0 | 94.2% | 99.4% |

**A more honest number:** `data/holdout.csv` has 119 everyday sentences ("how a parent would say it") that the model never trains on. On those it gets **93.3% top-1 and 98.3% top-3** (the original 74: 90.5%; the 45 for the newer problems: 97.8%). That's closer to real life, and it's why the app asks a quick follow-up question when two problems look alike. Never copy holdout sentences into `symptoms.csv`, or the check stops meaning anything.

**95% is enforced.** If new training data drops top-1 below 95%, `train.py` fails, the deploy stops, and the old app stays live. Run `python model/train.py` locally to see the numbers, then add clearer examples for the problems that get mixed up.

- **Top-1** = its first guess was right. **Top-3** = the right answer was in its 3 guesses.
- Real-world accuracy will be lower, since all examples so far were written by one person. Adding your own real cases (see below) is the best way to improve it.

## Project layout

```
data/symptoms.csv              training data: label,text (one sentence per row)
data/holdout.csv               test-only sentences, never trained on
data/us_vehicles.json          US vehicles since 2000: generations, engines, common problems
model/train.py                 trains the model and writes app/model.json (fails under 95%)
model/build_vehicles.py        known problems by vehicle -> app/vehicles.json
model/problem_rules.py         plain-English signs + fixes for each problem title in us_vehicles.json
model/make_icons.py            draws the app icons (Pillow)
tests/check.py                 consistency checks (Python vs browser, data files)
tests/js/                      unit tests: part lookup, saved-data upgrade, backups, mechanic note, offline service worker (node --test)
tests/e2e/smoke.cjs            browser checks: every tab, 3D + flat, axe, 320 px, offline, upgrade
tests/fixtures/                saved data written by the v1 app (for the upgrade test)
caylor-ui/                     shared tokens + components (copied, version in caylor-ui/VERSION)
src3d/engine-bay.js            the 3D scene source (built into app/3d/)
app/                           the app (this folder is what gets published)
  migrate.js                   saved-data versions (v1 -> v2), runs before anything reads
  backup.js                    backup file: build, check, restore, undo (no page code, tested in Node)
  share.js                     "Note for the mechanic" note (no page code, tested in Node)
  parts.js                     engine bay parts + diagnosis -> part table
  bay.js                       "Where to look": flat drawing, 3D after first paint
  3d/engine-bay.js             generated: the 3D scene with three.js (npm run build)
  ui/                          generated: caylor-ui styles + the 3D gate (npm run build)
  index.html, style.css, app.js
  features.js                  symptom picker, quick questions, check-in, dial, dash lights,
                               vehicle problems, help, glowing circuits
  roadside.js                  roadside help numbers for every state + the state picker
  sounds.js                    example noises made with the Web Audio API
  glossary.json                plain-English meanings for tappable words
  theme.js                     applies light/dark before the page draws
  fonts/                       Inter font + its open font license
  causes.json                  info for each problem
  codes.json                   OBD-II code database
  model.json                   made by train.py, never edit by hand
  sw.js                        offline support (service worker)
  manifest.webmanifest, icons/
.github/workflows/deploy.yml   on push to main: unit tests, train, checks, publish app/
.github/workflows/test.yml     on every pull request: the same tests and checks, nothing published
```

## Put it online (GitHub Pages)

One-time setup:

1. On GitHub, open this repo → **Settings** → **Pages**.
2. Under **Build and deployment** → **Source**, choose **GitHub Actions**.
3. Go to the **Actions** tab. If the last "Train, test and deploy" run failed (it ran before Pages was on), open it and tap **Re-run all jobs**.
4. When it's green, the app is at **https://caylor-made-technologies.github.io/car-doctor/**

Every push to `main` after that retrains the model, runs the checks, and updates the site. If the checks fail, the old version stays live.

### Install on your phone

- **iPhone (Safari):** open the link → Share button → **Add to Home Screen** → Add.
- **Android (Chrome):** open the link → ⋮ menu → **Add to Home screen** (or **Install app**).

Open it once while online; after that it works offline.

## Make it smarter

### Add training examples
1. In the app, diagnose a problem and tap **✔ That was it** or **✖ Something else** → pick the right cause.
2. Go to **My Vehicle → Teach the model → Copy as CSV**.
3. On GitHub, open `data/symptoms.csv` → ✏️ edit → paste at the end → **Commit changes**.
4. GitHub Actions retrains and redeploys in a couple of minutes.

You can also just type new lines yourself: `label,how a person would describe it`. No commas inside the sentence. Casual wording is best ("clunks when i go over railroad tracks").

### Add a new problem
1. Pick a label like `bad_fuel_injector` (lowercase, underscores).
2. Add an entry to `app/causes.json` with `name`, `severity` (low/medium/high/critical), `diy` (Easy/Medium/Hard/Shop), `plain`, `drive`, `todo`, `summary`, 3–4 `checks` and `signs`.
3. Add **at least 40** varied sentences for it to `data/symptoms.csv`, plus a few that say how it differs from look-alike problems. Run `python model/train.py`: it must stay at 95%+.
4. Push. `tests/check.py` fails the deploy if the label and cause don't match.

### Add a vehicle or known problem
- **Quick way:** add the generation or problem title to `data/us_vehicles.json`. If the title is new, add a rule in `model/problem_rules.py` (pattern, related cause, signs, what to do); the build tells you which titles have no rule. Engine-specific titles ("(5.4 3V)", "2.5T") get their engine filter automatically.
- **Hand-written:** add a problem to a group in `ISSUES` in `model/build_vehicles.py` (title, signs, what to do, related cause) and a row to `MODELS` (make, model, first year, last year, groups). If it only affects one engine, add the group to `ENGINE_TAGS`.

Push, and the workflow rebuilds `vehicles.json`.

### Explain a new word
Add to `app/glossary.json`: `{ "term": "Rotor", "match": ["rotor", "rotors"], "text": "The metal disc..." }`. For measurements use `"regex"` instead of `"match"`.

### How reminders reach the calendar
The app builds a standard calendar file (.ics) with two alerts. The service worker serves it as `event.ics`, so iPhone shows "Add to Calendar" and Android opens it in its calendar app. Web apps can't schedule iPhone notifications on their own, so the phone's Calendar does the alerting. "Google Calendar" opens Google's add-event page instead (that sends the title and date to Google).

### Add a trouble code
Add to `app/codes.json`:
```json
"P0442": { "title": "EVAP system small leak detected", "causes": ["Loose gas cap", "..."], "related": "vacuum_leak" }
```
`related` must be a key from `causes.json`.

### If you change the word cleaning
`STOPWORDS`, `SYNONYM_GROUPS`, `stem()` and `tokenize()` exist in both `model/train.py` and `app/app.js`. Change both the same way. `tests/check.py` checks they give identical tokens and predictions.

After changing anything in `app/`, bump `VERSION` in `app/sw.js` so phones pick up the new files.

## Run it on your computer

```bash
pip install -r requirements.txt
python model/build_vehicles.py
python model/train.py        # prints accuracy, writes app/model.json
python tests/check.py        # needs Node.js installed
python -m http.server 8000 -d app
```
Open http://localhost:8000.

The 3D scene and the shared styles are generated into `app/` and committed (GitHub Pages publishes `app/` as-is, no build step there). After changing `src3d/` or `caylor-ui/`:
```bash
npm ci
npm run build      # app/3d/engine-bay.js + app/ui/
npm test           # part lookup, saved-data upgrade, backups, mechanic note, service worker
npm run e2e        # browser checks (uses Playwright's Chromium), saves docs/screenshots/after-*.png
```
Add `?3d=1` or `?3d=0` to the URL to force the 3D view or the flat drawing.

### Saved data versions
v1 is everything up to November 2026 (no version key). v2 adds `cardoctor.schema`, a one-time copy of the v1 values in `cardoctor.backup.v1` (removed by "Delete all my data"), and tidies records (every list entry an object with an id, mileage as digits). Nothing is dropped; unreadable values are left as they were. `tests/js/migrate.test.js` runs the upgrade on data written by the real v1 app.

## Privacy and terms

The app's privacy and terms text lives in the My Vehicle tab. It's a plain-English template: have a Texas attorney review it before promoting the app widely.

## Safety

Car Doctor gives **guidance only**. It is not a professional diagnosis, and it can be wrong. Brakes, steering, overheating, fuel leaks and exhaust in the cab can be dangerous: if something feels unsafe, don't drive it, and have a qualified mechanic check it. Always use jack stands, chock the wheels, and let the engine cool before working on it. Specs in the app are typical values; check your vehicle's service manual.

## Future ideas

- **Repair cost ranges:** the most-asked-for feature in car app reviews. Only worth adding with a sourced, dated price range per problem (parts and labor), so nothing is made up.
- **Sound recording:** attach a short recording to repair log entries; later, train a sound classifier on those clips (squeal vs. grind vs. tick).
- **Bluetooth OBD-II adapter:** read codes and live data (fuel trims, coolant temp, voltage) straight into the app with Web Bluetooth.
- **Cross-check the vehicle list with NHTSA:** the recall and complaint API (api.nhtsa.gov) could confirm or add problems per model year.
