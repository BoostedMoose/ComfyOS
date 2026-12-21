/* ComfyOS – the weather of the view "Spatial" (since 0.42.0; Pro like the weather effects of the floor plan –
   floorplan_weather –, switched and tuned with them: plan.weather, plan.fx, plan.fx_level "Dezent"). It reads the same
   weather data (fx of /api/weather, described in weather_fx.js) by the same rules (HO.weatherFx.sky) and draws from the
   same images (HO.weatherFx.sprites), but it is native to the scene in space – nothing is a flat overlay:
     · Precipitation is made of particles in the world, projected with the camera of the view: rain as streaks that lean
       with the wind (drizzle fine, short and sparse, a downpour long and dense), snow that drifts and sways (sleet falls
       faster), hail that bounces once. A drop that reaches the ground beside the home ends in a splash, in a puddle in
       a ring. The home has no roof in this view, but it is a home: over its outline the weather fades out above the
       highest floor and never falls into the rooms – as in the floor plan, where the weather happens only outside.
     · Wind (direction against the north of the plan, gusts after fx.gust) drives everything: lines with a fading tail
       that keep their height and go round the home sideways – split in front of it, pass it left and right along its
       outline and close behind it (since 0.43.0 by the same flow field as the floor plan, HO.weatherFx.flow; before,
       they rose over the roof) –, leaves in a fresh wind (not in snow), drifting snow while it snows, clouds and fog
       banks. Rain and snow beside the home lean with the same flow; gusts change pace and density, never the height.
     · Clouds float as soft volumes above the highest roof and throw their shadows onto the ground by day; at night they
       are faint veils. Fog is haze by depth – what lies further back fades more – with banks lying on the ground.
     · A thunderstorm flashes over the whole scene; now and then a bolt strikes the ground beside the home.
     · The ground: daylight, the sunny side, dusk at the bearing of the sun, moonlight; wet ground with puddles (stars
       mirrored in them on a clear night), snow lying (also on the walls of the top floor), hoarfrost in patches with
       glints; the shadow of the home by the position of the sun, weaker and softer under clouds.
     · Sun and moon stand at their true bearing and elevation on a dome just beyond the ring of the day (the moon in its
       phase, lit from the side of the sun); sun rays fall beside the home; sunlight and moonlight fall through the
       windows of the floor shown as patches on its floor with a faint shaft in the air (a roller shutter shortens them),
       and by day every window lets some light of the sky in. Heat rises from the walls in the sun.
   Depth: two passes – what lies behind the middle of the home is drawn before it (`back`), what lies in front of it or
   above its roof after it (`front`); the ground layer comes first and is cut out where the home stands, the light
   through the windows lies between the floors of the rooms and their walls (`inside`).
   Performance: fixed pools per tier (made once, nothing allocated per frame), strokes and circles in batches, images
   made once and shared with the floor plan. The economical tier gets about a third of the particles, no fog banks and
   fewer rays; reduced motion a still picture of the state – wet ground, puddles, cloud cover, snow lying, standing wind
   lines – without falling particles and without lightning. Floors pulled apart: the ground stays, particles, haze and
   the light through the windows step back. Calm weather costs nothing but a few fills of light.
   Preview (owner/development, the same as for the floor plan): HO.state.fxPreview and HO.state.fxTime – the address
   #home?fx=thunder&time=night or "Wetter-Vorschau" in the settings of the floor plan. HO.spatialWeather.stats counts
   what the last frame drew.

   A floor below the ground shows the weather above it at a quarter of its strength (WX_CELLAR, since 0.43.0; before,
   none), faded over --t-value when the floor changes. When a model is built anew for the same home (another floor, a
   device added), puddles, hoarfrost, wind lines and particles stay where they are.
   The ground level carries a quiet dot grid inside the ring of the day (`grid`, since 0.43.0, with or without
   weather): it shows which floor is the ground floor and that a cellar lies below the earth – the footprint of the
   home is left out, and where a floor below the ground shows (a cellar shown, the floors pulled apart) the ground plane
   lies over it as a faint veil with the edge of the footprint as a fine line.

   HO.spatialWeather.mount(host) -> {active(), stale(), ground(now), grid(stage), back(), inside(fresh), front(), destroy()}
     host = {ctx, H, STOREY, SPREAD, rgbOf(token) -> [r, g, b], model() -> the model M of spatial.js, plan(), weather()
             (fx), geo(), camera() -> {cx, cy, s, cyaw, syaw, cel, sel, ox, oy, lift, boom, dist, dpr, W, H}} */
(function (HO) {
  'use strict'
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const LOW = !!(HO.perf && HO.perf.low)
  const TAU = Math.PI * 2, RAD = Math.PI / 180
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const rnd = (a, b) => a + Math.random() * (b - a)
  // Particles and items per tier: the pools are made once at these sizes (the economical tier about a third).
  const WX_MAX = LOW ? { drops: 360, flakes: 260, hail: 48, splash: 48, wisps: 14, trail: 5, leaves: 6, clouds: 4, banks: 0, rays: 2, heat: 6, glints: 10 }
    : { drops: 1100, flakes: 800, hail: 140, splash: 160, wisps: 34, trail: 8, leaves: 14, clouds: 7, banks: 6, rays: 5, heat: 18, glints: 26 }
  const WX_FALL = 17, WX_HAIL = 24, WX_SNOW = 1.4, WX_SLEET = 4   // cells per second: rain, hail, snow and sleet fall
  const WX_BLOW = 11              // cells per second the full wind (fx.wind = 1) carries things
  const WX_STREAK = 0.045         // seconds of fall a rain streak shows (a little longer in heavy rain)
  const WX_TRAIL_STEP = 1 / 30    // seconds: a wind line adds a point to its tail this often
  const WX_SPLASH = 0.36, WX_RING = 0.8   // seconds a splash on the ground and a ring in a puddle last
  const WX_SPLASH_SHARE = LOW ? 0.2 : 0.4  // share of the drops that land with a splash (the pool caps the rest)
  const WX_SKY = 4                // precipitation starts this far above the highest roof …
  const WX_CLOUDS = 9             // … and the clouds float this far above it
  const WX_ROOF = 1.4             // over the home a drop fades out within this height above the roof
  const WX_CELL = 0.5             // grid of the roofs: plan units per cell
  const WX_SHADOW_MAX = 12        // longest shadow of the home (cells), at a low sun
  const WX_SILL = 0.9, WX_HEAD = 2.2   // the glass of a window above the floor (as the view draws it)
  const WX_CELLAR = 0.25          // strength of the weather while a floor below the ground is shown (faded over --t-value)
  // the flow field of the wind round the home (HO.weatherFx.flow): its smallest cell and the width of the stroke round
  // the outline – the wall with a free margin on both sides, so the lines pass about half a unit beside the walls
  const WX_FLOW_LEAST = 0.3, WX_FLOW_EDGE = 1.1
  // the least share of the free wind that carries something on sideways where the flow stops before the home (flowStep),
  // and the frames a leaf may stand still at the home before it starts anew upwind
  const WX_FLOW_CALM = 0.35, WX_LEAF_STALL = 60
  // the dot grid of the ground: spacing in plan units (the economical tier a coarser one), the fade from WX_DOT_IN to
  // WX_DOT_OUT of the ring's radius, the opacity in the middle, steps of opacity (one fill each) and the veil over
  // what lies below the ground
  const WX_DOT_STEP = LOW ? 2 : 1, WX_DOT_IN = 0.4, WX_DOT_OUT = 0.92, WX_DOT_ALPHA = 0.16, WX_DOT_BANDS = 4, WX_DOT_VEIL = 0.3
  const WX_LINES = 100, WX_ARCS = 40   // segments and circles per stroke or fill (weather_fx.js LINE_BATCH, ARC_BATCH)
  // opacity of the six kinds of rain streak: far and near, each faint, half and full (faded at the rim, the top, the roof)
  const WX_DROP_ALPHA = [0.12, 0.22, 0.32, 0.2, 0.36, 0.55]
  const WX_SPLASH_ALPHA = [0.55, 0.32, 0.14]   // … of a splash young, half way and nearly gone
  const SHADE = 'rgb(0,0,0)'      // shadows of the home and the clouds: a veil of pure black (design.md 2.1), as .fp-shadow
  // what the last frame drew (diagnosis, dev/measure.py): particles, splashes, wind lines, leaves, clouds, fog banks,
  // sun rays, patches of light through windows, a flash running (0/1), time of the frame in the script (ms, averaged)
  const stats = { drops: 0, flakes: 0, hail: 0, splashes: 0, wisps: 0, leaves: 0, clouds: 0, banks: 0, rays: 0, windows: 0, flash: 0, ms: 0 }

  /* ---------- Projection: the camera of the view, set at the start of every frame; the result lies in PX, PY (canvas),
     PK (pixels per plan unit at that depth) and PD (depth towards the eye) – no array per point. Same formula as P in
     spatial.js for the floor shown; the weather is not moved with the storeys while the floors are pulled apart. */
  let C = null, PX = 0, PY = 0, PK = 1, PD = 0
  // Project a point of the world (plan x/y, height z) onto the canvas.
  function wxProj(x, y, z) {
    const X = x - C.ox, Y = y - C.oy, Z = z - C.lift
    const rx = X * C.cyaw - Y * C.syaw, ry = X * C.syaw + Y * C.cyaw
    PD = ry * C.cel + Z * C.sel
    PK = C.dist / Math.max(1, C.dist - PD) * C.s
    PX = C.cx + rx * PK; PY = C.cy + (ry * C.sel - Z * C.cel) * PK
  }
  // Is the point inside the polygon (ray casting)?
  function wxIn(poly, x, y) {
    let hit = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j]
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit
    }
    return hit
  }
  // The polygon in the sense in which its area counts positive – all parts of a shadow turn the same way, so one
  // fill with the nonzero rule covers their union once.
  function wxOrient(poly) {
    let a = 0
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]
    return a < 0 ? poly.slice().reverse() : poly
  }

  /* ---------- Mount for one view */
  function wxMount(host) {
    const ctx = host.ctx, MX = WX_MAX, TR = MX.trail, H = host.H
    const S = HO.weatherFx && HO.weatherFx.sprites, SK = HO.weatherFx && HO.weatherFx.sky
    // the pools: numbers per particle, one after the other; `…On` = the particle is under way
    const drops = new Float32Array(MX.drops * 8), dropOn = new Uint8Array(MX.drops)          // x, y, z, pace, length, near, drift x, y
    const flakes = new Float32Array(MX.flakes * 6), flakeOn = new Uint8Array(MX.flakes)      // x, y, z, pace, phase, size
    const hail = new Float32Array(MX.hail * 5), hailOn = new Uint8Array(MX.hail)             // x, y, z, upward pace, bounced
    const splash = new Float32Array(MX.splash * 4).fill(-1)                                  // x, y, born (s; -1 free), in a puddle
    const wisps = new Float32Array(MX.wisps * 7)                                             // x, y, height now, own height (both over the ground), age, life, pace
    const trail = new Float32Array(MX.wisps * TR * 3), trailHead = new Uint8Array(MX.wisps), trailN = new Uint8Array(MX.wisps)
    const leaves = new Float32Array(MX.leaves * 8)                                           // x, y, height now, own height (over the ground), turn, spin, phase, size
    const leafStall = new Uint8Array(MX.leaves)                                              // frames a leaf stood still at the home
    // where they stand on the canvas after the projection of the frame, and their kind of stroke (-1 = not drawn)
    const dropScr = new Float32Array(MX.drops * 4), dropBk = new Int8Array(MX.drops)
    const flakeScr = new Float32Array(MX.flakes * 3), flakeBk = new Int8Array(MX.flakes)
    const hailScr = new Float32Array(MX.hail * 3), hailBk = new Int8Array(MX.hail)
    const wispScr = new Float32Array(MX.wisps * TR * 2), wispBk = new Int8Array(MX.wisps * TR)
    const leafScr = new Float32Array(MX.leaves * 4), leafBk = new Int8Array(MX.leaves)
    const clouds = [], banks = [], rays = [], shimmers = [], lists = [clouds, banks, rays, shimmers]   // a handful each, kept (fit)
    const bolt = new Float32Array(13 * 3), branch = new Float32Array(6 * 3), dots = new Float32Array(3)
    const col = {}, raw = { shade: SHADE }, rgb3 = {}, grads = {}, memo = {}   // colours (canvas, token, numbers), gradients, image sets
    // the state of the weather and of the frame
    let geo = null, geoM = null, fx = null, fxMemo = null, fxW, fxPv, fxTm, first = true
    let seedFx = null, seedLevel, seedNorth, seedM = null, wispsMade = 0, leavesMade = 0
    let lastT = 0, t = 0, colAt = -1e9, colKey = '', sky = null, skyAt = -1e9, skyTm, staleSig = [undefined, undefined]
    let wet = 0, lying = 0, trailClock = 0, splashAt = 0, flash = null, nextFlash = 0, flashNow = 0
    let nDrops = 0, nFlakes = 0, nHail = 0, nWisps = 0, nLeaves = 0, shadowParts = [], sunny = []
    const shadowAt = [NaN, NaN, NaN], winAt = [NaN, NaN, NaN, NaN, NaN, NaN], sunnyAt = [NaN, NaN, NaN]   // the sun they were made for
    let hazeGrad = null, hazeH = 0, hazeCol = '', sunTint = '', sunRGB = [255, 255, 255], tintW = -1, tintCol = ''
    const hailA = [0, 0], flakeA = [0, 0, 0]   // opacities of the kinds of hail and snow in this frame (kept, not made anew)
    // the wind round the home (since 0.43.0): the field of HO.weatherFx.flow for the footprint and direction it was made
    // for, the canvas it rasterises in, the flow at the last point asked (windAt)
    const FL = HO.weatherFx && HO.weatherFx.flow, fv = new Float32Array(2)
    let fld = null, fldSig = '', fldDir = NaN, fldCv = null
    // a floor below the ground: the weather at a quarter, faded (dim → its goal over --t-value, read with the colours)
    let dim = 1, fadeMs = 400
    // the dot grid of the ground for the model it was laid for: points (x, y) by steps of opacity, where each step
    // ends, the footprint left out (its rooms, their level, its outer edges x0, y0, x1, y1 one after the other),
    // whether the home has a floor below the ground; the colour of the dots as last read
    let dotM = null, dotXY = null, dotEnd = new Int32Array(WX_DOT_BANDS), dotBase = [], dotBaseLv = 0, dotEdge = null, dotBelow = false
    let dotRGB = null, dotCol = ''
    // the values of the frame (wxValues)
    const F = { on: false, out: false, gz: 0, top: 0, sky0: 0, cz: 0, unit: 0, dHome: 0, day: 0, dark: 0, up: 0, lowSun: 0,
      sunlit: false, veil: 0, clear: 1, cloud: 0, rain: 0, snow: 0, hail: false, thunder: false, fog: 0, frost: 0, heat: 0,
      wind: 0, ws: 0, wx: 1, wy: 0, wa: 0, gust: 0, moonlit: 0, k: 1, lvl: 1, thin: 1, sx: 0, sy: 1, sel: 30, mx: 0, my: 1, mel: -90,
      phase: 0, leafy: false }

    /* ----- what the model gives the weather: the roofs, the ground, the outer walls, the windows, places on the ground */
    // The roof over a cell: the highest floor at or above the ground that covers it (-128 = open sky).
    function roofAt(x, y) {
      const i = Math.floor((x - geo.x0) / WX_CELL), j = Math.floor((y - geo.y0) / WX_CELL)
      return i < 0 || j < 0 || i >= geo.n || j >= geo.n ? -128 : geo.roof[j * geo.n + i]
    }
    // Height of the top of a floor (its level) in the world of this frame.
    const roofZ = level => (level - geo.fl) * F.unit + H
    // A free place on the ground between rIn and rOut from the middle – not under the home and not right beside it.
    function freeSpot(rIn, rOut) {
      for (let k = 0; k < 16; k++) {
        const a = rnd(0, TAU), r = rnd(rIn, rOut), x = geo.cx + Math.cos(a) * r, y = geo.cy + Math.sin(a) * r
        if (roofAt(x, y) < 0 && roofAt(x + 1, y) < 0 && roofAt(x - 1, y) < 0 && roofAt(x, y + 1) < 0 && roofAt(x, y - 1) < 0) return [x, y]
      }
      return null
    }
    // The flow field of the wind round the home (HO.weatherFx.flow, the same computation as the floor plan's): made
    // anew only when the footprint or the direction changed (steps of about 2/3 of a degree, as the floor plan's), never
    // per frame.
    function wxFlow() {
      const dir = Math.round(F.wa * 90)
      if (!FL || (fld && fldSig === geo.flowSig && fldDir === dir)) return
      if (!fldCv) fldCv = document.createElement('canvas')
      const g = fldCv.getContext('2d', { willReadFrequently: true })
      if (!g) return
      const box = { x: geo.x0, y: geo.y0, w: 2 * geo.RV, h: 2 * geo.RV }
      fld = FL.field({ box, polys: geo.flowPolys, walls: [] }, [F.wx, F.wy], { cells: FL.CELLS, least: WX_FLOW_LEAST, edge: WX_FLOW_EDGE, ctx: g })
      fldSig = geo.flowSig; fldDir = dir
    }
    // The wind at (x, y) as a share of the free wind -> fv (length 1 in the open, faster at the flanks, calm before and
    // behind the home); true = in the home or its margin (fv then holds the free wind).
    function windAt(x, y) {
      if (fld) return FL.at(fld, x, y, fv)
      fv[0] = F.wx; fv[1] = F.wy
      return false
    }
    /* Carry something drifting in the wind at (pool[o], pool[o + 1]) one step of h seconds with the flow round the home
       at `pace` (cells per second), swaying across it by `sway`. A step that would end in the home or its margin goes
       sideways instead, away from the middle of the home (round it), else towards it, or not at all – nothing climbs over the home or
       passes through it. Before the home the flow stops at its wall (the stagnation point of the field): there a push
       sideways of up to WX_FLOW_CALM, away from its middle, carries it on round the home instead of letting it stand
       at the wall. Returns whether it moved. */
    function flowStep(pool, o, pace, sway, h) {
      const x = pool[o], y = pool[o + 1]
      windAt(x, y)
      let ux = fv[0], uy = fv[1]
      const side = (x - geo.cx) * -F.wy + (y - geo.cy) * F.wx >= 0 ? 1 : -1
      if (fld && (x - geo.cx) * F.wx + (y - geo.cy) * F.wy < 0) {
        const calm = WX_FLOW_CALM - Math.sqrt(ux * ux + uy * uy)
        if (calm > 0) { ux -= F.wy * side * calm; uy += F.wx * side * calm }
      }
      let nx = x + (ux * pace - uy * sway) * h, ny = y + (uy * pace + ux * sway) * h
      if (fld && windAt(nx, ny)) {
        nx = x - F.wy * side * pace * h; ny = y + F.wx * side * pace * h
        // (in a notch of the outline the way out may lie towards the middle: then the other side)
        if (windAt(nx, ny)) { nx = x + F.wy * side * pace * h; ny = y - F.wx * side * pace * h }
        if (windAt(nx, ny)) return false
      }
      pool[o] = nx; pool[o + 1] = ny
      return true
    }
    // The floors of a model with their absolute levels and room outlines: all of them, those at or above the ground
    // (lowest first) and the base – the lowest of those, whose outline stands on the ground.
    function footOf(M) {
      const fl = M.floor.level || 0, floors = [{ level: fl, polys: M.faces.map(f => f.poly) }]
      for (const o of M.ghosts) floors.push({ level: fl + Math.round(o.z / host.STOREY), polys: o.faces || [] })
      const above = floors.filter(f => f.level >= 0).sort((a, b) => a.level - b.level)
      return { floors, above, base: above[0] || floors[0] }
    }
    // Build what the weather needs of a new model: the grid of the roofs of all floors, the outline on the ground, the
    // parts of the home that throw a shadow, the outer walls, the windows of the floor shown and fixed places for
    // puddles, hoarfrost and glints (laid once per model, so nothing jumps).
    function wxGeometry(M) {
      const fl = M.floor.level || 0, RV = M.ring + 3, n = Math.ceil(2 * RV / WX_CELL)
      const g = { fl, RV, cx: M.cx, cy: M.cy, n, x0: M.cx - RV, y0: M.cy - RV, roof: new Int8Array(n * n).fill(-128), top: -1 }
      // another floor shown: heights count from it, so what falls keeps its height over the ground (since 0.43.0 –
      // before, the precipitation stood a storey too high or too low after a change of floors and came back late)
      if (geo && geo.fl !== fl) {
        const dz = (geo.fl - fl) * (host.STOREY + host.SPREAD * C.boom)
        for (let i = 0; i < MX.drops; i++) drops[i * 8 + 2] += dz
        for (let i = 0; i < MX.flakes; i++) flakes[i * 6 + 2] += dz
        for (let i = 0; i < MX.hail; i++) hail[i * 5 + 2] += dz
      }
      // the same ground as before (another floor of the same home, a device added): what lies on it stays where it is
      const old = geo && geo.cx === g.cx && geo.cy === g.cy && geo.RV === RV ? geo : null
      g.same = !!old
      geo = g
      const ft = footOf(M), floors = ft.floors
      for (const f of floors) {
        if (f.level < 0) continue
        g.top = Math.max(g.top, f.level)
        for (const poly of f.polys) {
          let ax = 1e9, ay = 1e9, bx = -1e9, by = -1e9
          for (const p of poly) { ax = Math.min(ax, p[0]); bx = Math.max(bx, p[0]); ay = Math.min(ay, p[1]); by = Math.max(by, p[1]) }
          const i0 = Math.max(0, Math.floor((ax - g.x0) / WX_CELL)), i1 = Math.min(n - 1, Math.floor((bx - g.x0) / WX_CELL))
          const j0 = Math.max(0, Math.floor((ay - g.y0) / WX_CELL)), j1 = Math.min(n - 1, Math.floor((by - g.y0) / WX_CELL))
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            if (g.roof[j * n + i] < f.level && wxIn(poly, g.x0 + (i + 0.5) * WX_CELL, g.y0 + (j + 0.5) * WX_CELL)) g.roof[j * n + i] = f.level
          }
        }
      }
      const above = ft.above, base = ft.base
      g.base = base.polys; g.baseLevel = base.level
      g.foot = above.map(f => ({ level: f.level, polys: f.polys.filter(p => p.length > 2).map(wxOrient) }))
      // what the wind goes round: every floor at or above the ground, as one footprint (rounded to a hundredth for the
      // key, so the same home keeps its field)
      g.flowPolys = []
      for (const f of above) for (const p of f.polys) if (p.length > 2) g.flowPolys.push(p)
      g.flowSig = g.flowPolys.map(p => p.map(q => Math.round(q[0] * 100) + ',' + Math.round(q[1] * 100)).join(' ')).join('|') + '|' + RV + '|' + g.cx + ',' + g.cy
      g.topFloor = !M.ghosts.some(o => o.z > 0)
      // the outer walls of the floor shown, with the side that faces out (heat rises from them in the sun)
      const inside = (x, y) => M.faces.some(f => wxIn(f.poly, x, y))
      g.pieces = []
      for (const w of M.pieces || []) {
        const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy)
        if (L < 0.1) continue
        const nx = -dy / L, ny = dx / L, pos = inside(w.m[0] + nx * 0.3, w.m[1] + ny * 0.3), neg = inside(w.m[0] - nx * 0.3, w.m[1] - ny * 0.3)
        if (pos !== neg) g.pieces.push({ a: w.a, b: w.b, nx: pos ? -nx : nx, ny: pos ? -ny : ny })
      }
      // windows in an outer wall of the floor shown: n = unit vector into the room; ids = what is docked (roller shutters)
      g.windows = []
      for (const o of M.opens || []) {
        if (o.type !== 'window') continue
        const dx = o.b[0] - o.a[0], dy = o.b[1] - o.a[1], L = Math.hypot(dx, dy)
        if (L < 0.2) continue
        const mx = (o.a[0] + o.b[0]) / 2, my = (o.a[1] + o.b[1]) / 2, nx = -dy / L, ny = dx / L
        const pos = inside(mx + nx * 0.4, my + ny * 0.4), neg = inside(mx - nx * 0.4, my - ny * 0.4)
        if (pos === neg) continue
        g.windows.push({ a: o.a, b: o.b, nx: pos ? nx : -nx, ny: pos ? ny : -ny, ids: (o.device_id ? [o.device_id] : []).concat(o.extra_ids || []), sun: null, moon: null })
      }
      // places on the ground: puddles, hoarfrost patches, glints of the ice
      shadowAt[0] = winAt[0] = sunnyAt[0] = NaN
      if (old) { g.puddles = old.puddles; g.frosts = old.frosts; g.glints = old.glints; return g }
      const ring = M.ring, near = Math.max(1.5, ring - 3)
      g.puddles = []
      for (let i = 0; i < (LOW ? 5 : 9); i++) {
        const p = freeSpot(near * 0.6, RV * 0.82)
        if (p) g.puddles.push({ x: p[0], y: p[1], r: rnd(0.7, 1.5), rot: rnd(0, TAU), img: i % 5, ph: rnd(0, TAU),
          stars: [0, 1, 2].map(() => [rnd(-0.5, 0.5), rnd(-0.3, 0.3), rnd(0, TAU)]) })
      }
      g.frosts = []
      for (let i = 0; i < (LOW ? 4 : 8); i++) {
        const p = freeSpot(near * 0.5, RV * 0.85)
        if (p) g.frosts.push({ x: p[0], y: p[1], r: rnd(1.2, 2.4), rot: rnd(0, TAU), img: i % 3 })
      }
      g.glints = []
      for (let i = 0; i < MX.glints; i++) {
        const p = freeSpot(near * 0.5, RV * 0.85)
        if (p) g.glints.push({ x: p[0], y: p[1], ph: rnd(0, TAU), sp: rnd(0.4, 1.6) })
      }
      return g
    }
    // Did the sun (or whatever is given) move since `at` was taken? Takes the new values over – no key string per frame.
    function moved(at, a, b, c, d, e, f) {
      if (at[0] === a && at[1] === b && at[2] === c && (at.length < 4 || (at[3] === d && at[4] === e && at[5] === f))) return false
      at[0] = a; at[1] = b; at[2] = c
      if (at.length > 3) { at[3] = d; at[4] = e; at[5] = f }
      return true
    }
    // A set of images for the colours of the moment, kept until a colour changes (the key is compared, not built):
    // make(a, b) is called only then – a named function, so a frame makes no closure for it.
    function images(name, a, b, make) {
      const m = memo[name]
      if (m && m.a === a && m.b === b) return m.v
      return (memo[name] = { a, b, v: make(a, b) }).v
    }
    // The makers of the image sets, shared with the floor plan by the same names (weather_fx.js): puddles, hoarfrost,
    // soft blobs in one colour, the shapes of a sun ray, a patch of light through a window.
    const mkPuddles = () => [0, 1, 2, 3, 4].map(i => S.shared(['puddle', raw.rain, raw.light, raw.cloud, i].join('|'), () => S.puddle(raw.rain, raw.light, raw.cloud)))
    const mkRimes = tint => [0, 1, 2].map(i => S.shared('rime|' + tint + '|' + i, () => S.rime(tint)))
    const mkBlobs = tint => [0, 1].map(i => S.shared('blob|' + tint + '|' + i, () => S.blob(tint)))
    // (the shapes of a sun ray in one tint)
    function mkBeams(tint) {
      const out = []
      for (let s = 0; s < S.BEAMS; s++) out.push(S.shared('beam|' + tint + '|' + s, () => S.beam(tint, s)))
      return out
    }
    const mkPane = (tint, soft) => S.shared('pane|' + tint + '|' + soft, () => S.pane(tint, soft))

    /* ----- weather, sky, colours */
    // The weather the scene shows: the real one of the home page or a preview (owner/development); null when the weather
    // effects are not licensed or switched off in the settings of the floor plan. Made anew only when one of them changed.
    function wxWeather() {
      const plan = host.plan() || {}, w = host.weather(), pv = HO.state && HO.state.fxPreview, tm = HO.state && HO.state.fxTime
      if (!SK || !S || !(HO.can && HO.can('floorplan_weather')) || plan.weather === false || plan.fx === false) return null
      if (w === fxW && pv === fxPv && tm === fxTm) return fxMemo
      fxW = w; fxPv = pv; fxTm = tm
      if (pv && HO.weatherFx.preset) fxMemo = HO.weatherFx.preset(pv, tm ? tm === 'day' : w ? w.is_day !== false : !sky || sky.el > 0)
      else fxMemo = w && tm ? Object.assign({}, w, { is_day: tm === 'day' }) : w || null
      return fxMemo
    }
    // Sun and moon now (HO.skyNow – the floor plan works them out the same way, previews included); every five seconds.
    function wxSky(now) {
      const tm = HO.state && HO.state.fxTime
      if (sky && tm === skyTm && now - skyAt < 5000) return
      sky = HO.skyNow ? HO.skyNow(host.geo()) : null
      skyAt = now; skyTm = tm
    }
    // The colours of the effects from the stylesheet (the tokens --fx-…), read once a second: as given (the images are
    // shared with the floor plan by that name), for the canvas and as numbers for gradients.
    function wxColours(now) {
      if (now - colAt < 1000) return
      colAt = now
      const cs = getComputedStyle(document.documentElement)
      let key = ''
      for (const name of ['rain', 'snow', 'light', 'cloud', 'leaf', 'flash', 'fog', 'star', 'sun', 'moon']) {
        const c = host.rgbOf('fx-' + name), was = rgb3[name]
        // the same colour keeps its numbers (a gradient made with them stays valid)
        if (!was || was[0] !== c[0] || was[1] !== c[1] || was[2] !== c[2]) rgb3[name] = c
        col[name] = 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')'
        raw[name] = cs.getPropertyValue('--fx-' + name).trim() || col[name]
        key += raw[name] + '|'
      }
      if (key !== colKey) { colKey = key; tintCol = '' }
      // the time a change of strength takes (a floor below the ground): --t-value, 400 ms when unreadable
      const tv = cs.getPropertyValue('--t-value').trim(), ms = parseFloat(tv) * (/ms$/.test(tv) ? 1 : /s$/.test(tv) ? 1000 : 0)
      fadeMs = ms > 0 ? ms : 400
    }
    // The tint of the sunlight: almost white at noon, a little warm with a low sun – in twentieths, as the floor plan
    // mixes it (weather_fx.js), so the images of the rays and the panes are the same.
    function wxTint() {
      const w = Math.round((0.05 + 0.3 * Math.pow(F.lowSun, 1.4)) * 20) / 20
      if (w === tintW && tintCol === colKey) return
      tintW = w; tintCol = colKey
      const a = rgb3.light, b = rgb3.sun
      sunRGB = [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * w))
      sunTint = 'rgb(' + sunRGB.join(',') + ')'
    }

    /* ----- the values of a frame */
    // Everything the drawing of this frame reads: heights, day and night, the veil, the wind with its gusts, sun and moon.
    function wxValues() {
      const w = fx, unit = host.STOREY + host.SPREAD * C.boom, plan = host.plan() || {}
      F.on = !!w
      if (!w) return
      F.out = !w.indoor_only
      F.unit = unit; F.gz = -geo.fl * unit
      F.top = geo.top >= 0 ? roofZ(geo.top) : F.gz
      F.sky0 = F.top + WX_SKY; F.cz = F.top + WX_CLOUDS
      wxProj(geo.cx, geo.cy, H / 2); F.dHome = PD
      const el = sky ? sky.el : w.is_day === false ? -20 : 30, az = sky ? sky.az : 180, north = +plan.north || 0
      F.sel = el; F.sx = Math.sin((north + az) * RAD); F.sy = -Math.cos((north + az) * RAD)
      F.cloud = F.out ? clamp(w.cloud || 0, 0, 1) : 0
      F.rain = F.out ? clamp(w.rain || 0, 0, 1) : 0; F.snow = F.out ? clamp(w.snow || 0, 0, 1) : 0
      F.hail = F.out && !!w.hail; F.thunder = F.out && !!w.thunder
      F.fog = F.out ? SK.fogFor(w) : 0; F.veil = F.out ? SK.veilFor(w) : 0; F.clear = 1 - F.veil
      F.frost = F.out ? SK.frostFor(w) : 0; F.heat = F.out ? clamp(w.heat || 0, 0, 1) : 0
      F.dark = clamp(-el / 6, 0, 1); F.day = clamp((el + 6) / 16, 0, 1)
      F.sunlit = el > -6 && F.veil < 0.95
      F.up = F.sunlit ? clamp((el + 6) / 12, 0, 1) : 0; F.lowSun = F.sunlit ? clamp(1 - el / 25, 0, 1) : 0
      const mo = sky && sky.moon
      F.mel = mo ? mo.el : -90; F.phase = mo ? clamp(+mo.phase || 0, 0, 1) : 0
      if (mo) { F.mx = Math.sin((north + mo.az) * RAD); F.my = -Math.cos((north + mo.az) * RAD) }
      const lit = mo && mo.el > 0 ? F.phase * Math.pow(1 - F.cloud, 1.5) * F.clear * clamp(mo.el / 12, 0, 1) * clamp((F.dark - 0.6) / 0.4, 0, 1) : 0
      F.moonlit = lit > SK.MOON_TRACE ? lit : 0
      // gusts: the wind swells and subsides as strongly as the measured gusts lie above the mean wind
      const swell = REDUCED ? 0 : Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1)
      F.gust = 0.5 + 0.5 * swell
      F.wind = F.out ? clamp((w.wind || 0) * (1 + SK.gustFor(w) * swell), 0, 1.3) : 0
      F.ws = WX_BLOW * F.wind
      // the strength of the setting ("Dezent") sets the amounts; below the ground everything shows at a quarter
      F.lvl = plan.fx_level === 'subtle' ? 0.55 : 1
      F.k = F.lvl * dim
      F.thin = 1 - 0.7 * C.boom
      F.leafy = F.out && !REDUCED && !(F.snow > 0) && (!!w.storm || (w.wind || 0) >= SK.LEAF_MIN)
      wxTint()
    }

    /* ----- particles: start, move, project */
    // Start a raindrop: `mode` 0 = anywhere in the air (the first picture), 1 = at the top of the sky, 2 = above it, so
    // that new drops arrive one by one. Upwind by half of what the wind carries it while it falls: the rain stands
    // centred over the home.
    function dropStart(i, mode) {
      const o = i * 8, r = geo.RV * Math.sqrt(Math.random()), a = rnd(0, TAU), fall = (F.sky0 - F.gz) / WX_FALL
      drops[o] = geo.cx + Math.cos(a) * r - F.wx * F.ws * fall * 0.5
      drops[o + 1] = geo.cy + Math.sin(a) * r - F.wy * F.ws * fall * 0.5
      drops[o + 2] = mode === 0 ? rnd(F.gz, F.sky0) : mode === 1 ? F.sky0 + rnd(0, 1.5) : F.sky0 + rnd(0, F.sky0 - F.gz)
      drops[o + 3] = rnd(0.8, 1.2); drops[o + 4] = rnd(0.7, 1.3); drops[o + 5] = i % 3 === 0 ? 1 : 0
      drops[o + 6] = F.wx * F.ws; drops[o + 7] = F.wy * F.ws
      dropOn[i] = 1
    }
    // Start a snowflake (modes as for a drop; it falls slower, so it starts less far upwind).
    function flakeStart(i, mode) {
      const o = i * 6, r = geo.RV * Math.sqrt(Math.random()), a = rnd(0, TAU), fall = (F.sky0 - F.gz) / (F.rain > 0 ? WX_SLEET : WX_SNOW)
      const back = Math.min(geo.RV * 0.6, F.ws * 0.8 * fall * 0.5)
      flakes[o] = geo.cx + Math.cos(a) * r - F.wx * back
      flakes[o + 1] = geo.cy + Math.sin(a) * r - F.wy * back
      flakes[o + 2] = mode === 0 ? rnd(F.gz, F.sky0) : mode === 1 ? F.sky0 + rnd(0, 1) : F.sky0 + rnd(0, 0.4 * (F.sky0 - F.gz))
      flakes[o + 3] = rnd(0.7, 1.2); flakes[o + 4] = rnd(0, TAU); flakes[o + 5] = rnd(0.7, 1.3) * (i % 3 === 0 ? 1.4 : 1)
      flakeOn[i] = 1
    }
    // Start a hailstone (modes as for a drop).
    function hailStart(i, mode) {
      const o = i * 5, r = geo.RV * Math.sqrt(Math.random()), a = rnd(0, TAU)
      hail[o] = geo.cx + Math.cos(a) * r; hail[o + 1] = geo.cy + Math.sin(a) * r
      hail[o + 2] = mode === 0 ? rnd(F.gz, F.sky0) : mode === 1 ? F.sky0 + rnd(0, 1.5) : F.sky0 + rnd(0, F.sky0 - F.gz)
      hail[o + 3] = -WX_HAIL * rnd(0.85, 1.2); hail[o + 4] = 0
      hailOn[i] = 1
    }
    // Start a wind line upwind at the edge of the weather (anywhere outside the home on the first picture), at a height
    // of its own that it keeps – within the height of the home, so it goes round it; low over the ground while it
    // snows (drifting snow).
    function wispStart(i, anywhere) {
      const o = i * 7, RV = geo.RV
      for (let k = 0; k < 6; k++) {
        const across = rnd(-0.9, 0.9) * RV
        const along = anywhere ? rnd(-RV, RV) * 0.9 : -Math.sqrt(Math.max(0, RV * RV - across * across)) - rnd(0, 2)
        wisps[o] = geo.cx + F.wx * along - F.wy * across; wisps[o + 1] = geo.cy + F.wy * along + F.wx * across
        if (!windAt(wisps[o], wisps[o + 1])) break
      }
      wisps[o + 3] = F.snow > 0 ? rnd(0.1, 0.9) : rnd(0.3, Math.max(1, (geo.top >= 0 ? geo.top * host.STOREY + H : H) - 0.4))
      wisps[o + 2] = wisps[o + 3]
      wisps[o + 5] = rnd(2.5, 5); wisps[o + 4] = anywhere ? rnd(0, wisps[o + 5]) : 0; wisps[o + 6] = rnd(0.85, 1.2)
      trailN[i] = 0; trailHead[i] = 0
    }
    // Start a leaf upwind (anywhere outside the home on the first picture), low over the ground.
    function leafStart(i, anywhere) {
      const o = i * 8, RV = geo.RV
      for (let k = 0; k < 6; k++) {
        const across = rnd(-0.85, 0.85) * RV
        const along = anywhere ? rnd(-RV, RV) * 0.85 : -Math.sqrt(Math.max(0, RV * RV - across * across))
        leaves[o] = geo.cx + F.wx * along - F.wy * across; leaves[o + 1] = geo.cy + F.wy * along + F.wx * across
        if (!windAt(leaves[o], leaves[o + 1])) break
      }
      leaves[o + 3] = rnd(0.2, 1.6); leaves[o + 2] = leaves[o + 3]
      leaves[o + 4] = rnd(0, TAU); leaves[o + 5] = rnd(-4, 4); leaves[o + 6] = rnd(0, TAU); leaves[o + 7] = rnd(0.16, 0.26)
    }
    // Bring a list of items to n entries: the ones there stay, new ones are made, the last ones fade out (`on`).
    function fit(list, n, make) {
      for (let i = 0; i < list.length; i++) list[i].on = i < n
      for (let i = list.length; i < n; i++) { const it = make(i); it.on = true; it.a = first || REDUCED ? 1 : 0; list.push(it) }
    }
    // A sun ray begins: on the ground beside the home where the home does not shade it, falling from the sun.
    function rayBorn(r, anyAge) {
      r.ok = false
      r.w = rnd(0.6, 1.8); r.len = rnd(10, 18); r.shape = Math.floor(rnd(0, S.BEAMS)); r.life = rnd(6, 14)
      r.age = anyAge ? rnd(0, r.life) : 0
      const reach = Math.min(WX_SHADOW_MAX, (F.top - F.gz) / Math.tan(Math.max(2, F.sel) * RAD))
      for (let k = 0; k < 6 && !r.ok; k++) {
        const p = freeSpot(2, geo.RV * 0.85)
        if (!p) continue
        let shaded = false
        for (let d = 1; d <= 5 && !shaded; d++) shaded = roofAt(p[0] + F.sx * reach * d / 5, p[1] + F.sy * reach * d / 5) >= 0
        if (!shaded) { r.x = p[0]; r.y = p[1]; r.ok = true }
      }
      return r
    }
    // A line of hot air begins at a wall in the sun.
    function shimmerBorn(s, anyAge) {
      s.pi = sunny.length ? sunny[Math.floor(Math.random() * sunny.length)] : -1
      s.f = rnd(0.1, 0.9); s.life = rnd(1.8, 3.2); s.age = anyAge ? rnd(0, s.life) : 0; s.ph = rnd(0, TAU)
      return s
    }
    /* Adapt the pools to the weather – only when it, the strength, the model or the wind direction changed. Particles
       that are there stay where they are: more of them arrive from above, fewer means the ones landing are not started
       again (nothing pops in or out). The first picture of a view has everything in place at once. */
    function wxSeed() {
      const w = fx, plan = host.plan() || {}
      if (w === seedFx && plan.fx_level === seedLevel && plan.north === seedNorth && geoM === seedM) return
      if (geoM !== seedM && !geo.same) { wispsMade = 0; leavesMade = 0 }   // (a new home: the wind lays them anew)
      seedFx = w; seedLevel = plan.fx_level; seedNorth = plan.north; seedM = geoM
      const wv = SK.windFor(w, +plan.north || 0)
      F.wx = wv[0]; F.wy = wv[1]; F.wa = Math.atan2(wv[1], wv[0])
      wxFlow()
      // (the amounts follow the setting only: a cellar dims what is there, it does not thin it out)
      const k = F.lvl, still = REDUCED ? 0 : 1
      nDrops = Math.round(MX.drops * Math.pow(F.rain, 0.8) * k * still)
      nFlakes = Math.round(MX.flakes * Math.pow(F.snow, 0.7) * k * still)
      nHail = F.hail ? Math.round(MX.hail * k * still) : 0
      const breeze = clamp(((w.wind || 0) - SK.WIND_FX_MIN) / (0.75 - SK.WIND_FX_MIN), 0, 1.2)
      nWisps = F.out && (w.wind || 0) >= SK.WIND_FX_MIN ? clamp(Math.round(MX.wisps * (0.25 + 0.75 * breeze) * k * (REDUCED ? 0.5 : 1)), 3, MX.wisps) : 0
      nLeaves = F.leafy ? Math.min(MX.leaves, Math.max(2, Math.round(clamp(2 + ((w.wind || 0) - SK.LEAF_MIN) * 16, 2, 14) * (LOW ? 0.5 : 1) * k))) : 0
      const mode = first ? 0 : 2
      for (let i = 0; i < nDrops; i++) if (!dropOn[i]) dropStart(i, mode)
      for (let i = 0; i < nFlakes; i++) if (!flakeOn[i]) flakeStart(i, mode)
      for (let i = 0; i < nHail; i++) if (!hailOn[i]) hailStart(i, mode)
      // wind lines and leaves already under way keep going; only new ones start (the still picture lays all anew)
      for (let i = REDUCED ? 0 : wispsMade; i < nWisps; i++) wispStart(i, true)
      for (let i = leavesMade; i < nLeaves; i++) leafStart(i, true)
      wispsMade = Math.max(wispsMade, nWisps); leavesMade = Math.max(leavesMade, nLeaves)
      // clouds by the cover, fog banks by the fog, rays by the clear sky, heat by the heat
      const RV = geo.RV, cover = F.cloud
      fit(clouds, cover >= 0.15 ? Math.min(MX.clouds, Math.round(2 + 5 * cover * (MX.clouds / 7))) : 0, () => {
        const w0 = rnd(0.35, 0.6) * RV
        return { x: geo.cx + rnd(-1.2, 1.2) * RV, y: geo.cy + rnd(-1.2, 1.2) * RV, w: w0, v: rnd(0.85, 1.15), img: Math.floor(rnd(0, 2)) }
      })
      fit(banks, F.fog >= 0.05 ? Math.min(MX.banks, Math.max(1, Math.round(6 * F.fog))) : 0, () => {
        const w0 = rnd(0.3, 0.55) * RV
        return { x: geo.cx + rnd(-1, 1) * RV, y: geo.cy + rnd(-1, 1) * RV, w: w0, v: rnd(0.6, 1.2), img: Math.floor(rnd(0, 2)) }
      })
      fit(rays, F.out && F.clear > 0.05 ? Math.max(1, Math.round(MX.rays * (1 - 0.6 * cover) * (0.4 + 0.6 * F.clear))) : 0, () => rayBorn({}, true))
      fit(shimmers, F.heat > 0 && !REDUCED ? Math.round(MX.heat * (0.4 + 0.6 * F.heat) * k) : 0, () => shimmerBorn({}, true))
      // reduced motion: the wind lines stand – each is laid out once along its way and then kept
      if (REDUCED) {
        for (let s = 0; s < 40; s++) moveWisps(WX_TRAIL_STEP, true)
      }
      first = false
    }
    /* Move the wind lines by dt seconds; `settle` = lay them out for the still picture (no new lines, no ageing). They
       flow round the home in the plane of their own height (flowStep, in steps of at most about 0.4 of a cell of the
       field, so none cuts a corner into the home); a gust changes their pace and a little their height, never their
       plane. */
    function moveWisps(dt, settle) {
      const RV2 = geo.RV * geo.RV * 1.1, reach = fld ? fld.cell * 0.4 : 1
      trailClock += dt
      const push = trailClock >= WX_TRAIL_STEP
      if (push) trailClock %= WX_TRAIL_STEP
      for (let i = 0; i < nWisps; i++) {
        const o = i * 7, pace = Math.max(1.5, F.ws * 1.15 + (settle ? WX_BLOW * 0.3 : 0)) * wisps[o + 6], wave = Math.sin(t * 0.9 + i * 1.7) * 0.3
        const steps = Math.min(4, Math.max(1, Math.ceil(pace * dt / reach)))
        let went = false
        for (let s = 0; s < steps; s++) if (flowStep(wisps, o, pace, wave, dt / steps)) went = true
        wisps[o + 2] = wisps[o + 3] + (REDUCED ? 0 : 0.08 * F.gust * Math.sin(t * 1.9 + i * 2.3))
        // (a line wedged in a corner of the home ages three times as fast: it fades out and starts anew upwind)
        if (!settle) wisps[o + 4] += went ? dt : 3 * dt
        const dx = wisps[o] - geo.cx, dy = wisps[o + 1] - geo.cy
        if (!settle && (wisps[o + 4] > wisps[o + 5] || dx * dx + dy * dy > RV2)) { wispStart(i, false); continue }
        if (push) {
          const h = trailHead[i] = (trailHead[i] + 1) % TR, q = (i * TR + h) * 3
          trail[q] = wisps[o]; trail[q + 1] = wisps[o + 1]; trail[q + 2] = wisps[o + 2]
          if (trailN[i] < TR) trailN[i]++
        }
      }
    }
    // Add a splash where a drop lands beside the home – only into a free place of the pool (nothing is overwritten); a
    // drop in a puddle sends a ring across it.
    function addSplash(x, y) {
      if (Math.random() > WX_SPLASH_SHARE) return
      const o = splashAt * 4
      if (splash[o + 2] >= 0 && t - splash[o + 2] < (splash[o + 3] ? WX_RING : WX_SPLASH)) return
      let big = 0
      if (wet > 0.1) for (const p of geo.puddles) { const dx = x - p.x, dy = y - p.y; if (dx * dx + dy * dy < p.r * p.r * 0.6) { big = 1; break } }
      splash[o] = x; splash[o + 1] = y; splash[o + 2] = t; splash[o + 3] = big
      splashAt = (splashAt + 1) % MX.splash
    }
    // The bolt of a lightning: from the clouds to a place on the ground beside the home, jagged, with one branch.
    function makeBolt() {
      const p = freeSpot(3, geo.RV * 0.8)
      if (!p) return false
      const sx = p[0] + rnd(-3, 3), sy = p[1] + rnd(-3, 3)
      for (let i = 0; i < 13; i++) {
        const f = i / 12, j = i && i < 12 ? 0.7 : 0
        bolt[i * 3] = sx + (p[0] - sx) * f + rnd(-j, j); bolt[i * 3 + 1] = sy + (p[1] - sy) * f + rnd(-j, j)
        bolt[i * 3 + 2] = F.cz + (F.gz - F.cz) * f
      }
      const from = 4, ax = rnd(-1, 1), ay = rnd(-1, 1)
      for (let i = 0; i < 6; i++) {
        branch[i * 3] = bolt[from * 3] + ax * i * 0.7 + rnd(-0.3, 0.3); branch[i * 3 + 1] = bolt[from * 3 + 1] + ay * i * 0.7 + rnd(-0.3, 0.3)
        branch[i * 3 + 2] = bolt[from * 3 + 2] - i * 0.9
      }
      return true
    }
    /* Move everything by dt seconds (nothing with reduced motion): precipitation falls and drifts, ends on the ground
       (with a splash) or fades over the roof; wind lines and leaves drift round the home; clouds and fog banks
       travel with the wind and come back in on the other side; rays and lines of heat live and are born anew; the
       ground gets wet or covered with snow at its own pace; the thunderstorm flashes. */
    function wxMove(dt, now) {
      const wetGoal = F.rain > 0 ? 0.45 + 0.55 * F.rain : 0, snowGoal = F.snow > 0 ? 0.35 + 0.65 * F.snow : 0
      wet = dt ? wet + (wetGoal - wet) * Math.min(1, dt * 0.25) : wetGoal
      lying = dt ? lying + (snowGoal - lying) * Math.min(1, dt * 0.05) : snowGoal
      for (const list of lists) for (const it of list) it.a = dt ? clamp(it.a + (it.on ? dt : -dt) * 0.5, 0, 1) : it.on ? 1 : 0
      if (!dt) return
      // (below the top of the home rain and snow lean with the flow round it, above it with the free wind)
      const vx = F.wx * F.ws, vy = F.wy * F.ws, low = F.top + 0.5
      for (let i = 0, hi = Math.max(nDrops, MX.drops); i < hi; i++) {
        if (!dropOn[i]) { if (i < nDrops) dropStart(i, 2); continue }
        const o = i * 8
        let ux = vx, uy = vy
        if (fld && drops[o + 2] < low && !windAt(drops[o], drops[o + 1])) { ux = fv[0] * F.ws; uy = fv[1] * F.ws }
        drops[o + 6] = ux; drops[o + 7] = uy
        drops[o] += ux * dt; drops[o + 1] += uy * dt; drops[o + 2] -= WX_FALL * drops[o + 3] * dt
        const lv = roofAt(drops[o], drops[o + 1])
        if (drops[o + 2] <= (lv < 0 ? F.gz : Math.max(F.gz, roofZ(lv)))) {
          if (lv < 0) addSplash(drops[o], drops[o + 1])
          if (i >= nDrops) dropOn[i] = 0; else dropStart(i, 1)
        }
      }
      const fall = F.rain > 0 ? WX_SLEET : WX_SNOW
      for (let i = 0; i < MX.flakes; i++) {
        if (!flakeOn[i]) { if (i < nFlakes) flakeStart(i, 2); continue }
        const o = i * 6, sway = Math.sin(t * 1.3 + flakes[o + 4]) * 0.5
        let ux = vx, uy = vy
        if (fld && flakes[o + 2] < low && !windAt(flakes[o], flakes[o + 1])) { ux = fv[0] * F.ws; uy = fv[1] * F.ws }
        flakes[o] += (ux * 0.8 - F.wy * sway) * dt; flakes[o + 1] += (uy * 0.8 + F.wx * sway) * dt; flakes[o + 2] -= fall * flakes[o + 3] * dt
        const lv = roofAt(flakes[o], flakes[o + 1])
        if (flakes[o + 2] <= (lv < 0 ? F.gz : Math.max(F.gz, roofZ(lv)))) { if (i >= nFlakes) flakeOn[i] = 0; else flakeStart(i, 1) }
      }
      for (let i = 0; i < MX.hail; i++) {
        if (!hailOn[i]) { if (i < nHail) hailStart(i, 2); continue }
        const o = i * 5
        hail[o] += vx * 0.5 * dt; hail[o + 1] += vy * 0.5 * dt
        if (hail[o + 4]) hail[o + 3] -= 40 * dt
        hail[o + 2] += hail[o + 3] * dt
        const lv = roofAt(hail[o], hail[o + 1]), floor = lv < 0 ? F.gz : Math.max(F.gz, roofZ(lv))
        if (hail[o + 2] <= floor) {
          if (lv < 0 && !hail[o + 4]) { hail[o + 2] = floor; hail[o + 3] = rnd(3, 5); hail[o + 4] = 1; addSplash(hail[o], hail[o + 1]) }
          else if (i >= nHail) hailOn[i] = 0
          else hailStart(i, 1)
        }
      }
      moveWisps(dt, false)
      const RV = geo.RV
      for (let i = 0; i < nLeaves; i++) {
        const o = i * 8, pace = F.ws * 0.85 * (0.75 + 0.25 * Math.sin(t + leaves[o + 6])), sway = Math.sin(t * 1.7 + leaves[o + 6]) * 1.1
        // round the home with the wind lines, at their own height with a little flutter
        const steps = Math.min(4, Math.max(1, Math.ceil(pace * dt / (fld ? fld.cell * 0.4 : 1))))
        let went = false
        for (let s = 0; s < steps; s++) if (flowStep(leaves, o, pace, sway, dt / steps)) went = true
        leaves[o + 2] = leaves[o + 3] + 0.25 * Math.sin(t * 2.3 + leaves[o + 6])
        leaves[o + 4] += leaves[o + 5] * dt * (0.5 + F.wind)
        const dx = leaves[o] - geo.cx, dy = leaves[o + 1] - geo.cy
        // (a leaf wedged in a corner of the home for about a second starts anew upwind – it would stand there for good)
        leafStall[i] = went ? 0 : Math.min(255, leafStall[i] + 1)
        if (dx * dx + dy * dy > RV * RV * 1.05 || leafStall[i] > WX_LEAF_STALL) { leafStall[i] = 0; leafStart(i, false) }
      }
      // clouds and fog banks: with the wind, back in on the other side once they are out of the weather entirely
      drift(clouds, F.ws * SK.CLOUD_PACE * 0.5 + 0.15, dt)
      drift(banks, F.ws * 0.2 + 0.1, dt)
      for (const r of rays) { r.age += dt; if (r.age >= r.life) rayBorn(r, false) }
      for (const s of shimmers) { s.age += dt; if (s.age >= s.life) shimmerBorn(s, false) }
      // thunderstorm: a short double brightening every 8–25 s, now and then with a bolt
      flashNow = 0
      if (F.thunder) {
        if (!flash && now >= nextFlash) {
          flash = { t0: now, len: rnd(120, 250), bolt: Math.random() < 0.45 && makeBolt() }
          nextFlash = now + rnd(8000, 25000)
        }
        if (flash) {
          const ft = now - flash.t0, L = flash.len
          const env = ft < L ? Math.sin(Math.PI * ft / L) : ft < L * 1.6 ? 0 : ft < L * 2.4 ? 0.6 * Math.sin(Math.PI * (ft - L * 1.6) / (L * 0.8)) : -1
          if (env < 0) flash = null
          else flashNow = env
        }
      } else flash = null
      if (!nextFlash) nextFlash = now + rnd(2000, 6000)
    }
    // Move clouds or fog banks with the wind at `pace`; one that left the weather entirely comes back in on the other side.
    function drift(list, pace, dt) {
      const reach = geo.RV * 1.25
      for (const c of list) {
        c.x += F.wx * pace * c.v * dt; c.y += F.wy * pace * c.v * dt
        const u = (c.x - geo.cx) * F.wx + (c.y - geo.cy) * F.wy, lim = reach + c.w / 2
        if (u > lim) { c.x -= F.wx * 2 * lim; c.y -= F.wy * 2 * lim }
      }
    }
    // How much of the weather shows at (x, y): all of it inside, fading out towards the rim of its circle.
    function rim(x, y) {
      const RV2 = geo.RV * geo.RV, rimIn = RV2 * 0.64, dx = x - geo.cx, dy = y - geo.cy, d = dx * dx + dy * dy
      return d <= rimIn ? 1 : d >= RV2 ? 0 : (RV2 - d) / (RV2 - rimIn)
    }
    // How much of a particle at (x, y, z) shows: the rim, the top of the sky and – over the home – its height above the
    // roof (negative: it stands over a roof, so always in front of the home).
    function fadeOf(x, y, z) {
      const lv = roofAt(x, y)
      let f = rim(x, y) * clamp((F.sky0 + 1.5 - z) / 1.5, 0, 1)
      if (lv >= 0) f *= clamp((z - roofZ(lv)) / WX_ROOF, 0, 1)
      return lv >= 0 ? -f : f
    }
    // Does particle i step back while the floors are pulled apart? (spread evenly over the pool, so the weather thins
    // out as they part – and comes back the same way)
    const thinned = i => F.thin < 1 && (i * 0.618034) % 1 > F.thin
    // Where the particles stand on the canvas in this frame and how each is drawn: in front of or behind the home (over
    // a roof always in front), how faded (rim of the weather, top of the sky, the roof), near or far.
    function wxProject() {
      const W = C.W + 30, Hh = C.H + 30
      const lenT = WX_STREAK * (0.7 + 0.6 * F.rain)
      let n = 0
      for (let i = 0; i < MX.drops; i++) {
        dropBk[i] = -1
        if (!dropOn[i] || thinned(i)) continue
        const o = i * 8, x = drops[o], y = drops[o + 1], z = drops[o + 2], l = lenT * drops[o + 4], vx = drops[o + 6], vy = drops[o + 7]
        const f0 = fadeOf(x, y, z), f = Math.abs(f0)
        if (f < 0.08) continue
        wxProj(x, y, z)
        if (PX < -30 || PX > W || PY < -30 || PY > Hh) continue
        const front = f0 < 0 || PD > F.dHome, q = i * 4
        dropScr[q] = PX; dropScr[q + 1] = PY
        wxProj(x - vx * l, y - vy * l, z + WX_FALL * drops[o + 3] * l)
        dropScr[q + 2] = PX; dropScr[q + 3] = PY
        dropBk[i] = (front ? 6 : 0) + drops[o + 5] * 3 + (f > 0.66 ? 2 : f > 0.33 ? 1 : 0)
        n++
      }
      stats.drops = n; n = 0
      for (let i = 0; i < MX.flakes; i++) {
        flakeBk[i] = -1
        if (!flakeOn[i] || thinned(i)) continue
        const o = i * 6, f0 = fadeOf(flakes[o], flakes[o + 1], flakes[o + 2]), f = Math.abs(f0)
        if (f < 0.08) continue
        wxProj(flakes[o], flakes[o + 1], flakes[o + 2])
        if (PX < -30 || PX > W || PY < -30 || PY > Hh) continue
        const q = i * 3
        flakeScr[q] = PX; flakeScr[q + 1] = PY; flakeScr[q + 2] = clamp(0.055 * flakes[o + 5] * PK, 0.6, 3)
        flakeBk[i] = (f0 < 0 || PD > F.dHome ? 3 : 0) + (f > 0.66 ? 2 : f > 0.33 ? 1 : 0)
        n++
      }
      stats.flakes = n; n = 0
      for (let i = 0; i < MX.hail; i++) {
        hailBk[i] = -1
        if (!hailOn[i] || thinned(i)) continue
        const o = i * 5, f0 = fadeOf(hail[o], hail[o + 1], hail[o + 2]), f = Math.abs(f0)
        if (f < 0.1) continue
        wxProj(hail[o], hail[o + 1], hail[o + 2])
        if (PX < -30 || PX > W || PY < -30 || PY > Hh) continue
        const q = i * 3
        hailScr[q] = PX; hailScr[q + 1] = PY; hailScr[q + 2] = clamp(0.07 * PK, 1, 2.6)
        hailBk[i] = (f0 < 0 || PD > F.dHome ? 2 : 0) + (f > 0.5 ? 1 : 0)
        n++
      }
      stats.hail = n; n = 0
      // wind lines: every piece of the tail by its brightness (newest brightest), in front of or behind the home piece
      // by piece – a line passes it beside, never over it (the tail keeps heights over the ground)
      for (let i = 0; i < MX.wisps; i++) {
        for (let j = 0; j < TR; j++) wispBk[i * TR + j] = -1
        const count = i < nWisps ? trailN[i] : 0
        if (count < 2) continue
        const o = i * 7, env = REDUCED ? 0.8 : Math.sin(Math.PI * clamp(wisps[o + 4] / wisps[o + 5], 0, 1))
        const act = REDUCED ? 1 : clamp(nWisps * (0.6 + 0.4 * F.gust) - i, 0, 1), a = env * act * rim(wisps[o], wisps[o + 1])
        if (a < 0.05) continue
        for (let j = 0; j < count; j++) {
          const q = (i * TR + (trailHead[i] - j + TR) % TR) * 3
          wxProj(trail[q], trail[q + 1], F.gz + trail[q + 2])
          wispScr[(i * TR + j) * 2] = PX; wispScr[(i * TR + j) * 2 + 1] = PY
          if (j < count - 1) { const s = Math.ceil(a * (1 - j / (count - 1)) * 3); if (s > 0) wispBk[i * TR + j] = (PD > F.dHome ? 4 : 0) + s }
        }
        n++
      }
      stats.wisps = n; n = 0
      for (let i = 0; i < MX.leaves; i++) {
        leafBk[i] = -1
        if (i >= nLeaves) continue
        const o = i * 8, f = rim(leaves[o], leaves[o + 1])
        if (f < 0.3) continue
        wxProj(leaves[o], leaves[o + 1], F.gz + leaves[o + 2])
        const q = i * 4
        leafScr[q] = PX; leafScr[q + 1] = PY; leafScr[q + 2] = clamp(leaves[o + 7] * PK * 0.5, 1.2, 6); leafScr[q + 3] = leaves[o + 4]
        leafBk[i] = PD > F.dHome ? 1 : 0
        n++
      }
      stats.leaves = n
    }

    /* ----- drawing helpers */
    // Lay the plane at height z around (x, y), turned by `a`, under the canvas: what is drawn next is given in plan units
    // around that point (the outline before it keeps the true perspective, the fill this local one).
    function plane(x, y, z, a) {
      const c = Math.cos(a), s = Math.sin(a)
      wxProj(x, y, z); const ox = PX, oy = PY
      wxProj(x + c, y + s, z); const ax = PX - ox, ay = PY - oy
      wxProj(x - s, y + c, z)
      const d = C.dpr
      ctx.setTransform(d * ax, d * ay, d * (PX - ox), d * (PY - oy), d * ox, d * oy)
    }
    const flat = () => ctx.setTransform(C.dpr, 0, 0, C.dpr, 0, 0)
    // Draw an image lying flat at height z, centred at (x, y), w × h plan units, turned by a.
    function lay(img, x, y, z, w, h, a) {
      plane(x, y, z, a)
      ctx.drawImage(img, -w / 2, -h / 2, w, h)
    }
    // Add a polygon of plan points at height z to the path (shifted by dx, dy).
    function path(poly, z, dx, dy) {
      for (let i = 0; i < poly.length; i++) {
        wxProj(poly[i][0] + dx, poly[i][1] + dy, z)
        if (i) ctx.lineTo(PX, PY); else ctx.moveTo(PX, PY)
      }
      ctx.closePath()
    }
    // A round fade in one colour (numbers c – the same array as long as the colour stays), radius r – made once per use
    // and colour (`slot`), filled in plan units.
    function grad(slot, c, r) {
      const g = grads[slot]
      if (g && g.c === c && g.r === r) return g.g
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r), rgba = a => 'rgba(' + c.map(Math.round).join(',') + ',' + a + ')'
      gr.addColorStop(0, rgba(1)); gr.addColorStop(0.55, rgba(0.7)); gr.addColorStop(1, rgba(0))
      grads[slot] = { c, r, g: gr }
      return gr
    }
    // A soft light or tint lying on the ground around (x, y) with the radius r.
    function wash(slot, c, alpha, x, y, r) {
      if (alpha < 0.003) return
      plane(x, y, F.gz, 0)
      ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = grad(slot, c, r)
      ctx.fillRect(-r, -r, 2 * r, 2 * r)
      flat()
    }
    const blobSet = {}   // the blobs by the name of their colour, with the colour they were made in
    // The two blobs of a colour of the effects (by its name: cloud, light, fog, flash – or shade, the black of the
    // shadows), kept while the colour stays.
    function blobs(name) {
      const m = blobSet[name], tint = raw[name]
      if (m && m.a === tint) return m.v
      return (blobSet[name] = { a: tint, v: mkBlobs(tint) }).v
    }

    /* ----- the ground (cut out under the home): light, wet, snow, frost, clouds, the shadow of the home, splashes */
    function drawGround() {
      const k = F.k, R = geo.RV, cx = geo.cx, cy = geo.cy, plan = host.plan() || {}
      ctx.beginPath(); ctx.rect(-10, -10, C.W + 20, C.H + 20)
      const bz = (geo.baseLevel - geo.fl) * F.unit
      for (const poly of geo.base) path(poly, bz, 0, 0)
      ctx.clip('evenodd')
      // 1) daylight over all of the ground, brighter on the side of the sun; dusk glows at its bearing; moonlight
      if (F.out) {
        wash('day', rgb3.light, ((0.05 - 0.02 * F.cloud) * F.clear + 0.02 * F.veil) * F.day * k, cx, cy, R)
        if (F.up > 0) wash('sun', sunRGB, 0.06 * F.up * (1 - 0.7 * F.cloud) * F.clear * k, cx + F.sx * R * 0.45, cy + F.sy * R * 0.45, R * 0.7)
        const dusk = clamp(1 - Math.abs(F.sel - 1) / 7, 0, 1)
        if (dusk > 0) wash('dusk', rgb3.sun, 0.1 * dusk * (1 - 0.7 * F.veil) * k, cx + F.sx * R, cy + F.sy * R, R * 0.9)
        if (F.moonlit) wash('moon', rgb3.moon, 0.06 * F.moonlit * k, cx + F.mx * R * 0.4, cy + F.my * R * 0.4, R * 0.8)
      }
      // 2) wet ground: a damp veil as in the floor plan (in the colour of the rain – the background colour would not
      //    show on the bare ground), with a sheen towards the light, and puddles that mirror the sky (on a clear
      //    night the stars)
      if (wet > 0.02) {
        wash('wet', rgb3.rain, 0.06 * wet * k, cx, cy, R)
        const lx = F.up > 0 ? F.sx : F.moonlit ? F.mx : 0, ly = F.up > 0 ? F.sy : F.moonlit ? F.my : 0
        wash('sheen', rgb3.light, 0.035 * wet * (0.3 + 0.7 * Math.max(F.day, F.moonlit)) * k, cx + lx * R * 0.5, cy + ly * R * 0.5, R * 0.6)
        const imgs = images('puddle', colKey, 0, mkPuddles)
        const side = 1 / S.PUDDLE_UNIT, a = SK.PUDDLE_ALPHA * wet * k
        for (const p of geo.puddles) {
          const img = imgs[p.img], wd = p.r * side
          ctx.globalAlpha = a; lay(img.base, p.x, p.y, F.gz, wd, wd, p.rot)
          ctx.globalAlpha = a * (0.5 + 0.35 * F.day + 0.15 * Math.sin(t * 0.8 + p.ph)); ctx.drawImage(img.gloss, -wd / 2, -wd / 2, wd, wd)
        }
        flat()
        const clearSky = Math.pow(1 - F.cloud, 1.4) * F.clear
        if (F.dark > 0.5 && clearSky > 0.15) {
          ctx.fillStyle = col.star; ctx.globalAlpha = clamp(wet * clearSky * F.dark * k, 0, 1) * 0.8
          ctx.beginPath()
          for (const p of geo.puddles) for (const s of p.stars) {
            wxProj(p.x + s[0] * p.r, p.y + s[1] * p.r, F.gz)
            const r = 0.5 + 0.5 * (REDUCED ? 0.6 : 0.5 + 0.5 * Math.sin(t * 1.3 + s[2]))
            ctx.moveTo(PX + r, PY); ctx.arc(PX, PY, r, 0, TAU)
          }
          ctx.fill()
        }
      }
      // 3) snow lying
      if (lying > 0.01) wash('snow', rgb3.snow, (0.05 + 0.09 * lying) * (1 - 0.4 * F.dark) * k, cx, cy, R)
      // 4) hoarfrost: an icy veil, patches of worn ice – thinner on the sunny side – and glints, brighter in the sun
      if (F.frost > 0) {
        wash('frost', rgb3.snow, 0.025 * F.frost * k, cx, cy, R)
        const imgs = images('rime', raw.snow, 0, mkRimes)
        const some = Math.ceil(geo.frosts.length * (0.15 + 0.85 * F.frost)), side = 1 / S.FROST_UNIT
        for (let i = 0; i < some; i++) {
          const p = geo.frosts[i], dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy) || 1
          const sunSide = Math.max(0, (dx * F.sx + dy * F.sy) / d) * F.up
          ctx.globalAlpha = SK.FROST_ALPHA * (0.35 + 0.65 * F.frost) * (1 - 0.35 * sunSide) * (1 - 0.3 * F.dark) * k
          lay(imgs[p.img].img, p.x, p.y, F.gz, p.r * side, p.r * side, p.rot)
        }
        flat()
        ctx.strokeStyle = col.snow; ctx.lineWidth = 1
        for (let b = 1; b <= 3; b++) {
          ctx.globalAlpha = b / 3 * (0.25 + 0.75 * F.up) * F.frost * k
          ctx.beginPath()
          for (const g of geo.glints) {
            const tw = REDUCED ? 0.7 : 0.5 + 0.5 * Math.sin(t * g.sp + g.ph), v = tw * tw * tw
            if (Math.ceil(v * 3) !== b || v < 0.1) continue
            wxProj(g.x, g.y, F.gz)
            const s = 1.5 + 2.5 * v
            ctx.moveTo(PX - s, PY); ctx.lineTo(PX + s, PY); ctx.moveTo(PX, PY - s * 0.7); ctx.lineTo(PX, PY + s * 0.7)
          }
          ctx.stroke()
        }
      }
      // 5) the shadows of the clouds by day – where the sun throws them, the higher the sun the closer to the cloud
      if (F.out && F.up > 0 && clouds.length) {
        const imgs = blobs('shade'), off = Math.min(geo.RV * 0.6, (F.cz - F.gz) / Math.tan(Math.max(4, F.sel) * RAD))
        for (const c of clouds) {
          const a = 0.3 * F.cloud * F.up * (1 - F.dark) * k * c.a * cloudRim(c)
          if (a < 0.01) continue
          ctx.globalAlpha = a
          lay(imgs[c.img], c.x - F.sx * off, c.y - F.sy * off, F.gz, c.w, c.w * 0.58, F.wa)
        }
        flat()
      }
      // 6) the shadow of the home by the position of the sun (setting "Schatten" of the floor plan): weaker and longer
      //    at its end under clouds, gone while the floors are apart
      if (plan.shadow && F.out && F.sel > 1 && C.boom < 0.98) {
        shadowGeo()
        // (a veil of pure black as in the floor plan, .fp-shadow – the colour of the background would vanish on the
        // bare ground of this view; 0.45 gives the core about the floor plan's SHADOW_DAY)
        const a = 0.45 * Math.min(1, F.sel / 12) * (1 - 0.6 * F.cloud) * (1 - 0.7 * F.veil) * (1 - C.boom) * dim
        if (a > 0.01 && shadowParts.length) {
          ctx.fillStyle = SHADE
          ctx.globalAlpha = a * 0.6; shadowPath(1); ctx.fill()
          ctx.globalAlpha = a * 0.4; shadowPath(1.15 + 0.35 * F.cloud); ctx.fill()
        }
      }
      // 7) splashes on the ground and rings in the puddles
      let shown = 0
      if (!REDUCED && (nDrops || nHail)) {
        ctx.strokeStyle = col.rain; ctx.lineWidth = 0.8
        const base = (0.25 + 0.5 * F.rain) * (1 - 0.4 * F.dark) * k * F.thin
        for (let b = 0; b < 3; b++) {
          ctx.globalAlpha = base * WX_SPLASH_ALPHA[b]
          ctx.beginPath()
          let n = 0
          for (let i = 0; i < MX.splash; i++) {
            const o = i * 4
            if (splash[o + 2] < 0) continue
            const life = splash[o + 3] ? WX_RING : WX_SPLASH, f = (t - splash[o + 2]) / life
            if (f >= 1 || f < 0 || Math.min(2, Math.floor(f * 3)) !== b) continue
            wxProj(splash[o], splash[o + 1], F.gz)
            const r = (splash[o + 3] ? 0.15 + 0.55 * f : 0.06 + 0.22 * f) * PK
            ctx.moveTo(PX + r, PY); ctx.ellipse(PX, PY, r, r * C.sel, 0, 0, TAU)
            shown++
            if (++n === WX_ARCS) { ctx.stroke(); ctx.beginPath(); n = 0 }
          }
          if (n) ctx.stroke()
        }
      }
      stats.splashes = shown
    }
    // How much of a cloud or fog bank shows near the rim of the weather (it fades out before it comes back in).
    function cloudRim(c) {
      const u = (c.x - geo.cx) * F.wx + (c.y - geo.cy) * F.wy, v = -(c.x - geo.cx) * F.wy + (c.y - geo.cy) * F.wx, lim = geo.RV * 1.25 + c.w / 2
      return clamp((lim - Math.abs(u)) / (c.w * 0.6), 0, 1) * clamp((lim - Math.abs(v)) / (c.w * 0.6), 0, 1)
    }
    /* The shadow of the home on the ground (made anew per half degree of the sun): every floor at or above the ground
       is a block from its floor to the next one (the top floor to its walls); its shadow is the outline of its rooms
       swept from where the sun throws its foot to where it throws its top. All parts turn the same way, so one fill
       covers them once. */
    function shadowGeo() {
      if (!moved(shadowAt, Math.round(F.sel * 2), Math.round(F.sx * 400), Math.round(F.sy * 400))) return
      const tan = Math.tan(Math.max(1, F.sel) * RAD), S0 = host.STOREY
      let most = 0
      shadowParts = geo.foot.map(f => {
        const zb = f.level * S0, zt = f.level * S0 + (f.level >= geo.top ? H : S0)
        most = Math.max(most, zt / tan)
        return { polys: f.polys, o0: zb / tan, o1: zt / tan }
      })
      const cap = most > WX_SHADOW_MAX ? WX_SHADOW_MAX / most : 1
      for (const p of shadowParts) { p.o0 *= cap; p.o1 *= cap }
    }
    // Add the shadow of the home to the path, its length scaled by f (the soft end under clouds).
    function shadowPath(f) {
      const vx = -F.sx, vy = -F.sy
      ctx.beginPath()
      for (const p of shadowParts) {
        const a0 = p.o0 * f, a1 = p.o1 * f, d = a1 - a0
        for (const poly of p.polys) {
          path(poly, F.gz, vx * a1, vy * a1)
          if (a0 > 0.01) path(poly, F.gz, vx * a0, vy * a0)
          for (let i = 0; i < poly.length; i++) {
            const P0 = poly[i], Q = poly[(i + 1) % poly.length], ex = Q[0] - P0[0], ey = Q[1] - P0[1]
            const turn = ex * vy * d - ey * vx * d >= 0
            const ax = P0[0] + vx * a0, ay = P0[1] + vy * a0, bx = Q[0] + vx * a0, by = Q[1] + vy * a0
            const cxq = Q[0] + vx * a1, cyq = Q[1] + vy * a1, dx = P0[0] + vx * a1, dy = P0[1] + vy * a1
            // (the four corners in the same turn as the outlines – no array per edge and frame)
            wxProj(ax, ay, F.gz); ctx.moveTo(PX, PY)
            if (turn) { wxProj(bx, by, F.gz); ctx.lineTo(PX, PY) } else { wxProj(dx, dy, F.gz); ctx.lineTo(PX, PY) }
            wxProj(cxq, cyq, F.gz); ctx.lineTo(PX, PY)
            if (turn) { wxProj(dx, dy, F.gz); ctx.lineTo(PX, PY) } else { wxProj(bx, by, F.gz); ctx.lineTo(PX, PY) }
            ctx.closePath()
          }
        }
      }
    }

    /* ----- the dot grid of the ground (since 0.43.0; wish of the operator: one sees which floor is the ground floor and
       that the cellar lies below the earth). Dots on a lattice of the plan at the ground level, projected like
       everything else, fading out before the ring of the day; the footprint of the home is left out. Where a floor
       below the ground shows (a cellar shown, or the floors pulled apart with a cellar), the ground plane lies over it:
       a faint veil in the colour of the background with the footprint cut out, the dots, and the outline of the
       footprint as a fine line – the cellar is seen down through the opening and dimmed beside it. Laid once per
       model; per frame only drawn (no animation, so nothing for reduced motion); the economical tier a coarser lattice. */
    // Lay the dots for a model: the lattice is fixed to the plan (it does not shift between floors), sorted by steps
    // of opacity; dots on or within 0.35 of the footprint are left out.
    function dotGeo(M) {
      if (M === dotM) return
      dotM = M
      const ft = footOf(M), R = M.ring, s = WX_DOT_STEP, bands = []
      for (let b = 0; b < WX_DOT_BANDS; b++) bands.push([])
      dotBase = ft.base.polys.filter(p => p.length > 2); dotBaseLv = ft.base.level
      dotBelow = ft.floors.some(f => f.level < 0)
      // how far (x, y) lies from the outline of a room of the footprint (0 inside)
      const near = (x, y) => {
        let best = 1e9
        for (const p of dotBase) {
          if (wxIn(p, x, y)) return 0
          for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
            const ax = p[j][0], ay = p[j][1], ex = p[i][0] - ax, ey = p[i][1] - ay, L2 = ex * ex + ey * ey
            const u = L2 ? clamp(((x - ax) * ex + (y - ay) * ey) / L2, 0, 1) : 0
            best = Math.min(best, Math.hypot(x - ax - ex * u, y - ay - ey * u))
          }
        }
        return best
      }
      const x0 = Math.ceil((M.cx - R) / s) * s, y0 = Math.ceil((M.cy - R) / s) * s
      for (let j = 0; y0 + j * s <= M.cy + R; j++) for (let i = 0; x0 + i * s <= M.cx + R; i++) {
        const x = x0 + i * s, y = y0 + j * s, d = Math.hypot(x - M.cx, y - M.cy) / R
        if (d >= WX_DOT_OUT) continue
        const u = clamp((d - WX_DOT_IN) / (WX_DOT_OUT - WX_DOT_IN), 0, 1), f = 1 - u * u * (3 - 2 * u)
        if (f < 0.1 || near(x, y) < 0.35) continue
        bands[Math.min(WX_DOT_BANDS - 1, Math.floor(f * WX_DOT_BANDS))].push(x, y)
      }
      dotXY = new Float32Array(bands.reduce((n, b) => n + b.length, 0))
      let at = 0
      bands.forEach((b, i) => { dotXY.set(b, at); at += b.length; dotEnd[i] = at })
      // the outer edges of the footprint: inside on one side only (rooms share their inner edges)
      const inside = (x, y) => dotBase.some(p => wxIn(p, x, y)), edge = []
      for (const p of dotBase) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const a = p[j], b = p[i], ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey)
        if (L < 0.05) continue
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = -ey / L * 0.2, ny = ex / L * 0.2
        if (inside(mx + nx, my + ny) !== inside(mx - nx, my - ny)) edge.push(a[0], a[1], b[0], b[1])
      }
      dotEdge = new Float32Array(edge)
    }
    // Is the ground of the weather drawn later in this frame, by `grid` over what lies below the ground?
    const groundLate = () => geo.fl < 0 || (dotBelow && C.boom > 0.01)
    // The colour of the dots (the token --text), kept while the token's numbers are the same array.
    function dotColour() {
      const c = host.rgbOf('text')
      if (c !== dotRGB) { dotRGB = c; dotCol = 'rgb(' + c.map(Math.round).join(',') + ')' }
      return dotCol
    }
    /* Draw the ground plane of stage 0 (the ground at or below the floor shown: after the floors below it, before the
       home) or of stage 1 (a floor below the ground shown: over its floors, before its walls, so walls, devices and
       lines stay clear): the veil over what lies below the ground, the ground of the weather where it waits for this
       (groundLate), the dots and the edge of the footprint. (Not `drawDots`: that name draws snow and hail.) */
    function drawPlane(stage) {
      const M = host.model()
      if (!M || !M.ring) return
      dotGeo(M)
      const fl = M.floor.level || 0
      if ((fl < 0 ? 1 : 0) !== stage) return
      C = host.camera()
      const unit = host.STOREY + host.SPREAD * C.boom, gz = -fl * unit, bz = (dotBaseLv - fl) * unit
      // how much lies below the ground plane in this picture: all of the floor shown in a cellar, apart the cellars
      const under = fl < 0 ? 1 : dotBelow ? C.boom : 0
      ctx.save()
      if (under > 0.01) {
        ctx.save()
        ctx.beginPath(); ctx.rect(-10, -10, C.W + 20, C.H + 20)
        for (const poly of dotBase) path(poly, bz, 0, 0)
        ctx.clip('evenodd')
        const R = M.ring
        plane(M.cx, M.cy, gz, 0)
        ctx.globalAlpha = WX_DOT_VEIL * under; ctx.fillStyle = grad('veil', host.rgbOf('bg'), R)
        ctx.fillRect(-R, -R, 2 * R, 2 * R)
        flat()
        ctx.restore()
      }
      if (F.on && F.out && geo && groundLate()) { ctx.save(); drawGround(); ctx.restore() }
      // the dots, a little stronger on snow and wet ground (they lie on it)
      const boost = F.on ? 1 + 0.6 * lying + 0.25 * wet : 1, col = dotColour()
      ctx.fillStyle = col
      let from = 0
      for (let b = 0; b < WX_DOT_BANDS; b++) {
        const to = dotEnd[b]
        if (to > from) {
          ctx.globalAlpha = Math.min(1, WX_DOT_ALPHA * (b + 1) / WX_DOT_BANDS * boost)
          // (in batches, as the other particles: a path of very many pieces is drawn in software in some browsers)
          let n = 0
          ctx.beginPath()
          for (let i = from; i < to; i += 2) {
            wxProj(dotXY[i], dotXY[i + 1], gz)
            if (PX < -4 || PY < -4 || PX > C.W + 4 || PY > C.H + 4) continue
            const r = clamp(0.05 * PK, 0.5, 1.3)
            ctx.rect(PX - r, PY - r, 2 * r, 2 * r)
            if (++n === WX_LINES) { ctx.fill(); ctx.beginPath(); n = 0 }
          }
          if (n) ctx.fill()
        }
        from = to
      }
      if (under > 0.01 && dotEdge.length) {
        ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = 0.3 * under
        ctx.beginPath()
        for (let i = 0, n = 0; i < dotEdge.length; i += 4) {
          wxProj(dotEdge[i], dotEdge[i + 1], bz); ctx.moveTo(PX, PY)
          wxProj(dotEdge[i + 2], dotEdge[i + 3], bz); ctx.lineTo(PX, PY)
          if (++n === WX_LINES) { ctx.stroke(); ctx.beginPath(); n = 0 }
        }
        ctx.stroke()
      }
      ctx.restore()
    }

    /* ----- the passes */
    // Precipitation streaks of one pass (0 = behind the home, 1 = in front), six kinds, in batches.
    function drawDrops(p) {
      if (!stats.drops) return
      const g = clamp(0.25 + 0.75 * F.rain, 0, 1) * (1 - 0.45 * F.dark) * F.k * (0.5 + 0.5 * F.thin) * (1 + 1.5 * flashNow)
      ctx.strokeStyle = col.rain
      for (let b = 0; b < 6; b++) {
        ctx.globalAlpha = Math.min(1, g * WX_DROP_ALPHA[b]); ctx.lineWidth = b >= 3 ? 1.2 : 0.8
        const want = p * 6 + b
        let n = 0
        ctx.beginPath()
        for (let i = 0; i < MX.drops; i++) {
          if (dropBk[i] !== want) continue
          const q = i * 4
          ctx.moveTo(dropScr[q], dropScr[q + 1]); ctx.lineTo(dropScr[q + 2], dropScr[q + 3])
          if (++n === WX_LINES) { ctx.stroke(); ctx.beginPath(); n = 0 }
        }
        if (n) ctx.stroke()
      }
    }
    // Round particles of one pass from their screen places (snow, hail): `kinds` kinds per pass with their opacities.
    function drawDots(scr, bk, count, p, kinds, alphas, color) {
      ctx.fillStyle = color
      for (let b = 0; b < kinds; b++) {
        const want = p * kinds + b
        ctx.globalAlpha = Math.min(1, alphas[b])
        let n = 0
        ctx.beginPath()
        for (let i = 0; i < count; i++) {
          if (bk[i] !== want) continue
          const q = i * 3
          ctx.moveTo(scr[q] + scr[q + 2], scr[q + 1]); ctx.arc(scr[q], scr[q + 1], scr[q + 2], 0, TAU)
          if (++n === WX_ARCS) { ctx.fill(); ctx.beginPath(); n = 0 }
        }
        if (n) ctx.fill()
      }
    }
    // The wind lines of one pass: tails that fade towards their end; drifting snow in snowfall; rain and fog dampen them.
    function drawWisps(p) {
      if (!stats.wisps) return
      const g = (F.snow > 0 ? 0.36 : 0.3) * (1 - 0.5 * F.rain) * (1 - 0.6 * F.fog) * (1 - 0.4 * F.dark) * F.k * F.thin
      ctx.strokeStyle = F.snow > 0 ? col.snow : col.light; ctx.lineWidth = 1
      for (let s = 1; s <= 3; s++) {
        const want = p * 4 + s
        ctx.globalAlpha = g * s / 3
        let n = 0
        ctx.beginPath()
        for (let i = 0; i < nWisps; i++) for (let j = 0; j < TR - 1; j++) {
          if (wispBk[i * TR + j] !== want) continue
          const q = (i * TR + j) * 2
          ctx.moveTo(wispScr[q], wispScr[q + 1]); ctx.lineTo(wispScr[q + 2], wispScr[q + 3])
          if (++n === WX_LINES) { ctx.stroke(); ctx.beginPath(); n = 0 }
        }
        if (n) ctx.stroke()
      }
    }
    // The leaves of one pass: small turning leaves in the colour of the leaves.
    function drawLeaves(p) {
      if (!stats.leaves) return
      ctx.fillStyle = col.leaf; ctx.globalAlpha = SK.LEAF_ALPHA * (1 - 0.5 * F.dark) * F.k * F.thin
      ctx.beginPath()
      for (let i = 0; i < nLeaves; i++) {
        if (leafBk[i] !== p) continue
        const q = i * 4, x = leafScr[q], y = leafScr[q + 1], s = leafScr[q + 2], c = Math.cos(leafScr[q + 3]) * s, n = Math.sin(leafScr[q + 3]) * s
        ctx.moveTo(x + c, y + n); ctx.lineTo(x - n * 0.45, y + c * 0.45); ctx.lineTo(x - c, y - n); ctx.lineTo(x + n * 0.45, y - c * 0.45); ctx.closePath()
      }
      ctx.fill()
    }
    // Sun and moon at their true bearing and elevation on a dome just beyond the ring of the day (pass p). The sun is a
    // disc with a glow, dimmed by clouds and the veil, and sinks below the ground; the moon shows its phase, lit from the
    // side of the sun.
    function drawSky(p) {
      if (!F.out) return
      const D = geo.RV + 2
      // where the sun stands (also below the ground: the moon turns its lit side to it)
      const ce = Math.cos(F.sel * RAD), se = Math.sin(F.sel * RAD)
      wxProj(geo.cx + F.sx * ce * D, geo.cy + F.sy * ce * D, F.gz + se * D)
      const sunX = PX, sunY = PY, sunK = PK, sunFront = PD > F.dHome ? 1 : 0
      if (F.sel > -2 && sunFront === p) {
        const vis = clamp((F.sel + 2) / 4, 0, 1) * (1 - F.veil) * (1 - 0.7 * F.cloud) * F.k
        if (vis > 0.01) {
          const r = clamp(2.4 * sunK, 12, 48), core = clamp(0.42 * sunK, 4, 11)
          ctx.globalAlpha = 0.35 * vis; ctx.drawImage(S.disc(sunTint), sunX - r, sunY - r, 2 * r, 2 * r)
          ctx.globalAlpha = 0.9 * vis * (1 - 0.5 * F.cloud); ctx.fillStyle = sunTint
          ctx.beginPath(); ctx.arc(sunX, sunY, core, 0, TAU); ctx.fill()
        }
      }
      if (F.mel <= -2 || F.dark < 0.3) return
      const me = Math.cos(F.mel * RAD), ms = Math.sin(F.mel * RAD)
      wxProj(geo.cx + F.mx * me * D, geo.cy + F.my * me * D, F.gz + ms * D)
      if ((PD > F.dHome ? 1 : 0) !== p) return
      const vis = clamp((F.mel + 2) / 4, 0, 1) * clamp((F.dark - 0.3) / 0.5, 0, 1) * (1 - F.veil) * (1 - 0.6 * F.cloud) * F.k
      if (vis < 0.01) return
      const r = clamp(0.32 * PK, 3.5, 9), x = PX, y = PY
      ctx.globalAlpha = 0.18 * vis * (0.3 + 0.7 * F.phase); ctx.drawImage(S.disc(col.moon), x - r * 4, y - r * 4, r * 8, r * 8)
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(sunY - y, sunX - x))
      ctx.fillStyle = col.moon
      ctx.globalAlpha = 0.12 * vis; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill()   // the dark part of the disc, faintly
      ctx.globalAlpha = 0.9 * vis; ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false)
      const crescent = F.phase < 0.5
      ctx.ellipse(0, 0, Math.max(0.01, r * Math.abs(1 - 2 * F.phase)), r, 0, Math.PI / 2, crescent ? -Math.PI / 2 : Math.PI * 1.5, crescent)
      ctx.fill(); ctx.restore()
    }
    // Sun rays of one pass: shafts that fall from the sun onto the ground beside the home, each living on its own – it
    // reaches out while it fades in and fades out again; they stand with reduced motion.
    function drawRays(p) {
      if (!F.out || F.up <= 0 || F.sel < 2 || F.dark >= 1) { stats.rays = 0; return }
      const ce = Math.cos(F.sel * RAD), se = Math.sin(F.sel * RAD), px = -F.sy, py = F.sx
      const strength = 0.24 * F.up * (1 - 0.5 * F.cloud) * F.clear * (1 - F.dark) * F.k * F.thin
      const imgs = images('beams', sunTint, 0, mkBeams)
      let n = p ? stats.rays : 0
      for (const r of rays) {
        if (!r.ok || r.a < 0.01) continue
        wxProj(r.x, r.y, F.gz)
        if ((PD > F.dHome ? 1 : 0) !== p) continue
        const env = REDUCED ? 0.7 : Math.pow(Math.sin(Math.PI * clamp(r.age / r.life, 0, 1)), 1.5)
        const a = strength * env * r.a
        if (a < 0.01) continue
        const tx = r.x + F.sx * ce * r.len, ty = r.y + F.sy * ce * r.len, tz = F.gz + se * r.len, hw = r.w / 2
        wxProj(tx - px * hw, ty - py * hw, tz); const ox = PX, oy = PY
        wxProj(r.x - px * hw, r.y - py * hw, F.gz); const ax = PX - ox, ay = PY - oy
        wxProj(tx + px * hw, ty + py * hw, tz)
        const d = C.dpr
        ctx.setTransform(d * ax / 384, d * ay / 384, d * (PX - ox) / 64, d * (PY - oy) / 64, d * ox, d * oy)
        ctx.globalAlpha = a; ctx.drawImage(imgs[r.shape], 0, 0)
        n++
      }
      flat()
      stats.rays = n
    }
    // Fog banks of one pass: soft banks lying on the ground with a standing puff, drifting with the wind.
    function drawBanks(p) {
      if (!banks.length || F.fog <= 0) { stats.banks = 0; return }
      const imgs = blobs('fog'), a0 = 0.16 * F.fog * F.k * (1 - 0.5 * C.boom) * (1 - 0.4 * F.dark)
      let n = p ? stats.banks : 0
      for (const b of banks) {
        const a = a0 * b.a * cloudRim(b)
        if (a < 0.01) continue
        const z = F.gz + 0.6
        wxProj(b.x, b.y, z)
        if ((PD > F.dHome ? 1 : 0) !== p) continue
        const r = 0.25 * b.w * PK, x = PX, y = PY
        ctx.globalAlpha = a; lay(imgs[b.img], b.x, b.y, z, b.w, b.w * 0.5, F.wa); flat()
        ctx.globalAlpha = a * 0.6; ctx.drawImage(imgs[1 - b.img], x - r, y - r * 0.7, 2 * r, 1.2 * r)
        n++
      }
      stats.banks = n
    }
    /* Haze by depth: what lies further back (higher up on the canvas) fades more in fog. Drawn twice: strong behind the
       home (`share` 1 – the ground and what is far), faint in front of it (the far walls of the home fade a little more
       than the near ones). */
    function drawHaze(share) {
      if (F.fog < 0.03) return
      if (C.H !== hazeH || col.fog !== hazeCol) {
        const c = rgb3.fog.map(Math.round).join(','), g = ctx.createLinearGradient(0, 0, 0, C.H)
        g.addColorStop(0, 'rgba(' + c + ',1)'); g.addColorStop(0.55, 'rgba(' + c + ',0.5)'); g.addColorStop(1, 'rgba(' + c + ',0.15)')
        hazeGrad = g; hazeH = C.H; hazeCol = col.fog
      }
      ctx.globalAlpha = F.fog * 0.3 * share * (1 - 0.5 * C.boom) * (1 - 0.5 * F.dark) * F.k
      ctx.fillStyle = hazeGrad; ctx.fillRect(0, 0, C.W, C.H)
    }
    // Where sun and moon fall through the windows of the floor shown (made anew per half degree): for every window the
    // patch on the floor reaches from where the light through the sill lands to where the light through the top of the
    // glass lands – never further than the next wall in its way.
    function windowGeo(M) {
      const mo = F.mel > 0
      if (!moved(winAt, Math.round(F.sel * 2), Math.round(F.sx * 400), Math.round(F.sy * 400),
        mo ? Math.round(F.mel * 2) : -1e3, mo ? Math.round(F.mx * 400) : 0, mo ? Math.round(F.my * 400) : 0)) return
      // how far light that enters at (x, y) travels in the direction (dx, dy) until a wall of the floor stops it
      const reach = (x, y, dx, dy, far) => {
        let best = far
        for (const w of M.pieces || []) {
          const ex = w.b[0] - w.a[0], ey = w.b[1] - w.a[1], den = dx * ey - dy * ex
          if (Math.abs(den) < 1e-9) continue
          const wx0 = w.a[0] - x, wy0 = w.a[1] - y, s = (wx0 * ey - wy0 * ex) / den, u = (wx0 * dy - wy0 * dx) / den
          if (s > 0.02 && s < best && u >= 0 && u <= 1) best = s
        }
        return best
      }
      // the patch of one light source at a window: null when it does not shine in
      const patch = (w, sx, sy, el) => {
        const ux = -sx, uy = -sy
        if (el < 2 || ux * w.nx + uy * w.ny < 0.08) return null
        const tan = Math.tan(el * RAD), near = WX_SILL / tan, far = WX_HEAD / tan
        let cap = SK.WINDOW_REACH
        for (const f of [0.1, 0.5, 0.9]) {
          const x = w.a[0] + (w.b[0] - w.a[0]) * f + w.nx * 0.05, y = w.a[1] + (w.b[1] - w.a[1]) * f + w.ny * 0.05
          cap = Math.min(cap, reach(x, y, ux, uy, cap))
        }
        return near < cap ? { ux, uy, near, far, cap } : null
      }
      for (const w of geo.windows) { w.sun = patch(w, F.sx, F.sy, F.sel); w.moon = mo ? patch(w, F.mx, F.my, F.mel) : null }
    }
    // Lay the image of a patch of light (weather_fx.js pane: the window at its top edge) onto the floor: across from a
    // to b, along the direction (ux, uy) from `near` to `far`.
    function pane(img, w, ux, uy, near, far, alpha) {
      if (alpha < 0.004 || far - near < 0.05) return
      const ox = w.a[0] + ux * near, oy = w.a[1] + uy * near
      wxProj(ox, oy, 0); const px = PX, py = PY
      wxProj(ox + w.b[0] - w.a[0], oy + w.b[1] - w.a[1], 0); const ax = PX - px, ay = PY - py
      wxProj(ox + ux * (far - near), oy + uy * (far - near), 0)
      const d = C.dpr
      ctx.setTransform(d * ax / S.PANE_W, d * ay / S.PANE_W, d * (PX - px) / S.PANE_H, d * (PY - py) / S.PANE_H, d * px, d * py)
      ctx.globalAlpha = Math.min(1, alpha); ctx.drawImage(img, 0, 0)
    }
    /* Light through the windows of the floor shown (not below the ground): by day the sky light of every window, the
       patch of the sun where it stands on the side of the window – close and short with a high sun, deep in the room
       with a low one, softer under clouds – with a faint shaft in the air, at night the same of the moon by its phase.
       A roller shutter shortens the patch from its far end (the top of the glass is covered first). */
    function drawWindows(fresh) {
      const M = host.model()
      stats.windows = 0
      if (!geo.windows.length || geo.fl < 0) return
      windowGeo(M)
      const fade = (1 - 0.6 * C.boom) * F.k * fresh, soft = Math.round(F.cloud * 2)
      const sky = F.out ? SK.GLOW_SKY * 0.6 * F.day * (1 - 0.5 * F.veil) * fade : 0
      const sun = SK.WINDOW_LIGHT * F.up * Math.pow(1 - F.cloud, 0.8) * F.clear * (1 - F.dark) * fade
      const moon = SK.WINDOW_LIGHT * SK.MOON_LIGHT * F.moonlit * fade
      const skyImg = images('pane-sky', raw.light, 2, mkPane), sunImg = images('pane-sun', sunTint, soft, mkPane)
      const moonImg = images('pane-moon', raw.moon, soft, mkPane)
      for (const w of geo.windows) {
        let shut = 0
        for (const id of w.ids) { const d = M.rowById[id]; if (d && d.kind === 'cover' && d.online && d.position != null) shut = Math.max(shut, +d.position || 0) }
        const open = clamp(1 - shut / 100, 0, 1)
        if (open <= 0) continue
        if (sky > 0.004) pane(skyImg, w, w.nx, w.ny, 0, 1.4, sky * open)
        windowPatch(w, w.sun, sun, sunImg, sunTint, open)
        windowPatch(w, w.moon, moon, moonImg, col.moon, open)
      }
      flat()
    }
    // The patch of sun or moon `g` at the window w with the opacity a – and on the full tier the shaft above it: two
    // faint sheets from the glass down to the ends of the patch.
    function windowPatch(w, g, a, img, fill, open) {
      if (!g || a < 0.004) return
      const head = WX_SILL + (WX_HEAD - WX_SILL) * open, far = Math.min(g.cap, g.far * head / WX_HEAD)
      pane(img, w, g.ux, g.uy, g.near, far, a)
      stats.windows++
      if (LOW) return
      flat()
      ctx.fillStyle = fill; ctx.globalAlpha = a * 0.12
      ctx.beginPath()
      sheet(w, g, head, far); sheet(w, g, WX_SILL, g.near)
      ctx.fill()
    }
    // Add one sheet of a shaft to the path: from the glass at the height z down to the floor `reach` into the room.
    function sheet(w, g, z, reach) {
      const A = w.a, B = w.b
      wxProj(A[0], A[1], z); ctx.moveTo(PX, PY)
      wxProj(B[0], B[1], z); ctx.lineTo(PX, PY)
      wxProj(B[0] + g.ux * reach, B[1] + g.uy * reach, 0); ctx.lineTo(PX, PY)
      wxProj(A[0] + g.ux * reach, A[1] + g.uy * reach, 0); ctx.lineTo(PX, PY)
      ctx.closePath()
    }
    // Clouds as soft volumes above the highest roof: a flat body and a standing puff, bright by day, a faint veil at
    // night, with a dark core when rain or a thunderstorm comes from them; lightning lights them up.
    function drawClouds() {
      if (!clouds.length) { stats.clouds = 0; return }
      const heavy = F.thunder || F.rain > 0.4 ? 0.2 * F.cloud : 0
      let n = 0
      for (const c of clouds) {
        const a = F.k * c.a * cloudRim(c)
        if (a < 0.01) continue
        wxProj(c.x, c.y, F.cz + 0.8)
        const r = 0.3 * c.w * PK, x = PX, y = PY
        puff(blobs('cloud'), heavy * a, c, x, y, r)
        puff(blobs('light'), 0.06 * F.cloud * (1 - F.dark) * a, c, x, y, r)
        puff(blobs('fog'), 0.04 * F.cloud * F.dark * a, c, x, y, r)
        puff(blobs('flash'), 0.3 * flashNow * a, c, x, y, r)
        n++
      }
      stats.clouds = n
    }
    // One layer of a cloud: its flat body lying in the sky and a standing puff at (x, y) of the radius r on the canvas.
    function puff(imgs, a, c, x, y, r) {
      if (a < 0.004) return
      ctx.globalAlpha = a
      lay(imgs[c.img], c.x, c.y, F.cz, c.w, c.w * 0.58, F.wa); flat()
      ctx.drawImage(imgs[1 - c.img], x - r, y - r * 0.6, 2 * r, 1.2 * r)
    }
    // Heat: lines of hot air that rise from the walls in the sun, wave gently and fade.
    function drawHeat() {
      if (!shimmers.length || !sunny.length || F.heat <= 0) return
      ctx.strokeStyle = col.light; ctx.lineWidth = 1
      ctx.beginPath()
      let a = 0
      for (const s of shimmers) {
        const w = s.pi >= 0 ? geo.pieces[s.pi] : null
        if (!w || s.a < 0.01) continue
        const env = Math.sin(Math.PI * clamp(s.age / s.life, 0, 1)), dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy) || 1
        const bx = w.a[0] + dx * s.f + w.nx * 0.15, by = w.a[1] + dy * s.f + w.ny * 0.15, rise = s.age * 0.7
        // from the top of the walls when nothing stands above them, else from the hot ground before them
        const z0 = geo.topFloor ? H + 0.15 : F.gz + 0.15
        for (let i = 0; i < 6; i++) {
          const wig = 0.12 * Math.sin(t * 3.1 + i * 1.2 + s.ph)
          wxProj(bx + dx / L * wig + w.nx * i * 0.05, by + dy / L * wig + w.ny * i * 0.05, z0 + rise + i * 0.32)
          if (i) ctx.lineTo(PX, PY); else ctx.moveTo(PX, PY)
        }
        a = Math.max(a, env * s.a)
      }
      ctx.globalAlpha = 0.14 * F.heat * F.k * a * F.thin
      ctx.stroke()
    }
    // Snow lying on the walls of the top floor.
    function drawCaps() {
      const M = host.model()
      if (lying < 0.02 || !geo.topFloor || !M.walls.length) return
      ctx.strokeStyle = col.snow; ctx.lineWidth = 2; ctx.globalAlpha = 0.5 * lying * F.k * (1 - 0.3 * F.dark)
      ctx.beginPath()
      for (const w of M.walls) for (let i = 0; i < w.pts.length; i++) { wxProj(w.pts[i][0], w.pts[i][1], H); if (i) ctx.lineTo(PX, PY); else ctx.moveTo(PX, PY) }
      ctx.stroke()
    }
    // The thunderstorm: the bolt with its glow and where it strikes, and the flash over the whole scene.
    function drawFlash() {
      stats.flash = flashNow > 0 ? 1 : 0
      if (flashNow <= 0) return
      if (flash && flash.bolt) {
        ctx.strokeStyle = col.flash; ctx.lineJoin = 'round'; ctx.lineCap = 'round'
        // a wide faint glow, then the bright core
        for (let k = 0; k < 2; k++) {
          ctx.lineWidth = k ? 1.4 : 5; ctx.globalAlpha = flashNow * (k ? 0.7 : 0.12) * F.k
          ctx.beginPath(); boltPath(bolt, 13); boltPath(branch, 6)
          ctx.stroke()
        }
        wxProj(bolt[36], bolt[37], F.gz)
        const r = 2.5 * PK
        ctx.globalAlpha = 0.4 * flashNow * F.k; ctx.drawImage(S.disc(col.flash), PX - r, PY - r * C.sel, 2 * r, 2 * r * C.sel)
      }
      ctx.globalAlpha = flashNow * (0.1 + 0.08 * F.dark) * F.k; ctx.fillStyle = col.flash
      ctx.fillRect(0, 0, C.W, C.H)
    }
    // Add a jagged line of n points in space (x, y, z one after the other) to the path.
    function boltPath(pts, n) {
      for (let i = 0; i < n; i++) {
        wxProj(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2])
        if (i) ctx.lineTo(PX, PY); else ctx.moveTo(PX, PY)
      }
    }
    // Which outer walls stand in the sun right now (heat rises from them).
    function sunnyWalls() {
      sunny = []
      if (F.heat <= 0 || F.up <= 0) return
      geo.pieces.forEach((w, i) => { if (w.nx * F.sx + w.ny * F.sy > 0.3) sunny.push(i) })
    }

    let spent = 0
    // Snow and hail of one pass, each in its kinds of opacity (the arrays are kept, only their numbers change).
    function drawFalling(p) {
      const dim = F.k * (0.5 + 0.5 * F.thin) * (1 - 0.3 * F.dark), gs = (0.35 + 0.65 * F.snow) * dim
      if (stats.hail) { hailA[0] = 0.4 * dim; hailA[1] = 0.8 * dim; drawDots(hailScr, hailBk, MX.hail, p, 2, hailA, col.snow) }
      if (stats.flakes) { flakeA[0] = 0.3 * gs; flakeA[1] = 0.55 * gs; flakeA[2] = 0.85 * gs; drawDots(flakeScr, flakeBk, MX.flakes, p, 3, flakeA, col.snow) }
    }
    return {
      // Whether the weather draws in this frame (else the view keeps its simple hint of the wind).
      active() { return F.on && F.out },
      // A preview was chosen or taken back since the last frame – with reduced motion the view draws only on a change.
      stale() {
        const pv = HO.state && HO.state.fxPreview, tm = HO.state && HO.state.fxTime
        if (pv === staleSig[0] && tm === staleSig[1]) return false
        staleSig[0] = pv; staleSig[1] = tm
        return true
      },
      // The first part of a frame, before the ring of the day: take over weather, sky and model, move, project, and
      // draw the ground. A floor below the ground shows the weather above it at a quarter (WX_CELLAR, faded over
      // --t-value; at once with reduced motion); its ground is drawn by `grid` over that floor.
      ground(now) {
        const M = host.model()
        if (!M || !S || !SK) { F.on = false; return }
        const began = performance.now()
        C = host.camera()
        wxSky(now)
        fx = wxWeather()
        if (!fx) { F.on = false; return }   // (without weather the model is not even read – that costs nothing)
        if (M !== geoM) { geoM = M; wxGeometry(M) }
        const dt = REDUCED || !lastT ? 0 : clamp((now - lastT) / 1000, 0, 0.1)
        lastT = now; t = now / 1000
        wxColours(now)
        const goal = geo.fl < 0 ? WX_CELLAR : 1, stepDim = dt * 1000 / fadeMs * (1 - WX_CELLAR)
        dim = !dt ? goal : dim < goal ? Math.min(goal, dim + stepDim) : Math.max(goal, dim - stepDim)
        wxValues()
        wxSeed()
        if (moved(sunnyAt, Math.round(F.sel * 2), Math.round(F.sx * 100), F.heat)) {
          sunnyWalls()
          for (const s of shimmers) if (s.pi < 0 || sunny.indexOf(s.pi) < 0) shimmerBorn(s, true)
        }
        wxMove(dt, now)
        wxProject()
        dotGeo(M)
        ctx.save()
        if (F.out && !groundLate()) drawGround()
        ctx.restore()
        spent = performance.now() - began
      },
      // The ground plane with its dot grid (since 0.43.0, with or without weather): stage 0 after the floors below the
      // one shown, stage 1 over the floors of a floor below the ground (see drawPlane).
      grid(stage) {
        const began = performance.now()
        drawPlane(stage)
        spent += performance.now() - began
      },
      // The pass behind the home: sun or moon behind it, rays, fog, precipitation, wind and leaves behind it, the haze.
      back() {
        if (!F.on) return
        const began = performance.now()
        ctx.save()
        drawSky(0); drawRays(0); drawBanks(0); drawDrops(0); drawFalling(0)
        drawWisps(0); drawLeaves(0); drawHaze(1)
        ctx.restore()
        spent += performance.now() - began
      },
      // Sun, moon and sky light through the windows onto the floor shown – after its floors are drawn and before its
      // walls; `fresh` = how far a floor just opened has faded in (0…1).
      inside(fresh) {
        if (!F.on) return
        const began = performance.now()
        ctx.save()
        drawWindows(fresh)
        ctx.restore()
        spent += performance.now() - began
      },
      // The pass in front of the home and above it: precipitation, wind and leaves in front, rays and fog in front, heat,
      // snow on the walls, the clouds, sun or moon in front, lightning and the near haze.
      front() {
        if (!F.on) return
        const began = performance.now()
        ctx.save()
        drawDrops(1); drawFalling(1)
        drawWisps(1); drawLeaves(1); drawRays(1); drawBanks(1); drawHeat(); drawCaps(); drawClouds(); drawSky(1); drawFlash()
        drawHaze(0.35)
        ctx.restore()
        spent += performance.now() - began
        stats.ms = Math.round((stats.ms * 0.9 + spent * 0.1) * 100) / 100
      },
      // Forget the model and the images of this view (the shared ones stay for the floor plan).
      destroy() {
        geo = geoM = null
        fld = null; dotM = dotXY = dotEdge = null
        if (fldCv) { fldCv.width = 0; fldCv.height = 0; fldCv = null }
        for (const k of Object.keys(memo)) delete memo[k]
        for (const k of Object.keys(blobSet)) delete blobSet[k]
      }
    }
  }

  HO.spatialWeather = { mount: wxMount, stats }
})(window.HO)
