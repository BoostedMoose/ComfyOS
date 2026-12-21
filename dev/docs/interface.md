# Interface

Area documentation of ComfyOS – part of the guide `CLAUDE.md` (which says when to read this file).
This file says how the area is built and what to watch out for when changing it; version notes ("since 0.x") name
when something was added.

## Since 0.42.0 – "Spatial": things, lamps by their form, weather, satellites across floors, a riser per hub

- **Things** (`js/spatial_things.js`, `HO.spatialThings = { collect, refresh, note, painter, readHTML, SHAPES }`; wish
  of the operator: furniture, Objekte and pinned boards stand in the scene as bodies). `buildThings(M)` (after
  `buildNodes`) fills `M.things` for **all** floors: every load with x/y (its plan symbol, or as a bubble a small body
  of its kind, `BUBBLE`; an unknown kind counts as a lamp, as in `floorplan.js` and `floorplan_store._load`) and every
  device shown as a plan symbol – except lamps (drawn by their form, below), hubs, devices without a row and devices
  docked at a window, door or radiator. An entry is `{id ('thing:<load id>' | 'thing:dev:<device id>'), source, floor,
  level, zb, x, y, top, key, kind, name, device, board, note, prims}`; load ids are unique across floors, so the ids
  do not collide. `SHAPES` holds a schematic body for each of the 32 plan symbols, in the 48-unit box of the drawing
  with heights in cells (wall = 3) – **every new plan symbol needs an entry there, or it stays invisible in Spatial**
  (no test enforces it yet). Laid out like `symbolBox` (`size`, the smart stretch `axisMap` of
  `floorplan_symbols.stretchedParts`, `rot`; a stretched disc becomes an ellipse). The prims are sorted bottom first
  once in `make()`. `painter({ctx, P, ink, low})` → `draw(things, o)` / `pick(…)`: far things first, only the sides
  facing the eye filled, tokens only, the economical tier without side fills, nothing moves. `draw()` calls
  `drawThings` right after `drawWalls()`; `drawStorey` draws the things of the other floors low (`h / H`) and faint,
  without marks. **Marks** (state of a load on a device: filled `--ok` dot with "NN W" from 1 W, a ring when off, a
  dashed muted ring without contact; the note of a board) stand 0.45 above the top, capped at `MARK_MAX` 3.1 –
  below half of `STOREY`, because `P()` takes the storey from `round(z / STOREY)` and a mark over a ceiling lamp would
  otherwise count as the floor above. **The note** of a board (`note(t)` → `{id, name, icon, open, news, items}` from
  `HO.memos.openOf`/`labelOf`; "9+" above nine; filled `--accent-fill`/`--on-accent` while something is new) is
  tested first in `pick` (22 px radius, a 44 px target); bodies come after the nodes and only for things with a note
  or a device row – plain furniture and device symbols cannot be tapped, a tap passes through to the room or the
  device. The selection is `{type: 'thing'}` (`selThing`), its readout `readHTML` (device line with its switch, open
  entries – a private one only by `labelOf` –, "Board öffnen"); entries and the button carry `data-memo-open`, which
  `memos.js` opens at document level. No route: the link is `loads[].board`, and a pinboard change reaches the scene
  through `HO.memos.onChange` → `schedulePartial` → `update` → `rebuild` → `refresh`.
- **Lamps by their form** (`lgFixture`, `LG_FORM`, `fixOf`; wish of the operator: a lamp looks as it is defined in the
  plan). The plan symbol picks the form: `ceiling-lamp` a flat disc, `floor-lamp` foot, curved pole and shade,
  `light-bar` a line of light with the symbol's length, direction and stretch (its colours as a gradient along it, a
  soft glow line above the economical tier), `spot-2`/`spot-3` the rail with a disc per head (heads keep their place
  when stretched, as in `floorplan_symbols.js`); no symbol or another one is a pendant (`bulb`). Bars and pendants
  always hang on a cord, ceiling lights and spots once lowered. Heights in metres: `LG_ROOM_M` 2.4 = the wall height
  `H`, standards `LG_STD` (pendant 2.00 – the former `HEIGHT.light` –, ceiling and spots 2.34, bar 2.00, floor lamp
  1.55), shown from `LG_MIN_M` 0.1 up to the ceiling (a stored value above 2.4 m sits at the ceiling); `lgFit(n, q)`
  sets `n.lg`, `n.lgAt`, `n.z`. **Light by form:** a bar casts from 3–7 points along it (an elongated pool), each spot
  its own small pool with a cone to the floor (`lgCone`, outline `lgHull`) and halo, the other forms the middle plus a
  ring of four; the pool grows with the height (`0.5 + 0.6·z/H`, so a pendant at its standard looks as before). Lit
  walls fade with the distance from the lamp's nearest point, the air layers sit at its height. Other floors:
  `lgStorey`/`lgSpots` (bars as lines, spots as dots on their rail, floor lamps on their pole). `gradOf(m, i, layer, c,
  at, slot)` keys its cache by colour, pool, height and centre; the `lightGeo` cache no longer depends on the height
  (a new height only rebuilds the fades) and is reset with a new model; `feedLights` clears `geoKey` when a glow gets a
  new node (a rebuilt model starts `M.cast.rev` at 1 again). The floor lamp is no ceiling device for routing
  (`L.ceil` false): its line drops straight from the lamp to the floor. Lamps in a group or at a window keep their
  dot/diamond and cast like a pendant.
- **"Lampen ausrichten"** (`lgBox`, `lgSync`, `lgHTML`, `lgNote`, `lgTap`, `lgKey`, `lgDone`; `.sp-lg*`; wish of the
  operator: set the height of a lamp in the scene). A round glass button bottom left (`data-sp-lg="toggle"`,
  `aria-pressed`), only while the floor shown has lamps of its own. In the mode (`.sp-lg-on`): dashed rings on the
  lamps, the chosen one solid with a floor-to-ceiling guide; a tap or the `select` chooses; − / + and the slider in
  5 cm steps; mouse and pen drag the chosen lamp (snaps to its standard within 3 cm), a finger only chooses (dragging
  still turns the scene). `lgSync` changes value, slider, note and "Zurücksetzen" (`.hidden` at the standard) **in
  place** and draws the panel anew only when the mode, the lamps (ids, names) or the chosen lamp change – a redraw
  would take the native slider from under the finger. "Fertig" (`lgDone`) reads the plan fresh (`GET
  /api/floorplan`), writes the heights on their floor, `PUT /api/floorplan`, takes the result over
  (`HO.state.overview.floorplan` too); while it runs (`lgBusy`) nothing changes and "Abbrechen"/Escape do nothing; a
  failure keeps mode and values ("Höhen nicht gespeichert: …"). "Abbrechen"/Escape put the heights back. Pulling the
  floors apart saves once and ends the mode; a model rebuilt during the mode gets the pending heights back; leaving
  the page drops them. In the mode the camera does not drift and room names, satellites and readout step back (on a
  phone the floor switch too). Stored as `devices[id].height` (`floorplan.md`). Not done: the button on the ring of
  the day (the operator asked for it there as well); the ± and slider grid cannot hit a standard off the 5 cm grid
  (2.34 m) – "Zurücksetzen" or the mouse snap can.
- **Weather in space** (`js/spatial_weather.js`, `HO.spatialWeather.mount(host)` → `active, stale, ground, back,
  inside, front, destroy`; `HO.spatialWeather.stats` counts the last frame; wish of the operator: the weather of the
  plan in the scene). `wxProj` projects like `P` (storeys at `level × (STOREY + SPREAD·boom)`). Four passes in
  `draw()`: `wx.ground(now)` before the ring, `wx.back()` after `drawGhosts(-1)`, `wx.inside(fresh)` after
  `drawLights`, `wx.front()` after `drawGhosts(1)`; front and back split at the middle of the home, a particle over a
  roof always counts as in front. Precipitation from typed-array pools per tier (`WX_MAX`, the economical tier about a
  third), stopped and faded within `WX_ROOF` above a grid of roofs (`roofAt`) – no weather inside, none below ground.
  Clouds about 9 units above the highest roof with shadows by day, fog as depth haze twice (strong behind, faint in
  front) plus banks (not economical), thunder (a double flash every 8–25 s, a bolt in about 45 %), ground (daylight,
  dusk, moonlight, a wet veil in `--fx-rain`, puddles with stars on a clear night, lying snow, hoarfrost thinning with
  `frost_level`), the home's shadow by the sun (needs "Schatten"), sun and moon at their bearing on a dome beyond the
  ring, patches through the windows of the outer walls at the view's glass heights 0.9–2.2 (a shutter shortens them),
  heat lines. **Shadows are a pure-black veil** (`SHADE`, like `.fp-shadow`, about `SHADOW_DAY`): `--fx-cloud` is
  `--bg`, the ground of the view itself, and would not show. One rule set for both views: `HO.weatherFx.sky` (`fogFor`,
  `veilFor`, `frostFor`, `gustFor`, `windFor` and the tuning figures) and `HO.weatherFx.sprites` (the shared images);
  sun and moon from `HO.skyNow`, previews included (`fx=`, `time=`, `HO.state.fxPreview`/`fxTime`). Floors apart: the
  ground stays, particles thin one by one to 30 % (`thinned`), haze, banks and window light step back, the shadow
  goes. A new model of the same home (`geo.same`: centre and ring) keeps puddles, frost, wind lines and particles in
  place. Reduced motion: a still picture without falling particles, leaves, heat lines or lightning. Weather off or not
  licensed: the model is not even read, `drawWind` stays the hint. Geometry that depends on the sun is rebuilt only
  when it moves; images and gradients are cached – nothing is allocated per frame. Browser timings are still to be
  measured (`dev/measure.py`); a Node run with a mock canvas gave 1–3 ms of script per frame in heavy precipitation.
- **A chosen satellite leaves the scene free** (`ovBrief`, `ovToggle`, `ovOpen`, `ovHead`, `ovRaise`, `.sp-brief`;
  wish of the operator: choosing a satellite shows its effects, the list only on demand). A satellite with something
  behind it in the scene shows its lines and glowing data lines and a slim caption at the lower edge (symbol by tone,
  label, figure, "Liste", ✕ "Auswahl aufheben"; wide: bottom centre, phone: one line at the right edge, the floor
  switch and the hint step back). "Liste" opens the readout (rows, "Alle anzeigen", floors, boards) above it; it folds
  through "Liste", the chevron in its head (`.sp-fold`, in place of ✕) or, on a phone, its grip (`HO.pullToClose` on
  `.sp-read`). `ovList {id, open}` starts folded on every new tap and survives refreshes and the trip of `rgGoto`;
  `ovFor` rewrites the caption only when the satellite or its symbol changes (a counting figure never replaces a
  button under a finger). The wide-screen camera shift applies only while the readout is open (`ovShown`);
  `ovRaise` keeps every satellite 28 px above the caption's top edge, gliding with the camera's easing. Keyboard:
  choosing moves focus to "Liste", folding back to it, letting go returns it to the satellite. Rooms, devices,
  groups, hubs and things keep their full readout – there the readout is the point of the tap.
- **Satellite lines fade** (`rgTurn`, `rgLines`, `RG_IN`/`RG_OUT` from `--t-value`/`--t-move` through `rgMs`, a
  non-positive token falls back to 400/200 ms; wish of the operator: no dots running along them). The nearest target
  first, each about 45 ms later (at most 270 ms); let go, they fade out. Reduced motion: at once.
- **Satellites across floors** (`rgTargets`, `rgWhere`, `rgGoto`, `rgFarHTML`, `rgWarm`): a target on another floor
  takes its place from that floor's model if built, else straight from the plan (placement, docking, group, height by
  kind – lamps through `lgFixture`), so nothing is built mid-frame and the line does not jump. It gets that floor's
  outline stronger, a disc with a stem and a label "Name · OG". A tap on it (`rgTap`) or `data-sp-goto` in the list
  calls `rgGoto`: the floors part, point at it and open after 700 ms; `rgKeep` keeps the satellite chosen across
  `openFloor`. The list orders devices by floor; devices nowhere in the plan come last. `rgWarm` builds the other
  floors' models ahead, one per quiet moment (a plain 1.5 s timer – Safari has no idle callback and `test_compat`
  bans its name; not during a gesture or within 1.5 s of one); `destroy()` cancels it.
- **The pinboard on the ring and as a satellite** (`overview.rgMemoMarks`, `rgMemoBoards`, `rgThings`, `rgReach`,
  `rgBoardsHTML`): marks `{kind: 'memo', from, label, board}` – every open entry written today at its hour (the
  pinboard has no time of day, only a due date; the twelve written last), what is due today together at 23:30 –
  drawn as pins, only the next (or the newest past) one named; a private note only as "Private Notiz". The pinboard
  is a satellite also while a board pinned to an Objekt has something open (`boards` on the fact); its lines run to
  the things (`M.things`, any floor), the list shows each board with "N offen · N neu · Objekt (Stockwerk)",
  `data-sp-board` opens it. `rgReach` decides whether a satellite is a selection (`ids`, or boards whose things exist)
  or opens its dialog at once. No route, no polling: all from `HO.memos.data`.
- **Floors apart: a click confirms** (`rgOpenAt`; report of the operator: a click often did not open the chosen floor
  – the cause was never reproduced, the three likely ones are fixed): `floorUnder` tries the floor pointed at first
  (where floors overlap the upper one won before); a click while apart counts as a tap up to 10 px of movement (6 px
  elsewhere) with no time limit, the press time from the events' own `timeStamp` (`gesture.t`); a click the canvas
  never saw (on `.sp-hint`) opens the floor through `onClick` unless a pointer-up came within 450 ms (`rgUp`). Rule: a
  click on a floor opens it, anywhere else the floor pointed at. `drawHint` has a text for mouse and one for touch.
- **A riser per hub** (`buildSpine`, `rtFloor`, `rtValid`, `rtCands`, `rtPlace`, `rtClimb`, `rtFoot`, `drawSpine`;
  wish of the operator: every hub brings its own lines through a wall – **replaces the one shared spine of 0.41.0**):
  a hub whose devices or way to ComfyOS lie on other floors gets one riser at the wall nearest one of its sides
  (`RT_AT` 0.3, at least `RT_DOOR` 0.45 from an opening); a short feed runs from the hub straight at the wall
  (`run.feed`). Floor by floor the riser keeps its place where that floor has a wall there, else it jogs to the
  nearest wall of that floor under the ceiling of the lower floor (`'low'`) or along the floor of the upper one
  (`'up'`); a place that suits every floor wins when it is at most about two cells further. With no room outline at
  all it stands at the hub. Data: `M.spine = {runs}` (a run `{key, i, home, lv, at, jog, feed, steps, x, y, lo, hi}`),
  `M.rtRiser[hubKey]`; a hub on another floor carries `n.gate`; hub ↔ ComfyOS goes by the same riser (`M.back[id].run`,
  `how` 'flat' | 'in' | 'out' | 'by'). Signals, highlighting and lit risers go through `n.run`, `back.run` and
  `lit[run.i]`; a chosen hub always lights its own riser (`M.rtRiser[s.id]` in `drawSpine`), also one that only
  carries its devices of other floors. Lines meet a riser head-on (`rtFoot`).
- **Doors, outside, pitch** (wish of the operator: never outside, through doors centred and square, tighter bands):
  touching collinear openings are one (`rtJoin`, in `buildSolid` and `rtFloor` – plans draw doors in pieces, and
  `castSegments` left a post where they meet); exactly one grid line passes a door (`pick`), counted from 0.04 inside
  the jambs, a grid point on the opening costs at most 3; the steps in front lead only into it (`doorIn`); only lines
  that pass it are centred on its middle (`thru`, `G.shift`, `G.wide`); through a slanted wall a line turns square up
  to 0.4 before and after the opening (`rtSquare`, applied in `lay()` before rounding). Outside the outline costs
  `RT_OUTSIDE` 400, and anything within 0.8 outside counts as standing on it (`rtSnap` – a window contact just behind
  the outer wall made a loop round the home in 0.41.0). Loops are cut in `seek`, `lay()` has a safety limit. The final
  guard measures a path after lane offset and rounding by its length outside plus its wall cuts (`rtOut`,
  `rtNoWorse`): if worse, offsets shrink to half, then none, and curves fall back to corners (`rtRound`). `PITCH` is
  0.07 (0.13 before): a 0.9 door holds about 11 tracks. Building all four demo floors takes about 270 ms (227 ms in
  0.41.0). Left open: a hub inside a doorway can push that door's band aside; openings narrower than about 0.6 whose
  middle lies between grid lines keep the old rule; a device more than 0.8 outside the outline (garden) still leaves
  the home; where no route over a ceiling or floor exists between two floors, the riser falls back to a ceiling jog
  that may cross outside; a hub and ComfyOS on the same *other* floor are linked by a dot path straight across that
  floor, not by a drawn line.

## Since the audit of 20.12.2026 – core helpers

- **`HO.go`** builds `#page` as a fresh element instead of `cloneNode(false)`, so marks a page leaves on it
  (`data-plugins-bound`, `data-flow-groups-bound`) no longer carry over to the next page.
- **`HO.prompt`** returns `null` on every kind of close (cancel, X, tap beside it, Escape, pulled down) and takes the options
  `secret` (password field) and `max` (length limit, default 40).
- **`HO.readText(blob)`** reads a file through `FileReader` – the rule instead of `Blob.text()`, which Safari 13 lacks.
- **System page:** the server setup is polled through `pollSrv`/`srvTimer` (`js/settings.js`) while a job runs.

## Since 0.41.0 – "Spatial": floors pulled apart, the spine, satellites

- **Floors pulled apart** (`spatial.js`, `explode`, `pointAt`, `openFloor`, `floorUnder`): the button above the floor switch
  (`data-sp-apart`), zooming out at the limit or pinching in pulls the floors apart (`boom` 0…1, `SPREAD`); the eye steps
  back until the whole stack fits (`farS`, worked out in `fit()`), looks down flatter (`FLAT`), rests at the middle of the
  stack and leans a little towards the floor pointed at (`lift`). Wheel, dragging, arrow keys and the switch point at a
  floor; a tap, Enter or pinching out opens it: the model is built for it, the eye stays, the floors close, and what
  stands on the opened floor grows in (`fresh`: heights scale up in `P`, light, lines and devices fade in).
- **The other floors** are models of their own (`subOf(floor)` = `build()` for that floor, built when first pulled apart,
  kept until the scene is built anew; the floor left behind becomes one of them): `drawStorey` shows rooms with names,
  low walls, the light of lamps, devices and the data lines laid by the same router. A floor that is neither shown nor
  pointed at is drawn in dashes. Floors below are drawn before the floor shown, floors above after it.
- **The spine – replaced in 0.42.0 by a riser per hub** (see "Since 0.42.0"; the text below is the state of 0.41.0)
  (`buildSpine`, `drawSpine`; wish of the operator: no jump through the ceiling at the hub, not over the
  stairs, but one bundle through a wall that reads as a spine): every line that changes the floor – device to a hub of
  another floor, hub to ComfyOS on another floor – runs on its floor to ONE place at a wall, the same in every model
  (the wall point of the floor of ComfyOS nearest to ComfyOS that lies inside all floors the bundle passes), and
  upright from there. The spine is the lines themselves, no element of its own (second wish): `M.spine.runs` holds one
  upright piece per hub – whatever the floor and kind of its devices – plus one for all hubs on their way to ComfyOS
  (`~`), side by side along the wall at the pitch of a band (the first build had one per floor, hub and kind: a tangle
  around ComfyOS); the place keeps three cells away from ComfyOS. `drawSpine`
  strokes them like the lines on the floor (quiet at rest, bright while a signal travels or the device is chosen; at
  rest one storey up and down from the floor shown). A hub of another floor carries `gate`; a net to it ends at the foot of
  its piece (`net.run`, `net.end`) and the path of a device goes on up or down it. On the floor of the hub the line
  runs on from the foot of the piece to the hub as one line of its own (`feeds`, net `^`).
- **Satellites** (`st.facts` from `overview.spatialFacts`, `drawSats`, `placeSats`, `drawFactLines`): the view has no
  capsule any more; home/away and the figures flagged `bar` in `panelFacts` stand as buttons `.sp-sat` on the ring of
  the day (projected like the ring, so they turn with the scene) and circle it slowly (one turn in four minutes; still under pointer or focus, while one is chosen, with
  reduced motion; kept inside the frame). A satellite with devices (`ids`) is a selection `{type: 'fact'}`: arcs to
  the nodes, their data lines glow (`hot`), the readout lists the rows and "Alle anzeigen" calls `opts.onFact` (the
  list sheet of the capsule; since 0.42.0 the arcs fade in and out, and the readout opens only from the caption
  `.sp-brief` – see "Since 0.42.0"); one without devices calls `onFact` at once (`hub` → "Schaltzentrale"). The buttons are
  updated in place, never replaced, so a counting figure does not take a button from under a finger. A waiting
  update is a satellite too (`update`, only while `ov.update.version` is set; opens the system page), like the
  pinboard with something new.
- **The ring as time axis** (`st.marks` from `overview.spatialMarks`, `drawMarks`): sunrise and sunset carry their
  time; a weather warning of today is an arc over its hours with its name (`kind: 'warn'`); the switching points of
  the active heating plan are ticks, the next one names time and temperature (`kind: 'heat'`, read once per visit by
  `loadSpatialHeat` over the routes of the heating page – no new route). The texts step back while the floors are apart.
- **Comets** (`comet`, `drawComets`, `land`): an event – a report of a contact, motion detector, smoke detector or
  presence, a button, a starting flow (from ComfyOS) – flies in an arc to the ring, to the present time, goes out in
  a ring and leaves an ember there that fades within three hours (40 at most, kept in memory only). With reduced
  motion and on the economical tier only the ember appears.
- **Figures per floor** (`drawTags`, `placeTags`, `.sp-tags`): while the floors are apart each floor carries small
  satellites beside it – lamps on, windows open there (from the `ids` of the facts `lights` and `open` and the
  places in the plan). Not tappable: a tap opens the floor.
- **Tracks:** lines that share a straight run keep one fixed place in the band for the whole run (average rank), a door is
  a run of its own; places change only at turns.

## Since 0.40 – three views, the view "Spatial", start view, the editor as a tab

- **Three views** (`js/overview.js`): the switch shows "Spatial" (Pro), "Klassisch", "Widgets". Internally there are still
  four values of `homeView` (`'plan' | 'spatial' | 'classic' | 'widgets'`, `ho.homeView`): `'plan'` – the former view
  "Home" – is the **full screen of "Klassisch"**. "Vollbild" at the floor plan (`fpFull`) opens it, "Vollbild verlassen"
  (`cpLeave`, beside the switch; on a phone it takes the place of "Ganzen Grundriss zeigen", `.cp-fit`) leads back. The
  button "Klassisch" opens the form used last (`classicForm`, `ho.homeClassic`). Stored values from before keep their
  meaning – nothing is converted. Without a choice the page opens as before (full screen when a plan is drawn).
  The chromeless page `#plan` stays; it is reached through "Schaltzentrale → Vollbild".
- **Start view:** card "Startansicht" on System → Einstellungen (`#startCard`, chips `data-start`); `HO.home.views()`,
  `startView()`, `setStartView(id)`; stored per device in `ho.homeStart` (empty = "Zuletzt genutzt"). A start view that is
  not licensed (Spatial in Basic) falls back in `defaultView()`.
- **View "Spatial"** (`js/spatial.js`, `HO.spatial.mount(el, opts)` → `{ update, signal, fit, destroy }`; feature
  `spatial_view`, gated in the interface only – it reads nothing Basic does not get): one canvas with a projection of its
  own (yaw, elevation, zoom), model from `HO.floorplan.floorsOf/computeFaces/assign/flatten`. Rooms glow in lamp light and
  temperature; every device has a trace to its hub (`HO.hubs.of`), the hubs a backbone to ComfyOS. **Routing like a
  circuit board** (`buildRoutes`, rewritten in 0.41.0 – wish of the operator: tidy bands, one grid, never along a
  wall): the lines lie **on the floor** (`ZF`). Every hub has **one line per kind of device** and every device branches
  off the line of its kind (every device still has a path of its own for the dots – the paths of one kind lie on each
  other). **All lines lie on one grid** (`buildGrid`: points every `STEP` = 0.5 cells at whole multiples in plan
  coordinates, joined level, upright and at 45°). `M.solid` is every piece of wall without doors and passages
  (`HO.floorplan.castSegments`, shared with the light of the floor plan). A point costs more the nearer a wall is
  (`pen`: on a wall `WALL`, under 0.45 cells much, under 0.95 a little) and very much outside the home, so a line keeps
  to the middle of a room, **never follows a wall**, never leaves the home and passes a wall only through a door – or,
  as a last resort (`WALL` = 1e4), where no door leads at all. `seek` is a Dijkstra search over (point, direction): a
  turn costs (`BEND`: 45° little, 90° more, 135° much, never back), and a step other lines already use costs less (half
  for a line of the same hub), so **lines gather into bands**. A line is a tree: device by device, the nearest first,
  finds the cheapest way to what is already laid (`net.par`, `net.far`). **Lines that share a step lie side by side**,
  tightly packed around the grid line (`G.lane`, `PITCH` apart; in a door the band draws together to fit). Their order
  follows where they go (`sideOf`): of two lines that run the same way, the one that turns off to the left further on
  lies on the left, so they part without crossing; lines to the same hub keep a fixed order by kind; lines running
  against each other keep to their right. `lanePath` turns the steps into the path: where the way turns, the line turns
  where its two moved pieces meet; where its place in the band changes on a straight run it steps over at 45°. A device
  steps onto the grid along the same directions (`floorSeeds`, `doglegs`); a device on a wall or at a window counts to
  the nearest room (`faceAt` in `buildNodes`). The lines end at the rim of their hub (`RIM`), and every corner is
  rounded (`roundPath`) – never a hard edge.
  A hub on another floor counts to the room under (or above) it on the floor shown: its lines rise there. A group whose
  members hang on different hubs has one line to each of them (`M.lineOf`: the line a device's dots travel on). The model
  is built anew only when the content of the plan, the floor or the set of devices changes – not on every refresh; the
  camera returns to the opening view only with a new floor or a changed plan. Choosing a device, group or hub keeps the
  view; only a room is framed (both since the audit of 20.12.2026).
  **At rest the lines are quiet** (`drawTraces`): all of them in one faint stroke (`M.idle`, every piece once, so lines
  that lie on each other do not add up); a line lights up only while a signal travels on it (`n.lit`, set in `send`,
  fading for half a second) or when it belongs to the selection. Only a device on the
  ceiling (`CEILING`: lamp, smoke detector) leaves the floor: its line crosses the ceiling, comes down the wall it
  faces and runs **head-on away from that wall** onto the grid (`wallSeeds`, since 0.41.0 – it never follows the wall).
  **Light as in the floor plan** (since 0.41.0, `feedLights`, `drawLights`, `drawGlow`): thrown from the lamp against
  the walls with `HO.weatherFx.cast` (`visible`, the figures `LAMP_*`) – walls throw shadows, an open door or passage
  lets a cone through, a window lets it through dimmed (`buildCast`, the rules of `castNow`); colours, brightness,
  easing and running effects as there. The outline of what a lamp sees keeps the true perspective, the fade is a radial
  gradient in plan units laid under the canvas for the fill (`plane`, `shed`). In space three faint layers between
  floor and lamp fill the air (above door height nothing passes) and the walls the lamp sees take its colour; the
  economical tier gets the floor light alone, from one point. **Walls fade towards the top** (`drawWalls`). The backbone of a hub to ComfyOS runs the same way as a
  kind of its own. **Instruments** (plain text at the edges, `drawInst`): consumption, since 0.40.1 "Klima" (mean of the
  rooms, radiators heating, windows open) and "Netz" (messages of the last minute, every hub with its devices and its
  share of the messages; `.sp-more`, hidden on phones and low windows), flows and the trace. Live messages
  (`device | button | flow` from `HO.live`, `{type: 'command', id}` from `command()`) travel as dots: up from the device,
  down to it; a flow pulses ComfyOS. HTML lies over the canvas only where it is operated: room labels (`data-sp-room`),
  floors (`data-sp-floor`), the readout of the chosen room on a veil (`.sp-read`; switches through the data attributes of
  the home page, `data-lt-toggle`, `data-room-head`). No hovering info tiles. Without a place for `hub:comfyos` there
  are no traces and a hint says so. `HO.perf.low`: no gradients and glow, fewer dots; `prefers-reduced-motion`: no
  ambient motion, messages only flash. Drawing runs only while something moves or travels.
- **Editor:** no longer part of the home page (`fpEdit`, `fpAuto`, `cpEdit` are gone). `HO.home.mountEditor(el)` mounts it
  in the third tab of the system page (`settings?tab=plan`, `renderPlan`/`closePlan` in `js/settings.js`); "Räume"
  (room manager) stays on the home page and is also in the editor's toolbar (`opts.onRooms`). Details: `floorplan.md`.
- **`HO.contextMenu(x, y, items)`** (`js/core.js`): the one menu at the pointer – items `{label, icon, onClick, danger,
  disabled}` or `{sep: true}`; closes on a choice, a press outside, Escape, scrolling, resizing and blur; arrow keys move.

## Since 0.39 – stability round (switching, state, page changes, navigation bar)

Reports of the operator: devices switch slowly or not at all and sometimes show a wrong state; pages load several times
on the phone; the navigation bar sometimes moves with the page. What was found, and the rules that follow:

- **`HO.api` has a time limit** (`AbortController`, `opts.timeout` in ms): reading gives up after 45 s; a request that
  changes something only where the caller names a limit – switching does (20 s per device, 60 s for "all lamps"), a backup
  or a set-up takes as long as it needs. Without it a request that never came back left the tapped control turning for
  good. A request without an answer rejects with a German text and `error.network === true` (`status` 0). **Rule:** every
  new command to a device passes `timeout`. `opts.headers` is sent now – it was ignored before, so the password of a
  migration package never reached the server.
- **`HO.live` looks after itself:** a closed stream opens again (2 s, doubling up to 30 s); the server sends
  `{"type": "ping"}` every 20 s of silence (a message instead of an SSE comment, swallowed by `HO.live`), and 50 s without
  any message – checked every 15 s, on `visibilitychange` and on `online` – means a new stream; after every gap the
  subscribers get a `reload` and read once. A page that could not keep up (queue full on the server) gets a `reload` too.
  **Rule:** a subscriber treats `reload` as "read everything again" and ignores types it does not know.
- **Home page: one `/api/overview` at a time** (`refresh` → `load` in `overview.js`). Callers that arrive meanwhile get
  the running request plus one more after it. Live messages that arrive during a request are kept (`missed`) and laid over
  the answer with `applyLive` – the answer was read before them. Before, an answer overtaken by a later one or by a live
  message put an old state back.
- **Drawn once:** the first visit of the home page built the page (and the floor plan) twice; the heating page wrote
  itself up to three times per visit (`renderAll` now goes through `HO.setHTML` and keeps its chart while the history is
  unchanged); the scenes library is written only when it changed; the widget view keeps the pages of the last visit and
  replaces them only if the fresh answer differs. The start asks for demo, licence and settings at the same time.
- **Navigation bar (`placeNav`):** the measurement of 0.32.2 ran in every frame of a scroll. While the page bounces at its
  end or the browser's bar slides, iOS reports an offset of the visible area for a moment – the bar was shifted by it and
  travelled with the page. It now measures `NAV_SETTLE` (160 ms) after the last movement and never while the page is
  outside its scroll range. Not reproduced on a device here: the cause is derived from the code, the report decides.
- **Smaller fixes:** "Wächter einstellen" in the watcher dialog opened the home page (`#system` does not exist, now
  `#settings`); the password dialogs of the migration package showed "[object Object]" (wrong arguments of `HO.prompt`).

## Since 0.37 – plugin panels and the heating chart area

- **Panel buttons in the top bar:** `#pluginPanels` between the connection pill and the pinboard button, filled by
  `HO.plugins.panelButtons(status.panels)` in `HO.setConn` (redrawn only when the list changes). A button opens an `HO.sheet` and
  hands its body to `panel(body, tools)` of the plugin (`js/plugins.js`, `dev/docs/plugins.md`). First user: the AI assistant
  (conversation only in the open page, proposals with "Abbrechen" / "Ausführen").
- **Heating chart:** `smoothLine` returns one path per piece of the curve; the area below is closed to the axis per piece. Up to
  0.36 it was closed once over all pieces – with "Kein Kontakt" splitting the curve every piece but the last got a chord.

## Since 0.36 – watchers "Wächter" (`js/alerts.js`)

Notices when something stays outside its range for a while (backend: `dev/docs/backend.md`, "Since 0.36"). Decisions of the
operator: everything in Basic; shown in the app and as push; limits per device type, every device can be uncoupled.

- **`HO.alerts`** (loads after `memos.js`, `HO.alerts.start()` in the boot of `app.js`): `active()`, `of(id)` (notices of a
  device), `issues(d)`, `summary()`, `dismiss(key)`, `cardHTML()`/`mount(page)` (the tile), `deviceHTML(d)`/`bindDevice(s, d)`
  (the device dialog). One live subscription: a message `alerts` replaces `ov.alerts`, a toast names a new notice, the page
  draws anew (`schedulePartial`).
- **Where a notice shows** – no new component, the existing places of a fault:
  - the flags of the device dialog (`HO.devIssues` adds `HO.alerts.issues(d)`) with "Ausblenden" (`data-alert-dismiss`);
    notices that repeat a flag of their own (no contact, battery, fault, alarm) are left out there (until 0.41.0 also
    "window open while away" – "Handlungsbedarf" named it);
  - the floor plan marks the device like a fault (`deviceMarks`, `markSpots`; docked ones `ind-warn`);
  - "Handlungsbedarf" on the home page (`issuesOf` adds `HO.alerts.summary()`; more than two become "N Hinweise der Wächter");
    since 0.37.1 the classic home page leaves them out there (`issuesOf(ov, true)`) – they have the key figure "Wächter"
    (`alertStatHTML`, `button.stat.stat-alert`, `data-act="alerts"`) right beside "Geräte online": the notices still shown,
    `.warn`, `.bad` with an alarm among them, the note "Alles im Rahmen", the title of the one notice or "N Hinweise".
    The view "Grundriss" has the same figure (`panelFacts` id `alerts`, in the capsule only while there is a notice);
    the widget view keeps them in "Handlungsbedarf". A tap opens `HO.alerts.sheet()`: the notices (`noticeList`, the rows of the
    tile) with "Ausblenden", "Wächter einstellen" (to the system page) and "Fertig";
  - **since 0.41.0 the watchers are the only warning** (wish of the operator: "die Warnungen brauchen wir nicht mehr"):
    "Handlungsbedarf" is gone everywhere – `issuesOf`, `deviceTrouble`, `HO.home.issues` and the handler
    `data-act="issues"` are removed. "Geräte online" on the classic home page is a plain count (`div.stat.stat-online`);
    in `panelFacts` the warning figure `issues` ("Probleme") became the neutral `devices` ("Geräte online", icon `device`,
    never `bar` – so neither in the capsule nor among the satellites of "Spatial"); in the "Schaltzentrale" a tap lists every
    device, those without contact first. The widget `status` ("Geräte und Wächter", type name and setting `list` unchanged)
    shows the ring of the devices online and, instead of "Handlungsbedarf", `HO.alerts.stat()` with `HO.alerts.summary()`
    (every notice still shown; three and more as one line); `list` lists the notices (`noticeRow`: at their device, else a
    row with `data-act="alerts"`), the text opens `HO.alerts.sheet()`. What the old figure covered and the watchers did
    not – a broken heating sync ("Magenta-Sync gestört") – is the built-in watcher `sync` (backend.md). The filter chip
    "Probleme" of the device list and the flags at a device stay;
  - the event log (kind `alert`, symbol bell, filter "Wächter").
- **Tile "Wächter"** under System (`alertsCard`, late column `SYS_LATE`): the watchers in four collapsible groups
  (`details.mgroup` – Heizung, Raumklima, Geräte und Sicherheit, Eigene Wächter) with a badge on/total; per row the condition
  in words, "Bearbeiten" and a `.room-switch`; the notices raised right now with "Ausblenden"; "Eigenen Wächter anlegen"; the push
  switch of this browser (`PUT /api/alerts/device`; without push on this browser a hint to "Benachrichtigungen" instead).
  Since 0.37 the notices are the first group, `details.mgroup[data-g="now"]` "Gerade gemeldet" (before an open list above the
  groups): closed until opened (the state survives a redraw like the other groups), the head with the dot of the worst notice
  still shown (`bad`/`warn`, grey when all are hidden; the word in `aria-label`) and the count of all notices.
  Since 0.38.0 every group of the tile starts closed (`open = {}`; the state survives a redraw), and the notices (`noticeList`,
  tile and dialog of the key figure) have per row "Ausblenden" and a `.btn-icon.sm` trash "Löschen" (`data-al-clear`), from two
  notices on "Alle löschen" (`data-al-clear-all`) and one line on the difference; `noticeAction` handles them in both places,
  `A.clear(key | null)` → `POST /api/alerts/clear`. No question first: a deleted notice comes again while its condition holds.
- **Dialog of a watcher** (`ruleSheet`): name (own ones), "Messwert"/"Zustand" as `.seg`, value, limits or difference, how long,
  "Gerätetypen"/"Einzelne Geräte" as `.seg` with chips or a checkbox list, push, the devices with their own values ("Entfernen").
  "Zurücksetzen" for a built-in watcher, "Löschen" for an own one (with `HO.confirm`), "Speichern"/"Anlegen".
- **Device dialog:** a group "Wächter" lists the watchers that look at the device, "Anpassen" opens `excSheet` – "Wie alle",
  "Eigene Werte" or "Aus" for this device.
- **Push tile "Dieses Gerät":** the eyebrow says "Dieses Gerät" (before "Flow"); the text names flows, the pinboard and the watchers.
- **Tests:** `ui_system` (tile; since 0.37 the closed group "Gerade gemeldet" with dot and count), `ui_home` (flags); `core/test_alerts`.

### Heating history: "Kein Kontakt" instead of a gap

- `history.record` notes a device without contact as `{"offline": true}` without a value (offline, or missing while a plugin
  does not answer – `core._observe` passes `complete`); `room_series` marks such a bucket `off` (no reading, a note).
- `HO.tempChart` draws a run of `off` points as a flat line (`.chart .offline`, `--off-ink`) on the reading before – or the one
  after – from that reading to the next, so the curve has no gap; a pause of the recording itself stays a gap. The tooltip says
  "Kein Kontakt"; the legend entry `#hzLegend .off` shows only when the chart draws such a line (`chart.offline`). The average
  (`avgPoints`) counts a point as without contact when no room has a value and one had no contact.
- **Tests:** `core/test_history` 9, `ui/ui_flow` (history of the bathroom).

## Since 0.35.3 – external connections in two groups

- **Tile "Externe Verbindungen"** (`settings.js` `loadEgress`, `egressGroup`): the targets of `/api/system/egress`
  stand in two collapsible groups of the existing component `details.mgroup` – "Aktiv" (`state === 'on'`, open) and
  "Aus oder bei Bedarf" (`off`, `on_demand`; closed, open only while nothing is active, so the tile never looks
  empty). The head of a group carries the dot of its overall state (green as soon as one connection is active, grey
  otherwise, the word in `aria-label`) and the count. The rows are unchanged. Check: `ui_system` (groups, dot, count).

## Since 0.35.2 – weather in the view "Home" and in full screen

- **One weather dialog everywhere:** the weather chip of the view "Home" and of the full screen (`pvWeatherHTML`,
  `data-act="pvWx"`) opens `weatherSheet` like the weather of the details view (`.fp-wx`) – centred with a dimmed page
  on a wide screen, from below on the phone. Before, the details opened below the chip (`.pv-wx-more`, `wxOpen`); in
  the view "Home" they pushed the line of the weather down. Both are gone.
- **Wind in the view "Home"** (`#cpWind`, `.cp-wind`): the plan's wind pill stays hidden there, but the plan writes the
  same arrow and km/h into the line of the weather (`floorplan.js` option `windBox`, `renderWind`) – turned by north
  and the auto turn like the pill, shown only with weather effects, a tap opens the dialog "Wetter".

## Since 0.35 – the pinboard "Pinnwand" (`js/memos.js`)

A page `#memos` for the household: a shopping list, messages to everybody, chores as Kanban, private notes behind a PIN
(backend: `dev/docs/backend.md`, "Since 0.35"). Decisions of the operator: no persons (one password – "privat" means a
PIN per note), push per device and only in Pro, a board can hang on a load in the floor plan.

- **Way in:** the navigation keeps its six destinations; the pinboard is the button `#memoBtn` in the top bar (after the
  connection pill) with the count of what is new (`.memo-count`, also in its `aria-label`). A tap opens `#memos`; since
  0.37 the button is pressed there (`.on`, `aria-pressed`, label "Pinnwand schließen") and a second tap goes back to the
  page shown before it, with its parameters (`memoReturn` in `app.js`, without one `#home`) – up to 0.36 it scrolled to the
  top.
- **`HO.memos`** (loads before the pages, `HO.memos.start()` in the boot of `app.js`): `load()`, `board(id)`, `unread(id)`,
  `total()`, `onChange(fn)` (returns the function to unregister), `sheet(id)` (a board as a dialog – since 0.35.1 the
  large one, `HO.sheet({size: 'xl'})`: up to 1040 px wide and 88 % high on wide screens, the bottom sheet on the phone),
  `icon(board)` (the symbol of its layout, since 0.35.1), `linkPush(force)`; since 0.37 `openOf(board)` (what is still to
  do, pinned first: not ticked off, on a Kanban board with two or more columns also not in the last one – "Erledigt" by
  convention, whatever it is called), `openTotal()` and `labelOf(card)`.
- **Open entries elsewhere (since 0.37):** the tooltip of an Objekt with a board in the floor plan lists them (at most
  five, then "und N weitere"); the board tiles preview them; the home page has a key figure "Pinnwand" – the fifth tile of
  `.stats` (`.stats.n5`, `data-act="memos"`) and the fact `memos` of the view "Grundriss" (in the capsule only while
  something is new) – a tap opens `#memos`. The home page subscribes `HO.memos.onChange(schedulePartial)` once.
  Since 0.42.0 the view "Spatial" shows them too: a note over every Objekt with a board, the pinboard as a satellite
  while a pinned board has something open, and today's entries on the ring of the day ("Since 0.42.0" above).
- **A board in the floor plan from the pinboard (since 0.37):** the board dialog has a field "Im Grundriss" (read after
  it opens): "Nicht verknüpft", the Objekte by floor (one that carries another board says so – choosing it moves that one
  to "Nicht verknüpft"), and "Neues Objekt neben einem Gerät" (every placed device; a new Objekt like the one the editor
  makes for a board dropped on empty space, 0.9 cells to the right). Saving reads the plan anew and stores it through
  `HO.floorplan.linkBoard(plan, board, to)` (and `placedOf(plan)`), `PUT /api/floorplan` – no route of its own.
  One live subscription for the app: a message `memos` reads anew; a short toast "Neu an der Pinnwand: …" when another
  browser wrote and that board is not open. Back from the background (`visibilitychange`) it reads anew too.
- **"New" without persons:** `ho.memoDev` (random mark of the browser, sent with every write), `ho.memoSeen` (board id →
  server time of the newest entry seen). The first visit counts everything there as seen; what this browser wrote is
  never new. Opening a board marks it seen; the "neu" badges stay until it is closed (`since` of the view).
- **Page:** the overview (section head with "Ordner" and "Board anlegen", folder chips, one tile per board grouped by
  folder, the empty state offers "Einkaufsliste anlegen", the card "Dieses Gerät / Benachrichtigungen" with the push
  switch – disabled without Pro) and a board (`#memos?board=<id>`: back, title, menu "Weitere Aktionen", the boards of the
  folder as tabs `.memo-tabs`, the board). Parameters `board=` and `folder=` in the hash.
- **A board (`boardView`)**, on the page and in a dialog: the input line on top (shopping list: several items at once,
  separated by comma, semicolon or line break); list and shopping list as rows with a round tick, done ones in a
  collapsible group with "Erledigte löschen"; the shopping list offers what was bought lately as chips ("Zuletzt"); notes
  as a grid of cards; Kanban as columns that scroll sideways (`data-scrolls`; since 0.35.1 without a scrollbar and fading
  at the cut edge, `HO.fadeEdges` after every draw), with a mouse a card is dragged to another
  column (HTML5 drag and drop – a finger moves it in its dialog). Ticking off shows at once and rolls back with a toast.
- **Dialogs:** an entry (title, text, column, colour `.sc-sw` + `.memo-c-sN`, due date, pinned, private with the PIN twice);
  a private note asks for the PIN first. A board (name, layout as a segmented control, folder, Kanban columns, push).
  Folders save as they go ("Fertig"). An entry opened from the board dialog replaces it and brings it back when it closes
  (`returning`) – never a sheet over a sheet.
- **Widget "Pinnwand"** (`memo`, group overview): the open entries of one board; a tap (`data-memo-open`) opens the board
  as a dialog – no own route, nothing while the board is being edited.
- **Push:** after `push/subscribe` the settings call `HO.memos.linkPush(true)` so that the server knows the subscription
  of this browser. `sw.js` posts `{type: 'open', url}` to an open window on a tap on a notification; `app.js` follows it
  (`location.hash`).
- **Tests:** `ui_memos`; `test_widgets` (type list).

## Since 0.34 – the design system

Look and feel are fixed in `dev/docs/design.md` and were applied to the whole interface in 0.34.0; read it before any
change to what the user sees. What that changed in the code of this area:

- **`app.css`:** every colour below `:root` is a token; radii, font sizes, weights and transition durations come from
  the scales (`--r-*`, `--t-*`, `--shadow-*`); one `:focus-visible` rule, one list of pressed states, one rule for
  `button:disabled`; the sections "Less motion" and "Utilities" at its end. `tests/core/test_design.py` guards it.
- **No static inline styles in scripts:** a distance is a utility class (`.mt8`, `.mb12`, `.m0` …) or belongs to the
  container; `style="…"` is only for a computed value.
- **`HO.sheet`:** `aria-labelledby`, the focus moves into the dialog (first field from 700 px, otherwise the dialog
  itself), Tab stays inside, closing returns the focus to the control that opened it; Escape clicks the `[data-close]`
  of the **topmost** dialog only (before, every open dialog closed and `HO.confirm` stayed unanswered); wheel and
  touch outside `.sheet-body` do not scroll the page (mark another scrolling part inside a dialog with `data-scrolls`).
- **`HO.toast(msg, kind, ms)`:** kinds `ok`, `info` (under way), `warn`, `bad`; without `ms` the duration follows the
  length of the text; `role="status"`/`"alert"`; a tap closes it.
- **`HO.applyAccent`** also computes `--accent-fill` (the ground of filled controls with text, 4.5 : 1 to `--on-accent`).
  Since 0.38.0 it also colours the icons of the page (`brandIcons` in `core.js`): the stored files `img/favicon.svg` and
  `img/icon-maskable.svg` with their two gradient stops (`#12a894`, `#0a7b6c`) replaced by `--accent` and `--accent-2` – the
  pair of `HO.logo` – as data URLs in the existing `<link>` elements: the SVG favicon, the 32 px PNG favicon and the
  180 px `apple-touch-icon` (PNG drawn on a canvas; CSP `img-src data:`). Without a colour the links point at the files
  again (`data-file`). The colour is kept on the device (localStorage `ho.accent`) and applied when `core.js` loads – the
  login has it too; after the login the settings confirm or clear it (`app.js` boot always calls `applyAccent`).
  Limits: iOS copies the icon when "Zum Home-Bildschirm" is chosen – an icon already there keeps its colour until it is
  added again; the icons of the web manifest (Android, installed app) stay the files.
- **Toggles** carry the class `on` (`.btn.on`, `.btn-icon.on`) and `aria-pressed` – `primary` is the main action.

## Since 0.33.4 – a page change draws at once from the last state

- **Report:** pages do not show right away when switching, an old state shows first, loading flickers (iPhone most of
  all). **Measured** (scratch probe: WebKit at iPhone size, demo world, every API call delayed, what `#page` shows frame
  by frame after a tap on a tab): Flow, Ereignisse and System cleared the page to a spinner on *every* visit and wrote
  the content when their requests were through (System in five steps: page, then four tiles that load later); the
  home page drew from `HO.state.overview` as it was when the page was left, and its effect canvas faded in 0.6 s
  after the plan. Szenen and Heizplan already drew from their last state.
- **Rule for every page: on a revisit draw at once from what was loaded last, then ask again and write only what
  differs; the spinner is for the first visit only.** `events.js` (`data`, `load`/`draw`), `flow.js` (`lastList`),
  `settings.js` tab "Einstellungen" (`sysData`, `loadSys`/`drawSys`; drawn anew only if an answer differs and nobody
  is typing; the tiles that load later keep their last content in `sysLate`, taken in `destroy`). The page is written
  with `HO.setHTML`, so an unchanged answer changes nothing. A visit counter (`gen`) keeps a late answer off the next
  page. The tab "Plugins" still loads anew (its tiles are mounted by the plugins).
- **Home state stays live:** `overview.js` no longer ends its `HO.live` subscription in `destroy` – device values keep
  arriving in `HO.state.overview` on every page; `partial()` and the flow toast do nothing while the page is away
  (`alive`). The one stream of the app therefore stays open while the app is.
- **Effects at once:** `HO.weatherFx.mount(…, {instant})` skips the fade and draws with the first `update`;
  `floorplan.js syncFx` asks for it when the plan was mounted by a page change less than 1.5 s ago (`born`,
  `HO.prevTab`). The first start of the app and switching effects on still fade.
- No test measures this; `ui_flow`, `ui_system`, `ui_home` cover that the pages still work.
- **Layer switches in the capsule** (wish of the operator; `overview.js barHTML`, `data-act="cpLayer"`,
  `.cp-glyph-layer`): heat map, effects of the devices and weather switch with one tap in the view "Home" – the same
  functions as the dialog "Ansicht" (`fp.setHeat`, `toggleEffects`, `toggleFx`), which stays for auto turn and device
  names. Below 480 px the glyphs of the capsule stand tighter; if it is still too wide it scrolls sideways and the
  side that holds more fades out (`fadeBar` → since 0.35.1 the shared `HO.fadeEdges` of core.js, which also follows a
  change of size; classes `more-l`/`more-r`). **Shape rule (wish of the operator): a group
  of controls is a rounded rectangle with the numbers of `.seg` (radius 14, padding 4, parts radius 10) – the capsule
  and its home button too; only a single floating button is round.**
  `ui/ui_panel` section 4.

## Since 0.33.3 – every popup has the grip and can be pulled away

- **`HO.pullToClose(root, {panel, grip, close, dim})`** (`core.js`; up to 0.33.2 a private `pullToClose(bg)` for bottom
  sheets below 700 px, touch and pen only): the listeners sit on `root` (an element that stays), `grip` is a selector
  inside it, `panel()` returns what moves. Finger, pen and mouse (the mouse captures the pointer on the grip; a finger
  never – rule of `CLAUDE.md`). Past 28 % of the height / 110 px or with a flick the panel slides out through the lower
  edge of the window and `close()` runs.
- **Sheets** (`HO.sheet`): grip `.sheet-head`, shown in every width (`.sheet-head::before`, no longer hidden from
  700 px); closing still clicks the sheet's own `[data-close]`, so `HO.confirm` & co. resolve as with the button.
- **Room info of the plan** (`#pvPeek`, `overview.js renderPeek`): a grip of its own (`.pull-grip`) that stays while
  the content beside it is rewritten with every live message – a grip inside rewritten HTML would lose the finger.
  A new popup that is not a sheet does the same: persistent `.pull-grip` + `HO.pullToClose`.
- **Not closable on purpose:** `.overlay` ("ComfyOS startet neu", `settings.js`) – it waits for the server.
- `ui/ui_panel` section 4 (finger, phone) and section 6 (grip shown, mouse pulls the dialog away on a wide screen).

## Since 0.33.2 – the view "Home" keeps clear of its corners

`--cp-inset` (24 px, 30 px from 700 px width; `app.css` next to `.cp`) is the distance of everything that stands on
the stage – greeting line, view switch, floors, room card – from the left and right edge: where the arms of the
corner brackets end (5 + 18 px), so the controls stand inside the frame the corners draw. The top distance is 14 px.

## Since 0.33.1 – the view "Home" does not scroll

The panel (`.cp`) is `position: fixed` from the top of the window to the navigation (`body.cp-on .cp`), and the window
itself is locked (`html.cp-on { overflow: hidden; overscroll-behavior: none }`, set with `cp-on` in `applyNav`, which
first scrolls back to the top). `sizePanel` (a script gave the panel the rest of `innerHeight`) is gone: on the iPhone
that height was a little more than the visible area, the page could be pushed up under the status bar and Safari laid
its soft edge over the greeting (report of the operator; the cause of the blur is assumed, not proven – check on the
device). Nothing may be added to this view below or above the panel; the preview bar lies on top of it.
"Export" beside "Import" on the pages Heizung and Flow downloads `heating/export` / `flows/export` (`exportFile`).

## Since 0.32.2 – the bottom navigation follows the visible area

- **`placeNav` (`app.js`), `--nav-shift` (`.bottomnav` in `app.css`):** the bar is `position: fixed; bottom: 0`, the
  lower edge of the layout viewport. Report of the operator (iPhone): on every long page the bar wanders up while
  scrolling down. Not reproducible in Playwright's WebKit; assumed cause: Safari leaves fixed elements behind when
  its own bar folds away and the visible area (`visualViewport`) grows. On `resize`/`scroll` of the visual viewport
  and of the window the gap between the bar and the lower edge of the visible area is measured (once per frame) and
  written to `--nav-shift`; the bar is moved down by it. Only 0–140 px and only at scale 1: an open keyboard shrinks
  the visible area and must not lift the bar. A browser that places the bar correctly measures 0 – nothing changes.
  Check: `ui_panel` section 8 with a visual viewport of its own. Confirmation on the device is open (`Roadmap.md`).

## Since 0.32 – the plan is "Home", the classic view is "Details"

- **Order and names of the views** (`overview.js`, `HOME_VIEWS = plan | classic | widgets`; wish of the operator): the
  view "Grundriss" is the first tab and carries the label **Home**, the classic view is the detail view (**Details**),
  "Widgets" stays third. The ids (`plan`, `classic`, `widgets`) and the stored value `ho.homeView` are unchanged – no
  stored choice is touched. **Without a stored choice** (`viewChosen`) the home page opens with the plan if one is
  drawn, otherwise with the details (`defaultView`, decided at every `render`, nothing is stored for it); the first
  tap on a tab stores the choice as before.
- **Head of the view on the phone** (`statusHTML`, `.cp-top`, `.cp-status`, `.cp-sub`): line 1 = connection dot and
  greeting, 38 px high like the view switch and kept clear of it (`max-width`), so it stands below notch and Dynamic
  Island. Line 2 (`.cp-sub`) = date (`#cpDate`), clock, weather and warning chips in one wrapping row – the warning no
  longer takes a line of its own; since 0.35.2 the wind follows the weather and tapping opens the dialog "Wetter". Wide screens show both
  lines side by side. `PANEL_PAD` top is 92 px on the phone.
- **Tests and tools that mean the detail view** choose it for their browser context: `ui.detail_view(ctx)`
  (`tests/support/ui.py`; an init script that sets `ho.homeView = classic` only while nothing is stored).
  `ui_panel` stays without it and checks the default.

## Since 0.31 – view "Grundriss", feedback at once, sheets to pull down, "Voll" without a limit

- **Third view of the home page** (`overview.js`, `HOME_VIEWS = classic | widgets | plan`, stored per device in `ho.homeView`): `renderPanel` writes the frame (`.cp`, app.css section 21) and mounts the floor plan with a camera (`fitContent`, `pad: PANEL_PAD`, `autoTurn`); `drawPanel` keeps it current from `partial()`. The plan is the interface (wish of the operator: as little around it as possible): the stage fills everything but head, sidebar and navigation, the plan stands centred in it. The head of the page is hidden (`body.cp-on .topbar`): the stage carries what it showed – the connection dot (`.cp-live`, colour by `body[data-conn]` which `HO.setConn` sets; link to the plugins), greeting and date (`statusHTML`, short date on the phone), and beside the view switch the round buttons "Ganzen Grundriss zeigen" (`fpFit`, since 0.31.1) and "Aktualisieren" (`viewBarHTML(solo, refresh)`, `cpRefresh` clicks the hidden head's button). Besides that only the clock (`#cpClock`, redrawn every 5 s) and weather/warnings as a line of text (`#pvWx`), the floor switch (`panelToolsHTML`, several floors only), the room card (`#pvPeek`, `showPeek`) and one capsule (`barHTML`, `.cp-bar`): home/away, the figures of `panelFacts` flagged `bar` (what matters right now), "Mehr". A figure opens its list with the devices' controls (`factSheet` → `listSheet`, `houseSheet`, `climateSheet`, `powerSheet`); home symbol and "Mehr" open the dialog "Schaltzentrale" (`hubSheet`): home/away (`setHome`), every key figure with a ring gauge (`factInner`, `level`), "Ansicht" (`layersSheet`: layers, auto turn, editor, rooms), fit, full screen. The title, wind and legend pills of the floor plan are hidden here. `body.cp-on` removes the page margins; (up to 0.33.0; since 0.33.1 the panel is fixed, see above) `sizePanel` gave the panel the height the window has left (ignores the small changes while a phone folds its address bar). Nothing is stored on the server, no route was added; switching runs through the data attributes of the classic view.
- **Open sheets follow the live state** (`liveSheets`, `watchSheet`, `bindDevices`): room and list sheets redraw on every `partial()`.
- **Feedback at once** (`HO.busy` in `core.js`): a capture-phase click listener remembers the control that was tapped; `HO.api` marks it for every request but GET that starts within 150 ms (class `tap-busy`, `aria-busy`, at least 350 ms). Because pages rewrite their HTML meanwhile, the control is found again by `#id` or by tag + `data-*` attributes (without `data-on`). Navigation is left out; background requests pass `busy: false` (`HO.kickSync`). Lamps additionally carry `_busy` (`keepBusy`, `doneBusy`) so every other place that shows them draws the ring too (`.busy` on `.btn-icon`, `.room-switch`, `.wg-power`). New controls need nothing – only a request through `HO.api`.
- **Pull a sheet down to close it** (`pullToClose` in `core.js`): touch and pen, below 700 px, on `.sheet-head`; past 28 % of the height / 110 px or with a flick it closes through the sheet's own `[data-close]`, so `HO.confirm` & co. resolve as with the button.
- **Level "Voll"** (`HO.perf.unlimited`, mode `high`): no fixed pace and no step back in quality (`STEPS`). 0.31.0 drew every frame the display offers whatever it cost – that halved the frames of the page (fix 0.31.2, `dev/perf.md`): now the cost sets the pace – at rest the weather may take `FULL_SHARE` of the time (up to `FULL_FPS`), during a gesture the rules of every tier hold (`GESTURE_SHARE`, beat of the screen) without the ceiling of the fast pace. The pulse of the floor plan runs at 30/s. "Automatisch" and "Sparsam" are unchanged; `prefers-reduced-motion` still wins.
- **Releases:** `CHANGELOG.md` in the root (German, for users); the release workflow publishes the version's section as release notes, `core/test_structure` section 6 guards it.

## Since 0.30.3 – controls that answer at once

Measured: `dev/perf.md`, "0.30.3". Rules that follow from it are at the end of this section.

- **Room tiles one by one** (`overview.js` `roomCards`, `devicesHTML`, `patchRooms`): the block "Räume und Geräte" keeps
  the HTML of every tile (`roomsDrawn`) and replaces only the tiles whose content changed, in their place in the grid.
  Before, one lamp that switched rewrote every room and `HO.tileGrid.layout()` measured and distributed all tiles again
  (forced layouts in the middle of the script). The block as a whole is written only when rooms are added, removed or
  reordered (`roomsKey`); a tile the user touched is written in any case, like `HO.setHTML` does.
- **The floor plan first:** `partial()` hands the floor plan its data before the blocks are rewritten – it measures, and
  measuring after writing costs a layout of the whole page.
- **Dragging in a dialog** (`scheduleDrag`): while the colour wheel or a slider of the lamp dialog is dragged, the
  floor plan follows in every frame and the blocks below the dialog at most every `DRAG_BLOCKS` (200 ms).
  `HO.lights.bindControl` reports it: `opts.onChange(device, dragging)`.
- **Values set by hand hold** (`adjusted`, `ADJUST_HOLD` 1.2 s): `light` and `brightness` of a lamp just set here are
  not taken from the live stream – the echoes of the intermediate values made the light in the plan jump back.
- **Lamp dialog:** the colour of the lamp is a variable on the power button, not on the whole control (a variable on
  the control made the browser compute the styles of everything in the dialog per pointer move); segments, slider
  track and value text are written only on a change.
- **Glow of the room heads without blur:** `.rc-glow`, `.rg-glow`, `.pv-glow` are plain gradients far larger than
  their frame – `filter: blur(28px)` changed next to nothing and cost a large blurred area per change and while
  scrolling. Slightly lower opacity instead (0.7 → 0.64, 0.6 → 0.56).
- **Title of the home page and date** are written and formatted only on a change.
- **Device dialog names the room, it no longer assigns it (wish of the operator):** the selection "Raum" is gone
  (`overview.js` `deviceSheet`, `roomOptions` removed); the dialog shows the room and says that a device is assigned
  in the floor plan. The floor plan stays the only way (`onAssign` → `assignRoom`); the hints about a pending
  transfer to the hub stay. Route `PUT /api/devices/{id}/room` is unchanged.
- **Filter and form of the room list:** a filter chip or the switch tiles/list writes only `#devBox` (`overview.js`
  `redrawRooms`), not the page – the floor plan keeps zoom and layers. `groupSheet(g, plan)` gets the floor plan that was
  tapped: "Herauslösen" only for real groups of a plan; docked devices on an opening (`open:…`) and the view "Spatial"
  do not offer it (since the audit of 20.12.2026).
- **Rules:** (1) a block that grows large writes its parts, not itself (pattern: `patchRooms`); (2) read sizes before
  writing, never after – or keep them and renew them from a resize observer (pattern: `frameOf` in `floorplan.js`);
  (3) what a dialog covers does not need every frame of a drag; (4) no `filter: blur()` on something that already is a
  soft gradient.

## Since 0.30

- **Room dialog of the floor plan with all controls (wish of the operator):** `overview.js roomSheet` builds the
  dialog like the room card of the classic view – Ist/Soll, the room light switch, the brightness slider, the scene
  chips, the lamps as `HO.lights.lampRowHTML` (with their switches) and the other devices as `tileHTML` tiles. The
  sheet lies outside the page, so its clicks are handled in the sheet itself (data-room-lights, data-lt-toggle/-open,
  data-cmd toggle/cover/delta, data-dev, data-room-bri; media buttons through `HO.media.handle`); after every command
  the body is rebuilt (`HO.setHTML`). Scene chips keep working through the document handler of `lights.js`.
- **Device dialog names its loads:** a device that carries a load of the floor plan ("Verbraucher",
  `HO.floorplan.loadsOf` – new helper, all floors with `kind_label` and `floor_label`) shows a notice with the link
  icon: the load shines or runs while the device is on. With several floors the floor is named.
- **Effects switch in the floor plan widget (`.fp-fxbtn`):** a bubble bottom left in the frame (like `.fp-floornav`),
  only as a widget (`camera` + `embed`) – the classic view and the full screen keep their own buttons. It switches the
  same browser preference `ho.fpEffects`; `fp.update()` re-reads the preference, so every mounted plan follows the
  switch of any other with the next live message. Checked by `ui_widgets`.
- **"Abbrechen" when a room was drawn:** the naming dialog (`newPlanRoom`) offers it; it calls the new `fp.undo()`
  (the editor step that created the room is taken back). While drawing, a right click cancels the draft
  (`contextmenu` on the frame, only with an open draft – otherwise the browser menu stays).
- **Raumverwaltung without a hub:** the delete button is disabled and explains that a room without a hub is its
  walls and is deleted in the floor plan editor (the route needs a hub; before, the click only produced an error).
- **Deleting a room warns about dangling references:** before the confirmation the dialog collects what still
  points at the room – scenes (`overview.scenes`), flows and heating routines (fetched, searched for the quoted
  room id in their JSON) and widgets (`opts.room`/`opts.rooms`) – and names them: those references lose their
  target and fail quietly (the geometry of the room stays in the plan and is only unlinked, see `api/rooms.py`).
  If a list cannot be fetched, the hint is just shorter.

## Since 0.24.5

- **Nothing makes the page wider than the window:** `html { overflow-x: hidden }` (only on html – on body as well, body would
  become a scroll container of its own and the sticky `.topbar` would stop sticking). Background: Safari on the iPad zooms a page
  out whose content is wider than the screen, or lets it slide sideways; the bars that stay put while scrolling then end up offset
  until a reload. `compat.js` adds `shrink-to-fit=no` to the viewport where `GestureEvent` exists (browsers on iPhone/iPad) – not
  in `index.html`, because Chrome reports the unknown key as a console error.
- **Locking the window in full screen** (`#plan`, Flow editor) is now `html.chromeless` (set by `app.js` alongside
  `body.chromeless`): since html carries an overflow itself, an overflow on body no longer reaches the window.
- **Sidebar fixed** (`position: fixed; top: 0; bottom: 0`, `.main` with `margin-left: 248px`, `0` under `body.nav-hidden` and
  `body.chromeless`) instead of `sticky` with `height: 100vh` – 100vh is taller than the visible area on the iPad. It scrolls on
  its own if the window is too low.
- **Finding on the diagnosis page:** `HO.checkWidth(tab)` (`diag.js`) runs two seconds after every page (`app.js`). If the page
  is wider than the window it notes the outermost elements sticking out on the right (not those inside a scrolling row); `#diag`
  shows it under "Seitenbreite" next to the zoom of the visible area (`visualViewport.scale`), and "Angaben kopieren" includes it.
  A finding there is a bug to fix at its source – the overflow guard only hides it.

## Since 0.24

### Widget view of the home page (`js/widgets.js`, `js/widget_types.js`)

- **Two views, one page:** the home page is either `classic` (floor plan, key figures, room tiles – unchanged) or `widgets`. The
  switch (`.view-seg`, `viewBarHTML` in `overview.js`) is at the same place top right in both; the choice belongs to the device
  (`localStorage ho.homeView`, the shown page in `ho.homePage`) and survives leaving the page and the app. Both views share the
  data flow of `overview.js` (`refresh`, live stream, optimistic states) and **its click handlers**: a widget emits the same data
  attributes as the classic page (`data-cmd`, `data-dev`, `data-home`, `data-lights`, `data-room-lights`, `data-room-bri`,
  `data-house`, `data-sc-apply`, `data-media-act`, `data-act="power|wx|warn"`, `data-goto`). So every switching path stays the one
  of the home page (device lock, event log). Only `data-wg-play` (flow button) is carried out by the board itself.
- **The board (`HO.widgets.mount(host, { bar, home, overview, doc })`):** a page is a grid of cells; widgets lie on it absolutely
  positioned and snap to it – the look of the floor plan and Flow surfaces (dot grid in the editor or as the page background).
  Per page: columns wide (4–24) and on the phone (2–6), row height (flat/normal/square), gap, "close gaps upwards", background.
  Below `NARROW_BELOW` (700 px container width) the phone grid applies. **Two arrangements per widget:** `wide` and `narrow`; a
  widget without `narrow` gets a place derived from the wide one (`deriveNarrow`: reading order, width in proportion, first free
  place). Moving something on the phone writes the phone places down (`freezeNarrow`); "Handy-Anordnung neu berechnen" forgets them.
- **Editor ("Bearbeiten"):** every widget carries a surface (`.wg-edit`) with a handle, tools and a corner for its size. Mouse and
  pen drag anywhere, a finger only at handle and corner (`touch-action: none` there – everywhere else the finger scrolls the
  page; no `setPointerCapture`). A drag only moves elements (`tryPlace` → `layout`), nothing is rebuilt; the others make room
  (`settle`: what is covered moves down). Arrow keys move, Shift+arrows resize, Delete removes, Enter or a double click opens the
  settings; a tap on the free grid adds a widget there. "Rückgängig" keeps 40 steps. Saving: the whole view with
  `PUT /api/widgets`, half a second after a change; a 402 brings the last stored state back.
- **Settings of a widget:** content (the `fields` of its type), title, title line, style (Kachel/Glas/Akzent/ohne Rahmen), colour
  accent (`--wg-tint`: accent, ok/warn/bad, the eight series colours – no new colour values), size of the content (60–180 %,
  `--wg-z`), alignment, and place and size as numbers. Content also scales by itself with the room it has (`--wg-k`, size classes
  `data-sz`/`data-hz` = xs/s/m/l – set by `layout()`, since Safari 13 knows no container queries).
- **Widget types (21, `widget_types.js`):** Übersicht – Uhr, Grundriss, Raum, Geräte und Wächter (until 0.41.0 "Geräte und Probleme"), Fenster und Türen, Anwesenheit,
  Ereignisse, Verbindungen · Daten – Wetter, Messwert, Stromverbrauch, Heizung · Aktionen – Zuhause/Abwesend, Licht, Hausszene,
  Szenen-Schnellwahl, Gerät, Flow-Knopf, Wiedergabe · Gestaltung – Notiz, Überschrift. Contract and rules: heads of both files.
  A type has `render(widget, ctx)` (HTML, written through `HO.setHTML` only when it changes) or `mount(body, widget, ctx)` for
  content with a life of its own (clock: own timer; floor plan). The type names are the same as `widgets_store.TYPES`
  (`core/test_widgets` compares; a new type goes into both).
- **Floor plan as a widget:** `HO.floorplan.mount` with `camera: true` already measured itself at its container; new are
  `embed` (labels at the edge of the tile instead of below the top bar) and `still` (no panning or zooming, taps still count, the
  page scrolls over it – default; "Verschieben und Zoomen erlauben" switches it off). The home page hands in data, dialogs and
  saving (`HO.home.mountPlan`).
- **Look:** a widget is a tile like every other (`.card`: surface, border, radius; title line = `.eyebrow`). Light is only used
  for a state, the way the room tiles do it: lamps that are on (`.wg-glow`), the mood of the weather, a colour accent the user
  chose (`.wg-aura`). Blurred halos are dropped by `html.perf-low`. Gaps come from grid, so `compat.css` gets no new rules
  (only `.wg-foot` joins the exceptions for `margin: auto`).
- **Basic/Pro:** the view and one page are Basic; further pages are the Pro feature `advanced_dashboard`; a field marked `pro`
  needs its feature (weather forecast, power curve, heat map and weather effects in the floor plan widget). Shown only
  (`HO.proTag`, `HO.upsell`); the server enforces (`entitlements.check_widgets`). Without the plan a widget keeps its setting and
  shows a short hint (`proHint`) – it never asks the server for what would answer 402, and nothing stored is removed.
- **Sidebar:** in the widget view a button in the bar (`.nav-toggle`, `toggleNav` in `overview.js`) hides the sidebar on wide
  screens (`body.nav-hidden`, remembered in `localStorage ho.navHidden`). The class is only set while the widget view is shown –
  every other page keeps its sidebar, so nobody gets lost without navigation. The phone has no sidebar and no button.
- **First start:** an empty view offers "Mit Vorschlag starten" (`HO.widgets.starter(overview)`: widgets that fit what the home
  has) or "Leer beginnen". The demo home brings a sample page (`demo_world._widget_page`).
- **Tests:** `core/test_widgets` (store, routes, plans, one catalogue), `security/test_inputs` C10c, `ui/ui_widgets`.
- **Since 0.24.3 – nothing is cut off for good:**
  - **One scroller per widget:** `.wg-body` scrolls up and down when its content does not fit (no scrollbar); lists, scene
    tiles and notes inside no longer scroll on their own, they just take their height (`.wg > .wg-body > * { flex-shrink: 0 }`).
    Rows of chips still scroll sideways. Alignment "Mitte/Unten" works through free margins, so content that is too tall
    stays reachable from its start. Glows cover exactly the body (anything larger would make it scroll).
  - **Fading edges:** `markCuts` in `widgets.js` sets `cut-t`/`cut-b` on the body and `cut-l`/`cut-r` on rows (`FADE_ROWS`)
    after drawing, after a new size and while scrolling; `app.css` fades those edges with a mask (`.wg-fade`, `.wg-fade-x`).
  - **Grab and drag:** the mouse drags a widget's content like every scrolling row of the app – one handler in `lights.js`
    (`DRAG_ROWS` sideways, `DRAG_COLS` up and down, the first movement decides; `DRAG_NEVER` lists what is left out).
  - **Title line:** fixed height (`HEAD` in `widgets.js` = `.wg-head` in `app.css`), icon and title centred on one axis.
  - **Narrow widgets (phone):** size class `s` stacks instead of squeezing – home/away with the word below the icon, key
    figure above its line, rows without the state text, small rings without the second line.
  - **The switch stays put:** `.view-bar` stands top right in both views (on the phone to the right of the greeting, on a
    wide screen in the line of `#wgBar`, which is now a sibling of the switch and follows the greeting).

### Smaller changes

- **"Online" instead of "Live":** the state word of a connected service is "Online" – in the connection pill, in the head of a plugin tile (`plugins.js`), in the Magenta sync tile and in the widget "Verbindungen". The state key stays `live`.
- **Connection pill:** "Verbindet" (pulsing dot, class `wait`) while a plugin is still coming up after its start (state
  `connecting` from `core.connection_items`) – no longer "Fehler". The pill asks again every 4 s until that is over.
- **Tile "Externe Verbindungen":** the dot is green for an active service and grey otherwise – "only on demand" is no longer
  yellow (`EGRESS_DOT` in `settings.js`).

## Since 0.30.1

- **Into and out of the demo without a stray request:** `HO.startDemo` and `HO.demoAction('demoStop')` reload on the home page
  through `history.replaceState(…, '#home')` + `location.reload()` (`app.js` `reloadHome`). Up to 0.30.0 they assigned
  `location.hash` first: the old page still rendered the home page and kicked the heating sync (`POST /api/sync`) against a
  server that had already switched the session – a 403 in the console (`ui_system` counts console errors). `HO.kickSync()` is
  a no-op in the demo (`HO.demo.active`, resolves `{}`): the demo has no heating sync, the server would refuse the request.
  Rule: a page change that follows a server-side switch of the session reloads straight away, it does not route first.

## Since 0.23.1

- **Demo in the page title instead of a bar:** in the demo every page title ends in "– DEMO" (`HO.demoTitle()` in `HO.go` and in
  the title of the home page, `overview.js` `setTitle`; class `.pt-demo`), the browser tab too (`HO.demoTitle(true)`). The bar
  `#demoBar` is gone; "Zurücksetzen" and "Demo beenden" are on the System page (`renderDemo` → `HO.demoAction`). Since 0.29.2 their
  clicks go through the one click handler of the page (`HO.pages.settings.render`): `renderDemo` set a handler of its own,
  which that one replaced right after – the buttons did nothing. Rule: the System page has exactly one `page.onclick`.
- **Tile "Externe Verbindungen" (System, eyebrow "Datenschutz") kept short:** per target a status dot instead of a badge
  (`.statusdot` green = `on`, yellow = `on_demand`, grey = `off`; the state text is its `aria-label`/tooltip), a short title, the
  purpose in one line and one line "Sendet … · <trigger> · zuletzt …"; the hosts are in the tooltip of the entry. The texts of the
  register are short phrases (`egress.REGISTRY`); a plugin's `desc` is split into title and purpose (`plugins._egress_title`:
  "Magenta-Sync: …" → title "Home Base: Magenta-Sync"; the plugin name loses its part in brackets, "Matter: Node.js laden"). `ui_system` checks dot, title length and full text width.
- **Heating page without a sync:** the sync line says "ComfyOS führt den Heizplan aus · Magenta-Sync aus" (`HO.syncLine`), below
  it a short note how the scheduler switches (`heating_scheduler.py`, `dev/docs/backend.md`). The old warning that schedules
  without the sync stay without effect is gone.

## Since 0.23

- **Demo home:** tile "Demo-Wohnung" under *System → Einstellungen* (`settings.js`: `demoCardHTML`, button `demoStart` →
  `HO.startDemo`, then a reload on the home page). In the demo `HO.demo.active` is true (`HO.refreshDemo` on boot), every page
  title says "– DEMO" (since 0.23.1; up to 0.23.0 a bar `#demoBar` above every page), the tab
  "Einstellungen" shows only the card of the demo with "Zurücksetzen" and "Demo beenden" (`renderDemo` – system tiles belong to the
  real home and are refused by the server anyway), "Ton dieses Rechners" is hidden (`media.js` `liveSupported`). `body.in-demo` is
  set for styles that need it.
- **Buttons:** kind label "Taster", icon `button`; the status line of a button device shows the last press for ten minutes
  ("An kurz · vor 5 s", `HO.notePress` on every live message `button`, `HO.buttonSeen`) – otherwise its number of buttons.
- **Ambient light:** sensors and motion detectors show it in their status line (`HO.lux`, "12 lx"); `illuminance` is a live field.
- **Flow editor:** field widget `button` (`WIDGETS.button`, `buttonsOf`) and the target filter `buttons` (only devices with buttons).

## Since 0.22.1

- **Language:** comments and file headers of the scripts are English; every text the user sees stays German for now
  (strings in the scripts, `index.html`, `flow_nodes.json`). An English interface comes later as localisation –
  do not translate interface strings in passing.
- **"Weitere Funktionen" in the device sheet (`overview.js`, `extrasHTML`/`bindExtras`):** capabilities with a `label`
  (plugin API revision 5) get a control by their `type` – switch (`bool`), number field with unit (`number`, `min`/`max`/`step`),
  selection (`enum`) or a button (`action`); a capability that is only readable shows its value. Changes go through
  `POST /api/devices/{id}/command` like every value. The big power button of the sheet only appears if the device can do
  `on` or has no further functions. Every yes/no value asks for confirmation before switching – it can be a door lock.
- **Forced redraw keeps the tab (`app.js`, `redrawPage()`):** the refresh button, the end of the test view and "retry"
  redraw the current page with its `HO.hashParams`. Before, `System?tab=plugins` fell back to the system settings and the
  tab button did nothing until a reload, because the hash had not changed.

## Since 0.22

- **Block "Wiedergabe" (`js/media.js`, `HO.media`):** speaker tiles on the home page (`#mediaBox`, block
  `media` with `needs: ['playing']`) – every device with the capability `playing`, no matter from which plugin. Per tile
  cover picture (only from `/api/media/image/…`, otherwise the symbol), room with group, track, artist, play/pause,
  track forward/back, volume with mute, "Favorit starten". Only what the device accepts is shown
  (`HO.caps.has(d, key, true)`); a locked device shows the padlock. Tapped values apply at once and for 3 s against
  older messages (`held` in `media.js`). `HO.media.handle(event, done)` carries out click and change – the
  home page calls it first in `page.onclick`/`page.onchange`; while the volume is being dragged, `partial()` does
  not rewrite the block (`sliding`). The same building block is in the device dialog (`#devMedia`) – a
  speaker never gets the on/off button there. Without speakers `#mediaBox` stays empty (and invisible).
- **State:** `HO.devState` shows "Spielt · Titel" or "Pausiert", `HO.devClass` reports `on` for a playing
  speaker (symbol in the floor plan and in lists). The small device tile in the room carries a playback button.
- **Style:** `.media-*` in `app.css` – grid instead of flex `gap`, so that `compat.css` stays untouched.

## Since 0.20.1

- **The tile grid holds its height (`HO.tileGrid`, `layout()`):** when the page rewrites the container, the
  tiles first lie loosely next to each other, and `layout()` empties it once more for distributing – measuring happens in between. Safari
  (iPhone, Mac) computes in the middle of that, the page was much shorter for a moment and jumped up as soon as one
  stood further down: on the home page with every live message of a device. Therefore `layout()` sets the last known height as `min-height`
  **first of all, before any measurement** (`lastHeight`, tracked by a `ResizeObserver`)
  and restores the scroll position. Whoever rebuilds `layout()`: measure nothing before the height is held
  (`ui_home` checks the scroll position in Chromium and WebKit).
- **System load with the share of ComfyOS:** `/api/system/info` delivers `cpu` = utilisation of all cores in percent
  (busy ticks from `/proc/stat`, Linux only, since 0.27.5) and `own` = `{cpu, ram, disk}` – CPU time of the
  service in percent of all cores (`time.process_time`), both measured over the same intervals from the start of the
  service and smoothed over one minute alike (`api/system._cpu`), the share never above the utilisation. The CPU bar
  shows the utilisation, the text names it with the load average (`12 % · Last 0.30 / 4 Kerne`); without `/proc/stat`
  the load stays the measure. Before 0.27.5 the bar was the load average – it counts waiting processes, not
  computing time, so on an idle machine the share of ComfyOS filled the whole bar. Further: its
  memory (`/proc/self/statm`, Linux only) and the space of its data, logs and backups (counted at most once per
  minute). In the tile the share lies hatched at the start of every bar (`.sys-own`); what the hatching means is said by
  a legend below the bars (`.sys-legend`) – nothing about it is written behind the individual bars.

## Since 0.20

- **Lower bound Safari 13 (iPadOS 13.4):** `tests/core/test_compat.py` forbids what is missing there (`inset`, `:is()`, `dvh`,
  `?.`, `??`, `replaceAll`, `scrollTo({…})` …). `user-select`, `backdrop-filter`, `appearance` always also come with
  `-webkit-`. Hover rules are in `@media (hover: hover)`. To the top of the page: `HO.toTop()`.
- **Safari up to 14.0 does not know distances in flex containers (`gap`).** `compat.js` measures that on start, sets
  `html.no-flexgap`, loads `compat.css` and marks elements next to plain text (`.fg-a`/`.fg-b`). `compat.css` is generated by
  `dev/make_compat_css.py` from `app.css` and the templates (lives in the repo; run it after changes to `gap` –
  otherwise `test_compat` reports it). Distances therefore **never as an inline style** but as a class (`.row.g2/.g6/.g8`).
  Reproducing on a new browser: `/?compat=nogap` (together with `tests/ui/ui_compat.py`).
- **Performance level `HO.perf`** (full or low power; `html.perf-low`): chosen under System → Diagnose, otherwise measured
  (weather effects) or assumed (browser without flex `gap`). Stored in the browser (`localStorage ho.perf`). Low power means:
  no blur behind surfaces, shadows in the floor plan without filters, weather effects with fewer pixels.
- **Diagnosis page `#diag` (`js/diag.js`):** browser, rendering (what is missing and how it is compensated), performance level
  with choice, frame rate probe, test area for pointer events. Link at the end of the system page.
- **Blocks (`js/blocks.js`; the classic view – the widget view of 0.24 has its own contract, `HO.widgets.register`):** `HO.blocks.register(id, {title, icon, needs, render, after})`,
  `HO.blocks.draw(id, el, ctx)`. The home page assembles `hero`, `planFoot`, `presence`, `stats`, `rooms` in a fixed order
  (`HOME_BLOCKS` in `overview.js`). `needs` names capabilities (`caps`), not plugins.
- **Only write what changes:** `HO.setHTML(el, html)` only writes when the HTML changed (or after an input in the
  element). That way `partial()` only redraws affected blocks; scroll positions and unfolded areas stay.
- **One source:** `HO.LIVE_FIELDS` (= `core.LIVE_FIELDS`, `test_style` section 6 compares), `HO.canControl(d)`,
  `HO.caps.has/devices`.
- **`app.css`** starts with a table of contents and the rules of the file.
- **Descriptions in the scripts:** every file starts with a header (purpose, public interface `HO.*`), every
  named function of five lines or more carries a comment directly above it that says what it does – not how.
  `test_style` section 7 reports every function without one. The loading order of the scripts is in `index.html`
  (`compat.js` first, then `core.js`, `blocks.js`, the pages, `app.js` last).
- **Tests:** `tests/ui/ui_compat.py` (position of all elements with and without flex `gap`), `ui_visual.py` (image comparison; reference from
  a second checkout: `python tests/ui/ui_visual.py <checkout> --save-ref`), `ui_camera.py`.

## Structure and rules

- **Frontend (`backend/app/static/js/`):** classic scripts `(function (HO) { ... })(window.HO)` on `window.HO` (loading order in `index.html`, `core.js` first). Cache busting through `?v=__V__` (set by `main.py`; include new static files & icon/theme/manifest with it on a version change). Use the helpers: `HO.api|icon|esc|toast|sheet|confirm|devClass|devState|devIssues|temp|debounce`; icons in `HO.iconPaths` (24×24). Keep generation guards (`gen`/`S.gen`) on timers. `HO.go` passes page parameters behind `?` in the hash (e.g. `#home?fx=rain`) through as `HO.hashParams` (since 0.16); a changed parameter re-renders the page. Styling: CSS variables from `app.css`, no new hex values – look, components and states are fixed in `dev/docs/design.md`. **Page headers (since 0.19.2):** home, scenes, heating plan, flow and system start with a header without a tile (`.section-head` with `h2`, a short explanation and buttons on the right – Import/Neu or columns/Anordnen); new pages likewise. **Horizontal rows** (`.chips.scroll`, `.wx-hours`) scroll with the mouse wheel and – since 0.19.2 – by dragging with the mouse button held (`lights.js`; from 5 px on it counts as dragging, the click afterwards is swallowed; not in `.fp-tray`). **Stored passwords (since 0.18):** fields show dots instead of being empty (`HO.pwAttrs(stored)`), reading happens with `HO.pwValue(field)` (`''` = unchanged) – the real value never leaves the server. **Grid:** system page in column stacks (`.mz`, see "Arranging tiles freely"), plugin tiles without a wrapper in between.
- **Live states in the UI:** as long as a page is connected by SSE, `live_loop` (`core.py`) reconciles the devices every ~3 s and only sends changes (`LIVE_FIELDS`). Add new device fields relevant for display there and in the SSE handlers of `overview.js` and `lights.js`. Motion keeps glowing in the UI for `HO.MOTION_HOLD` (60 s). **One connection for the whole app (since 0.19): `HO.live.on(fn)`** (returns the unsubscribe function) – never again `new EventSource` per page: on the iPhone (few connections per server) pages got stuck after switching quickly. The server notices a closed page after at most `STREAM_CHECK` seconds.
- **Page change without flicker (since 0.19):** home, scenes and heating draw at once from the last state on a change (`HO.state.overview` or `S.routines`) and then refresh in the background; the loading spinner only appears without a state. Pages trigger the heating sync through `HO.kickSync()` (never two requests at once). Whoever builds a new page: no blank picture between two pages, no permanent connection of its own, no request that stays open for long with a sluggish remote end.
- **Connection bubble (since 0.19.2, replaces the status dot at the top and the badges of the main tile):** at the top in the bar next to "Aktualisieren" (`#connPill`, `app.js` `HO.setConn(status)` / `HO.refreshConn()`; older callers with `setConn(true, …)` only trigger a reload) – since 0.19.3 plain: dot and "Online" (up to 0.23 "Live") if all switched-on services are connected, otherwise "Fehler" ("Nichts verbunden" without a plugin); the individual services are only in the `title`. Tap → System, tab "Plugins". Entries from `core.connection_items` in `core.system_status()["items"]` (`/api/status` and `ov.status`): per set-up plugin `live`/`ok`/`bad`, the heating sync (Magenta) if set up, and switched-on plugins that do not run (`error`). **Switched-off plugins do not count** (wish of the operator). `core.integrations()` = set-up plugins with `configured`/`connected`/`live`; `configured` = at least one plugin set up (otherwise the home page shows "Noch nichts verbunden"), `connected` = none of them is disconnected. After switching a plugin on/off or saving it, `plugins.js` calls `HO.refreshConn()`.
- **App icons:** PNGs in `static/img/` are generated from the SVGs with `dev/make_icons.py` (never replace by hand).
- **Power consumption (since 0.13.1):** `core.power_summary`/`power_rows` summarise the current state (`GET /api/power`), `history.record_power` writes watts per device to `logs/power` (JSONL per month, the same sampling rate as the heating history), `history.power_series` condenses them into windows of `BUCKET_SECONDS` (per device the mean of its readings in a window – since the audit of 20.12.2026; before, the highest one, which inflated the kWh of the 7- and 31-day views; `GET /api/power/series`, CSV through `/api/power/export` – both Pro feature `energy_analytics`). The line below the floor plan computes the sum in the browser from `ov.devices` so that it stays live over SSE. New log category ⇒ `paths.py`, `logstore._DIRS`/`MAX_BYTES`, backup export and log card in `events.js`.
- **Consumption since reset and today (since 0.16, `power_store.py` → `data/power.json`):** `{version: 1, reset_at, baselines, day, day_base, seen, estimate, estimate_day}`. `core._observe` calls `power_store.observe` for every device state fetched anyway (no request of its own). With a meter (`energy_kwh`) exact: reading − base; base = reading at the reset or when a device is first seen; day base = last reading before midnight (`seen` at the change of day). Without a meter (only `power_w`): watts × time between two queries, `estimated: true` (UI "≈"); gaps above `max(MAX_GAP, 2.5 × sampling interval)` and offline do not count – ComfyOS invents nothing. If a meter reading drops (the device reset its meter), the base is shifted, no jump. Writing: base changes at once, estimates at most every `SAVE_EVERY` s, `flush()` in `core.shutdown`. `POST /api/power/reset` (Basic, confirmation in the UI, event "Stromverbrauch zurückgesetzt"). `/api/power` delivers `since`, `kwh_since_reset`, `kwh_today`, `estimated` in total and per row; `/api/overview` delivers `power` for the tile ("Heute"). `/api/power/series` with `device_id` (several, ≤ `history.MAX_SERIES`) additionally delivers `series` per device – windows without a reading count as 0 W so that the series add up exactly to the sum `points`; window width by period (`history._bucket_for`). `power.json` is part of backup/moving package (afterwards `power_store.forget()`). Chart `HO.powerChart(el, points, {series, hidden, onToggle})`: sum as an area or one line per device in `--series-1…8` (fixed order by device name, the colour follows the device; at most 8), legend tappable, tooltip over all visible series. Tests: `tests/core/test_power.py`.
- **Heating plan import:** `heating_import.py`, endpoints `/api/heating/import|export` (never under `/api/routines/…` → route conflict). Page Heizplan (since 0.19.2): header without a tile with "Import" and "Neu" as for Flow, below it the tile with routine selection and active routine (`.hz-head`, `.hz-routine`).
