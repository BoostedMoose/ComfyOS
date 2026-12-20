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
  const TAU = Math.PI * 2
  const H = 3            // height of a wall in grid cells
  const ZF = 0.06        // height of the data lines: they lie on the floor
  const STOREY = 6.4     // distance between two floors
  const SPREAD = 7.6     // how much further apart they stand while the floors are pulled apart
  const FLAT = 0.5       // the angle the eye looks down at while the floors are apart: flatter, so they cover each other less
  const DIST = 110       // distance of the eye (perspective)
  const PITCH = 0.13     // distance between two data lines that run side by side
  const RIM = 0.58       // where a data line ends at a hub: at its rim
  const WALL = 1e4       // what it costs a data line to cross a wall: more than any way through doors – a wall is
                         // crossed only where no door leads at all (a room without one)
  const TURN = 0.75      // radius of a turn of a data line
  // how high a device sits above the floor, by its kind
  // kinds that hang from the ceiling: their data line climbs the nearest wall and crosses the ceiling
  const CEILING = { light: 1, smoke: 1 }
  const EVENTFUL = { contact: 1, motion: 1, smoke: 1, button: 1, presence: 1 }   // kinds whose report is an event (a comet)
  const HEIGHT = { light: 2.5, thermostat: 0.7, contact: 1.6, motion: 2.2, smoke: H, media: 1, cover: 2, switch: 0.5, sensor: 1.4, button: 1.2, presence: 1.2 }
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
     steps over at 45° shortly before the joint – as a trace on a circuit board does. */
  function lanePath(segs) {
    const rows = segs.map(s => {
      const l = dist(s.a, s.b) || 1, t = [(s.b[0] - s.a[0]) / l, (s.b[1] - s.a[1]) / l], n = [-t[1], t[0]]
      return { t, n, l, a: [s.a[0] + n[0] * s.o, s.a[1] + n[1] * s.o], b: [s.b[0] + n[0] * s.o, s.b[1] + n[1] * s.o] }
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
      pts.push([p.b[0] - p.t[0] * back, p.b[1] - p.t[1] * back], [q.a[0] - q.t[0] * keep, q.a[1] - q.t[1] * keep])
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

  /* ---------- The model: what the scene is drawn from. Built anew when the plan, the floor or the set of devices
     changes; the state of a device (on, warm, open) is read from its row with every frame. */
  // Walls, rooms and openings of the floor shown, the outlines of the other floors and the extent of everything.
  function buildShell(st, M) {
    const fix = w => Object.assign({}, w, { bend: w.bend || [] })
    const walls = (M.floor.walls || []).filter(w => w && w.pts && w.pts.length > 1).map(fix)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
    for (const w of walls) {
      const pts = HO.floorplan.flatten(w)
      M.walls.push({ pts, posts: w.pts })
      // the wall in pieces of about a cell, for the light that falls on it (a: start, b: end, m: middle)
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], parts = Math.max(1, Math.round(dist(a, b) / 1.2))
        for (let k = 0; k < parts; k++) {
          const p = [mix(a[0], b[0], k / parts), mix(a[1], b[1], k / parts)], q = [mix(a[0], b[0], (k + 1) / parts), mix(a[1], b[1], (k + 1) / parts)]
          M.pieces.push({ a: p, b: q, m: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] })
        }
      }
      for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]) }
    }
    M.rawWalls = walls
    if (!walls.length) { x0 = 0; y0 = 0; x1 = +st.plan.width || 24; y1 = +st.plan.height || 14 }
    M.cx = (x0 + x1) / 2; M.cy = (y0 + y1) / 2; M.box = [x0, y0, x1, y1]; M.wide = x1 - x0 > (y1 - y0) * 1.2; M.ring = Math.hypot(x1 - x0, y1 - y0) / 2 + 2.2
    const byId = {}
    st.rooms.forEach(r => { if (r.room_id) byId[r.room_id] = r })
    HO.floorplan.assign(HO.floorplan.computeFaces(walls), M.floor.rooms || []).forEach(({ face, room }, i) => {
      const key = room ? (room.room_id || 'plan:' + room.id) : null, data = key && byId[key]
      M.faces.push({ i, poly: face.poly, label: face.label, key, room, name: (data && data.name) || (room && room.name) || '' })
    })
    for (const f of M.floors) {
      if (f === M.floor) continue
      const z = ((f.level || 0) - (M.floor.level || 0)) * STOREY
      const own = (f.walls || []).filter(w => w && w.pts && w.pts.length > 1).map(fix)
      // `faces` (its rooms) show while the floors are pulled apart, and tell which floor lies under the pointer
      M.ghosts.push({ id: f.id, z, name: f.label, lines: own.map(w => HO.floorplan.flatten(w)), faces: HO.floorplan.computeFaces(own).map(face => face.poly) })
    }
    M.opens = (M.floor.openings || []).filter(o => o && o.a && o.b)
  }
  /* The spine of a house (since 0.41.0): where a device and its hub – or a hub and ComfyOS – stand on different
     floors, their line does not jump through the ceiling at some place. All such lines of all floors meet at ONE
     place at a wall and run there upright through the house, side by side like in a band on the floor – the spine is
     the lines themselves, no element of its own. The place is the same whichever floor is shown: the point at a wall
     of the floor of ComfyOS that is nearest to ComfyOS and lies inside every floor the lines pass.
     `M.spine` = {x, y, lo, hi, runs}: `runs` are the upright pieces – ONE per hub, whatever the floor and the kind
     of the devices that reach it, and one for all hubs on their way to ComfyOS ('~'). The first build had one per
     floor, hub and kind: a dozen pieces that all had to find their way to the hubs around ComfyOS – a tangle.
     A run is {key, hub, kind, to, on, lo, hi, x, y, i}: `to` is the storey of the hub, `on` the storeys the lines
     come from, lo…hi how far it reaches (storeys counted from the floor shown). The spine keeps three cells away
     from ComfyOS, so that the lines have room to fan out. Without ComfyOS in the plan, or with everything on one
     floor, there is none. */
  function buildSpine(st, M) {
    const tethers = st.plan.tethers || {}, CORE = HO.hubs.CORE, at = {}, here = M.floor.level || 0, level = f => (f.level || 0) - here
    M.spine = null
    for (const f of M.floors) {
      for (const id of Object.keys(f.devices || {})) { const d = M.rowById[id], q = f.devices[id]; if (d && d.hub && q) at[id] = { f, x: +q.x || 0, y: +q.y || 0 } }
      for (const g of f.groups || []) for (const id of g.members || []) { const d = M.rowById[id]; if (d && d.hub) at[id] = { f, x: g.x, y: g.y } }
    }
    const core = at[CORE], runs = {}
    if (!core) return
    for (const f of M.floors) {
      const ids = Object.keys(f.devices || {}).filter(id => f.devices[id])
      for (const g of f.groups || []) ids.push.apply(ids, g.members || [])
      for (const id of ids) {
        const d = M.rowById[id]
        if (!d || id === CORE) continue
        let h = d.hub ? CORE : HO.hubs.of(d, tethers, M.hubRows)
        if (!at[h]) h = CORE
        if (at[h].f === f) continue
        const kind = d.hub ? '~' : '', key = kind || h
        const r = runs[key] || (runs[key] = { key, hub: h, kind, to: level(at[h].f), on: {} })
        r.on[level(f)] = true
      }
    }
    const list = Object.keys(runs).sort().map(k => runs[k])
    if (!list.length) return
    for (const r of list) {
      const all = Object.keys(r.on).map(Number).concat([r.to])
      r.lo = Math.min.apply(null, all); r.hi = Math.max.apply(null, all)
    }
    const lo = Math.min.apply(null, list.map(r => r.lo)), hi = Math.max.apply(null, list.map(r => r.hi))
    // the rooms of every floor the lines pass: their place must lie inside all of them
    const rooms = M.floors.filter(f => level(f) >= lo && level(f) <= hi).map(f => {
      const g = M.ghosts.find(o => o.id === f.id)
      return f === M.floor ? M.faces.map(o => o.poly) : g ? g.faces : []
    })
    let best = null, least = Infinity
    for (const w of (core.f.walls || []).filter(o => o && o.pts && o.pts.length > 1)) {
      const pts = HO.floorplan.flatten(Object.assign({}, w, { bend: w.bend || [] }))
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], len = dist(a, b) || 1, tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len
        const side = (core.x - a[0]) * -ty + (core.y - a[1]) * tx < 0 ? -0.4 : 0.4
        for (let t = 1.2; t < len - 1.1; t += 0.5) {
          const q = [mix(a[0], b[0], t / len) - ty * side, mix(a[1], b[1], t / len) + tx * side], away = dist(q, [core.x, core.y])
          const cost = away + (away < 3 ? 20 + (3 - away) * 4 : 0) + rooms.filter(polys => !polys.some(poly => inPoly(poly, q))).length * 60
          if (cost < least) { least = cost; best = { q, tx, ty } }
        }
      }
    }
    if (!best) return
    // the runs stand side by side along the wall, as close as the lines of a band (closer when there are many)
    const pitch = Math.min(PITCH, 1.8 / list.length)
    list.forEach((r, i) => { const o = (i - (list.length - 1) / 2) * pitch; r.i = i; r.x = best.q[0] + best.tx * o; r.y = best.q[1] + best.ty * o })
    M.spine = { x: best.q[0], y: best.q[1], lo, hi, runs: list }
  }
  // The nodes of the scene: every placed device, every group (one node for its members) and the hubs – those of
  // other floors too, at their height; their lines leave the floor shown at the spine (`gate`, `way`).
  function buildNodes(st, M) {
    // The room a point stands in. A device at a window or on a wall lies on the outline itself: it counts to the room
    // whose outline is nearest (within 0.8), so that its data line starts inside the home and not around it.
    const faceAt = (x, y) => {
      let best = M.faces.find(f => inPoly(f.poly, [x, y])) || null, least = 0.8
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
      const n = Object.assign({ id, d, x, y, zb, z: zb + h, face: faceAt(x, y) }, extra)
      M.nodes[id] = n; M.list.push(n)
      return n
    }
    const docked = {}
    for (const o of M.opens) {
      const ids = (o.device_id ? [o.device_id] : []).concat(o.extra_ids || [])
      ids.forEach((id, k) => { const t = (k + 1) / (ids.length + 1); docked[id] = [mix(o.a[0], o.b[0], t), mix(o.a[1], o.b[1], t)] })
    }
    for (const id of Object.keys(M.floor.devices || {})) {
      const d = M.rowById[id], q = M.floor.devices[id]
      if (!d || !q) continue
      const p = docked[id] || [q.x, q.y]
      if (d.hub) add(id, d, p[0], p[1], 0, d.core ? 0.9 : 0.6, { hub: true, hubs: [d] })
      else add(id, d, p[0], p[1], 0, HEIGHT[d.kind] || 1.1, {})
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
        const n = add(first.id, first, g.x, g.y + r, zb, first.core ? 0.9 : 0.6, { hub: true, hubs, stack: hubs.length > 1 ? g : null })
        hubs.forEach(d => { M.nodes[d.id] = n })
      }
    }
    groupHubs(M.floor, 0)
    for (const g of M.floor.groups || []) {
      const rows = (g.members || []).map(id => M.rowById[id]).filter(d => d && !d.hub)
      if (!rows.length) continue
      const n = add('group:' + g.id, rows[0], g.x, g.y, 0, 1.3, { group: g, rows })
      rows.forEach(r => { M.memberOf[r.id] = n })
    }
    for (const f of M.floors) {
      if (f === M.floor) continue
      const zb = ((f.level || 0) - (M.floor.level || 0)) * STOREY
      for (const id of Object.keys(f.devices || {})) {
        const d = M.rowById[id], q = f.devices[id]
        if (d && d.hub && q) add(id, d, q.x, q.y, zb, d.core ? 0.9 : 0.6, { hub: true, hubs: [d] })
      }
      groupHubs(f, zb)
    }
    // a hub of another floor is reached through the spine: its lines end there (`gate`) and run upright from there
    const s = M.spine
    for (const n of s ? M.list : []) {
      if (!n.hub || !n.zb) continue
      n.gate = [s.x, s.y]; n.face = faceAt(s.x, s.y)
    }
  }
  /* What a data line must not cut (since 0.41.0): every piece of every wall – also one that stands free in a room –
     except where a door or passage opens it (`M.solid`, segments [ax, ay, bx, by]; HO.floorplan.castSegments, the
     same pieces the light of the floor plan is thrown against). A line may start or end at a wall (the foot of a
     ceiling device, a contact in a window), so a crossing right at one of its ends does not count. */
  function buildSolid(M) {
    const gaps = M.opens.filter(o => (o.type === 'door' || o.type === 'passage') && dist(o.a, o.b) >= 0.2)
    M.solid = HO.floorplan.castSegments(M.rawWalls, gaps.map(o => ({ a: o.a, b: o.b, glass: false }))).solid
    M.blocked = (a, b) => M.solid.some(g => { const x = crossing(a, b, [g[0], g[1]], [g[2], g[3]]); return !!x && dist(x, a) > 0.15 && dist(x, b) > 0.15 })
  }
  /* ---------- The grid of the data lines (since 0.41.0). All lines of the home lie on ONE grid: points every STEP
     cells, at whole multiples of STEP in plan coordinates, joined level, upright and at 45° (directions 0…7: DX/DY).
     Up to 0.40.3 every room laid its lines by its own rules (along the wall of its passage, around corners of the
     room) – lines of neighbouring rooms did not fit together and a slanted wall was cut. */
  const STEP = 0.5
  const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1]
  const DIRS = [5, 6, 7, 4, -1, 0, 3, 2, 1]      // direction by the step in rows and columns: (row + 1) * 3 + column + 1
  const BEND = [0, 0.35, 1, 5]                   // what a turn by 0°, 45°, 90° and 135° costs – a line turns rarely and never back
  const turnOf = (a, b) => ((b - a + 12) % 8) - 4   // the turn from direction a to b in steps of 45° (-4…3)
  // The direction of the step from grid point a to its neighbour b.
  const dirOf = (G, a, b) => DIRS[(Math.floor(b / G.nx) - Math.floor(a / G.nx) + 1) * 3 + b % G.nx - a % G.nx + 1]
  /* The grid of a floor: `pen` = what it costs to step onto a point – on a wall as much as crossing one (WALL), close
     to a wall much, near it a little (a line keeps away from walls and never runs along one), outside the home very
     much (a line stays in the home; a device in the garden still finds its door); `clear` = how far the nearest
     wall is; `cut` = this step crosses a wall;
     `hub` = the hub that stands here (a line of another hub goes around it). `use` and `lane` are filled by the
     routes: which lines share a step, and where each of them lies in that band. A very large plan gets a wider grid. */
  function buildGrid(M) {
    let s = STEP
    const count = () => (Math.ceil((M.box[2] - M.box[0] + 4) / s) + 1) * (Math.ceil((M.box[3] - M.box[1] + 4) / s) + 1)
    while (count() > 30000) s *= 2
    const x0 = Math.floor((M.box[0] - 2) / s), y0 = Math.floor((M.box[1] - 2) / s)
    const nx = Math.ceil((M.box[2] + 2) / s) - x0 + 1, ny = Math.ceil((M.box[3] + 2) / s) - y0 + 1, n = nx * ny
    const G = { s, nx, ny, n, pen: new Float32Array(n), cut: new Uint8Array(n * 8), hub: new Array(n), use: {}, lane: {},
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
      const inside = M.faces.some(f => inPoly(f.poly, p) || dist(wallPoint(f.poly, p), p) < 0.3)
      G.pen[i] = (least < 0.12 ? WALL : least < 0.45 ? 3 : least < 0.95 ? 0.5 : 0) + (inside ? 0 : 30)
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
    for (const h of M.list) if (h.hub) for (const i of G.around([h.x, h.y], 2)) if (dist(G.at(i), [h.x, h.y]) < 0.8) G.hub[i] = h.id
    G.clear = clear
    return G
  }
  /* The cheapest way over the grid from one of the `seeds` ({s: point * 8 + direction, c: cost so far}) to the tree of
     a line (`net`: `far` = way from a point of the tree to its hub, -1 = not in the tree; `par` = the next point
     towards the hub). A way pays its length, every turn (BEND), walls and the outside (`pen`, `cut`) – and less where
     lines already run: half on a step a line of the same hub uses, a little less beside any other line. So lines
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
        const t = net.par[i] < 0 ? 0 : Math.abs(turnOf(d, dirOf(G, i, net.par[i]))), total = c + (t > 3 ? 9 : BEND[t]) + net.far[i] * 0.25
        if (total < best) { best = total; end = s }
        continue
      }
      const col = i % nx, row = (i - col) / nx
      for (let e = 0; e < 8; e++) {
        const t = Math.abs(turnOf(d, e)), x = col + DX[e], y = row + DY[e]
        if (t > 3 || x < 0 || y < 0 || x >= nx || y >= G.ny) continue
        const j = x + y * nx, u = G.use[e < 4 ? i * 4 + e : j * 4 + e - 4], h = G.hub[j]
        const share = !u ? 1 : u.some(o => o.hubId === net.hubId) ? 0.5 : 0.8
        const next = c + (e & 1 ? 1.4142 : 1) * G.s * share + BEND[t] + G.pen[j] + (G.cut[i * 8 + e] ? WALL : 0) + (h && h !== net.hubId && h !== own ? 6 : 0)
        if (next < cost[j * 8 + e]) { cost[j * 8 + e] = next; from[j * 8 + e] = s; push(next, j * 8 + e) }
      }
    }
    if (end < 0) return null
    const nodes = []
    let seed = end
    for (let s = end; s >= 0; s = from[s]) { nodes.unshift(s >> 3); seed = s }
    return { nodes, seed }
  }
  /* Where the line of a device on the floor (or of a hub) may step onto the grid: the points around it in its room,
     each reached along the directions of the grid (`pts`, from the device to the point) without crossing a wall. */
  function floorSeeds(G, M, n) {
    const F = n.foot, seeds = []
    for (const j of G.around(F, 1)) {
      const p = G.at(j)
      if (G.pen[j] >= WALL || (n.face && !inPoly(n.face.poly, p))) continue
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
      if (G.pen[j] >= 3 || (n.face && !inPoly(n.face.poly, p))) continue
      const hit = crossing(p, [p[0] + ux * 3, p[1] + uy * 3], [seg[0], seg[1]], [seg[2], seg[3]])
      if (!hit || M.blocked(p, hit)) continue
      const score = dist(hit, W) + 0.4 * dist(p, hit)
      if (!best || score < best.score) best = { score, j, hit, p }
    }
    return best && { wall: best.hit, seeds: [{ s: best.j * 8 + (into + 4) % 8, c: dist(best.p, best.hit), pts: [best.hit, best.p] }] }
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
    // The grid point the lines of a hub end at: the free one nearest to it.
    const rootOf = hub => {
      if (roots[hub.id] != null) return roots[hub.id]
      const at = hub.gate || [hub.x, hub.y]
      let best = G.near(at), least = Infinity
      for (const j of G.around(at, 1)) { const c = G.pen[j] + dist(G.at(j), at); if (c < least) { least = c; best = j } }
      return (roots[hub.id] = best)
    }
    // The line of one kind of device to a hub (made when first asked for): its tree on the grid and what hangs on it.
    const netOf = (hub, kind) => {
      const key = hub.id + '|' + kind
      if (nets[key]) return nets[key]
      const net = nets[key] = { key, kind, hub, hubId: hub.id, par: new Int32Array(G.n).fill(-1), far: new Float32Array(G.n).fill(-1), lines: [] }
      // to a hub of another floor: the upright piece of this line in the spine, and its foot – where the line ends here
      net.run = hub.gate ? M.spine.runs.find(r => r.on[0] && r.kind !== '~' && M.nodes[r.hub] === hub) || null : null
      net.end = net.run ? [net.run.x, net.run.y] : hub.gate || [hub.x, hub.y]
      net.far[rootOf(hub)] = 0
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
        if (!hub) continue
        if (mine[h]) { M.lineOf[d.id] = mine[h]; continue }
        const L = mine[h] = n.via ? { id: n.id + '@' + h, d, x: n.x, y: n.y, z: n.z, zb: n.zb, face: n.face, of: n } : n
        M.lineOf[d.id] = L
        L.hubId = hub.id                 // the node its line ends at (one for all hubs of a group)
        L.via = h                        // the hub itself
        L.ceil = !!CEILING[d.kind] && !!L.face
        M.lines.push(L)
        netOf(hub, d.kind || 'device').lines.push(L)
      }
    }
    // the line from every hub on to ComfyOS takes part like a kind of its own
    // (the line of a hub of another floor comes in at the foot of its piece of the spine)
    const runIn = hub => M.spine && hub.zb ? M.spine.runs.find(r => r.kind === '~' && !r.to && r.on[Math.round(hub.zb / STOREY)]) || null : null
    const trunks = core ? M.list.filter(n => n.hub && n !== core).map(hub => {
      const run = runIn(hub)
      return { id: 'trunk:' + hub.id, hub, run, x: run ? run.x : hub.x, y: run ? run.y : hub.y, z: run ? ZF : hub.z, face: hub.face, own: hub.id }
    }) : []
    trunks.forEach(t => netOf(core, '~').lines.push(t))
    // the run of a hub of this floor – what the devices of the other floors reach it by – goes on from its foot to
    // the hub as ONE line of its own ('^')
    const feeds = (M.spine ? M.spine.runs : []).filter(r => !r.to && r.kind !== '~' && M.nodes[r.hub] && !M.nodes[r.hub].zb)
      .map(r => ({ id: 'feed:' + r.key, hub: M.nodes[r.hub], x: r.x, y: r.y, z: ZF, face: null }))
    feeds.forEach(f => netOf(f.hub, '^').lines.push(f))
    // lay the trees: the lines to ComfyOS first, then hub by hub and kind by kind; in each the nearest device first
    const order = Object.keys(nets).sort((a, b) => (nets[a].kind === '~' ? 0 : 1) - (nets[b].kind === '~' ? 0 : 1) || (a < b ? -1 : 1)).map(k => nets[k])
    order.forEach((net, i) => {
      net.i = i
      const at = net.hub.gate || [net.hub.x, net.hub.y]
      net.lines.sort((a, b) => dist([a.x, a.y], at) - dist([b.x, b.y], at))
      for (const n of net.lines) {
        const down = n.ceil ? wallSeeds(G, M, n) : null
        n.wall = down ? down.wall : null
        n.foot = n.wall || [n.x, n.y]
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
    // Is a wall close to this step (a door)? There the band draws together so that it fits.
    const narrow = key => { const a = Math.floor(key / 4); return Math.min(G.clear[a], G.clear[a + DX[key % 4] + DY[key % 4] * G.nx]) < 0.6 }
    /* The place of every line in its band is fixed along a whole straight run (steps in one line, one after the
       other; a door is a run of its own): every line that uses the run anywhere has one track in it – ordered by where
       it lies in the bands of its steps on average – and keeps it from end to end. So a line that joins or leaves
       moves nobody else aside (the first build of 0.41.0 packed every step anew: a band wobbled wherever it grew). */
    const done = {}
    for (const first of Object.keys(band)) {
      if (done[first]) continue
      const d = first % 4, step = (DX[d] + DY[d] * G.nx) * 4, tight = narrow(first), run = [], sum = {}, count = {}, at = {}
      let k = +first, room = 9
      while (band[k - step] && narrow(k - step) === tight) k -= step
      for (; band[k] && narrow(k) === tight; k += step) { run.push(k); done[k] = true }
      for (const key of run) {
        const a = Math.floor(key / 4), all = band[key]
        room = Math.min(room, G.clear[a], G.clear[a + step / 4])
        all.forEach((x, n) => { sum[x.i] = (sum[x.i] || 0) + (all.length > 1 ? n / (all.length - 1) : 0.5); count[x.i] = (count[x.i] || 0) + 1 })
      }
      const ids = Object.keys(sum).map(Number).sort((x, y) => sum[x] / count[x] - sum[y] / count[y] || x - y)
      const half = (ids.length - 1) / 2 * PITCH, pitch = half > room - 0.12 ? PITCH * Math.max(0.15, (room - 0.12) / half) : PITCH
      ids.forEach((id, n) => { at[id] = (n - (ids.length - 1) / 2) * pitch })
      for (const key of run) { const lane = G.lane[key] = {}; band[key].forEach(x => { lane[x.i] = at[x.i] }) }
    }
    // Lay the path of one device: from its foot onto the grid, along its tree in its place of every band, to the rim
    // of its hub. The path of a ceiling device comes down its wall and turns onto the floor in a curve.
    const lay = (net, n) => {
      const hub = net.hub, end = net.end, segs = []
      for (let i = 1; i < n.lead.length; i++) if (dist(n.lead[i - 1], n.lead[i]) > 0.01) segs.push({ a: n.lead[i - 1], b: n.lead[i], o: 0, d: -1 })
      for (let a = n.start; a >= 0 && net.par[a] >= 0; a = net.par[a]) {
        const b = net.par[a], d = dirOf(G, a, b), lam = G.lane[d < 4 ? a * 4 + d : b * 4 + d - 4][net.i], o = d < 4 ? lam : -lam
        const last = segs[segs.length - 1]
        if (last && last.d === d && Math.abs(last.o - o) < 1e-6) last.b = G.at(b)
        else segs.push({ a: G.at(a), b: G.at(b), o, d })
      }
      let flat = roundPath((segs.length ? lanePath(segs) : [n.foot]).concat([end]), TURN)
      const rim = hub.gate ? -1 : flat.findIndex((q, i) => i > 0 && dist(q, end) < RIM)
      if (rim > 0) {
        const out = flat[rim - 1], inn = flat[rim], t = clamp((dist(out, end) - RIM) / (dist(out, end) - dist(inn, end) || 1), 0, 1)
        flat = flat.slice(0, rim).concat([[mix(out[0], inn[0], t), mix(out[1], inn[1], t)]])
      }
      n.climb = null
      if (n.wall && flat.length > 2) {
        const top = doglegs([n.x, n.y], n.wall)[0].map(q => [q[0], q[1], H])
        n.climb = roundPath([[n.x, n.y, n.z]].concat(top, [[n.wall[0], n.wall[1], ZF], [flat[1][0], flat[1][1], ZF]]), 0.4)
        flat = flat.slice(1)
      }
      n.flat = flat
      n.path = measured((n.climb || [[n.x, n.y, n.z], [n.x, n.y, ZF]]).concat(lift(flat, ZF).slice(1), hub.gate ? [[end[0], end[1], hub.zb + ZF], [hub.x, hub.y, hub.z]] : [[hub.x, hub.y, hub.z]]))
      if (n.run === undefined) n.run = net.run     // (the line of a hub to ComfyOS knows its own piece already)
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
    // the line of a hub to ComfyOS: from the hub – down or up its piece of the spine if it stands on another floor –
    // along the floor, and on through the spine if ComfyOS stands on another floor
    const home = core && nets[core.id + '|~']
    for (const t of trunks) {
      const head = t.run ? [[t.hub.x, t.hub.y, t.hub.z], [t.x, t.y, t.hub.zb + ZF], [t.x, t.y, ZF]] : [[t.x, t.y, t.z]]
      const tail = core.gate ? [[home.end[0], home.end[1], core.zb + ZF], [core.x, core.y, core.z]] : [[core.x, core.y, core.z]]
      M.back[t.hub.id] = { flat: t.flat, run: t.run || home.run, path: measured(head.concat(lift(t.flat, ZF), tail)) }
    }
  }
  // Build the model of the scene for the floor shown.
  function build(st) {
    const floors = HO.floorplan.floorsOf(st.plan)
    const floor = floors.find(f => f.id === st.floorId) || floors.find(f => !f.level) || floors[0]
    const M = { floors, floor, hubRows: HO.hubs.rows(), rowById: {}, walls: [], faces: [], ghosts: [], opens: [], nodes: {}, list: [],
      memberOf: {}, lineOf: {}, pieces: [], lines: [], idle: [], back: {}, sun: sunHours(st.geo), sunKey: sunKey(st) }
    st.devices.concat(M.hubRows).forEach(d => { M.rowById[d.id] = d })
    buildShell(st, M)
    buildSolid(M)
    buildSpine(st, M)
    buildNodes(st, M)
    buildRoutes(st, M)
    return M
  }
  // What decides whether the model must be built anew: the plan itself, the floor, which devices and hubs there are.
  const modelKey = st => [st.floorId, st.devices.map(d => d.id + '/' + HO.hubs.owner(d)).join(','), HO.hubs.rows().map(h => h.id).join(',')].join('|')
  // What decides whether sunrise and sunset must be worked out anew: the day and the place.
  const sunKey = st => new Date().toDateString() + '|' + st.geo

  /* ---------- Mount the scene into an element. opts: plan, devices, rooms, weather (fx of the weather), geo, marks (what stands at its time on the ring), pad
     (function: pixels the controls of the frame cover), floor (id of the floor shown first), facts (the satellites) and
     callbacks (onFloor, onDevice, onGroup, onFact). Returns the controller: update(data), signal(liveMessage), fit(), destroy(). */
  function mount(el, opts) {
    const st = { plan: opts.plan || {}, devices: opts.devices || [], rooms: opts.rooms || [], weather: opts.weather || null, geo: opts.geo || null,
      facts: opts.facts || [], marks: opts.marks || [], flows: [], floorId: opts.floor || '', sel: null, planRef: null, planSig: '', key: '' }
    el.innerHTML = `<canvas class="sp-canvas" aria-hidden="true"></canvas><div class="sp-labels"></div><div class="sp-sats"></div><div class="sp-tags" aria-hidden="true"></div>
      <div class="sp-inst sp-inst-l" aria-live="off"></div><div class="sp-inst sp-inst-r" aria-live="off"></div>
      <div class="sp-floors"></div><div class="sp-read hidden" role="region" aria-label="Auswahl" aria-live="polite"></div>
      <p class="sp-hint hidden"></p>`
    const canvas = el.querySelector('canvas'), ctx = canvas.getContext('2d'), labels = el.querySelector('.sp-labels')
    const instL = el.querySelector('.sp-inst-l'), instR = el.querySelector('.sp-inst-r'), read = el.querySelector('.sp-read')
    const floorsBox = el.querySelector('.sp-floors'), hint = el.querySelector('.sp-hint'), sats = el.querySelector('.sp-sats'), tags = el.querySelector('.sp-tags')
    const low = !!(HO.perf && HO.perf.low), phone = () => el.clientWidth < 700
    // the view the scene opens with: from the front left on a wide screen; on a phone a wide home turns its long
    // side into the depth, so that it fills the upright screen
    const home = () => ({ yaw: !phone() ? -0.5 : M && M.wide ? -Math.PI / 2 + 0.4 : -0.32, el: phone() ? 0.95 : 0.74, zoom: 1, tx: 0, ty: 0 })
    let M = null, W = 0, Ht = 0, dpr = 1, raf = 0, alive = true, dirty = true, last = 0, lastDraw = 0, touched = -1e9, drift = 0, driftT = 0
    let cam = home(), goal = home(), shift = 0, view = { cx: 0, cy: 0, s: 1 }, camSig = '', fitS = 1, farS = 1
    let boom = 0, boomGoal = 0, lift = 0, floorPick = 0, wheelAt = 0   // the floors pulled apart (0…1), the height the eye follows, the floor pointed at
    let subs = {}   // the models of the other floors, built when the floors are first pulled apart
    let fresh = 1   // a floor was just opened (0 → 1): its walls and devices grow up from the floor, light and lines fade in
    let spin = 0, satHold = false, satLast = 0   // the satellites: how far they have circled, a pointer or the keyboard is on them
    const satAt = {}                             // where each satellite stands on the canvas right now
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
    // Trace a path of points in space onto the canvas (the caller strokes or fills it).
    function trace(pts, z, close) {
      ctx.beginPath()
      for (let i = 0; i < pts.length; i++) {
        const p = P(pts[i][0], pts[i][1], z == null ? pts[i][2] : z)
        if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1])
      }
      if (close) ctx.closePath()
    }
    const line = (pts, z, color, width) => { trace(pts, z); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke() }
    // A circle lying flat at the height z.
    function disc(x, y, z, r) {
      const pts = []
      for (let i = 0; i <= 28; i++) pts.push([x + Math.cos(i / 28 * TAU) * r, y + Math.sin(i / 28 * TAU) * r])
      trace(pts, z, true)
    }
    // Size the canvas to its element and work out where the middle of the scene lies between the controls.
    function resize() {
      W = el.clientWidth; Ht = el.clientHeight
      // Fine lines need the pixels of the screen: the economical tier saves frames, not sharpness (a phone has three).
      dpr = Math.min(window.devicePixelRatio || 1, low ? 2 : 3)
      canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(Ht * dpr))
      family = getComputedStyle(document.body).fontFamily || 'sans-serif'
      fit()
      dirty = true
    }
    // The scale at which the home, seen from the opening view, fills the room between the controls.
    function fit() {
      if (!M || !W) return
      const pad = typeof opts.pad === 'function' ? opts.pad() : { top: 60, right: 12, bottom: 84, left: 12 }, h = home()
      const cy = Math.cos(h.yaw), sy = Math.sin(h.yaw), ce = Math.cos(h.el), se = Math.sin(h.el)
      let ax = 1e9, bx = -1e9, ay = 1e9, by = -1e9
      for (const x of [M.box[0], M.box[2]]) for (const y of [M.box[1], M.box[3]]) for (const z of [0, H]) {
        const X = x - M.cx, Y = y - M.cy, rx = X * cy - Y * sy, v = (X * sy + Y * cy) * se - z * ce
        ax = Math.min(ax, rx); bx = Math.max(bx, rx); ay = Math.min(ay, v); by = Math.max(by, v)
      }
      fitS = Math.min((W - pad.left - pad.right) / (bx - ax), (Ht - pad.top - pad.bottom) / (by - ay)) * (phone() ? 0.9 : 0.74)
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
      const pad = typeof opts.pad === 'function' ? opts.pad() : { top: 60, right: 12, bottom: 84, left: 12 }
      const vw = Math.max(40, W - pad.left - pad.right), vh = Math.max(40, Ht - pad.top - pad.bottom)
      view.cx = pad.left + vw / 2 - shift; view.cy = pad.top + vh * mix(0.56, 0.48, boom)
      view.s = mix(fitS * cam.zoom, farS, boom)
      const tilt = mix(cam.el, FLAT, boom)
      cyaw = Math.cos(cam.yaw); syaw = Math.sin(cam.yaw); cel = Math.cos(tilt); sel = Math.sin(tilt)
    }

    /* ----- hubs: one node may stand for all hubs of a group */
    const hubUp = n => n.hubs.some(h => h.online)
    const hubName = n => n.stack ? n.stack.name || n.hubs.length + ' Hubs' : n.d.name

    /* ----- state of the selection */
    const selNode = () => st.sel && st.sel.type !== 'room' && M ? M.nodes[st.sel.id] || null : null
    const selFace = () => st.sel && st.sel.type === 'room' && M ? M.faces.find(f => f.key === st.sel.id) || null : null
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
      st.sel = sel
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
       temperature (kind 'heat': {from, label}); and every event that flew to the ring (drawComets) leaves an ember at
       its time that fades within three hours. */
    function drawMarks(r, hour) {
      const at = (h, d) => { const a = hourAngle(h); return P(M.cx + Math.cos(a) * (r + d), M.cy + Math.sin(a) * (r + d), 0) }
      const write = (h, text, tone, alpha) => { const p = at(h, 1.5); ctx.fillStyle = ink(tone, alpha * (1 - boom)); ctx.fillText(text, p[0], p[1]) }   // (apart, the floors carry names there)
      const clock = h => { const m = Math.round(h * 60); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2) }
      if (M.sun) { write(M.sun.rise, clock(M.sun.rise), 'muted', 0.75); write(M.sun.set, clock(M.sun.set), 'muted', 0.75) }
      const next = st.marks.filter(m => m.kind === 'heat' && m.from > hour)[0]
      for (const m of st.marks) {
        if (m.kind === 'warn') {
          line(ringArc(m.from, m.to, r + 0.5), 0, ink('warn', 0.85), 2.5)
          write((m.from + m.to) / 2, m.label.toUpperCase(), 'warn', 1)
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
    // Wind as short streaks that drift across the scene in its direction – more of them the harder it blows.
    function drawWind(now) {
      const w = st.weather, speed = w && +w.wind_kmh
      if (REDUCED || low || !speed || speed < 4) return
      const deg = (+w.wind_dir || 0) + 180 + (+st.plan.north || 0), a = deg * Math.PI / 180, vx = Math.sin(a), vy = -Math.cos(a)
      const n = clamp(Math.round(speed / 3), 2, 14), r = M.ring
      for (let i = 0; i < n; i++) {
        const seed = i * 97.31, f = ((now / 1000 * (0.05 + speed / 900) + seed) % 1), across = ((seed * 7.7) % 2 - 1) * r * 0.9
        const s = (f * 2 - 1) * r, z = 0.4 + (seed % 5), x = M.cx + vx * s - vy * across, y = M.cy + vy * s + vx * across, len = 1 + speed / 18
        line([[x, y, z], [x + vx * len, y + vy * len, z]], null, ink('text', 0.2 * Math.sin(f * Math.PI)), 1)
      }
    }

    /* ----- drawing: rooms, light, walls */
    const roomRow = key => st.rooms.find(r => r.room_id === key) || null
    // The floors of the rooms: tinted by their temperature; a chosen room stands out, the others step back.
    function drawFloors() {
      const chosen = selFace()
      for (const f of M.faces) {
        const row = f.key && roomRow(f.key), t = row && row.temperature
        trace(f.poly, 0, true)
        if (f === chosen) { ctx.fillStyle = ink('accent-text', 0.16); ctx.fill(); ctx.strokeStyle = ink('accent-text', 0.9); ctx.lineWidth = 1.5; ctx.stroke() }
        else { ctx.fillStyle = t != null ? rgba(HO.tempRGB(t), chosen ? 0.05 : 0.11) : ink('text', 0.03); ctx.fill() }
      }
    }
    // Is this lamp shown as on? Since 0.40.3 its light follows the signal: a lamp that was switched keeps its look
    // until the dot of the command has arrived at it (`arrive`, set by `signal`) – the light goes on and off with the
    // arrival, not before. A change without a command (the lamp reports by itself) shows after a moment. Returns the
    // row to draw (the last one that was on while the light still waits to go out), or null.
    function lampOn(d) {
      const real = d.kind === 'light' && !!d.on && d.online, now = performance.now(), id = d.id
      if (real) lastLit[id] = d
      if (shownLit[id] === undefined || REDUCED) shownLit[id] = real
      if (real === shownLit[id]) hold[id] = 0
      else {
        if (!hold[id]) hold[id] = Math.max(now + 250, arrive[id] || 0)
        if (now >= hold[id]) { shownLit[id] = real; hold[id] = 0 }
      }
      return shownLit[id] ? (real ? d : lastLit[id] || d) : null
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
    // The fade of a light around (x, y) in the colour c, in plan units: seen from a plane `dz` below the lamp.
    function glowGrad(x, y, dz, c) {
      const far = LC.REACH + LC.SEED, g = ctx.createRadialGradient(x, y, 0, x, y, far)
      for (let k = 0; k <= 12; k++) { const t = k * k / 144; g.addColorStop(t, rgba(c, fall(Math.max(0, Math.hypot(t * far, dz) - LC.SEED)))) }
      return g
    }
    // Lay the plan at the height z under the canvas, as it stands around (x, y): what is filled next is given in plan
    // units (the fade of a light) – the outline before it keeps the true perspective. `flatView` takes it away again.
    function plane(x, y, z) {
      const o = P(x, y, z), a = P(x + 1, y, z), b = P(x, y + 1, z), ax = a[0] - o[0], ay = a[1] - o[1], bx = b[0] - o[0], by = b[1] - o[1]
      ctx.setTransform(dpr * ax, dpr * ay, dpr * bx, dpr * by, dpr * (o[0] - ax * x - bx * y), dpr * (o[1] - ay * x - by * y))
    }
    const flatView = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // Fill an area at the height z with the fade of a light.
    function shed(poly, z, x, y, grad, alpha) {
      if (!poly || poly.length < 3 || alpha < 0.004) return
      trace(poly, z, true)
      plane(x, y, z)
      ctx.globalAlpha = Math.min(alpha, 0.8) * fresh; ctx.fillStyle = grad; ctx.fill()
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
    /* What the lamp of a node lights (kept until the lamp moves or a wall or door changes): `polys` = what its points
       see (the middle and a ring of four around it – each adds its share, so a shadow gets a soft edge), `through` =
       what it sees through the windows, `upper` = what it sees above the doors, `walls` = the pieces of wall it sees
       with the share of the light that arrives there. */
    function lightGeo(m, n) {
      const key = M.cast.rev + '|' + n.x + '|' + n.y
      if (m.geoKey === key) return m.geo
      const far = LC.REACH + LC.SEED, x = n.x, y = n.y
      const close = s => Math.max(s[0], s[2]) >= x - far && Math.min(s[0], s[2]) <= x + far && Math.max(s[1], s[3]) >= y - far && Math.min(s[1], s[3]) <= y + far
      const all = M.cast.all.filter(close), glass = M.cast.glass.filter(close)
      const ring = low ? [[x, y]] : [[x, y], [x + 0.16, y + 0.16], [x - 0.16, y + 0.16], [x - 0.16, y - 0.16], [x + 0.16, y - 0.16]]
      const walls = []
      for (const w of low ? [] : M.pieces) {
        const d = Math.hypot(w.m[0] - x, w.m[1] - y), f = d > 0.1 && d < far ? fall(Math.max(0, d - LC.SEED)) : 0
        if (f > 0.04 && !LC.barred(x, y, w.m[0] + (x - w.m[0]) * 0.08 / d, w.m[1] + (y - w.m[1]) * 0.08 / d, all)) walls.push({ w, f })
      }
      m.geoKey = key
      return (m.geo = { walls, polys: ring.filter((p, i) => !i || !LC.barred(x, y, p[0], p[1], all)).map(p => LC.visible(p[0], p[1], all, far)),
        through: !low && glass.length ? LC.visible(x, y, M.cast.solid.filter(close), far) : null,
        upper: low ? null : LC.visible(x, y, M.cast.shut.filter(close), far) })
    }
    // The fade of the light of a lamp in its colour number `i`, seen from the layer `layer` (0 = the floor) – made
    // anew only when the colour changed. Several colours lie side by side across the lamp, as in the floor plan.
    function gradOf(m, i, layer, c, count) {
      const slot = layer * 3 + i, key = c.map(v => Math.round(v / 4)).join(), n = m.n, off = count > 1 ? (i / (count - 1) - 0.5) * 1.2 : 0
      const at = m.grads[slot]
      if (at && at.key === key) return at.g
      return (m.grads[slot] = { key, g: glowGrad(n.x + 0.985 * off, n.y + 0.174 * off, layer ? n.z * (1 - layer / 4) : 0, c) }).g
    }
    // How bright a lamp shines (as in the floor plan) and the light effect that runs on it.
    const levelOf = d => clamp(0.3 + 0.7 * (d.brightness == null ? 100 : clamp(+d.brightness || 0, 1, 100)) / 100, 0.3, 1)
    const effectOf = d => { const e = d.light && d.light.effect; return e && e !== 'no_effect' ? String(e) : null }
    // At most three of the colours of a lamp: the first, the middle one and the last.
    const three = cols => cols.length <= 3 ? cols : [cols[0], cols[cols.length >> 1], cols[cols.length - 1]]
    /* Which lamps shine in this frame and how (`shining`): colours and brightness ease towards what the lamp shines
       now, a lamp switched off fades out; a running effect flickers (candle, fire), twinkles (sparkle, glisten) or
       breathes, a gradient strip plays it over its length (HO.effectColors). A group shines once, in the colours of
       its lamps that are on. Lamps are a little less striking by day. */
    function feedLights(now) {
      const dt = lightAt ? Math.min(100, now - lightAt) : 16, ease = REDUCED ? 1 : 1 - Math.exp(-dt / 1000 / LC.EASE), t = now / 1000, live = {}
      const date = new Date(), hour = date.getHours() + date.getMinutes() / 60, day = M.sun && hour > M.sun.rise && hour < M.sun.set ? 1 : 0
      lightAt = now
      for (const n of M.list) {
        if (n.zb || n.hub) continue
        const rows = (n.group ? n.rows : [n.d]).map(lampOn).filter(Boolean)
        const want = [].concat.apply([], rows.map(d => HO.lightColors(d))).slice(0, 8)
        if (!want.length) continue
        const m = glows[n.id] || (glows[n.id] = { cols: want.map(c => c.slice()), level: REDUCED ? 1 : 0, ph: (n.x * 7.3 + n.y * 3.1) % TAU, grads: [] })
        if (m.cols.length !== want.length) { const old = m.cols; m.cols = want.map((c, i) => old[Math.floor(i * old.length / want.length)].slice()) }
        m.cols.forEach((c, i) => { for (let k = 0; k < 3; k++) c[k] += (want[i][k] - c[k]) * ease })
        m.level += (Math.max.apply(null, rows.map(levelOf)) - m.level) * ease
        m.fx = rows.map(effectOf).filter(Boolean)[0] || null
        m.strip = m.fx && rows.length === 1 && rows[0].light && rows[0].light.caps && rows[0].light.caps.gradient > 1
        m.n = n; live[n.id] = true
      }
      shining = []
      for (const id of Object.keys(glows)) {
        const m = glows[id], p = m.ph, fx = REDUCED ? null : m.fx
        if (!live[id]) { m.level -= m.level * ease; if (m.level < 0.01 || M.nodes[m.n.id] !== m.n) { delete glows[id]; continue } }
        const beat = !fx || m.strip ? 1 : fx === 'candle' || fx === 'fire' ? 0.82 + 0.1 * Math.sin(t * 7.3 + p) * Math.sin(t * 2.9 + 2 * p) + 0.08 * Math.sin(t * 13.1 + 3 * p) * Math.sin(t * 0.7 + p)
          : fx === 'sparkle' || fx === 'glisten' ? 0.9 + 0.1 * Math.pow(Math.abs(Math.sin(t * 1.3 + p)), 12) : 0.92 + 0.08 * Math.sin(t * 0.8 + p)
        m.now = m.level * beat * (1 - LC.DAY * day)
        m.draw = three(fx && m.strip && HO.effectColors ? HO.effectColors(fx, m.cols[0], 5, Math.floor(t * 8) / 8, p) : m.cols)
        shining.push(m)
      }
    }
    // The light of all lamps on the floors of the rooms; what passes a window lies outside as a faint glow.
    function drawLights(now) {
      if (!LC || !M.cast) return
      feedLights(now)
      if (!shining.length) return
      ctx.save(); ctx.beginPath()
      for (const f of M.faces) f.poly.forEach((q, i) => { const p = P(q[0], q[1], 0); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]) })
      ctx.clip()
      for (const m of shining) {
        const n = m.n, geo = lightGeo(m, n), k = m.draw.length, a = LC.LIGHT * m.now, amb = n.face ? LC.AMBIENT : 0
        for (let i = 0; n.face && i < k; i++) shed(n.face.poly, 0, n.x, n.y, gradOf(m, i, 0, m.draw[i], k), a * amb / k)
        geo.polys.forEach((poly, j) => shed(poly, 0, n.x, n.y, gradOf(m, j % k, 0, m.draw[j % k], k), a * (1 - amb) / geo.polys.length))
      }
      ctx.restore()
      for (const m of shining) {
        const geo = lightGeo(m, m.n)
        if (geo.through) shed(geo.through, 0, m.n.x, m.n.y, gradOf(m, 0, 0, m.draw[0], m.draw.length), LC.LIGHT * m.now * LC.GLASS * LC.OUT * 0.5)
      }
    }
    // The light in the room (not on economical devices): the walls a lamp sees take its colour, brightest at the
    // floor; three faint layers between floor and lamp fill the air; the lamp itself gets a small halo.
    function drawGlow() {
      if (low || !LC || !M.cast) return
      for (const m of shining) {
        const n = m.n, geo = lightGeo(m, n), c = m.draw[0], a = LC.LIGHT * m.now
        for (const q of geo.walls) {
          const w = q.w, foot = P(w.m[0], w.m[1], 0), top = P(w.m[0], w.m[1], H), g = ctx.createLinearGradient(foot[0], foot[1], top[0], top[1])
          g.addColorStop(0, rgba(c, 0.6 * a * q.f)); g.addColorStop(1, rgba(c, 0))
          trace([[w.a[0], w.a[1], 0], [w.b[0], w.b[1], 0], [w.b[0], w.b[1], H], [w.a[0], w.a[1], H]], null, true)
          ctx.fillStyle = g; ctx.fill()
        }
        for (let layer = 1; layer <= 3; layer++) {
          const z = n.z * layer / 4
          shed(z < 2.05 ? geo.polys[0] : geo.upper, z, n.x, n.y, gradOf(m, 0, layer, c, 1), a * 0.14)
        }
        const p = P(n.x, n.y, n.z), g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 22)
        g.addColorStop(0, rgba(c, Math.min(0.6, LC.HALO * 2.4 * m.now))); g.addColorStop(1, rgba(c, 0))
        ctx.beginPath(); ctx.arc(p[0], p[1], 22, 0, TAU); ctx.fillStyle = g; ctx.fill()
      }
    }
    // The walls as standing outlines that fade towards the top (since 0.41.0; before, a faint line closed them at
    // the ceiling): the foot line bright, the face and the post at every corner run out upwards. Economical devices
    // get them without the fade – lower and plain.
    function drawWalls() {
      const a = st.sel ? 0.75 : 1
      for (const w of M.walls) {
        for (let i = 0; i < w.pts.length - 1; i++) {
          const p = w.pts[i], q = w.pts[i + 1], top = low ? H * 0.7 : H
          trace([[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], top], [p[0], p[1], top]], null, true)
          if (low) ctx.fillStyle = ink('text', 0.028)
          else {
            const f = P((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0), t = P((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, H), g = ctx.createLinearGradient(f[0], f[1], t[0], t[1])
            g.addColorStop(0, ink('text', 0.085)); g.addColorStop(1, ink('text', 0)); ctx.fillStyle = g
          }
          ctx.fill()
        }
        line(w.pts, 0, ink('text', 0.55 * a), 1.5)
        for (const p of w.posts) {
          if (low) { line([[p[0], p[1], 0], [p[0], p[1], H * 0.7]], null, ink('text', 0.14 * a), 1); continue }
          const f = P(p[0], p[1], 0), t = P(p[0], p[1], H), g = ctx.createLinearGradient(f[0], f[1], t[0], t[1])
          g.addColorStop(0, ink('text', 0.4 * a)); g.addColorStop(1, ink('text', 0))
          line([[p[0], p[1], 0], [p[0], p[1], H]], null, g, 1)
        }
      }
    }
    // Windows, doors and radiators in the walls: an open window or door shows in the colour of attention, a radiator
    // that heats lets warmth rise.
    function drawOpenings(now) {
      for (const o of M.opens) {
        const ids = (o.device_id ? [o.device_id] : []).concat(o.extra_ids || []), rows = ids.map(id => M.rowById[id]).filter(Boolean)
        const a = o.a, b = o.b
        if (o.type === 'window' || o.type === 'door') {
          const open = rows.some(d => d.open && d.online), z0 = o.type === 'door' ? 0 : 0.9, z1 = o.type === 'door' ? 2.1 : 2.2
          const blink = open && !REDUCED ? 0.55 + 0.35 * Math.sin(now / 420) : 0.8
          trace([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], null, true)
          ctx.fillStyle = ink(open ? 'warn' : 'accent-text', open ? 0.16 : 0.04); ctx.fill()
          ctx.strokeStyle = ink(open ? 'warn' : 'accent-text', open ? blink : 0.3); ctx.lineWidth = open ? 1.5 : 1; ctx.stroke()
        } else if (o.type === 'radiator') {
          const heats = rows.some(d => d.online && HO.devClass(d).indexOf('heat') >= 0)
          trace([[a[0], a[1], 0.15], [b[0], b[1], 0.15], [b[0], b[1], 0.85], [a[0], a[1], 0.85]], null, true)
          ctx.strokeStyle = ink(heats ? 'valve' : 'text', heats ? 0.85 : 0.3); ctx.lineWidth = 1; ctx.stroke()
          if (!heats || REDUCED) continue
          for (let k = 0; k < (low ? 3 : 6); k++) {
            const f = (now / 2600 + k * 0.37) % 1, t = (k * 0.61 + 0.2) % 1, p = P(mix(a[0], b[0], t), mix(a[1], b[1], t), 0.9 + f * 1.6)
            ctx.beginPath(); ctx.arc(p[0], p[1], 1.6, 0, TAU); ctx.fillStyle = ink('valve', 0.8 * (1 - f)); ctx.fill()
          }
        }
      }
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
       on the floor shown (`subOf`). Lines that change the floor meet at the spine (`drawSpine`). The floor pointed at stands out, and every floor carries its name. `side`: -1 draws the floors
       below (before the floor shown), 1 the ones above (after it). */
    // The model of another floor, built when it is first needed (kept until the scene is built anew).
    const subOf = f => subs[f.id] || (subs[f.id] = build(Object.assign({}, st, { floorId: f.id })))
    // The colour of the light a node gives right now (a lamp or a group with a lamp that is on), or null.
    function litOf(n) {
      const rows = (n.group ? n.rows : [n.d]).map(r => M.rowById[r.id] || r)
      const lamp = rows.map(r => r.kind === 'light' ? lampOn(r) : null).find(Boolean)
      return lamp ? HO.lightColors(lamp)[0] : null
    }
    // The spine (buildSpine): the lines that change the floor run upright through the house, each as its own stroke
    // like on the floor – quiet at rest, bright while a signal travels on it or its device is chosen. At rest a run
    // shows one storey up and down from the floor shown; pulled apart, all of it.
    function drawSpine(now) {
      const sp = M.spine, lit = {}, rest = st.sel ? 0.14 : 0.28
      if (!sp) return
      for (const n of M.lines) if (n.run) lit[n.run.i] = Math.max(lit[n.run.i] || 0, hot(n) ? 1 : live(n, now))
      for (const id of Object.keys(M.back)) if (M.back[id].run) lit[M.back[id].run.i] = Math.max(lit[M.back[id].run.i] || 0, live(M.back[id], now))
      for (const r of sp.runs) {
        const on = lit[r.i] || 0, near = [Math.max(r.lo, -1), Math.min(r.hi, 1)]
        const piece = (a, b, alpha) => line([[r.x, r.y, a * STOREY + ZF], [r.x, r.y, b * STOREY + ZF]], null, ink('accent-text', mix(rest, 0.95, on) * alpha), on ? 1.5 : 1)
        if (near[1] > near[0]) piece(near[0], near[1], 1)
        if (boom < 0.02) continue
        if (r.lo < near[0]) piece(r.lo, Math.max(near[0], r.lo), boom)
        if (r.hi > near[1]) piece(Math.min(near[1], r.hi), r.hi, boom)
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
          if (!c) continue
          const p = P(n.x, n.y, z + ZF), r = 3.4 * p[2], glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
          glow.addColorStop(0, rgba(c, 0.42 * a)); glow.addColorStop(1, rgba(c, 0))
          ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(1, sel); ctx.fillStyle = glow; ctx.fillRect(-r, -r, 2 * r, 2 * r); ctx.restore()
        }
        ctx.restore()
        for (const pts of g.lines) for (let i = 1; i < pts.length; i++) {
          trace([[pts[i - 1][0], pts[i - 1][1], z], [pts[i][0], pts[i][1], z], [pts[i][0], pts[i][1], z + h], [pts[i - 1][0], pts[i - 1][1], z + h]], null, true)
          ctx.fillStyle = ink(tone, (hot ? 0.1 : 0.06) * a); ctx.fill()
        }
        if (!hot) ctx.setLineDash([4, 4])
        for (const pts of g.lines) line(pts, z + h, ink(tone, (hot ? 0.6 : 0.34) * a), 1)
        ctx.setLineDash([])
      }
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
        line([[n.x, n.y, z], [n.x, n.y, z + n.z]], null, ink('text', 0.16 * a), 1)
        ctx.beginPath(); ctx.arc(p[0], p[1], c ? 3.5 : 2.5, 0, TAU)
        ctx.fillStyle = c ? rgba(c, a) : !d.online ? ink('muted', 0.6 * a) : active(d) ? ink('ok', a) : ink('accent-text', 0.75 * a); ctx.fill()
      }
      drawNames(S, z, hot)
    }
    // Draw the other floors of one side (see above).
    function drawGhosts(side) {
      const chosen = boomGoal ? M.floors[floorPick] : null, apart = boom > 0.02
      for (const g of M.ghosts) {
        if ((g.z > 0 ? 1 : -1) !== side) continue
        const hot = !!chosen && chosen.id === g.id, tone = hot ? 'accent-text' : 'text', f = M.floors.find(o => o.id === g.id)
        if (apart && f) drawStorey(g, subOf(f), hot)
        // a floor that is not pointed at is drawn in dashes – the one shown and the one pointed at in full lines
        if (!hot) ctx.setLineDash([4, 4])
        for (const pts of g.lines) line(pts, g.z, ink(tone, mix(0.16, hot ? 0.85 : 0.4, boom)), hot ? 1.5 : 1)
        ctx.setLineDash([])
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
      if (!M || M.floors.length < 2 || !!boomGoal === !!on) return
      boomGoal = on ? 1 : 0
      if (on) { floorPick = Math.max(0, M.floors.indexOf(M.floor)); if (st.sel) select(null); M.floors.forEach(f => { if (f !== M.floor) subOf(f) }) }
      el.classList.toggle('sp-apart', !!on)
      drawFloorSwitch(); drawHint(); holdView()
      dirty = true
    }
    // Point at a floor while they are apart (its number in the list, the lowest first).
    function pointAt(i) {
      floorPick = clamp(i, 0, M.floors.length - 1)
      drawFloorSwitch(); holdView()
      dirty = true
    }
    // Open the floor pointed at: the scene is built for it – the eye stays where it is – and the floors close.
    function openFloor() {
      const f = M.floors[floorPick]
      if (f && f !== M.floor) {
        lift -= ((f.level || 0) - (M.floor.level || 0)) * (STOREY + boom * SPREAD)
        // the models of the other floors stay as they are, and the floor left behind becomes one of them
        const keep = subs, old = M
        st.floorId = f.id; st.sel = null
        rebuild(true)
        subs = keep; subs[old.floor.id] = old; delete subs[f.id]
        fresh = 0
        if (opts.onFloor) opts.onFloor(st.floorId)
      }
      explode(false)
    }
    // The floor under a point of the canvas while they are apart (its number), or -1.
    function floorUnder(x, y) {
      for (let i = M.floors.length - 1; i >= 0; i--) {
        const f = M.floors[i], g = M.ghosts.find(o => o.id === f.id), polys = f === M.floor ? M.faces.map(o => o.poly) : g ? g.faces : []
        if (polys.some(poly => inPoly(poly.map(q => P(q[0], q[1], g ? g.z : 0)), [x, y]))) return i
      }
      return -1
    }

    /* ----- drawing: devices and hubs */
    const active = d => { const c = HO.devClass(d); return !!c && c !== 'off' }
    // One device as a dot on its stem: green while it is active, a lamp in its light, grey without contact.
    function drawDot(x, y, zb, z, d, chosen, now) {
      const lamp = d.kind === 'light' ? lampOn(d) : null, p = P(x, y, z), on = d.kind === 'light' ? !!lamp : d.online && active(d)
      line([[x, y, zb], [x, y, z]], null, ink('text', 0.18), 1)
      const cols = lamp ? HO.lightColors(lamp) : []
      ctx.beginPath(); ctx.arc(p[0], p[1], on ? 4.5 : 3.5, 0, TAU)
      if (!d.online) { ctx.strokeStyle = ink('muted', 0.8); ctx.lineWidth = 1.5; ctx.stroke() }
      else { ctx.fillStyle = cols.length ? rgba(cols[0], 1) : on ? ink('ok', 1) : ink('accent-text', 0.85); ctx.fill() }
      if (on && d.kind === 'media' && d.playing && !REDUCED) {
        for (let k = 0; k < 2; k++) { const f = (now / 1800 + k * 0.5) % 1; disc(x, y, zb, 0.3 + f * 1.4); ctx.strokeStyle = ink('ok', 0.5 * (1 - f)); ctx.lineWidth = 1; ctx.stroke() }
      }
      if (!chosen) return
      ctx.beginPath(); ctx.arc(p[0], p[1], 10 + (REDUCED ? 0 : Math.sin(now / 300)), 0, TAU)
      ctx.strokeStyle = ink('accent-text', 0.95); ctx.lineWidth = 1.5; ctx.stroke()
    }
    // A group is one symbol (since 0.40.2; before, its members stood around a knot and took much room): a diamond on
    // its stem with the number of its members – green while one of them is active, in the light of its lamp, grey
    // when none has contact. Who is in it stands in the readout. Its lamps count as on the way their light does
    // (`lampOn`, since 0.41.0): the symbol changes together with the light, when the dot of the command arrives.
    function drawGroup(n, chosen, now) {
      const k = P(n.x, n.y, n.z), up = n.rows.filter(d => d.online), on = up.filter(d => d.kind !== 'light' && active(d))
      const lamp = n.rows.map(lampOn).find(Boolean), cols = lamp ? HO.lightColors(lamp) : []
      line([[n.x, n.y, n.zb], [n.x, n.y, n.z]], null, ink('text', 0.18), 1)
      ctx.save(); ctx.translate(k[0], k[1]); ctx.rotate(Math.PI / 4)
      ctx.fillStyle = cols.length ? rgba(cols[0], 1) : on.length || lamp ? ink('ok', 1) : ink('bg', 1)
      ctx.strokeStyle = ink(up.length ? 'accent-text' : 'muted', 0.95); ctx.lineWidth = 1.5; ctx.lineJoin = 'round'
      ctx.beginPath(); ctx.rect(-5.5, -5.5, 11, 11); ctx.fill(); ctx.stroke(); ctx.restore()
      ctx.fillStyle = ink(chosen ? 'text' : 'text-2', 0.95); ctx.fillText(String(n.rows.length), k[0] + 15, k[1])
      if (!chosen) return
      ctx.beginPath(); ctx.arc(k[0], k[1], 12 + (REDUCED ? 0 : Math.sin(now / 300)), 0, TAU); ctx.strokeStyle = ink('accent-text', 0.95); ctx.lineWidth = 1.5; ctx.stroke()
    }
    // A hub: the box of a plugin is a low cylinder, ComfyOS a cube – calm shapes with a soft glow on top while the
    // connection stands, grey without it. Its name stands below. The hubs of a group are one such shape with a second
    // ring around its middle and the name of the group (or how many hubs it holds).
    function drawHub(n, chosen, now) {
      const d = n.d, up = hubUp(n), tone = up ? 'accent-text' : 'muted', beat = REDUCED ? 0.5 : 0.5 + 0.5 * Math.sin(now / 900 + n.x)
      ctx.lineJoin = 'round'
      if (up && !REDUCED) { const f = (now / 3200 + n.x * 0.1) % 1; disc(n.x, n.y, n.zb, 0.6 + f * 1.3); ctx.strokeStyle = ink(tone, 0.35 * (1 - f)); ctx.lineWidth = 1; ctx.stroke() }
      if (d.core) {
        const c = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(q => [n.x + q[0], n.y + q[1]])
        trace(c, n.zb, true); ctx.fillStyle = ink('bg', 0.85); ctx.fill(); ctx.strokeStyle = ink(tone, 0.5); ctx.lineWidth = 1; ctx.stroke()
        for (const q of c) line([[q[0], q[1], n.zb], [q[0], q[1], n.z]], null, ink(tone, 0.7), 1.5)
        trace(c, n.z, true); ctx.fillStyle = ink(tone, 0.2); ctx.fill(); ctx.strokeStyle = ink(tone, 0.95); ctx.lineWidth = 1.5; ctx.stroke()
        trace(c.map(q => [mix(n.x, q[0], 0.5), mix(n.y, q[1], 0.5)]), n.z, true); ctx.fillStyle = ink(tone, 0.25 + 0.5 * beat); ctx.fill()
      } else {
        disc(n.x, n.y, n.zb, 0.55); ctx.fillStyle = ink('bg', 0.85); ctx.fill(); ctx.strokeStyle = ink(tone, 0.5); ctx.lineWidth = 1; ctx.stroke()
        const l = P(n.x - 0.55 * cyaw, n.y + 0.55 * syaw, n.zb), r = P(n.x + 0.55 * cyaw, n.y - 0.55 * syaw, n.zb)
        const lt = P(n.x - 0.55 * cyaw, n.y + 0.55 * syaw, n.z), rt = P(n.x + 0.55 * cyaw, n.y - 0.55 * syaw, n.z)
        ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(lt[0], lt[1]); ctx.moveTo(r[0], r[1]); ctx.lineTo(rt[0], rt[1])
        ctx.strokeStyle = ink(tone, 0.7); ctx.lineWidth = 1.5; ctx.stroke()
        if (n.stack) { disc(n.x, n.y, (n.zb + n.z) / 2, 0.55); ctx.strokeStyle = ink(tone, 0.7); ctx.lineWidth = 1; ctx.stroke() }
        disc(n.x, n.y, n.z, 0.55); ctx.fillStyle = ink(tone, 0.18); ctx.fill(); ctx.strokeStyle = ink(tone, 0.95); ctx.lineWidth = 1.5; ctx.stroke()
        disc(n.x, n.y, n.z, 0.2); ctx.fillStyle = ink(tone, 0.25 + 0.5 * beat); ctx.fill()
      }
      const p = P(n.x, n.y, n.zb)
      ctx.fillStyle = ink(chosen ? 'text' : 'text-2', 0.95); ctx.fillText(hubName(n), p[0], p[1] + 16)
      if (!chosen) return
      const t = P(n.x, n.y, n.z)
      ctx.beginPath(); ctx.arc(t[0], t[1], 16, 0, TAU); ctx.strokeStyle = ink('accent-text', 0.95); ctx.lineWidth = 1.5; ctx.stroke()
    }
    // Devices, groups and hubs, the far ones first.
    function drawNodes(now) {
      const depth = n => { const X = n.x - M.cx, Y = n.y - M.cy; return X * syaw + Y * cyaw }
      const chosen = selNode()
      M.list.slice().sort((a, b) => depth(a) - depth(b)).forEach(n => {
        if (n.hub) drawHub(n, n === chosen, now)
        else if (n.group) drawGroup(n, n === chosen, now)
        else drawDot(n.x, n.y, n.zb, n.z, n.d, n === chosen, now)
      })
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
        const u = pulses[i], f = (now - u.at) / 900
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
      if (!n || document.hidden || comets.length > 12) return
      const date = new Date(), hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600
      if (REDUCED || low) land(hour, tone)
      else comets.push({ x: n.x, y: n.y, z: n.z, hour, at: performance.now(), tone })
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
      const n = selNode(), f = selFace(), p = n ? P(n.x, n.y, n.z) : f ? P(f.label[0], f.label[1], H) : null
      if (!p) return
      const side = anchor.x > p[0] ? anchor.x : anchor.x + anchor.w, y = clamp(p[1], anchor.y + 16, anchor.y + anchor.h - 16)
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(mix(p[0], side, 0.5), y); ctx.lineTo(side, y)
      ctx.strokeStyle = ink('accent-text', 0.6); ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.stroke()
      ctx.beginPath(); ctx.arc(side, y, 2.5, 0, TAU); ctx.fillStyle = ink('accent-text', 1); ctx.fill()
    }

    /* ----- the satellites (since 0.41.0, in place of the capsule at the lower edge): what matters in the home right
       now – lamps that are on, open windows, the power drawn, speakers playing, notices – circles slowly on the
       ring of the day as small buttons (`st.facts`: {id, icon, value, unit, label, tone, title, ids}). Tapping one
       chooses it: lines run from it to the devices behind its number (`ids`), their data lines glow and the readout
       lists them; one without devices (home/away, the pinboard) opens its dialog at once (`opts.onFact`). They stand
       still while one is chosen, while the pointer or the keyboard is on them, and with "reduce motion". */
    const selFact = () => st.sel && st.sel.type === 'fact' ? st.facts.find(f => f.id === st.sel.id) || null : null
    // The nodes of the floor shown that stand for the devices behind the chosen satellite.
    function factNodes() {
      const f = selFact(), out = []
      for (const id of f && M ? f.ids : []) {
        const n = M.nodes[id] || M.memberOf[id]
        if (n && out.indexOf(n) < 0) out.push(n)
      }
      return out
    }
    // Bring the satellites up to date. While the same ones stand there, each button keeps its place in the page and
    // only its content changes – a figure that counts (the power drawn) must not replace the button under a finger.
    function drawSats() {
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
        if (f.ids.length) b.setAttribute('aria-pressed', f === chosen); else b.removeAttribute('aria-pressed')
      })
    }
    // Put the satellites on the ring of the day, evenly around it; they move on a little with every frame and turn
    // with the scene. One that would leave the frame stays at its edge, so that it can always be tapped.
    function placeSats(now) {
      const n = sats.children.length, dt = Math.min(100, now - satLast)
      satLast = now
      if (!n) return
      if (!REDUCED && !satHold && !selFact() && !boomGoal) spin += dt / 1000 * TAU / 240
      const top = typeof opts.pad === 'function' ? opts.pad().top : 60
      for (let i = 0; i < n; i++) {
        const b = sats.children[i], a = spin + i / n * TAU, q = P(M.cx + Math.cos(a) * M.ring, M.cy + Math.sin(a) * M.ring, 0)
        const x = clamp(q[0], 34, W - 34), y = clamp(q[1], top + 26, Ht - 30)
        satAt[b.dataset.spFact] = [x, y]
        b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`
      }
    }
    // The lines from the chosen satellite to its devices: an arc to each, a ring around it and a dot on its way there.
    function drawFactLines(now) {
      const f = selFact(), from = f && satAt[f.id]
      if (!from) return
      const tone = f.tone === 'warn' ? 'warn' : 'accent-text'
      factNodes().forEach((n, i) => {
        const p = P(n.x, n.y, n.z), mx = mix(from[0], p[0], 0.5), my = Math.min(from[1], p[1]) - 40
        ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.quadraticCurveTo(mx, my, p[0], p[1])
        ctx.strokeStyle = ink(tone, 0.55); ctx.lineWidth = 1; ctx.stroke()
        ctx.beginPath(); ctx.arc(p[0], p[1], 8, 0, TAU); ctx.strokeStyle = ink(tone, 0.9); ctx.lineWidth = 1.5; ctx.stroke()
        if (REDUCED) return
        const t = (now / 1400 + i * 0.37) % 1, u = 1 - t
        ctx.beginPath(); ctx.arc(u * u * from[0] + 2 * u * t * mx + t * t * p[0], u * u * from[1] + 2 * u * t * my + t * t * p[1], 2.5, 0, TAU)
        ctx.fillStyle = ink(tone, 1); ctx.fill()
      })
    }

    /* ----- the frame: camera, then everything back to front */
    // A touch ends the slow drift where it stands: the goal takes the turn over, so the view does not swing back
    // (since 0.41.0; before, every tap, drag and wheel step dropped the drift at once and the scene twitched).
    function holdView() { goal.yaw += drift; drift = 0; driftT = 0; touched = performance.now() }
    // Move the camera towards its goal; after a while without a touch it drifts slowly around the home.
    function moveCamera(now, dt) {
      const k = REDUCED ? 1 : 1 - Math.pow(0.002, dt / 1000)
      const idle = !REDUCED && now - touched >= 8000
      if (idle) driftT += dt
      drift = idle ? Math.sin(driftT / 9000) * 0.14 : 0
      const wide = st.sel && !phone() ? Math.min(170, W * 0.14) : 0
      const before = cam.yaw + cam.el + cam.zoom + cam.tx + cam.ty + shift + boom + lift + fresh
      fresh = REDUCED || fresh > 0.998 ? 1 : mix(fresh, 1, 1 - Math.pow(0.03, dt / 1000))
      // apart, the eye rests at the middle of the stack and leans a little towards the floor pointed at
      const span = stack(), mid = (span.lo + span.hi) / 2
      const up = boomGoal && M.floors[floorPick] ? mid + ((M.floors[floorPick].level || 0) - (M.floor.level || 0) - mid) * 0.12 : 0
      boom = mix(boom, boomGoal, k); lift = mix(lift, up * (STOREY + boom * SPREAD), k)
      if (Math.abs(boom - boomGoal) < 0.002) boom = boomGoal
      cam.yaw = mix(cam.yaw, goal.yaw + drift, k); cam.el = mix(cam.el, goal.el, k); cam.zoom = mix(cam.zoom, goal.zoom, k)
      cam.tx = mix(cam.tx, goal.tx, k); cam.ty = mix(cam.ty, goal.ty, k); shift = mix(shift, wide, k)
      return Math.abs(cam.yaw + cam.el + cam.zoom + cam.tx + cam.ty + shift + boom + lift + fresh - before) > 0.0002
    }
    // Draw one frame of the scene.
    function draw(now) {
      if (now - tonesAt > 3000) { tones = {}; tonesAt = now }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, Ht)
      if (!M) return
      frameView()
      ctx.font = '600 11px ' + family; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      drawGround(now)
      drawGhosts(-1)
      // on a floor just opened the light, the lines and the devices fade in while the walls grow (`fresh`)
      drawFloors(); ctx.globalAlpha = fresh; drawLights(now); ctx.globalAlpha = 1
      drawWalls(); ctx.globalAlpha = fresh; drawGlow(); drawOpenings(now); drawColumns(); drawWind(now)
      drawTraces(now); drawNodes(now); drawTraffic(now)
      ctx.globalAlpha = 1
      drawSpine(now); drawGhosts(1); drawComets(now); drawLeader()
      placeSats(now); placeTags(); drawFactLines(now)
      drawLabels(false)
    }
    // The loop: every frame while the page is visible; half the frames on economical devices; with "reduce motion"
    // only when something changed.
    function tick(now) {
      if (!alive) return
      raf = requestAnimationFrame(tick)
      if (document.hidden || !W) return
      const dt = Math.min(100, now - last); last = now
      const moved = M ? moveCamera(now, dt) : false
      if (now > instAt) drawInst()
      if (REDUCED && !moved && !dirty && !packets.length && !pulses.length) return     // (no comets fly without motion)
      if (low && !dirty && now - lastDraw < 32) return
      lastDraw = now; dirty = false
      rollFigure(dt)
      draw(now)
    }

    /* ----- HTML above the canvas: names of the rooms, instruments, readout */
    // The names of the rooms as buttons at their columns (they move with the camera): tapping one chooses the room.
    // The buttons are written anew only when their text changed (since 0.41.0; before, every live message replaced
    // them – a room name in the keyboard focus lost it, and a tap during the change went nowhere).
    function drawLabels(force) {
      if (!M) return
      const sig = [cam.yaw, cam.el, cam.zoom, cam.tx, cam.ty, shift, W, Ht, boom, lift, fresh].map(v => v.toFixed(3)).join()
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
        const f = keyed[i], row = roomRow(f.key), t = row && row.temperature
        const p = P(f.label[0], f.label[1], t != null ? clamp((t - 12) / 14, 0.08, 1) * H : 0.4)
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
    // One line of the readout: a device with its state and, if it can be switched, its switch.
    function rowHTML(d) {
      const can = HO.caps.has(d, 'on', true) && d.online
      return `<div class="sp-row ${d.online ? '' : 'off'}"><button type="button" class="sp-row-main" data-sp-open="${HO.esc(d.id)}" title="Details">
          ${HO.icon(d.kind, 'sm')}<span>${HO.esc(d.name)}</span><small>${HO.esc(d.online ? HO.devState(d) : 'Kein Kontakt')}</small></button>
        ${can ? `<button type="button" class="btn-icon sm ${d.on ? 'on' : ''}" data-lt-toggle="${HO.esc(d.id)}" aria-pressed="${!!d.on}"
          aria-label="${HO.esc(d.name)} ${d.on ? 'ausschalten' : 'einschalten'}">${HO.icon('power', 'sm')}</button>` : ''}</div>`
    }
    // The readout of the selection: text on a veil, so that it reads well above the scene. A room lists its figures
    // and its devices, a device its state and its hub, a hub what hangs on it.
    function readHTML() {
      const f = selFace(), n = selNode(), close = `<button type="button" class="btn-icon sm plain" data-sp-close aria-label="Auswahl aufheben">${HO.icon('x', 'sm')}</button>`
      const head = (cap, name) => `<div class="sp-read-head"><div><span class="sp-cap">${cap}</span><h3>${HO.esc(name)}</h3></div>${close}</div>`
      const fact = selFact()
      if (fact) {
        const rows = fact.ids.map(id => M.rowById[id]).filter(Boolean).sort((a, b) => HO.byName(a.name, b.name))
        const far = rows.filter(d => !(M.nodes[d.id] || M.memberOf[d.id])).length
        return `${head('Jetzt', fact.label)}<div class="sp-facts"><div class="${fact.tone === 'warn' ? 'warn' : ''}"><b>${HO.esc(fact.value)}</b><span>${HO.esc(fact.unit || 'gesamt')}</span></div></div>
          <div class="sp-rows">${rows.map(rowHTML).join('')}</div>
          ${far ? `<p class="small muted m0 mt8">${far === 1 ? 'Ein Gerät steht' : far + ' Geräte stehen'} auf einem anderen Stockwerk oder nicht im Grundriss.</p>` : ''}
          <button type="button" class="btn sm mt10" data-sp-more="${HO.esc(fact.id)}">${HO.icon(fact.icon, 'sm')} Alle anzeigen</button>`
      }
      if (f) {
        const row = roomRow(f.key) || {}, list = st.devices.filter(d => d.room_id === f.key).sort((a, b) => HO.byName(a.name, b.name))
        const open = list.filter(d => d.open && d.online).length, lamps = list.some(d => d.kind === 'light')
        return `${head('Raum', f.name)}<div class="sp-facts">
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
        return `${head('Gruppe', n.group.name || 'Gruppe')}<div class="sp-rows">${n.rows.map(rowHTML).join('')}</div>
          <button type="button" class="btn sm mt10" data-sp-group="${HO.esc(n.group.id)}">${HO.icon('layers', 'sm')} Gruppe öffnen</button>`
      }
      if (n) {
        const hub = n.via && M.rowById[n.via]
        return `${head(HO.kindLabel[n.d.kind] || 'Gerät', n.d.name)}<div class="sp-rows">${rowHTML(n.d)}</div>
          <p class="small muted m0 mt8">${HO.esc(n.d.room || '')}${hub ? ` · hängt an ${HO.esc(hub.name)}` : ''}</p>`
      }
      return ''
    }
    // Show or hide the readout and remember where it stands (the leader line ends at its edge).
    function drawRead() {
      const html = M && st.sel ? readHTML() : ''
      if (!html && st.sel) st.sel = null
      read.classList.toggle('hidden', !html)
      if (html) HO.setHTML(read, html)
      el.classList.toggle('sp-focus', !!html)
      const box = html && read.getBoundingClientRect(), frame = html && el.getBoundingClientRect()
      anchor = html ? { x: box.left - frame.left, y: box.top - frame.top, w: box.width, h: box.height } : null
    }
    // The floors, when the home has more than one: a small switch at the edge.
    function drawFloorSwitch() {
      const list = M ? M.floors : []
      const now = boomGoal && list[floorPick] ? list[floorPick] : M && M.floor
      HO.setHTML(floorsBox, list.length < 2 ? '' : `<div class="mb8"><button type="button" class="btn-icon sm ${boomGoal ? 'on' : ''}" data-sp-apart aria-pressed="${!!boomGoal}"
        aria-label="Stockwerke auseinanderziehen" title="Stockwerke">${HO.icon('layers', 'sm')}</button></div>
        <div class="seg" role="group" aria-label="Stockwerk">${list.slice().reverse().map(f =>
        `<button type="button" data-sp-floor="${HO.esc(f.id)}" class="${f === now ? 'active' : ''}" aria-pressed="${f === now}" title="${HO.esc(f.label)}">${HO.esc(f.short)}</button>`).join('')}</div>`)
    }
    // A hint when the data lines are missing: ComfyOS has no place on the plan yet.
    function drawHint() {
      const missing = M && !M.nodes[HO.hubs.CORE]
      hint.classList.toggle('hidden', !missing && !boomGoal)
      if (boomGoal) hint.textContent = 'Stockwerk wählen: scrollen oder ziehen – antippen öffnet es.'
      else if (missing) hint.textContent = 'Für die Datenwege: „ComfyOS“ und deine Hubs im Grundriss-Editor platzieren.'
    }

    /* ----- what travels */
    const nodeOf = id => M ? M.nodes[id] || M.memberOf[id] || null : null
    // The line the dots of a device travel on: in a group whose members hang on different hubs, the one to its own hub.
    const lineOf = id => M ? M.nodes[id] || M.lineOf[id] || nodeOf(id) : null
    // Send a dot along the line of a device: `up` from the device over its hub to ComfyOS, otherwise the way back.
    // Returns when it arrives (0 = nothing was sent).
    function send(n, up, tone) {
      if (!n || !n.path || packets.length > 40) return 0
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
      if (!n || pulses.length > 40) return     // a hidden page draws nothing and so takes none away: never more than these
      pulses.push({ x: n.x, y: n.y, z: n.z, at: performance.now(), tone: tone || 'accent-text' })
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
      if (m.type === 'command') { arrive[m.id] = send(w, false, 'ok'); if (hold[m.id]) hold[m.id] = arrive[m.id]; note({ id: m.id, kind: 'command' }); seen[m.id] = now + 1500; return }
      if (now < (seen[m.id] || 0)) return        // the echo of an own command, or a device that reports in a burst
      seen[m.id] = now + 700
      if (m.type === 'button') pulse(n, 'text')
      // an event – not a reading – also flies to the ring of the day
      if (n && (m.type === 'button' || EVENTFUL[n.d.kind])) comet(n, m.type === 'button' ? 'text' : 'accent-text')
      send(w, true, m.type === 'button' ? 'text' : 'accent-text')
      note({ id: m.id, kind: 'report' })
    }

    /* ----- input: drag turns, pinch and wheel zoom, a tap chooses */
    const fingers = {}
    let gesture = null
    // What lies under a point of the canvas: a device, a group or a hub near it, else the room below it.
    function pick(x, y) {
      let best = null, bd = 24
      for (const n of M.list) {
        const p = P(n.x, n.y, n.z), d = Math.hypot(p[0] - x, p[1] - y)
        if (d < bd) { bd = d; best = n }
      }
      if (best) return { type: best.hub ? 'hub' : best.group ? 'group' : 'dev', id: best.id }
      for (const f of M.faces) {
        if (!f.key) continue
        if (inPoly(f.poly.map(q => P(q[0], q[1], 0)), [x, y])) return { type: 'room', id: f.key }
      }
      return null
    }
    // A finger or the mouse goes down on the scene.
    function onDown(e) {
      if (!M || (e.pointerType === 'mouse' && e.button !== 0)) return
      fingers[e.pointerId] = [e.clientX, e.clientY]
      const ids = Object.keys(fingers)
      holdView()
      gesture = { x: e.clientX, y: e.clientY, at: performance.now(), moved: 0, yaw: goal.yaw, el: goal.el, zoom: goal.zoom, floor: floorPick,
        span: ids.length > 1 ? dist(fingers[ids[0]], fingers[ids[1]]) : 0 }
    }
    // Dragging turns the scene and tilts it a little; two fingers zoom.
    function onMove(e) {
      if (!gesture || !fingers[e.pointerId]) return
      fingers[e.pointerId] = [e.clientX, e.clientY]
      const ids = Object.keys(fingers)
      holdView(); dirty = true
      if (ids.length > 1 && gesture.span) {
        const wide = dist(fingers[ids[0]], fingers[ids[1]]) / gesture.span
        gesture.moved = 99
        // pinching out beyond the widest view pulls the floors apart, pinching in opens the floor pointed at
        if (boomGoal) { if (wide > 1.25) { gesture.span = 0; openFloor() } return }
        if (gesture.zoom * wide < 0.5 && M.floors.length > 1) { gesture.span = 0; explode(true); return }
        goal.zoom = clamp(gesture.zoom * wide, 0.6, 2.8)
        return
      }
      const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y
      gesture.moved = Math.max(gesture.moved, Math.hypot(dx, dy))
      if (gesture.moved < 6) return
      goal.yaw = gesture.yaw + dx * 0.006
      if (boomGoal) { const i = clamp(gesture.floor + Math.round(dy / 70), 0, M.floors.length - 1); if (i !== floorPick) pointAt(i); return }
      goal.el = clamp(gesture.el + dy * 0.004, 0.38, 1.35)
    }
    // Lifting ends the gesture; without a movement it was a tap.
    function onUp(e) {
      if (!fingers[e.pointerId]) return
      delete fingers[e.pointerId]
      const g = gesture
      if (Object.keys(fingers).length) { gesture = null; return }
      gesture = null
      if (!g || g.moved > 6 || performance.now() - g.at > 600 || e.type === 'pointercancel') return
      const box = canvas.getBoundingClientRect()
      if (boomGoal) { const i = floorUnder(e.clientX - box.left, e.clientY - box.top); if (i >= 0) pointAt(i); openFloor(); return }
      select(pick(e.clientX - box.left, e.clientY - box.top))
    }
    // The wheel zooms; turned on beyond the widest view it pulls the floors apart, and there it steps from floor to floor.
    function onWheel(e) {
      e.preventDefault()
      const now = performance.now()
      if (boomGoal) { if (now - wheelAt > 220) { wheelAt = now; pointAt(floorPick + (e.deltaY < 0 ? 1 : -1)) } return }
      if (e.deltaY > 0 && goal.zoom <= 0.61 && M && M.floors.length > 1) { wheelAt = now + 400; explode(true); return }
      goal.zoom = clamp(goal.zoom * Math.exp(-e.deltaY * 0.0012), 0.6, 2.8)
      holdView(); dirty = true
    }
    // Taps on the HTML of the scene: a room name, the floor switch, the buttons of the readout.
    function onClick(e) {
      const t = e.target.closest('[data-sp-room],[data-sp-close],[data-sp-floor],[data-sp-open],[data-sp-group],[data-sp-apart],[data-sp-fact],[data-sp-more]')
      if (!t || !M) return
      if (t.dataset.spMore) { if (opts.onFact) opts.onFact(t.dataset.spMore); return }
      if (t.dataset.spFact) {
        // a satellite: one with devices behind it is chosen (a second tap lets go), any other opens its dialog
        const f = st.facts.find(o => o.id === t.dataset.spFact)
        if (f && !f.ids.length && opts.onFact) opts.onFact(f.id)
        else if (f) select(st.sel && st.sel.type === 'fact' && st.sel.id === f.id ? null : { type: 'fact', id: f.id })
        return
      }
      if (t.hasAttribute('data-sp-apart')) return boomGoal ? openFloor() : explode(true)
      if (t.dataset.spRoom) return select(st.sel && st.sel.id === t.dataset.spRoom ? null : { type: 'room', id: t.dataset.spRoom })
      if (t.hasAttribute('data-sp-close')) return select(null)
      if (t.dataset.spFloor) {
        // a floor of the switch: the floors part, the eye travels there, and they close around it
        const i = M.floors.findIndex(f => f.id === t.dataset.spFloor)
        if (i < 0 || (!boomGoal && M.floors[i] === M.floor)) return
        explode(true); pointAt(i)
        setTimeout(() => { if (alive && boomGoal && floorPick === i) openFloor() }, REDUCED ? 0 : 700)
        return
      }
      if (t.dataset.spOpen) { const d = M.rowById[t.dataset.spOpen]; if (d && d.hub) HO.hubs.sheet(d); else if (d && opts.onDevice) opts.onDevice(d); return }
      const n = M.nodes['group:' + t.dataset.spGroup]
      if (n && opts.onGroup) opts.onGroup(n.group)
    }
    // While the floors are apart the arrow keys step from floor to floor, Enter opens one, Escape closes them again.
    function onKey(e) {
      if (document.querySelector('.sheet-bg')) return
      if (boomGoal && M) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); pointAt(floorPick + (e.key === 'ArrowUp' ? 1 : -1)) }
        else if (e.key === 'Enter') openFloor()
        else if (e.key === 'Escape') { floorPick = M.floors.indexOf(M.floor); explode(false) }
        return
      }
      if (e.key === 'Escape' && st.sel) select(null)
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
        packets.length = 0; pulses.length = 0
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
        drawLabels(true)
      }
      buildCast()
      drawRead(); drawInst(); drawSats(); drawTags()
      dirty = true
    }

    canvas.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('click', onClick)
    // the satellites wait while the pointer or the keyboard is on them – a moving button is hard to hit
    for (const name of ['pointerover', 'focusin']) sats.addEventListener(name, () => { satHold = true })
    for (const name of ['pointerout', 'focusout']) sats.addEventListener(name, () => { satHold = false })
    document.addEventListener('keydown', onKey)
    const onResize = () => { resize(); if (st.sel) drawRead() }
    const watcher = window.ResizeObserver ? new ResizeObserver(onResize) : null
    if (watcher) watcher.observe(el); else window.addEventListener('resize', onResize)
    resize()
    rebuild(true)
    raf = requestAnimationFrame(tick)

    return {
      // Take over fresh data (plan, devices, rooms, weather, flows …) – only what is given changes.
      update(data) {
        ['plan', 'devices', 'rooms', 'weather', 'geo', 'flows', 'facts', 'marks'].forEach(k => { if (data[k] !== undefined && data[k] !== null) st[k] = data[k] })
        rebuild(false)
      },
      signal,
      // Back to the view the scene opened with, nothing chosen.
      fit() { drift = 0; goal = home(); select(null) },
      // Stop the loop and take the scene out of the page.
      destroy() {
        alive = false
        cancelAnimationFrame(raf)
        window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp)
        document.removeEventListener('keydown', onKey)
        if (watcher) watcher.disconnect(); else window.removeEventListener('resize', onResize)
        el.innerHTML = ''
      }
    }
  }

  HO.spatial = { mount }
})(window.HO)
