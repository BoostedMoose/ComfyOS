/* ComfyOS – view "Spatial" of the home page (since 0.40, Pro): the home as a scene in space. The walls of the floor
   plan stand up as thin lines that fade towards the top, lamps throw their light as in the floor plan (walls throw
   shadows, doors let it through), every room carries its temperature as a column, the hubs stand where they are placed
   and the data lines run to them like the traces of a circuit board: one line per hub and kind of device, all on one
   grid (level, upright, at 45°), through the doors from room to room, side by side in bands, every turn rounded, and
   from every hub a trunk leads to ComfyOS. What happens travels as a dot along these lines – a report of a device up to its hub and on to ComfyOS, a command the other way.

   Drawn on one canvas with a projection of its own (no WebGL, no library): the scene is redrawn every frame while the
   page is visible, text and controls are HTML above it. Economical devices (HO.perf.low) get half the frames, plain
   walls and the light on the floor alone; with "reduce motion" the scene stands still and is only redrawn when something changes. */
(function (HO) {
  'use strict'
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  // Safari and every browser on an iPhone or iPad (all WebKit): fades are canvas gradients there, as up to 0.44 – the
  // small images of 0.45 (fadeCanvas, made for Firefox) came out as solid white areas on an iPhone (since 0.47). What
  // still is an image is drawn as one there, never as a pattern (`stamp`, since 0.48.0).
  const SAT_APART = 46        // pixels two satellites keep between their middles (a tap target and a little air)
  const WEBKIT = /AppleWebKit\//.test(navigator.userAgent || '') && !/Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent || '')
  const TAU = Math.PI * 2
  const H = 3            // height of a wall in grid cells
  const ZF = 0.06        // height of the data lines: they lie on the floor
  const STOREY = 6.4     // distance between two floors
  const SPREAD = 7.6     // how much further apart they stand while the floors are pulled apart
  const FLAT = 0.5       // the angle the eye looks down at while the floors are apart: flatter, so they cover each other less
  const DIST = 110       // distance of the eye (perspective)
  const PITCH = 0.07     // distance between two data lines that run side by side (0.13 up to 0.41.0: bands took much room)
  const RIM = 0.58       // where a data line ends at a hub: at its rim
  const WALL = 1e4       // what it costs a data line to cross a wall: more than any way through doors – a wall is
                         // crossed only where no door leads at all (a room without one)
  const TURN = 0.75      // radius of a turn of a data line
  // how high a device sits above the floor, by its kind
  // kinds that hang from the ceiling: their data line climbs the nearest wall and crosses the ceiling
  const CEILING = { light: 1, smoke: 1 }
  const EVENTFUL = { contact: 1, motion: 1, smoke: 1, button: 1, presence: 1 }   // kinds whose report is an event (a comet)
  // (the standard of one without a height of its own)
  const HEIGHT = { light: 2.5, thermostat: 0.7, contact: 1.6, motion: 2.2, smoke: H, media: 1, cover: 2, switch: 0.5, sensor: 1.4, button: 1.2, presence: 1.2, computer: 0.9 }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const mix = (a, b, t) => a + (b - a) * t
  // distance of two points with any number of coordinates
  const span = (a, b) => Math.hypot.apply(null, a.map((v, i) => v - b[i]))

  /* ---------- Colours: the tokens of the stylesheet, read for the canvas (the accent may change while the page is open) */
  let tones = {}, tonesAt = 0
  // Hue (degrees), saturation and lightness (per cent) as [r, g, b].
  function hslRGB(h, s, l) {
    s /= 100; l /= 100
    const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }
    return [f(0), f(8), f(4)]
  }
  // A token of :root as [r, g, b] – from "#rrggbb", "rgb(…)" or "hsl(…)" (an own accent colour is stored as hsl; up
  // to 0.40.2 its three numbers were read as red, green, blue – a teal accent drew orange lines); an unknown one is white.
  function rgbOf(name) {
    if (tones[name]) return tones[name]
    const v = getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim()
    let c = [255, 255, 255]
    if (v.charAt(0) === '#' && v.length >= 7) c = [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16))
    else { const m = v.match(/[\d.]+/g); if (m && m.length >= 3) c = v.slice(0, 3) === 'hsl' ? hslRGB(+m[0], +m[1], +m[2]) : m.slice(0, 3).map(Number) }
    tones[name] = c
    return c
  }
  const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.round(a * 1000) / 1000})`
  const ink = (name, a) => rgba(rgbOf(name), a)

  /* ---------- Geometry */
  // Is the point inside the polygon (ray casting)?
  function inPoly(poly, p) {
    let hit = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j]
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit
    }
    return hit
  }
  // Does a point lie in a room {poly, holes} – and not in one that lies inside it?
  const inRoom = (f, p) => inPoly(f.poly, p) && !f.holes.some(h => inPoly(h, p))
  // A path without points that lie on each other.
  function tidy(pts) {
    const out = []
    for (const p of pts) if (!out.length || span(out[out.length - 1], p) > 0.05) out.push(p)
    return out
  }
  // Round every corner of a path of straight pieces (on the floor or in space): the corner becomes a short curve of
  // radius `r` (less where the pieces are short). Data lines never turn with a hard edge.
  function roundPath(raw, r) {
    const pts = tidy(raw)
    if (pts.length < 3) return pts
    const out = [pts[0]]
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1], la = span(a, b), lc = span(b, c), rr = Math.min(r, la / 2, lc / 2)
      const p1 = b.map((v, k) => v + (a[k] - v) / la * rr), p2 = b.map((v, k) => v + (c[k] - v) / lc * rr)
      for (let k = 0; k <= 6; k++) {
        const t = k / 6, u = 1 - t
        out.push(b.map((v, m) => u * u * p1[m] + 2 * u * t * v + t * t * p2[m]))
      }
    }
    out.push(pts[pts.length - 1])
    return out
  }
  // Where the pieces a–b and c–d cross, or null (parallel pieces never cross).
  function crossing(a, b, c, d) {
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx
    if (Math.abs(den) < 1e-9) return null
    const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + rx * t, a[1] + ry * t] : null
  }
  // The point of the segment g = [ax, ay, bx, by] that lies nearest to p.
  function segPoint(p, g) {
    const ex = g[2] - g[0], ey = g[3] - g[1], l2 = ex * ex + ey * ey || 1
    const t = clamp(((p[0] - g[0]) * ex + (p[1] - g[1]) * ey) / l2, 0, 1)
    return [g[0] + ex * t, g[1] + ey * t]
  }
  // Two points joined along the directions of the grid: a piece at 45° and a straight one – both orders.
  function doglegs(a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.min(Math.abs(dx), Math.abs(dy)), sx = Math.sign(dx), sy = Math.sign(dy)
    return [[a, [a[0] + sx * k, a[1] + sy * k], b], [a, [b[0] - sx * k, b[1] - sy * k], b]]
  }
  // The direction of the grid (0…7, see DX/DY) that leads from a towards b.
  const dirTo = (a, b) => (Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4)) + 8) % 8
  /* The path of one data line from the pieces of its way: every piece {a, b, o} runs from a to b, moved sideways by
     `o` (its place in the band of lines that share the piece; to the side N = direction + 90°). Where the way turns,
     the line turns where the two moved pieces meet; where it runs straight on but its place in the band changes, it
     steps over at 45° shortly before the joint – as a trace on a circuit board does. From the way of a device to the
     grid (its lead, marked `fan`; since 0.43.0) it runs straight on to its place instead: a step there, right at the
     device, made an S of every line that starts in line with its band. */
  function lanePath(segs) {
    const rows = segs.map(s => {
      const l = dist(s.a, s.b) || 1, t = [(s.b[0] - s.a[0]) / l, (s.b[1] - s.a[1]) / l], n = [-t[1], t[0]]
      return { t, n, l, lead: !!s.fan, a: [s.a[0] + n[0] * s.o, s.a[1] + n[1] * s.o], b: [s.b[0] + n[0] * s.o, s.b[1] + n[1] * s.o] }
    })
    if (!rows.length) return []
    const pts = [rows[0].a]
    for (let i = 1; i < rows.length; i++) {
      const p = rows[i - 1], q = rows[i], cross = p.t[0] * q.t[1] - p.t[1] * q.t[0]
      if (Math.abs(cross) > 1e-6) {
        const s = ((q.a[0] - p.a[0]) * q.t[1] - (q.a[1] - p.a[1]) * q.t[0]) / cross
        pts.push([p.a[0] + p.t[0] * s, p.a[1] + p.t[1] * s])
        continue
      }
      const step = Math.abs((q.a[0] - p.b[0]) * p.n[0] + (q.a[1] - p.b[1]) * p.n[1])
      if (step < 1e-6) continue
      const back = Math.min(step + 0.1, p.l * 0.9), keep = Math.min(0.1, back / 2)
      if (!p.lead) pts.push([p.b[0] - p.t[0] * back, p.b[1] - p.t[1] * back])
      pts.push([q.a[0] - q.t[0] * keep, q.a[1] - q.t[1] * keep])
    }
    pts.push(rows[rows.length - 1].b)
    return pts
  }
  // The point on the outline of a room that lies nearest to a point – there the line of a ceiling device climbs.
  function wallPoint(poly, p) {
    let best = null, least = 1e9
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j], b = poly[i], l2 = (b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]) || 1
      const t = clamp(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2, 0, 1)
      const q = [mix(a[0], b[0], t), mix(a[1], b[1], t)], d = dist(p, q)
      if (d < least) { least = d; best = q }
    }
    return best
  }
  const lift = (pts, z) => pts.map(p => [p[0], p[1], z])
  // A path in space with the length up to each of its points (for what travels along it).
  function measured(pts) {
    const at = [0]
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]))
    return { pts, at, len: at[at.length - 1] || 0.001 }
  }
  // The point at the share `f` (0…1) of a measured path.
  function along(path, f) {
    const want = clamp(f, 0, 1) * path.len
    let i = 1
    while (i < path.at.length - 1 && path.at[i] < want) i++
    const a = path.pts[i - 1], b = path.pts[i], span = path.at[i] - path.at[i - 1] || 1, t = (want - path.at[i - 1]) / span
    return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
  }
  // Hours of sunrise and sunset today at the place of the home (null in polar day or night, or without a place).
  function sunHours(geo) {
    if (!HO.sunPos || !geo || geo.length < 2) return null
    const day = new Date(); day.setHours(0, 0, 0, 0)
    let rise = null, set = null, up = HO.sunPos(day, geo[0], geo[1]).el > 0
    for (let m = 10; m <= 1440; m += 10) {
      const now = HO.sunPos(new Date(day.getTime() + m * 60000), geo[0], geo[1]).el > 0
      if (now && !up && rise == null) rise = m / 60
      if (!now && up) set = m / 60
      up = now
    }
    return rise != null && set != null && set > rise ? { rise, set } : null
  }

  /* ---------- Lamps as what they are (since 0.42.0, package "lights"). The plan symbol of a lamp says its form – a
     pendant (no symbol, or one that is no lamp), a ceiling light, a floor lamp, a light bar, a rail of spots – and the
     scene draws that fixture and sheds its light by it: a bar along its whole length (an elongated pool), every spot
     a pool of its own under a cone. Its height above the floor is the stored `height` of its place in the plan
     (metres, set in the mode "Höhen einstellen") or the standard of its form. */
  const LG_ROOM_M = 2.4       // the height of a room in metres that the walls of the scene (H) stand for
  const LG_MIN_M = 0.1        // the lowest a lamp may sit above its floor, in metres
  const LG_CELLS = 2          // grid cells a plan symbol of size 1 covers along its height (floorplan.js SYMBOL_CELLS)
  const LG_STD = 2            // height of a lamp without a fixture of the library, in metres (2.5 of 3 in the scene)
  const LG_ROW = 0.8          // outlets further apart than this (cells) each throw their own light
  // from this height up a lamp hangs from the ceiling – on a cord, its data line over the ceiling and down a wall;
  // below it, it stands on the floor or on furniture (a table lamp, a strip) and its line comes up from the floor
  // (since 0.43.0). A pendant over a dining table (about 1.6 m) still hangs; a floor lamp has a symbol of its own and
  // always stands.
  const LG_HANG_M = 1.5
  const UPRIGHT = 0.12        // a light bar higher than this (cells) stands or hangs upright (its profile alone: 0.06)
  const LG_THICK = 0.06       // how far the upper side of a flat light bar lies above its lower one (its profile, in cells)
  const LG_HALO_W = 0.9       // how far the halo of a line of light reaches beyond its body, in cells (weather_fx LAMP_HALO_W)
  // pixels per cell of the baked light of a line of light (lgPool): its fade is soft, and its hard edges come from the
  // outlines it is laid into, so few are enough
  const LG_RES = 6
  // Metres above the floor in units of the scene.
  const lgUnits = metres => metres / LG_ROOM_M * H
  // The outline of a slot – the line from a to b, r thick to each side, with round ends – as points of the plan.
  function lgSlot(a, b, r) {
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]), out = []
    for (let i = 0; i <= 8; i++) { const u = t - Math.PI / 2 + Math.PI * i / 8; out.push([b[0] + Math.cos(u) * r, b[1] + Math.sin(u) * r]) }
    for (let i = 0; i <= 8; i++) { const u = t + Math.PI / 2 + Math.PI * i / 8; out.push([a[0] + Math.cos(u) * r, a[1] + Math.sin(u) * r]) }
    return out
  }
  // A plan symbol laid out where it stands: `at` = a point of its drawing (units, centre 24/24) in the plan, `m` = cells
  // per unit, ax/ay = its stretch (floorplan.js symbolBox), hw/hh = half its width and height.
  function lgLay(e, sym, x, y) {
    const s = sym ? HO.planSymbolScale(e.furniture, e) : { size: 1, stretch: 1 }, k = LG_CELLS * s.size / 48, kx = k * s.stretch, m = Math.min(k, kx)
    const turn = (+e.rot || 0) * Math.PI / 180, c = Math.cos(turn), n = Math.sin(turn)
    return { m, turn, ax: kx / m, ay: k / m, hw: sym ? sym.w * kx / 2 : 0, hh: sym ? sym.h * k / 2 : 0,
      at: (u, v) => [x + ((u - 24) * c - (v - 24) * n) * m, y + ((u - 24) * n + (v - 24) * c) * m] }
  }
  /* The fixture of a lamp from its place in the plan (`q`: furniture, size, rot, stretch, height, tall, ups) at (x, y), laid out by
     the library (HO.spatialThings.place; `kind` = that of an Objekt without a symbol, `lift` = the height of the furniture
     a table lamp stands on): `form` (the library's `lamp`: ceiling, floor, bar, spots, bulb), `body` = it placed, null for
     a plain pendant, `bulbs` = its outlets {p, z, r, j}, its height `z`
     (scene units) and `metres` (`std` = the standard of its form, `custom` = a height of its own is stored), `src` =
     where its light comes from, `lights` = the places it is cast from ({p, j, t}: the point, its number, its share along
     the lamp), `heads` = outlets far enough apart to throw a light each, the ends `a`/`b` of a line of light and the foot
     `base` of a floor lamp; `pool` = the size of its pool of light against a pendant at the standard height (lower hangs
     tighter); `rise` = how high a light bar set upright is (0 = it lies flat), `mid` = the middle of its light, `most`/`least` =
     the metres its height can be set to: its top at the ceiling, the lowest place; `key` changes only when a place does. */
  function lgFixture(q, x, y, lift, kind) {
    const e = q || {}, sym = (e.furniture && HO.planSymbols && HO.planSymbols[e.furniture]) || null, L = lgLay(e, sym, x, y), up = lift || 0, T = HO.spatialThings
    const body = T && (sym ? sym.lamp : kind) ? T.place(sym ? e.furniture : null, kind, Object.assign({}, e, { x, y }), up) : null, outs = (body && body.lights) || [], slot = outs.find(o => o.slot)
    // a lamp drawn with a symbol that is no lamp – a strip drawn as a long "Soundbar" – is a line of light over its box
    // when that symbol is long, as the floor plan casts it; else a pendant above it
    const long = !!sym && !outs.length && Math.abs(L.hw - L.hh) >= 0.15, form = long || slot ? 'bar' : (sym && sym.lamp) || 'bulb'
    const lz = outs.length ? body.ref || outs[0].z : 0, std = lz ? Math.round(lz * LG_ROOM_M / H * 100) / 100 : LG_STD
    const stored = e.height != null && e.height !== '' && isFinite(+e.height) ? +e.height : null
    const most = body ? Math.min(LG_ROOM_M, LG_ROOM_M - (body.top - lz) / UNIT) : LG_ROOM_M, least = slot || (e.ups === '1' && form === 'spots') ? 0 : LG_MIN_M
    const metres = clamp(stored == null ? std : stored, least, most), z = stored == null && lz ? lz : lgUnits(metres)
    const rise = slot && slot.rise > UPRIGHT ? slot.rise : 0, mid = z + rise / 2
    const f = { form, std, metres, most, least, rise, mid, custom: stored != null, z, src: [x, y], r: 0.24, lights: [], pool: 0.5 + 0.6 * mid / H, solid: null, bulbs: [], heads: null, base: null }
    // it hangs from the ceiling from LG_HANG_M up; what stands on a foot of its own never does
    // (a bar set upright hangs when it is nearer to the ceiling than to the floor)
    f.hang = form !== 'floor' && (rise ? metres > most - metres : metres > LG_HANG_M - 0.005)
    if (body) {
      // hung lower or higher the whole fixture moves – its cord still ends at the ceiling –, a floor lamp grows
      T.setHeight(body, z)
      f.solid = body; f.corded = body.prims.some(p => p.cord)
      f.bulbs = outs.filter(o => !o.slot).map((o, j) => ({ p: [o.x, o.y], z: o.z, r: o.r, j }))
    }
    if (!f.bulbs.length && form !== 'bar') f.bulbs = [{ p: [x, y], z, r: f.r, j: 0 }]
    if (f.bulbs.length) {
      const n = f.bulbs.length, first = f.bulbs[0].p, last = f.bulbs[n - 1].p
      f.src = [0, 1].map(i => f.bulbs.reduce((sum, b) => sum + b.p[i], 0) / n)
      if (outs.length) f.r = f.bulbs[0].r
      if (n > 1 && (form === 'spots' || dist(first, last) > LG_ROW)) f.heads = f.bulbs.map(b => b.p)
      if (form === 'spots') f.pool = 0.2 + 0.28 * z / H
      if (form === 'floor') { const foot = body && body.prims.find(p => p.poly); f.base = foot ? [0, 1].map(i => foot.poly.reduce((sum, p) => sum + p[i], 0) / foot.poly.length) : f.src }
    }
    /* A line of light (a bar, a ceiling light drawn long): `core` long to each side of its middle along `turn`, `seed`
       thick – as the floor plan casts it –, its outline `body`, the outline of its halo `halo` and its inner glow `glow`,
       `side` = the two points across its middle (how thick it looks on the canvas), `ang`/`half` = the way its colours
       run. Every other lamp shines from points (`seed` 0). */
    f.seed = 0; f.core = 0; f.turn = L.turn
    if (slot) { f.a = slot.a; f.b = slot.b; f.r = slot.r }
    else if (long) {
      const t = L.turn + (L.hh > L.hw ? Math.PI / 2 : 0), l = Math.abs(L.hw - L.hh)
      f.r = Math.min(L.hw, L.hh); f.a = [x - Math.cos(t) * l, y - Math.sin(t) * l]; f.b = [x + Math.cos(t) * l, y + Math.sin(t) * l]
    }
    if (f.a) {
      const t = f.turn = Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]), half = dist(f.a, f.b) / 2, n = clamp(Math.round(half * 4) + 1, 3, 7)
      f.src = [(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2]; f.seed = f.r; f.core = half < 0.15 ? 0 : half; f.ang = t; f.half = half + f.r
      f.body = lgSlot(f.a, f.b, f.r); f.halo = lgSlot(f.a, f.b, f.r + LG_HALO_W); f.glow = lgSlot(f.a, f.b, f.r + LG_HALO_W / 2)
      f.side = [1, -1].map(w => [f.src[0] - Math.sin(t) * f.r * w, f.src[1] + Math.cos(t) * f.r * w])
      for (let i = 0; i < n; i++) { const w = i / (n - 1); f.lights.push({ p: [mix(f.a[0], f.b[0], w), mix(f.a[1], f.b[1], w)], j: i, t: w }) }
    } else if (f.heads) f.heads.forEach((p, i) => f.lights.push({ p, j: i, t: i / (f.heads.length - 1) }))
    // a lamp with one point of light: the middle and a ring of four around it (a shadow gets a soft edge)
    else [[0, 0], [0.16, 0.16], [-0.16, 0.16], [-0.16, -0.16], [0.16, -0.16]].forEach((o, i) => f.lights.push({ p: [f.src[0] + o[0], f.src[1] + o[1]], j: i, t: 0.5 }))
    f.row = !!f.a || !!f.heads      // light from more than one place
    f.key = form + '|' + f.lights.map(l => l.p[0].toFixed(2) + ',' + l.p[1].toFixed(2)).join(';')
    return f
  }
  // Give the node of a lamp its fixture and its height (`q` = its place in the plan).
  function lgFit(n, q) {
    n.lg = lgFixture(q, n.x, n.y, n.deck)
    n.z = n.zb + n.lg.z
  }
  // Where a node is in the plan for what points at it (the leader, a satellite line, a ring, a comet, a tap): a lamp
  // at its light – a floor lamp at its shade, not at the middle of its symbol –, any other node at its place. Its
  // height is always n.z, the one height the lamp has (since 0.43.0).
  const lgSrc = n => n.lg ? n.lg.src : [n.x, n.y]
  // Where the light of a lamp lies on another floor while the floors are apart (drawStorey): [x, y, radius] – one
  // round glow, three along a bar, a small one under every spot.
  function lgSpots(n) {
    const f = n.lg
    if (f && f.a) return [f.a, f.src, f.b].map(p => [p[0], p[1], 2.2])
    if (f && f.heads) return f.heads.map(p => [p[0], p[1], 1.6])
    return [[f ? f.src[0] : n.x, f ? f.src[1] : n.y, 3.4]]
  }
  // The convex outline of points on the canvas (monotone chain) – the outline of a cone of light.
  function lgHull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const lo = [], hi = []
    for (const q of p) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q) }
    return lo.slice(0, -1).concat(hi.slice(0, -1))
  }

  /* ---------- The model: what the scene is drawn from. Built anew when the plan, the floor or the set of devices
     changes; the state of a device (on, warm, open) is read from its row with every frame. */
  // Walls, rooms and openings of the floor shown, the outlines of the other floors and the extent of everything.
  function buildShell(st, M) {
    const fix = w => Object.assign({}, w, { bend: w.bend || [] })
    const walls = (M.floor.walls || []).filter(w => w && w.pts && w.pts.length > 1).map(fix)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
    for (const w of walls) {
      const pts = HO.floorplan.flatten(w)
      M.posts = M.posts.concat(w.pts)
      M.walls.push({ pts })
      for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]) }
    }
    M.rawWalls = walls
    if (!walls.length) { x0 = 0; y0 = 0; x1 = +st.plan.width || 24; y1 = +st.plan.height || 14 }
    M.cx = (x0 + x1) / 2; M.cy = (y0 + y1) / 2; M.box = [x0, y0, x1, y1]; M.wide = x1 - x0 > (y1 - y0) * 1.2; M.ring = Math.hypot(x1 - x0, y1 - y0) / 2 + 2.2
    const byId = {}
    st.rooms.forEach(r => { if (r.room_id) byId[r.room_id] = r })
    HO.floorplan.assign(HO.floorplan.computeFaces(walls), M.floor.rooms || []).forEach(({ face, room }, i) => {
      const key = room ? (room.room_id || 'plan:' + room.id) : null, data = key && byId[key]
      M.faces.push({ i, poly: face.poly, holes: face.holes || [], label: face.label, key, room, name: (data && data.name) || (room && room.name) || '' })
    })
    for (const f of M.floors) {
      if (f === M.floor) continue
      const z = ((f.level || 0) - (M.floor.level || 0)) * STOREY
      const own = (f.walls || []).filter(w => w && w.pts && w.pts.length > 1).map(fix)
      // `faces` (its rooms) show while the floors are pulled apart, and tell which floor lies under the pointer
      M.ghosts.push({ id: f.id, z, name: f.label, lines: own.map(w => HO.floorplan.flatten(w)), faces: HO.floorplan.computeFaces(own).map(face => face.poly) })
    }
    M.opens = (M.floor.openings || []).filter(o => o && o.a && o.b)
    buildGates(M)
    buildOutside(M)
  }
  // The openings as they are drawn: their ids, width, direction `d` and the way into the room `n` (a window to the side a
  // room lies on, any other as stored – as the floor plan has it).
  function buildGates(M) {
    M.gates = M.opens.map(o => {
      const L = dist(o.a, o.b) || 1, d = [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L], m = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2]
      const room = k => M.faces.some(f => inPoly(f.poly, [m[0] - d[1] * k, m[1] + d[0] * k])), pos = room(0.4), neg = room(-0.4)
      const side = o.type === 'window' && pos !== neg ? (pos ? 1 : -1) : o.side === -1 ? -1 : 1
      return { type: o.type, a: o.a, b: o.b, L, d, n: [-d[1] * side, d[0] * side], ids: (o.device_id ? [o.device_id] : []).concat(o.extra_ids || []) }
    })
  }
  // The parts of the line p–q that lie inside `poly` but in none of `out`, as [ax, ay, bx, by].
  function inParts(p, q, poly, out) {
    const at = [0, 1], res = [], l2 = (q[0] - p[0]) * (q[0] - p[0]) + (q[1] - p[1]) * (q[1] - p[1])
    for (const ring of [poly].concat(out)) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const x = crossing(p, q, ring[j], ring[i])
      if (x) at.push(((x[0] - p[0]) * (q[0] - p[0]) + (x[1] - p[1]) * (q[1] - p[1])) / l2)
    }
    at.sort((a, b) => a - b)
    for (let i = 1; i < at.length; i++) {
      const m = (at[i] + at[i - 1]) / 2, c = [mix(p[0], q[0], m), mix(p[1], q[1], m)]
      if (at[i] - at[i - 1] > 1e-4 && inPoly(poly, c) && !out.some(r => inPoly(r, c))) res.push([mix(p[0], q[0], at[i - 1]), mix(p[1], q[1], at[i - 1]), mix(p[0], q[0], at[i]), mix(p[1], q[1], at[i])])
    }
    return res
  }
  // A staircase laid out: `pt(t, k)` = its point at t along the run (0 foot … 1 head) and k across (−1 … 1); `span` = the
  // half of its width that is drawn when two share the place.
  function stairOf(q, span) {
    const L = dist(q.a, q.b) || 1, d = [(q.b[0] - q.a[0]) / L, (q.b[1] - q.a[1]) / L], half = clamp(+q.width || 2, 0.5, 6) / 2, from = span ? span[0] : -1, to = span ? span[1] : 1
    return { d, L, half, a: q.a, b: q.b, steps: clamp(Math.round(L / 0.5), 3, 24),
      pt: (t, k) => { const c = (from + (k + 1) / 2 * (to - from)) * half; return [q.a[0] + d[0] * L * t - d[1] * c, q.a[1] + d[1] * L * t + d[0] * c] } }
  }
  /* What lies outside the rooms and leads out of the floor: its decks (`M.decks`: {poly, seams – of planks along the
     longest edge, of tiles, or none –, rail – its edges where no wall stands –, posts}), its stairs up (`M.stairs`) and
     the stairwells of the stairs of the floor below (`M.wells`; a staircase right above one shares its width with it, as
     in the floor plan). */
  function buildOutside(M) {
    const rooms = M.faces.map(f => f.poly), shapes = f => (f.decks || []).filter(d => d && d.pts && d.pts.length > 2).map(d => {
      const pts = HO.floorplan.flatten(Object.assign({}, d, { bend: d.bend || [] }))
      return dist(pts[0], pts[pts.length - 1]) < 0.01 ? pts.slice(0, -1) : pts
    })
    const own = (M.floor.decks || []).filter(d => d && d.pts && d.pts.length > 2)
    M.decks = shapes(M.floor).map((poly, i) => {
      const n = poly.length, edges = poly.map((p, k) => [p, poly[(k + 1) % n]]), long = edges.reduce((b, e) => dist(e[0], e[1]) > dist(b[0], b[1]) ? e : b), L = dist(long[0], long[1]) || 1
      const u = [(long[1][0] - long[0][0]) / L, (long[1][1] - long[0][1]) / L], v = [-u[1], u[0]], o = long[0], seams = [], kind = own[i].surface
      const us = poly.map(p => (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]), vs = poly.map(p => (p[0] - o[0]) * v[0] + (p[1] - o[1]) * v[1]), lim = l => [Math.min.apply(null, l), Math.max.apply(null, l)]
      // one line of the pattern every `gap`, along e at a distance along f
      const rule = (e, f, el, fl, gap) => {
        for (let k = Math.ceil(fl[0] / gap); k * gap < fl[1] - 0.01 && seams.length < 200; k++) {
          const c = k * gap
          if (c <= fl[0] + 0.01) continue
          seams.push.apply(seams, inParts([o[0] + f[0] * c + e[0] * (el[0] - 0.1), o[1] + f[1] * c + e[1] * (el[0] - 0.1)], [o[0] + f[0] * c + e[0] * (el[1] + 0.1), o[1] + f[1] * c + e[1] * (el[1] + 0.1)], poly, rooms))
        }
      }
      if (kind !== 'plain') rule(u, v, lim(us), lim(vs), kind === 'tiles' ? 1 : 0.5)
      if (kind === 'tiles') rule(v, u, lim(vs), lim(us), 1)
      const free = p => !M.walls.some(w => w.pts.some((q, k) => k > 0 && dist(p, segPoint(p, [w.pts[k - 1][0], w.pts[k - 1][1], q[0], q[1]])) < 0.25))
      const rail = edges.filter(e => free([(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2])).map(e => [e[0][0], e[0][1], e[1][0], e[1][1]]), posts = []
      for (const g of rail) { const parts = Math.max(1, Math.round(Math.hypot(g[2] - g[0], g[3] - g[1]) / 1.5)); for (let k = 0; k <= parts; k++) posts.push([mix(g[0], g[2], k / parts), mix(g[1], g[3], k / parts)]) }
      return { poly, seams, rail, posts }
    })
    const valid = f => ((f && f.stairs) || []).filter(q => q && q.a && q.b), at = d => M.floors.find(f => (f.level || 0) === (M.floor.level || 0) + d)
    const below = at(-1), above = at(1), up = valid(M.floor), down = valid(below)
    // do two staircases lie above each other?
    const on = (s, p) => { const w = stairOf(s), x = (p[0] - w.a[0]) * w.d[0] + (p[1] - w.a[1]) * w.d[1], y = (p[1] - w.a[1]) * w.d[0] - (p[0] - w.a[0]) * w.d[1]; return x >= 0 && x <= w.L && Math.abs(y) <= w.half }
    const mid = s => [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], along = (s, q) => { const a = stairOf(s).d, b = stairOf(q).d; return a[0] * b[0] + a[1] * b[1] }
    const stacked = (s, q) => Math.abs(along(s, q)) > 0.7 && (on(s, mid(q)) || on(q, mid(s)))
    M.stairs = up.map(s => Object.assign(stairOf(s, down.some(q => stacked(s, q)) ? [0, 1] : null), { to: above ? above.id : '' }))
    M.wells = down.map(q => { const s = up.find(x => stacked(x, q)); return Object.assign(stairOf(q, !s ? null : along(s, q) > 0 ? [-1, 0] : [0, 1]), { to: below.id }) })
    for (const g of M.ghosts) {
      const f = M.floors.find(o => o.id === g.id)
      g.decks = shapes(f); g.stairs = valid(f).map(s => stairOf(s))
    }
  }
  /* ---------- Risers (since 0.42.0; they replace the one spine of 0.41.0 – wish of the operator: every hub leads its
     lines to the other floors itself). A hub whose devices stand on other floors – or whose way to ComfyOS leads to
     another floor – has ONE riser: the side of the hub nearest to a wall is its way in and out, a short line runs
     from there straight at that wall (`feed`), and inside the wall the riser goes up or down to every floor it
     serves. Where the next floor has no wall at that place (or the place lies outside it), the riser crosses the
     ceiling of the lower floor to the nearest place at a wall of the next one (jog 'low'; along the floor of the upper
     one where the lower has no ceiling there: 'up') – it never stands in the middle of a room or outside. A place
     that suits every floor it passes is taken when one lies near. Worked out from the plan alone, so every floor
     shown finds the same risers.
     `M.spine` = {runs} (the name stays): a run is {key (the hub node), i, home (its level), lv (the levels it
     reaches, bottom to top), at (level → its place [x, y] there), jog (level → how it reaches that level from the
     one nearer home: 'same' | 'low' | 'up'), feed ([hub, …, place] on the floor of the hub), steps (k → the way from
     lv[k − 1] to lv[k] in space, the floor shown at height 0), x, y (its place on the floor shown, else at home),
     lo, hi (storeys from the floor shown)}. `M.rtRiser[key]` finds the run of a hub node. */
  const RT_AT = 0.3      // how near a wall a place must be to stand "in the wall"
  const RT_DOOR = 0.45   // how far a riser keeps from a door or passage
  // The walls of one floor as a riser sees them: solid pieces, doors and passages, the outlines of its rooms (once per model).
  function rtFloor(M, f) {
    const box = M.rtFl || (M.rtFl = {})
    if (box[f.id]) return box[f.id]
    const walls = (f.walls || []).filter(w => w && w.pts && w.pts.length > 1).map(w => Object.assign({}, w, { bend: w.bend || [] }))
    const gaps = rtJoin((f.openings || []).filter(o => o && o.a && o.b))
    const g = M.ghosts.find(o => o.id === f.id)
    return (box[f.id] = { f, gaps, cands: null, solid: HO.floorplan.castSegments(walls, gaps.map(o => ({ a: o.a, b: o.b, glass: false }))).solid,
      polys: f === M.floor ? M.faces.map(o => o.poly) : g ? g.faces : HO.floorplan.computeFaces(walls).map(o => o.poly) })
  }
  /* The doors and passages of a floor as the data lines see them (since 0.42.0, review): openings that touch end to
     end in one line are ONE opening – a plan may draw a wide door as two pieces; castSegments then leaves a post
     between them, the lines crossed beside it at the jamb, and the middle of the opening is where the pieces meet.
     Returns [{a, b, type}] of at least 0.2 width. */
  function rtJoin(opens) {
    const out = opens.filter(o => o.type === 'door' || o.type === 'passage').map(o => ({ a: o.a, b: o.b, type: o.type }))
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const p = out[i], q = out[j], L = dist(p.a, p.b)
        if (L < 1e-6) break
        const t = [(p.b[0] - p.a[0]) / L, (p.b[1] - p.a[1]) / L], at = r => (r[0] - p.a[0]) * t[0] + (r[1] - p.a[1]) * t[1]
        const off = r => Math.abs((r[0] - p.a[0]) * t[1] - (r[1] - p.a[1]) * t[0]), u = [at(q.a), at(q.b)]
        if (off(q.a) > 0.03 || off(q.b) > 0.03 || Math.min(u[0], u[1]) > L + 0.03 || Math.max(u[0], u[1]) < -0.03) continue
        const lo = Math.min(0, u[0], u[1]), hi = Math.max(L, u[0], u[1])
        out[i] = { a: [p.a[0] + t[0] * lo, p.a[1] + t[1] * lo], b: [p.a[0] + t[0] * hi, p.a[1] + t[1] * hi], type: p.type }
        out.splice(j, 1); j = i      // (the joined opening may now touch one passed over before)
      }
    }
    return out.filter(o => dist(o.a, o.b) >= 0.2)
  }
  // Is a point inside one of the outlines, or within `tol` of one?
  const rtIn = (polys, p, tol) => polys.some(poly => inPoly(poly, p) || dist(wallPoint(poly, p), p) <= tol)
  /* Where the lines of something that stands just outside the outline (a hub put onto or behind the outer wall –
     within 0.8, as buildNodes counts it to its room) start or end (since 0.42.0): at the nearest point of the outline,
     moved `inset` into the room. Up to 0.41.0 they ran out of the home – through the front door and around the house –
     to reach it. Anything else stays where it is. */
  function rtSnap(polys, p, inset) {
    if (polys.some(poly => inPoly(poly, p))) return p
    let q = null, least = 0.8
    for (const poly of polys) { const w = wallPoint(poly, p), d = dist(w, p); if (d < least) { least = d; q = w } }
    if (!q || !inset) return q || p
    const v = least > 1e-6 ? [(q[0] - p[0]) / least, (q[1] - p[1]) / least] : [0, 0], r = [q[0] + v[0] * inset, q[1] + v[1] * inset]
    return polys.some(poly => inPoly(poly, r)) ? r : q
  }
  // Does a place stand in a wall of this floor: near a solid piece – not where walls meet –, away from doors and
  // passages, inside or on the outline?
  function rtValid(F, p) {
    const near = F.solid.filter(g => dist(p, segPoint(p, g)) <= RT_AT), dir = g => { const l = Math.hypot(g[2] - g[0], g[3] - g[1]) || 1; return [(g[2] - g[0]) / l, (g[3] - g[1]) / l] }
    if (!near.length || near.some(g => { const a = dir(near[0]), b = dir(g); return Math.abs(a[0] * b[1] - a[1] * b[0]) > 0.3 })) return false
    return rtIn(F.polys, p, RT_AT) && !F.gaps.some(o => dist(p, segPoint(p, [o.a[0], o.a[1], o.b[0], o.b[1]])) < RT_DOOR)
  }
  // Does the straight way a → b cut a solid piece of this floor? (A crossing at b, the wall it runs to, does not count.)
  const rtCut = (F, a, b) => F.solid.some(g => { const x = crossing(a, b, [g[0], g[1]], [g[2], g[3]]); return !!x && dist(x, b) > 0.15 })
  // Does the straight way a → b leave the room it starts in – through a wall or through a door?
  const rtLeaves = (F, a, b) => rtCut(F, a, b) || F.gaps.some(o => !!crossing(a, b, o.a, o.b))
  // Is there a place of another riser here already (1) or not (0)?
  const rtTaken = (list, p) => (list || []).some(q => dist(q, p) < RT_AT) ? 1 : 0
  // Does the straight way a → b stay over the rooms of a floor?
  function rtAlong(polys, a, b) {
    for (let k = 0; k <= 8; k++) if (!rtIn(polys, [mix(a[0], b[0], k / 8), mix(a[1], b[1], k / 8)], RT_AT)) return false
    return true
  }
  /* The places at the walls of a floor a riser may stand at: the foot on a solid piece of every grid point (STEP)
     0.4…1.1 beside it – so a line of the grid meets it head-on – away from the ends of the piece, other walls and doors. */
  function rtCands(F) {
    if (F.cands) return F.cands
    const out = [], seen = {}
    for (const g of F.solid) {
      const len = Math.hypot(g[2] - g[0], g[3] - g[1])
      if (len < 0.8) continue
      const tx = (g[2] - g[0]) / len, ty = (g[3] - g[1]) / len
      const x0 = Math.ceil((Math.min(g[0], g[2]) - 1.1) / STEP), x1 = Math.floor((Math.max(g[0], g[2]) + 1.1) / STEP)
      const y0 = Math.ceil((Math.min(g[1], g[3]) - 1.1) / STEP), y1 = Math.floor((Math.max(g[1], g[3]) + 1.1) / STEP)
      for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
        const q = [i * STEP, j * STEP], k = (q[0] - g[0]) * -ty + (q[1] - g[1]) * tx, t = (q[0] - g[0]) * tx + (q[1] - g[1]) * ty
        if (Math.abs(k) < 0.4 || Math.abs(k) > 1.1 || t < 0.3 || t > len - 0.3) continue
        const s = [g[0] + tx * t, g[1] + ty * t], key = Math.round(s[0] * 20) + ',' + Math.round(s[1] * 20)
        if (seen[key]) continue
        seen[key] = 1
        if (!F.solid.some(o => o !== g && dist(s, segPoint(s, o)) < RT_AT) && rtValid(F, s)) out.push({ s, n: [-ty, tx] })
      }
    }
    return (F.cands = out)
  }
  /* Choose the places of a riser: at home the wall nearest to a side of the hub (a place that suits every floor it
     passes when one lies near; never where another riser stands), the feed from the hub straight at it; then floor by
     floor away from home the same place while it stands in a wall there, else the nearest place at a wall of that
     floor, reached across the ceiling of the lower floor (or along the floor of the upper one). */
  function rtPlace(M, r, p, floorAt, taken) {
    const Fh = rtFloor(M, floorAt[r.home]), hub = rtSnap(Fh.polys, [p.x, p.y], 0.2), others = r.lv.filter(l => l !== r.home).map(l => rtFloor(M, floorAt[l]))
    const ways = rtCands(Fh).map(c => {
      const v = (hub[0] - c.s[0]) * c.n[0] + (hub[1] - c.s[1]) * c.n[1], k = Math.abs(v), side = v < 0 ? -k : k
      const A = [c.s[0] + c.n[0] * side, c.s[1] + c.n[1] * side]
      return { c, k, A, base: k + 1.5 * dist(hub, A) }
    }).filter(o => o.k >= 0.1).sort((a, b) => a.base - b.base || a.c.s[0] - b.c.s[0] || a.c.s[1] - b.c.s[1])
    let best = null
    for (const o of ways) {
      if (best && o.base >= best.cost) break
      if (rtLeaves(Fh, hub, o.A) || rtLeaves(Fh, o.A, o.c.s)) continue
      // a place in a wall of every floor it passes wins when it lies at most about two cells further
      const bad = others.filter(F => !rtValid(F, o.c.s)).length, cost = o.base + (bad ? 2 + 0.5 * bad : 0) + 3 * rtTaken(taken[r.home], o.c.s)
      if (!best || cost < best.cost) best = { cost, o }
    }
    // (no place at a wall the hub reaches without leaving its room – a tiny room: the nearest point of its outline)
    const room = best ? null : Fh.polys.find(poly => inPoly(poly, hub)), s = best ? best.o.c.s : room ? wallPoint(room, hub) : hub
    r.at[r.home] = s; r.jog[r.home] = 'same'
    r.feed = tidy(best ? [hub, best.o.A, s] : [hub, s])
    ;(taken[r.home] || (taken[r.home] = [])).push(s)
    const h = r.lv.indexOf(r.home)
    for (const dir of [1, -1]) {
      for (let i = h + dir; i >= 0 && i < r.lv.length; i += dir) {
        const L = r.lv[i], near = r.lv[i - dir], prev = r.at[near], F = rtFloor(M, floorAt[L])
        let pick = rtValid(F, prev) ? { s: prev, how: 'same' } : null, least = Infinity
        if (!pick) {
          const lower = rtFloor(M, floorAt[Math.min(L, near)]), upper = rtFloor(M, floorAt[Math.max(L, near)])
          for (const c of rtCands(F)) {
            const d = dist(prev, c.s)
            if (d >= least) continue
            const low = rtAlong(lower.polys, prev, c.s), up = !low && rtAlong(upper.polys, prev, c.s) && !rtCut(upper, prev, c.s)
            const cost = d + (low ? 0 : up ? 2 : 20) + 3 * rtTaken(taken[L], c.s)
            if (cost < least) { least = cost; pick = { s: c.s, how: up ? 'up' : 'low' } }
          }
        }
        if (!pick) pick = { s: prev, how: 'same' }      // a floor without walls: straight on
        r.at[L] = pick.s; r.jog[L] = pick.how
        ;(taken[L] || (taken[L] = [])).push(pick.s)
      }
    }
  }
  // The way of a riser in space from its place on the floor at level `a` to the one at level `b` (levels of the
  // plan; the floor shown, `here`, stands at height 0): upright in the wall, across a ceiling or along a floor where
  // the place changes.
  function rtClimb(r, a, b, here) {
    const i0 = r.lv.indexOf(a), i1 = r.lv.indexOf(b), h = r.lv.indexOf(r.home), zOf = l => (l - here) * STOREY
    if (i0 < 0 || i1 < 0) return []
    const pts = [[r.at[a][0], r.at[a][1], zOf(a) + ZF]], dir = i1 >= i0 ? 1 : -1
    for (let i = i0; i !== i1; i += dir) {
      const u = r.lv[i], v = r.lv[i + dir], su = r.at[u], sv = r.at[v], how = r.jog[Math.abs(i + dir - h) > Math.abs(i - h) ? v : u]
      if (how !== 'same') {
        const z = how === 'low' ? zOf(Math.min(u, v)) + H : zOf(Math.max(u, v)) + ZF
        pts.push([su[0], su[1], z], [sv[0], sv[1], z])
      }
      pts.push([sv[0], sv[1], zOf(v) + ZF])
    }
    return tidy(pts)
  }
  // The risers of the home (see above): which hub nodes need one, how far each reaches, its places.
  function buildSpine(st, M) {
    const tethers = st.plan.tethers || {}, CORE = HO.hubs.CORE, here = M.floor.level || 0, lvOf = f => f.level || 0
    M.spine = null; M.rtRiser = {}
    // where every hub stands – the hubs of a group are one node, named after its first hub (ComfyOS first), as in buildNodes
    const place = {}
    for (const f of M.floors) {
      for (const id of Object.keys(f.devices || {})) { const d = M.rowById[id], q = f.devices[id]; if (d && d.hub && q) place[id] = { key: id, f, x: q.x, y: q.y } }
      for (const g of f.groups || []) {
        const all = (g.members || []).map(id => M.rowById[id]).filter(Boolean), hubs = all.filter(d => d.hub)
        if (!hubs.length) continue
        const first = hubs.find(d => d.core) || hubs[0]
        hubs.forEach(d => { place[d.id] = { key: first.id, f, x: g.x, y: g.y + (all.length > hubs.length ? 1.2 : 0) } })
      }
    }
    // the floors every hub node must reach: those of the devices that hang on it, and the one of ComfyOS
    const need = {}
    const want = (h, f) => { const p = place[h]; if (p && p.f !== f) (need[p.key] || (need[p.key] = { p, on: {} })).on[lvOf(f)] = true }
    for (const f of M.floors) {
      const ids = Object.keys(f.devices || {}).filter(id => f.devices[id])
      for (const g of f.groups || []) ids.push.apply(ids, g.members || [])
      for (const id of ids) {
        const d = M.rowById[id]
        if (!d || d.hub) continue
        const h = HO.hubs.of(d, tethers, M.hubRows)
        want(place[h] ? h : CORE, f)
      }
    }
    const core = place[CORE]
    if (core) Object.keys(place).forEach(id => { if (place[id].key !== core.key) want(id, core.f) })
    const keys = Object.keys(need).sort()
    if (!keys.length) return
    const floorAt = {}, levels = []
    M.floors.forEach(f => { if (!floorAt[lvOf(f)]) { floorAt[lvOf(f)] = f; levels.push(lvOf(f)) } })
    levels.sort((a, b) => a - b)
    const taken = {}
    const runs = keys.map((key, i) => {
      const p = need[key].p, home = lvOf(p.f), on = Object.keys(need[key].on).map(Number).concat([home])
      const lo = Math.min.apply(null, on), hi = Math.max.apply(null, on)
      const r = { key, hub: key, i, home, lv: levels.filter(l => l >= lo && l <= hi), at: {}, jog: {}, lo: lo - here, hi: hi - here }
      rtPlace(M, r, p, floorAt, taken)
      r.steps = r.lv.map((l, k) => k ? rtClimb(r, r.lv[k - 1], l, here) : null)
      const at = r.at[here] || r.at[home]
      r.x = at[0]; r.y = at[1]
      return (M.rtRiser[key] = r)
    })
    M.spine = { runs }
  }
  // The nodes of the scene: every placed device, every group (one node for its members) and the hubs – those of
  // other floors too, at their height; their lines leave the floor shown at their riser (`gate`).
  function buildNodes(st, M) {
    // The room a point stands in. A device at a window or on a wall lies on the outline itself: it counts to the room
    // whose outline is nearest (within 0.8), so that its data line starts inside the home and not around it.
    const faceAt = (x, y) => {
      let best = M.faces.find(f => inRoom(f, [x, y])) || null, least = 0.8
      for (const f of best ? [] : M.faces) {
        const d = dist(wallPoint(f.poly, [x, y]), [x, y])
        if (d < least) { least = d; best = f }
      }
      return best
    }
    // Add a node: its row, its place, the height of its floor and its own height above it. A hub of another floor
    // counts to the room under (or above) it on the floor shown (since 0.41.0): its lines rise there instead of
    // leaving the home by the front door and cutting back across it.
    const add = (id, d, x, y, zb, h, extra) => {
      const n = Object.assign({ id, d, x, y, zb, z: zb + h, face: faceAt(x, y), deck: 0 }, extra)
      M.nodes[id] = n; M.list.push(n)
      return n
    }
    // a small lamp (a table lamp) stands on furniture; the entry of the plan a node comes from (its height: settle)
    const small = key => { const m = key && HO.planSymbols ? HO.planSymbols[key] : null; return !!m && !!m.portable }
    const from = (f, list, id, q) => ({ f, list, id, q })
    const docked = {}
    for (const o of M.opens) {
      const ids = (o.device_id ? [o.device_id] : []).concat(o.extra_ids || [])
      ids.forEach((id, k) => { const t = (k + 1) / (ids.length + 1); docked[id] = [mix(o.a[0], o.b[0], t), mix(o.a[1], o.b[1], t)] })
    }
    for (const id of Object.keys(M.floor.devices || {})) {
      const d = M.rowById[id], q = M.floor.devices[id]
      if (!d || !q) continue
      const p = docked[id] || [q.x, q.y]
      if (d.hub) add(id, d, p[0], p[1], 0, d.core ? 0.9 : 0.6, { hub: true, hubs: [d], at: from(M.floor, 'devices', id, q) })
      else {
        const n = add(id, d, p[0], p[1], 0, HEIGHT[d.kind] || 1.1, { std: HEIGHT[d.kind] || 1.1, at: from(M.floor, 'devices', id, q) })
        if (d.kind === 'light' && !docked[id] && !emberKey(q.furniture)) { n.small = small(q.furniture); lgFit(n, q) }     // a lamp as what it is
      }
    }
    // The hubs that stand in a group of a floor are one node (since 0.40.2; in 0.40.1 each stood on a circle and took
    // much room): one symbol at the group's place – beside its knot when the group holds devices too – that every
    // hub in it answers to (`M.nodes[<hub id>]`), so the data lines of all of them end there. `hubs` lists them,
    // `stack` is the group when there is more than one; ComfyOS, if among them, gives the symbol its shape.
    const groupHubs = (f, zb) => {
      for (const g of f.groups || []) {
        const all = (g.members || []).map(id => M.rowById[id]).filter(Boolean), hubs = all.filter(d => d.hub)
        if (!hubs.length) continue
        const first = hubs.find(d => d.core) || hubs[0], r = all.length > hubs.length ? 1.2 : 0
        const n = add(first.id, first, g.x, g.y + r, zb, first.core ? 0.9 : 0.6, { hub: true, hubs, stack: hubs.length > 1 ? g : null, at: r ? null : from(f, 'groups', g.id, g) })
        hubs.forEach(d => { M.nodes[d.id] = n })
      }
    }
    groupHubs(M.floor, 0)
    for (const g of M.floor.groups || []) {
      const rows = (g.members || []).map(id => M.rowById[id]).filter(d => d && !d.hub)
      if (!rows.length) continue
      const n = add('group:' + g.id, rows[0], g.x, g.y, 0, 1.3, { group: g, rows, std: 1.3, at: from(M.floor, 'groups', g.id, g) })
      // drawn with a lamp of the library it is that fixture (any other plan symbol: buildThings)
      const sym = g.icon && HO.planSymbols && HO.planSymbols[g.icon]
      if (sym && sym.lamp) { n.small = small(g.icon); lgFit(n, Object.assign({}, g, { furniture: g.icon })) }
      rows.forEach(r => { M.memberOf[r.id] = n })
    }
    for (const f of M.floors) {
      if (f === M.floor) continue
      const zb = ((f.level || 0) - (M.floor.level || 0)) * STOREY
      for (const id of Object.keys(f.devices || {})) {
        const d = M.rowById[id], q = f.devices[id]
        if (d && d.hub && q) add(id, d, q.x, q.y, zb, d.core ? 0.9 : 0.6, { hub: true, hubs: [d], at: from(f, 'devices', id, q) })
      }
      groupHubs(f, zb)
    }
    // a hub of another floor is reached through its own riser (since 0.42.0): its lines end at the riser's place on
    // this floor (`gate`) and run upright from there
    for (const n of M.list) {
      const r = n.hub && n.zb && M.rtRiser ? M.rtRiser[n.id] : null, at = r && r.at[M.floor.level || 0]
      if (at) { n.gate = at; n.face = faceAt(at[0], at[1]) }
    }
  }
  // The things of the floor plan on every floor (since 0.42.0, spatial_things.js): plan symbols and Objekte as quiet
  // bodies, a pinned board as a note. `M.things`: [{id, floor, level, zb, x, y, top, board, note, …}] – the ring of
  // the day reads the notes from here.
  // Groups and lamps drawn with a symbol that is no lamp are bodies there too, under the id of their node.
  function buildThings(M) {
    const T = HO.spatialThings, sym = key => (key && HO.planSymbols && HO.planSymbols[key]) || null
    M.things = T ? T.collect(M, STOREY) : []
    if (!T) return
    // where a thing comes from in the plan; what stood on furniture by itself does so wherever that stands
    const known = (t, f, list, id, q) => Object.assign(t, { at: { f, list, id, q }, small: t.lift > 0 || (!!sym(t.key) && !!sym(t.key).portable), x0: +q.x || 0, y0: +q.y || 0, max: Math.max(0, H - t.top + t.lift) })
    for (const t of M.things) {
      const f = M.floors.find(o => o.id === t.floor), dev = t.source === 'device', q = f && (dev ? (f.devices || {})[t.device] : (f.loads || []).find(l => l && 'thing:' + l.id === t.id))
      if (q) known(t, f, dev ? 'devices' : 'loads', dev ? t.device : q.id, q)
    }
    for (const f of M.floors) {
      const docked = {}
      for (const o of f.openings || []) if (o) [o.device_id].concat(o.extra_ids || []).forEach(id => { if (id) docked[id] = 1 })
      // one more body on this floor
      const put = (id, q, key) => { const t = Object.assign({ id, floor: f.id, level: f.level || 0, zb: ((f.level || 0) - (M.floor.level || 0)) * STOREY, key, lift: 0,
        board: null, note: null, source: 'node', device: null, name: '', kind: '' }, T.place(key, null, q, 0)); M.things.push(t); return t }
      for (const g of f.groups || []) if (sym(g.icon) && !sym(g.icon).lamp && (g.members || []).some(id => M.rowById[id] && !M.rowById[id].hub)) known(put('group:' + g.id, g, g.icon), f, 'groups', g.id, g)
      for (const id of Object.keys(f.devices || {})) {
        const q = f.devices[id], d = M.rowById[id]
        if (q && d && !docked[id] && d.kind === 'light' && sym(q.furniture) && !sym(q.furniture).lamp) {
          // (a lamp drawn as an aquarium or a fire is that body, at its height; one drawn as a long box shines along it)
          if (emberKey(q.furniture)) known(put(id, q, q.furniture), f, 'devices', id, q)
          else if (!lgFixture(q, +q.x || 0, +q.y || 0).a) put(id, q, q.furniture)
        }
      }
    }
    for (const t of M.things) {
      if (t.floor !== M.floor.id) continue
      if (t.source === 'load') { t.load = (M.floor.loads || []).find(l => 'thing:' + l.id === t.id) || null; continue }
      // the dot of a device, the diamond of a group stands above its body (settle; a lamp hangs where it hangs)
      const n = M.nodes[t.device || t.id]
      if (n && !n.hub) n.thing = t
    }
  }
  /* ---------- Heights (since 0.42.0 for lamps, since 0.45 for everything). An entry of the plan – `devices[id]`, a group, an
     Objekt – may carry `height` in metres above its floor: for what is drawn as a lamp the height of its light, for
     everything else that of its underside (0 = on the floor). Without it the height is automatic: a lamp at the standard
     of its form, a small thing on the furniture below it, any other body on the floor, a dot at the standard of its kind.
     Since 0.46 also `tall` (its vertical size in metres, absent = that of its form) and `up` (a lamp shines upwards: true, of
     a group the ids that do). While the mode "Höhen einstellen" is open, `st.heights` holds what it changed ('floor|list|id'
     → metres, null = automatic) and `st.forms` the other two (→ {tall, up}, null = by its form, downwards); they win
     over the plan until they are saved or dropped. */
  const UNIT = H / LG_ROOM_M      // scene units per metre
  const heightKey = (f, list, id) => f.id + '|' + list + '|' + id
  // An entry of the plan with the height, the vertical size and the way of its light that count right now.
  function heightEntry(st, f, list, id, q) {
    const key = heightKey(f, list, id), v = st.heights ? st.heights[key] : undefined, form = st.forms && st.forms[key]
    if (v === undefined && !form) return q
    return standAs(Object.assign({}, q), v, form)
  }
  // Write a draft of the mode into an entry of the plan (`height`, `form` as in st.heights, st.forms).
  function standAs(e, height, form) {
    const set = Object.assign({ height }, form)
    for (const name of ['height', 'tall', 'up']) if (set[name] === null) delete e[name]; else if (set[name] !== undefined) e[name] = set[name]
    return e
  }
  // Which lamps of an entry shine upwards, one digit per lamp (`rows` = the members of a group): '' = all down, '1' = all
  // up, else mixed ('010').
  function upsOf(e, rows) {
    if (!rows) return e && e.up === true ? '1' : ''
    const up = (e && Array.isArray(e.up) && e.up) || [], s = rows.map(d => up.indexOf(d.id) >= 0 ? '1' : '0').join('')
    return s.indexOf('1') < 0 ? '' : s.indexOf('0') < 0 ? '1' : s
  }
  // The height of its own an entry has, in metres – or null (0 is one: on the floor).
  const heightOf = q => q && typeof q.height === 'number' && isFinite(q.height) ? clamp(q.height, 0, LG_ROOM_M) : null
  // The furniture under a point of a floor: {z: its top – raised with it –, id: the thing it is}, z 0 = none. `not` = a
  // thing left out (the one that asks), `most` = the highest top that counts.
  function deckUnder(st, f, x, y, not, most) {
    const best = { z: 0, id: '' }, T = HO.spatialThings
    // take a piece of furniture into account when the point lies on it
    const look = (list, id, raw, thing) => {
      if (!T || !raw || !raw.furniture || thing === not) return
      const e = heightEntry(st, f, list, id, raw), top = T.deckAt({ loads: [e] }, x, y), z = top ? top + (heightOf(e) || 0) * UNIT : 0
      if (z > best.z && (most == null || z <= most)) { best.z = z; best.id = thing }
    }
    for (const id of Object.keys(f.devices || {})) look('devices', id, f.devices[id], 'thing:dev:' + id)
    for (const l of f.loads || []) if (l) look('loads', l.id, l, 'thing:' + l.id)
    return best
  }
  // Put everything of the model at its height: the things of all floors, the nodes and their lines, the light of Objekte.
  function settle(st, M) {
    const T = HO.spatialThings, lampOf = key => { const s = key && HO.planSymbols ? HO.planSymbols[key] : null; return !!s && !!s.lamp }
    for (const t of M.things) {
      if (!t.at) continue
      const f = t.at.f, e = heightEntry(st, f, t.at.list, t.at.id, t.at.q), own = heightOf(e), under = t.small ? deckUnder(st, f, t.x0, t.y0) : null
      const auto = under ? under.z : 0, ups = upsOf(e), sig = [own, auto, e.tall, ups].join('|')
      t.auto = auto; t.own = own
      if (t.sig === sig) continue
      t.sig = sig; t.still = null; t.fix = null
      if (lampOf(t.key)) {
        const fix = lgFixture(Object.assign({}, e, { ups }), t.x0, t.y0, auto)
        t.lift = auto; t.fix = fix
        Object.assign(t, fix.solid)
        t.top = Math.max.apply(null, [fix.z].concat(fix.solid.prims.map(p => p.line ? 0 : p.z1)))
      } else {
        // (its own size says how high it can stand: its top ends at the ceiling)
        const at = z => T.place(t.key, t.kind, e, z, t.device && t.source === 'device' ? t.device : t.at.q.id)
        let body = at(auto)
        t.max = Math.max(0, H - body.top + auto); t.lift = own == null ? auto : Math.min(own * UNIT, t.max)
        if (Math.abs(t.lift - auto) > 0.001) body = at(t.lift)
        Object.assign(t, body)
      }
    }
    // what a thing stands on or hangs above – by itself or by a height set by hand – is drawn before it (drawThings)
    for (const t of M.things) {
      if (!t.at) continue
      const low = t.fix ? Math.min.apply(null, [t.fix.z].concat(t.prims.map(p => p.line ? t.fix.z : p.z0))) : t.lift
      const id = low > 0.01 ? deckUnder(st, t.at.f, t.x0, t.y0, t.id, low + 0.02).id : ''
      t.under = (id && M.things.find(o => o.id === id)) || null
    }
    for (const n of M.list) {
      const at = n.at, e = at ? heightEntry(st, at.f, at.list, at.id, at.q) : null, own = heightOf(e)
      n.ups = at && !n.hub ? upsOf(e, n.group && n.rows) : ''
      if (n.hub) { n.up = own == null ? 0 : Math.min(own * UNIT, H - (n.d.core ? 0.9 : 0.6)); n.z = n.zb + n.up + (n.d.core ? 0.9 : 0.6); continue }
      if (!at) continue
      if (n.lg) { const q = Object.assign({}, e, { ups: n.ups }, at.list === 'groups' ? { furniture: e.icon } : null); n.deck = n.small ? deckUnder(st, at.f, n.x, n.y).z : 0; lgFit(n, q) }
      else if (n.thing) { const o = emberOf(n.thing); n.z = Math.min(n.thing.top + 0.4, H); n.ember = o ? lgEmber(o) : null }
      else n.z = own == null ? n.std : own * UNIT
    }
    // the lines laid already end at the new heights
    for (const L of M.lines) {
      if (L.of) { L.z = L.of.z; L.lg = L.of.lg }
      if (L.way) stemOf(L)
    }
    buildShines(st, M)
  }
  /* The Objekte of the floor shown that give light (since 0.44.0; up to 0.43.0 they stood dark): a lamp, a string of
     lights or candles on a device – the three plain lamps on one smart plug. While that device is on each shines
     like a lamp of the scene, with what the floor plan gives it (HO.floorplan.loadLight: its white tone or colour,
     its brightness, the effect of its kind). Each is a source of light only – `M.shines` ({id: 'load:<id>', key (of
     the state shown, see carrierOn), device, x, y, zb, z, face, lg, want (its colour), brightness, effect}) –, never a node:
     no line, no dot, no figure, no entry in any list. Its fixture comes from the symbol of its body (a floor lamp
     shines from its shade, a light bar along its length) at the height of the top of that body; one outside every
     room gives no light, as in the floor plan. (`brightness` as on a row, so levelOf reads it.) */
  function buildShines(st, M) {
    M.shines = []; M.shineOf = {}
    for (const l of HO.floorplan.loadLight ? M.floor.loads || [] : []) {
      const s = l && l.device_id && l.x != null && l.y != null ? HO.floorplan.loadLight(l) : null
      const x = s ? +l.x || 0 : 0, y = s ? +l.y || 0 : 0, face = s ? M.faces.find(f => inRoom(f, [x, y])) || null : null
      const t = face ? (M.things || []).find(o => o.id === 'thing:' + l.id) : null
      if (!face || (t && emberOf(t))) continue
      // (an Objekt without a symbol: the small body of its kind; one drawn as something else shines from its top)
      const key = l.furniture && HO.planSymbols[l.furniture] ? l.furniture : null, plain = !!key && !HO.planSymbols[key].lamp
      const lg = (t && t.fix) || lgFixture(Object.assign({}, l, { furniture: key, height: plain && t ? t.top / UNIT : null }), x, y, t ? t.lift : 0, t ? t.kind : 'lamp')
      const n = { id: 'load:' + l.id, key: 'obj:' + l.device_id, device: l.device_id, x, y, zb: 0, z: lg.z, face, lg,
        want: [s.rgb], brightness: s.brightness, effect: s.effect, ups: upsOf(heightEntry(st, M.floor, 'loads', l.id, l)) }
      M.shines.push(n); M.shineOf[n.id] = n
    }
    // a fire or an aquarium on a device – or a device drawn as one – shines faintly while that is on: what its body
    // gives, close around it, never as the lamp of the room
    for (const t of HO.floorplan.loadLight ? M.things || [] : []) {
      const out = t.floor === M.floor.id && t.device && t.at && emberOf(t), lg = out && lgEmber(out)
      const face = lg ? M.faces.find(f => inRoom(f, lg.src)) || null : null
      if (!face) continue
      const s = (t.source === 'load' && HO.floorplan.loadLight(t.at.q)) || HO.floorplan.loadLight({ kind: 'candles' })
      const n = { id: 'glow:' + t.id, key: 'obj:' + t.device, device: t.device, x: lg.src[0], y: lg.src[1], zb: 0, z: lg.z, face, lg, want: [t.tank ? rgbOf('accent-text') : s.rgb], brightness: s.brightness, effect: t.tank ? null : 'fire', faint: LG_FAINT, tank: t.tank ? t : null, front: t.tank ? null : [-Math.sin(t.turn), Math.cos(t.turn)] }
      M.shines.push(n); M.shineOf[n.id] = n
    }
  }
  // The light a body gives that is no lamp (a fire, an aquarium), or null.
  const emberOf = t => t.key && !HO.planSymbols[t.key].lamp && t.lights && t.lights[0] || null
  const EMBERS = {}, LG_FAINT = 0.45      // their light against that of a lamp
  // Is a symbol one of those? (asked of its body once)
  function emberKey(key) {
    const s = key && HO.planSymbols && HO.planSymbols[key]
    if (!s || s.lamp || !HO.spatialThings) return false
    if (EMBERS[key] === undefined) EMBERS[key] = HO.spatialThings.place(key, null, { x: 0, y: 0 }, 0).lights.length > 0
    return EMBERS[key]
  }
  // The fixture of such a light: a small pool around its middle; `bar` = the line it shines along.
  function lgEmber(o) {
    const p = o.slot ? [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2] : [o.x, o.y], f = lgFixture(null, p[0], p[1])
    f.z = f.mid = o.z; f.pool = 0.4; f.bar = o.slot ? o : null
    f.bulbs = (o.slot ? [0.25, 0.75] : [0.5]).map(w => ({ p: o.slot ? [mix(o.a[0], o.b[0], w), mix(o.a[1], o.b[1], w)] : p, z: o.z, r: o.r, j: 0 }))
    return f
  }
  /* What a data line must not cut (since 0.41.0): every piece of every wall – also one that stands free in a room –
     except where a door or passage opens it (`M.solid`, segments [ax, ay, bx, by]; HO.floorplan.castSegments, the
     same pieces the light of the floor plan is thrown against). A line may start or end at a wall (the foot of a
     ceiling device, a contact in a window), so a crossing right at one of its ends does not count. */
  function buildSolid(M) {
    const gaps = M.gaps = rtJoin(M.opens)
    M.solid = HO.floorplan.castSegments(M.rawWalls, gaps.map(o => ({ a: o.a, b: o.b, glass: false }))).solid
    // the walls in pieces of about a cell, for the light that falls on them (a: start, b: end, m: middle)
    for (const g of M.solid) {
      const parts = Math.max(1, Math.round(Math.hypot(g[2] - g[0], g[3] - g[1]) / 1.2))
      for (let k = 0; k < parts; k++) {
        const p = [mix(g[0], g[2], k / parts), mix(g[1], g[3], k / parts)], q = [mix(g[0], g[2], (k + 1) / parts), mix(g[1], g[3], (k + 1) / parts)]
        M.pieces.push({ a: p, b: q, m: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] })
      }
    }
    M.blocked = (a, b) => M.solid.some(g => { const x = crossing(a, b, [g[0], g[1]], [g[2], g[3]]); return !!x && dist(x, a) > 0.15 && dist(x, b) > 0.15 })
  }
  /* ---------- The grid of the data lines (since 0.41.0). All lines of the home lie on ONE grid: points every STEP
     cells, at whole multiples of STEP in plan coordinates, joined level, upright and at 45° (directions 0…7: DX/DY).
     Up to 0.40.3 every room laid its lines by its own rules (along the wall of its passage, around corners of the
     room) – lines of neighbouring rooms did not fit together and a slanted wall was cut. */
  const STEP = 0.5
  const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1]
  const DIRS = [5, 6, 7, 4, -1, 0, 3, 2, 1]      // direction by the step in rows and columns: (row + 1) * 3 + column + 1
  // what a turn by 0°, 45°, 90° and 135° costs – a line turns rarely and never back. 0.35, 1, 5 up to 0.42.0: a jog
  // aside and back (two turns of 45°) cost less than a few cells near a wall, so lines dodged instead of running
  // straight on (wish of the operator: simpler routes, fewer kinks)
  const BEND = [0, 1, 2, 8]
  // what a point outside the outline costs (30–40 before 0.42.0): any way round inside is cheaper; a device in the
  // garden still finds its door
  const RT_OUTSIDE = 400
  const turnOf = (a, b) => ((b - a + 12) % 8) - 4   // the turn from direction a to b in steps of 45° (-4…3)
  // The direction of the step from grid point a to its neighbour b.
  const dirOf = (G, a, b) => DIRS[(Math.floor(b / G.nx) - Math.floor(a / G.nx) + 1) * 3 + b % G.nx - a % G.nx + 1]
  /* The grid of a floor: `pen` = what it costs to step onto a point – on a wall as much as crossing one (WALL), close
     to a wall much, near it a little (a line keeps away from walls and never runs along one), outside the home very
     much (a line stays in the home; a device in the garden still finds its door); `clear` = how far the nearest
     wall is; `cut` = this step crosses a wall;
     `hub` = the hub that stands here (a line of another hub goes around it). `use` and `lane` are filled by the
     routes: which lines share a step, and where each of them lies in that band (`side`: how far the walls lie to
     either side of a step, rtSide). A very large plan gets a wider grid. */
  function buildGrid(M) {
    let s = STEP
    const count = () => (Math.ceil((M.box[2] - M.box[0] + 4) / s) + 1) * (Math.ceil((M.box[3] - M.box[1] + 4) / s) + 1)
    while (count() > 30000) s *= 2
    const x0 = Math.floor((M.box[0] - 2) / s), y0 = Math.floor((M.box[1] - 2) / s)
    const nx = Math.ceil((M.box[2] + 2) / s) - x0 + 1, ny = Math.ceil((M.box[3] + 2) / s) - y0 + 1, n = nx * ny
    const G = { s, nx, ny, n, pen: new Float32Array(n), cut: new Uint8Array(n * 8), hub: new Array(n), use: {}, lane: {}, side: {},
      cost: new Float64Array(n * 8), from: new Int32Array(n * 8) }
    G.at = i => [(x0 + i % nx) * s, (y0 + Math.floor(i / nx)) * s]
    G.near = p => clamp(Math.round(p[0] / s) - x0, 0, nx - 1) + clamp(Math.round(p[1] / s) - y0, 0, ny - 1) * nx
    // the points around a point of the plan, `r` rows and columns each way
    G.around = (p, r) => {
      const c = G.near(p), col = c % nx, row = Math.floor(c / nx), out = []
      for (let y = Math.max(0, row - r); y <= Math.min(ny - 1, row + r); y++) for (let x = Math.max(0, col - r); x <= Math.min(nx - 1, col + r); x++) out.push(x + y * nx)
      return out
    }
    const clear = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const p = G.at(i)
      let least = 9
      for (const g of M.solid) least = Math.min(least, dist(p, segPoint(p, g)))
      clear[i] = least
      // (outside is outside since 0.42.0: up to 0.41.0 a point up to 0.3 beyond the outline counted as inside, so a
      // line could run along the outer side of a wall between two doors)
      const inside = M.faces.some(f => inPoly(f.poly, p) || dist(wallPoint(f.poly, p), p) < 0.05)
      // (near a wall 0.15 since 0.43.0, 0.5 before: a door near the corner of a room sent its lines aside right
      // behind it, away from the wall they then ran along)
      G.pen[i] = (least < 0.12 ? WALL : least < 0.45 ? 3 : least < 0.95 ? 0.15 : 0) + (inside ? 0 : RT_OUTSIDE)
    }
    for (let i = 0; i < n; i++) {
      if (clear[i] > s * 1.5) continue
      const a = G.at(i), col = i % nx, row = Math.floor(i / nx)
      for (let d = 0; d < 8; d++) {
        const x = col + DX[d], y = row + DY[d]
        if (x < 0 || y < 0 || x >= nx || y >= ny) continue
        const b = G.at(x + y * nx)
        if (M.solid.some(g => crossing(a, b, [g[0], g[1]], [g[2], g[3]]))) G.cut[i * 8 + d] = 1
      }
    }
    /* Doors and passages (since 0.42.0, wish of the operator): a line passes one only through its middle and at a
       right angle – along the grid line nearest its middle, in the direction of the grid nearest its normal (`door`;
       `doorIn` for the state that arrives through it); every other step through the opening counts as a wall. The
       steps through it and one straight on at each side are its passage (`gate`: the number of the opening, `wide`:
       half its width), where the lines lie around its middle (`shift`: how far the middle lies beside the grid line,
       to the side N of the direction 0…3 of the step). An opening too narrow for the grid (no grid line crosses it
       0.04 or more inside its jambs) keeps the old rule. */
    G.door = new Uint8Array(n * 8); G.doorIn = new Uint8Array(n * 8); G.gate = {}; G.shift = {}; G.wide = {}
    const next = (i, d) => { const x = i % nx + DX[d], y = Math.floor(i / nx) + DY[d]; return x < 0 || y < 0 || x >= nx || y >= ny ? -1 : x + y * nx }
    const block = (i, d) => { const j = next(i, d); if (j >= 0) { G.cut[i * 8 + d] = 1; G.cut[j * 8 + (d + 4) % 8] = 1 } }
    ;(M.gaps || []).forEach((o, k) => {
      const L = dist(o.a, o.b), t = [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L], c = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2]
      const e = dirTo([0, 0], [-t[1], t[0]]) % 4, seg = [o.a[0], o.a[1], o.b[0], o.b[1]], hits = [], along = []
      for (const i of G.around(c, Math.ceil(L / 2 / s) + 2)) for (let d = 0; d < 4; d++) {
        const j = next(i, d)
        if (j < 0) continue
        const a = G.at(i), b = G.at(j), x = crossing(a, b, o.a, o.b)
        if (x) hits.push({ i, j, d, off: Math.abs((x[0] - c[0]) * t[0] + (x[1] - c[1]) * t[1]) })
        else if (dist(a, segPoint(a, seg)) < 0.05 && dist(b, segPoint(b, seg)) < 0.05) along.push([i, d])
      }
      const least = Math.min.apply(null, hits.filter(h => h.d === e).map(h => h.off).concat([Infinity]))
      // (review of 0.42.0: up to 0.1 from the jamb a door of less than 0.7 – one grid line in two – went unhandled,
      // its lines crossed where the grid allowed; a grid point on the opening near its jamb counts as in front of a
      // wall and would cost a wall – it is the way through, so it costs no more than near a wall)
      if (least > L / 2 - 0.04) return
      for (const h of hits) if (h.d === e && h.off <= least + 1e-6) for (const x of [h.i, h.j]) if (dist(G.at(x), segPoint(G.at(x), seg)) < 0.05) G.pen[x] = Math.min(G.pen[x], 3)
      along.forEach(q => block(q[0], q[1]))
      const nl = Math.hypot(DX[e], DY[e]), N = [-DY[e] / nl, DX[e] / nl]
      // ONE grid line passes (where two lie equally near the middle, the first): two would lay two bands on each other.
      // Where a point of it lies on the opening itself, both steps that touch the opening there are the way through.
      const pick = hits.find(h => h.d === e && h.off <= least + 1e-6)
      for (const h of hits) {
        if (h !== pick && !(h.d === e && h.off <= least + 1e-6 && (h.i === pick.j || h.j === pick.i))) { block(h.i, h.d); continue }
        G.door[h.i * 8 + e] = 1; G.door[h.j * 8 + e + 4] = 1; G.doorIn[h.j * 8 + e] = 1; G.doorIn[h.i * 8 + e + 4] = 1
        // the step straight in front of it on either side leads only into it: a line that comes that far goes
        // through (one that turned away there took a place in the band of the door without passing it – the band
        // then lay beside the middle)
        G.doorIn[h.i * 8 + e] = 1; G.doorIn[h.j * 8 + e + 4] = 1
        const a = G.at(h.i), shift = (c[0] - a[0]) * N[0] + (c[1] - a[1]) * N[1]
        for (const pq of [[h.i, h.j], [next(h.i, e + 4), h.i], [h.j, next(h.j, e)]]) {
          const key = pq[0] * 4 + e
          if (pq[0] >= 0 && pq[1] >= 0 && !G.cut[pq[0] * 8 + e] && G.gate[key] == null) { G.gate[key] = k; G.shift[key] = shift; G.wide[key] = L / 2 }
        }
      }
    })
    // (only the hubs of this floor: a hub of another floor stands nowhere here)
    for (const h of M.list) if (h.hub && !h.zb) for (const i of G.around([h.x, h.y], 2)) if (dist(G.at(i), [h.x, h.y]) < 0.8) G.hub[i] = h.id
    G.clear = clear
    return G
  }
  /* The cheapest way over the grid from one of the `seeds` ({s: point * 8 + direction, c: cost so far}) to the tree of
     a line (`net`: `far` = way from a point of the tree to its hub, -1 = not in the tree; `par` = the next point
     towards the hub). A way pays its length, every turn (BEND), walls and the outside (`pen`, `cut`) – and less where
     lines already run: about a third on a step a line of the same hub uses, a little less on any other line. So lines
     gather into bands instead of each going its own way. It ends where it first meets the tree – at the point from
     which the rest of the way, along the tree, is short. `own` = a hub the way may start at. Returns the points of
     the way and the seed it began with, or null. */
  function seek(G, net, seeds, own) {
    const cost = G.cost, from = G.from, nx = G.nx, hc = [], hs = []
    cost.fill(Infinity); from.fill(-1)
    // add a state to the heap
    const push = (c, s) => {
      let k = hc.length
      hc.push(c); hs.push(s)
      while (k > 0) { const p = (k - 1) >> 1; if (hc[p] <= c) break; hc[k] = hc[p]; hs[k] = hs[p]; k = p }
      hc[k] = c; hs[k] = s
    }
    // take the cheapest state off the heap
    const pop = () => {
      const top = hs[0], c = hc.pop(), s = hs.pop(), n = hc.length
      if (!n) return top
      let k = 0
      for (;;) {
        let m = 2 * k + 1
        if (m >= n) break
        if (m + 1 < n && hc[m + 1] < hc[m]) m++
        if (hc[m] >= c) break
        hc[k] = hc[m]; hs[k] = hs[m]; k = m
      }
      hc[k] = c; hs[k] = s
      return top
    }
    for (const q of seeds) if (q.c < cost[q.s]) { cost[q.s] = q.c; push(q.c, q.s) }
    let best = Infinity, end = -1
    while (hc.length) {
      const c = hc[0], s = pop()
      if (c > cost[s]) continue
      if (c >= best) break
      const i = s >> 3, d = s & 7
      if (net.far[i] >= 0) {
        // the way on from here along the tree (at its root: the way into the riser, `rootDir`); a turn right at a door
        // costs as much as turning back
        const on = net.par[i] < 0 ? net.rootDir : dirOf(G, i, net.par[i]), t = on == null ? 0 : Math.abs(turnOf(d, on))
        const total = c + (t > 3 ? 9 : BEND[t]) + (t && (G.doorIn[s] || G.door[i * 8 + on]) ? 9 : 0) + net.far[i] * 0.25
        if (total < best) { best = total; end = s }
        continue
      }
      const col = i % nx, row = (i - col) / nx
      for (let e = 0; e < 8; e++) {
        const t = Math.abs(turnOf(d, e)), x = col + DX[e], y = row + DY[e]
        if (t > 3 || x < 0 || y < 0 || x >= nx || y >= G.ny) continue
        // through a door only straight on: straight into it, straight out of it (since 0.42.0)
        if (t && (G.doorIn[s] || G.door[i * 8 + e])) continue
        const j = x + y * nx, u = G.use[e < 4 ? i * 4 + e : j * 4 + e - 4], h = G.hub[j]
        // (0.35 and 0.7 since 0.43.0, 0.5 and 0.8 before: the lines of one hub keep to one trunk per direction)
        const share = !u ? 1 : u.some(o => o.hubId === net.hubId) ? 0.35 : 0.7
        const next = c + (e & 1 ? 1.4142 : 1) * G.s * share + BEND[t] + G.pen[j] + (G.cut[i * 8 + e] ? WALL : 0) + (h && h !== net.hubId && h !== own ? 6 : 0)
        if (next < cost[j * 8 + e]) { cost[j * 8 + e] = next; from[j * 8 + e] = s; push(next, j * 8 + e) }
      }
    }
    if (end < 0) return null
    const nodes = []
    let seed = end
    for (let s = end; s >= 0; s = from[s]) { nodes.unshift(s >> 3); seed = s }
    // A way that comes back to a point it passed (it went round to meet a door head-on) is cut short there: a line
    // never runs in a loop – and its tree would run in a circle (the first build of 0.42.0 hung on that).
    for (let k = 0; k < nodes.length; k++) { const m = nodes.lastIndexOf(nodes[k]); if (m > k) nodes.splice(k, m - k) }
    return { nodes, seed }
  }
  // Is every step from this grid point closed (a point in a door or passage beside the one grid line that passes it)?
  // A line never starts there (since 0.42.0: it went through the wall beside the door).
  function rtStuck(G, j) {
    for (let d = 0; d < 8; d++) if (!G.cut[j * 8 + d]) return false
    return true
  }
  /* Where the line of a device on the floor (or of a hub) may step onto the grid: the points around it in its room,
     each reached along the directions of the grid (`pts`, from the device to the point) without crossing a wall. */
  function floorSeeds(G, M, n) {
    const F = n.foot, seeds = []
    for (const j of G.around(F, 1)) {
      const p = G.at(j)
      if (G.pen[j] >= WALL || rtStuck(G, j) || (n.face && !inPoly(n.face.poly, p))) continue
      for (const way of doglegs(F, p)) {
        const pts = tidy(way)
        if (pts.some((q, k) => k && M.blocked(pts[k - 1], q))) continue
        const c = pts.reduce((sum, q, k) => sum + (k ? dist(pts[k - 1], q) : 0), 0) + (pts.length > 2 ? BEND[1] : 0) + G.pen[j]
        if (pts.length > 1) seeds.push({ s: j * 8 + dirTo(pts[pts.length - 2], p), c, pts })
        else for (let d = 0; d < 8; d++) seeds.push({ s: j * 8 + d, c, pts })
      }
    }
    if (seeds.length) return seeds
    const j = G.near(F), p = G.at(j)
    for (let d = 0; d < 8; d++) seeds.push({ s: j * 8 + d, c: dist(F, p), pts: [F, p] })
    return seeds
  }
  /* Where the line of a ceiling device (lamp, smoke detector) comes down (since 0.41.0): at the wall nearest to it,
     at a place a line of the grid meets head-on – the line runs straight at the wall and climbs it there; it never
     follows the wall first. Returns the place at the wall and the one seed that leads away from it, or null (no wall
     in sight: the line starts below the device). */
  function wallSeeds(G, M, n) {
    const D = [n.x, n.y]
    let W = null, seg = null, least = 1e9
    for (const g of M.solid) { const q = segPoint(D, g), d = dist(D, q); if (d < least && !M.blocked(D, q)) { least = d; W = q; seg = g } }
    if (!W) return null
    const gl = Math.hypot(seg[2] - seg[0], seg[3] - seg[1]) || 1
    const nrm = least > 0.01 ? [(D[0] - W[0]) / least, (D[1] - W[1]) / least] : [-(seg[3] - seg[1]) / gl, (seg[2] - seg[0]) / gl]
    const into = dirTo(nrm, [0, 0]), ul = Math.hypot(DX[into], DY[into]), ux = DX[into] / ul, uy = DY[into] / ul
    let best = null
    for (const j of G.around([W[0] + nrm[0] * 0.75, W[1] + nrm[1] * 0.75], 2)) {
      const p = G.at(j)
      if (G.pen[j] >= 3 || rtStuck(G, j) || (n.face && !inPoly(n.face.poly, p))) continue
      const hit = crossing(p, [p[0] + ux * 3, p[1] + uy * 3], [seg[0], seg[1]], [seg[2], seg[3]])
      if (!hit || M.blocked(p, hit)) continue
      const score = dist(hit, W) + 0.4 * dist(p, hit)
      if (!best || score < best.score) best = { score, j, hit, p }
    }
    return best && { wall: best.hit, seeds: [{ s: best.j * 8 + (into + 4) % 8, c: dist(best.p, best.hit), pts: [best.hit, best.p] }] }
  }
  // Does a node hang from the ceiling (a lamp by its fixture, any other device from LG_HANG_M up)?
  const hangs = n => n.lg ? n.lg.hang : n.z - n.zb >= LG_HANG_M * UNIT - 0.005
  /* The way of a data line between its device and the floor (since 0.43.0 by the height of a lamp; before, part of
     lay()): a device at the ceiling – a smoke detector, a lamp that hangs (lgFixture `hang`) – climbs from the device
     to the ceiling, crosses it to its wall and comes down there (`climb`); a lamp that stands is reached from the floor
     and its line ends at its height – a floor lamp along its pole. `n.way` = what lay() laid ({flat: on the floor from
     its foot, tail: at the hub}); sets n.climb (drawn with the line), n.flat and n.path. A lamp set below LG_HANG_M in
     "Höhen einstellen" keeps the way laid for the ceiling until it is saved: down at the lamp, then along the floor
     to where its line leaves the wall. */
  function stemOf(n) {
    const flat = n.way.flat, f = n.lg, wall = !!n.ceil && !!n.wall && flat.length > 2
    let down = [[n.x, n.y, n.z], [n.x, n.y, ZF]]
    n.climb = null; n.flat = flat
    if (wall && hangs(n)) {
      const top = doglegs([n.x, n.y], n.wall)[0].map(q => [q[0], q[1], H])
      n.climb = down = roundPath([[n.x, n.y, n.z]].concat(top, [[n.wall[0], n.wall[1], ZF], [flat[1][0], flat[1][1], ZF]]), 0.4)
      n.flat = flat.slice(1)
    } else if (wall) {
      n.climb = lift(doglegs([n.x, n.y], n.wall)[0], ZF)
      down = [[n.x, n.y, n.z]].concat(n.climb)
    } else if (f && f.form === 'floor') {
      down = roundPath([[f.src[0], f.src[1], n.z], [f.base[0], f.base[1], n.zb + f.z * 0.72], [f.base[0], f.base[1], ZF]], 0.5).concat([[flat[0][0], flat[0][1], ZF]])
    }
    n.path = measured(down.concat(lift(n.flat, ZF).slice(1), n.way.tail))
  }
  /* Where the lines of a riser step onto the grid on this floor (since 0.42.0): a grid point in front of its place in
     the wall – head-on where it can – on the side of the wall where most of the lines it serves start (`targets`:
     nodes with `face`). Returns {j, p, dir (from p into the wall), seeds (for a line that starts at the riser)} or null. */
  function rtFoot(G, M, s, targets) {
    // the walls the riser stands in (more than one where walls meet): a line leaves it along the normal of one of them
    const nrms = M.solid.filter(w => dist(s, segPoint(s, w)) < 0.6).map(w => { const l = Math.hypot(w[2] - w[0], w[3] - w[1]) || 1; return [-(w[3] - w[1]) / l, (w[2] - w[0]) / l] })
    let best = null
    for (const j of G.around(s, 3)) {
      const p = G.at(j), v = [p[0] - s[0], p[1] - s[1]], l = Math.hypot(v[0], v[1]), face = M.faces.find(f => inPoly(f.poly, p))
      if (!face || l < 0.35 || l > 1.6 || G.clear[j] < 0.4 || G.pen[j] >= WALL || M.blocked(p, s)) continue
      // never along a wall on the way into it
      if ([0.25, 0.5, 0.75].some(t => { const q = [mix(p[0], s[0], t), mix(p[1], s[1], t)]; return dist(q, s) > 0.3 && M.solid.some(w => dist(q, segPoint(q, w)) < 0.15) })) continue
      // how far the way from the wall to the point is from head-on (the wall it leaves must lie across it)
      let off = nrms.length ? Infinity : 0
      for (const nr of nrms) if (Math.abs(v[0] * nr[0] + v[1] * nr[1]) >= 0.35) off = Math.min(off, Math.abs(v[0] * nr[1] - v[1] * nr[0]))
      if (off === Infinity) continue
      const score = off * 6 + Math.abs(l - 0.75) - 10 * targets.filter(n => n.face === face).length + 0.01 * targets.reduce((sum, n) => sum + dist(p, [n.x, n.y]), 0)
      if (!best || score < best.score) best = { score, j, p }
    }
    if (!best) return null
    const out = dirTo(s, best.p)
    return { j: best.j, p: best.p, dir: (out + 4) % 8, seeds: [{ s: best.j * 8 + out, c: dist(s, best.p), pts: [s, best.p] }] }
  }
  // Does the straight way a → b cut a solid piece of the floor shown anywhere (also at its ends)?
  const rtHit = (M, a, b) => M.solid.some(g => !!crossing(a, b, [g[0], g[1]], [g[2], g[3]]))
  /* How badly a path on the floor leaves the home (since 0.42.0): how long it runs outside the outline, and one for
     every piece that cuts a wall (the first and the last piece may start and end at one: a window, a riser). By
     length, not by pieces (review): a rounded path has many more pieces than its plain way, so a line that rightly
     runs outside (a device in the garden, a plan whose walls close no room yet) lost its place in the band. */
  function rtOut(M, pts) {
    const bad = { len: 0, cuts: 0 }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]
      let out = 0
      if (M.rtPolys.length) for (let k = 0; k <= 4; k++) if (!rtIn(M.rtPolys, [mix(a[0], b[0], k / 4), mix(a[1], b[1], k / 4)], 0.05)) out++
      bad.len += out / 5 * dist(a, b)
      if (i === 1 || i === pts.length - 1 ? M.blocked(a, b) : rtHit(M, a, b)) bad.cuts++
    }
    return bad
  }
  // Is the path `o` no worse than its plain way `b` (rtOut of both)? A line that rightly runs outside may run a little
  // more or less of it in its band: 0.1 more is no harm.
  const rtNoWorse = (o, b) => o.cuts <= b.cuts && o.len <= b.len + (b.len ? 0.1 : 0)
  /* A line crosses a door or passage at a right angle to its wall (review of 0.42.0): the grid knows eight directions,
     so through an opening in a slanted wall (not at a multiple of 45°) the line crossed up to 22.5° askew. There its
     piece through the opening turns square to the wall 0.4 before it and back 0.4 after it. */
  function rtSquare(M, pts) {
    const out = pts.slice(0, 1)
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = dist(a, b), t = [(b[0] - a[0]) / (l || 1), (b[1] - a[1]) / (l || 1)], adds = []
      for (const o of l > 0.2 ? M.gaps || [] : []) {
        const x = crossing(a, b, o.a, o.b), L = dist(o.a, o.b)
        if (!x) continue
        const n = [-(o.b[1] - o.a[1]) / L, (o.b[0] - o.a[0]) / L], cos = t[0] * n[0] + t[1] * n[1], sg = cos < 0 ? -1 : 1
        const r = Math.min(0.4, 0.45 * dist(a, x), 0.45 * dist(x, b))
        // (square already – within about 1° –, a line nearly along the opening, or no room to turn: as it is)
        if (Math.abs(cos) > 0.9998 || Math.abs(cos) < 0.7 || r < 0.04) continue
        adds.push({ at: dist(a, x), pts: [[x[0] - n[0] * sg * r, x[1] - n[1] * sg * r], [x[0] + n[0] * sg * r, x[1] + n[1] * sg * r]] })
      }
      adds.sort((p, q) => p.at - q.at).forEach(o => out.push(o.pts[0], o.pts[1]))
      out.push(b)
    }
    return out
  }
  /* A path on the floor without pieces of 0.05 or less (since 0.43.0): where such a piece lies between two others –
     left where the places of a line in three bands nearly meet – its neighbours meet where their lines cross, so
     both keep their direction. (tidy() dropped one of its points, and the next piece ran askew – through a door up
     to about 1°.) */
  function rtTidy(raw) {
    const pts = raw.slice()
    for (let i = 1; i < pts.length; i++) {
      if (span(pts[i - 1], pts[i]) > 0.05) continue
      const a = pts[i - 2], b = pts[i - 1], c = pts[i], d = pts[i + 1]
      let x = null
      if (a && d) {
        const u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - c[0], d[1] - c[1]], den = u[0] * v[1] - u[1] * v[0]
        if (Math.abs(den) > 1e-9) { const t = ((c[0] - a[0]) * v[1] - (c[1] - a[1]) * v[0]) / den; x = [a[0] + u[0] * t, a[1] + u[1] * t] }
      }
      if (x && dist(x, b) < 0.1 && dist(x, c) < 0.1) pts.splice(i - 1, 2, x)
      else pts.splice(i, 1)
      i--
    }
    return pts
  }
  /* Round the corners of a data line on the floor (since 0.42.0; roundPath before): no curve reaches into a door or
     passage the line passes – there it crosses straight and at a right angle – and a curve that would leave the home
     or cut a wall gets a smaller radius, down to a sharp corner. (Up to 0.41.0 a curve of a line around the corner of
     a notch in the outline could cut through the outside.) */
  function rtRound(M, raw, r) {
    const pts = rtTidy(raw)
    if (pts.length < 3) return pts
    const gates = pts.map((b, i) => i ? (M.gaps || []).map(o => crossing(pts[i - 1], b, o.a, o.b)).filter(Boolean) : [])
    const out = [pts[0]]
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1], la = dist(a, b), lc = dist(b, c), free = rtIn(M.rtPolys, b, 0.05)
      let rr = Math.min(r, la / 2, lc / 2), curve = null
      for (const x of gates[i].concat(gates[i + 1])) rr = Math.min(rr, Math.max(0, dist(x, b) - 0.35))
      for (let k = 0; k < 4 && rr > 0.03 && !curve; k++, rr /= 2) {
        const p1 = [b[0] + (a[0] - b[0]) / la * rr, b[1] + (a[1] - b[1]) / la * rr], p2 = [b[0] + (c[0] - b[0]) / lc * rr, b[1] + (c[1] - b[1]) / lc * rr], q = []
        for (let m = 0; m <= 6; m++) { const t = m / 6, u = 1 - t; q.push([u * u * p1[0] + 2 * u * t * b[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * b[1] + t * t * p2[1]]) }
        if (!free || q.every((p, m) => rtIn(M.rtPolys, p, 0.05) && (!m || !rtHit(M, q[m - 1], p)))) curve = q
      }
      if (curve) out.push.apply(out, curve)
      else out.push(b)
    }
    out.push(pts[pts.length - 1])
    return out
  }
  // Cut a path where it enters the rim of a hub at c – at its end (with `atStart`: at its start): a line ends at the rim.
  function rtRim(pts, c, atStart) {
    const p = atStart ? pts.slice().reverse() : pts, i = p.findIndex((q, k) => k > 0 && dist(q, c) < RIM)
    let out = p
    if (i > 0) {
      const a = p[i - 1], b = p[i], t = clamp((dist(a, c) - RIM) / (dist(a, c) - dist(b, c) || 1), 0, 1)
      out = p.slice(0, i).concat([[mix(a[0], b[0], t), mix(a[1], b[1], t)]])
    }
    return atStart ? out.reverse() : out
  }
  // A straight line of steps that lines use (`keys`, in order) cut into runs (since 0.43.0): one run from end to end,
  // unless it passes more than one door or passage – a further one begins a new run at its first step.
  function rtRuns(G, keys) {
    const runs = [[]]
    let gate = null
    for (const k of keys) {
      const g = G.gate[k]
      if (g != null && gate != null && g !== gate) runs.push([])
      if (g != null) gate = g
      runs[runs.length - 1].push(k)
    }
    return runs
  }
  // How far the walls lie to either side of a step (`key` = grid point × 4 + direction 0…3): [to the side N, to the
  // other side], the least of its two ends and its middle, looked for up to 2 cells; worked out once per step.
  function rtSide(G, M, key) {
    if (G.side[key]) return G.side[key]
    const d = key % 4, a = G.at(Math.floor(key / 4)), l = Math.hypot(DX[d], DY[d]), N = [-DY[d] / l, DX[d] / l], out = [2, 2]
    for (const t of [0, 0.5, 1]) {
      const p = [a[0] + DX[d] * G.s * t, a[1] + DY[d] * G.s * t]
      for (let k = 0; k < 2; k++) {
        const q = [p[0] + N[0] * (k ? -2 : 2), p[1] + N[1] * (k ? -2 : 2)]
        for (const g of M.solid) { const x = crossing(p, q, [g[0], g[1]], [g[2], g[3]]); if (x) out[k] = Math.min(out[k], dist(p, x)) }
      }
    }
    return (G.side[key] = out)
  }
  /* The tracks of the lines in one run of steps (since 0.43.0; `band[key]` = the lines of a step in their order
     across it) into G.lane: every line one track for the whole run, ordered by where it lies on average; the lines
     that pass the door of the run lie around its middle (G.shift), the others beside them. Where the run is too
     narrow anywhere – in the door (G.wide), between walls to its sides (`rtSide`) – the whole band draws together,
     so that it keeps 0.1 from them on every step without stepping aside. */
  function rtLanes(G, M, band, run) {
    const sum = {}, count = {}, at = {}, thru = {}, low = [], high = []
    let door = -1
    for (const key of run) {
      const all = band[key]
      if (door < 0 && G.gate[key] != null) door = key
      all.forEach((x, n) => { sum[x.i] = (sum[x.i] || 0) + (all.length > 1 ? n / (all.length - 1) : 0.5); count[x.i] = (count[x.i] || 0) + 1 })
    }
    const shift = door < 0 ? 0 : G.shift[door]
    const ids = Object.keys(sum).map(Number).sort((x, y) => sum[x] / count[x] - sum[y] / count[y] || x - y)
    // in a door only the lines that pass it lie around its middle; one that only comes up to it (it meets its tree
    // there) takes a track beside them, on its side of the band
    if (door >= 0) for (const key of run) if (G.door[Math.floor(key / 4) * 8 + key % 4]) band[key].forEach(x => { thru[x.i] = 1 })
    const mid = door >= 0 ? ids.filter(id => thru[id]) : ids
    if (door >= 0) { let seen = 0; for (const id of ids) { if (thru[id]) seen++; else (seen * 2 < mid.length ? low : high).push(id) } }
    mid.forEach((id, n) => { at[id] = n - (mid.length - 1) / 2 })
    low.reverse().forEach((id, q) => { at[id] = -((mid.length - 1) / 2 + 1 + q) })
    high.forEach((id, q) => { at[id] = (mid.length - 1) / 2 + 1 + q })
    // how far the band may spread: on every step each of its lines keeps 0.1 from what bounds it there – the jambs
    // around the middle of a door, elsewhere the walls to either side of the grid line (the band lies `shift` beside
    // it). Measured sideways, so a wall the run heads for (it turns there) does not draw it together; the cheap
    // round clearance (G.clear) first, the side only where that one is too small.
    let f = 1
    for (const key of run) {
      const a = Math.floor(key / 4), b = a + DX[key % 4] + DY[key % 4] * G.nx, gate = G.gate[key] != null
      const near = (gate ? G.wide[key] : Math.min(G.clear[a], G.clear[b]) - Math.abs(shift)) - 0.1
      let side = null
      for (const x of band[key]) {
        const o = at[x.i] * PITCH
        if (!o || Math.abs(o) <= near) continue
        if (gate) { f = Math.min(f, near / Math.abs(o)); continue }
        side = side || rtSide(G, M, key)
        f = Math.min(f, (o > 0 ? side[0] - 0.1 - shift : side[1] - 0.1 + shift) / Math.abs(o))
      }
    }
    const pitch = PITCH * clamp(f, 0.15, 1)
    for (const key of run) { const lane = G.lane[key] = {}; band[key].forEach(x => { lane[x.i] = at[x.i] * pitch + shift }) }
  }
  /* The data lines, laid like the traces of a circuit board – on the floor. Every hub has one line per kind of device
     (one for the lamps, one for the thermostats, …; since 0.40.1), every device branches off the line of its kind,
     and from every hub a line leads on to ComfyOS (`M.back`).
     Since 0.41.0 all of them are routed on one grid (`buildGrid`, `seek`): level, upright or at 45°, through doors
     and passages, never through a wall (only where no door leads at all), away from walls and around other hubs. A
     line is a tree: device by device – the nearest first – finds the cheapest way to what is already laid.
     Lines that share a step lie side by side as one band around the grid line (`G.lane`), each on one track along a
     whole straight run. Their order
     in the band follows where they go: of two lines that run the same way, the one that turns off to the left
     further on lies on the left – so they part without crossing; lines to the same hub keep one fixed order (by
     kind); lines that run against each other keep to their right, like traffic.
     Every device still has a path of its own (what travels needs it) – the paths of one kind lie exactly on each
     other from where they meet. A device on the ceiling comes down the wall it faces (`wallSeeds`). */
  function buildRoutes(st, M) {
    const tethers = st.plan.tethers || {}, core = M.nodes[HO.hubs.CORE], G = M.grid = buildGrid(M), nets = {}, roots = {}
    const here = M.floor.level || 0, feet = {}, riserOf = hub => (M.rtRiser && M.rtRiser[hub.id]) || null
    M.rtPolys = M.faces.map(f => f.poly)
    // Where the lines of a hub of another floor meet its riser on this floor (rtFoot; asked for once every line is known).
    const footOf = hub => {
      if (feet[hub.id] !== undefined) return feet[hub.id]
      const targets = M.lines.filter(L => L.hubId === hub.id).concat(core && core !== hub && !core.zb ? [core] : [])
      return (feet[hub.id] = hub.gate ? rtFoot(G, M, hub.gate, targets) : null)
    }
    // The grid point the lines of a hub end at: the free one nearest to it – for a hub of another floor the one in
    // front of its riser.
    const rootOf = hub => {
      if (roots[hub.id] != null) return roots[hub.id]
      const ft = footOf(hub)
      if (ft) return (roots[hub.id] = ft.j)
      const at = hub.gate || rtSnap(M.rtPolys, [hub.x, hub.y], 0)
      let best = G.near(at), least = Infinity
      for (const j of G.around(at, 1)) { const c = G.pen[j] + dist(G.at(j), at) + (rtStuck(G, j) ? WALL : 0); if (c < least) { least = c; best = j } }
      return (roots[hub.id] = best)
    }
    // The line of one kind of device to a hub (made when first asked for): its tree on the grid and what hangs on it.
    const netOf = (hub, kind) => {
      const key = hub.id + '|' + kind
      if (nets[key]) return nets[key]
      const net = nets[key] = { key, kind, hub, hubId: hub.id, par: new Int32Array(G.n).fill(-1), far: new Float32Array(G.n).fill(-1), lines: [] }
      // to a hub of another floor: its riser, and where the line ends here – at the riser's place in the wall (to a
      // hub behind the outer wall: at the wall)
      net.run = hub.gate ? riserOf(hub) : null
      net.end = hub.gate || rtSnap(M.rtPolys, [hub.x, hub.y], 0)
      return net
    }
    // Every device gets the line to its hub. A group whose members hang on different hubs gets one line to each of
    // them (since 0.41.0; before, all of its members reported over the hub of the first): the first is the group's
    // node itself, every other one a line of its own at the same place (`of` = the group). `M.lineOf` tells for every
    // device the line its dots travel on.
    for (const n of M.list) {
      if (n.hub) continue
      const mine = {}
      for (const d of n.group ? n.rows : [n.d]) {
        let h = HO.hubs.of(d, tethers, M.hubRows)
        if (!M.nodes[h]) h = HO.hubs.CORE
        const hub = M.nodes[h]
        if (!hub || (hub.zb && !hub.gate)) continue     // (a hub of another floor without a riser here: no way to it)
        if (mine[h]) { M.lineOf[d.id] = mine[h]; continue }
        const L = mine[h] = n.via ? { id: n.id + '@' + h, d, x: n.x, y: n.y, z: n.z, zb: n.zb, face: n.face, lg: n.lg, of: n } : n
        M.lineOf[d.id] = L
        L.hubId = hub.id                 // the node its line ends at (one for all hubs of a group)
        L.via = h                        // the hub itself
        // a floor lamp stands on the floor (0.42.0), and so does every lamp below LG_HANG_M (0.43.0, lgFixture `hang`)
        L.ceil = !!CEILING[d.kind] && !!L.face && hangs(n)
        M.lines.push(L)
        netOf(hub, d.kind || 'device').lines.push(L)
      }
    }
    // The line from every hub on to ComfyOS takes part like a kind of its own. Where the two stand on different floors
    // it goes by the riser of the hub (since 0.42.0; `how`): 'flat' – both here, laid on this floor; 'in' – the hub
    // elsewhere, ComfyOS here: laid from the riser's place here; 'out' – the hub here, ComfyOS elsewhere: here only
    // the feed of the hub; 'by' – both elsewhere: nothing to lay here.
    const trunks = core ? M.list.filter(n => n.hub && n !== core).map(hub => {
      const how = !hub.zb ? (core.zb ? 'out' : 'flat') : !core.zb && hub.gate ? 'in' : 'by', at = how === 'in' ? hub.gate : rtSnap(M.rtPolys, [hub.x, hub.y], 0)
      return { id: 'trunk:' + hub.id, hub, how, run: how === 'flat' ? null : riserOf(hub), x: at[0], y: at[1], z: how === 'in' ? ZF : hub.z, face: hub.face, own: hub.id }
    }) : []
    trunks.forEach(t => { if (t.how === 'flat' || t.how === 'in') netOf(core, '~').lines.push(t) })
    // the feed of every riser of a hub of this floor: from the rim of the hub straight at its wall (laid with the riser)
    const feeds = M.rtFeeds = (M.spine ? M.spine.runs : []).filter(r => r.home === here && r.lv.length > 1 && M.nodes[r.key]).map(r => {
      const hub = M.nodes[r.key]
      return { id: 'feed:' + r.key, hub, run: r, flat: rtRim(roundPath(r.feed, 0.4), [hub.x, hub.y], true) }
    })
    // lay the trees: the lines to ComfyOS first, then hub by hub and kind by kind; in each the nearest device first
    const order = Object.keys(nets).sort((a, b) => (nets[a].kind === '~' ? 0 : 1) - (nets[b].kind === '~' ? 0 : 1) || (a < b ? -1 : 1)).map(k => nets[k])
    order.forEach((net, i) => {
      net.i = i
      const at = net.hub.gate || [net.hub.x, net.hub.y], ft = footOf(net.hub)
      net.far[rootOf(net.hub)] = 0
      net.rootDir = ft ? ft.dir : null         // a line to a riser arrives heading into its wall
      net.lines.sort((a, b) => dist([a.x, a.y], at) - dist([b.x, b.y], at))
      for (const n of net.lines) {
        // a ceiling device comes down its wall; the line of a hub of another floor to ComfyOS starts at its riser
        const rise = n.how === 'in' ? footOf(n.hub) : null
        const down = n.ceil ? wallSeeds(G, M, n) : rise ? { wall: n.hub.gate, seeds: rise.seeds } : null
        n.wall = down ? down.wall : null
        n.foot = n.wall || rtSnap(M.rtPolys, [n.x, n.y], 0)   // (a device just outside: its line starts at the wall)
        const seeds = down ? down.seeds : floorSeeds(G, M, n), got = seek(G, net, seeds, n.own)
        n.start = -1; n.lead = [n.foot]
        if (!got) continue
        n.start = got.nodes[0]
        n.lead = (seeds.filter(q => q.s === got.seed).sort((a, b) => a.c - b.c)[0] || { pts: [n.foot] }).pts
        for (let k = got.nodes.length - 2; k >= 0; k--) {
          const a = got.nodes[k], b = got.nodes[k + 1], d = dirOf(G, a, b), key = d < 4 ? a * 4 + d : b * 4 + d - 4
          net.par[a] = b; net.far[a] = net.far[b] + (d & 1 ? 1.4142 : 1) * G.s
          ;(G.use[key] || (G.use[key] = [])).push(net)
        }
      }
    })
    // Which of two lines that run the same way over a step (from a to b) lies further to the side N: follow both on
    // until they part – the one that turns more towards N lies there; lines that never part keep their fixed order.
    const sideOf = (x, y, a, b) => {
      let prev = a, cur = b
      for (let guard = 0; ; guard++) {
        const xn = x.par[cur], yn = y.par[cur]
        if (xn === yn && xn >= 0 && guard < 5000) { prev = cur; cur = xn; continue }
        const din = dirOf(G, prev, cur), tx = xn < 0 ? 0 : turnOf(din, dirOf(G, cur, xn)), ty = yn < 0 ? 0 : turnOf(din, dirOf(G, cur, yn))
        return tx - ty || x.i - y.i
      }
    }
    // the order of the lines in the band of every step: the lines that run with the step, then those against it
    const band = {}
    for (const key of Object.keys(G.use)) {
      const a = Math.floor(key / 4), d = key % 4, b = a + DX[d] + DY[d] * G.nx
      const fwd = G.use[key].filter(x => x.par[a] === b).sort((x, y) => sideOf(x, y, a, b))
      band[key] = fwd.concat(G.use[key].filter(x => x.par[a] !== b).sort((x, y) => sideOf(x, y, b, a)).reverse())
    }
    /* The place of every line in its band is fixed along a whole straight run (steps in one line, one after the
       other): every line that uses the run anywhere has one track in it – ordered by where it lies in the bands of its
       steps on average – and keeps it from end to end. So a line that joins or leaves moves nobody else aside (the
       first build of 0.41.0 packed every step anew: a band wobbled wherever it grew).
       Since 0.43.0 (wish of the operator: simpler routes) a door or passage (G.gate) and a narrow place no longer
       make a run of their own – each border of such a run set the band anew and every line stepped sideways there
       and back (an S-bend after every door, a band that widened and narrowed). Now the band around the middle of a
       door (G.shift) holds along the whole straight run it lies on, and where the band must draw together to fit
       (into a door: G.wide, between walls: rtSide) it does so along the whole run. A run ends only where a second
       door comes up on the same straight line (`rtRuns`). */
    const done = {}
    for (const first of Object.keys(band)) {
      if (done[first]) continue
      const d = first % 4, step = (DX[d] + DY[d] * G.nx) * 4
      let k = +first
      while (band[k - step]) k -= step
      const keys = []
      for (; band[k]; k += step) { keys.push(k); done[k] = true }
      for (const run of rtRuns(G, keys)) rtLanes(G, M, band, run)
    }
    // Lay the path of one device: from its foot onto the grid, along its tree in its place of every band, to the rim
    // of its hub. The path of a ceiling device comes down its wall and turns onto the floor in a curve.
    const lay = (net, n) => {
      const hub = net.hub, end = net.end, segs = []
      // (a line may run askew into its band from a device on the floor – not from a wall it comes down or a riser,
      // which it leaves head-on, nor from a device in a door or passage, which it leaves square)
      const fan = !n.wall && !(M.gaps || []).some(o => dist(n.foot, segPoint(n.foot, [o.a[0], o.a[1], o.b[0], o.b[1]])) < 0.3)
      for (let i = 1; i < n.lead.length; i++) if (dist(n.lead[i - 1], n.lead[i]) > 0.01) segs.push({ a: n.lead[i - 1], b: n.lead[i], o: 0, d: -1, fan })
      for (let a = n.start, guard = 0; a >= 0 && net.par[a] >= 0 && guard < G.n; a = net.par[a], guard++) {
        const b = net.par[a], d = dirOf(G, a, b), lam = G.lane[d < 4 ? a * 4 + d : b * 4 + d - 4][net.i], o = d < 4 ? lam : -lam
        const last = segs[segs.length - 1]
        if (last && last.d === d && Math.abs(last.o - o) < 1e-6) last.b = G.at(b)
        else segs.push({ a: G.at(a), b: G.at(b), o, d })
      }
      /* The final guard (since 0.42.0): the line in its bands, every corner rounded – checked against the outline and
         the walls. Where it leaves the home or cuts a wall more than its plain way over the grid does (the band moved
         it out, a turn cut a corner), its places in the bands draw in to half, then to none. */
      const rawOf = f => rtSquare(M, (segs.length ? lanePath(f === 1 ? segs : segs.map(q => Object.assign({}, q, { o: q.o * f }))) : [n.foot]).concat([end]))
      const base = rtOut(M, rawOf(0))
      let flat = null
      for (const f of [1, 0.5, 0]) { flat = rtRound(M, rawOf(f), TURN); if (rtNoWorse(rtOut(M, flat), base)) break }
      if (!hub.gate) flat = rtRim(flat, [hub.x, hub.y])
      // to a hub of another floor the dots go on up or down its riser and along its feed to the hub
      const r = net.run, tail = !hub.gate ? [[hub.x, hub.y, hub.z]] : !r ? [[end[0], end[1], hub.zb + ZF], [hub.x, hub.y, hub.z]]
        : rtClimb(r, here, r.home, here).slice(1).concat(lift(r.feed.slice().reverse(), hub.zb + ZF).slice(1), [[hub.x, hub.y, hub.z]])
      // the way between the device and the floor – over the ceiling and down its wall, or up from the floor to a lamp
      // that stands (stemOf, since 0.43.0; a new height in "Höhen einstellen" lays it again from `way`)
      n.way = { flat, tail }
      stemOf(n)
      if (n.run === undefined) n.run = net.run     // (the line of a hub to ComfyOS knows its own riser already)
    }
    for (const net of order) for (const n of net.lines) lay(net, n)
    // every piece of a line once (the lines of one kind lie on each other): drawn in one stroke while nothing travels
    const once = {}
    for (const n of M.lines.concat(feeds)) {
      for (let i = 1; i < n.flat.length; i++) {
        const a = n.flat[i - 1], b = n.flat[i], key = [a[0], a[1], b[0], b[1]].map(v => Math.round(v * 50)).join(',')
        if (!once[key]) { once[key] = 1; M.idle.push([a, b]) }
      }
    }
    // how many pieces of the lines still cut a wall (0 is the aim; the scene carries it as data-sp-cuts for the tests)
    M.cuts = M.idle.filter(g => M.blocked(g[0], g[1])).length
    // The line of a hub to ComfyOS (`M.back`): along this floor, or from the hub by its feed and riser up or down to
    // the floor of ComfyOS (on that floor the dots run straight from the riser to ComfyOS). `flat` is what of it lies
    // on this floor.
    const coreLv = core ? here + Math.round(core.zb / STOREY) : here, fin = core ? [[core.x, core.y, core.z]] : []
    for (const t of trunks) {
      const r = t.run, hub = t.hub, hl = here + Math.round(hub.zb / STOREY), top = [[hub.x, hub.y, hub.z]]
      const feed = r ? lift(r.feed, hub.zb + ZF) : [], to = [[core.x, core.y, core.zb + ZF]].concat(fin)
      let pts = top.concat(fin), flat = []
      if (t.how === 'flat') { pts = top.concat(lift(t.flat, ZF), fin); flat = t.flat }
      else if (r && t.how === 'in') { pts = top.concat(feed, rtClimb(r, hl, here, here).slice(1), lift(t.flat, ZF).slice(1), fin); flat = t.flat }
      else if (r && t.how === 'out') { const f = feeds.find(o => o.run === r); flat = f ? f.flat : []; pts = top.concat(feed, rtClimb(r, here, coreLv, here).slice(1), to) }
      else if (r) pts = top.concat(feed, rtClimb(r, hl, coreLv, here).slice(1), to)
      M.back[hub.id] = { flat, run: t.how === 'flat' ? null : r, path: measured(pts) }
    }
  }
  // Build the model of the scene for the floor shown (`only`: just what the data lines need).
  function build(st, only) {
    const floors = HO.floorplan.floorsOf(st.plan)
    const floor = floors.find(f => f.id === st.floorId) || floors.find(f => !f.level) || floors[0]
    const M = { floors, floor, hubRows: HO.hubs.rows(), rowById: {}, walls: [], faces: [], ghosts: [], opens: [], nodes: {}, list: [],
      memberOf: {}, lineOf: {}, posts: [], pieces: [], lines: [], idle: [], back: {}, sun: sunHours(st.geo), sunKey: sunKey(st) }
    M.things = []; M.shines = []; M.shineOf = {}
    st.devices.concat(M.hubRows).forEach(d => { M.rowById[d.id] = d })
    buildShell(st, M)
    buildSolid(M)
    buildSpine(st, M)
    buildNodes(st, M)
    if (!only) buildThings(M)
    settle(st, M)
    buildRoutes(st, M)
    return M
  }
  // What decides whether the model must be built anew: the plan itself, the floor, which devices and hubs there are.
  const modelKey = st => [st.floorId, st.devices.map(d => d.id + '/' + HO.hubs.owner(d)).join(','), HO.hubs.rows().map(h => h.id).join(',')].join('|')
  // What decides whether sunrise and sunset must be worked out anew: the day and the place.
  const sunKey = st => new Date().toDateString() + '|' + st.geo

  const routeMemo = []
  /* The data lines of one floor for whoever draws them in another way (the floor plan): {idle: the pieces of all lines,
     each once, lines: node or device id → its way on the floor, backs: hub id → its way to ComfyOS}, in plan units – or
     null without a hub on the plan. The last few results are kept: asked again for the same plan it costs a comparison. */
  function routes(o) {
    const text = JSON.stringify(o.plan || {}), rows = (o.devices || []).filter(d => !d.hub)
    const st = { plan: o.plan || {}, devices: rows, rooms: [], floorId: o.floorId || '', geo: null }, key = modelKey(st) + '|' + text
    const known = routeMemo.find(r => r.key === key)
    if (known) return known.out
    st.plan = JSON.parse(text)      // always the stored form, also from the working plan of an editor
    const M = build(st, true), flat = pts => pts.map(p => [p[0], p[1]])
    let out = null
    if (M.list.some(n => n.hub)) {
      out = { idle: M.idle.map(flat), lines: {}, backs: {} }
      for (const L of M.lines) if (L.flat) out.lines[L.id] = flat(L.flat)
      for (const id of Object.keys(M.lineOf)) if (M.lineOf[id].flat) out.lines[id] = flat(M.lineOf[id].flat)
      for (const id of Object.keys(M.back)) if (M.back[id].flat.length > 1) out.backs[id] = flat(M.back[id].flat)
    }
    routeMemo.unshift({ key, out })
    if (routeMemo.length > 6) routeMemo.pop()
    return out
  }

  let mounts = 0      // (each scene names its parts apart)
  /* ---------- Mount the scene into an element. opts: plan, devices, rooms, weather (fx of the weather), geo, marks (what stands at its time on the ring), pad
     (function: pixels the controls of the frame cover), floor (id of the floor shown first), facts (the satellites) and
     callbacks (onFloor, onDevice, onGroup, onRoom, onFact – the dialog openers return their sheet).
     What is shown (update() changes each of them): `ring` (the ring of the day, true), `heat` (the heat map on the floors,
     false; `heatRange` = its scale), `names` (the names of the devices, false), `effects` (lamp light and sound waves; left
     out = the switch "Effekte" of this browser), `still` (compact: the view stands, wheel and finger scroll the page, true).
     `compact`: a small scene for a widget – no satellites, instruments, readout or tools, no drift, no floors pulled apart,
     fewer frames; a tap opens the dialog at once; `floorNav` = buttons for the floor.
     Returns the controller: update(data), signal(liveMessage), fit(), resize(), setFloor(id), pause(on), destroy(). */
  function mount(el, opts) {
    const compact = !!opts.compact
    const st = { ring: opts.ring !== false, heat: !!opts.heat, heatRange: opts.heatRange || null, names: !!opts.names, effects: opts.effects, still: compact && opts.still !== false, plan: opts.plan || {}, devices: opts.devices || [], rooms: opts.rooms || [], weather: opts.weather || null, geo: opts.geo || null,
      facts: opts.facts || [], marks: opts.marks || [], flows: [], floorId: opts.floor || '', sel: null, planRef: null, planSig: '', key: '' }
    // (compact, everything but the canvas and the names lives in a box outside the page: nothing of it is shown or written)
    const kit = compact ? document.createElement('div') : el
    if (compact) el.innerHTML = '<canvas class="sp-canvas" aria-hidden="true"></canvas><div class="sp-labels"></div>' + HO.floorplan.FRAME_HTML
    el.classList.toggle('sp-compact', compact)
    kit.innerHTML = `${compact ? '' : '<canvas class="sp-canvas" aria-hidden="true"></canvas><div class="sp-labels"></div>'}<div class="sp-sats"></div><div class="sp-tags" aria-hidden="true"></div>
      <div class="sp-inst sp-inst-l" aria-live="off"></div><div class="sp-inst sp-inst-r" aria-live="off"></div>
      <div class="sp-floors"></div><div class="sp-read hidden" role="region" aria-label="Auswahl" aria-live="polite"></div>
      <p class="sp-hint hidden"></p>`
    const canvas = el.querySelector('canvas'), ctx = canvas.getContext('2d'), labels = el.querySelector('.sp-labels')
    const instL = kit.querySelector('.sp-inst-l'), instR = kit.querySelector('.sp-inst-r'), read = kit.querySelector('.sp-read')
    const floorsBox = kit.querySelector('.sp-floors'), hint = kit.querySelector('.sp-hint'), sats = kit.querySelector('.sp-sats'), tags = kit.querySelector('.sp-tags')
    // compact: title, wind, legend and buttons are the frame of the floor plan widget
    const pills = compact ? HO.floorplan.homeFrame(el, d => { const f = M && M.floors[M.floors.indexOf(M.floor) + d]; if (f) setFloor(f.id) }) : null
    let edges = { top: 44, right: 8, bottom: 8, left: 8 }, aimed = null, turned = null     // what the frame covers, the room its title names, the turn of its wind arrow
    const low = !!(HO.perf && HO.perf.low), phone = () => el.clientWidth < 700
    // the view the scene opens with: from the front left on a wide screen; on a phone a wide home turns its long
    // side into the depth, so that it fills the upright screen
    // (a widget by the shape of its frame)
    const upright = () => compact ? el.clientHeight > el.clientWidth * 1.1 : phone()
    const home = () => compact ? { yaw: upright() && M && M.wide ? -Math.PI / 2 + 0.4 : upright() ? -0.32 : -0.5, el: upright() ? 1 : 0.86, zoom: 1, tx: 0, ty: 0 } : ({ yaw: !phone() ? -0.5 : M && M.wide ? -Math.PI / 2 + 0.4 : -0.32, el: phone() ? 0.95 : 0.74, zoom: 1, tx: 0, ty: 0 })
    let M = null, W = 0, Ht = 0, dpr = 1, raf = 0, alive = true, paused = false, dirty = true, last = 0, lastDraw = 0, touched = -1e9, drift = 0, driftT = 0
    let cam = home(), goal = home(), shift = 0, view = { cx: 0, cy: 0, s: 1 }, camSig = '', fitS = 1, farS = 1, midY = 0.5
    let unit = 1, close = 0, hover = null   // the size of dots and marks in this scale, how near the eye is (0…1: devices show their glyph), the node under the pointer
    let panel = 0   // pixels the panel of the heights takes on a phone
    let boom = 0, boomGoal = 0, lift = 0, floorPick = 0, wheelAt = 0   // the floors pulled apart (0…1), the height the eye follows, the floor pointed at
    let subs = {}   // the models of the other floors, built when the floors are first pulled apart
    let fresh = 1   // a floor was just opened (0 → 1): its walls and devices grow up from the floor, light and lines fade in
    let spin = 0, satHold = false, satLast = 0   // the satellites: how far they have circled, a pointer or the keyboard is on them
    const satAt = {}                             // where each satellite stands on the canvas right now
    // the lines of a satellite (since 0.42.0): the one chosen fading in, the one let go fading out, the choice kept
    // while the way leads to another floor, when a pointer last went up, the models of the floors built ahead, the targets as last worked out
    let rgShow = null, rgGone = null, rgKeep = null, rgUp = -1e9, rgWarmT = 0, rgSeen = null
    const comets = [], embers = []               // events on their way to the ring of the day, and where they went out
    let tagHTML = ''                             // the figures of the floors as last written
    let framed = false, labelHTML = ''   // the camera stands at a chosen room; the names of the rooms as last written
    const packets = [], pulses = [], seen = {}, log = [], flowLit = {}, hits = [], arrive = {}, hold = {}, shownLit = {}, lastLit = {}
    let shown = { watts: 0 }, instAt = 0, family = '', anchor = null

    /* ----- projection: plan x/y and the height z onto the screen; the third value is the scale at that depth */
    let cyaw = 1, syaw = 0, cel = 1, sel = 0
    // Project a point of the scene onto the canvas: [x, y, scale]. While the floors are pulled apart (`boom`), every
    // storey above or below the one shown stands further away, what stands on a floor just opened is still low
    // (`fresh`), the eye stands at the middle of the whole stack – a
    // little towards the floor pointed at (`lift`) – and looks at the middle of the home, not at a chosen room.
    function P(x, y, z) {
      const X = x - M.cx - cam.tx * (1 - boom), Y = y - M.cy - cam.ty * (1 - boom)
      const storey = Math.round(z / STOREY)
      if (!storey && fresh < 1) z *= mix(0.37, 1, fresh)
      z += boom * SPREAD * storey - lift
      const rx = X * cyaw - Y * syaw, ry = X * syaw + Y * cyaw
      const k = DIST / (DIST - (ry * cel + z * sel)) * view.s
      return [view.cx + rx * k, view.cy + (ry * sel - z * cel) * k, k]
    }
    // Trace the area of a room at the height z, without the rooms that lie inside it (fill it with 'evenodd').
    function traceRoom(f, z) {
      ctx.beginPath()
      for (const ring of [f.poly].concat(f.holes)) {
        for (let i = 0; i < ring.length; i++) { const p = P(ring[i][0], ring[i][1], z); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]) }
        ctx.closePath()
      }
    }
    // Trace a path of points in space onto the canvas (the caller strokes or fills it); returns the points there.
    function trace(pts, z, close) {
      const out = []
      ctx.beginPath()
      for (let i = 0; i < pts.length; i++) {
        const p = P(pts[i][0], pts[i][1], z == null ? pts[i][2] : z)
        if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1])
        out.push(p)
      }
      if (close) ctx.closePath()
      return out
    }
    const line = (pts, z, color, width) => { trace(pts, z); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke() }
    const DASHES = 80
    /* A dashed line (4 px drawn, 4 px left out, as setLineDash([4, 4])), its pieces set here and stroked DASHES at a time:
       Firefox draws a stroke of several hundred pieces in software (dev/perf.md) – the outlines of the other floors
       cost half of its frames that way (since 0.45.0). */
    function dashed(pts, z, color, width) {
      let left = 4, on = true, n = 0, a = P(pts[0][0], pts[0][1], z)
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(a[0], a[1])
      for (let i = 1; i < pts.length; i++) {
        const b = P(pts[i][0], pts[i][1], z), L = Math.hypot(b[0] - a[0], b[1] - a[1])
        for (let at = 0; at < L;) {
          const step = Math.min(left, L - at)
          at += step; left -= step
          const x = a[0] + (b[0] - a[0]) * at / L, y = a[1] + (b[1] - a[1]) * at / L
          if (on) ctx.lineTo(x, y)
          if (left > 0) continue
          left = 4; on = !on
          if (!on) continue
          if (++n % DASHES === 0) { ctx.stroke(); ctx.beginPath() }
          ctx.moveTo(x, y)
        }
        a = b
      }
      ctx.stroke()
    }
    // A circle lying flat at the height z.
    function disc(x, y, z, r) {
      const pts = []
      for (let i = 0; i <= 28; i++) pts.push([x + Math.cos(i / 28 * TAU) * r, y + Math.sin(i / 28 * TAU) * r])
      trace(pts, z, true)
    }
    // Size the canvas to its element and work out where the middle of the scene lies between the controls.
    function resize() {
      W = el.clientWidth; Ht = el.clientHeight
      if (compact) el.classList.toggle('sp-flat', Ht < 260)     // too low for the names of the rooms
      // Fine lines need the pixels of the screen: the economical tier saves frames, not sharpness (a phone has three).
      dpr = Math.min(window.devicePixelRatio || 1, low ? 2 : 3)
      canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(Ht * dpr))
      family = getComputedStyle(document.body).fontFamily || 'sans-serif'
      fit()
      if (st.still && M) { goal = home(); cam = home() }      // another shape of the frame may ask for another turn
      dirty = true
    }
    // The pixels the controls of the frame cover.
    const padOf = () => typeof opts.pad === 'function' ? opts.pad() : opts.pad || (compact ? edges : { top: 60, right: 12, bottom: 84, left: 12 })
    // Compact with the buttons in a row at the bottom: the turned home reaches down between them as long as its floor
    // keeps clear of each – the smallest free edge at the bottom for which that holds.
    function footRoom(pad, has, h, ax, bx, ay, by) {
      const cy = Math.cos(h.yaw), sy = Math.sin(h.yaw), se = Math.sin(h.el), b = M.box
      const left = (HO.weatherFx ? 52 : 8) + (has.heat ? (pad.slim ? 110 : 158) : 0), right = has.nav ? W - 90 - (pad.slim ? 0 : has.nav.length * 6.5) : W, top = Ht - 54
      const ring = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(p => [(p[0] - M.cx) * cy - (p[1] - M.cy) * sy, ((p[0] - M.cx) * sy + (p[1] - M.cy) * cy) * se])
      for (let foot = 8; foot < pad.bottom; foot += 6) {
        const vh = Ht - pad.top - foot, s = Math.min((W - pad.left - pad.right) / (bx - ax), vh / (by - ay)) * 0.96
        const x0 = pad.left + (W - pad.left - pad.right) / 2, y0 = pad.top + vh / 2 - (ay + by) / 2 * s
        let clear = true
        for (let i = 0; i < 4 && clear; i++) for (let k = 0; k < 12 && clear; k++) {
          const p = ring[i], q = ring[(i + 1) % 4], x = x0 + mix(p[0], q[0], k / 12) * s, y = y0 + mix(p[1], q[1], k / 12) * s
          if (y > top && (x < left || x > right)) clear = false
        }
        if (clear) return foot
      }
      return pad.bottom
    }
    // The scale at which the home, seen from the opening view, fills the room between the controls.
    function fit() {
      if (!M || !W) return
      const h = home(), cy = Math.cos(h.yaw), sy = Math.sin(h.yaw), ce = Math.cos(h.el), se = Math.sin(h.el)
      let ax = 1e9, bx = -1e9, ay = 1e9, by = -1e9
      for (const x of [M.box[0], M.box[2]]) for (const y of [M.box[1], M.box[3]]) for (const z of [0, H]) {
        const X = x - M.cx, Y = y - M.cy, rx = X * cy - Y * sy, v = (X * sy + Y * cy) * se - z * ce
        ax = Math.min(ax, rx); bx = Math.max(bx, rx); ay = Math.min(ay, v); by = Math.max(by, v)
      }
      if (compact) {
        const has = frameHas()
        edges = HO.floorplan.framePad(W, Ht, bx - ax, by - ay, has)
        if (edges.row) edges.bottom = footRoom(edges, has, h, ax, bx, ay, by)
        pills.place(edges)
      }
      const pad = padOf()
      fitS = Math.min((W - pad.left - pad.right) / (bx - ax), (Ht - pad.top - pad.bottom) / (by - ay)) * (!st.ring ? 0.96 : phone() ? 0.9 : 0.74)
      // without the ring the home stands in the middle of the frame: where its floor's middle comes to lie then
      midY = clamp(0.5 - (ay + by) / 2 * fitS / Math.max(40, Ht - pad.top - pad.bottom), 0.2, 0.8)
      // pulled apart, the whole stack of floors must fit between the controls (`farS`)
      const span = stack(), tall = (by - ay) * Math.sin(FLAT) / se + (span.hi - span.lo) * (STOREY + SPREAD) * Math.cos(FLAT)
      farS = Math.min(fitS, (Ht - pad.top - pad.bottom) / tall * 0.84)
    }
    // The lowest and the highest floor, counted in storeys from the one shown.
    function stack() {
      const at = M.floors.map(f => (f.level || 0) - (M.floor.level || 0))
      return { lo: Math.min.apply(null, at), hi: Math.max.apply(null, at) }
    }
    // Where the scene stands on the canvas right now and how large (the readout takes room on a wide screen).
    function frameView() {
      const pad = padOf()
      const vw = Math.max(40, W - pad.left - pad.right), vh = Math.max(40, Ht - pad.top - pad.bottom)
      // (on a phone the panel of the mode "Höhen einstellen" takes the lower half: the home moves up above it)
      const free = Math.max(0.4, 1 - panel / vh)
      view.cx = pad.left + vw / 2 - shift; view.cy = pad.top + vh * free * mix(st.ring ? 0.56 : midY, 0.48, boom)
      view.s = mix(fitS * cam.zoom * Math.max(0.7, free), farS, boom)
      unit = clamp(view.s / 30, 0.6, 1)
      // near enough: well into the zoom of this frame, and a cell wide enough for a glyph
      const near = clamp((view.s - clamp(fitS * 1.45, 34, 46)) / 9, 0, 1)
      close = near * near * (3 - 2 * near) * (1 - boom)
      const tilt = mix(cam.el, FLAT, boom)
      cyaw = Math.cos(cam.yaw); syaw = Math.sin(cam.yaw); cel = Math.cos(tilt); sel = Math.sin(tilt)
    }

    /* ----- hubs: one node may stand for all hubs of a group */
    const hubUp = n => n.hubs.some(h => h.online)
    const hubName = n => n.stack ? n.stack.name || n.hubs.length + ' Hubs' : n.d.name

    /* ----- state of the selection */
    const selNode = () => st.sel && st.sel.type !== 'room' && M ? M.nodes[st.sel.id] || null : null
    const selFace = () => st.sel && st.sel.type === 'room' && M ? M.faces.find(f => f.key === st.sel.id) || null : null
    // a chosen thing of the floor plan (since 0.42.0: an Objekt with its device or its board, spatial_things.js)
    const selThing = () => st.sel && st.sel.type === 'thing' && M ? (M.things || []).find(t => t.id === st.sel.id) || null : null
    const things = HO.spatialThings ? HO.spatialThings.painter({ ctx, P, ink, low }) : null
    // The things of one floor: the floor shown with the state of its Objekte and the counts of their boards, another
    // floor while they are apart lower and fainter (`hs`, `alpha`).
    // (one by one in the order of their depth: what stands on a table comes right after the table)
    function drawThings(floor, z, hs, alpha, now) {
      if (!things) return
      const o = { floor, z, hs, alpha, chosen: st.sel && st.sel.id, rows: M.rowById, marks: floor === M.floor.id, now: now == null || REDUCED || !effectsOn() ? null : now }, list = M.things.filter(t => t.floor === floor)
      for (const t of list) t.depth = P(t.x, t.y, z)[1]
      for (const t of list) { t.order = t.depth; for (let u = t.under, k = 1; u && k < 6; u = u.under, k++) t.order = Math.max(t.order, u.depth + 0.01 * k) }
      list.sort((a, b) => a.order - b.order)
      for (const t of list) things.draw(t.solo || (t.solo = [t]), o)
    }
    // The effects of the devices (lamp light, sound waves): as given, else the switch "Effekte" of this browser.
    let fxPref = HO.floorplan.effectsOn()
    const effectsOn = () => st.effects == null ? fxPref : !!st.effects
    // Does this node belong to what is selected (its line glows then)? Without a selection every line is calm.
    function hot(n) {
      if (!st.sel) return false
      if (st.sel.type === 'fact') return factNodes().indexOf(n) >= 0
      if (st.sel.type === 'room') { const f = selFace(); return !!f && n.face === f }
      const s = selNode()
      if (!s) return false
      return s === n || s === n.of || (s.hub && (n.hubId === s.id || s.d.core))
    }
    // Choose a room, a device, a group or a hub – or nothing. The camera turns to a chosen room and back to the middle
    // when nothing is chosen any more; a device, a group or a hub keeps the view as it is (since 0.41.0; before, every
    // such choice – and a tap beside everything – zoomed out and moved the scene back to the middle).
    function select(sel) {
      const was = selFact()
      st.sel = sel
      rgTurn(was)
      const f = selFace()
      if (f) { goal.tx = f.label[0] - M.cx; goal.ty = f.label[1] - M.cy; goal.zoom = Math.max(goal.zoom, 1.2); framed = true }
      else if (!sel && framed) { goal.tx = 0; goal.ty = 0; goal.zoom = Math.min(goal.zoom, 1); framed = false }
      holdView()
      drawRead(); drawLabels(true); drawSats()
      dirty = true
    }

    /* ----- drawing: the ground with the ring of the day */
    const hourAngle = h => h / 24 * TAU + Math.PI / 2
    // An arc of the ring of the day between two hours.
    function ringArc(from, to, r) {
      const pts = []
      for (let h = from; h <= to + 0.001; h += 0.25) pts.push([M.cx + Math.cos(hourAngle(h)) * r, M.cy + Math.sin(hourAngle(h)) * r])
      return pts
    }
    /* The ring is the time axis of the day (since 0.41.0): what has its time today stands there. Sunrise and sunset
       carry their time; a weather warning is an arc over the hours it holds, with its name (`st.marks`, kind 'warn':
       {from, to, label}); the switching points of the heating plan are ticks, the next one names its time and
       temperature (kind 'heat': {from, label}); entries of the pinboard are pins, the next one named (kind 'memo':
       {from, label, board} – since 0.42.0); and every event that flew to the ring (drawComets) leaves an ember at
       its time that fades within three hours. */
    function drawMarks(r, hour) {
      const at = (h, d) => { const a = hourAngle(h); return P(M.cx + Math.cos(a) * (r + d), M.cy + Math.sin(a) * (r + d), 0) }
      const write = (h, text, tone, alpha) => { const p = at(h, 1.5); ctx.fillStyle = ink(tone, alpha * (1 - boom)); ctx.fillText(text, p[0], p[1]) }   // (apart, the floors carry names there)
      const clock = h => { const m = Math.round(h * 60); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2) }
      if (M.sun) { write(M.sun.rise, clock(M.sun.rise), 'muted', 0.75); write(M.sun.set, clock(M.sun.set), 'muted', 0.75) }
      const next = st.marks.filter(m => m.kind === 'heat' && m.from > hour)[0]
      // the pinboard (since 0.42.0): the next entry is named – what is due today, else the one written last
      const memos = st.marks.filter(m => m.kind === 'memo'), memoNext = memos.filter(m => m.from > hour)[0] || memos.filter(m => m.from <= hour).slice(-1)[0]
      for (const m of st.marks) {
        if (m.kind === 'warn') {
          line(ringArc(m.from, m.to, r + 0.5), 0, ink('warn', 0.85), 2.5)
          write((m.from + m.to) / 2, m.label.toUpperCase(), 'warn', 1)
        } else if (m.kind === 'memo') {
          // an entry of the pinboard: a pin across the ring – its head inside, its name further out
          const a = hourAngle(m.from), c = Math.cos(a), s = Math.sin(a), on = m === memoNext, head = at(m.from, -0.8)
          line([[M.cx + c * (r - 0.6), M.cy + s * (r - 0.6)], [M.cx + c * (r + 0.4), M.cy + s * (r + 0.4)]], 0, ink('accent-text', on ? 0.95 : 0.5), 1.5)
          ctx.beginPath(); ctx.arc(head[0], head[1], on ? 3 : 2, 0, TAU); ctx.fillStyle = ink('accent-text', on ? 0.95 : 0.55); ctx.fill()
          if (on) { const p = at(m.from, 2.8); ctx.fillStyle = ink('accent-text', 0.95 * (1 - boom)); ctx.fillText(m.label, p[0], p[1]) }
        } else {
          const a = hourAngle(m.from), c = Math.cos(a), s = Math.sin(a)
          line([[M.cx + c * (r - 0.7), M.cy + s * (r - 0.7)], [M.cx + c * r, M.cy + s * r]], 0, ink('soll', m === next ? 0.95 : 0.5), 1.5)
          if (m === next) write(m.from, m.label, 'soll', 0.95)
        }
      }
      const now = performance.now()
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i], f = (now - e.at) / 10800000
        if (f >= 1) { embers.splice(i, 1); continue }
        const p = at(e.hour, 0)
        ctx.beginPath(); ctx.arc(p[0], p[1], 2.5, 0, TAU); ctx.fillStyle = ink(e.tone, 0.9 * (1 - f)); ctx.fill()
      }
    }
    // The ring of the day around the home: 24 hours, the bright arc is daylight, the dot is now, the hand sweeps once
    // a minute.
    function drawGround(now) {
      if (!st.ring) return
      const r = M.ring, date = new Date(), hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600
      line(ringArc(0, 24, r), 0, ink('text', 0.1), 1)
      if (M.sun) line(ringArc(M.sun.rise, M.sun.set, r), 0, ink('text', 0.4), 1.5)
      for (let h = 0; h < 24; h++) {
        const a = hourAngle(h), len = h % 6 ? 0.35 : 0.9, c = Math.cos(a), s = Math.sin(a)
        line([[M.cx + c * r, M.cy + s * r], [M.cx + c * (r + len), M.cy + s * (r + len)]], 0, ink('text', h % 6 ? 0.16 : 0.4), 1)
        if (h % 6 === 0) {
          const p = P(M.cx + c * (r + 1.9), M.cy + s * (r + 1.9), 0)
          ctx.fillStyle = ink('muted', 0.9); ctx.fillText((h < 10 ? '0' : '') + h, p[0], p[1])
        }
      }
      drawMarks(r, hour)
      const a = hourAngle(hour), p = P(M.cx + Math.cos(a) * r, M.cy + Math.sin(a) * r, 0)
      ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, TAU); ctx.fillStyle = ink('text', 0.12); ctx.fill()
      ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, TAU); ctx.fillStyle = ink('text', 0.95); ctx.fill()
      if (REDUCED) return
      const sweep = (now / 60000 % 1) * 24
      for (let k = 0; k < 10; k++) line(ringArc(sweep - (k + 1) * 0.3, sweep - k * 0.3, r - 0.5), 0, ink('accent-text', 0.5 * (1 - k / 10)), 2)
    }
    // Wind as short streaks that drift across the scene in its direction – more of them the harder it blows. Since
    // 0.42.0 only a hint for when the weather of the scene is not drawn (not licensed or switched off): the weather has
    // wind lines of its own. Since 0.43.0 they keep to the ground level and pass beside the home, never through it.
    function drawWind(now) {
      const w = st.weather, speed = w && +w.wind_kmh
      if (REDUCED || low || !speed || speed < 4 || (wx && wx.active())) return
      const deg = (+w.wind_dir || 0) + 180 + (+st.plan.north || 0), a = deg * Math.PI / 180, vx = Math.sin(a), vy = -Math.cos(a)
      const n = clamp(Math.round(speed / 3), 2, 14), r = M.ring, gz = -(M.floor.level || 0) * (STOREY + SPREAD * boom)
      // half the width of the home across the wind, with a margin: the streaks run outside it
      const bw = (Math.abs(vy) * (M.box[2] - M.box[0]) + Math.abs(vx) * (M.box[3] - M.box[1])) / 2 + 0.8, room = Math.max(0.5, r * 0.9 - bw)
      for (let i = 0; i < n; i++) {
        const seed = i * 97.31, f = ((now / 1000 * (0.05 + speed / 900) + seed) % 1), c = (seed * 7.7) % 2 - 1
        const across = (c < 0 ? -1 : 1) * (bw + Math.abs(c) * room)
        const s = (f * 2 - 1) * r, z = gz + 0.4 + (seed % 2.4), x = M.cx + vx * s - vy * across, y = M.cy + vy * s + vx * across, len = 1 + speed / 18
        line([[x, y, z], [x + vx * len, y + vy * len, z]], null, ink('text', 0.2 * Math.sin(f * Math.PI)), 1)
      }
    }
    /* ----- the weather of the scene (since 0.42.0, spatial_weather.js): precipitation, wind, clouds, fog, lightning, the
       ground, sun and moon and the light through the windows – in the world of the scene, projected with its camera.
       Three passes around the home (ground before the ring of the day, `back` before the home, `front` after it) and
       `inside` on the floor shown; since 0.43.0 `grid` lays the ground plane with its dot grid – after the floors below
       the one shown (stage 0) or, a cellar shown, over its floors (stage 1) – also without weather. */
    const wxCamera = { cx: 0, cy: 0, s: 1, cyaw: 1, syaw: 0, cel: 1, sel: 0, ox: 0, oy: 0, lift: 0, boom: 0, dist: DIST, dpr: 1, W: 0, H: 0 }
    // The camera of this frame as the weather projects with it (as P, without the storeys pulled apart – the weather
    // counts them itself); one object, filled anew every frame.
    function wxCam() {
      const c = wxCamera
      c.cx = view.cx; c.cy = view.cy; c.s = view.s; c.cyaw = cyaw; c.syaw = syaw; c.cel = cel; c.sel = sel
      c.ox = M.cx + cam.tx * (1 - boom); c.oy = M.cy + cam.ty * (1 - boom); c.lift = lift; c.boom = boom; c.dpr = dpr; c.W = W; c.H = Ht
      return c
    }
    const wx = HO.spatialWeather ? HO.spatialWeather.mount({ ctx, H, STOREY, SPREAD, rgbOf, model: () => M,
      // (a widget without weather: not even the one chosen for a preview)
      plan: () => compact && !st.weather ? { fx: false, north: st.plan.north } : st.plan,
      weather: () => st.weather, geo: () => st.geo, camera: wxCam }) : null

    /* ----- drawing: rooms, light, walls */
    const roomRow = key => st.rooms.find(r => r.room_id === key) || null
    // The floors of the rooms: tinted by their temperature; a chosen room stands out, the others step back.
    function drawFloors() {
      const chosen = selFace()
      for (const f of M.faces) {
        const row = f.key && roomRow(f.key), t = row && row.temperature
        traceRoom(f, 0)
        if (f === chosen) { ctx.fillStyle = ink('accent-text', 0.16); ctx.fill('evenodd'); ctx.strokeStyle = ink('accent-text', 0.9); ctx.lineWidth = 1.5; ctx.stroke() }
        else { ctx.fillStyle = t != null && !M.heat ? rgba(HO.tempRGB(t), chosen ? 0.05 : 0.11) : ink('text', 0.03); ctx.fill('evenodd') }
      }
    }
    // Is this lamp shown as on? Since 0.40.3 its light follows the signal: a lamp that was switched keeps its look
    // until the dot of the command has arrived at it (`arrive`, set by `signal`) – the light goes on and off with the
    // arrival, not before. A change without a command (the lamp reports by itself) shows after a moment. Returns the
    // row to draw (the last one that was on while the light still waits to go out), or null.
    function lampOn(d) { return litShown(d.id, d, d.kind === 'light' && !!d.on && d.online) }
    // Is the device that shining Objekte hang on shown as on (since 0.44.0; `key` = 'obj:<its id>', kept apart from
    // the lamp a device may be itself)? Their light follows the signal of the command just like a lamp's.
    const carrierOn = (key, d) => !!litShown(key, d, !!d.online && d.on === true)
    // What lampOn and carrierOn share: the state shown under `key` follows `real` once the dot of the command for the
    // device has arrived (or after a moment).
    function litShown(key, d, real) {
      const now = performance.now()
      if (real) lastLit[key] = d
      if (shownLit[key] === undefined || REDUCED) shownLit[key] = real
      if (real === shownLit[key]) hold[key] = 0
      else {
        if (!hold[key]) hold[key] = Math.max(now + 250, arrive[d.id] || 0)
        if (now >= hold[key]) { shownLit[key] = real; hold[key] = 0 }
      }
      return shownLit[key] ? (real ? d : lastLit[key] || d) : null
    }
    /* ----- light (since 0.41.0): the light of a lamp falls as in the floor plan – thrown from the lamp against the
       walls (HO.weatherFx.cast: what the lamp sees is lit, a wall throws a shadow, an open door or a passage lets a
       cone of light into the next room, a window lets it through dimmed), with the same reach, strength and fade, in
       the colours the lamp shines right now (a white tone, a colour, the points of a gradient, the colours of the
       lamps of a group), with its brightness and its running effect (a candle flickers, a strip plays its pattern);
       a change eases in, a lamp switched off fades. Up to 0.40.3 a round pool lay on the floor – also on the far side
       of a wall – under a flat triangle.
       In space the light also fills the room: three faint layers between the floor and the lamp, each cut by the same
       walls (above the height of a door nothing passes), and the walls the lamp sees take its colour. Economical
       devices get the light on the floor alone, thrown from one point. */
    const LC = HO.weatherFx && HO.weatherFx.cast, glows = {}
    let lightAt = 0, shining = []
    // How much of the light of a lamp is left `d` cells away from it.
    const fall = d => { const e = 1 - (d / LC.REACH) * (d / LC.REACH); return d < LC.REACH ? e * e / (1 + (d / LC.HALF) * (d / LC.HALF)) : 0 }
    // Lay the plan at the height z under the canvas, as it stands around (x, y): what is filled next is given in plan
    // units (the fade of a light) – the outline before it keeps the true perspective. `flatView` takes it away again.
    function plane(x, y, z) {
      const o = P(x, y, z), a = P(x + 1, y, z), b = P(x, y + 1, z), ax = a[0] - o[0], ay = a[1] - o[1], bx = b[0] - o[0], by = b[1] - o[1]
      ctx.setTransform(dpr * ax, dpr * ay, dpr * bx, dpr * by, dpr * (o[0] - ax * x - bx * y), dpr * (o[1] - ay * x - by * y))
    }
    const flatView = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // Fill an area at the height z with the fade of a light around (x, y) (an image of gradOf).
    function shed(poly, z, x, y, fade, alpha) {
      if (!poly || poly.length < 3 || alpha < 0.004) return
      trace(poly, z, true)
      plane(x, y, z)
      const k = fade.far * 2 / LG_FADE
      ctx.translate(x - fade.far, y - fade.far); ctx.scale(k, k)
      ctx.globalAlpha = Math.min(alpha, 0.8) * fresh; ctx.fillStyle = fade.grad || fade.pat; ctx.fill()
      flatView(); ctx.globalAlpha = fresh
    }
    /* What stands in the way of light right now (as castNow of the floor plan): the walls without the doors that are
       open – a door whose contact reports it closed stays wall, one without a contact counts as open between two
       rooms and as closed towards the outside – and without the passages; `glass` = the windows (a closed roller
       shutter stays wall); `shut` = every wall whole, for the light above the height of a door. Made anew only when
       one of these changed (`rev` counts it). */
    function buildCast() {
      if (!M || !LC) return
      const cuts = [], roomAt = p => M.faces.some(f => inPoly(f.poly, p))
      for (const o of M.opens) {
        const L = dist(o.a, o.b), rows = (o.device_id ? [o.device_id] : []).concat(o.extra_ids || []).map(id => M.rowById[id]).filter(Boolean)
        if (L < 0.2) continue
        if (o.type === 'window') {
          const shut = rows.filter(d => d.kind === 'cover' && d.online && d.position != null).map(d => +d.position || 0)
          if (!shut.length || Math.max.apply(null, shut) < 90) cuts.push({ a: o.a, b: o.b, glass: true })
        } else if (o.type === 'door' || o.type === 'passage') {
          const contacts = rows.filter(d => d.kind !== 'cover' && (d.kind === 'contact' || d.open != null) && d.online)
          const m = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2], n = [-(o.b[1] - o.a[1]) / L * 0.4, (o.b[0] - o.a[0]) / L * 0.4]
          const inner = roomAt([m[0] + n[0], m[1] + n[1]]) && roomAt([m[0] - n[0], m[1] - n[1]])
          if (contacts.length ? contacts.some(d => d.open) : inner || o.type === 'passage') cuts.push({ a: o.a, b: o.b, glass: false })
        }
      }
      const key = JSON.stringify(cuts)
      if (M.cast && M.cast.key === key) return
      const s = HO.floorplan.castSegments(M.rawWalls, cuts)
      M.cast = { key, rev: (M.cast ? M.cast.rev : 0) + 1, solid: s.solid, glass: s.glass, all: s.solid.concat(s.glass), shut: HO.floorplan.castSegments(M.rawWalls, []).solid }
    }
    /* The fixture a node shines from (since 0.42.0, lgFixture): a lamp of its own has one (n.lg); a group shines as a
       pendant at its node, as before. */
    const fixOf = n => n.lg || n.ember || n.lgDef || (n.lgDef = Object.assign(lgFixture(null, n.x, n.y), { z: n.z - n.zb, mid: n.z - n.zb, pool: 1 }))
    /* Fades as small images (since 0.45.0): Firefox draws a fill with a gradient in software and sends it to the graphics
       card, for every light in every frame (dev/perf.md) – a fill with a pattern stays on the card. The images are kept in
       plain memory (`willReadFrequently`), so they take no place among the canvases the card draws. */
    function fadeCanvas(w, h) {
      const cv = document.createElement('canvas')
      cv.width = w; cv.height = h
      return { cv, g: WEBKIT ? cv.getContext('2d') : cv.getContext('2d', { willReadFrequently: true }) }
    }
    const halos = {}, ramps = {}
    // A round halo in the colour c that runs out evenly to its rim, 64 pixels wide (its strength comes from globalAlpha).
    function haloOf(c) {
      const key = c.map(v => Math.round(v / 4)).join()
      if (halos[key]) return halos[key]
      if (Object.keys(halos).length > 60) Object.keys(halos).forEach(k => delete halos[k])
      const { cv, g } = fadeCanvas(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      gr.addColorStop(0, rgba(c, 1)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
      return (halos[key] = cv)
    }
    // Lay a halo of the radius r and the strength a around the point p of the canvas.
    function halo(c, p, r, a) {
      const was = ctx.globalAlpha
      ctx.globalAlpha = was * a; ctx.drawImage(haloOf(c), p[0] - r, p[1] - r, 2 * r, 2 * r); ctx.globalAlpha = was
    }
    const RAMP = 32, RAMP_PAD = 112
    /* Fill the area traced last with the colour c, as strong as `a` at the point `from` and running out to nothing at
       `to`; `pts` = its corners (one that lies further out than the image reaches takes a gradient). */
    function rampFill(c, a, from, to, pts) {
      const dx = to[0] - from[0], dy = to[1] - from[1], L = dx * dx + dy * dy, reach = RAMP_PAD / RAMP - 0.1
      if (L < 1) return
      if (WEBKIT || pts.some(p => { const t = ((p[0] - from[0]) * dx + (p[1] - from[1]) * dy) / L; return t < -reach || t > 1 + reach })) {
        const g = ctx.createLinearGradient(from[0], from[1], to[0], to[1])
        g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g; ctx.fill()
        return
      }
      const key = c.map(v => Math.round(v / 4)).join()
      if (!ramps[key]) {
        if (Object.keys(ramps).length > 60) Object.keys(ramps).forEach(k => delete ramps[k])
        const { cv, g } = fadeCanvas(8, RAMP + 2 * RAMP_PAD), gr = g.createLinearGradient(0, RAMP_PAD, 0, RAMP_PAD + RAMP)
        gr.addColorStop(0, rgba(c, 1)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.fillRect(0, 0, 8, cv.height)
        ramps[key] = ctx.createPattern(cv, 'repeat-x')
      }
      const was = ctx.globalAlpha, u = dx / RAMP, v = dy / RAMP
      ctx.save()
      ctx.transform(-v, u, u, v, from[0] - u * RAMP_PAD, from[1] - v * RAMP_PAD)
      ctx.globalAlpha = was * a; ctx.fillStyle = ramps[key]; ctx.fill()
      ctx.restore()
    }
    const LG_FADE = 192      // pixels of the image of a light's fade
    // The fade of a light in the colour c as an image, seen from a plane `dz` below the lamp, for a pool of the size
    // `s` (1 = a pendant at the standard height; lower hangs tighter, a spot is small), from a source `seed` wide (the
    // disc of a ceiling light, the shade of a floor lamp – as the floor plan casts them; since 0.43.0).
    // {pat, far (its reach in cells)}, drawn into the canvas of `was` if there is one.
    function lgGrad(dz, c, s, seed, was) {
      const far = (LC.REACH + seed) * s, h = LG_FADE / 2
      // (WebKit: the gradient itself, in the frame of the image – `shed` lays both the same way)
      const o = was || (WEBKIT ? {} : fadeCanvas(LG_FADE, LG_FADE)), g = (WEBKIT ? ctx : o.g).createRadialGradient(h, h, 0, h, h, h)
      for (let k = 0; k <= 12; k++) { const t = k * k / 144; g.addColorStop(t, rgba(c, fall(Math.max(0, Math.hypot(t * far, dz) - seed * s) / s))) }
      o.far = far
      if (WEBKIT) { o.grad = g; return o }
      o.g.clearRect(0, 0, LG_FADE, LG_FADE); o.g.fillStyle = g; o.g.fillRect(0, 0, LG_FADE, LG_FADE)
      o.pat = ctx.createPattern(o.cv, 'no-repeat')
      return o
    }
    // How far the layer `layer` of the air is from a lamp: 0 = the floor (its light as the plan casts it), 1 … 3 on the way
    // up to it, -1 … -4 from it to the ceiling (since 0.46, for a light that shines upwards).
    const lgFar = (f, layer) => layer > 0 ? f.mid * (1 - layer / 4) : layer < 0 ? (H - f.mid) * -layer / 4 : 0
    // The source width of a lamp's light (lgFixture `seed`; 0 = the small disc of a pendant, as in the floor plan).
    const lgSeed = f => f.seed || LC.SEED
    // One colour, or the colours of a lamp as a gradient from a to b on the canvas g, laid out by the gradient mode of
    // the strip as in the floor plan (weather_fx paint): hard bands when pixelated or segmented, out and back when
    // mirrored, else blended (since 0.43.0).
    function lgPaint(g, cols, a, b, gmode) {
      if (cols.length === 1) return rgba(cols[0], 1)
      const list = gmode === 'interpolated_palette_mirrored' ? cols.concat(cols.slice(0, -1).reverse()) : cols, gr = g.createLinearGradient(a[0], a[1], b[0], b[1])
      if (gmode === 'random_pixelated' || gmode === 'segmented_palette') list.forEach((c, i) => { gr.addColorStop(i / list.length, rgba(c, 1)); gr.addColorStop((i + 1) / list.length - 0.001, rgba(c, 1)) })
      else list.forEach((c, i) => gr.addColorStop(i / (list.length - 1), rgba(c, 1)))
      return gr
    }
    /* The light of a lamp with a line of light (`f.core`: a bar, a ceiling light drawn long) as the floor plan casts it
       (weather_fx lampSource/falloffOf; since 0.43.0 – before, round pools from points along it, which left a long
       bar about half the light along its length): the fade around the line, `seed` thick, seen from the layer `layer`
       (0 = the floor), in the colours along the lamp. Baked in the frame of the line – white, then tinted – only when
       its shape, height or colours change: {pat (laid by lgShed), w, h (plan units), cv}. */
    function lgPool(m, layer) {
      const f = fixOf(m.n), s = f.pool, dz = lgFar(f, layer), cols = m.all || m.draw
      const pools = m.pools || (m.pools = {}), p = pools[layer] || (pools[layer] = { white: fadeCanvas(2, 2).cv, cv: fadeCanvas(2, 2).cv, shape: '', key: '' })
      const shape = [f.core, f.seed, s, dz].map(v => Math.round(v * 20)).join()
      if (p.shape !== shape) {
        const ex = f.core + f.seed + LC.REACH * s, ey = f.seed + LC.REACH * s, seed = f.seed * s
        const cw = Math.max(2, Math.ceil(2 * ex * LG_RES)), ch = Math.max(2, Math.ceil(2 * ey * LG_RES))
        p.white.width = p.cv.width = cw; p.white.height = p.cv.height = ch
        const g = p.white.getContext('2d'), img = g.createImageData(cw, ch)
        for (let y = 0; y < ch; y++) {
          const py = (y + 0.5) * 2 * ey / ch - ey
          for (let x = 0; x < cw; x++) {
            const px = Math.max(0, Math.abs((x + 0.5) * 2 * ex / cw - ex) - f.core), at = (y * cw + x) * 4
            img.data[at] = img.data[at + 1] = img.data[at + 2] = 255
            img.data[at + 3] = Math.round(255 * fall(Math.max(0, Math.hypot(px, py, dz) - seed) / s))
          }
        }
        g.putImageData(img, 0, 0)
        p.shape = shape; p.w = 2 * ex; p.h = 2 * ey; p.key = ''
      }
      const key = (m.gmode || '') + '|' + cols.map(c => c.map(v => Math.round(v / 4)).join()).join('|')
      if (p.key !== key) {
        // the colours run from one end of the symbol to the other, as in the floor plan (weather_fx axisOf) – along the
        // line of light, or across it where a narrow bar casts its light across
        const g = p.cv.getContext('2d'), cw = p.cv.width, ch = p.cv.height, d = f.ang - f.turn
        const ux = Math.cos(d) * f.half / p.w * cw, uy = Math.sin(d) * f.half / p.h * ch
        g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cw, ch); g.drawImage(p.white, 0, 0)
        g.globalCompositeOperation = 'source-in'; g.fillStyle = lgPaint(g, cols, [cw / 2 - ux, ch / 2 - uy], [cw / 2 + ux, ch / 2 + uy], m.gmode); g.fillRect(0, 0, cw, ch)
        g.globalCompositeOperation = 'source-over'
        p.pat = ctx.createPattern(p.cv, 'no-repeat'); p.key = key
      }
      return p
    }
    // Fill the area traced last (by the rule `rule`) with an image whose corner lies at the origin; `pat` = the same as a
    // pattern without repetition. An iPhone paints white where such a pattern has ended – a room that reaches beyond the light
    // of a bar turned white from the edge of its image on –, so WebKit cuts the image out instead (since 0.48.0).
    function stamp(img, pat, rule) {
      if (!WEBKIT) { ctx.fillStyle = pat; ctx.fill(rule); return }
      ctx.save(); ctx.clip(rule); ctx.drawImage(img, 0, 0); ctx.restore()
    }
    // Fill an area at the height z with the light of a line of light (lgPool), laid along the lamp.
    function lgShed(poly, z, f, p, alpha) {
      if (!poly || poly.length < 3 || alpha < 0.004 || !p.pat) return
      trace(poly, z, true)
      plane(f.src[0], f.src[1], z)
      ctx.translate(f.src[0], f.src[1]); ctx.rotate(f.turn); ctx.translate(-p.w / 2, -p.h / 2); ctx.scale(p.w / p.cv.width, p.h / p.cv.height)
      ctx.globalAlpha = Math.min(alpha, 0.8) * fresh; stamp(p.cv, p.pat, 'nonzero')
      flatView(); ctx.globalAlpha = fresh
    }
    // The colour number a place of a lamp shines in: along a bar the colours run from one end to the other (as in
    // the floor plan), the spots take them in turn, a lamp with one point lays them side by side.
    const lgColour = (f, l, j, k) => f.a ? Math.round(l.t * (k - 1)) : j % k
    // The middle of the fade of a colour: the place itself for a bar and the spots; for a lamp with one point the
    // colours lie side by side across it.
    const lgCentre = (f, l, i, k) => l && f.row ? l.p
      : k > 1 ? [f.src[0] + 0.985 * (i / (k - 1) - 0.5) * 1.2, f.src[1] + 0.174 * (i / (k - 1) - 0.5) * 1.2] : f.src
    /* What the lamp of a node lights (kept until the lamp moves or a wall or door changes; its height does not count –
       it changes only the fade): `polys` = what its places see ({l, poly}: a lamp with one point casts from the middle
       and a ring of four around it, each adds its share, so a shadow gets a soft edge; a bar from points along its
       length, a rail from every spot), `through` = what it sees through the windows, `upper` = what it sees above the
       doors, `walls` = the pieces of wall it sees and how far its nearest place is from them. */
    function lightGeo(m, n) {
      const f = fixOf(n), key = M.cast.rev + '|' + f.key
      if (m.geoKey === key) return m.geo
      const reach = (LC.REACH + LC.SEED) * 1.1, x = f.src[0], y = f.src[1], long = f.a ? dist(f.a, f.b) / 2 : f.heads ? dist(f.heads[0], f.heads[f.heads.length - 1]) / 2 : 0
      const far = reach + long, row = f.row
      const close = s => Math.max(s[0], s[2]) >= x - far && Math.min(s[0], s[2]) <= x + far && Math.max(s[1], s[3]) >= y - far && Math.min(s[1], s[3]) <= y + far
      const all = M.cast.all.filter(close), glass = M.cast.glass.filter(close), last = f.lights.length - 1
      // economical devices: one point, the ends and the middle of a bar, every spot
      const lights = !low ? f.lights : f.lights.filter((l, i) => !!f.heads || (f.a ? !i || i === last || i === last >> 1 : !i))
      const near = p => lights.reduce((b, l) => dist(l.p, p) < dist(b.p, p) ? l : b, lights[0])
      const walls = []
      for (const w of low ? [] : M.pieces) {
        const l = near(w.m), d = Math.hypot(w.m[0] - l.p[0], w.m[1] - l.p[1])
        if (d > 0.1 && d < reach && !LC.barred(l.p[0], l.p[1], w.m[0] + (l.p[0] - w.m[0]) * 0.08 / d, w.m[1] + (l.p[1] - w.m[1]) * 0.08 / d, all)) walls.push({ w, d })
      }
      m.geoKey = key
      return (m.geo = { walls, polys: lights.filter((l, i) => !i || row || !LC.barred(x, y, l.p[0], l.p[1], all)).map(l => ({ l, poly: LC.visible(l.p[0], l.p[1], all, reach) })),
        through: !low && glass.length ? LC.visible(x, y, M.cast.solid.filter(close), far) : null,
        upper: low ? null : LC.visible(x, y, M.cast.shut.filter(close), far) })
    }
    // The fade of the light of a lamp in its colour number `i`, seen from the layer `layer` (0 = the floor) – made anew
    // only when the colour or the height of the lamp changed; `shed` lays it around any point. Several colours lie side
    // by side across the lamp, as in the floor plan.
    function gradOf(m, i, layer, c) {
      const f = fixOf(m.n), dz = lgFar(f, layer), id = layer + '/' + i
      const key = c.map(v => Math.round(v / 4)).join() + '|' + Math.round(f.pool * 50) + '|' + Math.round(lgSeed(f) * 50) + '|' + Math.round(dz * 20)
      const was = m.grads[id]
      if (was && was.key === key) return was
      const o = m.grads[id] = lgGrad(dz, c, f.pool, lgSeed(f), was)
      o.key = key
      return o
    }
    // How bright a lamp shines (as in the floor plan) and the light effect that runs on it.
    const levelOf = d => clamp(0.3 + 0.7 * (d.brightness == null ? 100 : clamp(+d.brightness || 0, 1, 100)) / 100, 0.3, 1)
    const effectOf = d => { const e = d.light && d.light.effect; return e && e !== 'no_effect' ? String(e) : null }
    /* The outlets of a group whose lamps shine different ways (since 0.46): each belongs to the same lamps all the time (in
       turn, as the heads of its fixture are turned) – [{c (the colour of the first of them that is on, null = none), up}].
       `on` = its rows as lampOn gives them. Null for every other lamp: its outlets take the colours that are on in turn. */
    function lgOutlets(n, on) {
      if (!n.ups || n.ups.length < 2 || !n.lg || !n.lg.heads) return null
      const k = n.lg.bulbs.length
      return n.lg.bulbs.map((b, j) => {
        const lit = on.length >= k ? on.find((d, i) => d && i % k === j) : on[j % on.length]
        return { c: lit ? HO.lightColors(lit)[0] : null, up: n.ups[j % n.ups.length] === '1' }
      })
    }
    // Does a group shine both ways from one light (a bar, a single bulb – no outlets of their own, see lgOutlets)? Then
    // its lamps lie on top of each other, each over the whole light, instead of side by side along it (since 0.48.0).
    const lgBoth = n => !!n.ups && n.ups.length > 1 && !(n.lg && n.lg.heads)
    // The lamps of such a group that are on and shine the way `way` ('1' = upwards); `on` = its rows as lampOn gives them.
    const lgHalf = (n, on, way) => on.filter((d, i) => d && n.ups[i % n.ups.length] === way)
    // The glow of the lamps of such a group that shine upwards is kept beside the one of those that shine down.
    const LG_UP = '#up'
    // How much of the glow `m` shows where the other half of its group shines itself (the floor belongs to the lamps that
    // shine down, the halo to those that shine up): 1 = all of it, as for every other lamp.
    function lgShare(m) {
      const other = m.half ? glows[m.n.id + (m.half === '1' ? '' : LG_UP)] : null
      return other ? 1 - Math.min(1, other.level) : 1
    }
    // How much of a light that shines upwards still reaches the floor less.
    const lgDim = up => 1 - 0.65 * up
    // At most three of the colours of a lamp: the first, the middle one and the last.
    const three = cols => cols.length <= 3 ? cols : [cols[0], cols[cols.length >> 1], cols[cols.length - 1]]
    // The glow of a source of light (a lamp node, a shining Objekt) eased towards the colours `want`, the brightness `level`
    // and the share `up` of its light that goes upwards (0 … 1) it shines now – made when it starts to shine. `half` = the way
    // of the lamps it stands for ('0' down, '1' up) when a group shines both ways (lgBoth), else ''.
    function glowTo(n, want, level, ease, up, half) {
      const id = n.id + (half === '1' ? LG_UP : '')
      const m = glows[id] || (glows[id] = { cols: want.map(c => c.slice()), up, level: REDUCED ? 1 : 0, ph: (n.x * 7.3 + n.y * 3.1) % TAU, grads: {} })
      if (m.cols.length !== want.length) { const old = m.cols; m.cols = want.map((c, i) => old[Math.floor(i * old.length / want.length)].slice()) }
      m.cols.forEach((c, i) => { for (let k = 0; k < 3; k++) c[k] += (want[i][k] - c[k]) * ease })
      m.level += (level - m.level) * ease; m.up += (up - m.up) * ease
      if (m.n !== n) m.geoKey = null     // a model built anew (walls, doors): what the lamp lights is worked out again
      m.n = n; m.half = half || ''
      return m
    }
    /* Which lamps shine in this frame and how (`shining`): colours and brightness ease towards what the lamp shines
       now, a lamp switched off fades out; a running effect flickers (candle, fire), twinkles (sparkle, glisten) or
       breathes, a gradient strip plays it over its length (HO.effectColors). A group shines once, in the colours of
       its lamps that are on – or once each way (lgBoth); a shining Objekt as a lamp of one colour. Lamps are a little less
       striking by day. */
    function feedLights(now) {
      const dt = lightAt ? Math.min(100, now - lightAt) : 16, ease = REDUCED ? 1 : 1 - Math.exp(-dt / 1000 / LC.EASE), t = now / 1000, live = {}
      const date = new Date(), hour = date.getHours() + date.getMinutes() / 60, day = M.sun && hour > M.sun.rise && hour < M.sun.set ? 1 : 0
      lightAt = now
      for (const n of M.list) {
        if (n.zb || n.hub) continue
        const on = (n.group ? n.rows : [n.d]).map(lampOn)
        for (const half of lgBoth(n) ? ['0', '1'] : ['']) {
          const rows = half ? lgHalf(n, on, half) : on.filter(Boolean)
          const want = [].concat.apply([], rows.map(d => HO.lightColors(d))).slice(0, 8)
          if (!want.length) continue
          const m = glowTo(n, want, Math.max.apply(null, rows.map(levelOf)) * (n.ember ? LG_FAINT : 1), ease,
            half ? +half : n.ups ? lgHalf(n, on, '1').length / rows.length : 0, half)
          m.heads = lgOutlets(n, on)
          m.fx = rows.map(effectOf).filter(Boolean)[0] || null
          m.strip = m.fx && rows.length === 1 && rows[0].light && rows[0].light.caps && rows[0].light.caps.gradient > 1
          // how a gradient strip lays its colours out (since 0.43.0, as weather_fx gmodeOf: an effect it plays blends them)
          m.gmode = rows.length === 1 && rows[0].light && !m.strip ? rows[0].light.gmode || '' : ''
          live[n.id + (half === '1' ? LG_UP : '')] = true
        }
      }
      // the Objekte that give light (buildShines, since 0.44.0) while their device is shown as on: in their one colour,
      // their brightness and the effect of their kind – a string of lights twinkles, candles flicker
      for (const n of M.shines) {
        const d = M.rowById[n.device]
        if (!d || !carrierOn(n.key, d)) continue
        // (a tank in the tone it is drawn in: its colour, that of its lamp, else its own clear one)
        const tone = n.tank ? HO.spatialThings.glowOf(n.tank, M.rowById) : null
        if (tone) n.want[0] = tone === true ? rgbOf('accent-text') : tone
        const m = glowTo(n, n.want, levelOf(n) * (n.faint || 1), ease, n.ups ? 1 : 0)
        m.fx = n.effect; m.strip = false; m.gmode = ''
        live[n.id] = true
      }
      shining = []
      for (const id of Object.keys(glows)) {
        const m = glows[id], p = m.ph, fx = REDUCED ? null : m.fx
        if (!live[id]) { m.level -= m.level * ease; if (m.level < 0.01 || (M.nodes[m.n.id] || M.shineOf[m.n.id]) !== m.n) { delete glows[id]; continue } }
        const beat = !fx || m.strip ? 1 : fx === 'candle' || fx === 'fire' ? 0.82 + 0.1 * Math.sin(t * 7.3 + p) * Math.sin(t * 2.9 + 2 * p) + 0.08 * Math.sin(t * 13.1 + 3 * p) * Math.sin(t * 0.7 + p)
          : fx === 'sparkle' || fx === 'glisten' ? 0.9 + 0.1 * Math.pow(Math.abs(Math.sin(t * 1.3 + p)), 12) : 0.92 + 0.08 * Math.sin(t * 0.8 + p)
        m.now = m.level * beat * (1 - LC.DAY * day)
        // (`all`: every colour, for a line of light that shows them along its length – since 0.43.0)
        m.all = fx && m.strip && HO.effectColors ? HO.effectColors(fx, m.cols[0], 5, Math.floor(t * 8) / 8, p) : m.cols
        m.draw = three(m.all)
        shining.push(m)
      }
    }
    // The light of all lamps on the floors of the rooms; what passes a window lies outside as a faint glow.
    function drawLights(now) {
      if (!LC || !M.cast) return
      feedLights(now)
      if (!shining.length || !effectsOn()) return
      ctx.save(); ctx.beginPath()
      for (const f of M.faces) f.poly.forEach((q, i) => { const p = P(q[0], q[1], 0); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]) })
      ctx.clip()
      // (since 0.42.0 by the form of the lamp: a bar sheds an elongated pool from points along its length, every spot
      // a small pool of its own; the share that fills the whole room comes from the middle of the lamp)
      for (const m of shining) {
        const n = m.n, f = fixOf(n), geo = lightGeo(m, n), k = m.draw.length, all = LC.LIGHT * m.now * (m.half === '1' ? lgShare(m) : 1), a = all * lgDim(m.up), amb = n.face ? LC.AMBIENT : 0
        // a line of light casts from its whole length, as in the floor plan (lgPool, since 0.43.0)
        if (f.core) {
          const p = lgPool(m, 0)
          if (n.face) lgShed(n.face.poly, 0, f, p, a * amb)
          for (const q of geo.polys) lgShed(q.poly, 0, f, p, a * (1 - amb) / geo.polys.length)
          continue
        }
        for (let i = 0; n.face && i < k; i++) { const at = lgCentre(f, null, i, k); shed(n.face.poly, 0, at[0], at[1], gradOf(m, i, 0, m.draw[i]), a * amb / k) }
        geo.polys.forEach((q, j) => {
          const head = m.heads && m.heads[q.l.j]
          if (head) { if (head.c) shed(q.poly, 0, q.l.p[0], q.l.p[1], gradOf(m, 'h' + q.l.j, 0, head.c), all * lgDim(head.up) * (1 - amb) / geo.polys.length); return }
          const i = lgColour(f, q.l, j, k), at = lgCentre(f, q.l, i, k)
          shed(q.poly, 0, at[0], at[1], gradOf(m, i, 0, m.draw[i]), a * (1 - amb) / geo.polys.length)
        })
      }
      ctx.restore()
      for (const m of shining) {
        const f = fixOf(m.n), geo = lightGeo(m, m.n)
        if (geo.through) shed(geo.through, 0, f.src[0], f.src[1], gradOf(m, 0, 0, m.draw[0]), LC.LIGHT * m.now * (m.half === '1' ? lgShare(m) : 1) * lgDim(m.up) * LC.GLASS * LC.OUT * 0.5)
      }
    }
    // A cone of light from a spot down to its pool on the floor (since 0.42.0; `to` = the height it ends at: the ceiling for
    // one that shines upwards): the outline the head and the circle of the pool make on the canvas, filled with a fade
    // from the head on.
    function lgCone(h, z, to, c, a) {
      const r = clamp(Math.abs(z - to) * 0.32, 0.25, 1.2), apex = P(h[0], h[1], z), foot = P(h[0], h[1], to), pts = [apex]
      if (Math.abs(apex[1] - foot[1]) < 1) return
      for (let i = 0; i < 16; i++) pts.push(P(h[0] + Math.cos(i / 16 * TAU) * r, h[1] + Math.sin(i / 16 * TAU) * r, to))
      const g = ctx.createLinearGradient(apex[0], apex[1], foot[0], foot[1])
      g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, a * 0.12))
      ctx.beginPath()
      lgHull(pts).forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]) })
      ctx.closePath(); ctx.fillStyle = g; ctx.fill()
    }
    // The light in the room (not on economical devices): the walls a lamp sees take its colour, brightest at the
    // floor; three faint layers between floor and lamp fill the air – under a spot a cone of light instead; the lamp
    // itself gets a small halo (a bar along its length, every spot its own). What shines upwards (since 0.46) fills the
    // air between lamp and ceiling, the walls from the top and the ceiling above it.
    function drawGlow() {
      if (low || !LC || !M.cast || !effectsOn()) return
      for (const m of shining) {
        const n = m.n, f = fixOf(n), geo = lightGeo(m, n), c = m.draw[0], a = LC.LIGHT * m.now, k = m.draw.length
        for (const q of geo.walls) {
          const share = fall(Math.max(0, q.d - lgSeed(f) * f.pool) / f.pool)
          if (share <= 0.04) continue
          const w = q.w, foot = P(w.m[0], w.m[1], 0), top = P(w.m[0], w.m[1], H)
          const face = trace([[w.a[0], w.a[1], 0], [w.b[0], w.b[1], 0], [w.b[0], w.b[1], H], [w.a[0], w.a[1], H]], null, true)
          if (m.up < 0.98) rampFill(c, Math.min(1, 0.6 * a * share) * (1 - m.up), foot, top, face)
          if (m.up > 0.02) rampFill(c, Math.min(1, 0.6 * a * share) * m.up, top, foot, face)
        }
        const mid = geo.polys[f.a ? geo.polys.length >> 1 : 0].poly
        // one layer of the air (lgFar) at its height
        const air = (layer, share) => {
          const z = layer < 0 ? f.mid + lgFar(f, layer) : f.mid * layer / 4, area = z < 2.05 ? mid : geo.upper
          // (a line of light fills the air along its length, since 0.43.0)
          if (f.core) lgShed(area, z, f, lgPool(m, layer), a * share)
          else shed(area, z, f.src[0], f.src[1], gradOf(m, 0, layer, c), a * share)
        }
        if (f.form === 'spots') {
          geo.polys.forEach((q, j) => {
            const head = m.heads && m.heads[q.l.j], up = head ? head.up : m.up > 0.5, tone = head ? head.c : m.draw[j % k]
            if (tone) lgCone(q.l.p, f.bulbs[q.l.j] ? f.bulbs[q.l.j].z : f.z, up ? H : 0, tone, a * 0.3)
          })
          if (m.up > 0.02) air(-4, 0.2 * m.up)
        } else {
          // (a bar that stands upright shines to both sides of its middle)
          const up = m.half ? m.up : Math.max(m.up, 0.5 * Math.min(1, f.rise / H))
          for (let layer = 1; layer <= 3; layer++) {
            if (up < 0.98) air(layer, 0.14 * (1 - up))
            if (up > 0.02) air(-layer, 0.14 * up)
          }
          if (m.up > 0.02) air(-4, 0.2 * m.up)
        }
        const veil = m.half === '0' ? lgShare(m) : 1      // (the halo of a group that shines both ways: that of its upper side)
        if (f.halo) {
          // a line of light: one band along its outline, LG_HALO_W beyond it, in its colours along it, and a second
          // half as wide so that it grows brighter towards the body – as the floor plan lays its halo (since 0.43.0;
          // before, a small round halo of a fixed size in pixels at each of its points). Each band has half the
          // strength of the plan's one band: next to the body the two together are as strong as it, beyond half.
          const ends = barEnds(f, f.z)
          ctx.fillStyle = lgPaint(ctx, m.all || m.draw, ends[0], ends[1], m.gmode)
          ctx.globalAlpha = Math.min(0.15, LC.HALO * 0.55 * m.now / 2) * veil * fresh
          barPath(f, f.halo, f.z, LG_HALO_W); ctx.fill(); barPath(f, f.glow, f.z, LG_HALO_W / 2); ctx.fill()
          ctx.globalAlpha = fresh
          continue
        }
        // every outlet is a point of light with a soft halo of its own
        const r = (f.bulbs.length > 1 ? 14 : 22) * unit
        f.bulbs.forEach(b => {
          const tone = m.heads ? m.heads[b.j].c : m.draw[b.j % k], p = P(b.p[0], b.p[1], b.z)
          if (tone) halo(tone, p, r, Math.min(0.6, LC.HALO * 2.4 * m.now) * veil)
        })
      }
    }
    // The two points of the canvas the colours of a line of light at the height z run between: its ends, or – where it is
    // higher than long (since 0.46) – its lower and its upper end.
    function barEnds(f, z) {
      if (f.rise > 2 * f.half) return [P(f.src[0], f.src[1], z), P(f.src[0], f.src[1], z + f.rise)]
      return [P(f.a[0], f.a[1], z + f.rise / 2), P(f.b[0], f.b[1], z + f.rise / 2)]
    }
    // Trace the outline `area` of a line of light at the height z on the canvas: flat, or – upright – all it covers up to its
    // upper end; `more` = how far a halo reaches below and above it.
    function barPath(f, area, z, more) {
      if (!f.rise) { trace(area, z, true); return }
      const low = z - (more || 0), high = z + f.rise + (more || 0)
      ctx.beginPath()
      lgHull(area.map(q => P(q[0], q[1], low)).concat(area.map(q => P(q[0], q[1], high)))).forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]) })
      ctx.closePath()
    }
    // A line of light at its height, in its colours along it (`cols`, none = off: its diffuser is opal), never thinner than 2 px;
    // `rim` = the colour of its edge, or null.
    function drawBar(f, z, cols, gmode, rim) {
      const ends = barEnds(f, z), paint = cols.length > 1 ? lgPaint(ctx, cols, ends[0], ends[1], gmode) : cols.length ? rgba(cols[0], 1) : ink('text', HO.spatialThings.OPAL)
      barPath(f, f.body, z)
      if (!cols.length) { ctx.fillStyle = ink('bg', 0.9); ctx.fill() }
      ctx.fillStyle = paint; ctx.fill()
      if (rim) { ctx.strokeStyle = rim; ctx.lineWidth = 1; ctx.stroke() }
      const s = f.side.map(q => P(q[0], q[1], z))
      if (Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) < 2) { ctx.beginPath(); ctx.moveTo(ends[0][0], ends[0][1]); ctx.lineTo(ends[1][0], ends[1][1]); ctx.strokeStyle = paint; ctx.lineWidth = 2; ctx.stroke() }
    }
    // The walls as standing outlines that fade towards the top: the foot line bright, the face and the post at every
    // corner run out upwards; doors and passages leave them open. Economical devices get them lower and plain.
    function drawWalls() {
      const a = st.sel ? 0.75 : 1, top = low ? H * 0.7 : H
      for (const g of M.solid) {
        const on = trace([[g[0], g[1], 0], [g[2], g[3], 0], [g[2], g[3], top], [g[0], g[1], top]], null, true), x = (g[0] + g[2]) / 2, y = (g[1] + g[3]) / 2
        if (low) { ctx.fillStyle = ink('text', 0.028); ctx.fill() } else rampFill(rgbOf('text'), 0.085, P(x, y, 0), P(x, y, H), on)
      }
      ctx.beginPath()
      for (const g of M.solid) { const p = P(g[0], g[1], 0), q = P(g[2], g[3], 0); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]) }
      ctx.lineCap = 'round'; ctx.strokeStyle = ink('text', 0.55 * a); ctx.lineWidth = 1.5; ctx.stroke()
      for (const p of M.posts) line([[p[0], p[1], 0], [p[0], p[1], top]], null, low ? ink('text', 0.14 * a) : fade(p[0], p[1], H, 0.4 * a), 1)
    }
    // White of the strength `a` that runs out from the floor up to the height z above (x, y).
    function fade(x, y, z, a) {
      const f = P(x, y, 0), t = P(x, y, z), g = ctx.createLinearGradient(f[0], f[1], t[0], t[1])
      g.addColorStop(0, ink('text', a)); g.addColorStop(1, ink('text', 0))
      return g
    }
    // An upright pane over the line a–b between the heights z0 and z1.
    const pane = (a, b, z0, z1) => trace([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], null, true)
    // What stands open at an opening: a leaf (`turn` = how far it is open, `L` = its width) hung at a, with the arc of its
    // swing on the floor or at the height of the sill.
    function leaf(o, L, turn, z0, z1, tone, alpha) {
      const arc = [], a = o.a, d = o.d, n = o.n, at = w => [a[0] + (d[0] * Math.cos(w) + n[0] * Math.sin(w)) * L, a[1] + (d[1] * Math.cos(w) + n[1] * Math.sin(w)) * L]
      for (let i = 0; i <= 8; i++) arc.push(at(turn * i / 8))
      line(arc, z0, ink(tone, alpha * 0.5), 1)
      pane(a, arc[8], z0, z1); ctx.fillStyle = ink(tone, 0.12 * alpha); ctx.fill(); ctx.strokeStyle = ink(tone, alpha); ctx.lineWidth = 1; ctx.stroke()
    }
    // Windows, doors, passages and radiators: a door that is open – or has no contact, as in the floor plan – stands with
    // its leaf in the room, an open window with its sash, both in the colour of attention when a contact says so; a
    // roller shutter hangs as far down as it is; a radiator that heats lets warmth rise.
    function drawOpenings(now) {
      const blink = REDUCED ? 0.85 : 0.6 + 0.3 * Math.sin(now / 420)
      for (const o of M.gates) {
        const rows = o.ids.map(id => M.rowById[id]).filter(Boolean), a = o.a, b = o.b
        if (o.type === 'passage') {
          for (const e of [a, b]) line([[e[0], e[1], 0], [e[0], e[1], 2.1]], null, ink('text', 0.3), 1)
          line([[a[0], a[1], 2.1], [b[0], b[1], 2.1]], null, ink('text', 0.16), 1)
        } else if (o.type === 'radiator') {
          const heats = rows.some(d => d.online && HO.devClass(d).indexOf('heat') >= 0), k = 0.14, p = [a[0] + o.n[0] * k, a[1] + o.n[1] * k], q = [b[0] + o.n[0] * k, b[1] + o.n[1] * k]
          const fins = Math.max(2, Math.round(o.L / 0.25)), tone = ink(heats ? 'valve' : 'text', heats ? 0.85 : 0.3)
          pane(p, q, 0.15, 0.85); ctx.fillStyle = ink(heats ? 'valve' : 'text', heats ? 0.1 : 0.03); ctx.fill(); ctx.strokeStyle = tone; ctx.lineWidth = 1; ctx.stroke()
          ctx.beginPath()
          for (let i = 1; i < fins; i++) { const x = mix(p[0], q[0], i / fins), y = mix(p[1], q[1], i / fins), u = P(x, y, 0.22), v = P(x, y, 0.78); ctx.moveTo(u[0], u[1]); ctx.lineTo(v[0], v[1]) }
          ctx.strokeStyle = ink(heats ? 'valve' : 'text', heats ? 0.4 : 0.14); ctx.stroke()
          if (!heats || REDUCED) continue
          for (let i = 0; i < (low ? 3 : 6); i++) {
            const f = (now / 2600 + i * 0.37) % 1, t = (i * 0.61 + 0.2) % 1, u = P(mix(p[0], q[0], t), mix(p[1], q[1], t), 0.9 + f * 1.6)
            ctx.beginPath(); ctx.arc(u[0], u[1], 1.6, 0, TAU); ctx.fillStyle = ink('valve', 0.8 * (1 - f)); ctx.fill()
          }
        } else {
          const contacts = rows.filter(d => d.kind !== 'cover' && (d.kind === 'contact' || d.open != null)), open = contacts.some(d => d.open && d.online)
          const door = o.type === 'door', z0 = door ? 0 : 0.9, z1 = door ? 2.1 : 2.2, away = open || (door && !contacts.length)
          const tone = open ? 'warn' : 'accent-text'
          pane(a, b, z0, z1)
          if (!away || open) { ctx.fillStyle = ink(tone, open ? 0.14 : 0.04); ctx.fill() }
          ctx.strokeStyle = ink(tone, open ? blink : away ? 0.2 : 0.3); ctx.lineWidth = open ? 1.5 : 1; ctx.stroke()
          if (away) leaf(o, door ? o.L : o.L * 0.75, door ? Math.PI / 2 : Math.PI / 4, z0, z1, tone, open ? 0.7 : 0.3)
          const shut = rows.filter(d => d.kind === 'cover' && d.online && d.position != null).map(d => +d.position || 0)
          if (shut.length) shutter(a, b, z0, z1, clamp(Math.max.apply(null, shut) / 100, 0, 1))
        }
      }
    }
    // A roller shutter, closed to the share `f`: slats from the top down to its lower edge.
    function shutter(a, b, z0, z1, f) {
      if (f < 0.02) return
      const end = mix(z1, z0, f), n = Math.max(1, Math.round((z1 - end) / 0.17))
      pane(a, b, end, z1); ctx.fillStyle = ink('text', 0.12); ctx.fill()
      ctx.beginPath()
      for (let i = 0; i <= n; i++) { const z = mix(z1, end, i / n), p = P(a[0], a[1], z), q = P(b[0], b[1], z); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]) }
      ctx.strokeStyle = ink('text', 0.3); ctx.lineWidth = 1; ctx.stroke()
    }
    // Balconies and terraces: a faint floor with its planks or tiles, before the rooms; their railing (`rail`) after the walls.
    function drawDecks(rail) {
      for (const d of M.decks) {
        if (rail) {
          ctx.beginPath()
          for (const g of d.rail) for (const z of [0.45, 0.9]) { const p = P(g[0], g[1], z), q = P(g[2], g[3], z); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]) }
          for (const c of d.posts) { const p = P(c[0], c[1], 0), q = P(c[0], c[1], 0.9); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]) }
          ctx.strokeStyle = ink('text', 0.2); ctx.lineWidth = 1; ctx.stroke()
          continue
        }
        trace(d.poly, 0, true); ctx.fillStyle = ink('text', 0.035); ctx.fill(); ctx.strokeStyle = ink('text', 0.3); ctx.lineWidth = 1; ctx.stroke()
        ctx.beginPath()
        for (const g of d.seams) { const p = P(g[0], g[1], 0), q = P(g[2], g[3], 0); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]) }
        ctx.strokeStyle = ink('text', 0.09); ctx.stroke()
      }
    }
    // The stairwells down to the floor below: a dark pit, its treads fading as they lead down (the rim cuts them off).
    function drawWells() {
      for (const w of M.wells) {
        const pit = [w.pt(0, -1), w.pt(1, -1), w.pt(1, 1), w.pt(0, 1)]
        ctx.save()
        trace(pit, 0, true); ctx.fillStyle = ink('bg', 0.85); ctx.fill(); ctx.clip()
        for (let i = 0; i < w.steps; i++) {
          const z = -(1 - (i + 1) / w.steps) * H, k = i / w.steps, g = [w.pt(k, -1), w.pt(k, 1), w.pt(k + 1 / w.steps, 1), w.pt(k + 1 / w.steps, -1)]
          trace(g, z, true); ctx.fillStyle = ink('text', 0.07 * k); ctx.fill(); ctx.strokeStyle = ink('text', 0.06 + 0.3 * k * k); ctx.lineWidth = 1; ctx.stroke()
        }
        ctx.restore()
        trace(pit, 0, true); ctx.strokeStyle = ink('text', 0.35); ctx.lineWidth = 1; ctx.stroke()
      }
    }
    // The stairs up: treads rising to the ceiling, fainter towards the top like the walls, the far ones first.
    function drawStairs() {
      for (const w of M.stairs) {
        const up = P(w.pt(1, 0)[0], w.pt(1, 0)[1], 0)[1] < P(w.pt(0, 0)[0], w.pt(0, 0)[1], 0)[1]      // the head is the far end
        for (let j = 0; j < w.steps; j++) {
          const i = up ? w.steps - 1 - j : j, t = i / w.steps, u = (i + 1) / w.steps, z0 = t * H, z1 = u * H, a = 1 - 0.75 * u
          const l = w.pt(t, -1), r = w.pt(t, 1), l2 = w.pt(u, -1), r2 = w.pt(u, 1)
          pane(l, r, z0, z1); ctx.fillStyle = ink('bg', 0.4 * a); ctx.fill(); ctx.strokeStyle = ink('text', 0.16 * a); ctx.lineWidth = 1; ctx.stroke()
          trace([l, r, r2, l2], z1, true); ctx.fillStyle = ink('card-3', 0.6 * a); ctx.fill(); ctx.strokeStyle = ink('text', 0.45 * a); ctx.stroke()
        }
      }
    }
    let heatPat = { key: '', pat: null, img: null, cv: null, at: 0 }
    /* The heat map on the floors (HO.floorplan.heatImage, taken over with every refresh as `M.heat`): the image laid into
       every room; cold air at an open window displaces it, slowly pulsing (drawn into a small copy, a few times a second). */
    function drawHeat(now) {
      const h = M.heat
      if (!h) return
      const pulse = h.cold.length && !low && !REDUCED, key = h.key + JSON.stringify(h.cold)
      if (heatPat.key !== key || (pulse && now - heatPat.at > 110)) {
        let from = h.canvas
        if (h.cold.length) {
          // (the copy lies in plain memory: a pattern of a canvas of the graphics card is read back from it – 30 ms in Firefox)
          const w = h.canvas.width, hh = h.canvas.height, k = w / h.width, beat = pulse ? 0.93 + 0.07 * Math.sin(now / 700) : 1
          if (!heatPat.cv || heatPat.cv.width !== w || heatPat.cv.height !== hh) heatPat.cv = fadeCanvas(w, hh).cv
          const cv = heatPat.cv, g = cv.getContext('2d')
          g.globalCompositeOperation = 'copy'; g.drawImage(h.canvas, 0, 0); g.globalCompositeOperation = 'destination-out'
          for (const c of h.cold) {
            const r = c.r * k * beat, x = c.x * k, y = c.y * k, gr = g.createRadialGradient(x, y, 0, x, y, r)
            gr.addColorStop(0, 'black'); gr.addColorStop(0.45, 'black'); gr.addColorStop(1, 'transparent')
            g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r)
          }
          heatPat.cv = from = cv
        }
        heatPat.pat = ctx.createPattern(from, 'no-repeat'); heatPat.img = from; heatPat.key = key; heatPat.at = now
      }
      for (const f of M.faces) {
        traceRoom(f, 0); plane(f.label[0], f.label[1], 0)
        ctx.scale(h.width / h.canvas.width, h.height / h.canvas.height)
        ctx.globalAlpha = (compact ? 0.8 : 0.5) * fresh; stamp(heatPat.img, heatPat.pat, 'evenodd')
        flatView()
      }
      ctx.globalAlpha = 1
    }
    // Every room carries its temperature as a column at its middle, with a tick at the temperature it is set to.
    function drawColumns() {
      for (const f of M.faces) {
        const row = f.key && roomRow(f.key)
        if (!row || row.temperature == null) continue
        const h = clamp((row.temperature - 12) / 14, 0.08, 1) * H, c = HO.tempRGB(row.temperature), x = f.label[0], y = f.label[1]
        line([[x, y, 0], [x, y, h]], null, rgba(c, 0.95), 2.5)
        const top = P(x, y, h)
        ctx.beginPath(); ctx.arc(top[0], top[1], 3, 0, TAU); ctx.fillStyle = rgba(c, 1); ctx.fill()
        if (row.target == null) continue
        const tz = clamp((row.target - 12) / 14, 0.08, 1) * H, tp = P(x, y, tz)
        ctx.strokeStyle = ink('soll', 0.95); ctx.lineWidth = 1.5
        ctx.beginPath(); ctx.moveTo(tp[0] - 6, tp[1]); ctx.lineTo(tp[0] + 6, tp[1]); ctx.stroke()
      }
    }
    /* The other floors, above and below the one shown: at rest faint outlines. Pulled apart (since 0.41.0, `explode`)
       they stand further from each other and each is a small home of its own: its rooms with their names, low walls,
       the light of its lamps on the floor, its devices on their stems and its data lines, laid by the same rules as
       on the floor shown (`subOf`). Lines that change the floor run up and down in the walls, every hub its own riser (`drawSpine`). The floor pointed at stands out, and every floor carries its name. `side`: -1 draws the floors
       below (before the floor shown), 1 the ones above (after it). */
    // The model of another floor, built when it is first needed (kept until the scene is built anew).
    const subOf = f => subs[f.id] || (subs[f.id] = build(Object.assign({}, st, { floorId: f.id })))
    // The colour of the light a node gives right now (a lamp or a group with a lamp that is on), or null.
    function litOf(n) {
      const rows = (n.group ? n.rows : [n.d]).map(r => M.rowById[r.id] || r)
      const lamp = rows.map(r => r.kind === 'light' ? lampOn(r) : null).find(Boolean)
      return lamp ? HO.lightColors(lamp)[0] : null
    }
    // The risers (buildSpine, since 0.42.0 one per hub): the lines that change the floor run upright in a wall, each
    // as its own stroke like on the floor – quiet at rest, bright while a signal travels on it or its device or hub is
    // chosen. At rest a riser shows one storey up and down from the floor shown; pulled apart, all of it.
    function drawSpine(now) {
      const sp = M.spine, lit = {}, rest = st.sel ? 0.14 : 0.28, here = M.floor.level || 0, s = selNode()
      if (!sp) return
      for (const n of M.lines) if (n.run) lit[n.run.i] = Math.max(lit[n.run.i] || 0, hot(n) ? 1 : live(n, now))
      for (const id of Object.keys(M.back)) {
        const b = M.back[id]
        if (b.run) lit[b.run.i] = Math.max(lit[b.run.i] || 0, s && s.hub && (s.id === id || s.d.core) ? 1 : live(b, now))
      }
      // a chosen hub lights its own riser – also one that only carries its devices of other floors (integration of 0.42.0)
      const own = s && s.hub && M.rtRiser ? M.rtRiser[s.id] : null
      if (own) lit[own.i] = 1
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'
      for (const r of sp.runs) {
        const on = lit[r.i] || 0
        for (let k = 1; k < r.lv.length; k++) {
          const alpha = r.lv[k - 1] - here >= -1 && r.lv[k] - here <= 1 ? 1 : boom
          if (alpha >= 0.02) line(r.steps[k], null, ink('accent-text', mix(rest, 0.95, on) * alpha), on ? 1.5 : 1)
        }
      }
    }
    // The names of the rooms of a floor, written onto it (while apart the buttons with the names are hidden).
    function drawNames(S, z, hot) {
      for (const f of S.faces) {
        if (!f.name) continue
        const p = P(f.label[0], f.label[1], z + 0.3)
        ctx.fillStyle = ink(hot ? 'text' : 'muted', (hot ? 0.95 : 0.75) * boom); ctx.fillText(f.name.toUpperCase(), p[0], p[1])
      }
    }
    // A lamp of another floor while the floors are apart, reduced to its outline (since 0.42.0): a bar as a line, a
    // rail with a dot for every spot, a floor lamp on its pole – in its light while it shines. A pendant and a ceiling
    // light stay a dot like every device (returns false for them).
    function lgStorey(n, d, z, a, c) {
      const f = n.lg, h = z + f.z, tone = c ? rgba(c, a) : !d.online ? ink('muted', 0.6 * a) : ink('text', 0.5 * a)
      const dot = (p, r) => { const q = P(p[0], p[1], h); ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, TAU); ctx.fillStyle = tone; ctx.fill() }
      // a bar, a long ceiling light or a rail that stands (below LG_HANG_M, since 0.43.0) on a stem from its floor up
      // to its height
      if ((f.a || f.heads) && !f.hang) line([[f.src[0], f.src[1], z], [f.src[0], f.src[1], h]], null, ink('text', 0.16 * a), 1)
      if (f.rise) line([[f.src[0], f.src[1], h], [f.src[0], f.src[1], h + f.rise]], null, tone, 2.5)
      else if (f.a) line([[f.a[0], f.a[1], h], [f.b[0], f.b[1], h]], null, tone, 2.5)
      else if (f.heads) { line(f.heads.map(p => [p[0], p[1], h]), null, ink('text', 0.3 * a), 1); f.heads.forEach(p => dot(p, 2.5)) }
      else if (f.form === 'floor') { line([[f.base[0], f.base[1], z], [f.src[0], f.src[1], h]], null, ink('text', 0.3 * a), 1); dot(f.src, 3) }
      else return false
      return true
    }
    // The light of a lamp (or a shining Objekt) on the floor of another floor while they are apart, in the colour c (by
    // the form of the lamp since 0.42.0: three glows along a bar, a small one under every spot).
    function storeyGlow(n, c, z, a) {
      for (const s of lgSpots(n)) {
        const p = P(s[0], s[1], z + ZF), r = s[2] * p[2]
        ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(1, sel); halo(c, [0, 0], r, 0.42 * a); ctx.restore()
      }
    }
    // One of the other floors while they are apart: floor, light, low walls, lines, devices, names.
    function drawStorey(g, S, hot) {
      const z = g.z, tone = hot ? 'accent-text' : 'text', a = boom, h = 1.1 * a
      ctx.beginPath()
      for (const poly of g.faces) {
        poly.forEach((q, i) => { const p = P(q[0], q[1], z); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]) })
        ctx.closePath()
      }
      ctx.fillStyle = ink(tone, (hot ? 0.12 : 0.05) * a); ctx.fill()
      if (!low) {
        ctx.save(); ctx.clip()
        for (const n of S.list) {
          const c = n.hub ? null : litOf(n)
          if (c) storeyGlow(n, c, z, a)
        }
        // the Objekte of that floor that give light (buildShines, since 0.44.0) while their device is shown as on
        for (const n of S.shines || []) {
          const d = M.rowById[n.device]
          if (d && carrierOn(n.key, d)) storeyGlow(n, n.want[0], z, a)
        }
        ctx.restore()
        for (const pts of g.lines) for (let i = 1; i < pts.length; i++) {
          trace([[pts[i - 1][0], pts[i - 1][1], z], [pts[i][0], pts[i][1], z], [pts[i][0], pts[i][1], z + h], [pts[i - 1][0], pts[i - 1][1], z + h]], null, true)
          ctx.fillStyle = ink(tone, (hot ? 0.1 : 0.06) * a); ctx.fill()
        }
        for (const pts of g.lines) (hot ? line : dashed)(pts, z + h, ink(tone, (hot ? 0.6 : 0.34) * a), 1)
      }
      // its decks and stairs in outline
      for (const poly of g.decks) { trace(poly, z, true); ctx.fillStyle = ink(tone, 0.03 * a); ctx.fill(); ctx.strokeStyle = ink(tone, (hot ? 0.4 : 0.22) * a); ctx.lineWidth = 1; ctx.stroke() }
      ctx.beginPath()
      for (const w of g.stairs) for (let i = 0; i <= w.steps; i++) {
        const l = w.pt(i / w.steps, -1), r = w.pt(i / w.steps, 1), p = P(l[0], l[1], z + h * i / w.steps), q = P(r[0], r[1], z + h * i / w.steps)
        ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1])
      }
      ctx.strokeStyle = ink(tone, (hot ? 0.4 : 0.24) * a); ctx.lineWidth = 1; ctx.stroke()
      drawThings(g.id, z, h / H, (hot ? 0.8 : 0.55) * a)
      ctx.beginPath()
      for (const s of S.idle) {
        const p = P(s[0][0], s[0][1], z + ZF), q = P(s[1][0], s[1][1], z + ZF)
        ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1])
      }
      ctx.strokeStyle = ink('accent-text', (hot ? 0.45 : 0.28) * a); ctx.lineWidth = 1; ctx.stroke()
      for (const id of Object.keys(S.back)) line(S.back[id].flat, z + ZF, ink('accent-text', 0.5 * a), 1.5)
      for (const n of S.list) {
        if (n.hub) continue
        const d = M.rowById[n.d.id] || n.d, c = litOf(n), p = P(n.x, n.y, z + n.z)
        if (n.lg && lgStorey(n, d, z, a, c)) continue
        line([[n.x, n.y, z], [n.x, n.y, z + n.z]], null, ink('text', 0.16 * a), 1)
        ctx.beginPath(); ctx.arc(p[0], p[1], c ? 3.5 : 2.5, 0, TAU)
        ctx.fillStyle = c ? rgba(c, a) : !d.online ? ink('muted', 0.6 * a) : active(d) ? ink('ok', a) : ink('accent-text', 0.75 * a); ctx.fill()
      }
      drawNames(S, z, hot)
    }
    // Draw the other floors of one side (see above).
    function drawGhosts(side) {
      if (compact) return
      const chosen = boomGoal ? M.floors[floorPick] : null, apart = boom > 0.02
      for (const g of M.ghosts) {
        if ((g.z > 0 ? 1 : -1) !== side) continue
        const hot = !!chosen && chosen.id === g.id, tone = hot ? 'accent-text' : 'text', f = M.floors.find(o => o.id === g.id)
        if (apart && f) drawStorey(g, subOf(f), hot)
        // a floor that is not pointed at is drawn in dashes – the one shown and the one pointed at in full lines
        for (const pts of g.lines) (hot ? line : dashed)(pts, g.z, ink(tone, mix(0.16, hot ? 0.85 : 0.4, boom)), hot ? 1.5 : 1)
        if (!g.lines.length) continue
        const p = P(g.lines[0][0][0], g.lines[0][0][1], g.z)
        ctx.fillStyle = ink(hot ? 'text' : 'muted', mix(0.5, 1, boom)); ctx.fillText(g.name, p[0], p[1] - 10)
      }
      if (side < 0 || !apart || !M.walls.length) return
      const q = M.walls[0].pts[0], p = P(q[0], q[1], 0)
      ctx.fillStyle = ink(chosen === M.floor ? 'text' : 'muted', boom); ctx.fillText(M.floor.label, p[0], p[1] - 10)
      drawNames(M, 0, chosen === M.floor)
    }

    /* ----- the floors pulled apart (since 0.41.0): the eye steps back, the floors move away from each other, one of
       them is pointed at (wheel, dragging up and down, arrow keys, the switch) and opened (a tap, Enter, pinching
       in): the scene is built for it and the floors close again around it. */
    // Pull the floors apart, or let them close again.
    function explode(on) {
      if (!M || compact || M.floors.length < 2 || !!boomGoal === !!on) return
      boomGoal = on ? 1 : 0
      if (on) { floorPick = Math.max(0, M.floors.indexOf(M.floor)); if (st.sel) select(null); M.floors.forEach(f => { if (f !== M.floor) subOf(f) }) }
      el.classList.toggle('sp-apart', !!on)
      drawFloorSwitch(); drawHint(); holdView()
      dirty = true
    }
    // Point at a floor while they are apart (its number in the list, the lowest first).
    function pointAt(i) {
      floorPick = clamp(i, 0, M.floors.length - 1)
      rgKeep = null      // pointed elsewhere by hand: a satellite kept for the way there (rgGoto) is not brought along
      drawFloorSwitch(); holdView()
      dirty = true
    }
    // Open the floor pointed at: the scene is built for it – the eye stays where it is – and the floors close.
    function openFloor() {
      const f = M.floors[floorPick]
      if (f && f !== M.floor) {
        if (!compact) lift -= ((f.level || 0) - (M.floor.level || 0)) * (STOREY + boom * SPREAD)
        // the models of the other floors stay as they are, and the floor left behind becomes one of them
        const keep = subs, old = M
        st.floorId = f.id; st.sel = null
        rebuild(true)
        subs = keep; subs[old.floor.id] = old; delete subs[f.id]
        fresh = 0
        if (opts.onFloor) opts.onFloor(st.floorId)
      }
      explode(false)
      // the way to another floor from a satellite (rgGoto): it stays chosen there, its lines fade in anew
      if (rgKeep) { const k = rgKeep; rgKeep = null; select(k) }
    }
    // The floor under a point of the canvas while they are apart (its number), or -1. The floor pointed at comes
    // first: where two floors cover each other on the screen, a click on the one pointed at opens that one (before
    // 0.42.0 the upper one won, and a click to confirm the floor chosen with the wheel could open another).
    function floorUnder(x, y) {
      const on = i => {
        const f = M.floors[i], g = f && M.ghosts.find(o => o.id === f.id), polys = !f ? [] : f === M.floor ? M.faces.map(o => o.poly) : g ? g.faces : []
        return polys.some(poly => inPoly(poly.map(q => P(q[0], q[1], g ? g.z : 0)), [x, y]))
      }
      if (on(floorPick)) return floorPick
      for (let i = M.floors.length - 1; i >= 0; i--) if (on(i)) return i
      return -1
    }
    // A tap or a click while the floors are apart (since 0.42.0): on a floor it opens that floor, anywhere else on
    // the stage the floor pointed at – the click confirms what the wheel, dragging or the arrow keys chose.
    function rgOpenAt(x, y) {
      const i = floorUnder(x, y)
      if (i >= 0 && i !== floorPick) pointAt(i)
      openFloor()
    }
    // Go to another floor from the readout or the scene of a satellite: the floors part, the eye travels there and
    // they close around it; the satellite stays chosen, so its lines now reach what stands there.
    function rgGoto(id) {
      const i = M ? M.floors.findIndex(f => f.id === id) : -1
      if (i < 0 || M.floors[i] === M.floor) return
      const keep = st.sel && st.sel.type === 'fact' ? st.sel : null
      explode(true); pointAt(i)
      rgKeep = keep
      setTimeout(() => { if (alive && boomGoal && floorPick === i) openFloor() }, REDUCED ? 0 : 700)
    }
    // Build the models of the other floors ahead, one in each quiet moment (since 0.42.0): pulling the floors apart and
    // the lines of a satellite to another floor then find them ready instead of building all of them in one frame.
    function rgWarm() {
      if (rgWarmT || compact || !alive || !M || M.floors.length < 2) return
      // (a plain timer: Safari has no idle callback, and test_compat bans its name)
      const later = fn => setTimeout(fn, 1500)
      // one floor per quiet moment, then the next
      const step = () => {
        rgWarmT = 0
        if (!alive || !M) return
        const f = M.floors.find(o => o !== M.floor && !subs[o.id])
        if (!f) return
        // not while the scene is being turned or zoomed: then the next quiet moment
        if (performance.now() - touched < 1500 || gesture) { rgWarmT = later(step); return }
        subOf(f)
        rgWarm()
      }
      rgWarmT = later(step)
    }

    /* ----- drawing: devices and hubs */
    const active = d => { const c = HO.devClass(d); return !!c && c !== 'off' }
    // The ring around what is chosen.
    function chosenRing(p, r, now) {
      ctx.beginPath(); ctx.arc(p[0], p[1], r + (REDUCED ? 0 : Math.sin(now / 300)), 0, TAU)
      ctx.strokeStyle = ink('accent-text', 0.95); ctx.lineWidth = 1.5; ctx.stroke()
    }
    // An icon of the interface in the middle of (x, y), `size` pixels wide.
    function glyph(name, x, y, size, color) {
      const path = HO.glyphPath && (HO.glyphPath(name) || HO.glyphPath('device'))
      if (!path) return
      ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 24, size / 24)
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(path); ctx.restore()
    }
    /* The marks of a device or a group (as in the floor plan, at the same corners): lock top left, weak battery top right,
       no contact, fault or alarm bottom right. Worked out with every refresh (`markUp`), not in every frame. */
    function markUp(n) {
      const rows = n.hub ? [] : n.group ? n.rows : [n.d], fault = d => d.alarm || (d.errors && d.errors.length) || (HO.alerts && HO.alerts.issues(d).length)
      const offline = rows.some(d => !d.online), bad = rows.some(d => d.online && fault(d))
      n.marks = { lock: !n.group && !!rows.length && !!rows[0].locked, battery: rows.some(HO.lowBattery), offline, fault: bad, alarm: rows.some(d => d.alarm) }
      if (!n.marks.lock && !n.marks.battery && !offline && !bad) n.marks = null
    }
    // Draw them around p, `e` pixels from its middle.
    function drawMarks2(n, p, e, now) {
      const m = n.marks, r = 5.5 * unit
      if (!m) return
      // one mark: a small disc with its sign
      const at = (sx, sy, tone, sign) => {
        const x = p[0] + sx * e, y = p[1] + sy * e
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = tone; ctx.fill(); ctx.strokeStyle = ink('bg-2', 0.95); ctx.lineWidth = 1; ctx.stroke()
        ctx.beginPath(); sign(x, y, r); ctx.lineWidth = 1.2 * unit; ctx.lineCap = 'round'; ctx.stroke()
      }
      if (m.lock) at(-1, -1, ink('card-3', 1), (x, y, q) => { ctx.rect(x - q * 0.42, y - q * 0.08, q * 0.84, q * 0.52); ctx.moveTo(x - q * 0.24, y - q * 0.08); ctx.arc(x, y - q * 0.2, q * 0.24, Math.PI, 0); ctx.strokeStyle = ink('text', 1) })
      if (m.battery) at(1, -1, ink('warn', 1), (x, y, q) => { ctx.rect(x - q * 0.5, y - q * 0.28, q * 0.8, q * 0.56); ctx.moveTo(x + q * 0.5, y - q * 0.1); ctx.lineTo(x + q * 0.5, y + q * 0.1); ctx.strokeStyle = ink('bg', 1) })
      if (m.offline) at(m.fault ? -1 : 1, 1, ink('bad', 1), (x, y, q) => { ctx.moveTo(x - q * 0.36, y - q * 0.36); ctx.lineTo(x + q * 0.36, y + q * 0.36); ctx.moveTo(x + q * 0.36, y - q * 0.36); ctx.lineTo(x - q * 0.36, y + q * 0.36); ctx.strokeStyle = ink('text', 1) })
      if (m.fault) at(1, 1, ink('warn', m.alarm && !REDUCED ? 0.7 + 0.3 * Math.sin(now / 190) : 1), (x, y, q) => { ctx.moveTo(x, y - q * 0.48); ctx.lineTo(x, y + q * 0.1); ctx.moveTo(x, y + q * 0.46); ctx.lineTo(x, y + q * 0.47); ctx.strokeStyle = ink('bg', 1) })
    }
    // The name of a node under it: always for the one under the pointer; with `names` for all, once the eye is near
    // (compact: always).
    function nameTag(n, text, p, below) {
      const a = n === hover && !compact ? 1 : st.names ? (compact ? 1 : close) * (1 - boom) : 0
      if (a < 0.02 || !text) return
      if (n.wideOf !== text || n.wideIn !== family) { n.wideOf = text; n.wideIn = family; n.wide = ctx.measureText(text).width / 2 + 3 }
      nameList.push({ n, text, x: p[0], y: p[1] + below, a, first: n === hover })
    }
    const nameList = []      // the names of this frame
    // Write the names of this frame, none over another: the one under the pointer first, then the ones shown before (so
    // that they do not take turns while the scene moves), a name without room is left out.
    function writeNames() {
      nameList.sort((a, b) => (b.first ? 1 : 0) - (a.first ? 1 : 0) || (b.n.named ? 1 : 0) - (a.n.named ? 1 : 0))
      if (!nameList.length) return
      // the names of the rooms (drawLabels) keep their place
      const set = M.faces.filter(f => f.key).map(f => { const p = labelAt(f); return { x: p[0], y: p[1] - 28, w: f.name.length * 4.6 + 4, h: 24 } })
      for (const t of nameList) {
        const w = t.n.wide
        if (compact) t.x = clamp(t.x, w, Math.max(w, W - w))
        t.n.named = t.first || !set.some(o => Math.abs(o.x - t.x) < o.w + w && Math.abs(o.y - t.y) < o.h)
        if (!t.n.named) continue
        set.push({ x: t.x, y: t.y, w, h: 14 })
        ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = ink('bg', 0.7 * t.a); ctx.strokeText(t.text, t.x, t.y)
        ctx.fillStyle = ink(t.first ? 'text' : 'text-2', 0.95 * t.a); ctx.fillText(t.text, t.x, t.y)
      }
      nameList.length = 0
    }
    // How far a node has opened from its dot to its glyph (0…1): near the eye, chosen or under the pointer; it eases.
    function openness(n, chosen) {
      const want = chosen || n === hover ? 1 : close
      n.open = n.open == null || REDUCED ? want : mix(n.open, want, 0.22)
      if (Math.abs(n.open - want) < 0.01) n.open = want; else dirty = true
      return n.open
    }
    // The glyph node: a small dark disc with a thin rim in the colour of the state and the icon in it (`o` = how far it
    // has opened from the dot `r0`). Returns its radius.
    function glyphNode(p, o, r0, name, tone, on, dashed) {
      const r = mix(r0, 11 * Math.max(unit, 0.8), o)
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.fillStyle = ink('bg', 0.92 * o); ctx.fill()
      if (dashed) ctx.setLineDash([3, 3])
      ctx.strokeStyle = tone; ctx.lineWidth = on ? 1.75 : 1.25; ctx.stroke()
      if (dashed) ctx.setLineDash([])
      if (o > 0.3) glyph(name, p[0], p[1], r * 1.22, ink('text', 0.95 * (o - 0.3) / 0.7))
      return r
    }
    // One device on its stem: a dot at rest – green while it is active, a lamp in its light, grey without contact –, its
    // glyph node from near, chosen or under the pointer. One with a plan symbol keeps the dot: its body says what it is.
    function drawDot(n, chosen, now) {
      const d = n.d, lamp = d.kind === 'light' ? lampOn(d) : null, p = P(n.x, n.y, n.z), on = d.kind === 'light' ? !!lamp : d.online && active(d)
      line([[n.x, n.y, n.zb], [n.x, n.y, n.z]], null, ink('text', 0.18), 1)
      const cols = lamp ? HO.lightColors(lamp) : [], o = n.thing ? 0 : openness(n, chosen)
      const tone = !d.online ? ink('muted', 0.8) : cols.length ? rgba(cols[0], 1) : on ? ink('ok', 1) : ink('accent-text', 0.85)
      let r = (on ? 4.5 : 3.5) * unit
      if (o > 0.02) r = glyphNode(p, o, r, d.kind, tone, on)
      if (o < 0.98) {
        ctx.beginPath(); ctx.arc(p[0], p[1], (on ? 4.5 : 3.5) * unit, 0, TAU); ctx.globalAlpha = fresh * (1 - o)
        if (!d.online) { ctx.strokeStyle = tone; ctx.lineWidth = 1.5; ctx.stroke() } else { ctx.fillStyle = tone; ctx.fill() }
        ctx.globalAlpha = fresh
      }
      drawMarks2(n, p, mix(8 * unit, r * 0.8 + 2, o), now)
      nameTag(n, d.name, p, r + 9)
      if (chosen) chosenRing(p, o ? r + 4 : 10, now)
    }
    // A bulb: the point a lamp shines from – filled in its colour, an empty ring while it is off.
    function drawBulb(b, zb, tone, rim, a) {
      const p = P(b.p[0], b.p[1], zb + b.z), r = clamp(b.r * p[2] * 0.42, 2.2, tone ? 6.5 : 5) * unit
      ctx.beginPath(); ctx.arc(p[0], p[1], tone ? r : r * 0.8, 0, TAU)
      ctx.fillStyle = tone ? rgba(tone, a == null ? 1 : a) : ink('bg', 0.9); ctx.fill()
      if (!tone) { ctx.strokeStyle = rim; ctx.lineWidth = 1.25; ctx.stroke() }
    }
    /* A lamp as what it is: the fixture of the library in the dark of the scene with a thin rim, and the bulb it shines
       from in the colour it shines right now – empty while off, grey without contact; only a line of light shines along
       its line. What hangs below the ceiling hangs on a cord, what stands on furniture has a stem from the floor. A group
       drawn with a lamp is such a fixture too: its outlets take the colours of its members that are on in turn (lgOutlets). In the
       mode "Höhen einstellen" drawHeights marks it. */
    function lgDrawLamp(n, chosen, now) {
      const f = n.lg, z = n.z, zb = n.zb, rows = n.group ? n.rows : [n.d], online = rows.some(d => d.online), on = rows.map(lampOn), shine = on.filter(Boolean), outs = lgOutlets(n, on)
      const colours = list => online ? [].concat.apply([], list.map(d => HO.lightColors(d))).slice(0, 8) : []
      const cols = colours(shine), lit = shine.length > 0
      // the upper side of a light that shines both ways (lgBoth): what one sees of it from above
      const top = lgBoth(n) ? colours(lgHalf(n, on, '1')) : []
      const rim = !online ? ink('muted', 0.8) : ink('text', lit ? 0.4 : 0.6)
      const cord = p => { if (f.hang && !f.corded && H - f.z - f.rise > 0.2) line([[p[0], p[1], zb + H], [p[0], p[1], z + f.rise]], null, ink('text', 0.2), 1) }
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'
      if (!f.hang && (f.form !== 'floor' || f.z - f.std / LG_ROOM_M * H > 0.05)) line([[f.src[0], f.src[1], zb], [f.src[0], f.src[1], z]], null, ink('text', 0.18), 1)
      if (f.rise) cord(f.src)
      else if (f.a) { cord(f.a); cord(f.b) } else if (f.heads) { cord(f.heads[0]); cord(f.heads[f.heads.length - 1]) } else cord(f.src)
      if (f.solid && things) things.solid(f.solid, { z: zb, dark: true, rim })
      if (f.a) {
        const d = rows[0]
        drawBar(f, z, top.length ? colours(lgHalf(n, on, '0')) : cols, rows.length === 1 && d.light && d.light.gmode, cols.length ? rim : ink(online ? 'text' : 'muted', 0.45))
        // its upper side: a thin line of light on it, the upper half of a bar set upright
        if (top.length) drawBar(Object.assign({}, f, { rise: f.rise / 2 }), z + (f.rise / 2 || LG_THICK), top, '', null)
      }
      // a pendant without a fixture of the library: a small shade over its bulb
      if (!f.solid && !f.a) { disc(f.src[0], f.src[1], z + 0.12, 0.26); ctx.fillStyle = ink('bg', 0.85); ctx.fill(); ctx.strokeStyle = rim; ctx.lineWidth = 1; ctx.stroke() }
      for (const b of f.bulbs) drawBulb(b, zb, outs ? outs[b.j].c : cols.length ? (top.length ? top : cols)[b.j % (top.length || cols.length)] : null, rim)
      const p = P(f.src[0], f.src[1], z)
      if (lgMode) return
      // beside a group its number – next to the outlet furthest right on the screen
      const edge = n.group || n.marks ? besideOf(f, zb) : p
      if (n.group) groupCount(n, edge, 9 * unit, chosen)
      drawMarks2(n, n.group ? edge : p, 9 * unit, now)
      nameTag(n, n.group ? n.group.name || 'Gruppe' : n.d.name, p, 16)
      if (chosen) chosenRing(p, 10, now)
    }
    // The end of a fixture that lies furthest right on the canvas.
    function besideOf(f, zb) {
      let best = null
      for (const q of f.a ? [f.a, f.b] : f.bulbs.map(b => b.p)) { const p = P(q[0], q[1], zb + f.z); if (!best || p[0] > best[0]) best = p }
      return best
    }
    // The number of the members of a group, right of p.
    function groupCount(n, p, off, chosen) {
      ctx.textAlign = 'left'; ctx.fillStyle = ink(chosen ? 'text' : 'text-2', 0.95); ctx.fillText(String(n.rows.length), p[0] + off, p[1]); ctx.textAlign = 'center'
    }
    /* A group is one symbol with the number of its members beside it: a diamond on its stem – green while one of them is
       active, in the light of its lamp, grey when none has contact –, with a kind icon the diamond carries that glyph;
       with a plan symbol it is that fixture (lgDrawLamp) or that body with its state above it. Who is in it stands in the
       readout. Its lamps count as on the way their light does (`lampOn`). */
    function drawGroup(n, chosen, now) {
      if (n.lg) return lgDrawLamp(n, chosen, now)
      const k = P(n.x, n.y, n.z), up = n.rows.filter(d => d.online), on = up.some(d => d.kind !== 'light' && active(d))
      const lamp = n.rows.map(lampOn).find(Boolean), cols = lamp ? HO.lightColors(lamp) : [], icon = n.group.icon && !n.thing ? n.group.icon : ''
      const tone = cols.length ? rgba(cols[0], 1) : on || lamp ? ink('ok', 1) : null, rim = ink(up.length ? 'accent-text' : 'muted', 0.95), s = (icon ? 9 : 5.5) * unit
      if (!n.thing) line([[n.x, n.y, n.zb], [n.x, n.y, n.z]], null, ink('text', 0.18), 1)
      ctx.save(); ctx.translate(k[0], k[1]); ctx.rotate(Math.PI / 4)
      ctx.fillStyle = icon ? ink('bg', 0.92) : tone || ink('bg', 1)
      ctx.strokeStyle = icon && tone ? tone : rim; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'
      ctx.beginPath(); ctx.rect(-s, -s, 2 * s, 2 * s); ctx.fill(); ctx.stroke(); ctx.restore()
      if (icon) glyph(icon, k[0], k[1], 14 * unit, cols.length ? tone : ink('text', 0.95))
      groupCount(n, k, s * 1.42 + 5, chosen)
      drawMarks2(n, k, s + 6 * unit, now)
      nameTag(n, n.group.name || 'Gruppe', k, s * 1.42 + 9)
      if (chosen) chosenRing(k, s * 1.42 + 5, now)
    }
    // A hub: the box of a plugin is a low cylinder, ComfyOS a cube – calm shapes with a soft glow on top while the
    // connection stands, grey without it. Its name stands below. The hubs of a group are one such shape with a second
    // ring around its middle and the name of the group (or how many hubs it holds).
    function drawHub(n, chosen, now) {
      const zb = n.zb + n.up, d = n.d, up = hubUp(n), tone = up ? 'accent-text' : 'muted', beat = REDUCED ? 0.5 : 0.5 + 0.5 * Math.sin(now / 900 + n.x)
      ctx.lineJoin = 'round'
      if (n.up) line([[n.x, n.y, n.zb], [n.x, n.y, zb]], null, ink(tone, 0.5), 1.5)     // raised: its lines end below it
      if (up && !REDUCED) { const f = (now / 3200 + n.x * 0.1) % 1; disc(n.x, n.y, zb, 0.6 + f * 1.3); ctx.strokeStyle = ink(tone, 0.35 * (1 - f)); ctx.lineWidth = 1; ctx.stroke() }
      if (d.core) {
        const c = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(q => [n.x + q[0], n.y + q[1]])
        trace(c, zb, true); ctx.fillStyle = ink('bg', 0.85); ctx.fill(); ctx.strokeStyle = ink(tone, 0.5); ctx.lineWidth = 1; ctx.stroke()
        for (const q of c) line([[q[0], q[1], zb], [q[0], q[1], n.z]], null, ink(tone, 0.7), 1.5)
        trace(c, n.z, true); ctx.fillStyle = ink(tone, 0.2); ctx.fill(); ctx.strokeStyle = ink(tone, 0.95); ctx.lineWidth = 1.5; ctx.stroke()
        trace(c.map(q => [mix(n.x, q[0], 0.5), mix(n.y, q[1], 0.5)]), n.z, true); ctx.fillStyle = ink(tone, 0.25 + 0.5 * beat); ctx.fill()
      } else {
        disc(n.x, n.y, zb, 0.55); ctx.fillStyle = ink('bg', 0.85); ctx.fill(); ctx.strokeStyle = ink(tone, 0.5); ctx.lineWidth = 1; ctx.stroke()
        const l = P(n.x - 0.55 * cyaw, n.y + 0.55 * syaw, zb), r = P(n.x + 0.55 * cyaw, n.y - 0.55 * syaw, zb)
        const lt = P(n.x - 0.55 * cyaw, n.y + 0.55 * syaw, n.z), rt = P(n.x + 0.55 * cyaw, n.y - 0.55 * syaw, n.z)
        ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(lt[0], lt[1]); ctx.moveTo(r[0], r[1]); ctx.lineTo(rt[0], rt[1])
        ctx.strokeStyle = ink(tone, 0.7); ctx.lineWidth = 1.5; ctx.stroke()
        if (n.stack) { disc(n.x, n.y, (zb + n.z) / 2, 0.55); ctx.strokeStyle = ink(tone, 0.7); ctx.lineWidth = 1; ctx.stroke() }
        disc(n.x, n.y, n.z, 0.55); ctx.fillStyle = ink(tone, 0.18); ctx.fill(); ctx.strokeStyle = ink(tone, 0.95); ctx.lineWidth = 1.5; ctx.stroke()
        disc(n.x, n.y, n.z, 0.2); ctx.fillStyle = ink(tone, 0.25 + 0.5 * beat); ctx.fill()
      }
      const p = P(n.x, n.y, zb)
      if (!compact || st.names) { ctx.fillStyle = ink(chosen ? 'text' : 'text-2', 0.95); ctx.fillText(hubName(n), p[0], p[1] + 16) }
      if (!chosen) return
      const t = P(n.x, n.y, n.z)
      ctx.beginPath(); ctx.arc(t[0], t[1], 16, 0, TAU); ctx.strokeStyle = ink('accent-text', 0.95); ctx.lineWidth = 1.5; ctx.stroke()
    }
    // The icon of the kind of an Objekt (floorplan.js LOAD_KINDS), when it has none of its own.
    const LOAD_ICON = { candles: 'flame', heater: 'flame', radio: 'media', tv: 'media', fan: 'switch', appliance: 'switch' }
    // What the Objekte show beyond their bodies: the bulbs of those that give light, their glyph from near or under the
    // pointer (one with a plan symbol says what it is by itself), their name.
    function drawLoads(now) {
      for (const n of M.shines) {
        const m = glows[n.id], a = m && m.draw ? Math.min(1, m.now * 1.4) : 0
        // (a fire seen from behind its chimney only glows)
        if (n.front && P(n.x + n.front[0], n.y + n.front[1], 0)[1] < P(n.x, n.y, 0)[1]) continue
        const s = n.lg.bar
        if (n.tank) continue     // (the library lights its lid)
        if (n.lg.a) {
          if (a > 0.03) { ctx.save(); ctx.globalAlpha *= a; drawBar(n.lg, n.z, [m.draw[0]], '', null); ctx.restore() }
        } else if (s) {
          const p = P(s.a[0], s.a[1], n.z), q = P(s.b[0], s.b[1], n.z)
          if (a > 0.03) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.lineCap = 'round'; ctx.strokeStyle = rgba(m.draw[0], a); ctx.lineWidth = clamp(s.r * p[2], 2, 7); ctx.stroke() }
        } else for (const b of n.lg.bulbs) drawBulb(b, 0, a > 0.03 ? m.draw[b.j % m.draw.length] : null, ink('text', 0.45), a)
      }
      for (const t of M.things) {
        if (t.floor !== M.floor.id || t.source !== 'load') continue
        const f = t.fix
        if (f && f.hang && !f.corded && H - f.z - f.rise > 0.2) for (const p of f.a && !f.rise ? [f.a, f.b] : [f.src]) line([[p[0], p[1], H], [p[0], p[1], f.z + f.rise]], null, ink('text', 0.2), 1)
        const d = t.device && M.rowById[t.device], p = P(t.x, t.y, Math.min(t.top + 0.45, 3.1)), chosen = !!st.sel && st.sel.id === t.id
        const o = t.key ? 0 : openness(t, chosen)
        if (o > 0.02) {
          const on = !!d && d.online && d.on === true, name = t.load && HO.iconPaths[t.load.icon] ? t.load.icon : LOAD_ICON[t.kind] || 'light'
          if (t.note) p[0] += 12
          glyphNode(p, o, 3.5, name, !d ? ink('muted', 0.8) : !d.online ? ink('muted', 0.8) : on ? ink('ok', 1) : ink('accent-text', 0.85), on, !d)
        }
        if (t.name) nameTag(t, t.name, P(t.x, t.y, t.lift), 12)
      }
    }
    // Sound waves on the floor around what plays: speakers and their further parts, groups with one, radios and TVs among
    // the Objekte – wider and stronger the louder it is; still rings with "reduce motion".
    function drawSounds(now) {
      if (!effectsOn()) return
      for (const u of M.sounds || []) for (let k = 0; k < 2; k++) {
        const f = REDUCED ? 0.35 + 0.3 * k : (now / 1800 + k * 0.5) % 1
        disc(u.x, u.y, u.z, 0.3 + f * (0.9 + 0.9 * u.level)); ctx.strokeStyle = ink('ok', (0.3 + 0.35 * u.level) * (1 - f)); ctx.lineWidth = 1; ctx.stroke()
      }
    }
    // Who plays right now (HO.floorplan.soundOf), with every refresh: M.sounds [{x, y, z, level}].
    function buildSounds() {
      const of = d => HO.floorplan.soundOf ? HO.floorplan.soundOf(d, M.rowById) : { plays: false, level: 0.5 }
      M.sounds = []
      for (const n of M.list) {
        if (n.hub || n.zb) continue
        const loud = (n.group ? n.rows : [n.d]).map(of).filter(x => x.plays).map(x => x.level)
        if (loud.length) M.sounds.push({ x: n.x, y: n.y, z: n.thing ? n.thing.lift : n.lg || heightOf(n.at && heightEntry(st, n.at.f, n.at.list, n.at.id, n.at.q)) == null ? 0 : n.z, level: Math.max.apply(null, loud) })
      }
      for (const t of M.things) {
        const d = t.floor === M.floor.id && t.source === 'load' && (t.kind === 'radio' || t.kind === 'tv') && M.rowById[t.device]
        if (d && d.online && d.on === true) M.sounds.push({ x: t.x, y: t.y, z: t.lift, level: 0.5 })
      }
    }
    // Devices, groups and hubs, the far ones first.
    function drawNodes(now) {
      const depth = n => { const X = n.x - M.cx, Y = n.y - M.cy; return X * syaw + Y * cyaw }
      const chosen = selNode()
      lgTick()
      M.list.slice().sort((a, b) => depth(a) - depth(b)).forEach(n => {
        if (n.hub) drawHub(n, n === chosen, now)
        else if (n.group) drawGroup(n, n === chosen, now)
        else if (n.lg) lgDrawLamp(n, n === chosen, now)
        else drawDot(n, n === chosen, now)
      })
      drawLoads(now)
      if (lgMode) { nameList.length = 0; drawHeights() } else writeNames()
    }

    /* ----- drawing: data lines and what travels on them */
    // How strongly a line shows that something travels on it right now (0…1; it fades for a moment afterwards).
    const live = (x, now) => clamp(((x.lit || 0) - now) / 500 + 1, 0, 1)
    // The data lines on the floor. At rest they are quiet: all of them in one faint stroke (lines that lie on each
    // other do not add up), the line from a hub to ComfyOS a little stronger. A line lights up only while a signal
    // travels on it, and what belongs to the selection glows (both drawn last, on top). The line of a ceiling device
    // climbs its wall and crosses the ceiling.
    function drawTraces(now) {
      const rest = st.sel ? 0.1 : 0.2
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'
      ctx.beginPath()
      for (const g of M.idle) {
        const p = P(g[0][0], g[0][1], ZF), q = P(g[1][0], g[1][1], ZF)
        ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1])
      }
      ctx.strokeStyle = ink('accent-text', rest); ctx.lineWidth = 1; ctx.stroke()
      for (const n of M.lines) {
        if (n.climb) line(n.climb, null, ink('accent-text', rest), 1)
      }
      for (const n of M.lines) {
        const sel = hot(n), on = sel ? 1 : live(n, now)
        if (!on) continue
        const color = ink('accent-text', sel ? 0.95 : 0.75 * on), width = sel ? 1.75 : 1.25
        line(n.flat, ZF, color, width)
        if (n.climb) line(n.climb, null, color, width)
      }
      const s = selNode()
      for (const n of M.list) {
        const back = n.hub && M.back[n.id]
        if (!back) continue
        const sel = !!s && s.hub && (s === n || s.d.core), on = hubUp(n), lit = sel ? 1 : live(back, now)
        if (lit) line(back.flat, ZF, ink(on ? 'accent-text' : 'muted', 0.25 * lit), 7)
        line(back.flat, ZF, ink(on ? 'accent-text' : 'muted', mix(rest + 0.15, 1, lit)), 2)
        if (!on || REDUCED) continue
        // the connection stands: a slow, faint shimmer runs along the line towards ComfyOS
        ctx.setLineDash([3, 22]); ctx.lineDashOffset = -now / 60
        line(back.flat, ZF, ink('text', 0.3), 2); ctx.setLineDash([]); ctx.lineDashOffset = 0
      }
    }
    // What travels: a bright dot with a short tail along its path, and rings where something happened. Without
    // motion the whole path lights up for a moment instead.
    function drawTraffic(now) {
      for (let i = packets.length - 1; i >= 0; i--) {
        const k = packets[i], f = (now - k.at) / k.dur
        if (f >= 1) { packets.splice(i, 1); if (k.then) k.then(); continue }
        if (f < 0) continue
        if (REDUCED) { line(k.path.pts, null, ink(k.tone, 0.9 * (1 - f)), 2.5); continue }
        const g = k.rev ? 1 - f : f
        for (let t = 5; t >= 0; t--) {
          const q = along(k.path, g + (k.rev ? 1 : -1) * t * 0.9 / k.path.len), p = P(q[0], q[1], q[2])
          ctx.beginPath(); ctx.arc(p[0], p[1], t ? 2.2 - t * 0.25 : 3.5, 0, TAU); ctx.fillStyle = ink(k.tone, t ? 0.5 - t * 0.08 : 1); ctx.fill()
        }
        const q = along(k.path, g), p = P(q[0], q[1], q[2])
        ctx.beginPath(); ctx.arc(p[0], p[1], 8, 0, TAU); ctx.fillStyle = ink(k.tone, 0.18); ctx.fill()
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        const u = pulses[i], f = Math.max(0, now - u.at) / 900     // (the clock of the frame may lie before the event)
        if (f >= 1) { pulses.splice(i, 1); continue }
        const p = P(u.x, u.y, u.z)
        ctx.beginPath(); ctx.arc(p[0], p[1], 5 + f * 20, 0, TAU); ctx.strokeStyle = ink(u.tone, 0.9 * (1 - f)); ctx.lineWidth = 1.5; ctx.stroke()
      }
    }
    /* Events as comets (since 0.41.0): when something happens in the home – a door or window opens, a motion
       detector or a button reports, a flow starts – a point flies in a high arc from its device (a flow: from
       ComfyOS) onto the ring of the day, to the time it is now, and goes out there in a ring; what stays is an ember
       (drawMarks). So the ring fills with the day. Without motion, and on economical devices, only the ember appears. */
    // An event at a node: send its comet on the way.
    function comet(n, tone) {
      if (!n || !st.ring || paused || document.hidden || comets.length > 12) return
      const date = new Date(), hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600
      if (REDUCED || low) land(hour, tone)
      else { const s = lgSrc(n); comets.push({ x: s[0], y: s[1], z: n.z, hour, at: performance.now(), tone }) }
      dirty = true
    }
    // A comet has reached the ring: it leaves an ember at its time (40 at most).
    function land(hour, tone) {
      embers.push({ hour, tone, at: performance.now() })
      if (embers.length > 40) embers.shift()
    }
    // Draw the comets on their way: a bright head with a tail that thins out.
    function drawComets(now) {
      for (let i = comets.length - 1; i >= 0; i--) {
        const c = comets[i], f = (now - c.at) / 1300, a = hourAngle(c.hour), tx = M.cx + Math.cos(a) * M.ring, ty = M.cy + Math.sin(a) * M.ring
        if (f >= 1) {
          comets.splice(i, 1); land(c.hour, c.tone)
          if (pulses.length <= 40) pulses.push({ x: tx, y: ty, z: 0, at: now, tone: c.tone })
          continue
        }
        for (let t = 9; t >= 0; t--) {
          const u = clamp(f - t * 0.018, 0, 1), g = u * u * (3 - 2 * u)
          const p = P(mix(c.x, tx, g), mix(c.y, ty, g), mix(c.z, 0, g) + Math.sin(g * Math.PI) * 5)
          ctx.beginPath(); ctx.arc(p[0], p[1], t ? 2.4 - t * 0.2 : 3.5, 0, TAU); ctx.fillStyle = ink(c.tone, t ? 0.55 - t * 0.055 : 1); ctx.fill()
        }
      }
    }
    /* The figures of every floor while they are apart (since 0.41.0): beside each floor stand its own small
       satellites – how many lamps are on there, how many windows are open (from the satellites `lights` and `open`
       and where their devices stand in the plan). Nothing is shown for a floor where all is quiet. */
    // Write the figures of the floors (only when they changed).
    function drawTags() {
      if (compact) return
      const html = (M ? M.floors : []).map(f => {
        const here = {}
        Object.keys(f.devices || {}).forEach(id => { if (f.devices[id]) here[id] = 1 })
        for (const g of f.groups || []) for (const id of g.members || []) here[id] = 1
        const parts = st.facts.filter(o => o.id === 'lights' || o.id === 'open').map(o => {
          const n = o.ids.filter(id => here[id]).length
          return n ? `<span class="cp-glyph sp-sat ${o.tone || ''}">${HO.icon(o.icon, 'sm')}<b>${n}</b></span>` : ''
        }).join('')
        return `<div class="sp-tag row g6">${parts}</div>`
      }).join('')
      if (html !== tagHTML) { tags.innerHTML = html; tagHTML = html }
    }
    // Put the figures of each floor beside it: at the corner of the floor that lies furthest right on the screen.
    function placeTags() {
      if (boom < 0.02 || tags.children.length !== M.floors.length) return
      M.floors.forEach((f, i) => {
        const z = ((f.level || 0) - (M.floor.level || 0)) * STOREY
        let best = null
        for (const x of [M.box[0], M.box[2]]) for (const y of [M.box[1], M.box[3]]) { const p = P(x, y, z); if (!best || p[0] > best[0]) best = p }
        tags.children[i].style.transform = `translate(${Math.min(best[0] + 14, W - 132).toFixed(1)}px, ${best[1].toFixed(1)}px) translate(0, -50%)`
      })
    }
    // The line from what is chosen to its readout – the text belongs to a place in the scene.
    function drawLeader() {
      if (!st.sel || !anchor) return
      const n = selNode(), f = selFace(), t = selThing()
      const s = n && lgSrc(n), p = n ? P(s[0], s[1], n.z) : f ? P(f.label[0], f.label[1], H) : t ? P(t.x, t.y, t.zb + t.top) : null
      if (!p) return
      const side = anchor.x > p[0] ? anchor.x : anchor.x + anchor.w, y = clamp(p[1], anchor.y + 16, anchor.y + anchor.h - 16)
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(mix(p[0], side, 0.5), y); ctx.lineTo(side, y)
      ctx.strokeStyle = ink('accent-text', 0.6); ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.stroke()
      ctx.beginPath(); ctx.arc(side, y, 2.5, 0, TAU); ctx.fillStyle = ink('accent-text', 1); ctx.fill()
    }

    /* ----- the satellites (since 0.41.0, in place of the capsule at the lower edge): what matters in the home right
       now – lamps that are on, open windows, the power drawn, speakers playing, notices – circles slowly on the
       ring of the day as small buttons (`st.facts`: {id, icon, value, unit, label, tone, title, ids}). Tapping one
       chooses it: lines run from it to the devices behind its number (`ids`), their data lines glow and a slim caption
       names it – the list of them only on demand (since 0.42.0, ovBrief); one with nothing behind it in the scene
       (home/away, an update; the pinboard without pinned boards) opens its dialog at once (`opts.onFact`). They stand
       still while one is chosen, while the pointer or the keyboard is on them, and with "reduce motion". */
    const selFact = () => st.sel && st.sel.type === 'fact' ? st.facts.find(f => f.id === st.sel.id) || null : null
    // The nodes of the floor shown that stand for the devices behind the chosen satellite (or the one given).
    function factNodes(fact) {
      const f = fact || selFact(), out = []
      for (const id of f && M ? f.ids : []) {
        const n = M.nodes[id] || M.memberOf[id]
        if (n && out.indexOf(n) < 0) out.push(n)
      }
      return out
    }
    /* Where what stands behind a satellite stands in space (since 0.42.0). A device of the floor shown is its node; a
       device of another floor – a notice of a watcher about a radiator upstairs – stands at its place on that floor
       (rgWhere), and a board of the pinboard at the thing it is pinned to (rgThings). A target: {id, x, y, z, zb (the
       height of its floor), far (that floor, or null), name, board}. Worked out again only when the satellite, its
       devices, the model or the models of the other floors changed. */
    function rgTargets(f) {
      if (!f || !M) return []
      const key = [f.id, f.ids.join(), (f.boards || []).join(), Object.keys(subs).join()].join('|')
      if (rgSeen && rgSeen.M === M && rgSeen.key === key) return rgSeen.out
      const out = [], used = []
      for (const id of f.ids) {
        const n = M.nodes[id] || M.memberOf[id], d = M.rowById[id]
        if (n && !n.zb) {
          if (used.indexOf(n) < 0) { used.push(n); const s = lgSrc(n); out.push({ id: n.id, x: s[0], y: s[1], z: n.z, zb: 0, far: null, name: n.group ? n.group.name || '' : n.d.name }) }
          continue
        }
        const w = rgWhere(id)
        if (w && d) out.push({ id, x: w.x, y: w.y, z: w.z, zb: w.zb, far: w.f, name: d.name })
      }
      const boards = f.boards || []
      if (boards.length) for (const t of rgThings()) if (boards.indexOf(t.board) >= 0) out.push(t)
      rgSeen = { M, key, out }
      return out
    }
    // The height of a floor above the one shown.
    const rgLevel = f => ((f.level || 0) - (M.floor.level || 0)) * STOREY
    // Where a device stands on another floor: that floor, its place and its height – from the model of that floor
    // when it is built (rgWarm), else straight from the plan (in a window or a door it sits in the opening, a member
    // of a group at the group), so that nothing has to be built for it in the middle of a frame.
    function rgWhere(id) {
      for (const f of M.floors) {
        if (f === M.floor) continue
        const zb = rgLevel(f), S = subs[f.id], n = S && (S.nodes[id] || S.memberOf[id])
        if (n && !n.zb) { const s = lgSrc(n); return { f, x: s[0], y: s[1], zb, z: zb + n.z } }
        const q = (f.devices || {})[id], g = !q && (f.groups || []).find(o => (o.members || []).indexOf(id) >= 0)
        if (!q && !g) continue
        const d = M.rowById[id] || {}
        let x = g ? +g.x || 0 : +q.x || 0, y = g ? +g.y || 0 : +q.y || 0, dock = false
        for (const o of q ? f.openings || [] : []) {
          const ids = o && o.a && o.b ? (o.device_id ? [o.device_id] : []).concat(o.extra_ids || []) : [], k = ids.indexOf(id)
          if (k >= 0) { const t = (k + 1) / (ids.length + 1); x = mix(o.a[0], o.b[0], t); y = mix(o.a[1], o.b[1], t); dock = true }
        }
        // a lamp of its own at its light and its height, as buildNodes sets it – the line does not jump once the model is built
        const fx = !g && !d.hub && d.kind === 'light' && !dock && !emberKey(q.furniture) ? lgFixture(q, x, y) : null
        const h = g ? 1.3 : d.hub ? (d.core ? 0.9 : 0.6) : fx ? fx.z : HEIGHT[d.kind] || 1.1
        return { f, x: fx ? fx.src[0] : x, y: fx ? fx.src[1] : y, zb, z: zb + h }
      }
      return null
    }
    /* The things that carry a board of the pinboard, on every floor: from `M.things` (spatial_things.js – {id, floor
       (id of its floor), x, y, top (its height above its floor), board, name, …}); without them from the Objekte of
       the plan that carry a board. */
    function rgThings() {
      const out = [], done = {}
      // one thing with a board as a target, once
      const add = (t, f) => {
        if (!t || !t.board || !f || done[t.id]) return
        done[t.id] = 1
        const zb = rgLevel(f), top = t.top != null ? +t.top : t.h != null ? +t.h : 1.2
        out.push({ id: t.id, x: +t.x || 0, y: +t.y || 0, z: zb + top, zb, far: f === M.floor ? null : f, name: t.name || 'Objekt', board: t.board })
      }
      // the things of the model hold every floor (HO.spatialThings.collect); without them the Objekte of the plan
      const floorOf = id => M.floors.find(f => f.id === id) || null
      if (HO.spatialThings && M.things) for (const t of M.things) add(t, t.floor ? floorOf(t.floor) : M.floor)
      else for (const f of M.floors) for (const l of f.loads || []) if (l && l.board && l.x != null) add({ id: l.id, x: l.x, y: l.y, board: l.board, name: l.name }, f)
      return out
    }
    // Can a satellite be chosen – does something stand behind it in the scene –, or does it open its dialog at once?
    const rgReach = f => !!f && (f.ids.length > 0 || rgTargets(f).length > 0)
    // The lines of a satellite fade (since 0.42.0; before, dots ran along them): the one let go fades out from where
    // its lines stood, the one chosen fades in. With reduced motion both happen at once.
    function rgTurn(was) {
      const now = performance.now(), f = selFact()
      if (was && (!f || f.id !== was.id)) rgGone = REDUCED ? null : { id: was.id, f: was, targets: rgTargets(was), at: now }
      rgShow = f ? (was && was.id === f.id && rgShow ? rgShow : { id: f.id, at: now }) : null
    }
    // Bring the satellites up to date. While the same ones stand there, each button keeps its place in the page and
    // only its content changes – a figure that counts (the power drawn) must not replace the button under a finger.
    function drawSats() {
      if (compact) return
      const chosen = selFact()
      const inner = f => `${HO.icon(f.icon, 'sm')}${f.value ? `<b>${HO.esc(f.value)}</b>` : ''}`
      const same = sats.children.length === st.facts.length && st.facts.every((f, i) => sats.children[i].dataset.spFact === f.id)
      if (!same) sats.innerHTML = st.facts.map(f => `<button type="button" data-sp-fact="${HO.esc(f.id)}"></button>`).join('')
      st.facts.forEach((f, i) => {
        const b = sats.children[i], html = inner(f), cls = `cp-glyph sp-sat ${f.tone || ''} ${f === chosen ? 'sel' : ''}`
        if (b.className !== cls) b.className = cls
        if (b.dataset.spHtml !== html) { b.innerHTML = html; b.dataset.spHtml = html }
        b.title = f.title || f.label
        b.setAttribute('aria-label', f.label + (f.value ? ': ' + f.value : ''))
        if (rgReach(f)) b.setAttribute('aria-pressed', f === chosen); else b.removeAttribute('aria-pressed')
      })
      // (called with every new model and every choice: the models of the other floors get built ahead meanwhile)
      rgWarm()
    }
    // Put the satellites on the ring of the day, evenly around it; they move on a little with every frame and turn
    // with the scene. One that would leave the frame stays at its edge, so that it can always be tapped.
    function placeSats(now) {
      const n = sats.children.length, dt = Math.min(100, now - satLast)
      satLast = now
      if (!n) return
      if (!REDUCED && !satHold && !selFact() && !boomGoal) spin += dt / 1000 * TAU / 240
      // (above the caption of a satellite, since 0.42.0 – not named `lift`: that is the height the eye follows, read by P)
      const top = typeof opts.pad === 'function' ? opts.pad().top : 60, clear = ovRaise(dt), at = []
      for (let i = 0; i < n; i++) {
        const a = spin + i / n * TAU, q = P(M.cx + Math.cos(a) * M.ring, M.cy + Math.sin(a) * M.ring, 0)
        at.push([clamp(q[0], 34, W - 34), clamp(q[1], top + 26, Ht - 30 - clear), i])
      }
      // on a narrow screen several stay at the same edge: there they stand below each other instead of on each other
      // (since 0.47) – pushed down from the upper one, and back up from the lower edge where that is too far
      const order = at.slice().sort((p, q) => p[1] - q[1]), near = (p, q) => Math.abs(p[0] - q[0]) < SAT_APART + 16
      for (let i = 1; i < order.length; i++) for (let j = 0; j < i; j++) if (near(order[i], order[j]) && order[i][1] - order[j][1] < SAT_APART) order[i][1] = order[j][1] + SAT_APART
      for (let i = order.length - 1; i >= 0; i--) {
        order[i][1] = Math.min(order[i][1], Ht - 30 - clear)
        for (let j = order.length - 1; j > i; j--) if (near(order[i], order[j]) && order[j][1] - order[i][1] < SAT_APART) order[i][1] = order[j][1] - SAT_APART
      }
      for (const p of at) {
        const b = sats.children[p[2]]
        satAt[b.dataset.spFact] = [p[0], p[1]]
        b.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -50%)`
      }
    }
    // A duration of the stylesheet in milliseconds (the tokens --t-move, --t-value), with a fallback.
    function rgMs(name, fall) {
      const v = getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim(), n = parseFloat(v)
      return isNaN(n) || n <= 0 ? fall : /ms$/.test(v) ? n : n * 1000     // (never 0: the fade divides by it)
    }
    const RG_IN = rgMs('t-value', 400), RG_OUT = rgMs('t-move', 200)
    /* The lines from the chosen satellite to what stands behind it (since 0.42.0 without the dots that ran along
       them): an arc to each target and a ring around it. They fade in when the satellite is chosen – the near ones
       first, each a little after the one before – and fade out when it is let go; with reduced motion at once. A
       target on another floor is marked where it stands there: that floor's outline comes forward, a stem rises
       from its floor to the place, and its name stands beside it with the floor; a thing with a board says its name. */
    function drawFactLines(now) {
      const f = selFact(), from = f && satAt[f.id]
      if (f && (!rgShow || rgShow.id !== f.id)) rgShow = { id: f.id, at: now }
      ctx.save()
      ctx.font = '600 11px ' + family; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineCap = 'round'
      if (from) {
        const t0 = rgShow.at, list = rgTargets(f).map(t => ({ t, p: P(t.x, t.y, t.z) }))
        list.sort((a, b) => Math.hypot(a.p[0] - from[0], a.p[1] - from[1]) - Math.hypot(b.p[0] - from[0], b.p[1] - from[1]))
        rgLines(f, list, from, (k) => {
          if (REDUCED) return 1
          const u = clamp((now - t0 - Math.min(k * 45, 270)) / RG_IN, 0, 1)
          return u * u * (3 - 2 * u)
        })
        if (!REDUCED && now - t0 < RG_IN + 300) dirty = true
      }
      if (rgGone) {
        const u = clamp((now - rgGone.at) / RG_OUT, 0, 1), back = satAt[rgGone.id]
        if (u >= 1 || !back) rgGone = null
        else { rgLines(rgGone.f, rgGone.targets.map(t => ({ t, p: P(t.x, t.y, t.z) })), back, () => 1 - u); dirty = true }
      }
      ctx.restore()
    }
    // Draw the lines of a satellite to its targets ([{t, p}], p projected), each with its own strength (0…1).
    function rgLines(f, list, from, alpha) {
      const tone = f.tone === 'warn' ? 'warn' : 'accent-text', top = typeof opts.pad === 'function' ? opts.pad().top : 60, lit = {}
      list.forEach((o, k) => {
        const a = alpha(k), t = o.t, p = o.p
        if (a <= 0.004) return
        const mx = mix(from[0], p[0], 0.5), my = Math.min(from[1], p[1]) - 40
        ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.quadraticCurveTo(mx, my, p[0], p[1])
        ctx.strokeStyle = ink(tone, 0.55 * a); ctx.lineWidth = 1; ctx.stroke()
        ctx.beginPath(); ctx.arc(p[0], p[1], 8, 0, TAU); ctx.strokeStyle = ink(tone, 0.9 * a); ctx.lineWidth = 1.5; ctx.stroke()
        if (t.far) {
          // the floor it stands on comes forward (once), the place is marked on it, the stem rises to the target
          const g = !lit[t.far.id] && M.ghosts.find(o2 => o2.id === t.far.id)
          if (g) { lit[t.far.id] = 1; for (const pts of g.lines) line(pts, g.z, ink(tone, 0.4 * a * (1 - boom)), 1) }
          disc(t.x, t.y, t.zb + ZF, 0.45); ctx.strokeStyle = ink(tone, 0.8 * a); ctx.lineWidth = 1; ctx.stroke()
          line([[t.x, t.y, t.zb + ZF], [t.x, t.y, t.z]], null, ink(tone, 0.5 * a), 1)
        }
        if (!t.far && !t.board) return
        const x = clamp(p[0], 70, W - 70), y = clamp(p[1] - 18, top + 14, Ht - 14)
        ctx.fillStyle = ink('text', 0.95 * a)
        ctx.fillText(t.far ? `${t.name} · ${t.far.short || t.far.label}` : t.name, x, y)
      })
    }
    // A tap in the scene while a satellite is chosen: on a target of another floor it leads to that floor, on a thing
    // with a board it chooses the thing (or, without the things of the scene, opens the board). True when taken.
    function rgTap(x, y) {
      const f = selFact()
      if (!f) return false
      let best = null, bd = 22
      for (const t of rgTargets(f)) {
        if (!t.far && !t.board) continue
        const p = P(t.x, t.y, t.z), d = Math.hypot(p[0] - x, p[1] - y)
        if (d < bd) { bd = d; best = t }
      }
      if (!best) return false
      if (best.far) rgGoto(best.far.id)
      else if ((M.things || []).some(o => o.id === best.id)) select({ type: 'thing', id: best.id })   // its readout lists the entries
      else if (HO.memos && HO.memos.sheet) HO.memos.sheet(best.board)
      return true
    }
    // The rows of the readout of a satellite for devices that do not stand on the floor shown (since 0.42.0): by
    // floor, each floor named with the way there („Stockwerk öffnen“), then those that stand nowhere in the plan.
    // Returns {html, lost (how many stand nowhere)}.
    function rgFarHTML(list) {
      const by = {}, lost = []
      for (const d of list) { const w = rgWhere(d.id); if (w) (by[w.f.id] = by[w.f.id] || { f: w.f, rows: [] }).rows.push(d); else lost.push(d) }
      const html = M.floors.filter(f => by[f.id]).map(f => {
        const n = by[f.id].rows.length
        return `<div class="sp-row"><button type="button" class="sp-row-main" data-sp-goto="${HO.esc(f.id)}" title="Stockwerk öffnen">
            ${HO.icon('layers', 'sm')}<span>${HO.esc(f.label)}</span><small>${n === 1 ? 'Ein Gerät' : n + ' Geräte'} dort · Stockwerk öffnen</small></button></div>
          ${by[f.id].rows.map(rowHTML).join('')}`
      }).join('') + lost.map(rowHTML).join('')
      return { html, lost: lost.length }
    }
    // The boards of the pinboard behind a satellite (the pinboard, since 0.42.0): each with what is open and new on it
    // and the thing it is pinned to; a tap opens the board. A private entry never shows its text here.
    function rgBoardsHTML(f) {
      const Mm = HO.memos, things = (f.boards || []).length ? rgThings() : []
      if (!Mm || !Mm.data) return ''
      return (f.boards || []).map(id => {
        const b = Mm.board(id)
        if (!b) return ''
        const open = Mm.openOf(b).length, news = Mm.unread(id), t = things.find(o => o.board === id)
        const at = t ? ` · ${HO.esc(t.name)}${t.far ? ' (' + HO.esc(t.far.label) + ')' : ''}` : ''
        return `<div class="sp-row"><button type="button" class="sp-row-main" data-sp-board="${HO.esc(id)}" title="Board öffnen">
          ${HO.icon(Mm.icon(b), 'sm')}<span>${HO.esc(b.name)}</span><small>${open} offen${news ? ` · ${news} neu` : ''}${at}</small></button></div>`
      }).join('')
    }

    /* ----- the frame: camera, then everything back to front */
    // A touch ends the slow drift where it stands: the goal takes the turn over, so the view does not swing back
    // (since 0.41.0; before, every tap, drag and wheel step dropped the drift at once and the scene twitched).
    function holdView() { goal.yaw += drift; drift = 0; driftT = 0; touched = performance.now() }
    // Move the camera towards its goal; after a while without a touch it drifts slowly around the home.
    function moveCamera(now, dt) {
      const k = REDUCED ? 1 : 1 - Math.pow(0.002, dt / 1000)
      const idle = !REDUCED && !compact && now - touched >= 8000
      if (idle) driftT += dt
      drift = idle ? Math.sin(driftT / 9000) * 0.14 : 0
      const wide = ovShown && !phone() ? Math.min(170, W * 0.14) : 0     // room for the readout – not for the caption of a satellite (since 0.42.0)
      const before = cam.yaw + cam.el + cam.zoom + cam.tx + cam.ty + shift + boom + lift + fresh + panel
      panel = mix(panel, lgMode && phone() ? lgBox.clientHeight - 54 : 0, k)
      if (panel < 0.5) panel = 0
      fresh = REDUCED || fresh > 0.998 ? 1 : mix(fresh, 1, 1 - Math.pow(0.03, dt / 1000))
      // apart, the eye rests at the middle of the stack and leans a little towards the floor pointed at
      const span = stack(), mid = (span.lo + span.hi) / 2
      const up = boomGoal && M.floors[floorPick] ? mid + ((M.floors[floorPick].level || 0) - (M.floor.level || 0) - mid) * 0.12 : 0
      boom = mix(boom, boomGoal, k); lift = mix(lift, up * (STOREY + boom * SPREAD), k)
      if (Math.abs(boom - boomGoal) < 0.002) boom = boomGoal
      cam.yaw = mix(cam.yaw, goal.yaw + drift, k); cam.el = mix(cam.el, goal.el, k); cam.zoom = mix(cam.zoom, goal.zoom, k)
      cam.tx = mix(cam.tx, goal.tx, k); cam.ty = mix(cam.ty, goal.ty, k); shift = mix(shift, wide, k)
      return Math.abs(cam.yaw + cam.el + cam.zoom + cam.tx + cam.ty + shift + boom + lift + fresh + panel - before) > 0.0002
    }
    // Draw one frame of the scene.
    function draw(now) {
      if (now - tonesAt > 3000) { tones = {}; tonesAt = now }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, Ht)
      if (!M) return
      frameView()
      ctx.font = '600 11px ' + family; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      if (wx) wx.ground(now)     // the weather on the ground (since 0.42.0), then the ring of the day on it
      drawGround(now)
      drawGhosts(-1)
      if (wx) wx.grid(0)         // the ground plane with its dots over the floors below it (since 0.43.0)
      if (wx) wx.back()          // what of the weather lies behind the home
      // on a floor just opened the light, the lines and the devices fade in while the walls grow (`fresh`)
      drawDecks(false); drawFloors(); drawHeat(now); ctx.globalAlpha = fresh; drawWells(); drawLights(now); ctx.globalAlpha = 1
      if (wx) wx.inside(fresh)   // sun, moon and sky through the windows
      if (wx) wx.grid(1)         // a cellar shown: the ground plane over its floors, under its walls (since 0.43.0)
      // (the data lines lie on the floor: what stands there covers them)
      drawWalls(); ctx.globalAlpha = fresh; drawDecks(true); drawTraces(now); drawSounds(now); drawStairs(); drawThings(M.floor.id, 0, 1, 1, now); drawGlow(); drawOpenings(now); drawColumns(); drawWind(now)
      drawNodes(now); drawTraffic(now)
      ctx.globalAlpha = 1
      drawSpine(now); drawGhosts(1)
      if (wx) wx.front()         // what of the weather lies in front of the home and above it
      drawComets(now); drawLeader()
      placeSats(now); placeTags(); drawFactLines(now)
      drawLabels(false)
    }
    // The loop: every frame while the page is visible; half the frames on economical devices; with "reduce motion"
    // only when something changed.
    function tick(now) {
      if (!alive || paused) return
      raf = requestAnimationFrame(tick)
      if (document.hidden || !W) return
      const dt = Math.min(100, now - last); last = now
      const moved = M ? moveCamera(now, dt) : false
      if (compact && moved && Math.round(cam.yaw * 180 / Math.PI) !== turned) drawWindArrow()
      if (now > instAt) drawInst()
      // (no comets fly without motion; the weather stands then – only a preview chosen anew is drawn)
      if (REDUCED && !moved && !dirty && !packets.length && !pulses.length && !(wx && wx.stale())) return
      if (low && !dirty && now - lastDraw < 32) return
      // a widget: half the frames while something moves, a quarter while the home is quiet
      if (compact && now - lastDraw < (moved || dirty || packets.length || pulses.length ? 32 : 66)) return
      lastDraw = now; dirty = false
      rollFigure(dt)
      draw(now)
    }

    /* ----- HTML above the canvas: names of the rooms, instruments, readout */
    // Where the name of a room stands on the canvas: at the top of its column.
    function labelAt(f) {
      const row = roomRow(f.key), t = row && row.temperature
      return P(f.label[0], f.label[1], t != null ? clamp((t - 12) / 14, 0.08, 1) * H : 0.4)
    }
    // The names of the rooms as buttons at their columns (they move with the camera): tapping one chooses the room.
    // The buttons are written anew only when their text changed (since 0.41.0; before, every live message replaced
    // them – a room name in the keyboard focus lost it, and a tap during the change went nowhere).
    function drawLabels(force) {
      if (!M) return
      const sig = [cam.yaw, cam.el, cam.zoom, cam.tx, cam.ty, view.cx, view.cy, view.s, boom, lift, fresh].map(v => v.toFixed(3)).join()
      if (force || labels.childElementCount !== M.faces.filter(f => f.key).length) {
        const chosen = selFace()
        const html = M.faces.filter(f => f.key).map(f => {
          const row = roomRow(f.key), t = row && row.temperature
          return `<button type="button" class="sp-lb ${f === chosen ? 'sel' : chosen ? 'dim' : ''}" data-sp-room="${HO.esc(f.key)}" aria-pressed="${f === chosen}">
            <span>${HO.esc(f.name)}</span>${t != null ? `<b>${HO.temp(t, true)}</b>` : ''}</button>`
        }).join('')
        if (html !== labelHTML || labels.childElementCount !== M.faces.filter(f => f.key).length) { labels.innerHTML = html; labelHTML = html }
        camSig = ''
      }
      if (sig === camSig) return
      camSig = sig
      const keyed = M.faces.filter(f => f.key)
      for (let i = 0; i < labels.children.length; i++) {
        const p = labelAt(keyed[i])
        labels.children[i].style.transform = `translate(${Math.round(p[0])}px, ${Math.round(p[1] - 10)}px) translate(-50%, -100%)`
      }
    }
    // The figure "Verbrauch jetzt" rolls to its value instead of jumping.
    function rollFigure(dt) {
      const fig = instL.querySelector('[data-sp-fig]')
      if (!fig) return
      const want = +fig.dataset.spFig || 0
      shown.watts = REDUCED || Math.abs(want - shown.watts) < 1 ? want : mix(shown.watts, want, 1 - Math.pow(0.01, dt / 1000))
      const text = HO.num(Math.round(shown.watts))
      if (fig.textContent !== text) fig.textContent = text
    }
    // Time of an entry of the trace as text.
    const clock = at => new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    // Text of an entry of the trace – written once, when it is first shown (the state of the device has arrived then).
    function logText(e) {
      if (e.text) return e.text
      const d = e.id && M && M.rowById[e.id]
      if (e.flow) e.text = `Flow „${e.flow}“ läuft`
      else if (!d) e.text = 'Meldung'
      else if (e.kind === 'command') e.text = `Befehl an ${d.name}`
      else e.text = `${d.name}: ${HO.devState(d)}`
      return e.text
    }
    // The climate of the home in three figures (since 0.40.1): the mean of all rooms, how many radiators heat right
    // now and how many windows and doors stand open.
    function climateHTML() {
      const temps = st.rooms.filter(r => r.temperature != null).map(r => +r.temperature)
      const heats = st.devices.filter(d => d.online && HO.devClass(d).indexOf('heat') >= 0).length
      const open = st.devices.filter(d => d.online && d.open).length
      if (!temps.length && !heats && !open) return ''
      return `<span class="sp-cap">Klima</span><div class="sp-facts">
        ${temps.length ? `<div><b>${HO.temp(temps.reduce((a, b) => a + b, 0) / temps.length, true)}</b><span>innen</span></div>` : ''}
        <div><b>${heats}</b><span>heizen</span></div><div class="${open ? 'warn' : ''}"><b>${open}</b><span>offen</span></div></div>`
    }
    // How many devices hang on every hub (by the id of the hub).
    function hubCounts() {
      const tethers = st.plan.tethers || {}, count = {}
      st.devices.forEach(d => { const h = HO.hubs.of(d, tethers, M.hubRows); count[h] = (count[h] || 0) + 1 })
      return count
    }
    // The network of the home (since 0.40.1): how many messages travelled in the last minute, and every hub with its
    // devices – the bar shows its share of those messages, a hub without connection says so.
    function netHTML(now) {
      while (hits.length && now - hits[0].at > 60000) hits.shift()
      const count = hubCounts(), busy = {}
      hits.forEach(x => { busy[x.hub] = (busy[x.hub] || 0) + 1 })
      const most = Math.max.apply(null, [1].concat(Object.keys(busy).map(k => busy[k])))
      return `<span class="sp-cap">Netz</span><div class="sp-loads"><div class="sp-load"><span>Meldungen je Minute</span><b>${hits.length}</b></div>
        ${M.hubRows.filter(h => h.core ? count[h.id] : true).map(h => `<div class="sp-load ${h.online ? '' : 'warn'}"><span>${HO.esc(h.name)}</span>
          <b>${h.online ? (count[h.id] || 0) + (count[h.id] === 1 ? ' Gerät' : ' Geräte') : 'keine Verbindung'}</b>
          <i style="width:${Math.round((busy[h.id] || 0) / most * 100)}%"></i></div>`).join('')}</div>`
    }
    // The instruments at the edges, plain text without a frame: on the left what the home draws right now and who
    // draws most, its climate and its network; on the right the flows (one lights up while it runs) and the trace of
    // what just happened.
    function drawInst() {
      if (compact) return
      const now = performance.now()
      instAt = now + 700
      if (!M) return
      const loads = st.devices.filter(d => d.online && d.power_w > 0).sort((a, b) => b.power_w - a.power_w)
      const total = loads.reduce((sum, d) => sum + d.power_w, 0), online = st.devices.filter(d => d.online).length
      const metered = st.devices.some(d => d.power_w != null)
      HO.setHTML(instL, (metered ? `<span class="sp-cap">Verbrauch jetzt</span><div class="sp-fig"><b data-sp-fig="${Math.round(total)}">${HO.num(Math.round(shown.watts))}</b><i>W</i></div>
        <div class="sp-loads">${loads.slice(0, 3).map(d => `<div class="sp-load"><span>${HO.esc(d.name)}</span><b>${HO.num(Math.round(d.power_w))} W</b>
          <i style="width:${Math.round(d.power_w / (loads[0].power_w || 1) * 100)}%"></i></div>`).join('')}</div>`
        : `<span class="sp-cap">Geräte online</span><div class="sp-fig"><b>${online}</b><i>von ${st.devices.length}</i></div>`
      ) + `<div class="sp-more">${climateHTML()}${netHTML(Date.now())}</div>`)
      const flows = st.flows.filter(f => f && f.name && !f.outdated).slice(0, 5)
      HO.setHTML(instR, `${flows.length ? `<span class="sp-cap">Logik</span><div class="sp-flows">${flows.map(f => {
        const run = now - (flowLit[f.id] || -1e9) < 1600, off = !!f.paused || f.enabled === false
        return `<div class="sp-flow ${run ? 'run' : ''} ${off ? 'off' : ''}"><i></i><span>${HO.esc(f.name)}</span></div>`
      }).join('')}</div>` : ''}
        ${log.length ? `<span class="sp-cap">Verlauf</span><div class="sp-log">${log.map(e => `<div class="sp-line"><time>${clock(e.at)}</time><span>${HO.esc(logText(e))}</span></div>`).join('')}</div>` : ''}`)
    }
    // One line of the readout: a device with its state, its flags and its quick controls; the line itself opens the
    // device dialog. `note` (a text) makes it the line of the chosen device: its state in front, where it hangs below
    // (the name stands in the head). A lamp that is on carries its colour on its symbol, as on the classic tiles.
    function rowHTML(d, note) {
      const self = typeof note === 'string', c = HO.lightColors(d)
      const tint = c.length ? ` style="color:rgb(${c[0].join(',')})"` : ''
      const state = d.online ? HO.devState(d) : 'Kein Kontakt'
      return `<div class="sp-row ${d.online ? '' : 'off'}"><button type="button" class="sp-row-main" data-sp-open="${HO.esc(d.id)}" title="Details">
          <i class="sp-ic"${tint}>${HO.icon(d.kind, 'sm')}</i><span>${HO.esc(self ? state : d.name)}</span><small>${HO.esc(self ? note : state)}</small></button>${actHTML(d)}</div>`
    }
    /* The quick controls of a device in the readout (since 0.43.0, wish of the operator: the same ways to control a
       device as in the floor plan). They carry the data attributes of the tiles of the home page – `data-lt-toggle`,
       `data-cmd` (cover, temperature), `data-media-act` –, so the handlers of the home page switch them, and the device
       lock (`HO.lockedBtn`, `control.check_lock` on the server) and the gates apply by themselves. Everything else –
       colour, effect, further functions, details – is one tap away in the device dialog ("Details"). Its flags
       (battery, fault, alarm, a watcher) stand before them; no contact is already its state. */
    function actHTML(d) {
      const id = HO.esc(d.id), name = HO.esc(d.name)
      const flags = HO.devIssues(d).filter(i => i.k !== 'offline').map(i => `<span class="t-flag ${i.k}" role="img" aria-label="${HO.esc(i.t)}" title="${HO.esc(i.t)}">${HO.icon(i.k === 'battery' ? 'battery' : 'warn', 'sm')}</span>`).join('')
      const on = HO.caps.has(d, 'on', true), btn = (attrs, label, icon, cls) => `<button type="button" class="btn-icon sm ${cls || ''}" ${attrs} aria-label="${label}" title="${label}">${HO.icon(icon, 'sm')}</button>`
      let act = '', cover = false
      if (!d.online || d.hub) act = ''
      else if (d.locked && (d.control_item || on)) act = HO.lockedBtn(d)
      else if (d.control_item && d.kind === 'cover') {
        cover = true
        act = btn(`data-cmd="cover" data-v="up" data-id="${id}"`, 'Öffnen', 'chevron', 'up') + btn(`data-cmd="cover" data-v="stop" data-id="${id}"`, 'Anhalten', 'pause') +
          btn(`data-cmd="cover" data-v="down" data-id="${id}"`, 'Schließen', 'chevron', 'down')
      } else if (d.control_item && d.kind === 'thermostat') {
        act = btn(`data-cmd="delta" data-v="-0.5" data-id="${id}"`, 'Kälter', 'minus') + btn(`data-cmd="delta" data-v="0.5" data-id="${id}"`, 'Wärmer', 'plus')
      } else if (d.control_item && d.kind !== 'light' && d.kind !== 'switch' && HO.caps.has(d, 'playing', true)) {
        act = `<button type="button" class="btn-icon sm ${d.playing ? 'on' : ''}" data-media-act="playing" data-on="${d.playing ? 0 : 1}" data-id="${id}" aria-pressed="${!!d.playing}"
          aria-label="${d.playing ? 'Pause' : 'Wiedergabe'}">${HO.icon(d.playing ? 'pause' : 'play', 'sm')}</button>`
      } else if (d.control_item && d.kind === 'computer') {
        act = HO.wakeBtn(d, 'btn-icon sm')     // it can only be woken
      } else if (d.control_item && (on || d.kind === 'light' || d.kind === 'switch')) {
        // (only what ComfyOS can switch, as on the tiles of the plan – a writable cap alone is no way to switch it)
        act = `<button type="button" class="btn-icon sm ${d.on ? 'on' : ''} ${d._busy ? 'busy' : ''}" data-lt-toggle="${id}" aria-pressed="${!!d.on}"
          aria-label="${name} ${d.on ? 'ausschalten' : 'einschalten'}">${HO.icon('power', 'sm')}</button>`
      }
      return flags || act ? `<div class="sp-act ${cover ? 't-act cover' : ''}">${flags}${act}</div>` : ''
    }
    // The readout of the selection: text on a veil, so that it reads well above the scene. A room lists its figures
    // and its devices, a device its state and its hub, a hub what hangs on it. Since 0.43.0 the head of a device, a
    // room, a group and a thing with a device carries "Details": the very dialog the floor plan opens (spOpen).
    function readHTML() {
      const f = selFace(), n = selNode(), close = `<button type="button" class="btn-icon sm plain" data-sp-close aria-label="Auswahl aufheben">${HO.icon('x', 'sm')}</button>`
      const more = `<div class="sp-read-acts"><button type="button" class="btn sm" data-sp-detail>${HO.icon('more', 'sm')} Details</button>${close}</div>`
      const head = (cap, name, detail) => `<div class="sp-read-head"><div><span class="sp-cap">${cap}</span><h3>${HO.esc(name)}</h3></div>${detail ? more : close}</div>`
      const fact = selFact(), thing = selThing()
      if (thing) {
        const own = !!(thing.device && M.rowById[thing.device])
        return HO.spatialThings.readHTML(thing, { head: (cap, name) => head(cap, name, own), row: rowHTML, rows: M.rowById })
      }
      if (fact) {
        const rows = fact.ids.map(id => M.rowById[id]).filter(Boolean).sort((a, b) => HO.byName(a.name, b.name))
        // the devices of this floor first, then those of the other floors by floor (since 0.42.0), each floor with its way there
        const near = rows.filter(d => { const n = M.nodes[d.id] || M.memberOf[d.id]; return !!n && !n.zb }), away = rgFarHTML(rows.filter(d => near.indexOf(d) < 0))
        return `${ovHead(fact)}<div class="sp-facts"><div class="${fact.tone === 'warn' ? 'warn' : ''}"><b>${HO.esc(fact.value)}</b><span>${HO.esc(fact.unit || 'gesamt')}</span></div></div>
          <div class="sp-rows">${near.map(rowHTML).join('')}${away.html}${rgBoardsHTML(fact)}</div>
          ${away.lost ? `<p class="small muted m0 mt8">${away.lost === 1 ? 'Ein Gerät steht' : away.lost + ' Geräte stehen'} nicht im Grundriss.</p>` : ''}
          <button type="button" class="btn sm mt10" data-sp-more="${HO.esc(fact.id)}">${HO.icon(fact.icon, 'sm')} Alle anzeigen</button>`
      }
      if (f) {
        const row = roomRow(f.key) || {}, list = st.devices.filter(d => d.room_id === f.key).sort((a, b) => HO.byName(a.name, b.name))
        const open = list.filter(d => d.open && d.online).length, lamps = list.some(d => d.kind === 'light')
        return `${head('Raum', f.name, true)}<div class="sp-facts">
          ${row.temperature != null ? `<div><b>${HO.temp(row.temperature, true)}</b><span>Ist</span></div>` : ''}
          ${row.target != null ? `<div><b>${HO.temp(row.target, true)}</b><span>Soll</span></div>` : ''}
          ${row.humidity != null ? `<div><b>${Math.round(row.humidity)} %</b><span>Feuchte</span></div>` : ''}
          <div class="${open ? 'warn' : ''}"><b>${open}</b><span>offen</span></div></div>
          <div class="sp-rows">${list.map(rowHTML).join('') || '<p class="small muted m0">Keine Geräte in diesem Raum.</p>'}</div>
          ${lamps ? `<button type="button" class="btn sm mt10" data-room-head="${HO.esc(f.key)}">${HO.icon('palette', 'sm')} Lichteinstellung</button>` : ''}`
      }
      if (n && n.hub) {
        const each = hubCounts(), count = n.hubs.reduce((sum, h) => sum + (each[h.id] || 0), 0)
        const hubs = M.hubRows.filter(h => !h.core && M.nodes[h.id]).length, core = n.hubs.some(h => h.core)
        const up = n.hubs.filter(h => h.online).length, state = up === n.hubs.length ? 'steht' : up ? 'teils' : 'keine'
        // the hubs of a group: one line each – its connection and its devices; tapping it tells what it stands for
        const line = h => `<div class="sp-row ${h.online ? '' : 'off'}"><button type="button" class="sp-row-main" data-sp-open="${HO.esc(h.id)}" title="Details">
          ${HO.icon(h.kind, 'sm')}<span>${HO.esc(h.name)}</span><small>${!h.online ? 'Keine Verbindung' : h.core ? 'Zentrale' : (each[h.id] || 0) + (each[h.id] === 1 ? ' Gerät' : ' Geräte')}</small></button></div>`
        return `${head(n.stack ? 'Hubs' : core ? 'Zentrale' : 'Hub', hubName(n))}<div class="sp-facts">
          <div class="${up === n.hubs.length ? '' : 'warn'}"><b>${state}</b><span>Verbindung</span></div>
          <div><b>${count}</b><span>Geräte</span></div>${core ? `<div><b>${hubs}</b><span>Hubs</span></div>` : ''}</div>
          ${n.stack ? `<div class="sp-rows">${n.hubs.map(line).join('')}</div>` : ''}
          <p class="small muted m0 ${n.stack ? 'mt8' : ''}">${core ? 'Hier läuft ComfyOS. Alle Hubs führen hierher.' : n.stack ? 'Die Geräte dieser Hubs melden sich hier – von hier geht es weiter zu ComfyOS.' : 'Die Geräte dieses Hubs melden sich hier – von hier geht es weiter zu ComfyOS.'}</p>`
      }
      if (n && n.group) {
        // "Details" opens the group dialog of the plan (scenes, all on/off, every member)
        return `${head('Gruppe', n.group.name || 'Gruppe', true)}<div class="sp-rows">${n.rows.map(rowHTML).join('')}</div>`
      }
      if (n) {
        // one line: its state and quick controls in front, room and hub below – small enough for a phone (since 0.43.0)
        const hub = n.via && M.rowById[n.via], where = [n.d.room || '', hub ? 'hängt an ' + hub.name : ''].filter(Boolean).join(' · ')
        return `${head(HO.kindLabel[n.d.kind] || 'Gerät', n.d.name, true)}<div class="sp-rows">${rowHTML(n.d, where)}</div>`
      }
      return ''
    }
    // Show or hide the readout and remember where it stands (the leader line ends at its edge). A chosen satellite
    // shows its caption and – only once "Liste" is open – the readout (since 0.42.0, ovBrief).
    function drawRead() {
      if (compact) return
      const fact = M && st.sel ? selFact() : null, brief = !!fact && !ovOpen(fact), was = document.activeElement
      const html = M && st.sel && !brief ? readHTML() : ''
      if (!html && st.sel && !brief) st.sel = null
      read.classList.toggle('hidden', !html)
      const inRead = !!was && was !== read && read.contains(was)
      if (html && HO.setHTML(read, html) && inRead) spRefocus(was)
      el.classList.toggle('sp-focus', !!html)
      ovShown = !!html
      ovBrief(st.sel ? fact : null, was)
      const box = html && read.getBoundingClientRect(), frame = html && el.getBoundingClientRect()
      anchor = html ? { x: box.left - frame.left, y: box.top - frame.top, w: box.width, h: box.height } : null
    }
    // A control of the readout had the keyboard focus and was written anew (its device changed): the focus goes on to
    // the control with the same data attributes, so that a switch tapped by keyboard can be tapped again (`data-on`
    // left out: it is what the tap changes – play/pause flips it).
    function spRefocus(was) {
      if (!was.attributes) return
      const key = Array.prototype.filter.call(was.attributes, a => a.name.indexOf('data-') === 0 && a.name !== 'data-on')
        .map(a => '[' + a.name + '="' + String(a.value).replace(/["\\]/g, '\\$&') + '"]').join('')
      const again = key && read.querySelector(key)
      if (again) again.focus()
    }
    /* ----- the dialogs of the floor plan (since 0.43.0, wish of the operator: "the same ways to control the devices as
       in the floor plan"). Spatial builds no dialog of its own: a device opens the device dialog of the home page
       (`opts.onDevice` → deviceSheet: on/off, brightness, colour, effects, scenes, further functions, history, battery,
       room, lock …), a room the room dialog (`opts.onRoom` → roomSheet), a group the group dialog (`opts.onGroup`), a
       hub what it stands for (`HO.hubs.sheet`), a board the board. The way there: "Details" in the readout, a second
       tap on what is chosen, or Enter. The scene goes on drawing under the dialog – signals travel, a lamp takes its new
       colour –, and closing it hands the focus back to the readout with the choice kept. */
    // Open the dialog of a device row (a hub only tells what it stands for). Returns the sheet if there is one.
    const openRow = d => !d ? null : d.hub ? HO.hubs.sheet(d) : opts.onDevice ? opts.onDevice(d) : null
    // Open the dialog of what is chosen right now: true if there was one to open (none in "Höhen einstellen" – its
    // readout is hidden there, and Enter or a tap belongs to the lamps).
    function spOpen() {
      const s = st.sel
      if (!s || !M || lgMode || s.type === 'fact') return false
      let sheet = null
      if (s.type === 'room') {
        const f = selFace()
        if (!f || !opts.onRoom) return false
        sheet = opts.onRoom(f.key, f.name)
      } else if (s.type === 'thing') {
        // an Objekt: the device it hangs on first, else its board
        const t = selThing(), d = t && t.device && M.rowById[t.device], board = t && (t.note ? t.note.id : t.board)
        if (d) sheet = openRow(d)
        else if (board && HO.memos && HO.memos.sheet) HO.memos.sheet(board)
        else return false
      } else {
        const n = selNode()
        if (!n || (n.hub && n.stack)) return false      // a stack of hubs: its readout lists them, each opens itself
        sheet = n.group ? (opts.onGroup ? opts.onGroup(n.group) : null) : openRow(n.d)
      }
      if (!compact) spBack(sheet)
      return true
    }
    // When the dialog closes, the focus comes back to the view: to the control that opened it if it still stands,
    // else to "Details" of the readout (it may have been written anew meanwhile). The choice stays as it was.
    function spBack(sheet) {
      if (!sheet || typeof sheet.close !== 'function') return
      const close = sheet.close
      sheet.close = () => {
        close()
        if (!alive || document.querySelector('.sheet-bg')) return       // another dialog took its place
        const a = document.activeElement
        if (a && a !== document.body && document.body.contains(a)) return
        if (st.sel) drawRead()
        const to = read.querySelector('[data-sp-detail]') || read.querySelector('[data-sp-close]')
        if (to && !read.classList.contains('hidden')) { try { to.focus({ preventScroll: true }) } catch (e) { to.focus() } }
      }
    }
    let spTapAt = -1e9      // when the canvas was last tapped (a room opens on a double tap)
    // A tap on what is chosen already opens its dialog (a satellite lets go instead, as before).
    const spAgain = hit => !!hit && !!st.sel && hit.type === st.sel.type && hit.id === st.sel.id && spOpen()
    /* ----- the caption of a chosen satellite (since 0.42.0, wish of the operator: "When I click a satellite I want to
       see the effects without the overlay too" – on a phone the readout covered nearly all of the scene). Choosing a
       satellite shows its lines and the glowing data lines with the scene free: a slim group at the lower edge
       (`.sp-brief`: its symbol, what is chosen and its figure, "Liste", ✕) instead of the readout. "Liste" opens the
       readout with the rows as before and folds it away again – so do the chevron in its head and, on a phone, its
       grip. Open or folded is kept while the satellite stays chosen, also on the way to another floor (`ovList`); a
       satellite tapped anew starts folded. The satellites keep above the caption (`ovRaise`), and the scene makes
       room on a wide screen only for the open readout (`ovShown`). A room, a device, a group, a hub or a thing keep
       their readout as it is: there the readout is what the tap is for (state, switch, the way to the dialog). */
    const ovBox = document.createElement('div'), ovId = 'spRead' + (++mounts)
    ovBox.className = 'sp-brief hidden'
    ovBox.setAttribute('role', 'group')
    kit.insertBefore(ovBox, read)     // before the readout: from "Liste" the keyboard goes on into the list
    read.id = ovId
    let ovList = null       // the list of the satellite chosen: {id, open}
    let ovFor = ''          // the satellite (and its symbol) the caption was written for
    let ovShown = false     // the readout stands open
    let ovTop = null, ovLift = 0   // the upper edge of the caption in the frame (null = none); how far the satellites keep above the lower edge
    // Is the list of this chosen satellite open?
    const ovOpen = f => !!f && !!ovList && ovList.id === f.id && ovList.open
    // The head of the readout of a satellite: the grip (phone) and – instead of ✕, which stands in the caption – the
    // chevron that folds the list away.
    const ovHead = f => `<div class="pull-grip" aria-hidden="true"></div><div class="sp-read-head"><div><span class="sp-cap">Jetzt</span><h3>${HO.esc(f.label)}</h3></div>
      <button type="button" class="btn-icon sm plain sp-fold" data-ov-list aria-expanded="true" aria-label="Liste einklappen" title="Liste einklappen">${HO.icon('chevron', 'sm')}</button></div>`
    // Bring the caption up to date (from drawRead; `was` = the focus before): written anew only for another satellite –
    // its text and the state of "Liste" change in place, so that a counting figure never takes a button from under a
    // finger. The keyboard focus does not fall out: from a list folded away it goes to "Liste", from a choice let go
    // to its satellite.
    function ovBrief(f, was) {
      const key = f ? f.id + '|' + f.icon : '', gone = ovFor.split('|')[0]
      const inBox = !!was && ovBox.contains(was), inRead = !!was && was !== read && read.contains(was)
      if (key !== ovFor) {
        ovFor = key
        ovBox.innerHTML = !f ? '' : `<span class="sp-brief-ic">${HO.icon(f.icon, 'sm')}</span><span class="sp-brief-txt"><b></b><span></span></span>
          <button type="button" class="cp-glyph sp-brief-list" data-ov-list aria-expanded="false" aria-controls="${ovId}">${HO.icon('chevron', 'sm')}<span>Liste</span></button>
          <button type="button" class="cp-glyph sp-brief-x" data-sp-close aria-label="Auswahl aufheben" title="Auswahl aufheben">${HO.icon('x', 'sm')}</button>`
      }
      ovBox.classList.toggle('hidden', !f)
      el.classList.toggle('sp-brief-on', !!f)
      ovTop = null
      if (f) {
        const name = ovBox.querySelector('.sp-brief-txt b'), fig = ovBox.querySelector('.sp-brief-txt span'), list = ovBox.querySelector('[data-ov-list]')
        const value = [f.value, f.unit].filter(Boolean).join(' '), open = String(ovOpen(f))
        if (name.textContent !== f.label) name.textContent = f.label
        if (fig.textContent !== value) fig.textContent = value
        if (list.getAttribute('aria-expanded') !== open) list.setAttribute('aria-expanded', open)
        list.title = open === 'true' ? 'Liste einklappen' : 'Liste zeigen'
        ovBox.setAttribute('aria-label', 'Auswahl: ' + f.label)
        ovBox.classList.toggle('lit', f.tone === 'lit'); ovBox.classList.toggle('warn', f.tone === 'warn')
        const box = ovBox.getBoundingClientRect(), frame = el.getBoundingClientRect()
        if (box.height) ovTop = box.top - frame.top
      }
      dirty = true
      const lost = (inBox && (!f || !ovBox.contains(was))) || (inRead && read.classList.contains('hidden'))
      if (!lost || boomGoal) return
      const to = f ? ovBox.querySelector('[data-ov-list]') : Array.prototype.find.call(sats.children, b => b.dataset.spFact === gone)
      if (to) to.focus()
    }
    // Open the list of the chosen satellite or fold it away (`open` omitted: the other way round).
    function ovToggle(open) {
      const f = selFact()
      if (!f) return
      ovList = { id: f.id, open: open == null ? !ovOpen(f) : !!open }
      drawRead()
    }
    // How far the satellites keep above the lower edge of the frame: clear of the caption while it stands there (none
    // hides under it – the chosen one least of all), easing there and back; at once with reduced motion.
    function ovRaise(dt) {
      const want = ovTop == null ? 0 : Math.max(0, Ht - 30 - (ovTop - 28))
      if (Math.abs(want - ovLift) < 0.5) ovLift = want
      else { ovLift = REDUCED ? want : mix(ovLift, want, 1 - Math.pow(0.002, dt / 1000)); dirty = true }
      return ovLift
    }
    ovBox.addEventListener('click', e => { if (e.target.closest('[data-ov-list]')) ovToggle() })
    read.addEventListener('click', e => { if (e.target.closest('[data-ov-list]')) ovToggle(false) })
    // on a phone the open list is pulled down at its grip to fold it away
    if (HO.pullToClose) HO.pullToClose(read, { panel: () => read, grip: '.pull-grip', close: () => { read.style.transform = ''; ovToggle(false) } })
    // The floors, when the home has more than one: a small switch at the edge.
    function drawFloorSwitch() {
      if (compact) return drawFrame()
      const list = M ? M.floors : []
      const now = boomGoal && list[floorPick] ? list[floorPick] : M && M.floor
      HO.setHTML(floorsBox, list.length < 2 ? '' : `<div class="mb8"><button type="button" class="btn-icon sm ${boomGoal ? 'on' : ''}" data-sp-apart aria-pressed="${!!boomGoal}"
        aria-label="Stockwerke auseinanderziehen" title="Stockwerke">${HO.icon('layers', 'sm')}</button></div>
        <div class="seg" role="group" aria-label="Stockwerk">${list.slice().reverse().map(f =>
        `<button type="button" data-sp-floor="${HO.esc(f.id)}" class="${f === now ? 'active' : ''}" aria-pressed="${f === now}" title="${HO.esc(f.label)}">${HO.esc(f.short)}</button>`).join('')}</div>`)
    }
    // Compact: what the frame shows besides title and effects switch.
    const frameHas = () => ({ nav: opts.floorNav && M.floors.length > 1 ? M.floor.short : '', heat: !!st.heat })
    // Compact: bring the frame up to date – title of home or room, floor buttons, effects switch, legend, wind.
    function drawFrame() {
      if (!M) return
      const F = HO.floorplan, f = M.floor, i = M.floors.indexOf(f), has = frameHas()
      const tempOf = key => { const row = roomRow(key); return row && row.temperature != null ? row.temperature : null }
      const face = aimed && M.faces.find(o => o.key === aimed)
      pills.title(M.faces.length ? F.homeTitle(st.plan, f.label, M.floors.length > 1, edges.slim) : null, M.faces.map(o => o.key ? tempOf(o.key) : null), face ? { name: face.name, temp: tempOf(face.key) } : null)
      pills.nav(has.nav ? { label: f.label, short: f.short, up: M.floors[i + 1], down: M.floors[i - 1] } : null)
      pills.effects(!!HO.weatherFx, effectsOn())
      pills.legend(has.heat, st.heatRange)
      drawWindArrow()
    }
    // Compact: the wind arrow, turned with the camera; no weather below the ground, as in the floor plan.
    function drawWindArrow() {
      turned = Math.round(cam.yaw * 180 / Math.PI)
      pills.wind(M.floor.level < 0 ? null : st.weather, (+st.plan.north || 0) + turned)
    }
    // Compact: the room pointed at or tapped stands in the title (null = the home).
    function aim(key) {
      if (aimed === (key || null)) return
      aimed = key || null
      drawFrame()
    }
    // Compact: the tooltip of the floor plan for what lies under the mouse (nothing: it closes).
    function drawTip(n) {
      if (!n) return pills.tip()
      const F = HO.floorplan, row = n.device ? M.rowById[n.device] : n.d
      const html = n.group ? F.groupTip(n.d && n.d.name, n.rows) : n.load ? F.loadTip(n.load, M.rowById[n.load.device_id]) : row ? F.deviceTip(row) : ''
      const p = P(n.x, n.y, n.lg || n.z == null ? n.top || 0 : n.z)
      pills.tip(html, p[0], p[1] - 6, true)
    }
    // A hint when the data lines are missing: ComfyOS has no place on the plan yet. While the floors are apart it says
    // how to choose one and open it – with a mouse by clicking (or Enter), on a touch screen by tapping.
    function drawHint() {
      if (compact) return
      const missing = M && !M.nodes[HO.hubs.CORE], mouse = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches)
      hint.classList.toggle('hidden', !missing && !boomGoal)
      if (boomGoal) hint.textContent = mouse ? 'Stockwerk wählen: scrollen, ziehen oder Pfeiltasten. Klick auf ein Stockwerk öffnet es, Klick daneben oder Enter das gewählte.' : 'Stockwerk wählen: nach oben oder unten ziehen. Tipp auf ein Stockwerk öffnet es, daneben das gewählte.'
      else if (missing) hint.textContent = 'Für die Datenwege: „ComfyOS“ und deine Hubs im Grundriss-Editor platzieren.'
    }

    /* ----- the mode "Höhen einstellen" (since 0.42.0 for lamps as "Lampen ausrichten", since 0.45 for everything with a
       place in the plan). The round button at the lower left edge turns it on: a tap on something (or the list, by room)
       chooses it, and − / + (5 cm), the slider or – with the mouse or a pen – dragging it up and down set its height
       between floor and ceiling; "Auf den Boden" puts it down, "An die Decke" (since 0.46) up, "Auf das Möbel" on the furniture
       below it. Since 0.46 a second pair sets its vertical size, and a lamp shines down or up – in a group all of them or
       each on its own. "Zurücksetzen" gives it all of its form back, "Alle zurücksetzen" does so for the whole floor. All of
       it is a draft (`st.heights`, `st.forms`, see settle): "Fertig" (or the button
       again) stores it in the plan through the floor plan route, "Abbrechen" and Escape drop it. Pulling the floors apart
       ends the mode with "Fertig". */
    const lgBox = document.createElement('div')
    lgBox.className = 'sp-lg'
    kit.appendChild(lgBox)
    let lgMode = false, lgPick = null, lgSig = '', lgDrag = null, lgBusy = false, lgApart = false
    let lgList = null     // what can be set on the floor shown (lgItems), until the model is built anew
    /* What the mode sets on the floor shown: [{key ('devices|<id>' …), at (its entry in the plan), name, room, n (its
       node) and/or t (its body)}], by room and name. */
    function lgItems() {
      if (lgList || !M) return lgList || []
      const out = [], roomAt = (x, y) => { const f = M.faces.find(o => inRoom(o, [x, y])); return (f && f.name) || '' }
      // one entry; without a name of its own it is called what it is
      const add = (at, name, room, n, t) => { if (at && !out.some(o => o.key === at.list + '|' + at.id)) out.push({ key: at.list + '|' + at.id, at, name, room, n, t }) }
      for (const n of M.list) if (!n.zb) add(n.at, n.hub ? hubName(n) : n.group ? n.group.name || 'Gruppe' : n.d.name || 'Gerät', (n.face && n.face.name) || '', n, n.lg ? null : n.thing || null)
      for (const t of M.things) if (t.floor === M.floor.id) add(t.at, t.name || (t.key ? HO.planSymbols[t.key].label : (t.load && t.load.name) || 'Objekt'), roomAt(t.x0 || 0, t.y0 || 0), null, t)
      return (lgList = out.sort((a, b) => (a.room ? 0 : 1) - (b.room ? 0 : 1) || a.room.localeCompare(b.room, 'de') || a.name.localeCompare(b.name, 'de')))
    }
    // The item chosen, or null.
    const lgItem = () => lgPick ? lgItems().find(o => o.key === lgPick) || null : null
    /* The heights of an item in metres: `now`, `std` (automatic), `min`, `max`, `floor` (on the floor – for a lamp the
       lowest its light can be with the fixture standing on it; a floor lamp always stands), `own` (it has one of its own),
       `x`, `y`, `z` (where it is marked, scene units) and `deck` (the top of the furniture below, or null: lgDeck). `ceil` =
       the height its top touches the ceiling at (null: a floor lamp stands), `size` = {now, std} its vertical size (null: it
       has none), `any` = height, size or light were set, `lamps` = what shines in it (lgLamps), `ups` = which of them upwards. */
    function lgOf(o) {
      const v = lgRange(o)
      const e = lgEntry(o), body = o.t || (v.f && v.f.solid)
      v.deck = lgDeck(o, v)
      v.ceil = v.f && v.floor == null ? null : v.max
      v.size = body && body.rise0 ? { now: Math.round(body.rise / UNIT * 100) / 100, std: Math.round(body.rise0 / UNIT * 100) / 100 } : null
      v.any = lgSet(e); v.lamps = lgLamps(o)
      v.ups = v.lamps.map(d => o.n && o.n.group ? (e.up || []).indexOf(d.id) >= 0 : e.up === true)
      return v
    }
    // The entry of an item in the plan with its draft; was anything of it set by hand?
    const lgEntry = o => heightEntry(st, o.at.f, o.at.list, o.at.id, o.at.q)
    const lgSet = e => heightOf(e) != null || e.tall != null || !!(Array.isArray(e.up) ? e.up.length : e.up)
    // The lamps whose light an item sends up or down: those of a group, a lamp, an Objekt drawn as one.
    const lgLamps = o => o.n ? o.n.hub || o.n.ember ? [] : (o.n.group ? o.n.rows : [o.n.d]).filter(d => d.kind === 'light') : o.t.fix ? [{ id: o.at.id, name: o.name }] : []
    // The same without the furniture below (`deck`).
    function lgRange(o) {
      const cm = v => Math.round(v * 100) / 100, own = heightOf(heightEntry(st, o.at.f, o.at.list, o.at.id, o.at.q)) != null, n = o.n, t = o.t, f = n ? n.lg : t.fix
      if (f) {
        const down = v => Math.floor(v * 100 + 0.001) / 100, zs = f.solid ? f.solid.prims.filter(p => p.poly).map(p => p.z0) : [], low = zs.length && f.form !== 'floor' ? cm(clamp(f.metres - Math.min.apply(null, zs) / UNIT, f.least, f.std)) : LG_MIN_M
        const stands = f.form === 'floor' && f.std - low > 0.6
        return { f, own, now: f.metres, std: f.std, min: low, max: down(f.most), floor: stands ? null : low, x: f.src[0], y: f.src[1], z: f.mid }
      }
      if (t) return { own, now: cm(t.lift / UNIT), std: cm(t.auto / UNIT), min: 0, max: Math.floor(t.max / UNIT * 100 + 0.001) / 100, floor: 0, x: t.x, y: t.y, z: (t.lift + t.top) / 2 }
      const base = n.hub ? n.up : n.z
      return { own, now: cm(base / UNIT), std: cm((n.hub ? 0 : n.std) / UNIT), min: 0, max: n.hub ? cm((H - (n.d.core ? 0.9 : 0.6)) / UNIT) : LG_ROOM_M, floor: 0, x: n.x, y: n.y, z: n.z }
    }
    // The top of the furniture under an item, in metres, when it can stand there – or null. (A small lamp stands on it by
    // itself; every other lamp hangs or has a foot of its own.)
    function lgDeck(o, v) {
      if (v.f) return null
      const x = o.t ? o.t.x0 : v.x, y = o.t ? o.t.y0 : v.y, z = deckUnder(st, o.at.f, x, y, o.t ? o.t.id : '', v.max * UNIT + 0.02).z
      return z > 0 ? Math.round(z / UNIT * 100) / 100 : null
    }
    const LG_TALL_MIN = 0.05     // the smallest vertical size the panel sets, in metres
    // A height as the panel shows it: "1,85 m".
    const lgText = metres => metres.toFixed(2).replace('.', ',') + '\u00a0m'
    // The note under the slider: a height of its own or the automatic one, and what it means there.
    function lgNote(v) {
      const what = v.f ? (v.f.form === 'floor' ? 'Höhe des Lichts' : Math.abs(v.now - v.max) < 0.005 ? 'an der Decke' : v.f.hang ? 'hängt an der Decke' : v.f.rise ? 'Unterkante' : 'steht · hängt ab ' + lgText(LG_HANG_M))
        : v.deck != null && Math.abs(v.now - v.deck) < 0.005 ? 'steht auf dem Möbel' : v.now === 0 ? 'auf dem Boden' : v.now > v.max - 0.01 ? 'an der Decke' : 'über dem Boden'
      return (v.own ? 'Eigene Höhe' : 'Automatische Höhe') + ' · ' + what
    }
    // Does an action already apply – then its button is off.
    const lgOff = { deck: v => Math.abs(v.now - v.deck) < 0.005, floor: v => v.floor == null || Math.abs(v.now - v.floor) < 0.005, ceil: v => v.ceil == null || Math.abs(v.now - v.ceil) < 0.005,
      std: v => !v.any, all: () => !lgItems().some(o => lgSet(lgEntry(o))) }
    // A row "−  1,85 m  +" and its slider: `name` = '' for the height, 'tall-' for the vertical size (all in metres).
    function lgSlider(name, label, words, now, min, max) {
      return `<span class="sp-lg-cap">${label}</span><div class="stepper"><button type="button" class="btn-icon" data-sp-lg="${name}down" aria-label="${words[0]}">${HO.icon('minus')}</button>
          <span class="val" data-sp-lg="${name}value">${lgText(now)}</span>
          <button type="button" class="btn-icon" data-sp-lg="${name}up" aria-label="${words[1]}">${HO.icon('plus')}</button></div>
        <input type="range" data-sp-lg="${name}range" min="${Math.floor(min * 20 + 0.001) * 5}" max="${Math.ceil(max * 20 - 0.001) * 5}" step="5"
          value="${Math.round(now * 100)}" aria-label="${label} in Zentimetern">`
    }
    // "Nach unten / Nach oben" for a lamp (`id`), or for all of an item (''). `is` = [down, up] pressed.
    const lgBeamHTML = (id, label, words, is) => `<div class="seg" role="group" aria-label="${HO.esc(label)}">${words.map((w, i) =>
      `<button type="button" class="${is[i] ? 'active' : ''}" data-sp-lg="beam" data-id="${HO.esc(id)}" data-up="${i}" aria-pressed="${is[i]}">${w}</button>`).join('')}</div>`
    // Which way all lamps of an item shine: [all down, all up].
    const lgWays = v => [v.ups.every(u => !u), v.ups.every(Boolean)]
    // The part of the panel for the light: all of it, and in a group each lamp.
    function lgLightHTML(v) {
      if (!v.lamps.length) return ''
      const list = v.lamps.length < 2 ? '' : `<div class="sp-lg-lamps">${v.lamps.map((d, i) =>
        `<div><span>${HO.esc(d.name || 'Lampe')}</span>${lgBeamHTML(d.id, 'Licht von ' + (d.name || 'Lampe'), ['Unten', 'Oben'], [!v.ups[i], v.ups[i]])}</div>`).join('')}</div>`
      return `<span class="sp-lg-cap">Licht</span>${lgBeamHTML('', 'Richtung des Lichts', ['Nach unten', 'Nach oben'], lgWays(v))}${list}`
    }
    // The button and – in the mode – the panel above it.
    function lgHTML(items, o) {
      const btn = `<button type="button" class="btn-icon sp-lg-btn ${lgMode ? 'on' : ''}" data-sp-lg="toggle" aria-pressed="${lgMode}"
        aria-label="Höhen einstellen" title="Höhen einstellen">${HO.icon('edit')}</button>`
      if (!lgMode) return btn
      const rooms = items.map(x => x.room).filter((r, i, all) => all.indexOf(r) === i), v = o && lgOf(o)
      const list = `<select data-sp-lg="pick" aria-label="Gerät oder Objekt"><option value="">Gerät oder Objekt wählen …</option>${rooms.map(r =>
        `<optgroup label="${HO.esc(r || 'Ohne Raum')}">${items.filter(x => x.room === r).map(x => `<option value="${HO.esc(x.key)}" ${x === o ? 'selected' : ''}>${HO.esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select>`
      const body = !v ? '<p class="sp-lg-hint">Tippe etwas im Grundriss an oder wähle es aus der Liste.</p>'
        : `<div class="sp-lg-body">${lgSlider('', 'Höhe über dem Boden', ['Tiefer', 'Höher'], v.now, v.min, v.max)}
        <p class="sp-lg-hint" data-sp-lg="note">${lgNote(v)}</p>
        <div class="sp-lg-foot"><button type="button" class="btn sm" data-sp-lg="floor" ${lgOff.floor(v) ? 'disabled' : ''}>Auf den Boden</button>
          ${v.ceil == null ? '' : `<button type="button" class="btn sm" data-sp-lg="ceil" ${lgOff.ceil(v) ? 'disabled' : ''}>An die Decke</button>`}
          ${v.deck == null ? '' : `<button type="button" class="btn sm" data-sp-lg="deck" ${lgOff.deck(v) ? 'disabled' : ''}>Auf das Möbel</button>`}
          <button type="button" class="btn sm" data-sp-lg="std" ${lgOff.std(v) ? 'disabled' : ''}>Zurücksetzen</button></div>
        ${v.size ? lgSlider('tall-', 'Vertikale Größe', ['Niedriger', 'Größer'], v.size.now, LG_TALL_MIN, LG_ROOM_M) : ''}
        ${lgLightHTML(v)}</div>`
      return `${btn}<div class="sp-lg-panel" role="group" aria-label="Höhen einstellen"><div class="sp-lg-head"><span class="sp-cap">Höhen einstellen</span>
          <button type="button" class="btn sm ghost" data-sp-lg="all" ${lgOff.all() ? 'disabled' : ''}>Alle zurücksetzen</button></div>${list}${body}
        <div class="sp-lg-foot"><button type="button" class="btn ghost" data-sp-lg="cancel">Abbrechen</button>
          <button type="button" class="btn primary" data-sp-lg="done">Fertig</button></div></div>`
    }
    // Bring the button and the panel up to date (after every build and every change of a height): written anew only when
    // the mode, the list or the choice changed – figure, slider, note and buttons change in place, so that a slider being
    // dragged is never taken from under the finger.
    function lgSync() {
      if (compact) return
      const items = lgItems()
      if (lgPick && !lgItem()) lgPick = null
      const o = lgItem(), is = o && lgOf(o), sig = [lgMode, lgMode ? items.map(x => x.key + ':' + x.name + ':' + x.room).join() : items.length > 0, lgPick,
        !!is && [is.deck != null, is.ceil != null, !!is.size, is.min, is.max, is.lamps.map(d => d.id + ':' + d.name)].join()].join('|')
      el.classList.toggle('sp-lg-on', lgMode)
      if (sig !== lgSig) {
        const was = lgBox.contains(document.activeElement) ? document.activeElement.getAttribute('data-sp-lg') : null
        lgSig = sig
        HO.setHTML(lgBox, items.length || lgMode ? lgHTML(items, o) : '')
        const back = was && lgBox.querySelector(`[data-sp-lg="${was}"]`)
        if (back) back.focus()
      }
      if (!lgMode) return
      const part = name => lgBox.querySelector(`[data-sp-lg="${name}"]`), v = is
      // a button that goes off under the focus hands it on – it must not fall out of the panel
      const off = (name, is) => { const b = part(name); if (!b || b.disabled === is) return; if (is && b === document.activeElement) (part('range') || part('pick')).focus(); b.disabled = is }
      off('all', lgOff.all())
      if (!v) return
      const note = part('note')
      // figure and slider of one length in metres
      const show = (name, metres) => {
        const val = part(name + 'value'), range = part(name + 'range'), cm = Math.round(metres * 100)
        if (val.textContent !== lgText(metres)) val.textContent = lgText(metres)
        if (Math.abs(+range.value - cm) >= 5 || cm === 0) range.value = cm
      }
      show('', v.now); if (v.size) show('tall-', v.size.now)
      for (const b of lgBox.querySelectorAll('[data-sp-lg="beam"]')) {
        const id = b.getAttribute('data-id'), up = +b.getAttribute('data-up'), i = v.lamps.findIndex(d => d.id === id), on = id ? v.ups[i] === !!up : lgWays(v)[up]
        b.classList.toggle('active', on); b.setAttribute('aria-pressed', on)
      }
      if (note.textContent !== lgNote(v)) note.textContent = lgNote(v)
      off('floor', lgOff.floor(v)); if (v.ceil != null) off('ceil', lgOff.ceil(v)); if (v.deck != null) off('deck', lgOff.deck(v)); off('std', lgOff.std(v))
    }
    // Take a changed draft over into the scene.
    function lgPlace() {
      settle(st, M); buildSounds()
      rgSeen = null; dirty = true
      lgSync()
    }
    // Set the height of an item (metres; null = automatic): rounded to a centimetre, between floor and ceiling; the
    // automatic height counts as none of its own.
    function lgHeight(o, metres) {
      if (lgBusy) return     // (not while "Fertig" saves: the change would be dropped unseen)
      const v = lgOf(o)
      let to = metres == null ? null : clamp(Math.round(metres * 100) / 100, v.min, v.max)
      if (to != null && Math.abs(to - v.std) < 0.005) to = null
      st.heights[heightKey(o.at.f, o.at.list, o.at.id)] = to
      lgPlace()
    }
    // Take a change of the vertical size or the light of an item into the draft ({tall} or {up}, null = by its form).
    function lgForm(o, change) {
      const key = heightKey(o.at.f, o.at.list, o.at.id)
      if (lgBusy) return
      st.forms[key] = Object.assign({}, st.forms[key], change)
      lgPlace()
    }
    // Set the vertical size of an item (metres; that of its form counts as none of its own).
    function lgTall(o, metres) {
      const v = lgOf(o), to = clamp(Math.round(metres * 100) / 100, LG_TALL_MIN, LG_ROOM_M)
      if (v.size) lgForm(o, { tall: Math.abs(to - v.size.std) < 0.005 ? null : to })
    }
    // Let the lamps of an item shine up or down: all of them, or the one with this id.
    function lgBeam(o, id, up) {
      const v = lgOf(o), ups = v.lamps.filter((d, i) => !id || d.id === id ? up : v.ups[i]).map(d => d.id)
      lgForm(o, { up: !ups.length ? null : o.n && o.n.group ? ups : true })
    }
    // Give items everything of their form back.
    function lgReset(items) {
      if (lgBusy) return
      items.forEach(o => { const key = heightKey(o.at.f, o.at.list, o.at.id); st.heights[key] = null; st.forms[key] = { tall: null, up: null } })
      lgPlace()
    }
    // Choose an item (or none).
    function lgChoose(key) {
      lgPick = key || null
      lgSync(); dirty = true
    }
    // Turn the mode on: nothing chosen in the scene.
    function lgStart() {
      if (!M || boomGoal || lgBusy) return
      lgMode = true; st.heights = {}; st.forms = {}; lgPick = null
      if (st.sel) select(null)
      lgSync(); dirty = true
    }
    // Leave the mode and drop the draft; `kept` = it stands in the plan now.
    function lgLeave(kept) {
      lgMode = false; st.heights = {}; st.forms = {}; lgPick = null; lgDrag = null
      if (M && !kept) lgPlace(); else lgSync()
      dirty = true
    }
    // "Fertig": the plan read anew (the editor may have saved meanwhile), the draft written into it, saved through the
    // floor plan route and taken over. A failed save keeps the mode and the draft.
    function lgDone() {
      const want = st.heights, forms = st.forms, keys = Object.keys(Object.assign({}, want, forms))
      if (lgBusy) return
      if (!keys.length) return lgLeave(true)
      lgBusy = true
      HO.api('floorplan').then(plan => {
        const floors = HO.floorplan.floorsOf(plan)
        for (const key of keys) {
          const at = key.split('|'), id = at.slice(2).join('|'), f = floors.find(o => o.id === at[0]), list = f && f[at[1]]
          const q = !list ? null : at[1] === 'devices' ? list[id] : list.find(o => o && o.id === id)
          if (q) standAs(q, want[key], forms[key])
        }
        return HO.api('floorplan', { method: 'PUT', body: plan })
      }).then(saved => {
        lgBusy = false
        if (HO.state.overview && saved && typeof saved === 'object') HO.state.overview.floorplan = saved   // the home page keeps it
        if (!alive) return
        const good = !!saved && typeof saved === 'object'
        lgLeave(good)
        if (good) { st.plan = saved; rebuild(false) }
      }, e => {
        lgBusy = false
        HO.toast('Änderungen nicht gespeichert: ' + (e && e.message ? e.message : 'keine Verbindung'), 'bad')
      })
    }
    // In every frame of the mode: the scene does not drift away under the hand, and pulling the floors apart ends it.
    function lgTick() {
      if (!boomGoal) lgApart = false
      if (!lgMode) return
      touched = performance.now()
      if (boomGoal && !lgApart) { lgApart = true; lgDone() }     // once per pulling apart (a failed save is not tried in every frame)
    }
    // The marks of the mode: a small dashed ring at everything that can be set; what is chosen shows its way from the
    // floor to the ceiling and a tick at its height.
    function drawHeights() {
      ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.strokeStyle = ink('accent-text', 0.5)
      const chosen = lgItem()
      for (const o of lgItems()) {
        if (o === chosen) continue
        const v = lgRange(o), p = P(v.x, v.y, v.z)
        ctx.beginPath(); ctx.arc(p[0], p[1], 9 * unit, 0, TAU); ctx.stroke()
      }
      ctx.setLineDash([])
      if (!chosen) return
      const v = lgRange(chosen), p = P(v.x, v.y, v.z), foot = P(v.x, v.y, 0), top = P(v.x, v.y, H), at = P(v.x, v.y, v.now * UNIT)
      ctx.strokeStyle = ink('accent-text', 0.6); ctx.beginPath(); ctx.moveTo(foot[0], foot[1]); ctx.lineTo(top[0], top[1])
      for (const q of [foot, top]) { ctx.moveTo(q[0] - 6, q[1]); ctx.lineTo(q[0] + 6, q[1]) }
      ctx.stroke()
      disc(v.x, v.y, 0, 0.4); ctx.stroke()
      ctx.strokeStyle = ink('accent-text', 0.95); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(at[0] - 9, at[1]); ctx.lineTo(at[0] + 9, at[1]); ctx.stroke()
      ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p[0], p[1], 14, 0, TAU); ctx.stroke()
    }
    // What can be set under a point of the canvas: the nearest mark within reach, else the body nearest to the eye.
    function lgHit(x, y) {
      let best = null, least = 24, front = -1e9
      for (const o of lgItems()) {
        const v = lgRange(o), p = P(v.x, v.y, v.z), d = o.n && o.n.lg ? lgNear(o.n, x, y) : Math.hypot(p[0] - x, p[1] - y)
        if (d < least) { least = d; best = o }
      }
      if (best) return best
      for (const o of lgItems()) {
        const t = o.t || (o.n && o.n.lg && o.n.lg.solid), y0 = t ? P(t.x, t.y, 0)[1] : 0
        if (t && y0 > front && over(t, x, y)) { front = y0; best = o }
      }
      return best
    }
    // How far a point of the canvas is from a lamp: from its light, a spot or an end of a bar, at its height (also what
    // a tap outside the mode chooses).
    function lgNear(n, x, y) {
      const f = n.lg
      let least = 1e9
      const at = (q, z) => { const p = P(q[0], q[1], z); least = Math.min(least, Math.hypot(p[0] - x, p[1] - y)) }
      for (const q of [f.src].concat(f.heads || [], f.a ? [f.a, f.b] : [])) at(q, n.z)
      if (f.rise) { at(f.src, n.z + f.rise / 2); at(f.src, n.z + f.rise) }
      return least
    }
    // A press on the scene in the mode: with the mouse or a pen on something it chooses it and drags it up and down; a
    // finger turns the scene as always (its tap chooses – lgTap).
    function lgDown(e) {
      if (!lgMode || !M || e.pointerType === 'touch' || (e.pointerType === 'mouse' && e.button !== 0)) return false
      const box = canvas.getBoundingClientRect(), o = lgHit(e.clientX - box.left, e.clientY - box.top)
      if (!o) return false
      if (o.key !== lgPick) lgChoose(o.key)
      const v = lgOf(o), p = P(v.x, v.y, 0), q = P(v.x, v.y, UNIT)
      lgDrag = { id: e.pointerId, key: o.key, y: e.clientY, from: v.now, per: Math.max(8, p[1] - q[1]), moved: false }
      e.preventDefault()
      return true
    }
    // Dragging: up is higher; near the automatic height it snaps there.
    function lgMove(e) {
      if (!lgDrag || e.pointerId !== lgDrag.id) return false
      const o = lgItem(), dy = lgDrag.y - e.clientY
      if (Math.abs(dy) > 3) lgDrag.moved = true     // (a click only chooses)
      if (!o || !lgDrag.moved) return true
      const v = lgDrag.from + dy / lgDrag.per, std = lgOf(o).std
      lgHeight(o, Math.abs(v - std) < 0.03 ? std : v)
      return true
    }
    // The end of dragging.
    function lgUp(e) {
      if (!lgDrag || e.pointerId !== lgDrag.id) return false
      lgDrag = null
      return true
    }
    // A tap on the scene in the mode chooses what lies under it (a tap beside everything keeps the choice).
    function lgTap(x, y) {
      const o = lgHit(x, y)
      if (o) lgChoose(o.key)
    }
    // Escape in the mode drops the draft and leaves it.
    function lgKey(e) {
      if (!lgMode || e.key !== 'Escape') return false
      if (!lgBusy) lgLeave(false)     // (not while "Fertig" saves – the heights would be stored all the same)
      return true
    }
    lgBox.addEventListener('click', e => {
      const b = e.target.closest('[data-sp-lg]'), what = b ? b.getAttribute('data-sp-lg') : ''
      if (!M || !what) return
      if (what === 'toggle') return lgMode ? lgDone() : lgStart()
      if (what === 'done') return lgDone()
      if (what === 'cancel') return lgBusy ? null : lgLeave(false)
      if (what === 'all') return lgReset(lgItems())
      const o = lgItem()
      if (!o) return
      const v = lgOf(o)
      if (what === 'up' || what === 'down') lgHeight(o, (Math.round(v.now * 20) + (what === 'up' ? 1 : -1)) / 20)
      else if (what === 'floor') lgHeight(o, v.floor)
      else if (what === 'ceil') lgHeight(o, v.ceil)
      else if (what === 'deck') lgHeight(o, v.deck)
      else if (what === 'std') lgReset([o])
      else if (what === 'tall-up' || what === 'tall-down') lgTall(o, (Math.round(v.size.now * 20) + (what === 'tall-up' ? 1 : -1)) / 20)
      else if (what === 'beam') lgBeam(o, b.getAttribute('data-id'), b.getAttribute('data-up') === '1')
    })
    lgBox.addEventListener('input', e => {
      const o = lgItem(), what = e.target.getAttribute('data-sp-lg')
      if (o && what === 'tall-range') { const v = +e.target.value / 100, size = lgOf(o).size; lgTall(o, Math.abs(v - size.std) < 0.025 ? size.std : v) }
      if (o && what === 'range') { const v = +e.target.value / 100, std = lgOf(o).std; lgHeight(o, Math.abs(v - std) < 0.025 ? std : v) }
    })
    lgBox.addEventListener('change', e => { if (e.target.getAttribute('data-sp-lg') === 'pick') lgChoose(e.target.value) })

    /* ----- what travels */
    const nodeOf = id => M ? M.nodes[id] || M.memberOf[id] || null : null
    // The line the dots of a device travel on: in a group whose members hang on different hubs, the one to its own hub.
    const lineOf = id => M ? M.nodes[id] || M.lineOf[id] || nodeOf(id) : null
    // Send a dot along the line of a device: `up` from the device over its hub to ComfyOS, otherwise the way back.
    // Returns when it arrives (0 = nothing was sent).
    function send(n, up, tone) {
      if (!n || !n.path || paused || packets.length > 40) return 0
      const back = n.hubId !== HO.hubs.CORE && M.back[n.hubId], dur = p => clamp(p.len / 45, 0.18, 0.7) * 1000, now = performance.now()
      const legs = up ? [n.path].concat(back ? [back.path] : []) : (back ? [back.path] : []).concat([n.path])
      let at = now
      legs.forEach((path, i) => {
        packets.push({ path, at, dur: dur(path), rev: !up, tone, then: i === legs.length - 1 ? () => pulse(up ? M.nodes[HO.hubs.CORE] || M.nodes[n.hubId] : n, tone) : null })
        at += dur(path)
      })
      n.lit = at                         // the line shows the signal until it has arrived
      if (back) back.lit = at
      dirty = true
      return at
    }
    // A ring where something happened.
    function pulse(n, tone) {
      if (!n || paused || pulses.length > 40) return     // a hidden page draws nothing and so takes none away: never more than these
      const s = lgSrc(n)
      pulses.push({ x: s[0], y: s[1], z: n.z, at: performance.now(), tone: tone || 'accent-text' })
      dirty = true
    }
    // Add an entry to the trace (the newest first, six at most).
    function note(entry) {
      entry.at = Date.now()
      log.unshift(entry)
      if (log.length > 6) log.pop()
      instAt = performance.now() + 150
    }
    // The ids of devices a node of a flow names in its settings (looked for a few levels deep).
    function devicesIn(value, depth, out) {
      if (typeof value === 'string') { if (nodeOf(value)) out.push(value) }
      else if (value && typeof value === 'object' && depth < 4) Object.keys(value).forEach(k => devicesIn(value[k], depth + 1, out))
      return out
    }
    // A flow runs: its name lights up, ComfyOS pulses, and every device a step names gets a dot from ComfyOS.
    function flowSignal(m) {
      const flow = st.flows.find(f => f.id === m.flow)
      flowLit[m.flow] = performance.now()
      instAt = 0
      if (m.ev === 'run') { pulse(M.nodes[HO.hubs.CORE], 'soll'); comet(M.nodes[HO.hubs.CORE], 'soll'); if (flow) note({ flow: flow.name }) }
      if (m.ev !== 'step' || !flow || !m.node) return
      const node = (flow.nodes || []).find(x => x.id === m.node)
      devicesIn(node, 0, []).slice(0, 8).forEach(id => send(lineOf(id), false, 'soll'))
    }
    // A live message of the home: a report or a press travels up, a command down, a flow lights up.
    function signal(m) {
      if (!M || !m) return
      if (m.type === 'flow') return flowSignal(m)
      const n = nodeOf(m.id), w = lineOf(m.id), now = performance.now()
      // counted for the instrument "Netz" under the hub of the device itself; what is older than a minute goes at once
      // (a hidden page does not draw the instrument, which otherwise takes it away)
      if (w && w.via) hits.push({ at: Date.now(), hub: w.via })
      while (hits.length && Date.now() - hits[0].at > 60000) hits.shift()
      if (m.type === 'command') { arrive[m.id] = send(w, false, 'ok'); if (hold[m.id]) hold[m.id] = arrive[m.id]; if (hold['obj:' + m.id]) hold['obj:' + m.id] = arrive[m.id]; note({ id: m.id, kind: 'command' }); seen[m.id] = now + 1500; return }
      if (now < (seen[m.id] || 0)) return        // the echo of an own command, or a device that reports in a burst
      seen[m.id] = now + 700
      if (m.type === 'button') pulse(n, 'text')
      // an event – not a reading – also flies to the ring of the day
      if (n && (m.type === 'button' || EVENTFUL[n.d.kind])) comet(n, m.type === 'button' ? 'text' : 'accent-text')
      send(w, true, m.type === 'button' ? 'text' : 'accent-text')
      note({ id: m.id, kind: 'report' })
    }

    /* ----- input: drag turns, pinch and wheel zoom, a tap chooses. Zoomed in, one finger moves the view, as in the floor
       plan (since 0.48.0; before, it only turned, and what lay beyond the edge was out of reach); two fingers turn it at any
       zoom – twisted or dragged side by side –, the mouse turns and moves with Shift held. */
    const fingers = {}
    let gesture = null
    const PAN_FROM = 1.05       // from this zoom on one finger moves the view
    // What is left of a movement beyond the first `play` of it: a pinch must not turn the scene a little every time.
    const beyond = (v, play) => Math.sign(v) * Math.max(0, Math.abs(v) - play)
    // How far two fingers went the same way: nothing when one of them rests or they move apart.
    const along = (a, b) => a * b > 0 ? Math.sign(a) * Math.min(Math.abs(a), Math.abs(b)) : 0
    // The place on the floor (plan units from the middle of the view) under a point of the canvas, seen with the turn, tilt
    // and zoom of `v` – P backwards.
    function groundAt(x, y, v) {
      const s = view.s / cam.zoom * v.zoom, se = Math.sin(v.el), ce = Math.cos(v.el), u = (x - view.cx) / s, w = (y - view.cy) / s
      const ry = w * DIST / Math.max(1, DIST * se + w * ce), rx = u * (DIST - ry * ce) / DIST, c = Math.cos(v.yaw), n = Math.sin(v.yaw)
      return [rx * c + ry * n, ry * c - rx * n]
    }
    // Move the eye so that the place of the floor `a` (groundAt before the movement, the eye at tx, ty) lies where `b` is now. It
    // stays over the home, and comes back to its middle as the zoom goes back to the whole view.
    function moveEye(tx, ty, a, b) {
      const room = clamp((goal.zoom - 1) / 0.2, 0, 1) / 2, w = (M.box[2] - M.box[0]) * room, h = (M.box[3] - M.box[1]) * room
      goal.tx = clamp(tx + a[0] - b[0], -w, w); goal.ty = clamp(ty + a[1] - b[1], -h, h)
    }
    // Start a gesture with the fingers that are down right now; `more` = it goes on from one with more or fewer of them, so
    // it never ends as a tap.
    function grip(e, more) {
      const box = canvas.getBoundingClientRect(), at = Object.keys(fingers).map(id => fingers[id].slice()), a = at[0], b = at[1]
      gesture = { x: a[0], y: a[1], left: box.left, top: box.top, at: performance.now(), t: e.timeStamp, moved: 0, more: !!more, floor: floorPick,
        yaw: goal.yaw, el: goal.el, zoom: goal.zoom, tx: goal.tx, ty: goal.ty, a, b, span: b ? dist(a, b) : 0, ang: b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : 0, twist: 0,
        pan: !b && (e.pointerType === 'mouse' ? e.shiftKey : goal.zoom > PAN_FROM) }
    }
    // What lies under a point of the canvas: the note of a pinned board, a device, a group or a hub near it, an Objekt
    // with a board or a device (spatial_things.js), else the room below it.
    function pick(x, y) {
      let best = null, bd = 24
      const thing = things && M.things ? things.pick(M.things, M.floor.id, x, y, M.rowById) : null
      if (thing && thing.mark) return { type: 'thing', id: thing.t.id }
      for (const n of M.list) {
        const p = n.lg ? null : P(n.x, n.y, n.z), d = n.lg ? lgNear(n, x, y) : Math.hypot(p[0] - x, p[1] - y)
        if (d < bd) { bd = d; best = n }
      }
      if (best) return { type: best.hub ? 'hub' : best.group ? 'group' : 'dev', id: best.id }
      if (thing) return { type: 'thing', id: thing.t.id }
      // the body of a lamp, a device or a group, the nearest to the eye first; then the stairs
      let body = null, front = -1e9
      for (const n of M.list) {
        const t = n.zb ? null : (n.lg && n.lg.solid) || n.thing, y0 = t ? P(t.x, t.y, 0)[1] : 0
        if (t && y0 > front && over(t, x, y)) { front = y0; body = n }
      }
      if (body) return { type: body.group ? 'group' : 'dev', id: body.id }
      for (const w of M.stairs.concat(M.wells)) if (w.to && inPoly([w.pt(0, -1), w.pt(1, -1), w.pt(1, 1), w.pt(0, 1)].map(q => P(q[0], q[1], 0)), [x, y])) return { type: 'stairs', id: w.to }
      for (const f of M.faces) {
        if (!f.key) continue
        const at = ring => inPoly(ring.map(q => P(q[0], q[1], 0)), [x, y])
        if (at(f.poly) && !f.holes.some(at)) return { type: 'room', id: f.key }
      }
      return null
    }
    // Does a point of the canvas lie on a placed body of the floor shown?
    function over(t, x, y) {
      const pts = []
      for (const p of t.prims) { if (p.poly) for (const q of p.poly) pts.push(P(q[0], q[1], p.z0), P(q[0], q[1], p.z1)); else if (!p.cord) for (const q of p.line) pts.push(P(q[0], q[1], q[2])) }
      return inPoly(lgHull(pts), [x, y])
    }
    // Compact: a tap opens the dialog of what it hit at once; nothing stays chosen.
    function tapOpen(hit) {
      drawTip(null)
      aim(hit && hit.type === 'room' ? hit.id : null)
      if (!hit) return
      if (hit.type === 'stairs') { setFloor(hit.id); return }
      st.sel = hit
      const n = selNode()
      if (n && n.hub) HO.hubs.sheet(n.d); else spOpen()
      st.sel = null
    }
    let wheels = false
    // Whether the view stands (`still`): then the wheel and the finger belong to the page.
    function syncStill() {
      el.classList.toggle('sp-still', st.still)
      if (wheels === !st.still) return
      wheels = !st.still
      if (wheels) canvas.addEventListener('wheel', onWheel, { passive: false }); else canvas.removeEventListener('wheel', onWheel)
    }
    // A finger or the mouse goes down on the scene.
    function onDown(e) {
      if (!M || (e.pointerType === 'mouse' && e.button !== 0)) return
      if (lgDown(e)) return                 // the mode "Höhen einstellen": something dragged up or down
      const more = Object.keys(fingers).length > 0
      fingers[e.pointerId] = [e.clientX, e.clientY]
      holdView()
      grip(e, more)
    }
    // Dragging turns the scene and tilts it a little, or moves it (`pan`); two fingers zoom around their middle and turn.
    function onMove(e) {
      if (lgMove(e)) return
      if (!gesture || !fingers[e.pointerId]) return
      fingers[e.pointerId] = [e.clientX, e.clientY]
      const ids = Object.keys(fingers)
      holdView(); dirty = true
      if (ids.length > 1) {
        const g = gesture
        g.moved = 99
        if (!g.span || st.still) return        // (the floors just parted or closed: the fingers lift first)
        const a = fingers[ids[0]], b = fingers[ids[1]], wide = dist(a, b) / g.span, ang = Math.atan2(b[1] - a[1], b[0] - a[0])
        g.twist += Math.atan2(Math.sin(ang - g.ang), Math.cos(ang - g.ang)); g.ang = ang
        // pinching out beyond the widest view pulls the floors apart, pinching in opens the floor pointed at
        if (boomGoal) { if (wide > 1.25) { gesture.span = 0; openFloor() } return }
        if (gesture.zoom * wide < 0.5 && M.floors.length > 1) { gesture.span = 0; explode(true); return }
        goal.zoom = clamp(g.zoom * wide, 0.6, 2.8)
        goal.yaw = g.yaw + beyond(g.twist, 0.12) + beyond(along(a[0] - g.a[0], b[0] - g.b[0]), 10) * 0.006
        goal.el = clamp(g.el + beyond(along(a[1] - g.a[1], b[1] - g.b[1]), 10) * 0.004, 0.38, 1.35)
        const x = (g.a[0] + g.b[0]) / 2 - g.left, y = (g.a[1] + g.b[1]) / 2 - g.top
        moveEye(g.tx, g.ty, groundAt(x, y, g), groundAt(x, y, goal))
        return
      }
      const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y
      gesture.moved = Math.max(gesture.moved, Math.hypot(dx, dy))
      if (gesture.moved < 6 || st.still) return
      if (gesture.pan && !boomGoal) {
        // what was grabbed stays under the finger: the camera follows at once instead of easing after it, and letting go
        // of a chosen room no longer leads back to the middle
        const x = gesture.x - gesture.left, y = gesture.y - gesture.top, tx = goal.tx, ty = goal.ty
        moveEye(gesture.tx, gesture.ty, groundAt(x, y, goal), groundAt(x + dx, y + dy, goal))
        cam.tx += goal.tx - tx; cam.ty += goal.ty - ty; framed = false
        return
      }
      goal.yaw = gesture.yaw + dx * 0.006
      if (boomGoal) { const i = clamp(gesture.floor + Math.round(dy / 70), 0, M.floors.length - 1); if (i !== floorPick) pointAt(i); return }
      goal.el = clamp(gesture.el + dy * 0.004, 0.38, 1.35)
    }
    // Lifting ends the gesture; without a movement it was a tap. While the floors are apart a click counts with a
    // little more play and however long the button was held (since 0.42.0 – a click to confirm the floor chosen with
    // the wheel must not get lost); the time of a press is taken from the events themselves, so that a busy frame
    // between them does not turn a click into a long press.
    function onUp(e) {
      if (lgUp(e)) return
      if (!fingers[e.pointerId]) return
      delete fingers[e.pointerId]
      rgUp = performance.now()
      const g = gesture
      // a finger is still down: it goes on by itself (since 0.48.0; before, the view stood still until it was lifted too)
      if (Object.keys(fingers).length) { grip(e, true); return }
      gesture = null
      const held = g && g.t != null && e.timeStamp >= g.t ? e.timeStamp - g.t : g ? performance.now() - g.at : 0
      if (!g || g.more || g.moved > (boomGoal ? 10 : 6) || (!boomGoal && held > 600) || e.type === 'pointercancel') return
      const box = canvas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top
      if (boomGoal) return rgOpenAt(x, y)
      if (compact) return tapOpen(pick(x, y))
      if (lgMode) return lgTap(x, y)          // in the mode "Höhen einstellen" a tap chooses what to set
      if (rgTap(x, y)) return
      // tapped again, what is chosen opens its dialog (since 0.43.0) – a room, being large, only on a double tap: a
      // finger that just misses a device in the chosen room must not open the room
      const hit = pick(x, y), now = performance.now(), quick = now - spTapAt < 450
      spTapAt = now
      if (hit && hit.type === 'stairs') return rgGoto(hit.id)      // as in the floor plan: the stairs change the floor
      if ((!hit || hit.type !== 'room' || quick) && spAgain(hit)) return
      select(hit)
    }
    // The wheel zooms around the pointer; turned on beyond the widest view it pulls the floors apart, and there it steps from floor to floor.
    function onWheel(e) {
      e.preventDefault()
      const now = performance.now()
      if (boomGoal) { if (now - wheelAt > 220) { wheelAt = now; pointAt(floorPick + (e.deltaY < 0 ? 1 : -1)) } return }
      if (e.deltaY > 0 && goal.zoom <= 0.61 && M && M.floors.length > 1) { wheelAt = now + 400; explode(true); return }
      holdView(); dirty = true
      if (!M) return
      const box = canvas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, was = groundAt(x, y, goal)
      goal.zoom = clamp(goal.zoom * Math.exp(-e.deltaY * 0.0012), 0.6, 2.8)
      moveEye(goal.tx, goal.ty, was, groundAt(x, y, goal))
    }
    // Taps on the HTML of the scene: a room name, the floor switch, the buttons of the readout.
    function onClick(e) {
      const t = e.target.closest('[data-sp-room],[data-sp-close],[data-sp-floor],[data-sp-open],[data-sp-detail],[data-sp-apart],[data-sp-fact],[data-sp-more],[data-sp-goto],[data-sp-board]')
      if (!t && M && boomGoal && performance.now() - rgUp > 450 && !e.target.closest('button, a, input, select, .sp-read, .sp-floors')) {
        // a click on the stage that the pointer events of the canvas did not see (it landed on something lying above
        // it): while the floors are apart it confirms like a click on the canvas (since 0.42.0)
        const box = canvas.getBoundingClientRect()
        return rgOpenAt(e.clientX - box.left, e.clientY - box.top)
      }
      if (!t || !M) return
      if (t.dataset.spMore) { if (opts.onFact) opts.onFact(t.dataset.spMore); return }
      if (t.dataset.spGoto) return rgGoto(t.dataset.spGoto)
      if (t.dataset.spBoard) { if (HO.memos && HO.memos.sheet) HO.memos.sheet(t.dataset.spBoard); return }
      if (t.dataset.spFact) {
        // a satellite: one with something behind it in the scene is chosen (a second tap lets go), any other opens its dialog
        const f = st.facts.find(o => o.id === t.dataset.spFact)
        if (f && !rgReach(f) && opts.onFact) opts.onFact(f.id)
        else if (f) {
          // chosen anew it shows its effects first, under a slim caption – the list waits for "Liste" (since 0.42.0);
          // chosen with the keyboard, the focus goes on to the caption
          const on = !(st.sel && st.sel.type === 'fact' && st.sel.id === f.id)
          if (on) ovList = { id: f.id, open: false }
          select(on ? { type: 'fact', id: f.id } : null)
          const list = on && !e.detail ? ovBox.querySelector('[data-ov-list]') : null
          if (list) list.focus()
        }
        return
      }
      if (t.hasAttribute('data-sp-apart')) return boomGoal ? openFloor() : explode(true)
      // a room name: the first tap chooses the room, the next one opens its dialog (since 0.43.0; ✕, Escape or a tap
      // beside the home let go)
      if (compact && t.dataset.spRoom) return tapOpen({ type: 'room', id: t.dataset.spRoom })
      if (t.dataset.spRoom) { const hit = { type: 'room', id: t.dataset.spRoom }; if (!spAgain(hit)) select(hit); return }
      if (t.hasAttribute('data-sp-close')) return select(null)
      if (t.dataset.spFloor) {
        // a floor of the switch: the floors part, the eye travels there, and they close around it
        const i = M.floors.findIndex(f => f.id === t.dataset.spFloor)
        if (i < 0 || (!boomGoal && M.floors[i] === M.floor)) return
        explode(true); pointAt(i)
        setTimeout(() => { if (alive && boomGoal && floorPick === i) openFloor() }, REDUCED ? 0 : 700)
        return
      }
      // a line of the readout opens its device, "Details" what is chosen – both the dialogs of the floor plan
      if (t.dataset.spOpen) return spBack(openRow(M.rowById[t.dataset.spOpen]))
      if (t.hasAttribute('data-sp-detail')) spOpen()
    }
    // While the floors are apart the arrow keys step from floor to floor, Enter opens one, Escape closes them again.
    // Otherwise Escape lets go of the choice and Enter opens its dialog – unless the focus is on a control of its own.
    function onKey(e) {
      if (document.querySelector('.sheet-bg')) return
      if (lgKey(e)) return
      if (boomGoal && M) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); pointAt(floorPick + (e.key === 'ArrowUp' ? 1 : -1)) }
        else if (e.key === 'Enter') openFloor()
        else if (e.key === 'Escape') { floorPick = M.floors.indexOf(M.floor); rgKeep = null; explode(false) }
        return
      }
      if (e.key === 'Escape' && st.sel) select(null)
      else if (e.key === 'Enter' && st.sel && !e.defaultPrevented) {
        const a = document.activeElement
        const free = !a || a === document.body || (el.contains(a) && !a.closest('button, a, input, select, textarea, [role=button], [tabindex]'))
        if (free && spOpen()) e.preventDefault()
      }
    }

    /* ----- data */
    // Build the model anew if the plan, the floor or the set of devices changed, and bring the HTML up to date. Every
    // refresh of the home page brings a new plan object: only a plan whose content changed counts (since 0.41.0;
    // before, every refresh built the scene anew – the camera jumped back to the opening view and dots on their way
    // vanished). The camera goes back only with a new floor or a changed plan, and only while nobody is turning it.
    function rebuild(force) {
      const key = modelKey(st)
      let changed = st.planRef !== st.plan
      if (changed) { const sig = JSON.stringify(st.plan); changed = sig !== st.planSig; st.planRef = st.plan; st.planSig = sig }
      if (force || !M || changed || key !== st.key) {
        const fresh = force || !M || changed
        st.key = key
        M = build(st); subs = {}
        el.dataset.spCuts = M.cuts || 0
        st.floorId = M.floor.id
        lgList = null
        packets.length = 0; pulses.length = 0; hover = null
        if (compact) drawTip(null)
        floorPick = Math.min(floorPick, M.floors.length - 1)
        if (fresh && !st.sel && performance.now() - touched > 8000) { cam = home(); goal = home(); framed = false }
        fit()
        drawFloorSwitch(); drawHint(); drawLabels(true)
      } else {
        st.devices.concat(M.hubRows = HO.hubs.rows()).forEach(d => { M.rowById[d.id] = d })
        M.list.forEach(n => { if (n.group) n.rows = n.rows.map(r => M.rowById[r.id] || r); if (n.hubs) n.hubs = n.hubs.map(r => M.rowById[r.id] || r); n.d = M.rowById[n.d.id] || n.d })
        // what the model took from the rooms and the day, kept up to date without building it anew
        M.faces.forEach(f => { const row = f.key && roomRow(f.key); f.name = (row && row.name) || (f.room && f.room.name) || '' })
        if (M.sunKey !== sunKey(st)) { M.sun = sunHours(st.geo); M.sunKey = sunKey(st) }
        if (HO.spatialThings) HO.spatialThings.refresh(M)     // what the boards on the things hold right now
        drawLabels(true)
      }
      buildCast()
      lgSync()
      M.heat = st.heat && HO.floorplan.heatImage ? HO.floorplan.heatImage({ floor: Object.assign({}, M.floor, { walls: M.rawWalls }), width: +st.plan.width || 24, height: +st.plan.height || 14,
        devices: st.devices, heatRange: st.heatRange }) : null
      M.list.forEach(markUp); buildSounds(); fxPref = HO.floorplan.effectsOn()
      drawRead(); drawInst(); drawSats(); drawTags()
      if (compact) drawFrame()
      dirty = true
    }

    let hoverAt = 0
    // The node or Objekt under a resting mouse opens to its glyph and says its name.
    function onHover(e) {
      const now = performance.now()
      if (e.pointerType !== 'mouse' || gesture || !M || lgDrag || (now - hoverAt < 40 && e.type !== 'pointerleave')) return
      hoverAt = now
      const box = canvas.getBoundingClientRect(), hit = e.type === 'pointerleave' || boomGoal ? null : pick(e.clientX - box.left, e.clientY - box.top)
      const n = !hit ? null : hit.type === 'thing' ? M.things.find(t => t.id === hit.id) : hit.type === 'room' || hit.type === 'stairs' ? null : M.nodes[hit.id]
      if (n !== hover) { hover = n || null; dirty = true; if (compact) drawTip(hover) }
      if (compact) aim(!hit ? null : hit.type === 'room' ? hit.id : n && n.face ? n.face.key : aimed)
      canvas.style.cursor = hit && !gesture ? 'pointer' : ''
    }
    canvas.addEventListener('pointermove', onHover)
    canvas.addEventListener('pointerleave', onHover)
    canvas.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    syncStill()
    el.addEventListener('click', onClick)
    // the satellites wait while the pointer or the keyboard is on them – a moving button is hard to hit
    for (const name of ['pointerover', 'focusin']) sats.addEventListener(name, () => { satHold = true })
    for (const name of ['pointerout', 'focusout']) sats.addEventListener(name, () => { satHold = false })
    if (!compact) document.addEventListener('keydown', onKey)
    const onResize = () => { resize(); if (st.sel) drawRead() }
    const watcher = window.ResizeObserver ? new ResizeObserver(onResize) : null
    if (watcher) watcher.observe(el); else window.addEventListener('resize', onResize)
    resize()
    rebuild(true)
    raf = requestAnimationFrame(tick)
    // Show another floor at once, without pulling the floors apart. Returns whether there was one to change to.
    function setFloor(id) {
      const i = M ? M.floors.findIndex(f => f.id === id) : -1
      if (i < 0 || M.floors[i] === M.floor) return false
      floorPick = i
      openFloor()
      return true
    }

    const api = {
      // Take over fresh data (plan, devices, rooms, weather, flows …) – only what is given changes.
      update(data) {
        const ring = st.ring, heat = st.heat
        ;['plan', 'devices', 'rooms', 'weather', 'geo', 'flows', 'facts', 'marks', 'heatRange', 'ring', 'heat', 'names', 'effects', 'still'].forEach(k => { if (data[k] !== undefined && (data[k] !== null || (compact && k === 'weather'))) st[k] = data[k] })
        st.still = compact && !!st.still
        syncStill()
        rebuild(false)
        if (ring !== st.ring || heat !== st.heat) fit()
      },
      resize() { onResize() },
      setFloor,
      // Out of sight (true): no frame is drawn, what happens is still taken over. Back again (false): drawn at once.
      pause(on) {
        if (paused === !!on || !alive) return
        paused = !!on
        cancelAnimationFrame(raf)
        if (paused) { packets.length = 0; pulses.length = 0; return }
        dirty = true; last = performance.now()
        tick(last)
      },
      signal,
      // Back to the view the scene opened with, nothing chosen.
      fit() { drift = 0; goal = home(); select(null) },
      // Stop the loop and take the scene out of the page.
      destroy() {
        alive = false
        effectsOff()
        cancelAnimationFrame(raf)
        if (wx) wx.destroy()
        if (rgWarmT) clearTimeout(rgWarmT)     // the floors built ahead
        window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp)
        document.removeEventListener('keydown', onKey)
        if (watcher) watcher.disconnect(); else window.removeEventListener('resize', onResize)
        el.innerHTML = ''
        canvas.width = canvas.height = 0       // its memory back at once: Firefox draws in software when it runs short (dev/perf.md)
      }
    }
    const effectsOff = HO.floorplan.onEffects(on => api.update({ effects: on }))     // the switch "Effekte", wherever it was pressed
    return api
  }

  HO.spatial = { mount, routes }
})(window.HO)
