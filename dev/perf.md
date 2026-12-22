# Measurements

Rule from `CLAUDE.md`: **measure first, then change.** Every optimisation enters before and after here; what
brings no measurable gain is not built. Measuring happens with `dev/measure.py` against the sample home
(`tests/support/world_demo.py`) – no real devices, no internet.

```
python dev/measure.py backend  [path]     # on the Pi
python dev/measure.py frontend [path]     # under Windows (Playwright)
```

The comparison state is a second checkout of the version before (`git worktree add <folder> v0.19.3`) whose path
is passed as the last argument. That way before and after run on the same machine with the same measuring code.

## Backend (Raspberry Pi, Python 3.13)

Both columns measured on 18.11.2026 one after the other on the same Pi (40 calls per route: median and 95th percentile).

| Measurement | 0.19.3 | 0.20.0 | Goal |
|---|---|---|---|
| Response time `GET /api/overview` | 9.1 ms (95 %: 11.1 ms) | 9.5 ms (95 %: 10.2 ms) | not worse |
| Response time `GET /api/devices` | 5.9 ms (95 %: 6.5 ms) | 6.3 ms (95 %: 7.1 ms) | not worse |
| Response time `GET /api/rooms` | 4.5 ms (95 %: 5.1 ms) | 4.6 ms (95 %: 5.3 ms) | not worse |
| Response time `GET /api/power` | 4.6 ms (95 %: 5.4 ms) | 4.7 ms (95 %: 5.5 ms) | not worse |
| Device queries per minute and plugin | 40 | 40 | at most one at a time per plugin |
| CPU time in operation (one page open, one flow, one dynamic scene) | 0.4 % of a core | 0.4 % of a core | not worse |

**Reading:** the backend was never the bottleneck. The deviations are within the scatter of the measurement; `/api/devices`
now carries the list `caps` (capabilities) per device, that costs about 0.4 ms.

**What was therefore not built:** a common, cached device state for all callers. 40
queries per minute cost 0.4 % of a core; a cache would have gained nothing measurable but created a new
source of stale states. Only the bug behind it is fixed: whoever needs it fresher
now passes their `max_age` per query instead of setting it as an attribute on the plugin (where simultaneous
callers overwrote each other); simultaneous callers share one query per plugin.

## Frontend

Measured with `dev/measure.py frontend` in Chromium (Playwright) against the sample home: rain with a fresh wind, one
window open, heat map on – so with everything that makes the interface expensive. Two devices: a desktop (1366 × 900) and
a tablet (1024 × 768, double pixel density) with a processor throttled four times as a stand-in for an old device.
Both columns per device measured on 18.11.2026 one after the other on the same machine.

"CPU time" is the time the main thread of the browser is busy (1000 ms per second = fully loaded, nothing is left for
operation). "Stutters" are frames that come later than after 25 ms (60 frames per second would be 16.7 ms).

### Desktop

| Measurement | 0.19.3 | 0.20.0 | Goal |
|---|---|---|---|
| Panning the floor plan in full screen | 69.8 ms per step · 161 stutters | 4.0 ms per step · 4 stutters | below 20 ms per step |
| Zooming the floor plan in full screen (mouse wheel) | 216.9 ms per step · 251 stutters | 11.0 ms per step · 8 stutters | below 20 ms per step |
| Panning the floor plan on the home page (zoomed in) | 11.8 ms per step · 5 stutters | 2.2 ms per step · 0 stutters | not worse |
| Home page idle with weather effects | 156 ms CPU time per second | 131 ms CPU time per second | not worse |
| 20 live messages in 4 s (a lamp switches) | 796 ms (idle of the same duration: 606 ms) | 717 ms (idle: 518 ms) | not worse |
| Rebuilding the home page (1.5 s afterwards) | 322 ms (idle: 233 ms) | 297 ms (idle: 196 ms) | not worse |

### Tablet with a throttled processor (old device)

| Measurement | 0.19.3 | 0.20.0 | Goal |
|---|---|---|---|
| Panning the floor plan in full screen | 261.4 ms per step · 269 stutters | 8.1 ms per step · 0 stutters | below 20 ms per step |
| Zooming the floor plan in full screen (mouse wheel) | 340.3 ms per step · 123 stutters | 12.6 ms per step · 0 stutters | below 20 ms per step |
| Panning the floor plan on the home page (zoomed in) | 110.2 ms per step · 274 stutters | 8.7 ms per step · 0 stutters | below 20 ms per step |
| Home page idle with weather effects, right after loading | 967 ms per second · 101 stutters in 4 s | 554 ms per second · 22 stutters in 4 s | – |
| … ten seconds later (settled) | 970 ms per second · 100 stutters in 4 s | 332 ms per second · 2 stutters in 4 s | below 500 ms per second |
| 20 live messages in 4 s (a lamp switches) | 3842 ms (idle: 3888 ms) · 73 stutters | 2160 ms (idle: 1279 ms) · 22 stutters | not worse |
| Rebuilding the home page (1.5 s afterwards) | 2002 ms (idle: 1455 ms) | 887 ms (idle: 499 ms) | not worse |

**Reading:** in 0.19.3 a slow device was already fully loaded when idle (970 of 1000 ms) – every operation had to
wait. Now two thirds of the time stay free there, and gestures on the floor plan cost a thirtieth.

### Re-measurement at the end of the step

Measured once more on 18.11.2026 after the last work packages (blocks of the home page, descriptions, documentation) –
the shipped state 0.20.0. All values are at or slightly below those of the tables above; the differences
are scatter of the measurement.

| Measurement | Desktop | Tablet, throttled |
|---|---|---|
| Panning the floor plan in full screen | 3.4 ms per step · 3 stutters | 7.8 ms per step · 0 stutters |
| Zooming the floor plan in full screen (mouse wheel) | 10.0 ms per step · 8 stutters | 11.7 ms per step · 0 stutters |
| Panning the floor plan on the home page (zoomed in) | 2.0 ms per step · 0 stutters | 7.6 ms per step · 0 stutters |
| Home page idle with weather effects | 123 ms per second | 505 ms per second, settled 298 ms |
| 20 live messages in 4 s | 640 ms (idle: 468 ms) | 2023 ms (idle: 1238 ms) |
| Rebuilding the home page (1.5 s afterwards) | 263 ms (idle: 182 ms) | 763 ms (idle: 448 ms) |

Backend on the same day: `GET /api/overview` 9.5 ms, `/api/devices` 6.4 ms, `/api/rooms` 4.6 ms, `/api/power` 4.9 ms,
40 device queries per minute and plugin, 0.4 % of a core – unchanged.

### Where the time went – and what was done about it

Every measure rests on an experiment in which one part was switched off and measured again (panning in full screen on the
desktop, CPU time per step):

| Experiment | per step | Conclusion |
|---|---|---|
| as in 0.19.3 | 69.7 ms | – |
| without the weather canvas | 57.4 ms | the weather picture costs about 10 ms |
| without SVG blur (shadows, device glow) | 11.1 ms | the filters cost about 58 ms – the main share |
| without both | 1.4 ms | the own JavaScript is not the problem |
| new camera, but with the cold-air pulse (SMIL animation) | 30.4 ms | the animation makes everything repaint 60 times per second |
| new camera, pulse paused | 1.5 ms | – |

1. **Gestures without repainting** (`js/floorplan_camera.js`): during panning and zooming the already painted picture is only
   moved by CSS transform; the `viewBox` and with it the repaint follow once at the end.
2. **Own rhythm for the cold-air pulse** (`floorplan.js`, `pulse`): 8 instead of 60 frames per second (low-power devices: 4),
   pause during gestures and with a hidden tab.
3. **Rebuild only on change** (`renderSVG`): when idle the floor plan was rebuilt completely every 1–2 seconds
   (2–3 times in 4 s) although nothing had changed – now 0 times.
4. **Weather effects regulate themselves** (`weather_fx.js`, `STEPS`): if drawing needs more than a quarter of the time
   between two frames or the frames come too late, the view takes back one step – first pixels, then
   frame rate and amount. The throttled tablet is at step 2 after three seconds (20 frames per second, single
   pixel density, 60 % of the particles); a fast device stays at step 0.
5. **Low-power level** (`HO.perf`, `html.perf-low`): no blur behind surfaces, shadows in the floor plan without SVG filters.
   Applies to browsers without flex `gap` (Safari up to 14.0), to devices that reached step 2 of the weather effects, or
   by choice under System → Diagnose.

**Limits of the measurement:** Chromium with a throttled processor is no iPad. The throttling only hits the main thread;
it does not show how fast the graphics card of an old device paints. Safari also computes SVG filters more slowly than
Chromium – the gain on the real device is likely to be larger for the gestures, but remains to be checked on the device
(`Roadmap.md`, section 3; the diagnosis page `#diag` measures the frame rate there).

### 0.28 – a pass over the frame time of the effects

The operator found the floor plan slow with every effect on. The browser can only be measured on Windows
(`dev/measure.py frontend`); this pass was made on the Pi by reading the drawing path frame by frame, and only
changes without a visible difference were made. The measurement now prints what one frame of the effects costs in the
script (`stats.drawMs`, of it the inside layer `stats.indoorMs`) – the next measurement on Windows fills in the numbers
(before: `git worktree add` with `v0.27.5`, after: this state).

| Change | Why it costs less |
|---|---|
| sound waves alone at `SOUND_FPS` 20 instead of the fast pace (30) | a playing speaker drove the whole weather image at 30 frames/s; the rings are slow – a third fewer frames while only they move |
| colour tokens read only when the root element changed | `update()` ran `getComputedStyle` (a forced style computation) with every live message and every redraw of the plan |
| all door thresholds in one clip | the light of every window (and lamp) was laid in once per door |
| middle of the building once per outline | before from all corners of all rooms in every frame |
| halo of a lamp as a ready image | six wide strokes per lamp and frame while rain or wind animate |
| light of a lamp needs no frame | static lamp light is a still image; frames only while a change eases or a light effect runs (calm pace) |

### 0.30 – fewer frames that change nothing

The operator found the view "sehr laggy". As with 0.28 this pass was made on the Pi by reading the drawing path;
the numbers come with the next `dev/measure.py frontend` run on Windows (before: `git worktree add` with `v0.29.2`,
after: this state – look at `stats.drawMs`/`indoorMs`, the frame rate while panning and the CPU share of an idle
open home page).

| Change | Why it costs less |
|---|---|
| `follow()` draws at the pace of the step, not per pointer move | during a pan the full drawing (weather + inside layer) ran at pointer rate, 60–120 per second – twice to four times the frames anyone can see at the 30 frames/s cap |
| a calm single image repaints only on a change (`sigOf`) | the home page reports fresh devices every few seconds; `update()` redrew the whole canvas each time, even when the picture was identical – now a signature of everything the image shows decides |
| hidden or out of sight: no painting at all in `update()` | the observers (visibility, intersection) kick one repaint when the canvas comes back |
| stars no longer animate the sky | a clear night only runs while something mirrors them (puddles, hoarfrost) – see "stars only in reflections" (0.30) |

### 0.30.3 – controls that answer at once, gestures without a pause, pace by cost

The first pass since 0.20 that was measured in the browser before and after (27.11.2026, same machine, `v0.30.2` as a
second checkout). Two things were learned about measuring itself:

- **The browser of the tests paints without a graphics card.** There the script is the smaller part of a frame; most is
  bringing the canvas to the screen. `dev/measure.py frontend-gpu` (new) runs with the graphics card – what a current
  phone, tablet or PC sees. Both are given below; the software numbers are the pessimistic stand-in for weak devices.
- **Time in the script is not the cost of a frame.** Canvas calls are only recorded; the work shows where the image is
  needed. The self-regulation of the effects therefore measures the time until the frame is on the screen (since 0.30.3).

Evening scene of the demo home (scene "Polarlicht", three more lamps, a speaker playing, rain at night; measured with a
script of its own, the steps are now part of `dev/measure.py`):

| Measurement | 0.30.2 | 0.30.3 |
|---|---|---|
| Brightness slider in the lamp dialog, dragged (GPU) | 347 ms CPU time per second, of it layout 158 | 41 ms, layout 4 |
| Colour wheel dragged, plan out of view (GPU) | 207 ms per second | 150–175 ms |
| Lamp switch on a room tile, click until painted (software) | 45–69 ms | 25–35 ms |
| Idle, rain at night with lamps and sound (GPU) | 60 ms per second at 30 frames/s | 74–81 ms at 60 frames/s |
| … the same (software) | 330 ms per second at 30 frames/s | 273–293 ms at 30 frames/s |
| Idle, clear night with lamps and sound (software) | 191 ms per second at 20 frames/s | 171 ms at 20 frames/s |
| One frame of the effects in the script, rain at night (software) | 4.7 ms | 2.0–2.2 ms |
| … clear night (software) | 2.4 ms | 0.35–0.4 ms |

`dev/measure.py` against the test home (rain, wind, heat map), desktop · tablet with a CPU throttled four times:

| Measurement | 0.30.2 GPU | 0.30.3 GPU | 0.30.2 software | 0.30.3 software |
|---|---|---|---|---|
| Home page idle, settled | 39 · 143 ms/s at 30 frames/s | 51 · 144 ms/s at 60 · 30 frames/s | 417 · 721 ms/s | 425 · 649 ms/s |
| Lamp switch: click until painted | 29 · 49 ms | 23 · 29 ms | 26 · 93 ms | 29 · 65 ms |
| 20 live messages | 345 · 1485 ms (0 · 21 stutters) | 338 · 1165 ms (0 · 4 stutters) | 1873 · 3536 ms | 1961 · 4089 ms |
| Pan in full screen, per step | 1.6 · 8.3 ms | 2.3 · 8.1 ms | 8.8 · 20.1 ms (16 · 13 stutters) | 18.9 · 29.2 ms (23 · 28 stutters) |
| Zoom in full screen, per step | 2.6 · 11.3 ms | 4.3 · 11.9 ms | 13.7 · 20.0 ms (9 · 4 stutters) | 30.6 · 40.5 ms (56 · 19 stutters) |

**Reading, without gloss:** with a graphics card everything is as cheap as before or cheaper, at twice the frames of
the effects, and the controls answer faster – most on a slow processor. Without one the picture is mixed: the controls
gained, idle is about the same, and **panning and zooming cost more than in 0.30.2**. The reason is the wish behind this
pass: 0.30.2 was cheap there because it froze the effects during a gesture on such devices (11 frames of the effects
in a pan – now the animation keeps running) and drew the new section afterwards. The software rows for pan and zoom
were measured before the last change (the pace of a gesture starts from the measured cost at rest, `GESTURE_GUESS`);
the operator stopped the measuring to try it on the real devices, so that last state is **not measured**. If a real
weak device stutters while panning, the levers are `GESTURE_SHARE` and `GESTURE_MIN` in `weather_fx.js`.

| Change | What it does |
|---|---|
| room tiles replaced one by one (`patchRooms`) | one lamp no longer rewrites every room and makes the tile grid measure and distribute all tiles |
| floor plan before the blocks, sizes kept (`frameOf`, `placeOf`, `stale`) | no layout of the page forced in the middle of an update |
| blocks below a dialog at most every 200 ms during a drag (`scheduleDrag`) | the browser no longer layers and paints the whole page per pointer move |
| glow of the room heads without `filter: blur` | no large blurred area per change and while scrolling |
| first group of margin layers straight onto the main image (`direct`, `under`) | one canvas less filled, copied and cleared per frame |
| whole cost of a frame measured (`probe`), fast pace only when proven cheap | 60 frames/s where it costs little, nothing more where it does not |
| gestures: the image is held on the plan by a transform between frames (`track`), pace by cost | the effects never pause, never lag behind the plan and are not drawn afterwards |
| `LAMP_EASE` 0.45 → 0.12 at the quick pace | the plan follows the colour wheel at once |

## Helper program of the Matter plugin (0.21)

Measured on 19.11.2026 on the development Pi (Raspberry Pi 5, 8 GB) with Node 24.22.3 and the bundled
`bridge/dist/bridge.mjs` (5.6 MiB, `matter.js` 0.18.0), locked in with `--permission`. Measured was the process itself
(`/proc/<pid>/status`, `/proc/<pid>/stat`) – without ComfyOS, with 30 shared lamps, bridge and controller online,
no controller paired. `dev/measure.py` has no run of its own for this yet.

| | Value |
|---|---|
| Memory after loading `matter.js` | 204 MiB |
| Memory with 30 endpoints, bridge and controller online | 221 MiB |
| Start until "online" | 2.8 s (3.8 s CPU time) |
| Idle | 0.10 s CPU time in 60 s = 0.17 % of a core |
| 200 value changes on endpoints | 0.09 s CPU time |

**Assessment:** the CPU time is negligible. The memory is not – about 220 MiB are noticeable on a Pi
with 1 GB. It arises almost entirely when loading the bundle (204 of 221 MiB), not through devices. Not yet
tried: a smaller V8 heap (`--max-old-space-size`), `--jitless`, a bundle without the unused clusters. Measure
first, then change – and only when it bothers on a small Pi.

**Still open:** measurement with a paired Echo (subscriptions, sessions) and the additional load in the core through the running
live reconciliation: as long as the Matter plugin listens (`context.on_change`), `core.live_loop` reconciles the device state every
3 s – as before only with an open page.

## 0.31.2 – level "Voll" paced by cost

Report of the operator after 0.31.1: the view "Grundriss" is "super laggy" when dragging and zooming. Measured on
Windows with Chromium (Playwright), phone size 390 × 760 at device pixel ratio 3, processor throttled 6×, demo world
with rain at night and lamp light; frames of the page per second (requestAnimationFrame) over 3 s, at rest and while
pinching with two fingers:

| | level | at rest | pinching |
|---|---|---|---|
| view "Grundriss", 0.31.1 | Voll | 26 | 26 |
| full screen, 0.31.1 | Voll | 34 | 38 |
| view "Grundriss", 0.31.1 | Automatisch | 49 | 51 |
| full screen, 0.31.1 | Automatisch | 61 | 60 |
| view "Grundriss", 0.31.2 | Voll | 48 | 48 |
| full screen, 0.31.2 | Voll | 57 | 61 |

Cause: since 0.31.0 "Voll" drew the weather with every frame of the screen and switched the governor off
(`intervalNow` 0, no `govern`) – on a large canvas the weather took the time of the plan. Fix: the cost sets the
pace (`FULL_SHARE` at rest, the gesture rules of every tier while moving); quality still never steps back.

Looked for and not found: a cost of the view "Grundriss" itself. With single suspects switched off (turned plan,
`backdrop-filter`, the glow of the stage, capsule and line of text) and with live data arriving five times a second
it measures like the full screen (47–60 frames/s in every variant, no rebuild of the SVG). What a phone's graphics
chip makes of it is not measured here.

## 0.32.0 – weather image with overscan

The canvas of the weather effects is larger than the frame under the camera (`dev/docs/floorplan.md`, "Since 0.32"):
1352 × 1000 px frame → 1712 × 1360 px canvas (+72 % pixels). Measured on Windows in a visible Chromium with the
graphics card (not headless), demo world, all lamps on, level "Voll", view "Home" at 1600 × 1000, five zoom levels,
2.5 s at rest and 2 s dragging each:

| weather | frames/s at rest | frames/s dragging | frames over 25 ms | weather frame at rest | weather frame in a gesture |
|---|---|---|---|---|---|
| storm by day | 60 | 60 | 0 | 0.5–0.9 ms | 0.9–1.4 ms |
| rain at night | 60 | 60 | 0 | 0.3–0.8 ms | 0.7–1.1 ms |

The same as before the change (59–60 frames/s): in the demo world the larger canvas costs nothing that shows. Not
measured: a home with many lamps and effects, where the operator reports stutter on the desktop – the demo world is
too cheap to reproduce it (a weather frame takes under 1 ms there). The gain of the overscan is the missing empty edge,
not time.

## 0.32.3 – Firefox: the effects off the software path

Report of the operator: the floor plan stutters, but only on the Windows PC – in Firefox. Measured on a running
installation with a real home (frost, snow, a little sun, lamps on), level "Voll", window 2560 × 1295 at 150 % scaling,
canvas of the effects 4440 × 2543 px (11 megapixels, with overscan), graphics card present. Chrome 158 through
Playwright, Firefox 161 remote-controlled through WebDriver BiDi with an empty profile; frame gaps from
`requestAnimationFrame`, cost of a frame from `HO.weatherFx.stats.drawMs`, single calls timed by wrapping
`CanvasRenderingContext2D.prototype`.

| | Chrome before | Firefox before | Firefox after | Chrome after |
|---|---|---|---|---|
| weather frame in the script | 1.1 ms | 457 ms | 0.8 ms | 0.7 ms |
| frames/s at rest | 60 | 2 | 60 | 60 |
| main thread at rest | 10 % | busy | – | 4 % |
| dragging: median frame gap | 16.7 ms | 100–400 ms | 16.7 ms | 16.7 ms |

Chrome draws every 2D call on the graphics card. Firefox does so for most, and leaves that path for a few – found by
skipping one kind of call at a time and confirmed in isolation on a canvas of the same size:

| what the effects did | cost in Firefox | now |
|---|---|---|
| `stroke()` with `destination-out` (margin around the house, walls and symbols of the inside layer, shadow shafts) | 460 ms per frame: drawn in software, the whole canvas fetched from the graphics card | the same shapes filled (`thick`); plan symbols as a small image (`cutout`) |
| mirror of the sky on the hoarfrost: a scratch image per patch, three large steps each, 42 patches | 170–200 ms per frame | one layer for all patches, one mask (`glaze`, `glazeMask`) |
| `createRadialGradient` per glow with values that change from frame to frame, 42 per frame | 67 ms per frame (unchanged gradients cost nothing: Firefox keeps them) | a scaled image per colour (`disc`) |
| nine large paths filled with `destination-out` per frame (house with margin, shafts) | frames came half as often | stencils, drawn once per position of the plan, moved along in a gesture (`stencil`, `takeAway`) |

A `fill()` with `destination-out`, linear gradients, clips, patterns and `lighter` are fast in Firefox.

**Still open:** the SVG of the plan itself. While zooming and while dragging a zoomed-in plan Firefox shows about 30
frames/s – also with the canvas of the effects hidden, and less so without the SVG blur filters. During a gesture the
weather therefore still steps back (the beat of the screen is late, `moveFps`). Not measured: Firefox on a small
screen, Safari on a real device (the UI tests in WebKit are green), a home with a speaker playing.

Guard: `ui/ui_home` reports a punching stroke or a radial gradient on the large images.

## 0.33.2 – Firefox: clips, long strokes, pixels, images per view

Report of the operator: in Firefox on the desktop the sound waves and the animations still stutter, in the full
screen and in the view "Home". Measured with the installed Firefox (WebDriver BiDi, empty profile) against the demo
home of a local test server (evening: nine lamps on, a speaker playing), window 2560 × 1295 at 150 %, tier
"Automatisch". Frame gaps from `requestAnimationFrame`, frames of the effects from `stats.frames`, single calls by
wrapping `CanvasRenderingContext2D.prototype` (skipping one kind at a time, timing each call with its line).

| rain at night, view "Home" | 0.33.1 | 0.33.2 |
|---|---|---|
| frames of the screen per second | 46–55, uneven (16/33 ms) | 60 |
| frames of the effects per second | 28–47 | 60 |
| frame of the effects in the script | 1.1 ms | 1.0 ms |
| canvas of the effects | 11.6–20.6 megapixels | 7 |
| storm at night, frame in the script | 16–25 ms, stepped back to step 2–3 | 1.0–1.5 ms, step 0 |

The script was never the cost – what the browser does after it was. Four causes, each confirmed by taking it out:

| cause | found how | now |
|---|---|---|
| `clip()` per lamp and frame (0.33.0: every lamp's light was cut to what it sees). Firefox prepares a clip that is not a rectangle for the whole canvas. | without that one clip: 60 instead of 45 frames/s at 7 megapixels, every frame drawn | the edge is part of the light image (`castField`, `castRes`, `CAST_LINE`); two clips for all lamps (rooms, outside) |
| a stroke of several hundred pieces (wind lines of a storm as one path per brightness; rain) – drawn in software, the canvas fetched from the graphics card: every `drawImage` from or onto it then took 0.5–8 ms | batches of 150 pieces: 0.85 ms per frame; 400: 16–24 ms | `LINE_BATCH` 100, `ARC_BATCH` 40 |
| pixels of the canvas (0.33.1 made it up to 1.75 × 1.75 the frame) | 60 frames/s of the screen up to about 8 megapixels at 30 frames of the effects, 51–55 with 11, 17–30 with 20 | `PIXELS` 7e6, the overscan keeps within it |
| a few dozen small canvases per view; after about seven page changes in a row everything was drawn in software for some seconds, and the self-regulation stepped back for good | 28 page changes in three minutes: before, collapses from the seventh on and step 2–3 to the end; after, one moment of 20 frames/s, back at 60 within half a minute, step 0 throughout | `shared` (images per colour for all views), `destroy` frees the canvases at once; `WARM_FRAMES`, `FAST_STRIKES`, `FAST_RETRY`, a step is tried again |

Each of these alone – a clip, a stroked circle, `lighter`, `destination-in/out`, a large scaled image – runs at 60
frames/s on an empty canvas of 7 megapixels: it is the number per frame and the length of a path that count.

**Still open:** a real home (more lamps, other plan) was not measured; the remaining single stall after many page
changes; puddle waves still clip once per wave (about 30 per frame in rain – measured: no loss at 7 megapixels).

Guard: `ui/ui_home` also reports a stroke of more than 160 pieces on the large images.

## 0.39 – the way of a command and of a page change (counted, not timed)

Reports of the operator: switching is slow at times, pages build several times on the phone. These are numbers of
requests read from the code and checked by the mock tests – **no times were measured**: the cost sits in the round
trips to a real Home Base and in the mobile network, which the sample home does not have. A timing on the real home
(tap to answer of `POST …/command` in the browser's network panel) is still open.

| Path | Before | After |
|---|---|---|
| one command, page open (`POST /api/devices/{id}/command`) | device query at every running plugin, then the command | the command alone (`core.device_for_command`) |
| the same at the Home Base | 3 reads (`things`, `items`, `devices`) + 1 write, the list dropped afterwards – so every command paid again, and so did the next live round | 1 write |
| a plugin that does not answer | every command to any device waited for it (up to 20 s) | only its own devices wait |
| `/api/overview` with a hub | devices, then the room list | both at the same time |
| start of the app after sign-in | 4 requests one after the other before the first page | 3 at the same time |
| first visit of the home page | page and floor plan built twice | once |
| visit of the heating page | written up to 3 times, a new chart each time | once, again only if something changed |
| overview requests under way at once (page change + timer + sync + "reload") | any number, the last answer won | one, plus one after it |

Guards: `core/test_devices` 7, `qivicon/tests/test_qivicon_plugin` (session).

## 0.45.0 – Firefox: "Spatial" off the software path

0.44.0 against 0.45.0 in the installed Firefox 161 (WebDriver BiDi, empty profile), demo home at night with eleven
lamps on, window 1281 × 955 at 150 %, short rounds in turn, other programs running. Frame gap median / 95 % / worst and
median time in the script per frame:

| | 0.44.0 | 0.45.0 |
|---|---|---|
| Spatial at rest | 167 / 233 / 233 ms, script 165 ms | 17 / 33 / 67 ms, script 4.9 ms |
| Spatial turning | 150 / 217 / 250 ms, script 147 ms | 17 / 33 / 50 ms, script 4.8 ms |
| Spatial zooming | 250 / 367 / 783 ms, script 245 ms | 17 / 33 / 54 ms, script 4.9 ms |
| Spatial in rain, at rest | 67 / 117 / 117 ms, script 4.6 ms | 33 / 50 / 50 ms, script 5.4 ms |
| 2D plan with heat map, panning | 17 / 33 / 50 ms, script 0.2 ms | 17 / 33 / 67 ms, script 0.2 ms |
| editor, dragging a device | 17 / 50 / 83 ms, script 12.6 ms | 17 / 33 / 67 ms, script 8.5 ms |

Three causes: the dashed outlines of the other floors were strokes of hundreds of pieces (`dashed`, 80 at a time);
every light, wall and halo was filled with a canvas gradient (now small images: `gradOf`, `rampFill`, `halo`) – with
them Firefox often gave the whole canvas up to software; and the pulsing heat map was a pattern of a canvas on the
graphics card, read back at 30 ms a time. Small images that are only copied from get `willReadFrequently`.

**Still open:** Spatial in rain stays at about 30 frames/s; an old iPad was not measured.
