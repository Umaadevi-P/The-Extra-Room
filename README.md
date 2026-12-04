# The Extra Room

A first-person mystery for the browser, about 2 to 3 hours long.

**Haven Block 7** is a housing block run by the Census, which counts every person and every room. Children past the quota
are not allowed. Years ago a mother built one room that is not on the building's plan and hid her three children in it:
Ari, Juno and Bram. You wake up as Ari, a human, inside a building that now looks after itself. Its caretaker, MOTHER, makes
copies of the room to hide it. Across five Levels you find the one room that was never drawn on the plan, recover what
happened, and walk out. There is one ending and no choice at the end.

## Run locally
The game is a static site with no build step and no backend.

    node serve.mjs   # http://localhost:8080  (same as: npm start)

It must be served over http(s), not opened via `file://`, because it uses ES modules. Three.js loads from the unpkg CDN through
the import map in `index.html`, and fonts load from Google Fonts, so the first load needs an internet connection. Fonts fall back
to system fonts when offline.

## The opening
- **Splash and home screen.** A live 3D view of the building, with Begin (or Continue and New game once a
  save exists), Chapters (from Level 2), Settings, Watch the prologue and Credits.
- **Prologue.** A 52-second motion-comic film (the census, the plan, the night, waking up) that drops straight into the first
  room. It plays once per browser (`extraRoom.prologueSeen`). Space, Enter, Escape or the Skip button skips it.
- **Ending.** A short film, an epilogue, your stats (time played, times counted, wrong claims) and the credits.

## Controls
- **W A S D**: move. **Mouse**: look (click the canvas to capture the pointer). **Shift**: run.
- **E**: interact and examine, and close the examination view. On a claim plaque, press it twice to claim.
- **F**: turn a photograph over while examining it.
- **Tab**: open or close the Blueprint.
  - **V**: switch between the Plan and the Survey (the real floor seen from above; only the floor you are on).
  - **[ and ]**: fade the plan over the survey.
  - **1 to 5**: show another floor.
  - Click a room or an unaccounted-for area to pencil a mark on it (? / yes / no). Marks are saved.
- **N**: the notebook: draw, write and stamp, with Sketch, Case, Ledger, People, Clues and Photo pages. Arrow keys turn pages,
  Ctrl+Z undoes.
- **B**: the case briefing for the Level you are on. **R**: survey the room you are in. **H**: ask for a hint.
- **Esc**: release the pointer and pause (the pause menu also has Notebook and Case briefing buttons).
- **M**: mute or unmute.

## How a Level is played
Every Level is a case. An arrival card names the Level, the briefing (shown on arrival and on **B**) says what is wrong with
the building, and the progress pips at the top left show how far along you are. The checklist appears for a few seconds when
something changes. Strict mode in Settings hides it for good.

- **The plan and the ledger.** The Blueprint shows the building as the Census filed it. Space the plan does not account for is
  drawn as hatched "m² not on the plan" areas. The Ledger page in the notebook lists the floor area room by room, so the gaps
  can be found by arithmetic as well as by eye.
- **The survey.** Press V in the Blueprint to see the real floor from above. Rooms you have not walked stay dark, so comparing
  the plan with the survey is how you find the rooms that should not be there.
- **Unmarked rooms.** Each Level has 3 to 5 rooms missing from the plan. One is real; the rest are MOTHER's copies.
- **Tells.** In every unmarked room you can check a clock, a wall (knock), a keepsake, a vent and a door plate, and survey the
  room twice (with a visit away between) to see if it holds still. The real room shows *all* of the tells the briefing names.
  A copy shows only some, so no single check settles it. Which copy shows which tells changes every run.
- **The Case page** lists every unmarked room against every tell and strikes out rooms you have ruled out.
- **Memories.** Each Level hides three documents and one photograph that tell the family's story. The HUD counts them.
  Photographs are drawn scenes with writing on the back (F).
- **Claiming.** Press E twice on a room's plaque. The real room starts the key. Any other is a **strike**: the floor
  rearranges and what you knew about stillness there is forgotten. **Three strikes cause a lockdown**: the building takes back
  the latest key you hold (or a hint, if you hold none), the Level is redrawn and you return to its start.
- **MOTHER's patrol** (Levels 3, 4 and 5). She walks the corridors with a lantern. Inside its cone she starts to notice you,
  and after about a second she counts you. Being counted costs a hint, or sends you back to the start of the floor if you have
  none left. It never ends the game. Level 4 adds blackouts.
- **People.** From Level 2 there are two people on each Level. What they say about the rooms is a fact you can check, and the
  notebook marks it true or false once you have. Some are mistaken and some lie. Follow a lie to a wrong claim, or prove
  them wrong twice, and they walk away for good.
- **Hints.** Three in the whole game. On a Level each is more specific than the last (the floor, then the side, then the room).
- **One building.** Every Level after the first has a way back down in its start room.

Saves are stored in the browser (`extraRoom.progression.v3`), including stats and plan marks. Older saves are discarded with
a notice when the game starts.

## Tests
    npm test           # tools/validate.mjs: Levels, layout, reachability and softlocks, clues, puzzles, transitions,
                       # plan/survey/ledger, story placement and objects
    npm run test:unit  # node --test on the unit and property tests in tools/*.test.mjs
    npm run smoke      # headless Chrome runs of tools/steps/*.json (start `node serve.mjs` first)
    npm run report     # writes the per-transition results to reports/transitions.txt

`npm test` exits non-zero when any check fails and names the Level and Staircase id of each failure. `npm run smoke` needs
Chrome or Edge installed and saves screenshots to `reports/shots/`.

## Deployment
The game needs no server code. Upload the folder to any static host:

- **GitHub Pages**: push the folder to a repository, then Settings > Pages > Deploy from branch, root folder.
- **Netlify**: drag the folder onto app.netlify.com/drop, or connect the repository with no build command and publish
  directory `.`.
- **Cloudflare Pages**: create a project, no build command, output directory `/`.

`serve.mjs`, `tools/`, `reports/` and `package.json` are for local use and can be left out. Players need an internet
connection for the Three.js CDN and Google Fonts.

## Structure
- `index.html`, `css/tokens.css` (design tokens), `css/style.css`, `css/ui.css`
- `js/main.js`: start-up; `js/title.js`, `js/ui/menuModel.js`, `js/engine/homeScene.js`: splash, home, chapters, credits
- `js/prologue.js`, `js/epilogue.js`, `js/ending.js`: the opening film, the epilogue and the ending film with stats and credits
- `js/data/story.js`: the story bible (setting, family, MOTHER, per-Level beats, documents and photographs, the ending)
- `js/data/`: Level specs, themes, furnishing, cast, clues, candidates, briefing text, credits
- `js/data/objectCatalogue.js`, `js/engine/objectMeshes.js`, `js/engine/inspectStage.js`: real objects built in code and the
  3D examination stage
- `js/levelRegistry.js`, `js/progressionManager.js`, `js/saveSystem.js`: pure rules and state (testable without WebGL)
- `js/clues.js`, `js/tells.js`, `js/claims.js`, `js/witness.js`, `js/hints.js`, `js/caseFile.js`: the deduction game
- `js/patrol.js`, `js/engine/patrolFigure.js`: MOTHER's patrol
- `js/lockdown.js`: the lockdown cinematic; `js/notebook.js`, `js/ui/notebookView.js`, `js/ui/notebookHost.js`: the notebook
- `js/ui/blueprintData.js`, `js/ui/blueprintView.js`: the plan, the survey and the ledger
- `js/ui/hud.js`, `js/ui/arrivalCard.js`, `js/ui/guidance.js`, `js/ui/examinationView.js`, `js/ui/briefingView.js`: interface
- `js/engine/`: renderer (with bloom and colour grade on High quality), first-person controls, collision, interaction,
  lighting, procedural textures, asset loading with fallbacks
- `js/characters.js`: painted standee characters; `js/portraits.js`, `js/photo.js`: canvas portraits and story photographs
- `js/audio.js`, `js/audioLogic.js`: synthesised sound, captions and the generative score
- `js/game.js`: the controller

## Character images and assets
Characters are painted in code, so the game runs with no image files. To use your own art, put transparent PNG or WebP files
in `assets/characters/`. The filenames, characters and recommended sizes are listed in **`assets/characters/MANIFEST.md`**.
Call `enableCharacterImages()` (see the manifest) to turn them on. A file that fails to load falls back to the painted figure.
Licences for everything the game loads are in **`assets/CREDITS.md`**.

## Pre-release manual checklist
Play each Level once with headphones before release.

**Opening and ending**
- [ ] The splash and home screen load within a few seconds; Continue is only offered when a save exists.
- [ ] The prologue runs under a minute, can be skipped, and drops into Level 1 with the pointer ready to capture.
- [ ] The ending film, epilogue, stats and credits play in order and return to the title or a new game.

**Atmosphere**
- [ ] Each Level looks distinct (palette, architecture, furniture) and is dim but readable at default brightness.
- [ ] Fog, flicker and lighting changes never hide doors or interactables.
- [ ] The Low graphics setting removes shadows and post-processing and stays playable; the low-FPS card never covers a panel.

**Audio balance**
- [ ] Ambient, footsteps, doors, the score and stingers sit together without clipping at full volume.
- [ ] Captions appear for tells and story sounds. Mute (M) silences everything and the setting persists.
- [ ] The score changes mood on reveals and during the patrol without abrupt restarts.

**Map**
- [ ] Hatched areas on the plan match the unmarked rooms, and the Ledger totals match.
- [ ] The survey shows only visited rooms; the fade slider and [ ] work; marks persist after reload.

**Deduction and pursuit**
- [ ] The briefing appears once per Level, closes on Enter, and B brings it back.
- [ ] Each tell can be checked in every unmarked room, and the Case page updates.
- [ ] A wrong claim shows a strike; three strikes play the lockdown and return to the start.
- [ ] The patrol is visible before it can count you, being counted costs a hint or the floor start, and it never traps you.

**Typography**
- [ ] Prompts, documents and Blueprint labels are legible at 1280x720 and on a small laptop screen.
- [ ] No text overflows its panel or overlaps the crosshair.

**Stability**
- [ ] The console shows no missing-asset or broken-link errors on load with no character images present.
- [ ] `npm test`, `npm run test:unit` and `npm run smoke` pass, and `npm run report` shows every transition as PASS.
