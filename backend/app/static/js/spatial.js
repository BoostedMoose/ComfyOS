/* ComfyOS – view "Spatial" of the home page (since 0.40, Pro): the home as a scene in space. The walls of the floor
   plan stand up as thin lines, lamps throw their light, every room carries its temperature as a column, the hubs
   stand where they are placed and the data lines run to them like the traces of a circuit board: one line per hub and
   kind of device, through the doors from room to room, every turn rounded, and from every hub a trunk leads to ComfyOS. What happens travels as a
   dot along these lines – a report of a device up to its hub and on to ComfyOS, a command the other way.

   Drawn on one canvas with a projection of its own (no WebGL, no library): the scene is redrawn every frame while the
   page is visible, text and controls are HTML above it. Economical devices (HO.perf.low) get half the frames and no
   gradients; with "reduce motion" the scene stands still and is only redrawn when something changes. */
(function (HO) {
  'use strict'
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const TAU = Math.PI * 2
  const H = 3            // height of a wall in grid cells
  const ZF = 0.06        // height of the data lines: they lie on the floor
  const STOREY = 6.4     // distance between two floors
  const DIST = 110       // distance of the eye (perspective)
  const PITCH = 0.13     // distance between two data lines that run side by side
  const RIM = 0.58       // where a data line ends at a hub: at its rim
  const WALL = 40        // what it costs a data line to cross a wall where no door leads (in grid cells of detour)
  const TURN = 0.75      // radius of a turn of a data line
  const NECK = 1.6       // how far before a hub its data lines draw together
  // how high a device sits above the floor, by its kind
  // kinds that hang from the ceiling: their data line climbs the nearest wall and crosses the ceiling
  const CEILING = { light: 1, smoke: 1 }
  const HEIGHT = { light: 2.5, thermostat: 0.7, contact: 1.6, motion: 2.2, smoke: H, media: 1, cover: 2, switch: 0.5, sensor: 1.4, button: 1.2, presence: 1.2 }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const manh = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])   // distance along the grid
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
  const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`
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
  // A path moved sideways by `o`, so that the lines of one bundle run side by side instead of on each other: every
  // corner moves along both of its pieces.
  function offsetPath(pts, o) {
    const normal = (a, b) => { const l = dist(a, b) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] }
    const last = pts.length - 1
    return pts.map((p, i) => {
      const n1 = normal(pts[Math.max(i - 1, 0)], pts[Math.max(i, 1)]), n2 = normal(pts[Math.min(i, last - 1)], pts[Math.min(i + 1, last)])
      const k = o / Math.max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1])
      return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k]
    })
  }
  // Does the point lie in the room or on its outline (a passage lies on it)?
  const nearPoly = (poly, p) => inPoly(poly, p) || dist(wallPoint(poly, p), p) < 0.3
  // Does the straight piece a–b stay inside the room?
  function clearIn(poly, a, b) {
    const steps = Math.max(1, Math.ceil(dist(a, b) / 0.2))
    for (let i = 0; i <= steps; i++) if (!nearPoly(poly, [mix(a[0], b[0], i / steps), mix(a[1], b[1], i / steps)])) return false
    return true
  }
  // The shortest way from a to b that stays inside a room which is not convex (an L-shaped hall, a slanted wall):
  // around its inner corners, each passed at a little distance. Without such a way the straight piece stays.
  function around(poly, a, b) {
    const pts = [a, b], n = poly.length
    for (let i = 0; i < n; i++) {
      const v = poly[i], u = poly[(i + n - 1) % n], w = poly[(i + 1) % n], lu = dist(u, v) || 1, lw = dist(w, v) || 1
      const bx = (v[0] - u[0]) / lu + (v[0] - w[0]) / lw, by = (v[1] - u[1]) / lu + (v[1] - w[1]) / lw, l = Math.hypot(bx, by)
      const c = l > 0.01 ? [v[0] + bx / l * 0.7, v[1] + by / l * 0.7] : null
      if (c && inPoly(poly, c)) pts.push(c)                // only an inner corner has room on its far side
    }
    const cost = pts.map((q, i) => i ? Infinity : 0), from = pts.map(() => -1), done = pts.map(() => false)
    for (;;) {
      let k = -1
      cost.forEach((c, i) => { if (!done[i] && c < Infinity && (k < 0 || c < cost[k])) k = i })
      if (k < 0 || k === 1) break
      done[k] = true
      pts.forEach((q, i) => {
        const c = cost[k] + dist(pts[k], q)
        if (!done[i] && c < cost[i] && clearIn(poly, pts[k], q)) { cost[i] = c; from[i] = k }
      })
    }
    if (from[1] < 0) return [a, b]
    const out = []
    for (let k = 1; k >= 0; k = from[k]) out.unshift(pts[k])
    return out
  }
  // A way laid through a room, kept inside it: every piece that would leave the room (both its ends lie in it) goes
  // around the corners in between instead. Pieces that cross a passage into the next room stay as they are.
  function keepIn(poly, pts) {
    if (!poly) return pts
    const out = [pts[0]]
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]
      const leg = nearPoly(poly, a) && nearPoly(poly, b) && !clearIn(poly, a, b) ? around(poly, a, b) : [a, b]
      for (let k = 1; k < leg.length; k++) out.push(leg[k])
    }
    return out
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
      for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]) }
    }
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
      M.ghosts.push({ z, name: f.label, lines: (f.walls || []).filter(w => w && w.pts && w.pts.length > 1).map(w => HO.floorplan.flatten(fix(w))) })
    }
    M.opens = (M.floor.openings || []).filter(o => o && o.a && o.b)
  }
  // The nodes of the scene: every placed device, every group (one node for its members) and the hubs – those of
  // other floors too, at their height.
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
    // Add a node: its row, its place, the height of its floor and its own height above it.
    const add = (id, d, x, y, zb, h, extra) => {
      const n = Object.assign({ id, d, x, y, zb, z: zb + h, face: zb ? null : faceAt(x, y) }, extra)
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
  }
  // The passages between the rooms, for the data lines: every door and open passage and – dearer, so that a route
  // takes a door wherever one leads there – the longest wall two rooms share. A passage knows its middle `m`, the
  // direction `n` across its wall (towards room `a`) and the two rooms it joins (index of the face, -1 = outside).
  function buildPortals(M) {
    const faceAt = p => { const f = M.faces.find(x => inPoly(x.poly, p)); return f ? f.i : -1 }
    const joined = {}
    // Add the passage across the piece a–b of a wall, unless both sides are the same room.
    const put = (a, b, pen) => {
      const l = dist(a, b) || 1, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
      const fa = faceAt([m[0] + n[0] * 0.3, m[1] + n[1] * 0.3]), fb = faceAt([m[0] - n[0] * 0.3, m[1] - n[1] * 0.3])
      const key = Math.min(fa, fb) + '|' + Math.max(fa, fb)
      if (fa === fb || (pen && joined[key])) return
      joined[key] = true
      M.portals.push({ i: M.portals.length, m, n, a: fa, b: fb, pen })
    }
    M.opens.filter(o => o.type === 'door' || o.type === 'passage').forEach(o => put(o.a, o.b, 0))
    const edges = []
    for (const f of M.faces) f.poly.forEach((b, i) => { const a = f.poly[(i || f.poly.length) - 1]; if (dist(a, b) >= 1) edges.push([a, b]) })
    edges.sort((p, q) => dist(q[0], q[1]) - dist(p[0], p[1])).forEach(e => put(e[0], e[1], WALL))
  }
  // The way from every passage to a hub (the shortest, searched from the hub outwards): `cost` up to the hub, `next` =
  // the passage that follows (null = the hub's own room follows) and `from` = the room a line leaves through it.
  function waysTo(M, hub) {
    const home = hub.face ? hub.face.i : -1, at = [hub.x, hub.y]
    const ways = M.portals.map(p => p.a === home || p.b === home ? { cost: manh(at, p.m) + p.pen, next: null, from: p.a === home ? p.b : p.a, done: false }
      : { cost: Infinity, next: null, from: -2, done: false })
    for (;;) {
      let best = -1
      ways.forEach((w, i) => { if (!w.done && w.cost < Infinity && (best < 0 || w.cost < ways[best].cost)) best = i })
      if (best < 0) return ways
      const w = ways[best], p = M.portals[best]
      w.done = true
      M.portals.forEach((q, i) => {
        const v = ways[i], cost = w.cost + manh(p.m, q.m) + q.pen
        // never on through the outside (-1): a front door and a balcony door are no way from room to room
        if (!v.done && w.from >= 0 && (q.a === w.from || q.b === w.from) && cost < v.cost) { v.cost = cost; v.next = p; v.from = q.a === w.from ? q.b : q.a }
      })
    }
  }
  // Two points joined by pieces along the grid: with one corner; straight when they nearly face each other; and when
  // they lie only a little aside over a long way, straight on with one short step at 45° in the middle (as on a
  // circuit board) instead of two tight turns. The first piece runs level (`level`) or upright; if that corner lies
  // outside the room (`poly`), the other way round.
  function elbow(a, b, level, poly) {
    const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]), aside = Math.min(dx, dy)
    // nearly facing: straight – exactly straight where the start may move along its own direction
    if (aside < 0.3) return [dx < dy ? (level ? [b[0], a[1]] : a) : (level ? a : [a[0], b[1]]), b]
    if (aside < 2 * TURN && Math.max(dx, dy) > 3 * aside) {
      const k = dx > dy ? 0 : 1, mid = (a[k] + b[k]) / 2, half = aside / 2 * (b[k] > a[k] ? 1 : -1), m1 = a.slice(), m2 = b.slice()
      m1[k] = mid - half; m2[k] = mid + half
      return [a, m1, m2, b]
    }
    const e1 = [b[0], a[1]], e2 = [a[0], b[1]], first = level ? e1 : e2, other = level ? e2 : e1
    return [a, !poly || inPoly(poly, first) || !inPoly(poly, other) ? first : other, b]
  }
  /* The data lines, laid like the traces of a circuit board – on the floor. Since 0.40.1 every hub has one line per
     kind of device (one for the lamps, one for the thermostats, …), and every device branches off the line of its
     kind – so a band never holds more lines than there are kinds. A line finds its way through the home: out of a
     room by a door or passage, on from room to room, into the room of its hub (`buildPortals`, `waysTo`; through a
     wall only where no door leads). Every line has one fixed lane in the whole home (`lanes`: hub by hub, kind by
     kind), so the band it runs in never shifts sideways – a line only turns where its way turns, always in an arc.
     Inside a room the lines run along the wall of the passage the room is left by, like cables along a wall. A device
     on the ceiling (lamp, smoke detector) reaches the floor along the nearest wall. From every hub a line leads on to
     ComfyOS the same way (`M.back`).
     Structure: per hub a tree. The devices of one room form a bundle; it hangs on the passage its room is left by (a
     "station"), a station on the station after it; the last piece leads to the hub. Every device still has a path of
     its own (what travels needs it) – the paths of one kind lie exactly on each other from where they meet. */
  function buildRoutes(st, M) {
    const tethers = st.plan.tethers || {}, core = M.nodes[HO.hubs.CORE], trees = {}, lanes = {}
    const roomOf = n => n.face ? n.face.i : -1
    // The tree of a hub: the ways to it, its bundles and its stations.
    const treeOf = hub => trees[hub.id] || (trees[hub.id] = { hub, ways: waysTo(M, hub), bundles: {}, stations: {}, lanes: {} })
    // The station of a passage in the tree of a hub, made together with the stations that follow it. `nrm` points
    // back into the room the lines come from, `into` is the room they enter.
    const station = (T, p) => {
      if (T.stations[p.i]) return T.stations[p.i]
      const w = T.ways[p.i], back = p.a === w.from
      return (T.stations[p.i] = { p, into: back ? p.b : p.a, nrm: back ? p.n : [-p.n[0], -p.n[1]], up: w.next ? station(T, w.next) : null })
    }
    // Hang a device on the tree of its hub, on the line of its kind: into the bundle of its room and the passage that
    // room is best left by (measured from the middle of the room), or – in the hub's own room – into the bundle of
    // its side of the hub.
    const hook = (n, hub, kind) => {
      const T = treeOf(hub), room = roomOf(n), from = room < 0 ? n.foot : n.face.label
      let exit = null, least = Infinity
      if (room !== roomOf(hub)) {
        M.portals.forEach((p, i) => { const w = T.ways[i], c = w.cost + manh(from, p.m); if (w.from === room && c < least) { least = c; exit = p } })
      }
      const left = n.foot[0] < hub.x, key = exit ? (room < 0 ? n.id : room) + '|' + exit.i : left ? 'l' : 'r'
      const b = T.bundles[key] || (T.bundles[key] = { exit: exit && station(T, exit), start: from, left, members: [] })
      n.lane = hub.id + '|' + kind
      lanes[n.lane] = 0
      T.lanes[n.lane] = 1
      b.members.push(n)
    }
    for (const n of M.list) {
      if (n.hub) continue
      let h = HO.hubs.of(n.d, tethers, M.hubRows)
      if (!M.nodes[h]) h = HO.hubs.CORE
      const hub = M.nodes[h]
      if (!hub) continue
      n.hubId = hub.id                   // the node its line ends at (one for all hubs of a group)
      n.via = h                          // the hub itself
      n.wall = CEILING[n.d.kind] && n.face ? wallPoint(n.face.poly, [n.x, n.y]) : null
      n.foot = n.wall || [n.x, n.y]
      M.lines.push(n)
      hook(n, hub, n.d.kind || 'device')
    }
    // the line from every hub on to ComfyOS takes part like a kind of its own
    const trunks = core ? M.list.filter(n => n.hub && n !== core).map(hub => ({ id: 'trunk:' + hub.id, hub, x: hub.x, y: hub.y, z: hub.z, foot: [hub.x, hub.y], face: hub.face })) : []
    trunks.forEach(t => hook(t, core, '~'))
    // every line gets its lane: how far beside the middle of every way it lies, the same everywhere in the home
    const names = Object.keys(lanes).sort(), stub = 0.9 + names.length * PITCH / 2
    names.forEach((k, i) => { lanes[k] = (i - (names.length - 1) / 2) * PITCH })
    // Lay the path of one device: at right angles onto its lane in the bundle's way, then from station to station;
    // shortly before the hub the band draws together like traces towards the pins of a chip and ends at its rim.
    // The path of a ceiling device comes down its wall and turns onto the floor in a curve.
    const lay = (T, b, n) => {
      const hub = T.hub, end = [hub.x, hub.y], o = lanes[n.lane], lane = offsetPath(b.raw, o)
      const len = dist(lane[0], lane[1]) || 1, u = [(lane[1][0] - lane[0][0]) / len, (lane[1][1] - lane[0][1]) / len]
      const d = (n.foot[0] - lane[0][0]) * u[0] + (n.foot[1] - lane[0][1]) * u[1]
      // the piece from the device onto its lane stays inside its room (around a corner of an L-shaped room)
      const join = [lane[0][0] + u[0] * d, lane[0][1] + u[1] * d], room = n.face && n.face.poly
      let pts = (room ? keepIn(room, [n.foot, join]) : [n.foot, join]).concat(lane.slice(1))
      for (let X = b.exit; X; X = X.up) pts = pts.concat(offsetPath(X.raw, o).slice(1))
      // the band arrives centred on the hub and stays parallel; only a band wider than the hub draws together, and
      // only shortly before it
      const pin = pts.pop(), prev = pts[pts.length - 1], rest = dist(prev, pin)
      if (T.fit < 1 && rest > NECK + 0.2) pts.push([mix(pin[0], prev[0], NECK / rest), mix(pin[1], prev[1], NECK / rest)])
      pts.push([mix(end[0], pin[0], T.fit), mix(end[1], pin[1], T.fit)])
      let flat = roundPath(pts, TURN)
      const rim = flat.findIndex((q, i) => i > 0 && dist(q, end) < RIM)
      if (rim > 0) {
        const out = flat[rim - 1], inn = flat[rim], t = clamp((dist(out, end) - RIM) / (dist(out, end) - dist(inn, end) || 1), 0, 1)
        flat = flat.slice(0, rim).concat([[mix(out[0], inn[0], t), mix(out[1], inn[1], t)]])
      }
      n.climb = null
      if (n.wall && flat.length > 2) {
        n.climb = roundPath([[n.x, n.y, n.z], [n.x, n.y, H], [n.wall[0], n.wall[1], H], [n.wall[0], n.wall[1], ZF], [flat[1][0], flat[1][1], ZF]], 0.4)
        flat = flat.slice(1)
      }
      n.flat = flat
      n.path = measured((n.climb || [[n.x, n.y, n.z], [n.x, n.y, ZF]]).concat(lift(flat, ZF).slice(1), [[hub.x, hub.y, hub.z]]))
    }
    // The point a way aims at so that the band of a hub arrives centred on it: the hub, moved aside by the middle of
    // its band (`dir` = the direction of the last piece).
    const aim = (T, dir) => {
      const l = Math.hypot(dir[0], dir[1]) || 1
      return [T.hub.x + dir[1] / l * T.mid, T.hub.y - dir[0] / l * T.mid]
    }
    for (const id of Object.keys(trees)) {
      const T = trees[id], hub = T.hub, stations = Object.keys(T.stations).map(k => T.stations[k]), bundles = Object.keys(T.bundles).map(k => T.bundles[k])
      // the band of this hub: its middle among all lanes, and how much it must draw together to fit the hub
      const own = Object.keys(T.lanes).map(k => lanes[k]), lo = Math.min.apply(null, own), hi = Math.max.apply(null, own)
      T.mid = (lo + hi) / 2
      T.fit = Math.min(1, 0.42 / ((hi - lo) / 2 || 1))
      // where the lines turn towards a passage: a little before it, so that they pass it straight
      for (const X of stations) X.pre = [X.p.m[0] + X.nrm[0] * stub, X.p.m[1] + X.nrm[1] * stub]
      // the way on from every passage: straight through it, then across the next room to the passage after it or to the hub
      for (const X of stations) {
        const out = [X.p.m[0] - X.nrm[0] * stub, X.p.m[1] - X.nrm[1] * stub], poly = X.into < 0 ? null : M.faces[X.into].poly
        const level = Math.abs(X.nrm[0]) > Math.abs(X.nrm[1])
        // To a point in the next room: straight through the passage up to the row of the point, one turn, straight
        // to it. Only a point that lies beside the passage itself is reached around a corner behind it.
        // (`at` = the place that decides this, where `to` is only moved aside from it)
        const reach = (to, at) => {
          const m = X.p.m, deep = q => (m[0] - q[0]) * X.nrm[0] + (m[1] - q[1]) * X.nrm[1], depth = deep(to)
          if (deep(at || to) < 0.6) return elbow(out, to, level, poly)
          const turn = [m[0] - X.nrm[0] * depth, m[1] - X.nrm[1] * depth]
          return dist(turn, to) < 0.3 ? [to] : [turn, to]
        }
        let way = X.up ? reach(X.up.pre).concat([X.up.p.m]) : reach([hub.x, hub.y])
        if (!X.up) { const a = way[way.length - 2] || X.p.m; way = reach(aim(T, [hub.x - a[0], hub.y - a[1]]), [hub.x, hub.y]) }
        X.raw = tidy(keepIn(poly, [X.p.m].concat(way)))      // since 0.40.3: never out of the room on the way
      }
      // the way of every bundle: along the wall of the passage its room is left by – like cables along a wall – and
      // straight out through it; in the hub's own room straight towards the hub. A device reaches this way at right
      // angles, so its line never runs away from the passage first.
      for (const b of bundles) {
        if (b.exit) {
          const X = b.exit, t = [-X.nrm[1], X.nrm[0]], k = (b.start[0] - X.pre[0]) * t[0] + (b.start[1] - X.pre[1]) * t[1] < 0 ? -2 : 2
          b.raw = [[X.pre[0] + t[0] * k, X.pre[1] + t[1] * k], X.pre, X.p.m]
        } else { const to = aim(T, [b.left ? 1 : -1, 0]); b.raw = [[to[0] + (b.left ? -1 : 1), to[1]], to] }
        for (const n of b.members) lay(T, b, n)
      }
    }
    // every piece of a line once (the lines of one kind lie on each other): drawn in one stroke while nothing travels
    const once = {}
    for (const n of M.lines) {
      for (let i = 1; i < n.flat.length; i++) {
        const a = n.flat[i - 1], b = n.flat[i], key = [a[0], a[1], b[0], b[1]].map(v => Math.round(v * 50)).join(',')
        if (!once[key]) { once[key] = 1; M.idle.push([a, b]) }
      }
    }
    for (const t of trunks) M.back[t.hub.id] = { flat: t.flat, path: measured([[t.x, t.y, t.z]].concat(lift(t.flat, ZF), [[core.x, core.y, core.z]])) }
  }
  // Build the model of the scene for the floor shown.
  function build(st) {
    const floors = HO.floorplan.floorsOf(st.plan)
    const floor = floors.find(f => f.id === st.floorId) || floors.find(f => !f.level) || floors[0]
    const M = { floors, floor, hubRows: HO.hubs.rows(), rowById: {}, walls: [], faces: [], ghosts: [], opens: [], nodes: {}, list: [],
      memberOf: {}, portals: [], lines: [], idle: [], back: {}, sun: sunHours(st.geo) }
    st.devices.concat(M.hubRows).forEach(d => { M.rowById[d.id] = d })
    buildShell(st, M)
    buildPortals(M)
    buildNodes(st, M)
    buildRoutes(st, M)
    return M
  }
  // What decides whether the model must be built anew: the plan itself, the floor, which devices and hubs there are.
  const modelKey = st => [st.floorId, st.devices.map(d => d.id + '/' + HO.hubs.owner(d)).join(','), HO.hubs.rows().map(h => h.id).join(',')].join('|')

  /* ---------- Mount the scene into an element. opts: plan, devices, rooms, weather (fx of the weather), geo, pad
     (function: pixels the controls of the frame cover), floor (id of the floor shown first) and callbacks (onFloor,
     onDevice, onGroup). Returns the controller: update(data), signal(liveMessage), fit(), destroy(). */
  function mount(el, opts) {
    const st = { plan: opts.plan || {}, devices: opts.devices || [], rooms: opts.rooms || [], weather: opts.weather || null, geo: opts.geo || null,
      flows: [], floorId: opts.floor || '', sel: null, planRef: null, key: '' }
    el.innerHTML = `<canvas class="sp-canvas" aria-hidden="true"></canvas><div class="sp-labels"></div>
      <div class="sp-inst sp-inst-l" aria-live="off"></div><div class="sp-inst sp-inst-r" aria-live="off"></div>
      <div class="sp-floors"></div><div class="sp-read hidden" role="region" aria-label="Auswahl" aria-live="polite"></div>
      <p class="sp-hint hidden"></p>`
    const canvas = el.querySelector('canvas'), ctx = canvas.getContext('2d'), labels = el.querySelector('.sp-labels')
    const instL = el.querySelector('.sp-inst-l'), instR = el.querySelector('.sp-inst-r'), read = el.querySelector('.sp-read')
    const floorsBox = el.querySelector('.sp-floors'), hint = el.querySelector('.sp-hint')
    const low = !!(HO.perf && HO.perf.low), phone = () => el.clientWidth < 700
    // the view the scene opens with: from the front left on a wide screen; on a phone a wide home turns its long
    // side into the depth, so that it fills the upright screen
    const home = () => ({ yaw: !phone() ? -0.5 : M && M.wide ? -Math.PI / 2 + 0.4 : -0.32, el: phone() ? 0.95 : 0.74, zoom: 1, tx: 0, ty: 0 })
    let M = null, W = 0, Ht = 0, dpr = 1, raf = 0, alive = true, dirty = true, last = 0, lastDraw = 0, touched = -1e9
    let cam = home(), goal = home(), shift = 0, view = { cx: 0, cy: 0, s: 1 }, camSig = '', fitS = 1
    const packets = [], pulses = [], seen = {}, log = [], flowLit = {}, hits = [], arrive = {}, hold = {}, shownLit = {}, lastLit = {}
    let shown = { watts: 0 }, instAt = 0, family = '', anchor = null

    /* ----- projection: plan x/y and the height z onto the screen; the third value is the scale at that depth */
    let cyaw = 1, syaw = 0, cel = 1, sel = 0
    // Project a point of the scene onto the canvas: [x, y, scale].
    function P(x, y, z) {
      const X = x - M.cx - cam.tx, Y = y - M.cy - cam.ty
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
      dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 2)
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
    }
    // Where the scene stands on the canvas right now and how large (the readout takes room on a wide screen).
    function frameView() {
      const pad = typeof opts.pad === 'function' ? opts.pad() : { top: 60, right: 12, bottom: 84, left: 12 }
      const vw = Math.max(40, W - pad.left - pad.right), vh = Math.max(40, Ht - pad.top - pad.bottom)
      view.cx = pad.left + vw / 2 - shift; view.cy = pad.top + vh * 0.56
      view.s = fitS * cam.zoom
      cyaw = Math.cos(cam.yaw); syaw = Math.sin(cam.yaw); cel = Math.cos(cam.el); sel = Math.sin(cam.el)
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
      if (st.sel.type === 'room') { const f = selFace(); return !!f && n.face === f }
      const s = selNode()
      if (!s) return false
      return s === n || (s.hub && (n.hubId === s.id || s.d.core))
    }
    // Choose a room, a device, a group or a hub – or nothing. The camera turns to a chosen room.
    function select(sel) {
      st.sel = sel
      const f = selFace()
      goal.tx = f ? f.label[0] - M.cx : 0; goal.ty = f ? f.label[1] - M.cy : 0
      goal.zoom = f ? Math.max(goal.zoom, 1.2) : Math.min(goal.zoom, 1)
      touched = performance.now()
      drawRead(); drawLabels(true)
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
    // The light of one lamp: a pool on the floor in its colour and the cone down from the lamp.
    function drawLight(x, y, z, d) {
      const cols = HO.lightColors(d)
      if (!cols.length) return
      const c = cols[0], bright = clamp((d.brightness > 0 ? d.brightness : 100) / 100, 0.25, 1), r = 1.3 + bright * 1.4
      const p = P(x, y, 0), top = P(x, y, z), R = r * p[2]
      ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(1, sel)
      if (low) ctx.fillStyle = rgba(c, 0.14 * bright)
      else { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, rgba(c, 0.5 * bright)); g.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g }
      ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill(); ctx.restore()
      ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(p[0] - R * 0.7, p[1]); ctx.lineTo(p[0] + R * 0.7, p[1]); ctx.closePath()
      ctx.fillStyle = rgba(c, 0.05 * bright); ctx.fill()
      ctx.strokeStyle = rgba(c, 0.22); ctx.lineWidth = 1; ctx.stroke()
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
    // The light of all lamps that are on – a group shines once, in the light of its first lamp that is on.
    function drawLights() {
      for (const n of M.list) {
        if (n.zb || n.hub) continue
        const d = n.group ? n.rows.map(lampOn).find(Boolean) : lampOn(n.d)
        if (d) drawLight(n.x, n.y, n.z, d)
      }
    }
    // The walls as standing outlines: the foot line bright, the top line faint, a post at every corner.
    function drawWalls() {
      const a = st.sel ? 0.75 : 1
      for (const w of M.walls) {
        for (let i = 0; i < w.pts.length - 1; i++) {
          const p = w.pts[i], q = w.pts[i + 1]
          trace([[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], H], [p[0], p[1], H]], null, true)
          ctx.fillStyle = ink('text', 0.028); ctx.fill()
        }
        line(w.pts, 0, ink('text', 0.55 * a), 1.5)
        line(w.pts, H, ink('text', 0.22 * a), 1)
        for (const p of w.posts) line([[p[0], p[1], 0], [p[0], p[1], H]], null, ink('text', 0.2 * a), 1)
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
    // The outlines of the other floors, faint, above and below the one shown.
    function drawGhosts() {
      for (const g of M.ghosts) {
        for (const pts of g.lines) line(pts, g.z, ink('text', 0.13), 1)
        if (!g.lines.length) continue
        const p = P(g.lines[0][0][0], g.lines[0][0][1], g.z)
        ctx.fillStyle = ink('muted', 0.8); ctx.fillText(g.name, p[0], p[1] - 10)
      }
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
    // when none has contact. Who is in it stands in the readout.
    function drawGroup(n, chosen, now) {
      const k = P(n.x, n.y, n.z), up = n.rows.filter(d => d.online), on = up.filter(active)
      const lamp = on.find(d => d.kind === 'light'), cols = lamp ? HO.lightColors(lamp) : []
      line([[n.x, n.y, n.zb], [n.x, n.y, n.z]], null, ink('text', 0.18), 1)
      ctx.save(); ctx.translate(k[0], k[1]); ctx.rotate(Math.PI / 4)
      ctx.fillStyle = cols.length ? rgba(cols[0], 1) : on.length ? ink('ok', 1) : ink('bg', 1)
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

    /* ----- the frame: camera, then everything back to front */
    // Move the camera towards its goal; after a while without a touch it drifts slowly around the home.
    function moveCamera(now, dt) {
      const k = REDUCED ? 1 : 1 - Math.pow(0.002, dt / 1000)
      const drift = REDUCED || now - touched < 8000 ? 0 : Math.sin((now - touched - 8000) / 9000) * 0.14
      const wide = st.sel && !phone() ? Math.min(170, W * 0.14) : 0
      const before = cam.yaw + cam.el + cam.zoom + cam.tx + cam.ty + shift
      cam.yaw = mix(cam.yaw, goal.yaw + drift, k); cam.el = mix(cam.el, goal.el, k); cam.zoom = mix(cam.zoom, goal.zoom, k)
      cam.tx = mix(cam.tx, goal.tx, k); cam.ty = mix(cam.ty, goal.ty, k); shift = mix(shift, wide, k)
      return Math.abs(cam.yaw + cam.el + cam.zoom + cam.tx + cam.ty + shift - before) > 0.0002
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
      drawFloors(); drawLights(); drawWalls(); drawOpenings(now); drawColumns(); drawWind(now)
      drawTraces(now); drawNodes(now); drawTraffic(now)
      drawGhosts(); drawLeader()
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
      if (REDUCED && !moved && !dirty && !packets.length && !pulses.length) return
      if (low && !dirty && now - lastDraw < 32) return
      lastDraw = now; dirty = false
      rollFigure(dt)
      draw(now)
    }

    /* ----- HTML above the canvas: names of the rooms, instruments, readout */
    // The names of the rooms as buttons at their columns (they move with the camera): tapping one chooses the room.
    function drawLabels(force) {
      if (!M) return
      const sig = [cam.yaw, cam.el, cam.zoom, cam.tx, cam.ty, shift, W, Ht].map(v => v.toFixed(3)).join()
      if (force || labels.childElementCount !== M.faces.filter(f => f.key).length) {
        const chosen = selFace()
        labels.innerHTML = M.faces.filter(f => f.key).map(f => {
          const row = roomRow(f.key), t = row && row.temperature
          return `<button type="button" class="sp-lb ${f === chosen ? 'sel' : chosen ? 'dim' : ''}" data-sp-room="${HO.esc(f.key)}" aria-pressed="${f === chosen}">
            <span>${HO.esc(f.name)}</span>${t != null ? `<b>${HO.temp(t, true)}</b>` : ''}</button>`
        }).join('')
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
      HO.setHTML(floorsBox, list.length < 2 ? '' : `<div class="seg" role="group" aria-label="Stockwerk">${list.slice().reverse().map(f =>
        `<button type="button" data-sp-floor="${HO.esc(f.id)}" class="${f === M.floor ? 'active' : ''}" aria-pressed="${f === M.floor}" title="${HO.esc(f.label)}">${HO.esc(f.short)}</button>`).join('')}</div>`)
    }
    // A hint when the data lines are missing: ComfyOS has no place on the plan yet.
    function drawHint() {
      const missing = M && !M.nodes[HO.hubs.CORE]
      hint.classList.toggle('hidden', !missing)
      if (missing) hint.textContent = 'Für die Datenwege: „ComfyOS“ und deine Hubs im Grundriss-Editor platzieren.'
    }

    /* ----- what travels */
    const nodeOf = id => M ? M.nodes[id] || M.memberOf[id] || null : null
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
      if (!n) return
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
      if (m.ev === 'run') { pulse(M.nodes[HO.hubs.CORE], 'soll'); if (flow) note({ flow: flow.name }) }
      if (m.ev !== 'step' || !flow || !m.node) return
      const node = (flow.nodes || []).find(x => x.id === m.node)
      devicesIn(node, 0, []).slice(0, 8).forEach(id => send(nodeOf(id), false, 'soll'))
    }
    // A live message of the home: a report or a press travels up, a command down, a flow lights up.
    function signal(m) {
      if (!M || !m) return
      if (m.type === 'flow') return flowSignal(m)
      const n = nodeOf(m.id), now = performance.now()
      if (n && n.via) hits.push({ at: Date.now(), hub: n.via })      // counted for the instrument "Netz"
      if (m.type === 'command') { arrive[m.id] = send(n, false, 'ok'); if (hold[m.id]) hold[m.id] = arrive[m.id]; note({ id: m.id, kind: 'command' }); seen[m.id] = now + 1500; return }
      if (now < (seen[m.id] || 0)) return        // the echo of an own command, or a device that reports in a burst
      seen[m.id] = now + 700
      if (m.type === 'button') pulse(n, 'text')
      send(n, true, m.type === 'button' ? 'text' : 'accent-text')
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
      gesture = { x: e.clientX, y: e.clientY, at: performance.now(), moved: 0, yaw: goal.yaw, el: goal.el, zoom: goal.zoom,
        span: ids.length > 1 ? dist(fingers[ids[0]], fingers[ids[1]]) : 0 }
      touched = performance.now()
    }
    // Dragging turns the scene and tilts it a little; two fingers zoom.
    function onMove(e) {
      if (!gesture || !fingers[e.pointerId]) return
      fingers[e.pointerId] = [e.clientX, e.clientY]
      const ids = Object.keys(fingers)
      touched = performance.now(); dirty = true
      if (ids.length > 1 && gesture.span) { goal.zoom = clamp(gesture.zoom * dist(fingers[ids[0]], fingers[ids[1]]) / gesture.span, 0.6, 2.8); gesture.moved = 99; return }
      const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y
      gesture.moved = Math.max(gesture.moved, Math.hypot(dx, dy))
      if (gesture.moved < 6) return
      goal.yaw = gesture.yaw + dx * 0.006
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
      select(pick(e.clientX - box.left, e.clientY - box.top))
    }
    // The wheel zooms.
    function onWheel(e) {
      e.preventDefault()
      goal.zoom = clamp(goal.zoom * Math.exp(-e.deltaY * 0.0012), 0.6, 2.8)
      touched = performance.now(); dirty = true
    }
    // Taps on the HTML of the scene: a room name, the floor switch, the buttons of the readout.
    function onClick(e) {
      const t = e.target.closest('[data-sp-room],[data-sp-close],[data-sp-floor],[data-sp-open],[data-sp-group]')
      if (!t || !M) return
      if (t.dataset.spRoom) return select(st.sel && st.sel.id === t.dataset.spRoom ? null : { type: 'room', id: t.dataset.spRoom })
      if (t.hasAttribute('data-sp-close')) return select(null)
      if (t.dataset.spFloor) { st.floorId = t.dataset.spFloor; st.sel = null; rebuild(true); if (opts.onFloor) opts.onFloor(st.floorId); return }
      if (t.dataset.spOpen) { const d = M.rowById[t.dataset.spOpen]; if (d && d.hub) HO.hubs.sheet(d); else if (d && opts.onDevice) opts.onDevice(d); return }
      const n = M.nodes['group:' + t.dataset.spGroup]
      if (n && opts.onGroup) opts.onGroup(n.group)
    }
    // Escape lifts the selection.
    function onKey(e) { if (e.key === 'Escape' && st.sel && !document.querySelector('.sheet-bg')) select(null) }

    /* ----- data */
    // Build the model anew if the plan, the floor or the set of devices changed, and bring the HTML up to date.
    function rebuild(force) {
      const key = modelKey(st)
      if (force || !M || st.planRef !== st.plan || key !== st.key) {
        st.planRef = st.plan; st.key = key
        M = build(st)
        st.floorId = M.floor.id
        packets.length = 0; pulses.length = 0
        if (!st.sel && performance.now() - touched > 8000) { cam = home(); goal = home() }
        fit()
        drawFloorSwitch(); drawHint(); drawLabels(true)
      } else {
        st.devices.concat(M.hubRows = HO.hubs.rows()).forEach(d => { M.rowById[d.id] = d })
        M.list.forEach(n => { if (n.group) n.rows = n.rows.map(r => M.rowById[r.id] || r); if (n.hubs) n.hubs = n.hubs.map(r => M.rowById[r.id] || r); n.d = M.rowById[n.d.id] || n.d })
        drawLabels(true)
      }
      drawRead(); drawInst()
      dirty = true
    }

    canvas.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('click', onClick)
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
        ['plan', 'devices', 'rooms', 'weather', 'geo', 'flows'].forEach(k => { if (data[k] !== undefined && data[k] !== null) st[k] = data[k] })
        rebuild(false)
      },
      signal,
      // Back to the view the scene opened with, nothing chosen.
      fit() { goal = home(); touched = performance.now(); select(null) },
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
