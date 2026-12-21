/* ComfyOS – effects on the floor plan: the weather around the house, light and sound inside (Pro: floorplan_weather;
   the effects of the devices – light of the lamps and sound waves, button "Effekte" – also run in Basic)
   A <canvas> above the floor plan SVG (pointer-events: none). The weather only happens OUTSIDE the building:
   after every frame rooms and walls are punched out again (destination-out) – inside there are neither particles
   nor lightning. Only then the inside layer is drawn (since 0.27, drawIndoor), each part clipped to its room and
   cut off at the walls: daylight, sunlight and moonlight that fall through the windows, and the sound waves of
   speakers that play. The building shadow stays in the SVG (floorplan.js). Outside, from bottom to top:
     daylight · snow cover/hoarfrost patches (with a faint mirror of the sky) · puddles in rain · sunlight as a
     gentle gradient from the sunny side (with dusk, heat) · cloud shadows (day) or cloud veil (night) · fog banks ·
     sun rays with the shadow shaft of the house · wind as a flow around the house · rain in two
     depths, every drop ends in a ripple · hail · snow in two depths · leaves in the wind ·
     hoarfrost glitter · thunderstorm. The stars (and the rare shooting star) show only in the reflections –
     in the puddles and in the ice – no longer in the sky above the plan (since 0.30).
   Day and night blend smoothly into each other (sun elevation from getSun); at night everything is dampened.

   HO.weatherFx.mount(container, {after, overscan, instant, getMask, getSun, getShift, getIndoor})
       -> {update(fx, {level}), redraw(), gesture(on), follow(), destroy(), animating}
     getMask()  = {box: {x, y, w, h}, polys: [[[x, y], …]], walls: [[[x, y], …]], wall: px,
                   view: {x, y, s} (plan unit -> pixel), shape: id of the building,
                   decks: [[[x, y], …]], covered: [[[x, y], …]]}   (CSS pixels of the canvas)
                   ground: {x0, y0, x1, y1} or null (plan units, since 0.33.3): all the ground that can ever come
                   into view – puddles and hoarfrost are laid out for it; without it for the image and the building
     overscan   = {l, t, r, b}: pixels the canvas reaches beyond the container on each side (since 0.32, per side
                  since 0.33.1; default none): mask and shift then count from the corner of the canvas, `box` is the
                  larger area. A moved image (follow) so has no empty edge. The controller's place(o) lays it anew.
                  Amounts and sizes stay those of the frame (`more`): a larger image holds more of everything.
                  decks = balconies and terraces of the floor shown, covered = what other floors build over. Both are
                  outside for the weather – rain, snow, light and wind pass over them, they are not punched out. Only
                  the puddles keep off them: a puddle lies on the ground, never on a balcony above it or under a roof.
     instant    = true: the image is there with the first update instead of fading in (since 0.33.4)
     getSun()   = {el: degrees, dir: [x, y] direction to the sun in the plan, north: degrees,
                   moon: {el, dir, phase 0…1} or null}
     getShift() = {k, x, y} or null: how the painted plan is moved and scaled right now during a gesture
     getIndoor() = {windows: [{a, b, n, room, open, glow}], doors: [{a, b, n, rooms}],
                  speakers: [{x, y, r, room, level}], lamps: [{id, x, y, room, shape, colors, level, effect, glow}],
                  bubbles: [{x, y, r}], symbols: [{x, y, key, rot, m, ax, ay}]} or null, in plan units:
                  a window from a to b, n = unit vector into its room, room = index into getMask().polys, open = share
                  of light its shutter lets through, glow = {img, x, y, w, h}: how its light spreads through the home
                  (opacity = share of the light that arrives, through open doors too); a door between two rooms that
                  light passes; a speaker that plays at x, y with the radius r of its symbol and its volume (level 0…1);
                  a lamp that shines (since 0.28): shape = {r} of its bubble or {rot, lw, lh, round, key, m, ax, ay} of
                  its plan symbol (m = scale, ax/ay = stretch of HO.planSymbolShape – since 0.29, the halo follows it),
                  colors = [[r, g, b], …] (several: a gradient or the members of a group), gmode = gradient mode of a
                  strip (since 0.30: pixelated/segmented modes show hard bands, mirrored runs out and back), level =
                  brightness 0…1, effect = running light effect or null, glow as at a window; bubbles and symbols stay
                  free at the end
   fx (from /api/weather) = {kind, cloud, rain, snow, fog, wind, gust, wind_dir, thunder, storm, hail, frost,
                             frost_level, heat, is_day}; fx.indoor_only = no weather is known, only the inside layer runs.
                             fx.fog is missing in older data: then the kind "fog" stands for 1.

   Inside (since 0.27): every window in an outer wall lets the sky light in by day, under any sky: a glow that spreads
   from the glass through the room and on through open doors, the way the heat map spreads warmth (computed by the
   floor plan, since 0.27.1) – indirect light, no ray. If the sun
   stands on its side, a patch of light lies on the floor – close to the window and short with a high sun, deep in
   the room with a low one (WINDOW_SILL/WINDOW_HEAD: the heights of the glass) –, softer and weaker under clouds;
   shafts of light stand in the air above it, the room gets a touch brighter around it (bounce) and the window
   blooms. In a clear night the moon does the same, far weaker and by its phase. A roller shutter shortens the patch
   from its far end and keeps the light out when closed. Rays exist only where sun or moon shine in directly. A speaker that plays sends rings that fade on their way; their strength follows a beat,
   so they do not march evenly. Nothing of this passes a wall: every part is clipped to the room it belongs to.
   Lamps (since 0.28): every lamp that shines lights the home in the colour it shines right now – from its bubble or
   from the whole of its plan symbol, through open doors like the window light, with a halo at its edge; changes
   ease, light effects flicker. Device bubbles and plan symbols always stay free: nothing of the inside layer lies on
   them.

   Margin around the house: precipitation, wind and light keep a narrow margin to the wall free (MARGIN). Clouds
   and fog lie flat over the surroundings and reach up to the wall – they are drawn onto the main image,
   everything with a margin onto a second image (in memory), which is punched out with a margin and then laid on top.
   Wind (a small flow computation since 0.19.1, see "Flow around the house"): from 10 km/h (WIND_FX_MIN) lines
   with a fading tail move in the wind direction and wrap around the building – faster at the flanks, calmer in
   the lee, where small vortices detach with more wind. More wind means more and faster lines, in
   gusts further ones join; one that runs towards a wall fades out before. From 15 km/h (LEAF_MIN) leaves in the
   accent colour drift along. Snow and leaves read the same field. Clouds move in the wind direction, a little slower
   than the lines; precipitation always falls from top to bottom and only leans with the wind. The effects
   influence each other: gusts (fx.gust) drive everything together, rain and fog dampen the wind lines, in
   snowfall they become drifting snow.
   Nothing jumps (since 0.20.1): if weather values or the size change, existing particles stay where they are –
   some are only added or dropped. The weather is attached to the plot: if the floor plan is moved or
   zoomed (gesture, buttons, new size), rain, snow, clouds, wind lines, puddles and stars move with the plan
   (carry) – they keep running and fill the whole frame; what is pushed out comes back in on the other
   side. The canvas itself stays in place for that, only its content and the punched-out house move along
   (economical devices: during the gesture the image stands still and moves as a whole, afterwards it lies right).

   Daylight (since 0.26.1): by day the whole surroundings are evenly brighter (sky light, dimmer under clouds and in
   precipitation) – no corner stays dark. The sunlight on top of it is a gentle gradient from the sunny side that never
   runs out to nothing – almost white at noon, a little warm with a low sun (--fx-sun mixed in, since 0.27.1 far less).
   How much of clouds, rays, stars and sunlight there is follows the cloud cover itself (fx.cloud), not the weather
   kind – nothing jumps between two kinds (since 0.27.1). Since 0.27.5 no effect asks for the kind any more: every one
   follows its own value, so all of them blend – sun rays in a shower, the moon through gaps in a storm, mist beside
   rain. What rain, snow, fog and a thunderstorm put in front of sun and moon is one value (veilOf, 0 = clear air).

   Sun rays (since 0.25, reworked in 0.26.1 and 0.27): shafts of light of different shapes (broad, split into
   filaments, fine, widening) and very different lengths, each with its own life – it reaches out while it fades in,
   shimmers, breathes in width, sways and fades out, then a new one appears elsewhere; below clouds they come and go
   faster and leave pauses. They fan out a little (RAY_FAN), carry a soft glow around their core, add up where they
   cross, and dust glints in them. They wander with the clouds across the light (rayDrift), on a clear day slowly
   with the haze (RAY_HAZE). The building throws a shadow shaft into them (shadeRays): a ray that hits the house
   does not continue behind it.

   Hoarfrost (frost, since 0.26.1; from 4 °C since 0.27, reworked in 0.27.1, smaller and finer since 0.30): an icy
   veil and soft patches of worn ice that grow into one sheet – cloudy, with bundles of fine scratches, splats and a
   speckle of crystals – lying fixed on the ground (like the puddles, never in the house, but on balconies), subtle,
   thinner on the sunny side of the house than in its shadow; and crystals that glint as small four-pointed stars –
   more in sunlight. A faint mirror of the sky lies on the ice (since 0.30): the same drifting clouds as in the
   puddles, far subtler, and at night the stars. fx.frost_level (0…1) thins it out in mild cold: only a hint of it
   at 4 °C, full at 0 °C.

   Puddles (reworked in 0.27 and 0.27.1): irregular with small pools beside them, never running into each other; wet
   ground is darker than dry, and the water mirrors the sky – clouds that drift through it with the wind, at night
   the stars and the rare shooting star (since 0.30), a few glints and a fine line along its edge; brighter by day,
   bright for a moment in lightning. A drop that lands in a puddle sends a wave across it that displaces the mirror
   image.

   Heat (fx.heat, since 0.27.1): the walls in the sun give their heat off – gently waving lines detach from them,
   drift away and dissolve (hotWalls).

   Performance (the tier "Voll" chosen by hand lifts all limits on the pace, see `full`): at most 30 frames/s, calm images (only clouds, fog, stars, hoarfrost, sun rays) 12 frames/s,
   devicePixelRatio ≤ 2, particles by area; if a device cannot keep up, the view regulates itself down (STEPS: first
   pixels, then frame rate and amount). Clouds, fog, puddles, hoarfrost and light shafts as pre-drawn images, the
   flow field is only recomputed if section or wind direction change (never per frame), pause with a
   hidden tab and out of sight, prefers-reduced-motion = one calm image without moving particles and without
   requestAnimationFrame (wind then as a few standing streamlines, the sun rays stand). Since 0.26.1 a clear day
   is no longer a single image: the sun rays live at the calm pace. */
(function (HO) {
  'use strict'
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  // economical devices (HO.perf, core.js): smaller flow grid, shorter tails, fewer ripples
  const OLD = !!(HO.perf && HO.perf.low)
  /* Steps of the self-regulation: every view measures how punctually its frames arrive and what drawing costs.
     If it cannot keep up, it goes back one step – first pixels, then frame rate and amount. The effects
     stay, they only become more economical. fps = frames per second with precipitation/wind, calm = with a calm image,
     dpr = highest pixel density, amount = share of the particles. Economical devices start at START_LOW. */
  const STEPS = [
    { fps: 30, calm: 12, dpr: 2, amount: 1 },
    { fps: 30, calm: 12, dpr: 1.25, amount: 0.8 },
    { fps: 24, calm: 8, dpr: 1, amount: 0.6 },
    { fps: 15, calm: 6, dpr: 1, amount: 0.4 }
  ]
  const START_LOW = 2
  /* The fast pace (since 0.30.3): a device that brings a frame to the screen cheaply runs at twice the frames – 60
     per second while something falls or flies, 30 for a calm image. A view starts at the plain pace of step 0 and
     switches to the fast one once its frames have proven cheap (FAST_LIMIT); it gives it up for good (until the page
     is loaded again) as soon as the frames arrive late or cost more than that. fastOk: null = not yet known, true =
     proven on this device (later views start fast), false = too dear. More frames only where they cost little. */
  const FAST = { fps: 60, calm: 30 }
  /* No fixed limit (since 0.31, wish of the operator): with the tier "Voll" chosen by hand under System → Diagnose
     (HO.perf.unlimited) no pace is prescribed and nothing steps back in quality (STEPS) – a view draws as often as
     the device can afford, up to every frame of the screen (FULL_FPS is the ceiling). Since 0.31.2 "can afford" is
     measured: 0.31.0 drew every frame of the screen whatever it cost, which took the page's time – on a phone the
     plan itself, zooming most of all, dropped to half its frames (dev/perf.md, "0.31.2"). Now the frames of the
     weather may take FULL_SHARE of the time at rest; during a gesture the same rules hold as for every tier
     (GESTURE_SHARE, the beat of the screen), only without the ceiling of the fast pace. Read live, so the choice
     applies at once. Reduced motion still wins. */
  const FULL_FPS = 120, FULL_SHARE = 0.5
  const full = () => !REDUCED && !!(HO.perf && HO.perf.unlimited)
  let fastOk = OLD || REDUCED ? false : null
  let fastAgain = 0               // when a device that lost the fast pace is asked again (ms, 0 = not waiting; FAST_RETRY)
  /* During a gesture a frame is dearer than at rest (the plan lies moved below the canvas and has to be put together
     with it anew): the animation keeps running, at most as fast as lets the frames take GESTURE_SHARE of the time –
     measured per view while it happens –, never slower than GESTURE_MIN frames per second. A second measure is the
     beat of the screen itself: if its frames come later than at rest (by GESTURE_LATE), the weather draws fewer
     frames until the plan moves smoothly again, and more again when there is room. */
  // Before the first frame of a gesture is measured its cost is taken as GESTURE_GUESS times a frame at rest.
  const GESTURE_SHARE = 0.3, GESTURE_MIN = 2, GESTURE_LATE = 1.2, GESTURE_GUESS = 3.5
  const TRAIL_STEP = 1 / 30       // s: a wind line adds a point to its tail this often – its length does not depend on the pace
  const LAG_LIMIT = 1.4      // frames arrive 40 % later than planned on average
  // Drawing itself may take at most a quarter of the time between two frames. Only the time in the script is
  // measured; transferring the image to the screen costs the browser about as much again afterwards –
  // together a good half of the time is left for everything else (controls, live messages).
  const COST_LIMIT = 0.25
  // Since 0.30.3 the view also measures what the browser needs after the script to bring the frame to the screen
  // (painting, handing the canvas over – without a graphics card that is most of a frame): script and that together
  // may take at most SHOW_LIMIT of the time between two frames, and the fast pace only stays below FAST_LIMIT.
  const SHOW_LIMIT = 0.5, FAST_LIMIT = 0.2
  const CHECK_EVERY = 30     // frames between two checks
  const WARM_FRAMES = 20, FAST_STRIKES = 2   // frames of a new view that are not judged; checks in a row that end the fast pace
  const FAST_RETRY = 30000   // ms after which a device that lost the fast pace is asked again (up to 0.33.1: never, until the page was loaded anew)
  const MARGIN = 7, FEATHER = 6   // px: free margin around the building and width of the soft transition
  const WIND_FX_MIN = 10 / 80     // fx.wind ist km/h ÷ 80 (weather.WIND_MAX_KMH): Windlinien ab 10 km/h
  const LEAF_MIN = 15 / 80        // leaves from 15 km/h
  const LEAF_SLOWEST = 0.55, LEAF_BEND = 2.6   // a leaf's least pace (share of the free wind); bend of its way (rad/s) that makes it whirl
  const LEAF_ALPHA = 0.68         // leaves in the accent colour, as dampened as the warmest place of the heat map (HEAT_MAX)
  const CLOUD_PACE = 0.65         // clouds move a little slower than the wind lines
  const RAY_SIDE_MIN = 0.35       // sun rays always wander at least this share of the cloud pace across the light
  const RAY_HAZE = 0.3            // on a clear day they wander only with the haze: this share of the cloud pace
  const FROST_UNIT = 0.36         // in the hoarfrost image the radius 1 corresponds to this share of the image edge
  // opacity of the hoarfrost patches and of the puddles with all that happens in them: both only accompany the floor
  // plan, they never draw the eye away from it (since 0.27.1)
  const FROST_ALPHA = 0.26, PUDDLE_ALPHA = 0.6
  // the ice mirrors the sky (since 0.30): overall strength of the glaze, share of the clouds in it – far fainter
  // than a puddle, only a hint; at night the stars show in it (and in the puddles – nowhere else)
  const FROST_MIRROR = 0.3, FROST_MIRROR_CLOUD = 0.5
  const RAY_FAN = 0.07            // the sun rays fan out: turn (radians) of a ray at the edge of the frame against the light
  // light through a window, in grid cells: the glass reaches from WINDOW_SILL to WINDOW_HEAD above the floor, the
  // patch of light ends at the latest WINDOW_REACH behind the wall; WINDOW_LIGHT = opacity of the patch in full sun
  const WINDOW_SILL = 0.35, WINDOW_HEAD = 1.9, WINDOW_REACH = 7, WINDOW_LIGHT = 0.34
  // the glow a window spreads through the home (getIndoor: glow): opacity at the glass for the full light of the sky
  // and what direct sun adds to it
  const GLOW_SKY = 0.2, GLOW_SUN = 0.2
  const MOON_LIGHT = 0.3          // light of the full moon compared to the sun (what the eye makes of it, not the physics)
  const MOON_TRACE = 0.02         // moonlight weaker than this is none (stats.moon stays 0)
  const PANE_W = 64, PANE_H = 128 // size of the image of a light patch
  // sound waves: rings under way at once, seconds one travels and beat that shapes them – each from the quietest
  // to the loudest speaker; grid cells a ring travels
  const SOUND_RINGS = [3, 4], SOUND_PERIOD = [5.6, 4], SOUND_BPM = [52, 76], SOUND_REACH = [0.9, 3.8]
  /* The image has at most this many pixels (since 0.33.2). What a frame costs after the script grows with the pixels
     of the canvas: Firefox on a large screen showed 60 frames/s up to about 8 megapixels, 51–55 with 11 and 17–30
     with 20 (dev/perf.md, "0.33.2") – the script itself took 1 ms in every case. A larger image is drawn at a lower
     density; the floor plan keeps its overscan within the same budget (HO.weatherFx.PIXELS, floorplan.js fxOverscan). */
  const PIXELS = 7e6
  /* Line segments per stroke call (since 0.33.2). Firefox draws a path of a few hundred segments in software and
     fetches the whole canvas from the graphics card for it: the wind lines of a storm as one path per brightness cost
     16–25 ms per frame, in batches of 150 they cost nothing; with 400 they were slow again (dev/perf.md, "0.33.2"). */
  const LINE_BATCH = 100
  const ARC_BATCH = 40             // … and circles per fill or stroke call (a circle is several curve segments)
  const SOUND_FPS = 30            // frames per second while only sound waves move (since 0.28; 20 up to 0.33.1 – the rings stepped visibly)
  // light of the lamps (since 0.28): opacity of the light where it leaves a lamp at full brightness, of the halo right
  // at its bubble or symbol and its width in grid cells, seconds a change of colour or brightness takes, how much the
  // daylight takes away from it. Since 0.30.1 the halo is faint and the light itself stronger (wish of the operator:
  // the bright rim read as a second lamp, the glow in the room was hardly there). Since 0.30.3 a change eases in a
  // good third of a second (LAMP_EASE 0.45 → 0.12 – it is a time constant) and at the quick pace: the plan follows
  // the colour wheel at once
  const LAMP_LIGHT = 0.52, LAMP_HALO = 0.16, LAMP_HALO_W = 0.9, LAMP_EASE = 0.12, LAMP_DAY = 0.35
  /* Light is cast (since 0.33, castField): how far it reaches, in grid cells – half of it is left after `half`, it
     ends at `reach` –, and the share of it that fills the room of its source evenly, whatever stands in the way
     (what walls and ceiling throw back: no corner of a lit room is black). A lamp shines from its symbol or from a
     small disc in its bubble (LAMP_SEED). GLASS = share of the light a window pane lets through; LAMP_OUT = how
     strong what leaves the house lies on the ground outside (a faint glow around a lit window). */
  const LAMP_HALF = 1.6, LAMP_R = 7, LAMP_SEED = 0.3, LAMP_AMBIENT = 0.3, LAMP_OUT = 0.6
  const WINDOW_HALF = 3.2, WINDOW_R = 12, WINDOW_AMBIENT = 0.45
  const GLASS = 0.7
  const FALL_MAX = 24             // images of how light fades around a source kept, one per shape (falloffOf)
  // a Hue effect on a gradient strip (since 0.30.2): pixels it is played over (from the gradient points of the strip,
  // at least and at most) and how often per second the pattern moves on
  const EFFECT_PIXELS = [5, 9], EFFECT_RATE = 8
  const EDDY_MIN = 0.15           // Wirbel im Windschatten ab ~12 km/h, voll ab ~50 km/h
  const FLOW_CELLS = OLD ? 1400 : 2800   // flow grid: at most this many cells
  const TRAIL = OLD ? 8 : 12      // points in the tail of a wind line
  const SHADES = 5                // brightness levels of the tails (one stroke call per level)
  const FADE_OUT = 0.4            // s: a wind line running towards a wall fades out for this long
  const RINGS = 5                 // brightness levels of the ripples (one stroke call per level)
  const MAX_RIPPLES = OLD ? 180 : 640
  const PUDDLE_UNIT = 0.27        // in the puddle image the radius 1 corresponds to this share of the image edge
  // what weather stands between sun or moon and the ground (since 0.27.5): share of the light rain, snow and fog at
  // full strength take away; a thunderstorm darkens on top of that
  const VEIL_RAIN = 0.55, VEIL_SNOW = 0.6, VEIL_FOG = 0.9, VEIL_THUNDER = 0.4
  const TAU = Math.PI * 2
  const SHAFT_TURN = Math.PI / 360     // the shadow shafts in the sun rays are drawn anew per half a degree the light turns
  const STENCIL_PIXELS = 4e6          // a stencil (shape punched out of the image) has at most this many pixels
  // … reaches beyond the frame by this share of its shorter side, and moves along with a gesture within this zoom
  const STENCIL_PAD = 0.25, STENCIL_ZOOM = [0.75, 1.6]
  const GLAZE_PIXELS = 3e6            // the layers of the mirror on the hoarfrost have at most this many pixels
  const DISC_MAX = 32                 // images of a round glow kept, one per colour (disc)
  let discs = {}, discCount = 0
  const CUT_STEP = 1.12, CUT_MAX = 96   // silhouettes of plan symbols: a new image per this step of scale; at most this many kept
  // frames = drawn animation frames (UI test: with reduced motion it stays 0); wisps = wind lines,
  // cells/solid = cells of the flow grid and those of them that are building, builds = how often the field was computed
  // step = step of the self-regulation of the view drawn last (0 = full); leaves, puddles, ripples = leaves,
  // puddles, ripples in the last frame; rays = sum of the brightness of the sun rays visible right now,
  // blocked = parts of the building that throw a shadow shaft into them, frost = hoarfrost patches in the last frame
  // windows = windows that let light in (sky, sun or moon), beams = of them with a patch of sun- or moonlight,
  // moon = strength of the moonlight (0…1), sound = speakers that send waves, doors = doors light passes through,
  // casts = how often the light of a source was cast anew (since 0.33: a lamp moved, a door opened, a wall changed),
  // haze = lines of heat that rise from the walls in the sun, lamps = lamps that shine (since 0.28), symbols = plan
  // symbols left free; drawMs/indoorMs = moving average of the time a frame takes in the script, all of it and the
  // inside layer (ms, since 0.28 – dev/measure.py reads them); fast = the view drawn last runs at the fast pace (FAST);
  // moveFps/moveMs = the pace found for gestures (0 = no limit needed) and what a frame costs during one (ms)
  const stats = { fast: false, moveFps: 0, moveMs: 0, frames: 0, wisps: 0, cells: 0, solid: 0, builds: 0, step: 0, leaves: 0, puddles: 0, ripples: 0, rays: 0,
    blocked: 0, frost: 0, windows: 0, beams: 0, moon: 0, sound: 0, doors: 0, casts: 0, haze: 0, lamps: 0, symbols: 0, drawMs: 0, indoorMs: 0, showMs: 0 }
  const rnd = (a, b) => a + Math.random() * (b - a)
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

  /* ---------- Cast light (since 0.33) ----------
     Up to 0.32 the light of a lamp or a window followed the path through the rooms on a coarse grid; scaled up, the
     grid showed as light on the far side of walls and as steps along them. Now light is cast the way a top-down game
     does it: from a point everything is lit that it sees. The floor plan hands over what stands in the way (`cast`:
     solid = wall segments without open doors and passages, glass = windows, rooms = the room areas; plan units). */

  // What the point (px, py) sees: the polygon up to the nearest segment in every direction, at most `far` away
  // (a square around the point). A ray goes to both ends of every segment and just past them on either side; points
  // in a line are dropped. Counter-clockwise by angle, so several of them add up to one area (non-zero rule).
  function visible(px, py, segs, far) {
    const list = segs.concat([[px - far, py - far, px + far, py - far], [px + far, py - far, px + far, py + far],
      [px + far, py + far, px - far, py + far], [px - far, py + far, px - far, py - far]])
    const angles = []
    for (const s of list) {
      for (let k = 0; k < 4; k += 2) { const a = Math.atan2(s[k + 1] - py, s[k] - px); angles.push(a - 1e-4, a, a + 1e-4) }
    }
    angles.sort((a, b) => a - b)
    const pts = []
    let before = -9
    for (const a of angles) {
      if (a - before < 1e-6) continue
      before = a
      const dx = Math.cos(a), dy = Math.sin(a)
      let best = Infinity
      for (const s of list) {
        const ex = s[2] - s[0], ey = s[3] - s[1], den = dx * ey - dy * ex
        if (Math.abs(den) < 1e-12) continue
        const wx = s[0] - px, wy = s[1] - py, t = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den
        if (t > 1e-7 && t < best && u >= -1e-7 && u <= 1 + 1e-7) best = t
      }
      if (best < Infinity) pts.push([px + dx * best, py + dy * best])
    }
    const out = []
    for (let i = 0; i < pts.length; i++) {
      const a = out.length ? out[out.length - 1] : pts[pts.length - 1], b = pts[i], c = pts[(i + 1) % pts.length]
      if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-5) out.push(b)
    }
    return out
  }
  // Is the point inside the polygon?
  function within(poly, x, y) {
    let hit = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j]
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit
    }
    return hit
  }
  // The polygon in the sense of rotation of `visible` (a copy if it has to be turned round).
  function turned(poly) {
    let area = 0
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) area += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]
    return area >= 0 ? poly : poly.slice().reverse()
  }
  // Does the way from (x1, y1) to (x2, y2) cross one of the segments?
  function barred(x1, y1, x2, y2, segs) {
    const dx = x2 - x1, dy = y2 - y1
    for (const s of segs) {
      const ex = s[2] - s[0], ey = s[3] - s[1], den = dx * ey - dy * ex
      if (Math.abs(den) < 1e-12) continue
      const wx = s[0] - x1, wy = s[1] - y1, t = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true
    }
    return false
  }
  let falls = {}, fallCount = 0
  /* How light fades around its source: an image cw × ch for an area w × h (grid cells) in which the source is the
     line from (ax, ay) to (bx, by), r0 thick – a point for a bubble, the length of a light bar. Full at the source,
     half after `half` cells, gone at `reach`. Kept per shape; the place of a source does not matter. */
  function falloffOf(ax, ay, bx, by, r0, half, reach, cw, ch, w, h) {
    const key = [Math.round((bx - ax) * 50), Math.round((by - ay) * 50), r0, half, reach, cw, ch].join('|')
    if (falls[key]) return falls[key]
    if (fallCount >= FALL_MAX) { falls = {}; fallCount = 0 }
    const cv = document.createElement('canvas')
    cv.width = cw; cv.height = ch
    const g = cv.getContext('2d'), img = g.createImageData(cw, ch), ex = bx - ax, ey = by - ay, len2 = ex * ex + ey * ey
    for (let y = 0; y < ch; y++) {
      const py = (y + 0.5) * h / ch - ay
      for (let x = 0; x < cw; x++) {
        const px = (x + 0.5) * w / cw - ax, along = len2 > 1e-9 ? clamp((px * ex + py * ey) / len2, 0, 1) : 0
        const d = Math.max(0, Math.hypot(px - ex * along, py - ey * along) - r0), at = (y * cw + x) * 4
        img.data[at] = img.data[at + 1] = img.data[at + 2] = 255
        const end = 1 - (d / reach) * (d / reach)
        img.data[at + 3] = d < reach ? Math.round(255 * end * end / (1 + (d / half) * (d / half))) : 0
      }
    }
    g.putImageData(img, 0, 0)
    fallCount++
    return (falls[key] = cv)
  }
  /* The light of one source as an image (white, its opacity = how much light arrives) with its place in plan
     units: {img, x, y, w, h, out}. src = {ax, ay, bx, by, r0 – the
     source as a line with a thickness –, pts = points of the source the light is cast from, room = index of its room,
     half, reach, amb, res = pixels per grid cell}. From every point the area it sees is added in equal shares – a
     shadow edge gets its soft half shadow from that, sharp close to the wall that throws it and wider further away.
     Through glass less arrives (GLASS). The room of the source gets the share `amb` everywhere. The edge along a
     wall is part of the image (since 0.33.2): its grain follows the scale of the screen (castRes), and a hairline is
     taken out along every solid wall, so that scaling the image up carries no light to the far side – the drawn wall
     covers the line. Up to 0.33.1 the frame cut every image to an outline instead: one clip per lamp and frame, and
     Firefox prepares each clip for the whole canvas (dev/perf.md, "0.33.2"). out = light leaves the house (a window, an open front door).
     `cv` is the canvas to draw into (kept by the caller, so moving a lamp makes no new one). */
  function castField(src, cast, cv) {
    const { ax, ay, bx, by, r0, half, reach, res, amb } = src
    const ext = reach + r0, x0 = Math.min(ax, bx) - ext, y0 = Math.min(ay, by) - ext
    const w = Math.abs(bx - ax) + 2 * ext, h = Math.abs(by - ay) + 2 * ext
    const cw = Math.max(2, Math.round(w * res)), ch = Math.max(2, Math.round(h * res)), sx = cw / w, sy = ch / h
    const mx = (ax + bx) / 2, my = (ay + by) / 2, far = ext + Math.hypot(bx - ax, by - ay)
    const close = s => Math.max(s[0], s[2]) >= mx - far && Math.min(s[0], s[2]) <= mx + far && Math.max(s[1], s[3]) >= my - far && Math.min(s[1], s[3]) <= my + far
    const solid = cast.solid.filter(close), glass = cast.glass.filter(close), all = glass.length ? solid.concat(glass) : solid
    const room = cast.rooms[src.room] && cast.rooms[src.room].length >= 3 ? turned(cast.rooms[src.room]) : null
    // a point right on a wall would see both sides of it: it steps back into the room of the source
    const settle = p => {
      for (const s of all) {
        const ex = s[2] - s[0], ey = s[3] - s[1], len = Math.hypot(ex, ey)
        if (len < 1e-6) continue
        const along = ((p[0] - s[0]) * ex + (p[1] - s[1]) * ey) / (len * len)
        if (along < -0.05 || along > 1.05) continue
        const off = ((p[0] - s[0]) * ey - (p[1] - s[1]) * ex) / len
        if (Math.abs(off) >= 0.08) continue
        const step = q => [p[0] + ey / len * q, p[1] - ex / len * q], one = step(0.08 - off), other = step(-0.08 - off)
        return !room || within(room, one[0], one[1]) === within(room, other[0], other[1]) ? (off >= 0 ? one : other) : within(room, one[0], one[1]) ? one : other
      }
      return p
    }
    const mid = settle([mx, my])
    let pts = src.pts.map(settle).filter(p => !barred(mid[0], mid[1], p[0], p[1], all))
    if (!pts.length) pts = [mid]
    const g = cv.getContext('2d')
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
    g.clearRect(0, 0, cw, ch)
    // first how much of the source every place sees (shares add up), then all of it times the fade
    g.globalCompositeOperation = 'lighter'; g.fillStyle = '#fff'
    // add an area with its share of the light
    const lay = (poly, share) => {
      if (poly.length < 3 || share <= 0) return
      g.globalAlpha = share
      g.beginPath(); g.moveTo((poly[0][0] - x0) * sx, (poly[0][1] - y0) * sy)
      for (let i = 1; i < poly.length; i++) g.lineTo((poly[i][0] - x0) * sx, (poly[i][1] - y0) * sy)
      g.closePath(); g.fill()
    }
    const share = (1 - (room ? amb : 0)) / pts.length
    if (room) lay(room, amb)
    for (const p of pts) {
      const through = visible(p[0], p[1], solid, far)
      if (glass.length) { lay(visible(p[0], p[1], all, far), share * (1 - GLASS)); lay(through, share * GLASS) } else lay(through, share)
    }
    g.globalCompositeOperation = 'destination-in'; g.globalAlpha = 1
    g.drawImage(falloffOf(ax - x0, ay - y0, bx - x0, by - y0, r0, half, reach, cw, ch, w, h), 0, 0)
    // the hairline along every solid wall (filled, not stroked: see the rules for Firefox at the head of the file)
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'
    g.beginPath()
    for (const q of solid) {
      const qx = (q[0] - x0) * sx, qy = (q[1] - y0) * sy, ex = (q[2] - q[0]) * sx, ey = (q[3] - q[1]) * sy, len = Math.hypot(ex, ey)
      if (len < 1e-6) continue
      const nx = -ey / len * CAST_LINE, ny = ex / len * CAST_LINE, tx = ex / len * CAST_LINE, ty = ey / len * CAST_LINE
      g.moveTo(qx - tx + nx, qy - ty + ny); g.lineTo(qx + ex + tx + nx, qy + ey + ty + ny)
      g.lineTo(qx + ex + tx - nx, qy + ey + ty - ny); g.lineTo(qx - tx - nx, qy - ty - ny); g.closePath()
    }
    g.fill('nonzero')
    g.globalCompositeOperation = 'source-over'
    stats.casts++
    return { img: cv, x: x0, y: y0, w, h, out: glass.length > 0 || !!cast.leaky }
  }
  /* Pixels per grid cell of a cast image, for a plan drawn at `scale` pixels per cell: about a third of the screen's
     grain in four steps (the image is scaled up at most three to five times – its soft edge then stays under the
     drawn wall), half of that for the wide, soft light of a window. Steps, so that zooming casts anew only now and then. */
  const castRes = (wide, scale) => {
    const want = (scale || 0) / 3, step = want > 48 ? 64 : want > 32 ? 48 : want > 20 ? 32 : 20
    return (HO.perf && HO.perf.low ? 0.65 : 1) * (wide ? step / 2 : step)
  }
  const CAST_LINE = 0.75      // pixels of a cast image taken out on either side of a solid wall (castField)
  // points of a source to cast from: the middle and a ring of four around it …
  const ringOf = (x, y, r) => [[x, y], [x + r, y + r], [x - r, y + r], [x - r, y - r], [x + r, y - r]]
  // … or `n` points along the line from a to b
  const rowOf = (ax, ay, bx, by, n) => { const list = []; for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0.5; list.push([ax + (bx - ax) * t, ay + (by - ay) * t]) } return list }
  // A lamp as a source (getIndoor: lamps): its bubble shines from a small disc, a plan symbol from its whole shape –
  // a light bar along its length.
  function lampSource(l, res) {
    const s = l.shape, base = { room: l.room, half: LAMP_HALF, reach: LAMP_R, amb: LAMP_AMBIENT, res }
    if (s.r != null) return Object.assign(base, { ax: l.x, ay: l.y, bx: l.x, by: l.y, r0: LAMP_SEED, pts: ringOf(l.x, l.y, 0.16) })
    const a = (s.rot || 0) * Math.PI / 180, long = Math.max(s.lw, s.lh), r0 = Math.min(s.lw, s.lh), reachOut = long - r0
    if (reachOut < 0.15) return Object.assign(base, { ax: l.x, ay: l.y, bx: l.x, by: l.y, r0, pts: ringOf(l.x, l.y, Math.min(0.16, r0 * 0.5)) })
    const ux = (s.lw >= s.lh ? Math.cos(a) : -Math.sin(a)) * reachOut, uy = (s.lw >= s.lh ? Math.sin(a) : Math.cos(a)) * reachOut
    return Object.assign(base, { ax: l.x - ux, ay: l.y - uy, bx: l.x + ux, by: l.y + uy, r0,
      pts: rowOf(l.x - ux, l.y - uy, l.x + ux, l.y + uy, clamp(Math.round(reachOut * 4) + 1, 3, 7)) })
  }
  // A window as a source of the light of the sky (getIndoor: windows): the glass, seen from just inside the room.
  function windowSource(w, res) {
    const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], len = Math.hypot(dx, dy) || 1, inset = Math.min(0.2, len * 0.2) / len
    const ax = w.a[0] + dx * inset + w.n[0] * 0.15, ay = w.a[1] + dy * inset + w.n[1] * 0.15
    const bx = w.b[0] - dx * inset + w.n[0] * 0.15, by = w.b[1] - dy * inset + w.n[1] * 0.15
    return { ax, ay, bx, by, r0: 0.05, room: w.room, half: WINDOW_HALF, reach: WINDOW_R, amb: WINDOW_AMBIENT, res,
      pts: rowOf(ax, ay, bx, by, clamp(Math.round(len * 2) + 1, 3, 5)) }
  }

  /* The outline of a plan symbol as canvas paths (since 0.28), to punch it out of the inside layer – bubble and symbol
     always lie on top – and to lay the halo of a lamp along it. Since 0.29 it comes from HO.planSymbolShape (the
     symbol in its smart stretch, every part one path; floorplan_symbols.js) and is kept on that shape, which is
     remembered per key and stretch: [{p: Path2D, fill, body}] – `fill` = a body, face or ink mark, a line (class l)
     is only stroked; `body` = a part without a class (the outline the halo follows). null without Path2D or for a drawing it cannot read (the caller then uses the box of the symbol). */
  function symbolShape(key, ax, ay) {
    const shape = HO.planSymbolShape && HO.planSymbolShape(key, ax, ay)
    if (!shape) return null
    if (shape.paths === undefined) {
      shape.paths = null
      if (shape.parts && typeof Path2D === 'function') {
        try { shape.paths = shape.parts.map(part => ({ p: new Path2D(part.d), fill: part.cls !== 'l', body: !part.cls })) } catch (e) { shape.paths = null }   // box instead
      }
    }
    return shape.paths
  }
  // A small number from a text that stays the same (phase of the flicker of a lamp).
  const phaseOf = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973; return h / 9973 * TAU }

  /* Previews (owner/development): the eight weather kinds of the backend (fx.kind) and their overlays */
  const BASE = { cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0.15, wind_dir: 250, thunder: false, storm: false, hail: false, frost: false, heat: 0 }
  const PRESETS = {
    clear: { cloud: 0.05, wind: 0.1 },
    partly: { cloud: 0.5, wind: 0.2 },
    overcast: { cloud: 0.95, wind: 0.1 },
    fog: { cloud: 1, fog: 1, wind: 0.05 },
    drizzle: { kind: 'rain', cloud: 0.85, rain: 0.15, wind: 0.1 },
    rain: { cloud: 0.9, rain: 0.6, wind: 0.35 },
    sleet: { kind: 'rain', cloud: 0.95, rain: 0.4, snow: 0.35, wind: 0.3 },
    snow: { cloud: 0.9, snow: 0.6, wind: 0.15, wind_dir: 20 },
    breeze: { kind: 'partly', cloud: 0.4, wind: 0.55 },
    storm: { cloud: 0.7, rain: 0.35, wind: 0.95, wind_dir: 260, storm: true },
    thunder: { cloud: 1, rain: 0.7, wind: 0.5, wind_dir: 230, thunder: true },
    hail: { kind: 'thunder', cloud: 1, rain: 0.5, wind: 0.5, wind_dir: 230, thunder: true, hail: true },
    frost: { kind: 'clear', cloud: 0.1, wind: 0.1, frost: true },
    heat: { kind: 'clear', cloud: 0.05, wind: 0.1, heat: 0.8 }
  }
  const KINDS = Object.keys(PRESETS)
  const LABELS = { clear: 'Klar', partly: 'Teilweise bewölkt', overcast: 'Bedeckt', fog: 'Nebel', drizzle: 'Nieselregen', rain: 'Regen',
    sleet: 'Schneeregen', snow: 'Schnee', breeze: 'Windig', storm: 'Sturm', thunder: 'Gewitter', hail: 'Gewitter mit Hagel',
    frost: 'Frost', heat: 'Hitze' }
  // Weather of a preview: the name of a weather kind or – for check images (dev/fx_shots.py) – an object
  // {base: 'rain', rain: 1, wind: 0.5, …} that replaces single values of the weather kind.
  function preset(name, isDay) {
    const custom = name && typeof name === 'object' ? name : null, base = custom ? custom.base || 'clear' : name
    if (!PRESETS[base]) return null
    return Object.assign({}, BASE, { kind: base }, PRESETS[base], custom, { is_day: isDay !== false, preview: true })
  }

  // Read the colours of the effects from the CSS variables (with defaults if one is missing).
  function tokens() {
    const cs = getComputedStyle(document.documentElement), v = n => (cs.getPropertyValue(n) || '').trim()
    return { rain: v('--fx-rain') || '#c2c0c8', snow: v('--fx-snow') || '#f2f1f4', light: v('--fx-light') || '#f2f1f4',
      cloud: v('--fx-cloud') || '#0e0e11', leaf: v('--fx-leaf') || '#109482', flash: v('--fx-flash') || '#f2f1f4',
      fog: v('--fx-fog') || '#c2c0c8', star: v('--fx-star') || '#f2f1f4', sun: v('--fx-sun') || '#f2b33d',
      moon: v('--fx-moon') || '#c2c0c8', sound: v('--fx-sound') || '#61d1c2' }
  }
  // token -> "r,g,b": gradients thus fade out in the same colour (not through black)
  const rgbCache = {}
  // Convert a CSS colour into red/green/blue (through a 1-pixel canvas, remembered per colour).
  function rgb(color) {
    if (rgbCache[color]) return rgbCache[color]
    const c = document.createElement('canvas')
    c.width = c.height = 1
    const g = c.getContext('2d')
    g.fillStyle = color; g.fillRect(0, 0, 1, 1)
    const d = g.getImageData(0, 0, 1, 1).data
    return (rgbCache[color] = d[0] + ',' + d[1] + ',' + d[2])
  }
  const rgba = (color, a) => 'rgba(' + rgb(color) + ',' + a + ')'
  const mixCache = {}
  // Mix two CSS colours (w = share of the second, 0…1) – for the warm tint of the sunlight; remembered per combination.
  function mix(a, b, w) {
    const key = a + '|' + b + '|' + w
    if (mixCache[key]) return mixCache[key]
    const p = rgb(a).split(',').map(Number), q = rgb(b).split(',').map(Number)
    return (mixCache[key] = 'rgb(' + p.map((v, i) => Math.round(v + (q[i] - v) * w)).join(',') + ')')
  }
  // Bring a list to n entries: existing ones stay where they are – if only the strength of the weather changes,
  // nothing jumps; particles are added or the last ones drop out.
  function fit(list, n, make) {
    if (list.length > n) list.length = n
    for (let i = list.length; i < n; i++) list.push(make(i))
    return list
  }
  /* Add a line of width 2·r with round joins and ends to the path of `c` – as areas to fill: a circle on every point
     and a rectangle along every piece, all with the same sense of rotation, so the nonzero rule fills their union
     once (a `globalAlpha` below 1 takes away evenly, like one stroke). Since 0.32.3 everything that is punched out of
     the image (destination-out) is filled and never stroked: Firefox draws a stroke with that operation in software
     and fetches the whole canvas from the graphics card for it – 460 ms per frame on a large screen, where the same
     shape filled costs nothing measurable (dev/perf.md, "0.32.3"). */
  function thick(c, pts, closed, r) {
    const n = pts.length
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = i + 1 < n ? pts[i + 1] : closed ? pts[0] : null
      c.moveTo(a[0] + r, a[1]); c.arc(a[0], a[1], r, 0, TAU)
      if (!b) continue
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy)
      if (len < 1e-6) continue
      const nx = -dy / len * r, ny = dx / len * r
      c.moveTo(a[0] + nx, a[1] + ny); c.lineTo(a[0] - nx, a[1] - ny); c.lineTo(b[0] - nx, b[1] - ny); c.lineTo(b[0] + nx, b[1] + ny); c.closePath()
    }
  }
  /* Images every view draws with – cloud blobs, light shafts, panes, puddles, hoarfrost, the sky in the water – are
     made once per colour and kept for all views (since 0.33.2). Before, every view made its own few dozen small
     canvases: after about seven page changes in a row Firefox ran out of room for them on the graphics card and drew
     everything in software until the old ones were collected (dev/perf.md, "0.33.2"). */
  const sharedImages = {}
  const shared = (key, make) => sharedImages[key] || (sharedImages[key] = make())
  /* A round glow in one colour as an image (since 0.32.3): full in the middle, 45 % at half the radius, nothing at the
     rim – what the gradient of `glow` drew until then, once per colour instead of once per call. A gradient whose
     values change from frame to frame (light that eases, sound that beats) is computed by Firefox in software and
     handed to the graphics card as a picture every time: 42 of them cost 67 ms per frame on a large screen, the same
     glows as scaled images nothing measurable (dev/perf.md, "0.32.3"). */
  function disc(color) {
    if (discs[color]) return discs[color]
    if (discCount >= DISC_MAX) { discs = {}; discCount = 0 }
    const size = 256, c = document.createElement('canvas')
    c.width = c.height = size
    const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gr.addColorStop(0, rgba(color, 1)); gr.addColorStop(0.5, rgba(color, 0.45)); gr.addColorStop(1, rgba(color, 0))
    g.fillStyle = gr; g.fillRect(0, 0, size, size)
    discCount++
    return (discs[color] = c)
  }
  // Put the outline of the building where the painted plan currently is during a gesture (moved, scaled).
  function moved(mask, s) {
    const T = p => [p[0] * s.k + s.x, p[1] * s.k + s.y]
    const view = mask.view ? { x: mask.view.x * s.k + s.x, y: mask.view.y * s.k + s.y, s: mask.view.s * s.k } : null
    return { box: mask.box, polys: (mask.polys || []).map(p => p.map(T)), walls: (mask.walls || []).map(p => p.map(T)),
      decks: (mask.decks || []).map(p => p.map(T)), covered: (mask.covered || []).map(p => p.map(T)),
      wall: (mask.wall || 6) * s.k, view, shape: mask.shape }
  }
  // Soft, irregular blob (cloud, fog bank): built once from overlapping gradients, after that only drawImage
  function blob(color) {
    const w = 192, h = 112, c = document.createElement('canvas')
    c.width = w; c.height = h
    const g = c.getContext('2d')
    for (let i = 0; i < 7; i++) {
      const r = rnd(26, 52), x = rnd(r, w - r), y = rnd(r, h - r)
      const gr = g.createRadialGradient(x, y, 0, x, y, r)
      gr.addColorStop(0, rgba(color, rnd(0.45, 0.8))); gr.addColorStop(1, rgba(color, 0))
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    return c
  }
  // Shapes of the light shafts: profile across (position 0…1, brightness) and how wide a shaft is at its start compared
  // to its end – 0 = broad soft shaft, 1 = split into several filaments, 2 = a single fine filament, 3 = narrow at first
  // and widening.
  const BEAM_PROFILES = [
    { taper: 0.7, stops: [[0, 0], [0.22, 0.45], [0.5, 1], [0.78, 0.45], [1, 0]] },
    { taper: 0.75, stops: [[0, 0], [0.12, 0.5], [0.22, 0.1], [0.35, 0.85], [0.46, 0.25], [0.58, 1], [0.7, 0.2], [0.83, 0.6], [1, 0]] },
    { taper: 0.85, stops: [[0, 0], [0.35, 0.1], [0.5, 1], [0.65, 0.1], [1, 0]] },
    { taper: 0.35, stops: [[0, 0], [0.25, 0.6], [0.45, 0.9], [0.6, 0.7], [0.8, 0.35], [1, 0]] }
  ]
  /* Light shaft (sun rays) in one of the shapes of BEAM_PROFILES. Along its length it fades in briefly (no hard start)
     and then slowly out. Inside it lie fine filaments of their own length, so its end frays instead of stopping in a
     line. Built once per shape and tint, after that only drawImage. The sunny side is on the left. */
  function beam(color, shape) {
    const w = 384, h = 64, c = document.createElement('canvas'), profile = BEAM_PROFILES[shape]
    c.width = w; c.height = h
    const g = c.getContext('2d')
    for (let x = 0; x < w; x += 2) {
      const p = (x + 1) / w, along = Math.min(1, p / 0.1) * Math.pow(1 - p, 1.4) * 0.75
      const half = h / 2 * (profile.taper + (1 - profile.taper) * p)
      const across = g.createLinearGradient(0, h / 2 - half, 0, h / 2 + half)
      for (const stop of profile.stops) across.addColorStop(stop[0], rgba(color, stop[1] * along))
      g.fillStyle = across; g.fillRect(x, h / 2 - half, 2, half * 2)
    }
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 24; i++) {
      const v = (rnd(-1, 1) + rnd(-1, 1)) / 2, y = h / 2 + v * h * 0.34, thick = rnd(0.6, 1.8)
      const from = rnd(0, 0.25) * w, to = rnd(0.4, 1) * w, a = rnd(0.1, 0.34) * (1 - Math.abs(v))
      const streak = g.createLinearGradient(from, 0, to, 0)
      streak.addColorStop(0, rgba(color, 0)); streak.addColorStop(0.2, rgba(color, a)); streak.addColorStop(1, rgba(color, 0))
      g.fillStyle = streak; g.fillRect(from, y - thick / 2, to - from, thick)
    }
    return c
  }
  /* Patch of light a window throws onto the floor: the window is at the top edge, the light runs downwards. Across it
     has soft edges and the shadow of the bar in the middle of the window; both get softer the further the light has
     travelled, and towards its end the patch fades. soft = 0…2: how much clouds scatter the light – wider edges, no
     bar, an earlier end. Built once per tint and softness, stretched onto the floor by a transform. */
  function pane(color, soft) {
    const c = document.createElement('canvas')
    c.width = PANE_W; c.height = PANE_H
    const g = c.getContext('2d')
    for (let y = 0; y < PANE_H; y += 2) {
      const v = (y + 1) / PANE_H, along = Math.min(1, v / (0.05 + 0.05 * soft)) * Math.pow(1 - v, 0.75 + 0.45 * soft)
      const edge = Math.min(0.42, (0.03 + 0.17 * v) * (1 + 1.5 * soft)), bar = 1 - (0.6 - 0.5 * v) * (1 - soft / 2)
      const row = g.createLinearGradient(0, 0, PANE_W, 0)
      row.addColorStop(0, rgba(color, 0)); row.addColorStop(edge, rgba(color, along))
      row.addColorStop(0.46, rgba(color, along)); row.addColorStop(0.5, rgba(color, along * bar)); row.addColorStop(0.54, rgba(color, along))
      row.addColorStop(1 - edge, rgba(color, along)); row.addColorStop(1, rgba(color, 0))
      g.fillStyle = row; g.fillRect(0, y, PANE_W, 2)
    }
    return c
  }
  // Value noise: a lattice of n × n random values, read smoothly at u, v (0…1); tile = the right edge continues at
  // the left one and the bottom edge at the top one (for a pattern that repeats without a seam).
  function lattice(n, tile) {
    const side = n + 1, cells = new Float32Array(side * side)
    for (let i = 0; i < cells.length; i++) cells[i] = Math.random()
    if (tile) for (let i = 0; i <= n; i++) { cells[i * side + n] = cells[i * side]; cells[n * side + i] = cells[i] }
    return (u, v) => {
      const x = clamp(u, 0, 0.9999) * n, y = clamp(v, 0, 0.9999) * n, i = x | 0, j = y | 0, at = j * side + i
      let ax = x - i, ay = y - j
      ax = ax * ax * (3 - 2 * ax); ay = ay * ay * (3 - 2 * ay)
      return (cells[at] * (1 - ax) + cells[at + 1] * ax) * (1 - ay) + (cells[at + side] * (1 - ax) + cells[at + side + 1] * ax) * ay
    }
  }
  /* Hoarfrost patch (reworked in 0.27.1): a worn sheet of ice, not an ornament. A cloudy layer from several octaves of
     noise – dense in places, thin in others, with blots that have a sharper edge –, thinning out softly towards an
     irregular outline, so that patches lying over each other grow into one sheet; on it
     bundles of fine scratches that run almost parallel and a few that cross them, splats with droplets flung to one
     side and a speckle of tiny crystals; some scratches take the ice away again. Built once, after that only drawImage
     (turned differently for every patch). Since 0.30 smaller and finer (thinner scratches, smaller splats), and the
     outline comes along as `mask` – the frame lays a faint mirror of the sky into it (clouds, at night the stars). */
  function rime(color) {
    const size = 256, mid = size / 2, R = size * FROST_UNIT
    const sheet = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c }
    const lobes = [{ x: 0, y: 0, r: 0.85 }]
    for (let i = Math.floor(rnd(3, 6)); i > 0; i--) {
      const a = rnd(0, TAU), d = rnd(0.35, 0.8)
      lobes.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: rnd(0.35, 0.7) })
    }
    const cloudy = [lattice(4), lattice(9), lattice(19), lattice(41)], stain = lattice(7), torn = lattice(11), grain = lattice(96)
    const tone = rgb(color).split(',').map(Number)
    const step = (lo, hi, v) => { const q = clamp((v - lo) / (hi - lo), 0, 1); return q * q * (3 - 2 * q) }
    // 1) the layer of ice and the outline of the patch (mask), pixel by pixel
    const ice = sheet(), g = ice.getContext('2d'), mask = sheet(), m = mask.getContext('2d')
    const pixels = g.createImageData(size, size), edge = m.createImageData(size, size)
    for (let y = 0, i = 0; y < size; y++) {
      for (let x = 0; x < size; x++, i += 4) {
        const u = x / size, v = y / size, px = (x - mid) / R, py = (y - mid) / R
        let dense = 0
        for (const l of lobes) { const dx = px - l.x, dy = py - l.y; dense = Math.max(dense, Math.exp(-1.6 * (dx * dx + dy * dy) / (l.r * l.r))) }
        const inside = step(0.03, 0.72, dense + (torn(u, v) - 0.5) * 0.3 + (cloudy[1](u, v) - 0.5) * 0.12) * step(0, 0.1, Math.min(u, 1 - u, v, 1 - v))
        const fog = 0.55 * cloudy[0](u, v) + 0.27 * cloudy[1](u, v) + 0.12 * cloudy[2](u, v) + 0.06 * cloudy[3](u, v)
        const blot = step(0.48, 0.6, stain(u, v) * 0.7 + cloudy[2](u, v) * 0.3)
        const a = 0.15 + 0.32 * step(0.3, 0.8, fog) + 0.08 * blot + 0.1 * (grain(u, v) - 0.5)
        for (let ch = 0; ch < 3; ch++) pixels.data[i + ch] = edge.data[i + ch] = tone[ch]
        pixels.data[i + 3] = 255 * clamp(a, 0, 1) * inside
        edge.data[i + 3] = 255 * inside
      }
    }
    g.putImageData(pixels, 0, 0); m.putImageData(edge, 0, 0)
    // 2) what lies on the ice: scratches, splats, speckle – cut to the outline of the patch
    const marks = sheet(), k = marks.getContext('2d')
    k.strokeStyle = k.fillStyle = color; k.lineCap = 'round'
    // a scratch through x, y in direction a, slightly bent
    const scratch = (c, x, y, a, len) => {
      const dx = Math.cos(a) * len / 2, dy = Math.sin(a) * len / 2, bend = rnd(-0.06, 0.06)
      c.beginPath(); c.moveTo(x - dx, y - dy); c.quadraticCurveTo(x - dy * bend, y + dx * bend, x + dx, y + dy); c.stroke()
    }
    for (let b = Math.floor(rnd(4, 8)); b > 0; b--) {
      const cx = mid + rnd(-0.8, 0.8) * R, cy = mid + rnd(-0.8, 0.8) * R, turn = rnd(0, Math.PI), reach = rnd(0.5, 1.1) * R
      for (let i = Math.floor(rnd(10, 24)); i > 0; i--) {
        const across = rnd(-0.3, 0.3) * reach, along = rnd(-0.4, 0.4) * reach
        k.globalAlpha = rnd(0.12, 0.55); k.lineWidth = rnd(0.35, 0.8)
        scratch(k, cx - Math.sin(turn) * across + Math.cos(turn) * along, cy + Math.cos(turn) * across + Math.sin(turn) * along,
          turn + (Math.random() < 0.15 ? rnd(0.5, 1.2) : rnd(-0.1, 0.1)), reach * rnd(0.25, 1.3))
      }
    }
    for (let b = Math.floor(rnd(2, 5)); b > 0; b--) {
      const cx = mid + rnd(-0.9, 0.9) * R, cy = mid + rnd(-0.9, 0.9) * R, r = rnd(1.6, 4.5), fling = rnd(0, TAU)
      k.globalAlpha = rnd(0.2, 0.45)
      k.beginPath()
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * TAU, far = r * rnd(0.6, 1.2)
        if (i) k.lineTo(cx + Math.cos(a) * far, cy + Math.sin(a) * far); else k.moveTo(cx + Math.cos(a) * far, cy + Math.sin(a) * far)
      }
      k.closePath(); k.fill()
      for (let i = Math.floor(rnd(5, 14)); i > 0; i--) {
        const far = r * rnd(1.5, 7), a = fling + rnd(-0.5, 0.5)
        k.beginPath(); k.arc(cx + Math.cos(a) * far, cy + Math.sin(a) * far, rnd(0.5, 1.6) * (1 - far / (r * 8)), 0, TAU); k.fill()
      }
    }
    for (let i = 0; i < 170; i++) {
      k.globalAlpha = rnd(0.15, 0.6)
      k.beginPath(); k.arc(rnd(0, size), rnd(0, size), Math.random() < 0.9 ? rnd(0.4, 0.8) : rnd(0.9, 1.5), 0, TAU); k.fill()
    }
    k.globalCompositeOperation = 'destination-in'; k.globalAlpha = 1; k.drawImage(mask, 0, 0)
    // 3) worn places: a few scratches take the ice away; then the marks on top
    g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; g.lineCap = 'round'
    for (let i = 0; i < 10; i++) {
      g.globalAlpha = rnd(0.3, 0.7); g.lineWidth = rnd(0.6, 1.5)
      scratch(g, rnd(0.15, 0.85) * size, rnd(0.15, 0.85) * size, rnd(0, Math.PI), rnd(20, 90))
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
    g.drawImage(marks, 0, 0)
    return { img: ice, mask }
  }
  /* What a puddle mirrors (since 0.27.1): the sky as a tile that repeats without a seam – an even sheet with brighter
     clouds and darker gaps, from three octaves of noise. The frame fills every puddle with it as a pattern that drifts
     with the wind, so the clouds move through the water. Built once per colour. */
  function mirror(color) {
    const size = 128, c = document.createElement('canvas')
    c.width = c.height = size
    const g = c.getContext('2d'), pixels = g.createImageData(size, size), tone = rgb(color).split(',').map(Number)
    const far = lattice(3, true), mid = lattice(7, true), fine = lattice(17, true)
    for (let y = 0, i = 0; y < size; y++) {
      for (let x = 0; x < size; x++, i += 4) {
        const u = x / size, v = y / size, n = clamp((0.62 * far(u, v) + 0.32 * mid(u, v) + 0.06 * fine(u, v) - 0.36) / 0.3, 0, 1)
        for (let ch = 0; ch < 3; ch++) pixels.data[i + ch] = tone[ch]
        pixels.data[i + 3] = 255 * (0.03 + 0.27 * n * n * (3 - 2 * n))
      }
    }
    g.putImageData(pixels, 0, 0)
    return c
  }
  /* Puddle: a flat, irregular water surface – a few bulges that run into each other and two or three small pools
     beside them, the outline from gentle waves, stretched and turned. `base` is the water – wet ground is darker than
     dry, so it is a flat dark area with a soft edge; `gloss` what glints on it (reworked in 0.27.1) – a few short
     horizontal strokes that taper at both ends and a fine even line along the outline; `outline` = the outline as
     closed rings (0…1 of the image): the frame clips the mirrored sky (mirror) and the waves of drops to it. The shape
     is turned by hand, the glints are not: they lie the same way in every puddle. Flat means: nothing that shades a body (no gradient across the whole area, no rim that is dark on one side
     and bright on the other, no dome that gets denser towards the middle) – that looks like a stone. Built once; the
     frame draws the gloss in strips that swing against each other (the water moves). */
  function puddle(color, light, dark) {
    const size = 192, mid = size / 2, unit = size * PUDDLE_UNIT
    const stretch = rnd(1.3, 1.9), turn = rnd(0, TAU), ct = Math.cos(turn), sn = Math.sin(turn)
    const waves = [2, 3, 5, 7].map(n => ({ n, a: rnd(0.05, 0.17) / Math.sqrt(n), ph: rnd(0, TAU) }))
    const lobes = [{ x: 0, y: 0, r: 0.72 }]
    for (let i = Math.floor(rnd(2, 5)); i > 0; i--) {
      const a = rnd(0, TAU), d = rnd(0.45, 0.85)
      lobes.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8, r: rnd(0.28, 0.55) })
    }
    for (let i = Math.floor(rnd(2, 4)); i > 0; i--) {      // small pools beside it
      const a = rnd(0, TAU), d = rnd(1.1, 1.35)
      lobes.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8, r: rnd(0.07, 0.15) })
    }
    const sheet = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c }
    // the outline of one bulge as points, shrunk towards its middle
    const ring = (lobe, shrink) => {
      const pts = []
      for (let i = 0; i < 48; i++) {
        const a = i / 48 * TAU
        let r = lobe.r * shrink
        for (const w of waves) r *= 1 + w.a * Math.sin(w.n * a + w.ph + lobe.r * 9)
        const x = lobe.x * shrink + Math.cos(a) * r, y = (lobe.y * shrink + Math.sin(a) * r) / stretch
        pts.push([mid + (x * ct - y * sn) * unit, mid + (x * sn + y * ct) * unit])
      }
      return pts
    }
    // the whole outline as a path
    const trace = (g, shrink) => {
      g.beginPath()
      for (const lobe of lobes) {
        const pts = ring(lobe, shrink)
        g.moveTo(pts[0][0], pts[0][1])
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1])
        g.closePath()
      }
    }
    const base = sheet(), g = base.getContext('2d')
    for (const layer of [[1.03, 0.2], [1, 0.3], [0.97, 0.35]]) {   // a soft edge, then flat
      g.fillStyle = rgba(dark, layer[1]); trace(g, layer[0]); g.fill()
    }
    g.fillStyle = rgba(color, 0.07); trace(g, 0.97); g.fill()
    // what glints on the water: a few short strokes across, tapering at both ends, cut to the outline
    const gloss = sheet(), h = gloss.getContext('2d')
    for (let i = Math.floor(rnd(3, 6)); i > 0; i--) {
      const len = rnd(0.3, 0.8) * unit, x = mid + rnd(-0.7, 0.7) * unit, y = mid + rnd(-0.6, 0.6) * unit, thick = rnd(1, 1.8)
      const dash = h.createLinearGradient(x - len / 2, 0, x + len / 2, 0)
      dash.addColorStop(0, rgba(light, 0)); dash.addColorStop(0.5, rgba(light, rnd(0.3, 0.55))); dash.addColorStop(1, rgba(light, 0))
      h.fillStyle = dash; h.fillRect(x - len / 2, y - thick / 2, len, thick)
    }
    h.globalCompositeOperation = 'destination-in'; h.fillStyle = '#000'; trace(h, 0.99); h.fill()
    h.globalCompositeOperation = 'source-over'
    // the line of the water's edge: the area between the outline and a slightly smaller one, evenly bright
    const rim = sheet(), r = rim.getContext('2d')
    r.fillStyle = rgba(light, 0.17); trace(r, 1); r.fill()
    r.globalCompositeOperation = 'destination-out'; r.fillStyle = '#000'; trace(r, 0.97); r.fill()
    h.drawImage(rim, 0, 0)
    return { base, gloss, outline: lobes.map(lobe => ring(lobe, 0.99).map(q => [q[0] / size, q[1] / size])) }
  }

  /* ---------- Readings of the weather data (since 0.42.0 shared with the view "Spatial", spatial_weather.js: one rule
     for both views). fx as described at the top; null reads as calm. */
  // Fog 0…1 (older weather data without fx.fog: the kind).
  const fogFor = fx => !fx ? 0 : typeof fx.fog === 'number' ? clamp(fx.fog, 0, 1) : fx.kind === 'fog' ? 1 : 0
  // The veil 0…1 that rain, snow, fog and a thunderstorm put in front of sun and moon (0 = clear air).
  const veilFor = fx => !fx ? 0 : clamp(1 - (1 - VEIL_RAIN * clamp(fx.rain || 0, 0, 1)) * (1 - VEIL_SNOW * clamp(fx.snow || 0, 0, 1)) *
    (1 - VEIL_FOG * fogFor(fx)) * (fx.thunder ? 1 - VEIL_THUNDER : 1), 0, 1)
  // How much hoarfrost lies (0…1): fx.frost_level in mild cold, full without it (previews, older weather data).
  const frostFor = fx => !fx || !fx.frost ? 0 : typeof fx.frost_level === 'number' ? clamp(fx.frost_level, 0.05, 1) : 1
  // How strongly the wind swells and subsides: as far as the measured gusts lie above the mean wind (fx.gust).
  function gustFor(fx) {
    const calm = fx.storm ? 0.35 : 0.15
    if (typeof fx.gust !== 'number') return calm
    return Math.max(calm * 0.7, clamp((fx.gust - (fx.wind || 0)) / Math.max(fx.wind || 0, 0.08), 0, 0.9) * 0.5)
  }
  // The way the wind blows in the plan as a unit vector: wind_dir = where it comes from (degrees from north), north =
  // the turn of the plan.
  function windFor(fx, north) {
    const a = ((north || 0) + (fx.wind_dir || 0) + 180) * Math.PI / 180
    return [Math.sin(a), -Math.cos(a)]
  }

  /* ---------- The flow of the wind around a building (see "Flow around the house" in mount; since 0.43.0 shared with
     the view "Spatial", spatial_weather.js – one field for both views). Potential flow through the stream function ψ
     on a coarse grid, computed once per outline and wind direction, never per frame. mask = {box {x, y, w, h}, polys,
     walls} in any unit (pixels in the floor plan, plan units in "Spatial"), wv = the wind as a unit vector, o = {cells
     (at most), least (the smallest cell), edge (the width of the stroke round every outline and wall: the wall with its
     free margin on both sides), ctx (a 2d context the building is rasterised in)}. Returns {wx, wy, gw, gh, cell, x0, y0,
     u, v, solid, lee, k1, k2, n, solidCount}; u, v, solid and lee stay null without a building (the free wind). */
  function flowField(mask, wv, o) {
    const box = mask.box, wx = wv[0], wy = wv[1], size = Math.max(box.w, box.h)
    // the grid reaches beyond the visible section: the wind can go around the house on the outside too
    const pad = 0.3 * size, dw = box.w + 2 * pad, dh = box.h + 2 * pad
    const cell = Math.max(o.least, Math.sqrt(dw * dh / o.cells))
    const gw = Math.max(4, Math.ceil(dw / cell)), gh = Math.max(4, Math.ceil(dh / cell)), n = gw * gh
    const x0 = box.x - pad, y0 = box.y - pad
    const polys = (mask.polys || []).filter(p => p.length >= 3)
    const out = { wx, wy, gw, gh, cell, x0, y0, u: null, v: null, solid: null, lee: null, k1: TAU / (0.55 * size), k2: TAU / (0.38 * size), n, solidCount: 0 }
    if (!polys.length) return out             // no building: the free wind everywhere
    // 1) draw the building with its free margin into the grid and read it as solid cells (the same shape as the punch mask)
    const g = o.ctx
    g.canvas.width = gw; g.canvas.height = gh
    g.setTransform(1 / cell, 0, 0, 1 / cell, -x0 / cell, -y0 / cell)
    g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineJoin = 'round'; g.lineCap = 'round'
    g.lineWidth = o.edge
    g.beginPath()
    for (const p of polys) { g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); g.closePath() }
    g.fill()
    for (const p of mask.walls || []) { if (p.length < 2) continue; g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]) }
    g.stroke()
    const pixels = g.getImageData(0, 0, gw, gh).data, solid = new Uint8Array(n)
    let solidCount = 0
    for (let i = 0; i < n; i++) if (pixels[i * 4 + 3] > 96) { solid[i] = 1; solidCount++ }
    // 2) ψ of the free wind (u = ∂ψ/∂y, v = −∂ψ/∂x); the border of the grid keeps it
    const psi = new Float32Array(n), fixed = new Uint8Array(n)
    for (let j = 0, i = 0; j < gh; j++) {
      for (let k = 0; k < gw; k++, i++) {
        psi[i] = wx * j - wy * k
        if (j === 0 || k === 0 || j === gh - 1 || k === gw - 1) fixed[i] = 1
      }
    }
    // 3) Every connected part of the building gets a fixed ψ: the mean of the free wind over its
    //    area – that way the flow splits left and right of it (flows around, without swirl)
    const seen = new Uint8Array(n), stack = []
    for (let start = 0; start < n; start++) {
      if (!solid[start] || seen[start]) continue
      const part = []
      let sum = 0
      stack.push(start); seen[start] = 1
      while (stack.length) {
        const i = stack.pop(), k = i % gw
        part.push(i); sum += psi[i]
        if (k > 0 && solid[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1) }
        if (k < gw - 1 && solid[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1) }
        if (i >= gw && solid[i - gw] && !seen[i - gw]) { seen[i - gw] = 1; stack.push(i - gw) }
        if (i < n - gw && solid[i + gw] && !seen[i + gw]) { seen[i + gw] = 1; stack.push(i + gw) }
      }
      const mean = sum / part.length
      for (const i of part) { psi[i] = mean; fixed[i] = 1 }
    }
    // 4) solve the Laplace equation (over-relaxation; the free wind already is a good starting solution)
    const rounds = Math.min(160, 2 * Math.max(gw, gh))
    for (let round = 0; round < rounds; round++) {
      for (let j = 1; j < gh - 1; j++) {
        for (let i = j * gw + 1, end = i + gw - 2; i < end; i++) {
          if (!fixed[i]) psi[i] += 1.75 * (0.25 * (psi[i - 1] + psi[i + 1] + psi[i - gw] + psi[i + gw]) - psi[i])
        }
      }
    }
    // 5) velocity from ψ; 0 in the building, capped at sharp corners
    const u = new Float32Array(n), v = new Float32Array(n)
    for (let j = 0, i = 0; j < gh; j++) {
      for (let k = 0; k < gw; k++, i++) {
        if (solid[i]) continue
        if (j === 0 || k === 0 || j === gh - 1 || k === gw - 1) { u[i] = wx; v[i] = wy; continue }
        let a = (psi[i + gw] - psi[i - gw]) / 2, b = -(psi[i + 1] - psi[i - 1]) / 2
        const speed = Math.sqrt(a * a + b * b)
        if (speed > 2.2) { a *= 2.2 / speed; b *= 2.2 / speed }
        u[i] = a; v[i] = b
      }
    }
    // 6) lee: how far the building reaches in wind direction (s) and how wide it is across (c0…c1)
    let s1 = -Infinity, c0 = Infinity, c1 = -Infinity
    for (const p of polys) {
      for (const q of p) {
        const s = q[0] * wx + q[1] * wy, c = -q[0] * wy + q[1] * wx
        if (s > s1) s1 = s
        if (c < c0) c0 = c
        if (c > c1) c1 = c
      }
    }
    out.u = u; out.v = v; out.solid = solid; out.lee = { s: s1, c0, c1 }; out.solidCount = solidCount
    return out
  }
  // The flow of a field of flowField at a point -> to[0], to[1] (the free wind has the length 1), bilinear between the
  // cells. Returns true in the building or its margin; `to` then holds the free wind.
  function flowSample(f, x, y, to) {
    to[0] = f.wx; to[1] = f.wy
    if (!f.u) return false
    let gx = (x - f.x0) / f.cell - 0.5, gy = (y - f.y0) / f.cell - 0.5
    gx = gx < 0 ? 0 : gx > f.gw - 1.001 ? f.gw - 1.001 : gx
    gy = gy < 0 ? 0 : gy > f.gh - 1.001 ? f.gh - 1.001 : gy
    const k = gx | 0, j = gy | 0, i = j * f.gw + k, ax = gx - k, ay = gy - j
    if (f.solid[i + (ax < 0.5 ? 0 : 1) + (ay < 0.5 ? 0 : f.gw)]) return true
    const a = (1 - ax) * (1 - ay), b = ax * (1 - ay), c = (1 - ax) * ay, d = ax * ay
    to[0] = f.u[i] * a + f.u[i + 1] * b + f.u[i + f.gw] * c + f.u[i + f.gw + 1] * d
    to[1] = f.v[i] * a + f.v[i + 1] * b + f.v[i + f.gw] * c + f.v[i + f.gw + 1] * d
    return false
  }

  // Mount the weather canvas into the frame of the floor plan. opts: getMask (outline of the building), getSun (position
  // of the sun), getShift (offset of the plan during a gesture), after (element the canvas stands behind). Returns the
  // controller: update, redraw, gesture, follow, destroy.
  function mount(container, opts) {
    const canvas = document.createElement('canvas')
    canvas.className = 'fp-fx'
    canvas.setAttribute('aria-hidden', 'true')
    // fades in softly after the first frame – unless the caller wants it there at once (opts.instant, since 0.33.4:
    // a page change shows the plan with its light and weather in the first frame instead of fading them in after it)
    const instant = !!opts.instant
    canvas.style.opacity = instant ? '' : '0'
    if (opts.after && opts.after.parentNode === container) container.insertBefore(canvas, opts.after.nextSibling)
    else container.appendChild(canvas)
    const mainCtx = canvas.getContext('2d')
    // second image in memory for everything that keeps a margin to the wall free (see the head of the file)
    const edgeCanvas = document.createElement('canvas'), edgeCtx = edgeCanvas.getContext('2d')
    let ctx = mainCtx     // what is being drawn on right now (draw switches between main image and margin image)
    let fx = null, level = 'normal', col = tokens(), W = 0, H = 0, dpr = 1
    let drops = [], ripples = [], flakes = [], pellets = [], leaves = [], wisps = [], clouds = [], banks = [], stars = [], glints = []
    let rays = [], puddles = [], cloudImg = [], cloudTint = '', fogImg = [], shimmers = []
    const paneImg = {}                    // images of light on the floor per tint and softness (pane)
    const beamSets = {}                   // the light shafts in all shapes per tint (sunlight in its steps, moonlight)
    const beamsOf = tint => beamSets[tint] || (beamSets[tint] = BEAM_PROFILES.map((profile, shape) => shared('beam|' + tint + '|' + shape, () => beam(tint, shape))))
    let hot = { mask: null, key: 0, edges: [], total: 0 }   // walls that give off heat (hotWalls)
    let mirrorTint = '', mirrorPattern = null   // the sky the puddles mirror (mirror), as a pattern
    /* The mirror of the sky on the hoarfrost (since 0.30) lies on a layer of its own for all patches together (since
       0.32.3): `glaze` takes the sky once per frame, `glazeMask` holds the outlines of all patches and cuts it to
       shape (drawn anew only when the plan lies differently, glazeFor). Before, every patch had its content and
       outline brought together in a scratch image – three large steps per patch and frame, which Firefox ran in
       software: 170 ms per frame with 42 patches on a large screen (dev/perf.md, "0.32.3"). Both layers are as large
       as the frame at most GLAZE_PIXELS pixels: the mirror is a soft hint, it needs no fine grain. */
    const glaze = document.createElement('canvas'), glazeCtx = glaze.getContext('2d')
    const glazeMask = document.createElement('canvas'), glazeMaskCtx = glazeMask.getContext('2d')
    let glazeFor = null                   // what glazeMask was drawn for: [patches, number shown, position and scale of the plan, size]
    let cuts = {}, cutCount = 0           // silhouettes of the plan symbols to punch out (cutout)
    const stencils = {}                   // shapes punched out in every frame, as images (stencil)
    const mirrorPan = [0, 0]              // … and how far it has drifted with the wind (grid cells)
    let flashNow = 0                      // brightness of the lightning in the frame drawn last (the puddles mirror it)
    let puddleShape = null, wet = 0       // puddles: for which building they lie and how large they are right now (0…1.3)
    let frost = [], frostShape = null     // hoarfrost patches (plan units) and the building they were laid out for
    let sunUp = false                     // sunlight (and with it sun rays) can be seen right now
    let raf = 0, last = 0, lastStamp = 0, visible = true, alive = true, shown = false, seedKey = ''
    let shift = null                      // offset of the painted plan in the frame being drawn right now (getShift)
    let movedOf = { mask: null, k: 0, x: 0, y: 0, val: null }
    let lastView = null                   // position of the plan in the frame drawn last (carry takes the weather along)
    let fallSlant = 0                     // how far rain and hail move sideways per pixel they fall (wind; carry)
    let rayPan = [0, 0]                   // the sun rays have moved this far with the plan (pixels)
    let rayDrift = 0                      // … and this far across the light with the wind, like the clouds (pixels)
    const inRays = {}                     // the shafts behind every window (by its index), alive like the rays outside
    const lampSeen = {}                   // the light of every lamp as drawn (by its id): eases towards what it shines
    let lampAt = 0                        // when the light of the lamps was drawn last in a running animation (ms)
    let paneFields = {}                   // the light every window casts into the home (castField), by where it stands
    let tokensOf = null                   // style and classes of the root element when the colour tokens were read
    let centre = { mask: null, x: null }  // middle and half extent of the building, per outline (lightning, frost)
    // Self-regulation (STEPS). The performance tier of the device counts at the time of mounting – if an earlier
    // view learned "economical", this one starts right there.
    let step = HO.perf && HO.perf.low ? START_LOW : 0, lag = 1, cost = 0, sinceCheck = 0
    let fast = fastOk === true && step === 0   // this view runs at the fast pace (FAST)
    stats.step = step; stats.fast = fast
    let stale = true                      // the size of the canvas has to be read anew (resize)
    let warming = WARM_FRAMES, strikes = 0   // frames not judged yet (govern); checks in a row that found the fast pace too dear
    // the step this view began at, when it tries the step above again (ms, 0 = not waiting) and how long it waits for that
    const step0 = step
    let stepAgain = 0, stepWait = FAST_RETRY, lowHits = 0
    let more = 1                          // how many times the area of the frame the image covers (overscan; resize)
    // overscan: the image reaches {l, t, r, b} pixels beyond the container (the caller's mask counts from its corner)
    function place(o) {
      const px = v => Math.max(0, Math.round(v || 0)), l = px(o && o.l), t = px(o && o.t), r = px(o && o.r), b = px(o && o.b)
      canvas.style.left = l ? -l + 'px' : ''; canvas.style.top = t ? -t + 'px' : ''
      canvas.style.width = l + r ? 'calc(100% + ' + (l + r) + 'px)' : ''; canvas.style.height = t + b ? 'calc(100% + ' + (t + b) + 'px)' : ''
      stale = true
    }
    place(opts.overscan)
    // What a frame costs after the script: a message posted from the frame arrives when the browser has painted it
    // and handed it over – the time until then is the part of the cost the script itself never sees (shownMs, averaged).
    const probe = window.MessageChannel ? new MessageChannel() : null
    let probeAt = 0, shownMs = 0, whole = 0
    let moving = false, movingMs = 0      // a gesture is under way, and what a frame costs during it (script and showing, averaged)
    let restMs = 0                        // what a frame costs at rest (script and showing, averaged)
    // beat of the screen (ms between two of its frames, averaged) at rest and during a gesture; the pace found for
    // gestures on this device (0 = no limit yet)
    let beatAt = 0, restBeat = 0, moveBeat = 0, moveFps = 0, sinceBeat = 0
    let probeMoving = false, probeSpent = 0
    if (probe) {
      probe.port1.onmessage = () => {
        if (!probeAt) return
        const shown = Math.min(250, performance.now() - probeAt)
        probeAt = 0
        if (probeMoving) movingMs = movingMs ? movingMs * 0.6 + (probeSpent + shown) * 0.4 : probeSpent + shown
        else shownMs = shownMs * 0.8 + Math.min(50, shown) * 0.2
      }
    }
    // Ask the browser to report when the frame just drawn is on the screen (spent = what the script took for it).
    const timeFrame = spent => {
      if (!probe || probeAt) return
      probeAt = performance.now(); probeMoving = moving; probeSpent = spent
      probe.port2.postMessage(0)
    }
    let drawnShift = null                 // offset of the plan the image on the canvas was drawn with (follow)
    let flash = null, nextFlash = 0, meteor = null, nextMeteor = 0, darkNow = 0
    const rings = []
    for (let i = 0; i < RINGS; i++) rings.push([])

    /* ---------- Day/night: 0 = day, 1 = night, dusk in between (sun 0° … −6°) */
    const sunNow = () => opts.getSun ? opts.getSun() : null
    const darkOf = sun => sun && typeof sun.el === 'number' ? clamp(-sun.el / 6, 0, 1) : (fx && fx.is_day === false ? 1 : 0)
    // Fog 0…1 (older weather data without fx.fog: the kind) and the veil 0…1 that rain, snow, fog and a thunderstorm
    // put in front of sun and moon (since 0.27.5 – before, sunlight was bound to the kinds without precipitation).
    const fogOf = () => fogFor(fx)
    const veilOf = () => veilFor(fx)
    // Sunlight can be seen: the sun is at most 6° below the horizon and the weather lets some of it through.
    const sunlitOf = sun => !!sun && typeof sun.el === 'number' && sun.el > -6 && veilOf() < 0.95

    /* ---------- Size and particles */
    function resize() {
      // measured only when the size can have changed (since 0.30.3; the observer below reports it) – reading it in
      // every frame and with every live message made the browser lay the page out again and again
      if (!stale && W && H) return true
      const w = canvas.clientWidth, h = canvas.clientHeight
      stale = !window.ResizeObserver || !w || !h
      if (!w || !h) return false
      // amounts and sizes are meant for the frame: an image that reaches beyond it gets its share more of everything
      more = clamp(w * h / ((container.clientWidth || w) * (container.clientHeight || h)), 1, 6)
      dpr = Math.min(STEPS[step].dpr, window.devicePixelRatio || 1)
      dpr = Math.min(dpr, Math.sqrt(PIXELS / (w * h)))   // a very large image is drawn coarser instead (PIXELS)
      if (w !== W || h !== H || canvas.width !== Math.round(w * dpr)) {
        W = w; H = h
        canvas.width = edgeCanvas.width = Math.round(w * dpr); canvas.height = edgeCanvas.height = Math.round(h * dpr)
        seed()
      }
      return true
    }
    const amount = () => (level === 'subtle' ? 0.55 : 1) * STEPS[step].amount
    // How much hoarfrost lies (0…1): fx.frost_level in mild cold, full without it (previews, older weather data).
    const frostOf = () => frostFor(fx)
    // How strongly the wind swells and subsides: as far as the measured gusts lie above the mean wind (fx.gust).
    const gustiness = () => gustFor(fx)
    // Number of wind lines at this wind force: a few from 10 km/h, clearly more with the wind – more wind shows
    // in the amount, not only in the speed (reduced motion: half as many, standing).
    function wispCount(wind) {
      const breeze = clamp((wind - WIND_FX_MIN) / (0.75 - WIND_FX_MIN), 0, 1.4)
      const density = 0.22 + 1.2 * Math.pow(breeze, 1.15)
      return Math.max(3, Math.round(clamp(W * H / more / 8000, 10, 80) * more * density * amount() * (REDUCED ? 0.5 : 1)))
    }
    // Adapt particles, clouds and light bands to the current weather – only if weather, time of day, strength or
    // size have changed. What is already there stays in its place (fit): nothing jumps with new weather values.
    function seed() {
      if (!fx) return
      darkNow = darkOf(sunNow())
      const night = darkNow > 0.5
      const key = [fx.kind, fx.rain, fx.snow, fogOf(), !!fx.thunder, fx.wind, fx.gust, fx.cloud, !!fx.hail, frostOf(), fx.heat, !!fx.storm, night, level, step, W, H,
        col.cloud, col.fog, col.light].join('|')
      if (key === seedKey) return
      seedKey = key
      const area = W * H / more, k = amount(), M = Math.max(W, H) / Math.sqrt(more), soft = level === 'subtle' ? 0.7 : 1
      const count = (per, lo, hi, f) => REDUCED ? 0 : Math.round(clamp(area / per, lo, hi) * more * f * k)
      // precipitation: every third drop or flake lies "in front" (larger, faster, stronger).
      // drops and hailstones only get start and target in the frame (launch) – there frame and slant are known.
      fit(drops, count(1700, 24, 340, fx.rain || 0), i => ({ x: 0, y: 0, y0: 0, ly: 0, near: i % 3 === 0, l: rnd(0.7, 1.3), v: rnd(0.8, 1.2), fresh: true }))
      fit(flakes, count(4200, 16, 170, fx.snow || 0), i => ({ x: rnd(0, W), y: rnd(0, H), near: i % 3 === 0, r: rnd(0.7, 1.3), v: rnd(0.7, 1.2), ph: rnd(0, TAU), sw: rnd(6, 14) }))
      fit(pellets, fx.hail ? count(9000, 8, 60, 1) : 0, () => ({ x: 0, y: 0, y0: 0, ly: 0, r: rnd(1.2, 2), v: rnd(0.85, 1.2), fresh: true }))
      // leaves from 15 km/h: two or three in a fresh wind, a good dozen in a storm (not in snow)
      const leafy = !REDUCED && !(fx.snow > 0) && (fx.storm || fx.wind >= LEAF_MIN)
      fit(leaves, leafy ? Math.max(2, Math.round(clamp(2 + (fx.wind - LEAF_MIN) * 16, 2, 14) * clamp(area / 300000, 0.5, 1) * more * (OLD ? 0.6 : 1) * soft)) : 0,
        () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(3.5, 6), rot: rnd(0, TAU), ph: rnd(0, TAU), v: rnd(0.75, 1.15), sw: rnd(0.8, 1.3), amp: rnd(10, 20) }))
      stats.leaves = leaves.length
      // wind lines: as many as the strongest gust needs – how many of them move right now is decided by the frame
      const hadWisps = wisps.length > 0
      fit(wisps, fx.wind >= WIND_FX_MIN ? wispCount(fx.wind * (1 + gustiness())) : 0,
        () => ({ x: 0, y: 0, age: 0, life: 1, n: 0, sp: 1, out: 0, h: new Float32Array(TRAIL * 2), fresh: true }))
      stats.wisps = wisps.length
      if (!hadWisps || REDUCED) { warm = false; eddies = []; nextEddy = 0 }
      // Wolken: am Tag dunkle Schatten im Sonnenlicht, nachts helle Schleier
      // how much of all this there is follows the cloud cover itself, not the weather kind – nothing jumps between two kinds
      const cover = clamp(fx.cloud || 0, 0, 1), fog = fogOf(), clearAir = 1 - veilOf()
      const nCloud = cover >= 0.15 ? Math.round((2 + 2.2 * cover) * more) : 0
      const tint = night ? col.fog : col.cloud
      if (nCloud && cloudTint !== tint) { cloudImg = [0, 1].map(i => shared('blob|' + tint + '|' + i, () => blob(tint))); cloudTint = tint }
      fit(clouds, nCloud, () => { const w = rnd(0.42, 0.7) * M; return { x: rnd(0, W), y: rnd(0, H), w, h: w * 0.58, v: rnd(0.9, 1.1) } })
      clouds.forEach((c, i) => { c.img = cloudImg[i % 2]; c.night = night })
      // fog banks: as many as the fog is dense – a thin mist has two, full fog six
      if (fog >= 0.05 && !fogImg.length) fogImg = [0, 1].map(i => shared('blob|' + col.fog + '|' + i, () => blob(col.fog)))
      fit(banks, fog >= 0.05 ? Math.max(1, Math.round(6 * fog * more)) : 0, i => { const w = rnd(0.5, 0.9) * M; return { x: rnd(0, W), y: rnd(0, H), w, h: w * 0.5, img: fogImg[i % 2], v: rnd(4, 10) } })
      // sun rays: many on a clear day, fewer the more clouds there are and the more falls; each lives on its own (bornRay)
      fit(rays, clearAir > 0.05 ? Math.max(1, Math.round((11 - 8 * cover) * (0.4 + 0.6 * clearAir) * soft * Math.sqrt(more))) : 0, () => bornRay({}, true))
      // heat: lines of hot air that rise from the walls in the sun (not with reduced motion – they only exist moving)
      fit(shimmers, fx.heat > 0 && !REDUCED ? Math.round(clamp(area / 16000, 8, 34) * soft * k * (0.4 + 0.6 * fx.heat)) : 0, () => ({ fresh: true, age: 0, life: 1 }))
      sunUp = sunlitOf(sunNow())
      // stars (clear to slightly cloudy night) and hoarfrost glitter: fixed places, only the brightness breathes
      const sky = Math.pow(1 - cover, 1.4) * clearAir
      const dot = (lo, hi) => () => ({ u: Math.random(), v: Math.random(), r: rnd(lo, hi), a: rnd(0.3, 0.85), ph: rnd(0, TAU), sp: rnd(0.4, 1.6) })
      fit(stars, Math.round(clamp(area / 5200, 14, 110) * more * sky * soft), dot(0.5, 1.25))
      // (since 0.27.3 few, small and rare: a glint now and then, no glitter)
      fit(glints, fx.frost ? Math.round(clamp(area / 18000, 4, 26) * more * soft * (0.25 + 0.75 * frostOf())) : 0, dot(1.3, 2.6))
      const now = performance.now()
      if (!nextFlash) nextFlash = now + rnd(2000, 6000)
      if (!nextMeteor) nextMeteor = now + rnd(20000, 90000)
    }
    // A sun ray begins its life (first = when the weather is laid out: somewhere in the middle of it, so that rays can
    // be seen at once). off = position across the light, w = width (share of the frame), a = brightness, len/start =
    // length (many short ones, a few very long) and where along the light it begins, grow = share of its length it has
    // when it appears (it reaches out while it brightens), life/rest = how long it shines and pauses afterwards, ph/sp =
    // shimmer, tilt = small turn against the light, motes = dust that glints in it (u along, v across, s = pace).
    // Below clouds rays live shorter, pause longer and start further in.
    function bornRay(r, first) {
      const cloudy = !fx || (fx.cloud || 0) >= 0.2
      r.shape = Math.floor(Math.random() * BEAM_PROFILES.length)
      r.off = rnd(-1, 1); r.w = rnd(0.045, 0.16) * (r.shape === 2 ? 0.45 : 1); r.a = rnd(0.5, 1)
      r.len = 0.3 + 1.05 * Math.pow(Math.random(), 1.4); r.start = rnd(0, cloudy ? 0.5 : 0.25); r.grow = rnd(0.25, 0.6)
      r.life = cloudy ? rnd(4, 10) : rnd(10, 22); r.rest = cloudy ? rnd(1, 7) : rnd(0, 2)
      r.age = first ? rnd(0, r.life) : 0
      r.ph = rnd(0, TAU); r.ph2 = rnd(0, TAU); r.sp = rnd(0.35, 0.9); r.sp2 = rnd(0.1, 0.25); r.tilt = rnd(-0.035, 0.035)
      r.motes = fit(r.motes || [], OLD ? 2 : 5, () => ({ u: rnd(0.05, 0.9), v: rnd(-0.3, 0.3), s: rnd(0.008, 0.03), r: rnd(0.5, 1.1), ph: rnd(0, TAU) }))
      return r
    }
    // Brightness of a sun ray now (0…1): fades in and out softly over its life, shimmers in between (two slow waves);
    // 0 while it pauses.
    function rayGlow(r, t) {
      if (r.age >= r.life) return 0
      const p = r.age / r.life
      let e = Math.min(1, p / 0.3, (1 - p) / 0.35)
      e = e * e * (3 - 2 * e)
      return e * (0.72 + 0.28 * Math.sin(t * r.sp + r.ph) * Math.sin(t * r.sp2 * 2.3 + r.ph2))
    }
    /* Free places on the ground for what lies there (puddles, hoarfrost): in plan units, so they move with the plan;
       never in the house and never where another floor builds over the ground. o = {per: plan units² per spot,
       min, max: number, r: [smallest, largest radius], keep: share of the radius that must stay free, decks: false =
       also keep off balconies and terraces of this floor, apart: two spots keep this many times the sum of their
       radii between their centres (puddles never run into each other)}. Every spot gets a turn (rot) of its own. */
    function groundSpots(mask, o) {
      const v = mask.view, box = mask.box, spots = []
      if (!v || !(v.s > 0)) return spots
      // where they may lie: on all the ground the camera can show (mask.ground, since 0.33.3 – before, in the section
      // shown when they were laid out, so a plan opened zoomed in had none further out); without it in the image –
      // and around the building in any case
      const g = mask.ground
      let x0 = g ? g.x0 : (box.x - v.x) / v.s, y0 = g ? g.y0 : (box.y - v.y) / v.s, x1 = g ? g.x1 : x0 + box.w / v.s, y1 = g ? g.y1 : y0 + box.h / v.s
      const polys = (mask.polys || []).concat(o.decks ? [] : mask.decks || [], mask.covered || []).filter(p => p.length >= 3)
        .map(p => p.map(q => [(q[0] - v.x) / v.s, (q[1] - v.y) / v.s]))
      for (const p of polys) for (const q of p) { x0 = Math.min(x0, q[0] - 6); y0 = Math.min(y0, q[1] - 6); x1 = Math.max(x1, q[0] + 6); y1 = Math.max(y1, q[1] + 6) }
      // free = neither the centre nor the edge of the spot lies in the building (on a deck) or under another floor
      const free = (x, y, r) => {
        for (let i = 0; i <= 8; i++) {
          const a = i / 8 * TAU, px = i ? x + Math.cos(a) * r : x, py = i ? y + Math.sin(a) * r : y
          if (polys.some(poly => within(poly, px, py))) return false
        }
        return true
      }
      const want = Math.round(clamp((x1 - x0) * (y1 - y0) / o.per, o.min, o.max) * (OLD ? 0.7 : 1))
      for (let i = 0; i < want; i++) {
        for (let tries = 0; tries < 24; tries++) {
          const r = rnd(o.r[0], o.r[1]), x = rnd(x0, x1), y = rnd(y0, y1)
          if (!free(x, y, r * o.keep + 0.5)) continue
          if (o.apart && spots.some(q => Math.hypot(q.x - x, q.y - y) < (q.r + r) * o.apart)) continue
          spots.push({ x, y, r, rot: rnd(0, TAU) })
          break
        }
      }
      return spots
    }
    // Lay out puddles for this building: never in the house or at the wall – and never where a balcony or terrace of this
    // floor lies or another floor builds over the ground: the puddle belongs to the ground, it would otherwise be painted
    // across the balcony above it. How large they are is determined later by the rain.
    function seedPuddles(mask) {
      puddleShape = mask.shape || ''
      const images = [0, 1, 2, 3, 4].map(i => shared(['puddle', col.rain, col.light, col.cloud, i].join('|'), () => puddle(col.rain, col.light, col.cloud)))
      // a puddle reaches 1.5 radii with its small pools and grows to 1.3 times its size in heavy rain: apart = 2
      puddles = groundSpots(mask, { per: 55, min: 4, max: 11, r: [1, 2], keep: 1.9, decks: false, apart: 2 })
        .map((s, i) => Object.assign(s, { img: images[i % images.length], waves: [] }))
    }
    // Lay out hoarfrost patches for this building: overlapping, so the ground reads as one sheet of ice with gaps –
    // also on balconies and terraces (frost forms there as well), never in the house or under another floor.
    // Since 0.30 smaller and more of them (finer ice; the operator found the patches too coarse).
    function seedFrost(mask) {
      frostShape = mask.shape || ''
      const images = [0, 1, 2].map(i => shared('rime|' + col.snow + '|' + i, () => rime(col.snow)))
      frost = groundSpots(mask, { per: 7, min: 10, max: 42, r: [1.2, 2.4], keep: 0.45, decks: true })
        .map((s, i) => Object.assign(s, { img: images[i % images.length].img, mask: images[i % images.length].mask }))
    }

    /* The weather is attached to the plot: if the plan has moved in the frame or changed its scale (from -> to,
       each {x, y, s}), everything under way in the image moves along – drops with their target, ripples, flakes,
       leaves, wind lines with tail, clouds and fog (which grow along when zooming), stars and hoarfrost.
       The image is endless (since 0.33.3): what the plan pushes out of it on one side comes back in on the other at
       once, as it is – a drop in its fall, a wind line with its tail. Before, such a particle began anew somewhere and
       faded in, so the side the plan came from stayed empty for a moment: effects "appeared after moving" wherever
       the image does not cover all the camera can reach (zoomed in, large screens, frugal devices; report of the
       operator). Zooming out draws everything towards the plan and would leave an empty rim: the matching share of
       the particles (1 − r²) moves into that rim, so the image stays evenly filled. */
    function carry(from, to, box) {
      const r = to.s / from.s
      const toX = x => (x - from.x) * r + to.x, toY = y => (y - from.y) * r + to.y
      const around = v => v - Math.floor(v)
      const bx1 = box.x + box.w, by1 = box.y + box.h
      // how far a point has to jump to be back in the image (0 while it is inside); pad = how far out it may be
      const backX = (x, pad) => x < box.x - pad || x > bx1 + pad ? box.x - pad + around((x - box.x + pad) / (box.w + 2 * pad)) * (box.w + 2 * pad) - x : 0
      const backY = (y, pad) => y < box.y - pad || y > by1 + pad ? box.y - pad + around((y - box.y + pad) / (box.h + 2 * pad)) * (box.h + 2 * pad) - y : 0
      // zooming out: where the old image lies now (ix0…iy1, cut to the image) – around it the rim that needs filling
      const shrink = r < 1 - 1e-6 ? 1 - r * r : 0
      const ix0 = clamp(toX(box.x), box.x, bx1), ix1 = clamp(toX(bx1), box.x, bx1), iy0 = clamp(toY(box.y), box.y, by1), iy1 = clamp(toY(by1), box.y, by1)
      const rims = [(ix0 - box.x) * box.h, (bx1 - ix1) * box.h, (ix1 - ix0) * (iy0 - box.y), (ix1 - ix0) * (by1 - iy1)]
      const rim = rims[0] + rims[1] + rims[2] + rims[3]
      const spot = [0, 0]
      // A random place in the rim (into `spot`): left and right strips over the full height, top and bottom between them.
      const rimSpot = () => {
        let pick = Math.random() * rim
        if ((pick -= rims[0]) < 0) { spot[0] = rnd(box.x, ix0); spot[1] = rnd(box.y, by1) }
        else if ((pick -= rims[1]) < 0) { spot[0] = rnd(ix1, bx1); spot[1] = rnd(box.y, by1) }
        else if ((pick -= rims[2]) < 0) { spot[0] = rnd(ix0, ix1); spot[1] = rnd(box.y, iy0) }
        else { spot[0] = rnd(ix0, ix1); spot[1] = rnd(iy1, by1) }
      }
      // Where the particle at x, y goes beyond its move with the plan (into `spot`, as an offset): back into the image
      // if it left it (pad = how far out it may be: particles start and end a little outside), into the rim if it is
      // one of the share that fills it. False if it stays where it is.
      const jump = (x, y, pad) => {
        if (shrink && rim > 1 && Math.random() < shrink) { rimSpot(); spot[0] -= x; spot[1] -= y; return true }
        spot[0] = backX(x, pad); spot[1] = backY(y, pad)
        return spot[0] !== 0 || spot[1] !== 0
      }
      for (const list of [drops, pellets]) {
        for (const d of list) {
          if (d.fresh) continue
          d.x = toX(d.x); d.y = toY(d.y); d.y0 = toY(d.y0); d.ly = toY(d.ly)
          // a drop belongs where it lands (it starts above the image and slanted beside it)
          if (jump(d.x + fallSlant * (d.ly - d.y), d.ly, 0)) { d.x += spot[0]; d.y += spot[1]; d.y0 += spot[1]; d.ly += spot[1] }
        }
      }
      for (const p of ripples) { p.x = toX(p.x); p.y = toY(p.y) }
      for (const list of [flakes, leaves]) {
        for (const p of list) { p.x = toX(p.x); p.y = toY(p.y); if (jump(p.x, p.y, 4)) { p.x += spot[0]; p.y += spot[1] } }
      }
      // clouds and fog banks are large and few: they only come back in once they are out entirely
      for (const list of [clouds, banks]) {
        for (const c of list) { c.x = toX(c.x); c.y = toY(c.y); c.w *= r; c.h *= r; c.x += backX(c.x, c.w / 2); c.y += backY(c.y, c.h / 2) }
      }
      for (const p of wisps) {
        if (p.fresh) continue
        p.x = toX(p.x); p.y = toY(p.y)
        const hop = jump(p.x, p.y, 20)
        if (hop) { p.x += spot[0]; p.y += spot[1] }
        for (let i = 0; i < p.n; i++) { p.h[2 * i] = toX(p.h[2 * i]) + (hop ? spot[0] : 0); p.h[2 * i + 1] = toY(p.h[2 * i + 1]) + (hop ? spot[1] : 0) }
      }
      for (const list of [stars, glints]) {
        for (const s of list) { s.u = around((toX(box.x + s.u * box.w) - box.x) / box.w); s.v = around((toY(box.y + s.v * box.h) - box.y) / box.h) }
      }
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2
      rayPan = [rayPan[0] + toX(cx) - cx, rayPan[1] + toY(cy) - cy]
    }

    /* ---------- Richtungen */
    // wind_dir = where the wind comes from (degrees from north); it blows the opposite way
    const windVec = sun => windFor(fx, sun ? sun.north || 0 : 0)

    /* ---------- Flow around the house: a coarse grid, computed once per section and wind direction (never per frame).
       Potential flow through the stream function ψ (Laplace equation): at the border the free wind, every part of the
       building an obstacle with a fixed ψ. The streamlines thus wrap around any building shape by themselves – faster
       at the flanks, calmer in front and behind. Only in the frame are added: two gentle shear waves (the lines
       wiggle slightly) and a few vortices that detach alternately from the flanks in the lee and drift off with the
       wind. The field is divergence-free, so lines pile up nowhere. Wind lines, snow and leaves
       all read the same field (flowAt). During a gesture the field of the painted plan keeps applying; it is then
       queried at the back-computed place (shift). */
    const gridCanvas = document.createElement('canvas'), gridCtx = gridCanvas.getContext('2d', { willReadFrequently: true })
    const flow = { mask: null, dir: null, at: 0, wx: 1, wy: 0, gw: 0, gh: 0, cell: 1, x0: 0, y0: 0, u: null, v: null, solid: null,
      lee: null, k1: 0, k2: 0, t1: 0, t2: 0 }
    let fvx = 0, fvy = 0                    // result of flowAt (free flow = length 1)
    let eddies = [], nextEddy = 0, eddySide = 1, warm = false, flowTimer = 0
    const shades = []
    for (let i = 0; i < SHADES; i++) shades.push([])

    // Compute the flow field of the wind around the building: a grid in which the wind avoids the house and forms
    // vortices in the lee.
    function buildFlow(mask, wv) {
      const f = flowField(mask, wv, { cells: FLOW_CELLS, least: 10, edge: (mask.wall || 6) + 2 * MARGIN + FEATHER, ctx: gridCtx })
      Object.assign(flow, { wx: f.wx, wy: f.wy, gw: f.gw, gh: f.gh, cell: f.cell, x0: f.x0, y0: f.y0, u: f.u, v: f.v, solid: f.solid, lee: f.lee, k1: f.k1, k2: f.k2 })
      stats.builds++; stats.cells = f.n; stats.solid = f.solidCount
    }
    // Provide the flow field: recompute if outline or wind direction have changed – during a
    // camera movement only in the calm image.
    function ensureFlow(mask, wv) {
      const dir = Math.round(Math.atan2(wv[1], wv[0]) * 90)
      if (flow.mask === mask && flow.dir === dir) return
      const nowMs = performance.now()
      if (flow.mask && nowMs - flow.at < 300) {
        // camera in motion: do not recompute in every frame – catch up later in the calm image (without animation)
        if (!running() && !flowTimer) flowTimer = setTimeout(() => { flowTimer = 0; if (alive && !raf) draw(0, 0) }, 320)
        return
      }
      buildFlow(mask, wv)
      flow.mask = mask; flow.dir = dir; flow.at = nowMs
      eddies = []
      if (REDUCED) warm = false             // stehende Stromlinien neu legen
    }
    /* Flow at a point -> fvx, fvy (free wind = length 1). Returns true = in the building (then the free wind,
       so that snow and leaves pass below the punch mask as before and do not get stuck). */
    function flowAt(x, y) {
      const f = flow
      if (shift) { x = (x - shift.x) / shift.k; y = (y - shift.y) / shift.k }
      let ux = f.wx, uy = f.wy
      if (f.u) {
        let gx = (x - f.x0) / f.cell - 0.5, gy = (y - f.y0) / f.cell - 0.5
        gx = gx < 0 ? 0 : gx > f.gw - 1.001 ? f.gw - 1.001 : gx
        gy = gy < 0 ? 0 : gy > f.gh - 1.001 ? f.gh - 1.001 : gy
        const k = gx | 0, j = gy | 0, i = j * f.gw + k, ax = gx - k, ay = gy - j
        if (f.solid[i + (ax < 0.5 ? 0 : 1) + (ay < 0.5 ? 0 : f.gw)]) { fvx = ux; fvy = uy; return true }
        const a = (1 - ax) * (1 - ay), b = ax * (1 - ay), c = (1 - ax) * ay, d = ax * ay
        ux = f.u[i] * a + f.u[i + 1] * b + f.u[i + f.gw] * c + f.u[i + f.gw + 1] * d
        uy = f.v[i] * a + f.v[i + 1] * b + f.v[i + f.gw] * c + f.v[i + f.gw + 1] * d
      }
      // wiggling: across the wind a wave along the wind direction, along it a wave across (both divergence-free);
      // weaker close to the building (slow flow), so that nothing is pressed into the wall
      const calm = Math.min(1, Math.sqrt(ux * ux + uy * uy))
      const along = x * f.wx + y * f.wy, across = -x * f.wy + y * f.wx
      const sway = 0.16 * calm * Math.sin(along * f.k1 - f.t1), surge = 0.14 * calm * Math.sin(across * f.k2 + f.t2)
      ux += f.wx * surge - f.wy * sway; uy += f.wy * surge + f.wx * sway
      // vortex: rotation around the core, strongest at distance R, decaying quickly outwards
      for (const e of eddies) {
        const dx = x - e.x, dy = y - e.y, q = (dx * dx + dy * dy) / (e.R * e.R)
        if (q > 9) continue
        const turn = e.g * Math.exp(0.5 * (1 - q)) / e.R
        ux -= turn * dy; uy += turn * dx
      }
      fvx = ux; fvy = uy
      return false
    }
    // Does the point lie in the building including its free margin? Coarse query in the flow grid (without a grid: no).
    function solidAt(x, y) {
      const f = flow
      if (!f.solid) return false
      if (shift) { x = (x - shift.x) / shift.k; y = (y - shift.y) / shift.k }
      const k = Math.floor((x - f.x0) / f.cell), j = Math.floor((y - f.y0) / f.cell)
      return k >= 0 && j >= 0 && k < f.gw && j < f.gh && f.solid[j * f.gw + k] === 1
    }

    /* ---------- Bild */
    function draw(now, dt) {
      if (!fx || !resize()) return
      const began = performance.now()
      const painted = opts.getMask ? opts.getMask() : null
      if (!painted) return
      // During a gesture the painted plan stands moved in the frame: the house (punch mask) moves along. The
      // flow field still belongs to the painted plan (flowAt computes back).
      shift = opts.getShift ? opts.getShift() : null
      // the image is drawn for this position of the plan: a transform that held the last image in place meanwhile ends
      drawnShift = shift
      if (canvas.style.transform) canvas.style.transform = ''
      let mask = painted
      if (shift) {
        if (movedOf.mask !== painted || movedOf.k !== shift.k || movedOf.x !== shift.x || movedOf.y !== shift.y) {
          movedOf = { mask: painted, k: shift.k, x: shift.x, y: shift.y, val: moved(painted, shift) }
        }
        mask = movedOf.val
      }
      // if the plan lies differently in the frame than in the last image (gesture, zoom button, new size), the weather moves along
      const view = mask.view
      if (view && view.s > 0) {
        const moves = lastView && (Math.abs(view.x - lastView.x) > 0.01 || Math.abs(view.y - lastView.y) > 0.01 || Math.abs(view.s / lastView.s - 1) > 1e-5)
        if (moves) carry(lastView, view, mask.box)
        if (moves || !lastView) lastView = { x: view.x, y: view.y, s: view.s }
      }
      // In a calm single image too the clock continues where the last image stood (otherwise whatever follows
      // from the time would jump: gusts, twinkling, sun rays)
      const stamp = now || lastStamp
      lastStamp = stamp
      const box = mask.box, k = level === 'subtle' ? 0.6 : 1, t = stamp / 1000
      const sun = sunNow(), dark = darkNow = darkOf(sun)
      const pk = k * (1 - 0.3 * dark)   // precipitation, wind, fog: dampened at night
      const bx1 = box.x + box.w, by1 = box.y + box.h, mx = box.x + box.w / 2, my = box.y + box.h / 2
      for (const c of [mainCtx, edgeCtx]) {
        c.setTransform(dpr, 0, 0, dpr, 0, 0)
        c.clearRect(0, 0, W, H)
        c.save()
        c.beginPath(); c.rect(box.x, box.y, box.w, box.h); c.clip()
      }
      ctx = mainCtx
      // Punch out the building: fill rooms, trace walls – inside everything stays untouched. With a margin a narrow
      // strip around the house stays free (MARGIN), with a soft transition (a second, wider stroke takes half
      // away) – that way no drop and no light sticks to the wall.
      const wall = mask.wall || 6
      // Punch the building out of the image (on request with a free margin all around).
      const punch = (c, margin) => takeAway(c, margin ? 'margin' : 'walls', [], painted, mask, (g, m) => {
        const half = (m.wall || 6) / 2
        // Outlines and walls, widened to r on both sides – filled, not stroked (see `thick`).
        const widen = r => {
          g.beginPath()
          for (const p of m.polys || []) if (p.length >= 3) thick(g, p, true, r)
          for (const p of m.walls || []) if (p.length >= 2) thick(g, p, false, r)
          g.fill()
        }
        if (margin) { g.globalAlpha = 0.55; widen(half + MARGIN + FEATHER) }
        g.globalAlpha = 1; widen(half + (margin ? MARGIN : 0))
        g.beginPath()
        for (const p of m.polys || []) { if (p.length < 3) continue; g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); g.closePath() }
        g.fill()
      })
      // Margin image: draw -> punch out with a margin -> lay onto the main image -> clear. `edgeUsed` saves the copying
      // if nothing was drawn.
      /* The first group of such layers (ground, puddles, hoarfrost, sunlight) needs no second image (since 0.30.3):
         nothing lies below it yet, so it is drawn straight onto the main image and the margin is punched out there
         (`direct`); what belongs underneath – the daylight, which reaches up to the wall – is laid in behind it
         afterwards (`under`, destination-over). The result is the same image, without filling, copying and clearing
         a whole canvas – that copy was most of what a frame cost where the graphics card does not help. */
      let edgeUsed = false, direct = true
      const under = []
      mainCtx.save()      // what the first group changes on the context ends with it
      const onEdge = () => { ctx = direct ? mainCtx : edgeCtx; edgeUsed = true }
      // Punch out the intermediate layer of the effects near the margin and transfer it to the main image.
      const flushEdge = () => {
        ctx = mainCtx
        if (direct) {
          direct = false
          mainCtx.restore()
          if (edgeUsed) punch(mainCtx, true)
          edgeUsed = false
          mainCtx.globalCompositeOperation = 'destination-over'
          for (const [color, a] of under) { mainCtx.globalAlpha = a; mainCtx.fillStyle = color; mainCtx.fillRect(box.x, box.y, box.w, box.h) }
          mainCtx.globalCompositeOperation = 'source-over'; mainCtx.globalAlpha = 1
          return
        }
        if (!edgeUsed) return
        edgeUsed = false
        punch(edgeCtx, true)
        mainCtx.globalAlpha = 1
        mainCtx.drawImage(edgeCanvas, 0, 0, W, H)
        edgeCtx.clearRect(0, 0, W, H)
      }
      // Gusts: the wind swells and subsides – as strongly as the measured gusts lie above the mean wind (fx.gust).
      // This one value drives wind lines, clouds, fog, rain slant, snow and leaves together; pace is the
      // speed of the free flow in pixels per second that lines, leaves and clouds follow.
      const wv = windVec(sun)
      const wind = clamp((fx.wind || 0) * (1 + gustiness() * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1)), 0, 1.3)
      const pace = (30 + 190 * wind) * clamp(Math.max(W, H) / Math.sqrt(more) / 900, 0.6, 1.2)
      if (wisps.length || flakes.length || leaves.length) {
        ensureFlow(painted, wv)
        flow.t1 = t * 0.5; flow.t2 = t * 0.33
      }
      const wash = (color, a) => { ctx.globalAlpha = a; ctx.fillStyle = color; ctx.fillRect(box.x, box.y, box.w, box.h) }
      // centre of the building (lightning strikes next to it)
      // (remembered per outline – since 0.28, before computed from all corners in every frame)
      if (centre.mask !== mask) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
        for (const poly of mask.polys || []) for (const p of poly) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]) }
        centre = x1 >= x0 ? { mask, x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.max(20, Math.max(x1 - x0, y1 - y0) / 2) } : { mask, x: null }
      }
      const cx = centre.x != null ? centre.x : mx, cy = centre.x != null ? centre.y : my, rad = centre.x != null ? centre.r : Math.max(box.w, box.h) / 2

      // 0) Daylight: by day the surroundings are brighter – evenly over the whole frame up to the wall, because sky light
      //    comes from everywhere (no corner stays dark). Clouds dim it, precipitation and fog more; under sun it is a
      //    touch warm. day = 0 at −6° sun elevation, 1 from 10°.
      const sunlit = sunUp = sunlitOf(sun)
      const day = sun && typeof sun.el === 'number' ? clamp((sun.el + 6) / 16, 0, 1) : fx.is_day === false ? 0 : 1
      const up = sunlit ? clamp((sun.el + 6) / 12, 0, 1) : 0, low = sunlit ? clamp(1 - sun.el / 25, 0, 1) : 0, heat = fx.heat || 0
      // tint of the sunlight: almost white at noon, a little warm in the morning and evening (since 0.27.1 far less
      // saturated; in steps, so that the shaft images are rarely rebuilt)
      const sunColor = mix(col.light, col.sun, Math.round((0.05 + 0.3 * Math.pow(low, 1.4)) * 20) / 20)
      // veil = what rain, snow, fog and a thunderstorm put in front of the light (0…1, since 0.27.5 instead of a yes/no)
      const veil = veilOf(), clearAir = 1 - veil, cloud = clamp(fx.cloud || 0, 0, 1)
      if (day > 0 && !fx.indoor_only) under.push([sunlit ? mix(col.light, col.sun, 0.05) : col.light, ((0.16 - 0.06 * cloud) * clearAir + 0.075 * veil) * day * k])
      // moonlight: by the phase of the moon, how high it stands and what clouds and veil let through – it shines
      // through gaps in any weather; below a trace (MOON_TRACE) it is none
      const moon = sun && sun.moon
      const moonRaw = moon && moon.el > 0 ? moon.phase * Math.pow(1 - cloud, 1.5) * clearAir * clamp(moon.el / 12, 0, 1) * clamp((dark - 0.6) / 0.4, 0, 1) : 0
      const moonlit = moonRaw > MOON_TRACE ? moonRaw : 0
      stats.moon = moonlit
      // 1) Ground and air: snow cover brightens the surroundings, hoarfrost lies in patches of ice needles
      const raining = fx.rain > 0, wetGoal = raining ? 0.45 + 0.85 * fx.rain : 0
      if (raining && puddleShape !== (mask.shape || '')) { seedPuddles(mask); wet = wetGoal }
      if (fx.frost && frostShape !== (mask.shape || '')) seedFrost(mask)
      // puddles grow and shrink with the rain – leisurely; at once in the calm single image
      wet = dt ? wet + (wetGoal - wet) * Math.min(1, dt * 0.6) : running() ? wet : wetGoal
      /* Reflections (since 0.30): puddles and hoarfrost mirror one and the same sky – a pattern of clouds that
         drifts with the wind. The stars and the rare shooting star show only here, no longer in the sky above
         the plan (wish of the operator). */
      const icy = fx.frost && frost.length > 0 && !OLD && step < 2
      const reflecting = !!mask.view && mask.view.s > 0 && ((puddles.length > 0 && wet > 0.03) || icy)
      if (reflecting) {
        if (mirrorTint !== col.light) { mirrorTint = col.light; mirrorPattern = mainCtx.createPattern(shared('mirror|' + col.light, () => mirror(col.light)), 'repeat') }
        if (dt) { mirrorPan[0] += wv[0] * pace * 0.22 * dt / mask.view.s; mirrorPan[1] += wv[1] * pace * 0.22 * dt / mask.view.s }
      }
      if (!REDUCED && now && reflecting && dark > 0.8 && stars.length > 20 && !meteor && now >= nextMeteor) {
        const a = rnd(0.35, 0.9) * (Math.random() < 0.5 ? 1 : -1) + Math.PI / 2
        meteor = { t0: now, x: rnd(box.x + box.w * 0.15, bx1 - box.w * 0.15), y: rnd(box.y, box.y + box.h * 0.4), dx: Math.cos(a), dy: Math.abs(Math.sin(a)), len: rnd(70, 130) }
        nextMeteor = now + rnd(45000, 150000)
      }
      let shooting = null
      if (meteor && now) {
        const p = (now - meteor.t0) / 650
        if (p >= 1) meteor = null
        else shooting = { hx: meteor.x + meteor.dx * meteor.len * p, hy: meteor.y + meteor.dy * meteor.len * p, a: Math.sin(Math.PI * p) * 0.6 * k }
      }
      // twinkling of one star right now (0…1) – water and ice share it
      const twinkle = s => s.a * (0.6 + 0.4 * Math.sin(s.ph + t * s.sp)) * dark
      if (fx.snow > 0 || fx.frost || raining || wet > 0.03) onEdge()
      if (fx.snow > 0) wash(col.snow, (0.03 + 0.04 * fx.snow) * k * (1 - 0.5 * dark))
      else if (fx.frost) wash(col.snow, 0.03 * k * frostOf())
      // hoarfrost: patches of worn ice, fixed on the ground; at night they stay visible, only dimmer. In mild cold
      // fewer of them lie, and paler.
      let frostShown = 0
      if (fx.frost && frost.length && mask.view) {
        const v = mask.view, cold = frostOf(), some = Math.ceil(frost.length * (0.15 + 0.85 * cold))
        // subtle (since 0.27.1); at 4 °C only a hint of it, at 0 °C the full frost (since 0.27.4). The sun thins the
        // frost: on the sunny side of the house less of it is left than in its shadow.
        const strength = FROST_ALPHA * k * (1 - 0.3 * dark) * (0.25 + 0.75 * cold)
        const scale = 4.6 * v.s / 128      // one tile of the mirror covers 4.6 grid cells (as in the puddles)
        const iced = []                    // the patches in the frame that mirror the sky: [x, y, half, patch]
        for (const p of frost.slice(0, some)) {
          const half = p.r * v.s / FROST_UNIT / 2, x = v.x + p.x * v.s, y = v.y + p.y * v.s, far = half * 1.42   // turned: the diagonal
          if (x + far < box.x || x - far > bx1 || y + far < box.y || y - far > by1) continue
          const shade = sunlit ? clamp(0.5 - ((x - cx) * sun.dir[0] + (y - cy) * sun.dir[1]) / (2.5 * rad), 0, 1) : 0.5
          ctx.globalAlpha = strength * (0.65 + 0.7 * shade)
          ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot)
          ctx.drawImage(p.img, -half, -half, half * 2, half * 2)
          ctx.restore()
          if (icy && mirrorPattern) iced.push([x, y, half, p])
          frostShown++
        }
        // a faint mirror of the sky lies on the ice (since 0.30): the drifting clouds of the puddles, far subtler –
        // and at night the stars. Content and outline meet on the layer `glaze`, for all patches at once.
        if (iced.length) {
          const dens = Math.min(dpr, Math.sqrt(GLAZE_PIXELS / (W * H))), gw = Math.ceil(W * dens), gh = Math.ceil(H * dens), g = glazeCtx
          if (glaze.width !== gw || glaze.height !== gh) { glaze.width = glazeMask.width = gw; glaze.height = glazeMask.height = gh; glazeFor = null }
          const sig = [frost, iced.length, v.x, v.y, v.s]
          if (!glazeFor || sig.some((val, i) => val !== glazeFor[i])) {
            const m = glazeMaskCtx
            glazeFor = sig
            m.setTransform(dens, 0, 0, dens, 0, 0); m.clearRect(0, 0, W, H)
            for (const [x, y, half, p] of iced) { m.save(); m.translate(x, y); m.rotate(p.rot); m.drawImage(p.mask, -half, -half, half * 2, half * 2); m.restore() }
          }
          // the area the patches cover (their squares may stand turned: the diagonal), within the frame
          let x0 = bx1, y0 = by1, x1 = box.x, y1 = box.y
          for (const [x, y, half] of iced) { const far = half * 1.42; x0 = Math.min(x0, x - far); y0 = Math.min(y0, y - far); x1 = Math.max(x1, x + far); y1 = Math.max(y1, y + far) }
          x0 = Math.max(x0, box.x); y0 = Math.max(y0, box.y); x1 = Math.min(x1, bx1); y1 = Math.min(y1, by1)
          g.setTransform(dens, 0, 0, dens, 0, 0); g.globalCompositeOperation = 'source-over'
          g.clearRect(0, 0, W, H)
          const ox = v.x + mirrorPan[0] * v.s, oy = v.y + mirrorPan[1] * v.s
          g.save(); g.globalAlpha = FROST_MIRROR_CLOUD * (0.5 + 0.5 * day)
          g.translate(ox, oy); g.scale(scale, scale); g.fillStyle = mirrorPattern
          g.fillRect((x0 - ox) / scale, (y0 - oy) / scale, (x1 - x0) / scale, (y1 - y0) / scale); g.restore()
          if (dark > 0.15 && stars.length) {
            g.fillStyle = col.star
            for (const s of stars) {
              const sx = box.x + s.u * box.w, sy = box.y + s.v * box.h
              if (sx < x0 || sy < y0 || sx > x1 || sy > y1) continue
              g.globalAlpha = twinkle(s)
              g.beginPath(); g.arc(sx, sy, s.r, 0, TAU); g.fill()
            }
          }
          g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-in'; g.globalAlpha = 1
          g.drawImage(glazeMask, 0, 0)
          g.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = FROST_MIRROR * k * (0.25 + 0.75 * cold)
          ctx.drawImage(glaze, 0, 0, gw, gh, 0, 0, gw / dens, gh / dens)
        }
      }
      stats.frost = frostShown
      // rain: a damp veil over everything – that way it can be recognised in the calm image (without drops) too
      if (raining) wash(col.rain, (0.02 + 0.035 * fx.rain) * pk)
      // puddles: the stronger the rain, the larger. They lie fixed on the ground and keep a distance to the wall.
      let puddlesShown = 0
      if (puddles.length && wet > 0.03 && mask.view) {
        // The water mirrors the sky: more by day, a remainder at night, bright for a moment when lightning flashes. The
        // mirror image is a pattern of clouds (mirror) that drifts through every puddle with the wind. A drop that lands
        // in a puddle (land) sends a wave across it that breaks the mirror image: in the ring the image is displaced, a
        // dark trough in front of a bright crest – cut off at the water's edge. On top the glints, drawn in strips that
        // swing against each other (more in heavy rain and wind).
        const v = mask.view, full = PUDDLE_ALPHA * pk * clamp(wet * 2.5, 0, 1), sky = clamp((0.4 + 0.5 * day) * (1 + 2.5 * flashNow), 0, 1.6)
        const rough = 0.012 + 0.03 * (fx.rain || 0) + 0.014 * wind, strips = OLD ? 6 : 12
        const scale = 4.6 * v.s / 128      // one tile of the mirror covers 4.6 grid cells (pattern and drift: see "Reflections")
        // fill a rectangle with the mirrored sky, displaced by sx, sy pixels
        const reflect = (x0, y0, w, h, sx, sy, alpha) => {
          const ox = v.x + mirrorPan[0] * v.s + sx, oy = v.y + mirrorPan[1] * v.s + sy
          ctx.save()
          ctx.globalAlpha = clamp(alpha, 0, 1); ctx.fillStyle = mirrorPattern
          ctx.translate(ox, oy); ctx.scale(scale, scale)
          ctx.fillRect((x0 - ox) / scale, (y0 - oy) / scale, w / scale, h / scale)
          ctx.restore()
        }
        for (const p of puddles) {
          const half = p.r * v.s * wet / PUDDLE_UNIT / 2, x = v.x + p.x * v.s, y = v.y + p.y * v.s, left = x - half, top = y - half, edge = half * 2
          if (dt) p.waves = p.waves.filter(w => (w.t += dt) < w.life)
          if (x + half < box.x || x - half > bx1 || y + half < box.y || y - half > by1) continue
          ctx.globalAlpha = 0.9 * full
          ctx.drawImage(p.img.base, left, top, edge, edge)
          ctx.save()
          ctx.beginPath()
          for (const ring of p.img.outline) {
            ctx.moveTo(left + ring[0][0] * edge, top + ring[0][1] * edge)
            for (let i = 1; i < ring.length; i++) ctx.lineTo(left + ring[i][0] * edge, top + ring[i][1] * edge)
            ctx.closePath()
          }
          ctx.clip()
          if (mirrorPattern) reflect(left, top, edge, edge, 0, 0, sky * full)
          // the stars lie in the water (since 0.30 they show only in reflections): fixed places, twinkling –
          // and now and then the shooting star crosses a puddle
          if (dark > 0.15 && stars.length) {
            ctx.fillStyle = col.star
            for (const s of stars) {
              const sx = box.x + s.u * box.w, sy = box.y + s.v * box.h
              if (sx < left - 2 || sx > left + edge + 2 || sy < top - 2 || sy > top + edge + 2) continue
              ctx.globalAlpha = clamp(twinkle(s) * full, 0, 1)
              ctx.beginPath(); ctx.arc(sx, sy, s.r, 0, TAU); ctx.fill()
            }
          }
          if (shooting) {
            const tx = shooting.hx - meteor.dx * 46, ty = shooting.hy - meteor.dy * 46
            const streak = ctx.createLinearGradient(shooting.hx, shooting.hy, tx, ty)
            streak.addColorStop(0, rgba(col.star, 1)); streak.addColorStop(1, rgba(col.star, 0))
            ctx.globalAlpha = clamp(shooting.a * full, 0, 1); ctx.strokeStyle = streak; ctx.lineWidth = 1.2; ctx.lineCap = 'round'
            ctx.beginPath(); ctx.moveTo(shooting.hx, shooting.hy); ctx.lineTo(tx, ty); ctx.stroke()
          }
          const body = edge * PUDDLE_UNIT      // radius 1 of the puddle in pixels
          for (const w of p.waves) {
            const q = w.t / w.life, wx = x + w.x * body, wy = y + w.y * body, R = 2 + q * w.R * body, fade = (1 - q) * (1 - q) * full
            const band = 2.5 + 2 * q
            if (mirrorPattern && !OLD) {
              // the ring of the wave: the image below is dimmed and laid in again, pushed outwards – the water bends it
              ctx.save()
              ctx.beginPath(); ctx.moveTo(wx + R + band, wy); ctx.arc(wx, wy, R + band, 0, TAU)
              ctx.moveTo(wx + Math.max(0.1, R - band), wy); ctx.arc(wx, wy, Math.max(0.1, R - band), 0, TAU, true)
              ctx.clip()
              ctx.globalAlpha = 0.5 * fade; ctx.fillStyle = col.cloud; ctx.fillRect(wx - R - band, wy - R - band, 2 * (R + band), 2 * (R + band))
              reflect(wx - R - band, wy - R - band, 2 * (R + band), 2 * (R + band), 5 + 3 * q, 4 + 2 * q, 1.5 * sky * fade)
              ctx.restore()
            }
            ctx.strokeStyle = col.cloud; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.5 * fade
            ctx.beginPath(); ctx.arc(wx, wy, Math.max(0.5, R - band), 0, TAU); ctx.stroke()
            ctx.strokeStyle = col.light; ctx.lineWidth = 1.2; ctx.globalAlpha = clamp(0.7 * fade * sky, 0, 1)
            ctx.beginPath(); ctx.arc(wx, wy, R + band, 0, TAU)
            if (q > 0.3) { ctx.moveTo(wx + R * 0.56, wy); ctx.arc(wx, wy, R * 0.56, 0, TAU) }
            ctx.stroke()
          }
          ctx.globalAlpha = clamp(sky * full, 0, 1)
          const src = p.img.gloss.height / strips
          for (let i = 0; i < strips; i++) {
            // whole pixels: the strips neither overlap nor leave a gap
            const y0 = Math.round(top + i * edge / strips), y1 = Math.round(top + (i + 1) * edge / strips)
            const swing = half * rough * Math.sin(t * 2.3 + i * 1.1 + p.x * 3)
            if (y1 > y0) ctx.drawImage(p.img.gloss, 0, i * src, p.img.gloss.width, src, left + swing, y0, edge, y1 - y0)
          }
          ctx.restore()
          puddlesShown++
        }
      }
      stats.puddles = puddlesShown
      // 2) Sunlight: the rays arrive practically parallel – so a straight gradient across the image, brighter on the
      //    sunny side, in a transparent warm white. It never runs out to nothing: the far side keeps a third of it
      //    (together with the daylight above no side looks like night). Fades in at dusk, a low sun reaches further;
      //    weaker the more rain, snow, fog or a thunderstorm veil it. Heat: a little stronger, plus a bright veil.
      // half the extent of the frame in the direction of the sun
      const reach = sunlit ? 0.5 * (Math.abs(sun.dir[0]) * box.w + Math.abs(sun.dir[1]) * box.h) : 0
      if (sunlit) {
        onEdge()
        const strength = (0.1 - 0.07 * cloud) * (1 - 0.4 * cloud) * clearAir * up * (1 + 0.35 * heat) * k
        const far = 0.35 + 0.65 * low
        const g = ctx.createLinearGradient(mx + sun.dir[0] * reach, my + sun.dir[1] * reach, mx - sun.dir[0] * reach * far, my - sun.dir[1] * reach * far)
        g.addColorStop(0, rgba(sunColor, 1)); g.addColorStop(0.5, rgba(sunColor, 0.6)); g.addColorStop(1, rgba(sunColor, 0.33))
        ctx.globalAlpha = clamp(strength, 0, 0.16); ctx.fillStyle = g; ctx.fillRect(box.x, box.y, box.w, box.h)
        if (heat > 0) wash(sunColor, 0.03 * heat * up * k)
      } else if (moonlit > 0.02) {
        // moonlight: the same gradient from the side of the moon, far weaker and cool
        onEdge()
        const far = 0.5 * (Math.abs(moon.dir[0]) * box.w + Math.abs(moon.dir[1]) * box.h)
        const g = ctx.createLinearGradient(mx + moon.dir[0] * far, my + moon.dir[1] * far, mx - moon.dir[0] * far, my - moon.dir[1] * far)
        g.addColorStop(0, rgba(col.moon, 1)); g.addColorStop(1, rgba(col.moon, 0.3))
        ctx.globalAlpha = 0.07 * moonlit * k; ctx.fillStyle = g; ctx.fillRect(box.x, box.y, box.w, box.h)
      }
      flushEdge()
      // 3) Clouds: a few large, soft blobs, move in the wind direction – consistent with the wind lines, a little slower
      //    (CLOUD_PACE) and all about equally fast. They reach up to the wall (without a margin).
      for (const c of clouds) {
        if (dt) { c.x += wv[0] * pace * CLOUD_PACE * c.v * dt; c.y += wv[1] * pace * CLOUD_PACE * c.v * dt }
        if (c.x < box.x - c.w / 2) c.x += box.w + c.w; if (c.x > bx1 + c.w / 2) c.x -= box.w + c.w
        if (c.y < box.y - c.h / 2) c.y += box.h + c.h; if (c.y > by1 + c.h / 2) c.y -= box.h + c.h
        ctx.globalAlpha = c.night ? (0.06 + 0.06 * cloud) * k * dark : (0.44 - 0.17 * cloud) * (1 - 0.4 * veil) * k * (1 - dark)
        ctx.drawImage(c.img, c.x - c.w / 2, c.y - c.h / 2, c.w, c.h)
      }
      // 4) Fog: an even veil, above it sluggish banks that move with the wind – up to the wall (without a margin); as
      //    dense as fx.fog (a thin mist beside rain, full fog)
      const fog = fogOf()
      if (banks.length && fog > 0) {
        wash(col.fog, 0.05 * pk * fog)
        for (const b of banks) {
          if (dt) { b.x += wv[0] * b.v * (0.5 + wind) * dt; b.y += wv[1] * b.v * (0.5 + wind) * dt }
          if (b.x < box.x - b.w / 2) b.x += box.w + b.w; if (b.x > bx1 + b.w / 2) b.x -= box.w + b.w
          if (b.y < box.y - b.h / 2) b.y += box.h + b.h; if (b.y > by1 + b.h / 2) b.y -= box.h + b.h
          ctx.globalAlpha = 0.16 * pk * (0.5 + 0.5 * fog)
          ctx.drawImage(b.img, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h)
        }
      }
      // 5) Sun rays: shafts of light in the direction of the light, above the cloud shadows, in the warm tint of the
      //    sunlight. Each one lives on its own (bornRay, rayGlow): it fades in, shimmers, breathes in width, turns a
      //    little and fades out; then a new one appears elsewhere, in another shape. The house throws a shadow shaft
      //    into them (shadeRays) – they are drawn alone on the margin image and laid onto the main image at once.
      let lit = 0, blocked = 0
      if (sunlit && rays.length) {
        const beamImg = beamsOf(sunColor)
        onEdge()
        const cloudy = cloud >= 0.2, ax = -sun.dir[0], ay = -sun.dir[1], angle = Math.atan2(ay, ax)
        const across = 0.5 * (Math.abs(ay) * box.w + Math.abs(ax) * box.h), span = Math.max(box.w, box.h) / Math.sqrt(more)
        // strongest where gaps in the clouds bundle the light; under a closed cover they fade away
        // and the rain, snow and fog in front of the sun (veil) – so a shower under a broken sky has rays too
        const power = (0.13 + 0.04 * Math.sin(Math.PI * cloud)) * clamp((1 - cloud) / 0.1, 0.12, 1) * (1 + 0.35 * heat * (1 - cloud)) * clearAir * up * k
        // The rays wander with the wind like the clouds whose gaps they fall through: what shows from above is the
        // movement across the light, at the pace of the clouds (on a clear day only with the haze, RAY_HAZE). If the
        // wind blows almost along the light, they still wander slowly to one side (RAY_SIDE_MIN) – standing rays under
        // moving clouds would look wrong.
        if (dt) {
          const side = wv[1] * ax - wv[0] * ay
          rayDrift += (Math.abs(side) < RAY_SIDE_MIN ? (side < 0 ? -RAY_SIDE_MIN : RAY_SIDE_MIN) : side) * pace * CLOUD_PACE * (cloudy ? 1 : RAY_HAZE) * dt
        }
        // moved with the plan (carry) and with the wind: offset across the light; one that leaves comes back in on the
        // opposite side
        const pan = (rayPan[1] * ax - rayPan[0] * ay + rayDrift) / (across || 1)
        // where rays cross, their light adds up
        ctx.globalCompositeOperation = 'lighter'
        ctx.fillStyle = sunColor
        for (const r of rays) {
          if (dt && (r.age += dt) >= r.life + r.rest) bornRay(r, false)
          const glow = rayGlow(r, t)
          if (glow < 0.01) continue
          lit += glow
          let off = r.off + pan + 0.03 * Math.sin(t * 0.11 + r.ph2) + 1
          off = off - 2 * Math.floor(off / 2) - 1
          // it reaches out over the first half of its life: from `grow` of its length to all of it
          let out = Math.min(1, r.age / (0.5 * r.life))
          out = r.grow + (1 - r.grow) * out * out * (3 - 2 * out)
          const wide = r.w * span * (0.85 + 0.15 * Math.sin(t * r.sp2 + r.ph)), whole = 2 * reach * r.len * (0.75 + 0.5 * low)
          const long = whole * out, from = r.start * whole, alpha = clamp(power * r.a * glow, 0, 0.26)
          ctx.save()
          ctx.translate(mx - ax * reach - ay * off * across, my - ay * reach + ax * off * across)
          ctx.rotate(angle + off * RAY_FAN + r.tilt + 0.012 * Math.sin(t * r.sp2 * 0.7 + r.ph2))
          // a soft glow around the shaft, then the shaft itself
          ctx.globalAlpha = alpha * 0.45
          ctx.drawImage(beamImg[0], from - long * 0.04, -wide * 1.3, long * 1.08, wide * 2.6)
          ctx.globalAlpha = alpha
          ctx.drawImage(beamImg[r.shape], from, -wide / 2, long, wide)
          // dust in the light: single motes drift along the shaft and glint
          for (const m of r.motes) {
            if (dt && (m.u += m.s * dt) > 0.95) m.u = 0.05
            const shine = Math.min(1, m.u / 0.15) * (1 - m.u) * (0.5 + 0.5 * Math.sin(t * 1.7 + m.ph))
            ctx.globalAlpha = clamp(alpha * 3.4 * shine, 0, 0.6)
            ctx.fillRect(from + m.u * long - m.r, (m.v + 0.06 * Math.sin(t * 0.4 + m.ph)) * wide - m.r, m.r * 2, m.r * 2)
          }
          ctx.restore()
        }
        ctx.globalCompositeOperation = 'source-over'
        if (lit) blocked = shadeRays(painted, mask, ax, ay)
        flushEdge()
      }
      stats.rays = lit
      stats.blocked = blocked
      // 5b) Heat (since 0.27.1): the walls in the sun give their heat off – gently waving lines detach from them, three
      //     behind each other, drift away from the wall and dissolve. Each lives on its own; where it starts is a share of the
      //     length of all hot walls (pick), so it keeps its wall while the plan moves.
      let hazes = 0
      if (shimmers.length && sunlit && heat > 0 && day > 0.4) {
        const cell = view && view.s > 0 ? view.s : 30, walls = hotWalls(mask, sun.dir, 0.9 * cell)
        if (walls.total > 0) {
          onEdge()
          ctx.strokeStyle = sunColor; ctx.lineCap = 'round'; ctx.lineWidth = 1
          for (const s of shimmers) {
            if (dt) s.age += dt
            if (s.fresh || s.age >= s.life) {
              s.pick = Math.random(); s.life = rnd(2.4, 5); s.age = s.fresh ? rnd(0, s.life) : 0
              s.w = rnd(0.9, 2.2); s.far = rnd(0.5, 1.3); s.ph = rnd(0, TAU); s.fresh = false
            }
            let along = s.pick * walls.total, edge = walls.edges[0]
            for (const w of walls.edges) { edge = w; if (along <= w.len) break; along -= w.len }
            const p = s.age / s.life, glow = Math.sin(Math.PI * p), out = wall / 2 + MARGIN + 3 + p * s.far * cell
            const half = Math.min(s.w * cell, edge.len) / 2, mid = clamp(along, half, edge.len - half)
            const x0 = edge.x + edge.tx * mid + edge.nx * out, y0 = edge.y + edge.ty * mid + edge.ny * out
            for (let line = 0; line < 3; line++) {
              ctx.globalAlpha = clamp(0.26 * heat * glow * (1 - 0.3 * line) * up * k, 0, 0.26)
              ctx.beginPath()
              for (let i = 0; i <= 14; i++) {
                const q = i / 14, run = (q - 0.5) * 2 * half * (1 - 0.15 * line)
                const wave = (0.9 + 1.3 * p) * Math.sin(Math.PI * q) * Math.sin(q * 6.5 + t * 2.6 + s.ph + line * 0.9) + line * (3 + 1.5 * p)
                if (i) ctx.lineTo(x0 + edge.tx * run + edge.nx * wave, y0 + edge.ty * run + edge.ny * wave)
                else ctx.moveTo(x0 + edge.tx * run + edge.nx * wave, y0 + edge.ty * run + edge.ny * wave)
              }
              ctx.stroke()
            }
            hazes++
          }
        }
      }
      stats.haze = hazes
      // 6) Stars: since 0.30 they show only in the reflections – in the puddles and in the hoarfrost (above,
      //    section 1), no longer in the sky above the plan (wish of the operator). The shooting star went with them.
      // 7) Wind: lines with a fading tail move in the flow field around the house. Amount, length and speed show the
      //    wind force; in the lee small vortices detach alternately left and right with more wind.
      if (wisps.length) {
        onEdge()
        const swirl = clamp(((fx.wind || 0) - EDDY_MIN) / 0.5, 0, 1), lee = flow.lee
        if (dt) {
          if (swirl > 0 && lee && lee.c1 - lee.c0 > 30) {
            const width = lee.c1 - lee.c0
            nextEddy -= dt
            if (nextEddy <= 0 && eddies.length < 4) {
              const R = clamp(0.2 * width, 16, 64), across = eddySide > 0 ? lee.c1 - 0.12 * width : lee.c0 + 0.12 * width, along = lee.s + 0.6 * R
              // sense of rotation like the shear layer at this flank: fast wind outside, the calm lee inside
              eddies.push({ x: along * wv[0] - across * wv[1], y: along * wv[1] + across * wv[0], R, spin: -eddySide, age: 0,
                life: clamp(3.2 * width / (0.55 * pace), 2.5, 7), g: 0 })
              eddySide = -eddySide
              nextEddy = clamp(2.5 * width / pace, 1.2, 5)
            }
          }
          eddies = eddies.filter(e => (e.age += dt) < e.life)
          for (const e of eddies) {
            e.x += wv[0] * 0.55 * pace * dt; e.y += wv[1] * 0.55 * pace * dt; e.R += 3 * dt
            e.g = e.spin * (0.4 + 0.45 * swirl) * Math.sin(Math.PI * e.age / e.life)   // fades in and out softly
          }
        }
        // this many lines move right now: more in a gust, fewer in between (the others rest until it is their turn)
        const active = Math.min(wisps.length, wispCount(wind))
        // Restart a wind line at a random free place – or let it rest if fewer are moving right now.
        const renew = (p, index) => {
          if (index >= active) { p.n = 0; p.fresh = true; return }
          for (let i = 0; i < 6; i++) { p.x = rnd(box.x, bx1); p.y = rnd(box.y, by1); if (!flowAt(p.x, p.y)) break }
          p.age = 0; p.life = rnd(1.8, 3.6); p.n = 1; p.h[0] = p.x; p.h[1] = p.y; p.fresh = false; p.out = 0; p.due = 0
        }
        // Move a particle of the wind one step with the flow and continue its trail. If it runs
        // towards a wall, it fades out before (out counts down) and does not end abruptly; used-up ones restart.
        const advance = (p, pace_step, index) => {
          if (p.fresh || p.age >= p.life || p.x < box.x - 24 || p.x > bx1 + 24 || p.y < box.y - 24 || p.y > by1 + 24) return renew(p, index)
          const inside = flowAt(p.x, p.y)             // after this fvx, fvy hold for this point
          if (inside && !(p.out > 0)) p.out = FADE_OUT
          if (!inside) {
            p.x += fvx * pace * pace_step; p.y += fvy * pace * pace_step
            p.sp = Math.sqrt(fvx * fvx + fvy * fvy)
            // look-ahead: where the line would be shortly – if the building lies there, it starts fading out now
            if (!(p.out > 0) && p.sp > 0.05) {
              const ahead = clamp(pace * p.sp * FADE_OUT, 12, 56) / p.sp
              if (solidAt(p.x + fvx * ahead, p.y + fvy * ahead)) p.out = FADE_OUT
            }
          }
          if (p.out > 0 && (p.out -= pace_step) <= 0) return renew(p, index)
          p.age += pace_step
          // the tail gets a new point every TRAIL_STEP seconds, in between only its head moves (since 0.30.3: at the
          // fast pace a point per frame would halve the tail)
          p.due = (p.due || 0) + pace_step
          if (p.due >= TRAIL_STEP - 0.002) {
            p.due = 0
            p.h.copyWithin(2, 0, TRAIL * 2 - 2)
            if (p.n < TRAIL) p.n++
          }
          p.h[0] = p.x; p.h[1] = p.y
        }
        if (!warm) {
          // lead-in: the tails are there from the first frame. Reduced motion: longer, standing streamlines.
          warm = true
          const stride = REDUCED ? 1 / 12 : 1 / 30
          for (const p of wisps) p.fresh = true
          for (let i = 0; i <= TRAIL; i++) for (let j = 0; j < wisps.length; j++) advance(wisps[j], stride, j)
          for (const p of wisps) if (p.n) p.age = REDUCED ? p.life / 2 : rnd(0.25, 0.75) * p.life
        } else if (dt) {
          for (let j = 0; j < wisps.length; j++) advance(wisps[j], dt, j)
        }
        // tail: brightest in front, fading towards the back; every line fades in and out, more delicate in the lee.
        // One path is drawn per brightness level (a few stroke calls for all lines).
        for (const s of shades) s.length = 0
        for (const p of wisps) {
          if (p.n < 2) continue
          const fade = p.out > 0 ? p.out / FADE_OUT : 1
          const glow = Math.min(1, p.age / 0.5, (p.life - p.age) / 0.7) * clamp(p.sp * 1.6, 0.35, 1) * fade, h = p.h
          for (let i = 0; i < p.n - 1; i++) {
            const shade = Math.ceil(glow * (1 - i / (TRAIL - 1)) * SHADES) - 1
            if (shade < 0) break
            shades[shade].push(h[2 * i], h[2 * i + 1], h[2 * i + 2], h[2 * i + 3])
          }
        }
        // interplay: drifting snow in snowfall (snow colour), rain and fog dampen the lines
        const strength = clamp(0.5 + (fx.wind || 0) * 1.1, 0.5, 1) * (1 - 0.4 * (fx.rain || 0)) * (1 - 0.3 * fogOf())
        ctx.strokeStyle = fx.snow > 0 ? col.snow : col.rain; ctx.lineWidth = 1.1; ctx.lineCap = 'butt'
        for (let b = 0; b < SHADES; b++) {
          const s = shades[b]
          if (!s.length) continue
          ctx.globalAlpha = 0.28 * (b + 1) / SHADES * strength * pk
          for (let from = 0; from < s.length; from += 4 * LINE_BATCH) {
            ctx.beginPath()
            for (let i = from, end = Math.min(s.length, from + 4 * LINE_BATCH); i < end; i += 4) { ctx.moveTo(s[i], s[i + 1]); ctx.lineTo(s[i + 2], s[i + 3]) }
            ctx.stroke()
          }
        }
      }
      // 8) Rain: fine, slanted strokes in two depths; slant by wind, density and speed by rain strength.
      //    Drizzle falls shorter and slower. Every drop has its target on the ground somewhere in the image: there it ends,
      //    and exactly there its ripple spreads – no ripple without a drop, no drop without a ripple.
      const slant = fallSlant = clamp(wv[0] * (0.25 + wind * 0.9), -0.9, 0.9)
      // A drop or hailstone lands: a ripple on the ground – and if it hits a puddle, a wave across its water (position
      // and reach in radii of the puddle, so it stays in it while the plan moves).
      const land = (x, y, R, life) => {
        if (ripples.length < MAX_RIPPLES) ripples.push({ x, y, t: 0, life, R })
        if (!view || wet <= 0.03) return
        for (const p of puddles) {
          const body = p.r * view.s * wet, dx = (x - view.x - p.x * view.s) / body, dy = (y - view.y - p.y * view.s) / body
          if (dx * dx + dy * dy > 2.6 || p.waves.length >= 10) continue
          p.waves.push({ x: dx, y: dy, t: 0, life: rnd(1.1, 1.9), R: rnd(0.4, 0.75) })
          return
        }
      }
      // Restart a drop or hailstone: the target is a point on the ground, it starts a bit above it – offset
      // the way the wind slants the fall. spread = somewhere along the way (the first time, so that not all
      // land at once).
      const launch = (d, spread) => {
        const height = Math.max(90, rnd(0.3, 0.75) * box.h)
        d.ly = rnd(box.y, by1); d.y0 = d.ly - height
        d.y = spread ? rnd(d.y0, d.ly) : d.y0
        d.x = rnd(box.x, bx1) - slant * (d.ly - d.y)
        d.fresh = false
      }
      if (drops.length || pellets.length || ripples.length || flakes.length || leaves.length || glints.length || (fx.thunder && !REDUCED && now)) onEdge()
      if (drops.length) {
        const rain = fx.rain || 0, fine = rain < 0.3 ? 0.65 : 1, speed = (360 + 340 * rain) * (rain < 0.3 ? 0.75 : 1)
        ctx.strokeStyle = col.rain; ctx.lineCap = 'round'
        for (let pass = 0; pass < 2; pass++) {
          const near = pass === 1, sp = speed * (near ? 1 : 0.7), len = (near ? 16 : 9) * fine
          ctx.globalAlpha = (near ? 0.42 : 0.24) * pk; ctx.lineWidth = near ? 1.2 : 0.9
          let held = 0
          ctx.beginPath()
          for (const d of drops) {
            if (d.near !== near) continue
            if (++held > LINE_BATCH) { ctx.stroke(); ctx.beginPath(); held = 1 }
            if (d.fresh) launch(d, true)
            if (dt) { const far = sp * d.v * dt; d.y += far; d.x += slant * far }
            if (d.y >= d.ly) {
              if (near) land(d.x, d.ly, rnd(6, 11), rnd(0.5, 0.85)); else land(d.x, d.ly, rnd(3.5, 6), rnd(0.3, 0.5))
              launch(d, false)
            }
            // the stroke never reaches back beyond the start point: a new drop grows out of it
            const top = Math.max(d.y0, d.y - len * d.l)
            ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - slant * (d.y - top), top)
          }
          ctx.stroke()
        }
      }
      // 9) Hail: fast, bright stones; where one lands, a short, tight ripple
      if (pellets.length) {
        ctx.globalAlpha = 0.55 * pk; ctx.fillStyle = col.snow; ctx.beginPath()
        let held = 0
        for (const p of pellets) {
          if (++held > ARC_BATCH) { ctx.fill(); ctx.beginPath(); held = 1 }
          if (p.fresh) launch(p, true)
          if (dt) { const far = 640 * p.v * dt; p.y += far; p.x += slant * far }
          if (p.y >= p.ly) { land(p.x, p.ly, rnd(3, 5), rnd(0.25, 0.4)); launch(p, false) }
          ctx.moveTo(p.x + p.r, p.y); ctx.arc(p.x, p.y, p.r, 0, TAU)
        }
        ctx.fill()
      }
      // ripples: spread and fade; one path per brightness level
      if (ripples.length) {
        let kept = 0
        for (const list of rings) list.length = 0
        for (let i = 0; i < ripples.length; i++) {
          const s = ripples[i]
          s.t += dt || 0
          if (s.t >= s.life) continue
          ripples[kept++] = s
          const p = s.t / s.life
          rings[Math.min(RINGS - 1, Math.floor(p * RINGS))].push(s.x, s.y, 1.5 + p * s.R)
        }
        ripples.length = kept
        ctx.strokeStyle = col.rain; ctx.lineWidth = 1
        for (let b = 0; b < RINGS; b++) {
          const list = rings[b]
          if (!list.length) continue
          ctx.globalAlpha = (1 - (b + 0.5) / RINGS) * 0.34 * pk
          for (let from = 0; from < list.length; from += 3 * ARC_BATCH) {
            ctx.beginPath()
            for (let i = from, end = Math.min(list.length, from + 3 * ARC_BATCH); i < end; i += 3) { ctx.moveTo(list[i] + list[i + 2], list[i + 1]); ctx.arc(list[i], list[i + 1], list[i + 2], 0, TAU) }
            ctx.stroke()
          }
        }
      }
      stats.ripples = ripples.length
      // 10) Snow: small flakes in two depths, slow, swaying slightly (sleet falls faster). The wind
      //     offsets them – with the flow around the house and through the vortices; they still always fall downwards.
      if (flakes.length) {
        const sleet = fx.rain > 0 ? 1.7 : 1
        ctx.fillStyle = col.snow
        for (let pass = 0; pass < 2; pass++) {
          const near = pass === 1
          ctx.globalAlpha = (near ? 0.6 : 0.36) * pk
          let held = 0
          ctx.beginPath()
          for (const f of flakes) {
            if (f.near !== near) continue
            if (++held > ARC_BATCH) { ctx.fill(); ctx.beginPath(); held = 1 }
            if (dt) {
              const fall = (near ? 34 : 18) * f.v * sleet * (1 + 0.6 * wind)
              flowAt(f.x, f.y)
              f.ph += dt * 1.3
              f.y += Math.max(0.3 * fall, fall + (fvy - wv[1]) * wind * 46) * dt
              f.x += (Math.sin(f.ph) * f.sw + fvx * wind * 46) * dt
            }
            if (f.y > by1 + 4) { f.y = box.y - 4; f.x = rnd(box.x, bx1) }
            if (f.y < box.y - 8) f.y += box.h + 12      // pushed out at the top with the plan: back in at the bottom
            if (f.x < box.x - 6) f.x += box.w + 12; if (f.x > bx1 + 6) f.x -= box.w + 12
            const r = (near ? 2.5 : 1.4) * f.r
            ctx.moveTo(f.x + r, f.y); ctx.arc(f.x, f.y, r, 0, TAU)
          }
          ctx.fill()
        }
      }
      // 11) Leaves (from 15 km/h): carried by the flow around the house and into the vortices – as fast as the wind
      //     lines, in the accent colour, dampened like the warmest place of the heat map. Since 0.33.2 a leaf sways
      //     like a falling leaf seen from above: it slides to and fro across the wind (slower at the turning points,
      //     quicker with more wind), points where it goes, leans into every swing and banks there; where its way bends
      //     sharply it whirls once around itself, and it goes around the house, never into it. Up to 0.33.1 it
      //     spun around its middle at a fixed rate (wish of the operator: swayed by the wind, not a plain turn).
      if (leaves.length) {
        ctx.globalAlpha = LEAF_ALPHA * pk; ctx.fillStyle = col.leaf
        for (const l of leaves) {
          // swing = where the leaf is in its sway across the wind (−1…1), cross = how fast it crosses right now
          const swing = Math.sin(l.ph), cross = Math.cos(l.ph)
          if (dt) {
            const rate = l.sw * (1.4 + 0.9 * wind), sp = l.v * pace * (0.9 + 0.1 * Math.abs(cross)), side = cross * l.amp * rate
            const inside = flowAt(l.x, l.y)
            let vx = 0.75 * fvx + 0.25 * wv[0], vy = 0.75 * fvy + 0.25 * wv[1]   // a remainder of free wind: no leaf stays lying in the lee
            // in front of a wall the flow all but stops: a leaf keeps most of its pace and goes around with it
            const slow = Math.hypot(vx, vy)
            if (slow > 0.02 && slow < LEAF_SLOWEST) { vx *= LEAF_SLOWEST / slow; vy *= LEAF_SLOWEST / slow }
            let mx2 = vx * sp - vy * side, my2 = vy * sp + vx * side
            /* Never into the house: inside it the flow field knows only the free wind, at full pace – a leaf that
               drifted against a wall shot into it "as if sucked in" (report of the operator) before the house hid it.
               It now slides along the wall instead: the part of its way that is free, at its whole pace. (A leaf that
               is already inside – the plan was moved under it – drifts out with the free wind, unseen.) */
            if (!inside && solidAt(l.x + mx2 * dt * 2, l.y + my2 * dt * 2)) {
              const go = Math.hypot(mx2, my2), freeX = !solidAt(l.x + mx2 * dt * 2, l.y), freeY = !solidAt(l.x, l.y + my2 * dt * 2)
              if (freeX && (!freeY || Math.abs(mx2) >= Math.abs(my2))) { mx2 = (mx2 < 0 ? -1 : 1) * go; my2 = 0 }
              else if (freeY) { my2 = (my2 < 0 ? -1 : 1) * go; mx2 = 0 }
              else { mx2 = 0; my2 = 0 }
            }
            l.x += mx2 * dt; l.y += my2 * dt
            l.ph += rate * dt
            // the nose follows the way it goes and leans into every swing; it turns softly, never at once
            const way = mx2 || my2 ? Math.atan2(my2, mx2) : l.way || 0
            let turn = way + 0.45 * swing - l.rot
            turn -= TAU * Math.round(turn / TAU)
            l.rot += turn * Math.min(1, dt * 4)
            // a whirl now and then: when its way bends sharply (around a corner, into a vortex) the leaf spins once
            // around itself, in the sense of the bend – and rarely by itself in a gust
            let bend = way - (l.way == null ? way : l.way)
            bend -= TAU * Math.round(bend / TAU)
            l.way = way
            if (!l.whirl && (Math.abs(bend) > LEAF_BEND * dt || Math.random() < 0.03 * wind * dt)) l.whirl = (bend < 0 ? -1 : 1) * TAU
            if (l.whirl) {
              const step = Math.min(Math.abs(l.whirl), (5 + 6 * wind) * dt) * (l.whirl < 0 ? -1 : 1)
              l.whirl -= step; l.spun = (l.spun || 0) + step
              if (Math.abs(l.whirl) < 1e-3) { l.whirl = 0; l.spun = 0 }
            }
          }
          if (l.x < box.x - 12) l.x += box.w + 24; if (l.x > bx1 + 12) l.x -= box.w + 24
          if (l.y < box.y - 12) l.y += box.h + 24; if (l.y > by1 + 12) l.y -= box.h + 24
          // banked at the ends of a swing (seen from above: narrower, a little darker), flat in the middle of it
          const flat = Math.cos(1.2 * swing)
          ctx.globalAlpha = LEAF_ALPHA * pk * (0.72 + 0.28 * flat)
          ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot + (l.spun || 0)); ctx.scale(1, 0.3 + 0.7 * flat)
          ctx.beginPath(); ctx.moveTo(-l.s, 0); ctx.quadraticCurveTo(-0.15 * l.s, -l.s * 0.78, l.s, 0); ctx.quadraticCurveTo(-0.15 * l.s, l.s * 0.78, -l.s, 0)
          ctx.moveTo(-l.s, 0); ctx.lineTo(-1.45 * l.s, 0.09 * l.s); ctx.lineTo(-1.45 * l.s, -0.09 * l.s); ctx.closePath()   // the stem
          ctx.fill(); ctx.restore()
        }
      }
      // 12) Hoarfrost: single crystals glint briefly – brighter in sunlight
      if (glints.length) {
        // a small four-pointed star: two slim diamonds crossed, a bright core
        ctx.fillStyle = col.snow
        const sparkle = 0.32 * (1 + 0.3 * up) * k
        for (const s of glints) {
          const a = Math.pow(Math.max(0, Math.sin(s.ph + t * s.sp * 0.6)), 8)
          if (a < 0.03) continue
          const x = box.x + s.u * box.w, y = box.y + s.v * box.h, r = s.r * (0.6 + 0.4 * a), slim = 0.16 * r + 0.3
          ctx.globalAlpha = Math.min(1, a * s.a * sparkle)
          ctx.beginPath()
          ctx.moveTo(x - r, y); ctx.lineTo(x, y - slim); ctx.lineTo(x + r, y); ctx.lineTo(x, y + slim); ctx.closePath()
          ctx.moveTo(x, y - r); ctx.lineTo(x + slim, y); ctx.lineTo(x, y + r); ctx.lineTo(x - slim, y); ctx.closePath()
          ctx.arc(x, y, slim * 1.3, 0, TAU)
          ctx.fill()
        }
      }
      // 13) Thunderstorm: short, double brightening pulse every 8–25 s, occasionally a lightning bolt at the edge (with a soft glow)
      if (!flash) flashNow = 0
      if (fx.thunder && !REDUCED && now) {
        if (!flash && now >= nextFlash) {
          flash = { t0: now, len: rnd(120, 250), bolt: Math.random() < 0.45 ? bolt(box, cx, rad) : null }
          nextFlash = now + rnd(8000, 25000)
        }
        if (flash) {
          const ft = now - flash.t0, L = flash.len
          const env = ft < L ? Math.sin(Math.PI * ft / L) : ft < L * 1.6 ? 0 : ft < L * 2.4 ? 0.6 * Math.sin(Math.PI * (ft - L * 1.6) / (L * 0.8)) : -1
          flashNow = Math.max(0, env)
          if (env < 0) flash = null
          else if (env > 0) {
            wash(col.flash, env * (0.12 + 0.08 * dark) * k)
            if (flash.bolt) {
              ctx.strokeStyle = col.flash; ctx.lineJoin = 'round'; ctx.lineCap = 'round'
              for (const pass of [[5, 0.1], [1.3, 0.55]]) {
                ctx.lineWidth = pass[0]; ctx.globalAlpha = env * pass[1] * k
                ctx.beginPath()
                for (const seg of flash.bolt) { ctx.moveTo(seg[0][0], seg[0][1]); for (let i = 1; i < seg.length; i++) ctx.lineTo(seg[i][0], seg[i][1]) }
                ctx.stroke()
              }
            }
          }
        }
      }
      flushEdge()
      edgeCtx.restore()
      mainCtx.restore()
      punch(mainCtx, false)      // clouds and fog: exactly up to the wall, nothing inside
      const inside0 = performance.now()
      drawIndoor(mask, sun, t, dt, { day, dark, k, cloud, veil, sunlit, sunColor, moonlit, heat })
      const end = performance.now()
      // what drawing costs (since 0.28, for dev/measure.py and the diagnosis): moving averages in ms per frame
      stats.drawMs = Math.round((stats.drawMs * 0.9 + (end - began) * 0.1) * 100) / 100
      stats.indoorMs = Math.round((stats.indoorMs * 0.9 + (end - inside0) * 0.1) * 100) / 100
      if (!shown) { shown = true; setTimeout(() => { canvas.style.opacity = '' }, 30) }
    }
    /* The inside layer (since 0.27), drawn onto the main image after the building was punched out: light through the
       windows and the sound waves of speakers (getIndoor, plan units). Light (since 0.27.1): every window spreads a
       glow through the home – its image comes from the floor plan and follows the path through the rooms, so it passes
       open doors and stops at walls; it is drawn as bright as the window is right now. Rays – the patch on the floor
       and the shafts above it – exist only at windows the sun or the moon shines into, and they follow its position.
       Patch, shafts and sound are clipped to their room; the walls are cut out again afterwards, only the bloom of a
       sunlit window lies on top of its wall. dt = seconds since the last frame (0 = a calm image). e = what the frame
       already knows: day and dark (0…1), k (strength), cloud, veil (what rain, snow, fog, thunder put in front of the
       light, 0…1), sunlit, sunColor, moonlit (0…1), heat. */
    function drawIndoor(mask, sun, t, dt, e) {
      const indoor = opts.getIndoor ? opts.getIndoor() : null, v = mask.view, c = mainCtx, box = mask.box
      stats.windows = stats.beams = stats.sound = stats.doors = stats.lamps = stats.symbols = 0
      if (!indoor || !v || !(v.s > 0)) return
      const polys = mask.polys || [], at = p => [v.x + p[0] * v.s, v.y + p[1] * v.s], wall = mask.wall || 6
      // limit drawing to one room; false if the room does not exist (any more)
      const enter = index => {
        const poly = polys[index]
        if (!poly || poly.length < 3) return false
        c.save()
        c.beginPath(); c.moveTo(poly[0][0], poly[0][1])
        for (let i = 1; i < poly.length; i++) c.lineTo(poly[i][0], poly[i][1])
        c.closePath(); c.clip()
        return true
      }
      // the outlines of all rooms as one path
      const allRooms = () => {
        c.beginPath()
        for (const poly of polys) { if (poly.length < 3) continue; c.moveTo(poly[0][0], poly[0][1]); for (let i = 1; i < poly.length; i++) c.lineTo(poly[i][0], poly[i][1]); c.closePath() }
      }
      // a round glow that fades outwards – the image of it (disc), scaled, in place of a gradient per call
      const glow = (x, y, r, color, alpha) => {
        c.globalAlpha = clamp(alpha, 0, 1); c.drawImage(disc(color), x - r, y - r, 2 * r, 2 * r)
        c.globalAlpha = 1
      }
      // lay the image of a light patch (pane) onto the floor: its top edge from a to b, running along (lx, ly) – pixels
      // per grid cell – from `near` to `near + deep` cells
      const lay = (img, a, b, lx, ly, near, deep, alpha) => {
        c.save()
        c.transform((b[0] - a[0]) / PANE_W, (b[1] - a[1]) / PANE_W, lx * deep / PANE_H, ly * deep / PANE_H, a[0] + lx * near, a[1] + ly * near)
        c.globalAlpha = alpha; c.drawImage(img, 0, 0)
        c.restore()
      }
      c.save()
      c.beginPath(); c.rect(box.x, box.y, box.w, box.h); c.clip()
      // 1) Light through the windows. What every window lets in: sky = the light of the sky by day, under any sky;
      //    direct = the sun by day, the moon in a clear night, if it stands on the side of the window – weaker and
      //    softer under clouds (pane with `soft`).
      const blooms = [], lights = [], bright = {}, cast = indoor.cast, panes = {}
      // the scale the plan is painted at (pixels per cell) – during a gesture the one before it, so that zooming
      // casts no light anew until the plan is drawn anew
      const grain = v.s / (shift && shift.k > 0 ? shift.k : 1)
      // the light a window casts (since 0.33): kept per place of the window until a wall or a door changes
      const paneField = w => {
        if (!cast) return null
        const res = castRes(true, grain), key = [cast.rev, w.room, w.a.concat(w.b).map(n => n.toFixed(3)).join(','), res].join('|')
        return (panes[key] = paneFields[key] || castField(windowSource(w, res), cast, document.createElement('canvas')))
      }
      let tint = e.sunColor, patchImg = null
      if (!fx.indoor_only && indoor.windows.length) {
        const skylight = e.day * ((1 - 0.4 * e.cloud) * (1 - e.veil) + 0.5 * e.veil)
        let dir = null, el = 0, power = 0, soft = 0
        if (e.sunlit && sun.el > 0.5) {
          // through clouds less of it arrives; while clouds pass in front of the sun it swells and fades slowly
          const passing = 1 - 0.25 * Math.sin(Math.PI * e.cloud) * (1 - Math.sin(t * 0.19) * Math.sin(t * 0.07 + 1.3))
          // rain, snow and fog dim it and scatter it: the patch gets weaker and softer (since 0.27.5)
          dir = sun.dir; el = sun.el; soft = Math.round(clamp(e.cloud + e.veil, 0, 1) * 2)
          power = (1 - 0.8 * Math.pow(e.cloud, 1.5)) * (1 - e.veil) * passing * clamp(sun.el / 4, 0, 1) * (1 + 0.25 * e.heat)
        } else if (e.moonlit > 0) {
          dir = sun.moon.dir; el = sun.moon.el; power = MOON_LIGHT * e.moonlit; tint = col.moon
        }
        if (dir) patchImg = paneImg[tint + '|' + soft] || (paneImg[tint + '|' + soft] = shared('pane|' + tint + '|' + soft, () => pane(tint, soft)))
        // by day no room is pitch dark next to the bright surroundings: a breath of light in all of them
        if (skylight > 0.02) { c.globalAlpha = 0.03 * skylight * e.k; c.fillStyle = col.light; allRooms(); c.fill() }
        // The patch on the floor reaches from where the light over the sill lands (near) to where the light below the
        // head lands. A roller shutter comes down from the head: the patch gets shorter from its far end, and less
        // sky light enters.
        indoor.windows.forEach((w, index) => {
          const a = at(w.a), b = at(w.b), sky = skylight * w.open
          // n points into the room: light comes in if the sun (or the moon) stands on the other side of the window
          const facing = dir ? -(dir[0] * w.n[0] + dir[1] * w.n[1]) : 0
          const direct = power * clamp(w.open / 0.12, 0, 1) * clamp((facing - 0.05) / 0.3, 0, 1)
          if (sky <= 0.02 && direct <= 0.01) return
          const light = { w, index, a, b, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], len: Math.hypot(b[0] - a[0], b[1] - a[1]), sky, direct, near: 0, deep: 0, lx: 0, ly: 0 }
          if (direct > 0.01) {
            const slope = Math.tan(el * Math.PI / 180), far = Math.min(WINDOW_REACH, WINDOW_HEAD / slope)
            light.near = Math.min(WINDOW_SILL / slope, far * 0.22)
            light.deep = Math.max(0.12, (far - light.near) * w.open)
            light.lx = -dir[0] * v.s; light.ly = -dir[1] * v.s
            stats.beams++
          } else light.direct = 0
          // how bright the window makes the home: the light of the sky, more with direct light
          light.level = clamp(GLOW_SKY * sky + GLOW_SUN * light.direct * (0.4 + 0.6 * w.open), 0, 0.5) * e.k
          light.field = paneField(w)
          lights.push(light)
          bright[w.room] = Math.min(1, (bright[w.room] || 0) + 0.5 * sky + 0.6 * light.direct)
          stats.windows++
        })
      }
      // the image of a glow in the colour of the light (made once per image and colour)
      const tinted = img => {
        if (img.fxTint === col.light) return img.fxCopy
        const copy = document.createElement('canvas')
        copy.width = img.width; copy.height = img.height
        const g = copy.getContext('2d')
        g.drawImage(img, 0, 0)
        g.globalCompositeOperation = 'source-in'; g.fillStyle = col.light; g.fillRect(0, 0, copy.width, copy.height)
        img.fxTint = col.light; img.fxCopy = copy
        return copy
      }
      // The glow of the windows: the light of the sky, cast from the glass (castField) – it fills the room of the
      // window, falls through open doors and inner windows into the next rooms and stops at walls (the image holds
      // that edge; the caller limits it to the rooms as a whole). A window without an image glows round into its own room.
      const spread = () => {
        for (const l of lights) {
          const field = l.field
          if (l.level < 0.004) continue
          if (field && field.img) {
            c.globalAlpha = l.level
            c.drawImage(tinted(field.img), v.x + field.x * v.s, v.y + field.y * v.s, field.w * v.s, field.h * v.s)
            c.globalAlpha = 1
          } else if (enter(l.w.room)) {
            glow(l.mid[0] + l.w.n[0] * l.len * 0.1, l.mid[1] + l.w.n[1] * l.len * 0.1, l.len * 0.8 + 2.4 * v.s, col.light, l.level)
            c.restore()
          }
        }
      }
      paneFields = panes
      if (lights.length) {
        c.save()
        allRooms(); c.clip()
        spread()
        c.restore()
      }
      // Shafts of light in the air of the room – the sun rays of the outside, continued, and alive the same way (since
      // 0.27.5): each one is a ray of its own (bornRay) that reaches out while it fades in, shimmers, breathes in width,
      // sways a little and fades out (rayGlow); then it appears at another place of the glass in another shape. Below
      // clouds they come and go faster, as outside. Dust drifts along them and glints. They do not wander with the
      // clouds: a window stays where it is, passing clouds only make its light swell and fade (`passing`).
      const shafts = l => {
        const beams = beamsOf(tint), n = clamp(Math.round(l.len / v.s * 1.5), 2, 4) + 1, angle = Math.atan2(l.ly, l.lx)
        const ux = l.b[0] - l.a[0], uy = l.b[1] - l.a[1]
        const list = fit(inRays[l.index] || (inRays[l.index] = []), n, () => bornRay({ u: rnd(0.1, 0.9) }, true))
        c.save()
        c.globalCompositeOperation = 'lighter'
        c.fillStyle = tint
        for (const r of list) {
          if (dt && (r.age += dt) >= r.life + r.rest) { bornRay(r, false); r.u = rnd(0.1, 0.9) }
          const shine = rayGlow(r, t)
          if (shine < 0.01) continue
          let out = Math.min(1, r.age / (0.5 * r.life))
          out = r.grow + (1 - r.grow) * out * out * (3 - 2 * out)
          const pos = clamp(r.u + 0.03 * Math.sin(t * 0.11 + r.ph2), 0.06, 0.94)
          const wide = l.len * (0.12 + 0.25 * r.w / 0.16) * (0.85 + 0.15 * Math.sin(t * r.sp2 + r.ph))
          const long = (l.near + l.deep * (0.85 + 0.5 * r.len / 1.35) + 0.6) * v.s * out
          const alpha = clamp(0.3 * l.direct * r.a * shine * e.k, 0, 0.34)
          c.save()
          c.translate(l.a[0] + ux * pos, l.a[1] + uy * pos)
          c.rotate(angle + r.tilt + 0.012 * Math.sin(t * r.sp2 * 0.7 + r.ph2))
          // a soft glow around the shaft, then the shaft itself – as outside
          c.globalAlpha = alpha * 0.45
          c.drawImage(beams[0], -long * 0.04, -wide * 1.3, long * 1.08, wide * 2.6)
          c.globalAlpha = alpha
          c.drawImage(beams[r.shape], 0, -wide / 2, long, wide)
          for (const m of r.motes) {
            if (dt && (m.u += m.s * dt) > 0.95) m.u = 0.05
            const glint = Math.min(1, m.u / 0.15) * (1 - m.u) * (0.5 + 0.5 * Math.sin(t * 1.7 + m.ph))
            c.globalAlpha = clamp(alpha * 3.4 * glint, 0, 0.6)
            c.fillRect(m.u * long - m.r, (m.v + 0.06 * Math.sin(t * 0.4 + m.ph)) * wide - m.r, m.r * 2, m.r * 2)
          }
          c.restore()
        }
        c.restore()
      }
      // direct light: the patch on the floor and the shafts above it, in the room of the window
      for (const l of lights) {
        if (!l.direct || !enter(l.w.room)) continue
        lay(patchImg, l.a, l.b, l.lx, l.ly, l.near, l.deep, clamp(WINDOW_LIGHT * l.direct * e.k, 0, 0.5))
        shafts(l)
        // what the lit floor throws back into the room
        glow(l.mid[0] + l.lx * (l.near + l.deep * 0.45), l.mid[1] + l.ly * (l.near + l.deep * 0.45), (2.2 + 0.45 * l.deep) * v.s + l.len * 0.5, tint, 0.085 * l.direct * e.k)
        blooms.push({ x: l.mid[0], y: l.mid[1], len: l.len, turn: Math.atan2(l.b[1] - l.a[1], l.b[0] - l.a[0]), a: l.direct * (0.4 + 0.6 * l.w.open), tint })
        c.restore()
      }
      // 2) Lamps (since 0.28): every lamp that shines lights the home in its own colour – from the whole of its symbol
      //    or from its bubble. Since 0.33 the light is cast (castField): walls throw shadows, an open door lets a
      //    cone of light into the next room, a window lets it through dimmed – also to the outside, where it lies
      //    as a faint glow. A halo lies right at the edge of the lamp. Colour and brightness are what the lamp shines right now: a white
      //    tone, a colour, the points of a gradient along a light bar, the colours of a scene. A change eases over
      //    LAMP_EASE seconds, a lamp switched off fades; a running light effect flickers (candle, fire), twinkles
      //    (sparkle, glisten) or breathes. Lamps are a little less striking by day (LAMP_DAY).
      // own clock: the first frame of an animation has no dt, but a change that starts it must ease from there on
      // (the first frame of a change counts as one frame of the pace since 0.30.3 – before it moved nothing and the
      // change only began with the frame after)
      const clock = performance.now(), live = running(), ldt = !live ? 0 : lampAt ? Math.min(0.1, (clock - lampAt) / 1000) : 1 / fpsNow()
      lampAt = live ? clock : 0
      const ease = live ? 1 - Math.exp(-ldt / LAMP_EASE) : 1, shining = [], lampRooms = {}, current = {}
      for (const l of indoor.lamps || []) {
        current[l.id] = true
        let m = lampSeen[l.id]
        if (!m) m = lampSeen[l.id] = { cols: l.colors.map(col => col.slice()), level: live ? 0 : l.level, ph: phaseOf(l.id), cv: null, key: '' }
        if (m.cols.length !== l.colors.length) { const old = m.cols; m.cols = l.colors.map((col, i) => old[Math.floor(i * old.length / l.colors.length)].slice()) }
        m.cols.forEach((col, i) => { for (let j = 0; j < 3; j++) col[j] += (l.colors[i][j] - col[j]) * ease })
        m.level += (l.level - m.level) * ease
        // its light is cast anew only when the lamp stands elsewhere, has another shape, or a wall or door changed
        const s = l.shape, where = !cast ? '' : [cast.rev, l.room, l.x.toFixed(3), l.y.toFixed(3),
          s.r != null ? 'b' : [s.rot, s.lw.toFixed(3), s.lh.toFixed(3)].join(','), castRes(false, grain)].join('|')
        if (m.where !== where) { m.where = where; m.glow = cast ? castField(lampSource(l, castRes(false, grain)), cast, m.bake || (m.bake = document.createElement('canvas'))) : null }
        l.glow = m.glow
        m.lamp = l; m.shape = mask.shape
        shining.push(m)
      }
      for (const id of Object.keys(lampSeen)) {
        if (current[id]) continue
        const m = lampSeen[id]
        m.level -= m.level * ease
        // switched off: it fades – but not on another floor or another plan, where it never stood
        if (!live || m.level < 0.01 || m.shape !== mask.shape) delete lampSeen[id]; else shining.push(m)
      }
      // running light effect: candle and fire flicker, sparkle and glisten twinkle, every other effect breathes
      const flicker = m => {
        const fxName = m.lamp.effect, p = m.ph
        if (!fxName || REDUCED || m.fxSegs) return 1     // a strip plays its effect in its colours (effectColors)
        if (fxName === 'candle' || fxName === 'fire') return 0.82 + 0.1 * Math.sin(t * 7.3 + p) * Math.sin(t * 2.9 + 2 * p) + 0.08 * Math.sin(t * 13.1 + 3 * p) * Math.sin(t * 0.7 + p)
        if (fxName === 'sparkle' || fxName === 'glisten') return 0.9 + 0.1 * Math.pow(Math.abs(Math.sin(t * 1.3 + p)), 12)
        return 0.92 + 0.08 * Math.sin(t * 0.8 + p)
      }
      // the colours of a lamp lie along its symbol – a gradient runs from one end of a light bar to the other –, at a
      // bubble across it (as HO.lightGlow lays them, 100°); plan units
      const axisOf = l => {
        const s = l.shape
        if (s.r != null) { const h = s.r + LAMP_HALO_W; return [[l.x - h * 0.985, l.y - h * 0.174], [l.x + h * 0.985, l.y + h * 0.174]] }
        const a = (s.rot || 0) * Math.PI / 180
        return [[l.x - Math.cos(a) * s.lw, l.y - Math.sin(a) * s.lw], [l.x + Math.cos(a) * s.lw, l.y + Math.sin(a) * s.lw]]
      }
      const css = (col, alpha) => `rgba(${Math.round(col[0])},${Math.round(col[1])},${Math.round(col[2])},${alpha})`
      /* One colour, or the colours as a gradient from a to b (in the space of the canvas g). How they lie follows
         the gradient mode of the lamp (since 0.30 – before, every strip blended): the pixelated and segmented modes
         show hard bands, as the strip itself does; the mirrored mode runs out and back; everything else blends. */
      const paint = (g, cols, a, b, gmode) => {
        if (cols.length === 1) return css(cols[0], 1)
        const list = gmode === 'interpolated_palette_mirrored' ? cols.concat(cols.slice(0, -1).reverse()) : cols
        const gr = g.createLinearGradient(a[0], a[1], b[0], b[1])
        if (gmode === 'random_pixelated' || gmode === 'segmented_palette') {
          list.forEach((col, i) => { gr.addColorStop(i / list.length, css(col, 1)); gr.addColorStop((i + 1) / list.length - 0.001, css(col, 1)) })
        } else list.forEach((col, i) => gr.addColorStop(i / (list.length - 1), css(col, 1)))
        return gr
      }
      // how the colours lie along the lamp: the gradient mode of the strip – an effect blends its pixels (since 0.30.2)
      const gmodeOf = m => m.fxSegs ? '' : m.lamp.gmode || ''
      // the image of the light of a lamp in its colours – made anew only when they or the image change
      const tintedLamp = m => {
        const l = m.lamp, f = l.glow, img = f.img, cols = m.draw || m.cols
        const key = gmodeOf(m) + '/' + cols.map(col => col.map(Math.round).join(',')).join('|')
        if (m.cv && m.field === f && m.key === key) return m.cv   // f is a new object whenever the light was cast anew
        const cv = m.cv || (m.cv = document.createElement('canvas'))
        if (cv.width !== img.width || cv.height !== img.height) { cv.width = img.width; cv.height = img.height }
        const g = cv.getContext('2d'), sx = img.width / f.w, sy = img.height / f.h, into = p => [(p[0] - f.x) * sx, (p[1] - f.y) * sy]
        const [a, b] = axisOf(l)
        g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0)
        g.globalCompositeOperation = 'source-in'; g.fillStyle = paint(g, cols, into(a), into(b), gmodeOf(m)); g.fillRect(0, 0, cv.width, cv.height)
        m.field = f; m.key = key
        return cv
      }
      /* The halo at the edge of the bubble or symbol – since 0.30 one single ring along its outline (the inner half
         lies under the symbol, which is left free at the end). Drawn once per colour, shape and scale into an image of
         its own, in the turned frame of the symbol; every frame only lays it on (since 0.28: no strokes per frame).
         Since 0.29 a plan symbol gets it along its own bodies (symbolShape) – a light bar along its slot, a round lamp
         along its circle; only without Path2D the box (rounded) or the ellipse of a round symbol. */
      const haloOf = m => {
        const l = m.lamp, s = l.shape, bubble = s.r != null, wide = LAMP_HALO_W * v.s, drawn = m.draw || m.cols
        const w = (bubble ? s.r : s.lw) * v.s, h = (bubble ? s.r : s.lh) * v.s, pad = wide + 2
        const outline = !bubble && s.key && s.m > 0 ? symbolShape(s.key, s.ax, s.ay) : null, sc = outline ? s.m * v.s : 1
        const cols = gmodeOf(m) + ':' + drawn.map(col => col.map(Math.round).join(',')).join('|')
        const form = bubble ? 'b' : outline ? [s.key, (s.ax || 1).toFixed(3), (s.ay || 1).toFixed(3)].join(',') : s.round ? 'o' : 'r'
        const key = [cols, Math.round(w * 2), Math.round(h * 2), Math.round(wide * 2), form, dpr].join('/')
        const cw = 2 * (w + pad), ch = 2 * (h + pad)
        if (m.halo && m.haloKey === key) return { img: m.halo, w: cw, h: ch }
        const cv = m.halo || (m.halo = document.createElement('canvas'))
        cv.width = Math.ceil(cw * dpr); cv.height = Math.ceil(ch * dpr)
        const g = cv.getContext('2d')
        g.setTransform(dpr, 0, 0, dpr, cw / 2 * dpr, ch / 2 * dpr)
        // one single ring (since 0.30, wish of the operator): before, a stack of rings faded outwards, whose
        // steps read as a dithered rim around the lamp – now one stroke along the outline; its inner half lies
        // under the bubble or symbol, which is punched out at the end
        g.lineJoin = 'round'; g.lineCap = 'round'; g.globalAlpha = 0.55
        if (outline) {
          // in the frame of the drawing: the colours along its length, the widths in pixels
          g.scale(sc, sc); g.translate(-24, -24)
          g.strokeStyle = paint(g, drawn, [24 - w / sc, 24], [24 + w / sc, 24], gmodeOf(m))
          g.lineWidth = 2 * wide / sc
          for (const part of outline) if (part.body) g.stroke(part.p)
          m.haloKey = key
          return { img: cv, w: cw, h: ch }
        }
        g.beginPath()
        if (bubble) g.arc(0, 0, w, 0, TAU)
        else if (s.round && g.ellipse) g.ellipse(0, 0, w, h, 0, 0, TAU)
        else {
          const r = Math.min(w, h) * 0.45
          g.moveTo(-w + r, -h); g.arcTo(w, -h, w, h, r); g.arcTo(w, h, -w, h, r); g.arcTo(-w, h, -w, -h, r); g.arcTo(-w, -h, w, -h, r); g.closePath()
        }
        // the colours along the axis (axisOf), here relative to the middle and before the turn
        const H = (s.r + LAMP_HALO_W) * v.s
        g.strokeStyle = bubble ? paint(g, drawn, [-H * 0.985, -H * 0.174], [H * 0.985, H * 0.174], gmodeOf(m)) : paint(g, drawn, [-w, 0], [w, 0], gmodeOf(m))
        g.lineWidth = 2 * wide
        g.stroke()
        m.haloKey = key
        return { img: cv, w: cw, h: ch }
      }
      const daylight = 1 - LAMP_DAY * (e.day || 0)
      /* A lamp with several colours and a running effect plays it along its length (since 0.30): every colour
         flickers with a phase of its own instead of the whole strip breathing as one. The factor is quantised so
         the tinted images are rebuilt rarely (their key carries the rounded colours). */
      const segment = (m, i) => {
        const p = m.ph + i * 1.9
        const f = 0.82 + 0.12 * Math.sin(t * 5.1 + p) * Math.sin(t * 2.3 + 2 * p) + 0.06 * Math.sin(t * 9.7 + 3 * p)
        return Math.round(clamp(f, 0.6, 1) * 20) / 20
      }
      /* A gradient strip with a running Hue effect (since 0.30.2): the bridge reports one colour, the strip plays the
         effect over its pixels – HO.effectColors simulates the pattern of every effect along the strip. The time is
         quantised to EFFECT_RATE steps per second, so the tinted images are rebuilt rarely. */
      const tq = REDUCED ? 0 : Math.floor(t * EFFECT_RATE) / EFFECT_RATE
      for (const m of shining) {
        const l = m.lamp
        m.fxSegs = l.effect && l.segs > 1 && HO.effectColors ? clamp(l.segs * 2 - 1, EFFECT_PIXELS[0], EFFECT_PIXELS[1]) : 0
        m.now = m.level * flicker(m) * e.k * daylight
        m.draw = m.fxSegs ? HO.effectColors(l.effect, m.cols[0], m.fxSegs, tq, m.ph)
          : !REDUCED && m.cols.length > 1 && l.effect
            ? m.cols.map((col, i) => { const f = segment(m, i); return [col[0] * f, col[1] * f, col[2] * f] })
            : m.cols
      }
      // the light that is cast, as every lamp's image holds it (castField); `share` = how much of it shows,
      // `outside` = only lamps whose light leaves the house. The caller limits it to the rooms or to the outside.
      const lampSpread = (share, outside) => {
        for (const m of shining) {
          const f = m.lamp.glow
          if (!f || !f.img || m.now < 0.004 || (outside && !f.out)) continue
          c.globalAlpha = clamp(LAMP_LIGHT * m.now * share, 0, 0.7)
          c.drawImage(tintedLamp(m), v.x + f.x * v.s, v.y + f.y * v.s, f.w * v.s, f.h * v.s)
        }
        c.globalAlpha = 1
      }
      if (shining.length) {
        c.save(); allRooms(); c.clip(); lampSpread(1, false); c.restore()
        // outside (since 0.33): what passes a window or an open front door lies around the house as a faint glow –
        // fainter by day; everything but the rooms
        if (shining.some(m => m.lamp.glow && m.lamp.glow.out)) {
          c.save()
          c.beginPath(); c.rect(box.x, box.y, box.w, box.h)
          for (const poly of polys) { if (poly.length < 3) continue; c.moveTo(poly[0][0], poly[0][1]); for (let i = 1; i < poly.length; i++) c.lineTo(poly[i][0], poly[i][1]); c.closePath() }
          c.clip('evenodd')
          lampSpread(LAMP_OUT * (1 - 0.7 * (e.day || 0)), true)
          c.restore()
        }
        // the halo at the edge of the bubble or symbol, clipped to the room of the lamp
        for (const m of shining) {
          const l = m.lamp
          if (m.now < 0.004 || !enter(l.room)) continue
          const halo = haloOf(m), p = at([l.x, l.y])
          c.translate(p[0], p[1]); c.rotate((l.shape.rot || 0) * Math.PI / 180)
          c.globalAlpha = clamp(LAMP_HALO * m.now, 0, 0.6)
          c.drawImage(halo.img, -halo.w / 2, -halo.h / 2, halo.w, halo.h)
          c.globalAlpha = 1
          c.restore()
          lampRooms[l.room] = true
          stats.lamps++
        }
      }
      // doors the glow passes: one of their rooms is lit by a window or a lamp
      const passed = (indoor.doors || []).filter(d => lights.length && ((bright[d.rooms[0]] || 0) > 0.03 || (bright[d.rooms[1]] || 0) > 0.03) || lampRooms[d.rooms[0]] || lampRooms[d.rooms[1]])
      stats.doors = passed.length
      // 3) Sound: rings spread from every speaker that plays and fade on their way. How strong a ring is was decided by
      //    the beat at the moment it left the speaker – so the rings differ and the speaker itself pulses with it. A
      //    quiet speaker sends few, small, slow rings; a loud one more and further – calm in both cases (since 0.27.1).
      for (const s of indoor.speakers) {
        if (!enter(s.room)) continue
        const loudness = clamp((s.level - 0.2) / 0.8, 0, 1), between = pair => pair[0] + (pair[1] - pair[0]) * loudness
        const period = between(SOUND_PERIOD), count = Math.round(between(SOUND_RINGS)), bpm = between(SOUND_BPM)
        const beat = time => 0.55 + 0.45 * Math.pow(Math.abs(Math.sin(time * Math.PI * bpm / 60)), 2) * (0.8 + 0.2 * Math.sin(time * 0.7))
        const mid = at([s.x, s.y]), r0 = s.r * v.s + 2, reach = r0 + between(SOUND_REACH) * v.s
        glow(mid[0], mid[1], r0 * (1.5 + 0.4 * beat(t)), col.sound, 0.2 * beat(t) * e.k)
        c.strokeStyle = col.sound
        for (let i = 0; i < count; i++) {
          const p = (t / period + i / count) % 1, loud = beat(t - p * period)
          const a = Math.min(1, p / 0.12) * Math.pow(1 - p, 1.6) * (0.35 + 0.65 * loud) * (0.5 + 0.5 * s.level)
          if (a < 0.01) continue
          c.globalAlpha = 0.62 * a * e.k; c.lineWidth = 0.9 + 1.3 * loud * (1 - 0.5 * p)
          c.beginPath(); c.arc(mid[0], mid[1], r0 + p * (reach - r0), 0, TAU); c.stroke()
        }
        c.restore()
        stats.sound++
      }
      // the walls stay free: the rooms reach to the middle of their walls
      c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; c.fillStyle = '#000'
      c.beginPath()
      for (const p of mask.walls || []) if (p.length >= 2) thick(c, p, false, wall / 2)
      c.fill()
      c.globalCompositeOperation = 'source-over'
      // … except in an open door the glow passes: its threshold gets the glow back
      //   (all thresholds as one clip, the light laid in once – since 0.28, before once per door)
      if (passed.length) {
        c.save()
        c.beginPath()
        for (const d of passed) {
          const a = at(d.a), b = at(d.b), nx = d.n[0] * (wall / 2 + 0.5), ny = d.n[1] * (wall / 2 + 0.5)
          c.moveTo(a[0] + nx, a[1] + ny); c.lineTo(b[0] + nx, b[1] + ny); c.lineTo(b[0] - nx, b[1] - ny); c.lineTo(a[0] - nx, a[1] - ny); c.closePath()
        }
        c.clip()
        spread(); lampSpread(1, false)
        c.restore()
      }
      // 4) Bloom: a window with direct light glows itself – a flat halo along the glass, on top of the wall
      for (const b of blooms) {
        c.save()
        c.translate(b.x, b.y); c.rotate(b.turn); c.scale(1, 0.3)
        glow(0, 0, b.len * 0.56, b.tint, 0.26 * b.a * e.k)
        c.restore()
      }
      // 5) The bubbles of the devices stay free (since 0.27.4): the canvas lies above the SVG, light and sound waves
      //    would otherwise veil them and the plan would seem to shine through the symbol.
      if (indoor.bubbles && indoor.bubbles.length) {
        c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; c.fillStyle = '#000'
        c.beginPath()
        for (const b of indoor.bubbles) { const p = at([b.x, b.y]), r = b.r * v.s + 1.5; c.moveTo(p[0] + r, p[1]); c.arc(p[0], p[1], r, 0, TAU) }
        c.fill()
        c.globalCompositeOperation = 'source-over'
      }
      // … and the plan symbols too (since 0.28): their bodies filled, every line traced a little wider than drawn, in
      //    their scale and turn – window light, lamp light and sound lie around them, never on them
      if (indoor.symbols && indoor.symbols.length) {
        const edge = 1.5 * clamp(v.s / 30, 0.55, 1) + 2.5   // px: the line of the symbol (app.css .fp-sym) and a margin
        c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; c.fillStyle = '#000'
        for (const s of indoor.symbols) {
          const p = at([s.x, s.y]), sc = s.m * v.s, sym = HO.planSymbols && HO.planSymbols[s.key]
          if (!sym || !(sc > 0)) continue
          const parts = symbolShape(s.key, s.ax, s.ay)
          c.save()
          c.translate(p[0], p[1]); c.rotate((s.rot || 0) * Math.PI / 180)
          if (parts) {
            const cut = cutout(s, sym, parts, sc, edge), half = cut.units * sc
            c.drawImage(cut.cv, -half, -half, 2 * half, 2 * half)
          } else {
            const w = sym.w * (s.ax || 1) * sc, h = sym.h * (s.ay || 1) * sc
            c.fillRect(-w / 2 - edge, -h / 2 - edge, w + 2 * edge, h + 2 * edge)
          }
          c.restore()
          stats.symbols++
        }
        c.globalCompositeOperation = 'source-over'
      }
      c.restore()
    }
    /* Walls that give off heat (fx.heat): the outer edges of the rooms that face the sun, in pixels – x, y = start,
       tx, ty = unit vector along the edge, nx, ny = outwards, len; total = their length together. An edge is outside if
       no room lies just beyond it; edges shorter than `least` pixels are left out (on the pieces of a curved wall the
       lines would shrink to squiggles). Remembered per outline and direction of the sun (dir = unit vector to the sun). */
    function hotWalls(mask, dir, least) {
      const key = Math.round(Math.atan2(dir[1], dir[0]) * 30) + '|' + Math.round(least)
      if (hot.mask === mask && hot.key === key) return hot
      const polys = (mask.polys || []).filter(p => p.length >= 3), probe = (mask.wall || 6) / 2 + 4, edges = []
      let total = 0
      for (const p of polys) {
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
          const len = Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1])
          if (len < least) continue
          const tx = (p[i][0] - p[j][0]) / len, ty = (p[i][1] - p[j][1]) / len, mx = (p[i][0] + p[j][0]) / 2, my = (p[i][1] + p[j][1]) / 2
          for (const side of [-1, 1]) {
            const nx = -ty * side, ny = tx * side
            if (nx * dir[0] + ny * dir[1] < 0.2 || polys.some(q => within(q, mx + nx * probe, my + ny * probe))) continue
            edges.push({ x: p[j][0], y: p[j][1], tx, ty, nx, ny, len }); total += len
          }
        }
      }
      return (hot = { mask, key, edges, total })
    }
    /* Stencils (since 0.32.3): what is punched out of the image in every frame – the building with and without its
       margin, the shadow shafts – is the same shape as long as the plan lies still. It is drawn once, in black, into an
       image of its own (`paint`, which gets its context in the coordinates of the view and may return a number, kept
       as `info`) and from then on only laid on (cut). Drawn anew when `key` changes – the mask of the plan is a new
       object whenever the plan lies differently. Before, the shapes were filled into the image itself, nine large
       paths per frame; Firefox prepares each of them in software, and its frames came half as often for it
       (dev/perf.md, "0.32.3"). A stencil has at most STENCIL_PIXELS pixels: its rims are soft transitions.
       It reaches beyond the frame on every side (stencilPad), so that it can move along with the plan (takeAway). */
    function stencil(name, key, paint) {
      const s = stencils[name] || (stencils[name] = { cv: document.createElement('canvas'), key: null, info: 0, dens: 1, pad: 0 })
      const pad = stencilPad(), fw = W + 2 * pad, fh = H + 2 * pad
      const dens = Math.min(dpr, Math.sqrt(STENCIL_PIXELS / (fw * fh))), w = Math.ceil(fw * dens), h = Math.ceil(fh * dens)
      if (s.cv.width !== w || s.cv.height !== h) { s.cv.width = w; s.cv.height = h; s.key = null }
      if (s.key && s.key.length === key.length && key.every((val, i) => val === s.key[i])) return s
      const g = s.cv.getContext('2d')
      s.key = key; s.dens = dens; s.pad = pad
      g.setTransform(dens, 0, 0, dens, pad * dens, pad * dens); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
      g.clearRect(-pad, -pad, fw, fh); g.fillStyle = '#000'
      s.info = paint(g) || 0
      return s
    }
    // pixels a stencil reaches beyond the frame on every side (none on economical devices: memory)
    function stencilPad() { return OLD ? 0 : Math.round(Math.min(W, H) * STENCIL_PAD) }
    // Does a stencil drawn for the painted plan still cover the whole frame when it is moved along by `sh`?
    function covers(sh) {
      const pad = stencilPad()
      if (!pad || sh.k < STENCIL_ZOOM[0] || sh.k > STENCIL_ZOOM[1]) return false
      return sh.x - pad * sh.k <= 0 && sh.y - pad * sh.k <= 0 && sh.x + (W + pad) * sh.k >= W && sh.y + (H + pad) * sh.k >= H
    }
    /* Take a shape of the plan away from the image `c` (destination-out), through its stencil `name`. `paint(g, m)`
       draws the shape for the mask `m`. During a gesture the stencil of the painted plan is kept and laid on moved
       and scaled like the plan itself (shift) – nothing is drawn anew while the plan moves, as long as the stencil
       still covers the frame and the zoom stays within STENCIL_ZOOM; beyond that the shape is drawn for the moved
       mask, once per frame. `extra` = further values the shape depends on. Returns what `paint` returned. */
    function takeAway(c, name, extra, painted, mask, paint) {
      const sh = shift && covers(shift) ? shift : null, of = sh ? painted : mask
      const s = stencil(name, [of].concat(extra), g => paint(g, of))
      const k = sh ? sh.k : 1, x = sh ? sh.x : 0, y = sh ? sh.y : 0
      c.save()
      c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1
      c.drawImage(s.cv, x - s.pad * k, y - s.pad * k, s.cv.width / s.dens * k, s.cv.height / s.dens * k)
      c.restore()
      return s.info
    }
    /* The silhouette of a plan symbol as a small image (since 0.32.3): bodies filled, every line traced `edge` pixels
       wide – drawn once, in black, and then laid onto the inside layer with destination-out. Tracing the lines there
       directly was a stroke that punches out (see `thick`). Kept per symbol, stretch and scale; the scale in steps
       of CUT_STEP, so that a zoom gesture does not draw every symbol anew in every frame (the image is laid on in the
       exact size, the margin differs by a fraction of a pixel). Returns {cv, units}: the image and half its edge in
       units of the symbol (times the scale = pixels of the view). */
    function cutout(s, sym, parts, sc, edge) {
      const ax = s.ax || 1, ay = s.ay || 1, notch = Math.round(Math.log(sc * dpr) / Math.log(CUT_STEP))
      const key = s.key + '|' + ax + '|' + ay + '|' + notch
      if (cuts[key]) return cuts[key]
      if (cutCount >= CUT_MAX) { cuts = {}; cutCount = 0 }
      const scale = Math.pow(CUT_STEP, notch) / dpr      // pixels of the view per unit of the symbol, at this notch
      const units = Math.max(sym.w * ax, sym.h * ay, 48) / 2 + (edge + 2) / scale   // half the edge in units of the symbol
      const dense = Math.min(dpr, 1024 / (units * scale))      // pixels of the image per pixel of the view
      const cv = document.createElement('canvas'), size = Math.max(2, Math.ceil(2 * units * scale * dense))
      cv.width = cv.height = size
      const g = cv.getContext('2d')
      g.setTransform(scale * dense, 0, 0, scale * dense, size / 2, size / 2); g.translate(-24, -24)
      g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = edge / scale
      for (const part of parts) {
        if (part.fill) g.fill(part.p)
        g.stroke(part.p)
      }
      cutCount++
      return (cuts[key] = { cv, units: size / (2 * scale * dense) })
    }
    /* Shadow shaft of the building in the sun rays: light that hits the house does not continue behind it. The rooms of
       the floor shown are swept along the light (ax, ay) beyond the frame – the room itself plus one parallelogram per
       edge – and punched out of the margin image, on which only the rays lie right now; the walls and a soft border
       come along as widened outlines (filled, see `thick`). Every piece is added with the same sense of rotation, so
       the nonzero rule fills their union. The shape is a stencil: drawn once per position of the plan and direction of
       the light. Returns the number of rooms that throw a shaft. */
    function shadeRays(painted, mask, ax, ay) {
      // the light turns with the sun all the time: a new stencil only per SHAFT_TURN of it
      return takeAway(edgeCtx, 'shafts', [Math.round(Math.atan2(ay, ax) / SHAFT_TURN)], painted, mask, (c, m) => shaftShape(c, m, ax, ay))
    }
    // Draw the shadow shafts of shadeRays onto `c`. Returns the number of rooms that throw one.
    function shaftShape(c, mask, ax, ay) {
      const len = 2 * (W + H), dx = ax * len, dy = ay * len, pieces = []
      let parts = 0
      // add a closed piece to the path, turned round if needed so that all pieces rotate the same way
      const piece = pts => {
        let area = 0
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1])
        if (Math.abs(area) < 1e-6) return
        const list = area > 0 ? pts : pts.slice().reverse()
        pieces.push(list)
        c.moveTo(list[0][0], list[0][1])
        for (let i = 1; i < list.length; i++) c.lineTo(list[i][0], list[i][1])
        c.closePath()
      }
      c.beginPath()
      for (const p of mask.polys || []) {
        if (p.length < 3) continue
        parts++
        piece(p)
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) piece([p[j], p[i], [p[i][0] + dx, p[i][1] + dy], [p[j][0] + dx, p[j][1] + dy]])
      }
      if (parts) {
        const wall = mask.wall || 6
        c.fill()
        for (const [alpha, r] of [[1, wall / 2], [0.45, wall / 2 + FEATHER]]) {
          c.globalAlpha = alpha
          c.beginPath()
          for (const list of pieces) thick(c, list, true, r)
          c.fill()
        }
      }
      return parts
    }
    // thin, branched lightning bolt at the edge of the image – never above the house (start point outside on the left or right)
    function bolt(box, cx, rad) {
      const left = Math.random() < 0.5
      let x = left ? rnd(box.x + 8, Math.max(box.x + 12, cx - rad - 10)) : rnd(Math.min(box.x + box.w - 12, cx + rad + 10), box.x + box.w - 8)
      let y = box.y, main = [[x, y]]
      const end = box.y + box.h * rnd(0.3, 0.55), segs = []
      while (y < end) { y += rnd(8, 18); x += rnd(-9, 9); main.push([x, y]); if (Math.random() < 0.18) segs.push(branch(x, y)) }
      return [main].concat(segs)
    }
    // Side branch of a lightning bolt: four short pieces slanting downwards.
    function branch(x, y) {
      const out = [[x, y]], dir = Math.random() < 0.5 ? -1 : 1
      for (let i = 0; i < 4; i++) { x += dir * rnd(4, 10); y += rnd(5, 12); out.push([x, y]) }
      return out
    }

    /* ---------- Sequence */
    // Does a speaker play on the floor shown? (Its sound waves move – the image then runs at the fast pace.)
    const sounding = () => { const indoor = opts.getIndoor ? opts.getIndoor() : null; return !!(indoor && indoor.speakers.length) }
    // Does the light of a lamp change right now (since 0.28)? A running light effect flickers or breathes all the time; a
    // new colour or brightness eases in, a lamp switched off fades out – then the image runs at the calm pace, otherwise
    // the light of the lamps is a still image.
    const lampsEasing = () => {
      const indoor = opts.getIndoor ? opts.getIndoor() : null, list = (indoor && indoor.lamps) || [], ids = {}
      for (const l of list) {
        ids[l.id] = true
        const m = lampSeen[l.id]
        if (!m || Math.abs(m.level - l.level) > 0.01 || m.cols.length !== l.colors.length) return true
        if (m.cols.some((col, i) => Math.abs(col[0] - l.colors[i][0]) + Math.abs(col[1] - l.colors[i][1]) + Math.abs(col[2] - l.colors[i][2]) > 3)) return true
      }
      return Object.keys(lampSeen).some(id => !ids[id])
    }
    // … or does a light effect run on one of them? Both keep the image running; only easing needs the quick pace.
    const lampsBusy = () => {
      if (REDUCED) return false
      const indoor = opts.getIndoor ? opts.getIndoor() : null
      return ((indoor && indoor.lamps) || []).some(l => l.effect) || lampsEasing()
    }
    // fast (30 frames/s) only as long as something falls, flies or flashes; sound waves are slow rings – SOUND_FPS is
    // enough for them (since 0.28, before they drove the whole image at the fast pace); for clouds, fog, stars, hoarfrost,
    // sun rays and the light of the lamps a calm tick is enough. Stars only count in darkness, sun rays only while the sun
    // shines.
    const quick = () => !!(drops.length || flakes.length || pellets.length || leaves.length || wisps.length || ripples.length || flash || meteor)
    // (since 0.30.3: a lamp whose light changes right now eases at the quick pace – the plan answers the colour wheel
    // at once –, and a device that draws cheaply runs at the fast pace, see FAST)
    const paceOf = () => fast && step === 0 ? FAST : STEPS[step]
    // Frames per second to draw right now (level "Voll": every frame the display offers).
    const fpsNow = () => {
      if (full()) return FULL_FPS
      const pace = paceOf()
      // (since 0.33.2: where frames are cheap – `fast` – the rings of a speaker run at the full pace too; at 20–30 they stepped visibly)
      return quick() || (!REDUCED && lampsEasing()) || (fast && sounding()) ? pace.fps : sounding() ? Math.min(pace.fps, Math.max(pace.calm, SOUND_FPS)) : pace.calm
    }
    const animated = () => !!fx && !REDUCED && !!(quick() || sounding() || clouds.length || banks.length ||
      (stars.length && darkNow > 0.15 && (wet > 0.03 || (fx.frost && frost.length))) || glints.length ||
      ((rays.length || shimmers.length) && sunUp) || fx.thunder || lampsBusy())
    const running = () => alive && animated() && visible && !document.hidden
    // after every frame: average delay and cost; every CHECK_EVERY frames decide whether a step back is needed
    function govern(gap, interval, spent) {
      // the first frames of a view lay everything out (flow field, cast light, stencils): they say nothing about the
      // pace it can hold (since 0.33.2 – before, a view that started at the fast pace lost it there for good)
      if (warming > 0) { warming--; return }
      if (gap) lag = lag * 0.9 + (gap / interval) * 0.1
      cost = cost * 0.9 + (spent / interval) * 0.1
      whole = whole * 0.9 + ((spent + shownMs) / interval) * 0.1
      restMs = restMs ? restMs * 0.9 + (spent + shownMs) * 0.1 : spent + shownMs
      stats.showMs = Math.round(shownMs * 10) / 10
      if (full()) return     // "Voll": the cost sets the pace (intervalNow), nothing steps back in quality
      if (++sinceCheck < CHECK_EVERY) return
      sinceCheck = 0
      const late = lag > LAG_LIMIT || cost > COST_LIMIT || whole > SHOW_LIMIT
      // what was too dear a while ago may be cheap now (another weather, night instead of day): ask again
      if (fastOk === false && fastAgain && performance.now() > fastAgain) { fastOk = null; fastAgain = 0 }
      if (!late && !fast && fastOk === null && step === 0 && probe) {
        // first verdict on this device: would the frames, as dear as they are now, fit the fast pace?
        fastOk = whole * interval <= FAST_LIMIT * 1000 / FAST.fps
        fast = stats.fast = fastOk
        whole = 0; lag = 1
        return
      }
      if (!late && !(fast && whole > FAST_LIMIT)) {
        strikes = 0
        // stepped back a while ago and at ease now: try the step above again (since 0.33.2; before, a view never
        // came back up). If that is too dear, it steps back and waits twice as long.
        if (step > step0 && stepAgain && performance.now() > stepAgain) {
          step--; stats.step = step; stepAgain = step > step0 ? performance.now() + stepWait : 0; lag = 1; cost = 0; whole = 0
          stale = true
          if (resize()) seed()
        }
        return
      }
      whole = 0
      if (fast) {
        // the fast pace does not come cheap here: back to the plain one, for every view until the page is loaded again
        // – but only if the next check says so too (FAST_STRIKES): a single dear moment (a lamp casts its light anew,
        // the garbage collector) is no reason
        if (++strikes < FAST_STRIKES) { lag = 1; cost = 0; return }
        fast = fastOk = stats.fast = false; lag = 1; cost = 0
        fastAgain = performance.now() + FAST_RETRY
      } else if (step < STEPS.length - 1) {
        step++; lag = 1; cost = 0
        stats.step = step
        // this device starts economically in future – once it has come down here a second time: a single bad moment
        // (the browser short of memory on the graphics card after many page changes) is not the device (since 0.33.2)
        if (step >= START_LOW && ++lowHits >= 2 && HO.perf) HO.perf.learnLow()
        stepAgain = performance.now() + stepWait; stepWait = Math.min(stepWait * 2, 600000)
        stale = true
        if (resize()) seed()
      }
    }
    // One frame of the animation: draw at the pace of the current step, measure the frame time and request the next frame.
    function frame(ts) {
      raf = 0
      if (!running()) { beatAt = 0; return }
      if (beatAt) feel(Math.min(200, ts - beatAt))
      beatAt = ts
      const interval = intervalNow()
      if (!last || ts - last >= interval - 2) {
        const gap = last ? ts - last : 0, dt = Math.min(0.1, gap / 1000)
        last = ts; stats.frames++
        const t0 = performance.now()
        draw(ts, dt)
        const spent = performance.now() - t0
        timeFrame(spent)
        if (!moving) govern(gap, interval, spent)   // frames of a gesture are dearer: they set their own pace (intervalNow)
      }
      raf = requestAnimationFrame(frame)
    }
    // Time between two frames right now: the pace of the weather – during a gesture at least the quick pace of the
    // step (the plan moves, the image should follow closely), but never more frames than the device brings to the
    // screen in GESTURE_SHARE of the time.
    function intervalNow() {
      // "Voll" at rest: as many frames as take FULL_SHARE of the time – every frame of the screen if they are cheap
      if (!moving) return 1000 / (full() && restMs ? clamp(FULL_SHARE * 1000 / restMs, GESTURE_MIN, FULL_FPS) : fpsNow())
      const wanted = Math.max(fpsNow(), paceOf().fps)
      const dear = movingMs || restMs * GESTURE_GUESS
      const byCost = dear ? clamp(GESTURE_SHARE * 1000 / dear, GESTURE_MIN, full() ? FULL_FPS : FAST.fps) : wanted
      return 1000 / Math.min(wanted, byCost, moveFps || wanted)
    }
    // Feel the beat of the screen (gap = ms since its last frame): at rest it is remembered; during a gesture it is
    // compared with that every few frames – later frames mean the weather takes the plan's time, so it draws less
    // often (moveFps), and a steady beat lets it draw more often again.
    function feel(gap) {
      if (!moving) { restBeat = restBeat ? restBeat * 0.9 + gap * 0.1 : gap; return }
      moveBeat = moveBeat ? moveBeat * 0.75 + gap * 0.25 : gap
      if (++sinceBeat < 5 || !restBeat) return
      sinceBeat = 0
      const wanted = Math.max(fpsNow(), paceOf().fps)
      if (moveBeat > restBeat * GESTURE_LATE) moveFps = Math.max(GESTURE_MIN, (moveFps || wanted) * 0.7)
      else if (moveFps && moveBeat < restBeat * 1.08) moveFps = Math.min(wanted, moveFps * 1.15)
      stats.moveFps = Math.round(moveFps * 10) / 10; stats.moveMs = Math.round(movingMs * 10) / 10
    }
    function kick() {
      if (running()) { if (!raf) { last = 0; raf = requestAnimationFrame(frame) } }
      else draw(0, 0)   // calm single image (reduced motion, paused, without particles)
    }
    const onVis = () => { if (!document.hidden) kick() }
    document.addEventListener('visibilitychange', onVis)
    let io = null
    if (window.IntersectionObserver) {
      // with a margin (since 0.30.3): the animation is already running when the plan scrolls into view
      io = new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); if (visible) kick() }, { rootMargin: '300px 0px' })
      io.observe(canvas)
    }
    const ro = window.ResizeObserver ? new ResizeObserver(() => { stale = true; if (resize() && !raf) draw(0, 0) }) : null
    if (ro) ro.observe(canvas)

    // Draw one image right now, outside the own tick (gesture): a frame of the running animation or the calm image.
    function paintNow(fresh) {
      const ts = performance.now(), gap = last && !fresh ? ts - last : 0
      last = ts
      if (!running()) return draw(0, 0)
      stats.frames++
      draw(ts, Math.min(0.1, gap / 1000))
      timeFrame(performance.now() - ts)
    }
    // Hold the image drawn last on the plan: it was drawn for one offset of the plan (drawnShift), the plan now lies
    // at another – the transform between the two moves the canvas along until the next image is drawn.
    function track() {
      const now = opts.getShift ? opts.getShift() : null
      const k0 = drawnShift ? drawnShift.k : 1, x0 = drawnShift ? drawnShift.x : 0, y0 = drawnShift ? drawnShift.y : 0
      const k1 = now ? now.k : 1, x1 = now ? now.x : 0, y1 = now ? now.y : 0
      const r = k1 / k0, tx = x1 - r * x0, ty = y1 - r * y0
      const still = Math.abs(r - 1) < 1e-4 && Math.abs(tx) < 0.05 && Math.abs(ty) < 0.05
      canvas.style.transform = still ? '' : `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${r.toFixed(4)})`
    }

    let calmSig = ''
    // What the calm single image depends on (since 0.30): the seeded weather, size, colours, the position of sun
    // and moon (rounded – it creeps) and the state of the inside layer. If none of it changed, a live message
    // repaints nothing – before, every message redrew the whole canvas every few seconds.
    function sigOf() {
      const indoor = opts.getIndoor ? opts.getIndoor() : null, sun = sunNow(), m = opts.getMask ? opts.getMask() : null
      const parts = [seedKey, level, W, H, tokensOf || '', m ? m.shape || '' : '',
        sun && typeof sun.el === 'number' ? Math.round(sun.el * 2) + ',' + Math.round((sun.az || 0) * 2) : '',
        sun && sun.moon ? Math.round(sun.moon.el) + ':' + Math.round((sun.moon.phase || 0) * 20) : '']
      if (indoor) {
        parts.push('c' + (indoor.cast ? indoor.cast.rev : 0))
        for (const w of indoor.windows) parts.push('w', w.room, Math.round(w.open * 50))
        for (const l of indoor.lamps) parts.push('l', l.id, Math.round(l.level * 100), l.effect || '', l.gmode || '',
          Math.round(l.x * 200), Math.round(l.y * 200), l.shape.r != null ? 'b' : [l.shape.rot, Math.round(l.shape.lw * 100), Math.round(l.shape.lh * 100)].join(','),
          l.colors.map(c => c.map(Math.round).join(',')).join(';'))
        for (const s of indoor.speakers) parts.push('s', Math.round(s.x * 10), Math.round(s.y * 10), Math.round(s.level * 20))
        parts.push('b' + indoor.bubbles.length, 'y' + indoor.symbols.length)
      }
      return parts.join('|')
    }
    return {
      // Take over new weather or a new strength; without weather the image is cleared.
      update(next, o) {
        const lv = o && o.level === 'subtle' ? 'subtle' : 'normal'
        // the accent colour may have changed (core.js sets it on the root element) – read the tokens only then:
        // getComputedStyle forces the browser to compute the styles, and update runs with every live message (since 0.28)
        const root = document.documentElement, look = (root.getAttribute('style') || '') + '|' + root.className
        if (look !== tokensOf) { col = tokens(); tokensOf = look }
        fx = next || null; level = lv
        if (!fx) { mainCtx.setTransform(1, 0, 0, 1, 0, 0); mainCtx.clearRect(0, 0, canvas.width, canvas.height); calmSig = ''; return }
        if (resize()) seed()
        // out of sight or in a hidden tab nothing is painted: coming back kicks anyway (visibilitychange, observer)
        if (document.hidden || !visible) { calmSig = ''; return }
        if (instant && !shown) paintNow(true)   // the first image in this very moment, not one frame later
        if (running() || animated()) { kick(); return }
        // calm single image: repaint only what changed (see sigOf)
        const sig = sigOf()
        if (sig !== calmSig) { calmSig = sig; kick() }
      },
      redraw() { if (!raf) draw(0, 0) },
      // Lay the image anew (overscan {l, t, r, b}, see mount) and draw it for its new place in the same moment.
      place(o) { place(o); if (alive && shown) paintNow(false) },
      /* A gesture at the floor plan begins (on) or ends. Since 0.30.3 the image never stands still for it, on no
         device: the weather keeps running at its pace, and between two of its frames the canvas is held on the plan
         by a transform (follow). Before, economical devices froze the image, moved it as a whole and drew the new
         section only afterwards – with empty edges in between. When the gesture ends the new section is drawn at once. */
      gesture(on) {
        const ended = moving && !on
        moving = !!on
        moveBeat = 0; sinceBeat = 0
        if (ended && alive) paintNow(true)
      },
      /* One frame of the gesture: the plan was just moved. At the pace of the animation the image is drawn anew for
         the new position (never per pointer move – a gesture fires far more often than frames are needed, since 0.30);
         in between the image drawn last is moved and scaled with the plan (since 0.30.3), so house, light and weather
         never lag behind it. `force` draws in any case. */
      follow(force) {
        if (!alive) return
        const gap = last ? performance.now() - last : 0
        if (!force && gap && gap < intervalNow() - 2) return track()
        paintNow(false)
      },
      get animating() { return !!raf },
      // Abbauen: Animation anhalten, Beobachter abmelden, Canvas entfernen.
      destroy() {
        alive = false
        if (raf) cancelAnimationFrame(raf)
        raf = 0
        clearTimeout(flowTimer)
        document.removeEventListener('visibilitychange', onVis)
        if (io) io.disconnect()
        if (ro) ro.disconnect()
        if (probe) probe.port1.close()
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas)
        // give the images back at once (since 0.33.2): a browser keeps the memory of a canvas until it collects the
        // object, and every view holds several large ones – after a few page changes Firefox ran out of room on the
        // graphics card and drew every canvas in software (dev/perf.md, "0.33.2")
        const drop = cv => { if (cv && cv.getContext) { cv.width = 0; cv.height = 0 } }
        for (const cv of [canvas, edgeCanvas, glaze, glazeMask, gridCanvas]) drop(cv)
        for (const name in stencils) drop(stencils[name].cv)
        for (const key in cuts) drop(cuts[key].cv)   // the silhouettes of the plan symbols (since 0.41.0)
        for (const id in lampSeen) { drop(lampSeen[id].cv); drop(lampSeen[id].bake); drop(lampSeen[id].halo) }
        for (const key in paneFields) { const img = paneFields[key] && paneFields[key].img; if (img) { drop(img.fxCopy); drop(img) } }
      }
    }
  }

  // `cast` (since 0.41.0): what the view "Spatial" needs to throw the light of a lamp the same way – what a point sees
  // and the figures of the light of a lamp
  // `sky` and `sprites` (since 0.42.0): what the weather of the view "Spatial" (spatial_weather.js) shares with this one –
  // the readings of the weather data, the figures that tune them and the images particles and patches are drawn from
  HO.weatherFx = { mount, preset, KINDS, LABELS, REDUCED, PIXELS, stats,
    cast: { visible, barred, LIGHT: LAMP_LIGHT, HALO: LAMP_HALO, HALF: LAMP_HALF, REACH: LAMP_R, SEED: LAMP_SEED, AMBIENT: LAMP_AMBIENT, OUT: LAMP_OUT, GLASS, EASE: LAMP_EASE, DAY: LAMP_DAY },
    sky: { fogFor, veilFor, frostFor, gustFor, windFor, WIND_FX_MIN, LEAF_MIN, LEAF_ALPHA, CLOUD_PACE, MOON_LIGHT, MOON_TRACE,
      FROST_ALPHA, PUDDLE_ALPHA, WINDOW_LIGHT, WINDOW_REACH, GLOW_SKY, GLOW_SUN },
    sprites: { shared, disc, blob, puddle, rime, beam, pane, BEAMS: BEAM_PROFILES.length, PANE_W, PANE_H, PUDDLE_UNIT, FROST_UNIT },
    // `flow` (since 0.43.0): the field of the wind around the building, so the wind of "Spatial" goes round the home the same way
    flow: { field: flowField, at: flowSample, CELLS: FLOW_CELLS } }
})(window.HO)
