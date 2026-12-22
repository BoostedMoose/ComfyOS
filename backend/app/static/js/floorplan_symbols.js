/* ComfyOS – the symbol library (since 0.45.0 the one drawing of every fixture, piece of furniture and appliance).

   Every symbol is LAID OUT by a function (`draw`) for the size it is stretched to: solids with real heights and lines in
   space. The view "Spatial" projects these bodies, the floor plan shows them straight from above (`planSymbolShape`).

   Units: plan positions in drawing units – a box of 48 × 48 around (24, 24), front = bottom edge (the back of a sofa and
   the head of a bed are at the top) –, heights in cells (a wall is 3, a door 2.1; one cell is 24 units at size 1).

   Rules for a symbol (keep them when adding one):
   - `w`/`h` = the extent at rest (status dot, marks, selection frame), `round: true` for circular ones, `lamp` for a
     fixture. Keys are stored in floorplan.json (`devices[id].furniture`, `groups[].icon`) – never rename one, never
     change w, h or round.
   - Stretching changes the layout, never a shape: arms, backs, gaps, radii and round things keep their size; cushions,
     chairs, doors, burners change their number. `draw` gets the box it has to fill (x0, y0, x1, y1, W, H).
   - Three to seven telling features, at least 3 units apart: it must read at 24 pixels. Every solid stands on the floor
     or on another one, solids touch but never overlap.

   HO.planSymbols[key]               {label, group, w, h, round?, lamp?, portable?, grows?, glow?, svg}   svg = its top view at rest;
                                     portable = stands on furniture too; grows = its heights grow with its size (a car);
                                     glow = no fixture, but its `lights` shine while its device is on (an aquarium)
   HO.planSymbolGroups               [{label, keys}] in the order of the picker
   HO.planSymbolIcon(key)            a small picture for the picker
   HO.planSymbolVariant(key, id)     which look a plant with this id has (0 for all that look alike) – the optional last
                                     argument `variant` of the two functions below
   HO.planSymbolShape(key, ax, ay)   {parts: [{d, cls}], svg, w, h} – the top view; cls '' body, 'f' soft face, 'l' line,
                                     'k' ink mark, 'g' ground: hides the furniture it stands on. What a higher solid covers entirely is left out.
   HO.planSymbolBody(key, ax, ay)    {prims, lights, w, h, top}, lowest first:
     solid  {pts: [[x, y]…], z0, z1, tone, round, posts}   tone 'body' | 'soft' | 'mark'; z0 = z1 is a face lying on a
            body; posts = the corners that carry an upright edge (a rounded corner is several points, one post)
     line   {line: [[x, y, z]…], tone, face?, cord?}       face [x, y] = it lies on an upright side looking that way
            (a door, a handle; seen only from there, not from above); cord = it hangs from the ceiling;
            tube [ra, rb] = a cylinder or cone around the line from its first to its last point (a spotlight, a shade);
            leaf = a closed line that is a filled face, rib = its midrib
     lights {x, y, z, r} per outlet, or a line of light {slot: true, a, b, z, r}
     tone 'glass' = a tank one looks into; tank {x0, y0, x1, y1, z0, z1, n} = its water, for n fish (spatial_things.js)
     neck = the height of a floor lamp above which nothing is stretched when the lamp is set higher or lower
     low = its lowest height; ref = the height its place in the room is measured at, where that is not its first light
     A last argument `ups` (since 0.46, e.g. '01') says which outlets of a rail of spots point upwards, in turn; a slot has
     `rise` = the height of its profile.
   HO.planSymbolLimits(key)          {size: [least, most], stretch: [least, most]} – a light bar gets thinner than the rest
   HO.planSymbolScale(key, entry)    {size, stretch} of a stored entry within them
   HO.planLoadBody(kind)             the same for an Objekt without a symbol
   HO.glyphPath(name)                Path2D of an icon of HO.iconPaths (box of 24) or null
   Results are remembered: never change one. */
(function (HO) {
  'use strict'
  const CEILING = 3                 // height of a wall in cells
  const REMEMBER = 400              // laid out symbols kept (a long editing session makes many)
  const LOOKS_OF = 6                // how many different plants of a kind there are
  const CLS = { body: '', soft: 'f', mark: 'k' }
  const fmt = v => String(Math.round(v * 100) / 100)
  // How many things of about `each` fit into a length (at least `min`).
  const count = (len, each, min) => Math.max(min || 1, Math.round(len / each))

  /* ---------- Outlines */

  // The outline through `corners` [x, y, radius] with rounded corners: {d (path data), pts (sampled), fine
  // (sampled closely, for the plan), posts, round}.
  function outline(corners) {
    const n = corners.length, cut = [], pts = [], posts = [], fine = []
    let d = '', sharp = false
    const side = i => { const a = corners[i], b = corners[(i + 1) % n]; return Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6 }
    for (let i = 0; i < n; i++) {
      const c = corners[i], p = corners[(i + n - 1) % n], q = corners[(i + 1) % n], lp = side((i + n - 1) % n), lq = side(i)
      const u = [(p[0] - c[0]) / lp, (p[1] - c[1]) / lp], v = [(q[0] - c[0]) / lq, (q[1] - c[1]) / lq]
      const turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])))
      cut.push({ c, u, v, lp, lq, turn, tan: Math.tan(turn / 2), t: (c[2] || 0) * Math.tan(turn / 2), left: u[0] * v[1] - u[1] * v[0] > 0 })
    }
    cut.forEach((k, i) => {
      // two corners share a side: both radii shrink when it is too short for them
      const f = Math.min(1, k.lp / (k.t + cut[(i + n - 1) % n].t || 1e-6), k.lq / (k.t + cut[(i + 1) % n].t || 1e-6))
      const t = k.t * f, r = k.tan > 1e-6 ? t / k.tan : 0, to = i ? 'L' : 'M'
      if (r < 0.05) { d += to + fmt(k.c[0]) + ' ' + fmt(k.c[1]); posts.push(pts.length); pts.push([k.c[0], k.c[1]]); fine.push(pts[pts.length - 1]); sharp = true; return }
      const a = [k.c[0] + k.u[0] * t, k.c[1] + k.u[1] * t], b = [k.c[0] + k.v[0] * t, k.c[1] + k.v[1] * t]
      d += `${to}${fmt(a[0])} ${fmt(a[1])}A${fmt(r)} ${fmt(r)} 0 0 ${k.left ? 0 : 1} ${fmt(b[0])} ${fmt(b[1])}`
      const far = r / Math.cos(k.turn / 2), mx = k.u[0] + k.v[0], my = k.u[1] + k.v[1], ml = Math.hypot(mx, my) || 1e-6
      const o = [k.c[0] + mx / ml * far, k.c[1] + my / ml * far], from = Math.atan2(a[1] - o[1], a[0] - o[0])
      const steps = Math.max(2, 2 * Math.ceil(k.turn / (r > 5 ? 0.8 : 1.6))), way = k.left ? -k.turn : k.turn
      if (r <= 5 && k.turn > 0.8) posts.push(pts.length + steps / 2)
      for (let j = 0; j <= steps; j++) { const w = from + way * j / steps; pts.push([o[0] + Math.cos(w) * r, o[1] + Math.sin(w) * r]) }
      for (let j = 0; j <= 10; j++) { const w = from + way * j / 10; fine.push([o[0] + Math.cos(w) * r, o[1] + Math.sin(w) * r]) }
    })
    return { d: d + 'Z', pts, fine, posts, round: !sharp && !posts.length }
  }
  // A circle as an outline.
  function circle(cx, cy, r) {
    const n = r > 7 ? 24 : r > 3 ? 16 : 10, pts = [], fine = [], R = fmt(r)
    for (let i = 0; i < n; i++) pts.push([cx + Math.cos(i / n * Math.PI * 2) * r, cy + Math.sin(i / n * Math.PI * 2) * r])
    for (let i = 0; i < 48; i++) fine.push([cx + Math.cos(i / 24 * Math.PI) * r, cy + Math.sin(i / 24 * Math.PI) * r])
    return { pts, fine, posts: [], round: true, d: `M${fmt(cx - r)} ${fmt(cy)}A${R} ${R} 0 1 1 ${fmt(cx + r)} ${fmt(cy)}A${R} ${R} 0 1 1 ${fmt(cx - r)} ${fmt(cy)}Z` }
  }
  // Numbers between 0 and 1 that are the same for the same seed.
  function dice(seed) {
    let a = (seed + 1) * 2654435761 >>> 0
    return () => { a = (a + 0x6D2B79F5) >>> 0; let v = Math.imul(a ^ (a >>> 15), 1 | a); v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v; return ((v ^ (v >>> 14)) >>> 0) / 4294967296 }
  }
  // The convex outline of points (clockwise as seen from above, as every outline here).
  function hull(points) {
    const s = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const half = list => { const out = []; for (const p of list) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p) } out.pop(); return out }
    return half(s).concat(half(s.slice().reverse()))
  }
  // The rim of a tube at one of its ends as points in space: a circle of radius r around p, across the way n.
  function rim(p, n, r, steps) {
    const l = Math.hypot(n[0], n[1]), e = l > 1e-4 ? [-n[1] / l, n[0] / l, 0] : [1, 0, 0]
    const f = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]], out = []
    for (let i = 0; i < steps; i++) { const c = Math.cos(i / steps * Math.PI * 2) * r, s = Math.sin(i / steps * Math.PI * 2) * r; out.push([p[0] + e[0] * c + f[0] * s, p[1] + e[1] * c + f[1] * s, p[2] + e[2] * c + f[2] * s]) }
    return out
  }
  const trail = pts => 'M' + pts.map(p => fmt(p[0]) + ' ' + fmt(p[1])).join('L')
  // Does the point lie in the polygon (or within a hair of its edge)?
  function inside(poly, x, y) {
    let hit = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j], dx = b[0] - a[0], dy = b[1] - a[1]
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < 0.06) return true
      if ((a[1] > y) !== (b[1] > y) && x < dx * (y - a[1]) / dy + a[0]) hit = !hit
    }
    return hit
  }

  /* ---------- The sheet a symbol is laid out on */

  // The drawing functions for a box of W × H units around (24, 24). Boxes are given by their edges.
  function sheet(W, H, variant, ups) {
    const s = { W, H, variant: variant || 0, ups: ups || '0', x0: 24 - W / 2, x1: 24 + W / 2, y0: 24 - H / 2, y1: 24 + H / 2, list: [], lights: [] }
    let at = null                                                       // turn of what is drawn right now (s.turned)
    const put = (x, y) => at ? [at.x + x * at.c - y * at.s, at.y + x * at.s + y * at.c] : [x, y]
    const solid = (o, z0, z1, tone) => { s.list.push({ d: o.d, fine: o.fine, prim: { pts: o.pts, z0, z1, tone: tone || 'body', round: o.round, posts: o.posts } }) }
    // any outline of [x, y, radius]
    s.shape = (corners, z0, z1, tone) => solid(outline(corners.map(c => put(c[0], c[1]).concat(c[2] || 0))), z0, z1, tone)
    s.box = (x0, y0, x1, y1, r, z0, z1, tone) => { if (x1 - x0 > 0.2 && y1 - y0 > 0.2) s.shape([[x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r]], z0, z1, tone) }
    s.disc = (cx, cy, r, z0, z1, tone) => { const p = put(cx, cy); solid(circle(p[0], p[1], r), z0, z1, tone) }
    // a line in space; `more`: face, cord
    s.line = (pts, tone, more) => {
      const line = pts.map(p => put(p[0], p[1]).concat(p[2]))
      s.list.push({ d: 'M' + line.map(p => fmt(p[0]) + ' ' + fmt(p[1])).join('L'), prim: Object.assign({ line, tone: tone || 'body' }, more) })
    }
    // a cylinder or cone from a to b (ends [x, y, z]) with the radii ra and rb; from above its end `show` ('a' or 'b') is
    // seen as a face
    s.tube = (a, b, ra, rb, show) => {
      const d = [b[0] - a[0], b[1] - a[1], (b[2] - a[2]) * 24], l = Math.hypot(d[0], d[1], d[2]) || 1, n = d.map(v => v / l), end = show === 'a' ? rim(a, n, ra, 24) : rim(b, n, rb, 24)
      const over = hull(rim(a, n, ra, 24).concat(rim(b, n, rb, 24)))
      s.list.push({ d: trail(over) + 'Z', cls: '', over, more: show ? [{ d: trail(end) + 'Z', cls: 'f', line: end }] : [], round: l && Math.abs(n[2]) > 0.99 ? [a[0], a[1], Math.max(ra, rb)] : null,
        prim: { line: [a, b], tone: 'body', tube: [ra, rb] } })
    }
    // a leaf that starts `from` units away from (x, y) in the direction `a` and bends on its way; `o`: len, wide, bend, z,
    // rise, droop (how far it hangs over), rib, full (where it is widest: small = near its stem), slits
    s.leaf = (x, y, a, from, o) => {
      const mid = [[x + Math.cos(a) * from, y + Math.sin(a) * from, o.z]], one = [], two = [], n = o.slits ? 20 : o.len > 5 ? 14 : 8
      const lift = u => o.z + o.rise * Math.sin(u * o.droop) / (o.droop > Math.PI / 2 ? 1 : Math.sin(o.droop))
      for (let i = 1; i <= n; i++) { const u = i / n, w = a + o.bend * u, q = mid[i - 1]; mid.push([q[0] + Math.cos(w) * o.len / n, q[1] + Math.sin(w) * o.len / n, lift(u)]) }
      for (let i = 1; i < n; i++) {
        const u = i / n, w = a + o.bend * u, q = mid[i], v = Math.sin(Math.PI * Math.pow(u, o.full || 0.8)) * o.wide * (o.slits && (i === 7 || i === 11 || i === 15) ? 0.4 : 1)
        one.push([q[0] - Math.sin(w) * v, q[1] + Math.cos(w) * v, q[2] - v * 0.012]); two.push([q[0] + Math.sin(w) * v, q[1] - Math.cos(w) * v, q[2] - v * 0.012])
      }
      const line = [mid[0]].concat(one, [mid[n]], two.reverse(), [mid[0]]), rib = o.rib ? mid.slice(0, Math.ceil(n * 0.8)) : null
      s.list.push({ d: trail(line) + 'Z', cls: '', more: rib ? [{ d: trail(rib), cls: 'l', line: rib }] : [], prim: { line, tone: 'body', leaf: true, rib } })
    }
    // something only the plan shows (a fish that swims in Spatial)
    s.flat = (d, cls, z) => { s.list.push({ d, cls, only: true, prim: { line: [[24, 24, z == null ? 9 : z]], tone: 'mark' } }) }
    // a line on the front side (a door, a drawer, a handle)
    s.front = (pts, y) => s.line(pts.map(p => [p[0], y == null ? s.y1 : y, p[1]]), 'body', { face: [0, 1] })
    // a circle or an arc lying at the height z
    s.arc = (cx, cy, r, from, to, z, tone) => {
      const n = Math.max(4, Math.round(Math.abs(to - from) / 0.35)), pts = []
      for (let i = 0; i <= n; i++) { const t = from + (to - from) * i / n; pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r, z]) }
      s.line(pts, tone)
    }
    // the stem of a leaf
    s.stem = pts => { s.line(pts); s.list[s.list.length - 1].stem = true }
    s.legs = (x0, y0, x1, y1, z) => { for (const p of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) s.line([[p[0], p[1], 0], [p[0], p[1], z]]) }
    // draw `fn` around the origin, turned by `deg` and moved to (x, y)
    s.turned = (x, y, deg, fn) => { const a = deg * Math.PI / 180; at = { x, y, c: Math.cos(a), s: Math.sin(a) }; fn(); at = null }
    // `n` equal pieces between a and b with a gap between them: fn(from, to, number)
    s.row = (a, b, n, gap, fn) => { const w = (b - a - gap * (n - 1)) / n; for (let i = 0; i < n; i++) fn(a + i * (w + gap), a + i * (w + gap) + w, i) }
    s.light = (x, y, z, r) => { s.lights.push({ x, y, z, r }) }
    s.cord = (x, y, z) => s.line([[x, y, z], [x, y, CEILING]], 'body', { cord: true })
    // doors on the front between two heights: the joints and a handle each
    s.doors = (x0, x1, y, z0, z1, n) => s.row(x0, x1, n, 0, (a, b, i) => {
      if (i) s.front([[a, z0], [a, z1]], y)
      const h = n > 1 && i % 2 ? a + 1.6 : b - 1.6, m = (z0 + z1) / 2, l = Math.min(0.16, (z1 - z0) / 5)
      s.front([[h, m - l], [h, m + l]], y)
    })
    // drawers on the front: joints and level handles
    s.drawers = (x0, x1, y, z0, z1, n) => s.row(z0, z1, n, 0, (a, b, i) => {
      if (i) s.front([[x0, a], [x1, a]], y)
      const m = (x0 + x1) / 2, l = Math.min(3, (x1 - x0) / 5), z = b - (b - a) * 0.35
      s.front([[m - l, z], [m + l, z]], y)
    })
    return s
  }

  /* ---------- Parts several symbols share */

  // A chair at (x, y), its back at the top before it is turned by `deg`: `w` wide, `d` deep.
  function chair(s, x, y, deg, w, d) {
    s.turned(x, y, deg, () => {
      const l = w / 2, t = d / 2
      s.legs(-l + 0.8, -t + 0.8, l - 0.8, t - 0.8, 0.52)
      s.box(-l, -t, l, -t + 1.8, 0.9, 0.52, 1.08)
      s.box(-l + 0.3, -t + 1.8, l - 0.3, t, 1.6, 0.52, 0.6, 'soft')
    })
  }
  // Chairs along a level side from a to b, around the line y.
  function chairs(s, a, b, y, deg) {
    const n = Math.max(1, Math.floor((b - a + 3) / 13))
    s.row(a, b, n, 0, (p, q) => chair(s, (p + q) / 2, y, deg, 8, 5.6))
  }
  // Seat cushions between the edges, about as wide as deep; on a long sofa a little wider.
  function cushions(s, x0, y0, x1, y1) {
    const w = x1 - x0, h = y1 - y0
    if (w >= h || h < 26) s.row(x0, x1, count(w, Math.min(24, Math.max(14, Math.min(h, 18)) + w / 60)), 0.9, (a, b) => s.box(a, y0, b, y1, 2.2, 0.34, 0.6, 'soft'))
    else s.row(y0, y1, count(h, Math.max(20, Math.min(30, w))), 0.9, (a, b) => s.box(x0, a, x1, b, 2.2, 0.34, 0.6, 'soft'))
  }
  // A sofa or an armchair: back, arms, base and cushions.
  function seat(s, arm, back) {
    const y = s.y0 + back
    s.box(s.x0, s.y0, s.x1, y, 2.4, 0, 1.02)
    s.box(s.x0, y, s.x0 + arm, s.y1, 1.8, 0, 0.76); s.box(s.x1 - arm, y, s.x1, s.y1, 1.8, 0, 0.76)
    s.box(s.x0 + arm, y, s.x1 - arm, s.y1 - 1, 1, 0, 0.34)
    cushions(s, s.x0 + arm + 0.5, y + 0.5, s.x1 - arm - 0.5, s.y1 - 0.4)
  }
  // A bed: head board, frame, mattress, pillows, blanket with its fold.
  function bed(s, each) {
    const x0 = s.x0, x1 = s.x1, y = s.y0 + 3, fold = y + 12.5, n = count(s.W - 4, each)
    s.box(x0, s.y0, x1, y, 1.4, 0, 1.2)
    s.box(x0, y, x1, s.y1, 2, 0, 0.34)
    s.box(x0 + 1.2, y + 0.6, x1 - 1.2, s.y1 - 1.2, 2, 0.34, 0.6)
    s.row(x0 + 2.8, x1 - 2.8, n, 1.8, (a, b) => s.box(a, y + 2, b, y + 9.4, 2.4, 0.6, 0.74, 'soft'))
    s.box(x0 + 0.6, fold, x1 - 0.6, s.y1 - 0.6, 2, 0.6, 0.68)
    s.box(x0 + 0.6, fold, x1 - 0.6, fold + 4, 1.4, 0.68, 0.72, 'soft')
  }
  // A white box of the household: body, plinth and the panel at its front.
  function appliance(s, z) {
    s.box(s.x0, s.y0, s.x1, s.y1, 2.4, 0, z)
    s.front([[s.x0 + 1, z - 0.18], [s.x1 - 1, z - 0.18]])
  }
  // A round window on the front of a machine, `r` in units.
  function porthole(s, x, z, r) {
    const pts = []
    for (let i = 0; i <= 16; i++) pts.push([x + Math.cos(i / 8 * Math.PI) * r, z + Math.sin(i / 8 * Math.PI) * r / 24])
    s.front(pts)
  }
  // Four burners around (x, y).
  const burners = (s, x, y, d, z) => { for (const p of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.disc(x + p[0] * d, y + p[1] * d, p[0] * p[1] > 0 ? 3.7 : 3, z, z, 'soft') }
  // A tap at the back of a basin: its foot and its spout, `d` = the way it looks (1 down, -1 up).
  function tap(s, x, y, z, d) {
    s.disc(x, y, 1.1, z, z + 0.04, 'mark')
    s.line([[x, y, z], [x, y, z + 0.26], [x, y + d * 3.4, z + 0.22]])
  }
  const GOLDEN = 2.39996
  // A pot at (x, y): `r` wide, `z` high, with its earth.
  function pot(s, x, y, r, z) { s.disc(x, y, r, 0, z); s.disc(x, y, r - 1.3, z, z, 'soft') }
  // A pot plant: leaves around the stem at the golden angle, each with a length, width, bend and lean of its own – the
  // long ones low and hanging over, the young ones upright in the middle.
  function plant(s, x, y, seed) {
    const rnd = dice(seed), n = 10, turn = rnd() * 6.3, z = 0.5, weak = 2 + Math.floor(rnd() * 3)
    pot(s, x, y, 7.3, z)
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), a = turn + i * GOLDEN + (rnd() - 0.5) * 1.5, from = 4 - u * 2.8 + rnd() * 1.6
      const len = Math.min(16.4 - from, (13 - u * 7.4) * (i === weak ? 0.55 : 0.68 + rnd() * 0.6)), rise = 0.3 + u * 0.55 + rnd() * 0.12, up = z + 0.06 + u * 0.2
      s.stem([[x + Math.cos(a) * 0.8, y + Math.sin(a) * 0.8, z], [x + Math.cos(a) * from, y + Math.sin(a) * from, up]])
      s.leaf(x, y, a, from, { len, wide: 1 + len * (0.13 + rnd() * 0.07), bend: (rnd() - 0.5) * 2.1, z: up, rise, droop: 2.7 - u * 1.2 - rnd() * 0.3, rib: len > 8.6 })
    }
  }
  // A monstera: few large slit leaves on long stems, in tiers.
  function monstera(s, x, y, seed) {
    const rnd = dice(seed + 40), n = 7, turn = rnd() * 6.3, z = 0.55
    pot(s, x, y, 6.2, z)
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), a = turn + i * GOLDEN + (rnd() - 0.5) * 1.5, len = (13 - u * 3.6) * (0.74 + rnd() * 0.36), from = Math.max(0.6, Math.min(17.4 - len, 7.4 - u * 6.6 + rnd() * 1.6)), top = 0.85 + u * 0.95 + rnd() * 0.12
      s.stem([[x, y, z], [x + Math.cos(a) * from * 0.45, y + Math.sin(a) * from * 0.45, z + (top - z) * 0.72], [x + Math.cos(a) * from, y + Math.sin(a) * from, top]])
      s.leaf(x, y, a, from, { len, wide: len * 0.46, bend: (rnd() - 0.5) * 1.1, z: top, rise: 0.06, droop: 2.9, rib: true, full: 0.5, slits: true })
    }
  }
  // A small succulent: a dense rosette, its leaves shorter and steeper towards the middle.
  function succulent(s, x, y, seed) {
    const rnd = dice(seed + 80), n = 13, turn = rnd() * 6.3
    pot(s, x, y, 5.4, 0.24)
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), a = turn + i * GOLDEN + (rnd() - 0.5) * 0.35, len = (6.2 - u * 3.8) * (0.88 + rnd() * 0.24)
      s.leaf(x, y, a, 0.5, { len, wide: 0.7 + len * 0.17, bend: (rnd() - 0.5) * 0.4, z: 0.25 + u * 0.03, rise: 0.07 + u * 0.17, droop: 1.5, full: 1.15 })
    }
  }
  // Plants side by side in a wide or deep box of cells about `each` units large.
  function garden(s, each, fn) {
    const nx = Math.max(1, Math.floor(s.W / each + 0.25)), ny = Math.max(1, Math.floor(s.H / each + 0.25))
    s.row(s.x0, s.x1, nx, 0, (a, b, i) => s.row(s.y0, s.y1, ny, 0, (c, d, j) => fn(s, (a + b) / 2, (c + d) / 2, s.variant * 7 + i * 3 + j * 5)))
  }
  // A line of light: a flat profile `2 * t` thick with round ends, its diffuser and the light along its longer side.
  function lightBar(s, t, z) {
    const y0 = 24 - t, y1 = 24 + t, level = s.W >= 2 * t, r = Math.min(t, s.W / 2), i = r * 0.35, rise = 0.0625
    s.box(s.x0, y0, s.x1, y1, r, z, z + rise)
    s.box(s.x0 + i, y0 + i, s.x1 - i, y1 - i, r - i, z + rise, z + rise, 'soft')
    s.lights.push({ slot: true, a: level ? [s.x0 + r, 24] : [24, y0 + r], b: level ? [s.x1 - r, 24] : [24, y1 - r], z, r, rise })
  }
  const LOOKS = [-0.42, 0.24, 0.55, -0.16, 0.36, -0.55]           // how far each head is turned to the side
  // One spot at (x, y): a short cylinder on a joint that looks the way (c, d), its light in its mouth. It hangs below
  // the height z0, or – shining upwards – stands on z1.
  function spotHead(s, x, y, c, d, z0, z1, up) {
    const z = v => up ? z1 + v : z0 - v, at = (u, v) => [x + c * u, y + d * u, z(v)], ends = [z(0), z(0.06)]
    s.disc(x, y, 1.3, Math.min(ends[0], ends[1]), Math.max(ends[0], ends[1]), 'soft'); s.line([[x, y, z(0.06)], at(1.2, 0.12)])
    s.tube(at(1.2, 0.08), at(7, 0.34), 3.1, 3.9, 'b')
    s.light(at(6.8, 0)[0], at(6.8, 0)[1], z(0.33), 3)
  }
  // Spots on a slim rail: at least `min` heads, more once they would stand too far apart; rows of rails in a deep box.
  // Each head looks its own way. A head that shines upwards (`s.ups`) stands on the rail, which then hangs lower.
  function spots(s, min) {
    const e = 6, n = Math.max(min, Math.ceil((s.W - 2 * e) / 34) + 1), rows = Math.max(1, Math.floor(s.H / 26)), some = s.ups.indexOf('1') >= 0
    const rail = some ? 2.5 : 2.92
    if (some) s.ref = s.ups.indexOf('0') < 0 ? rail : rail - 0.33
    s.row(s.y0, s.y1, rows, 0, (a, b) => {
      const y = (a + b) / 2 - 3.9
      s.box(s.x0, y - 1.5, s.x1, y + 1.5, 1.2, rail, rail + 0.08)
      for (let i = 0; i < n; i++) {
        const t = LOOKS[i % LOOKS.length], x = s.x0 + e + (s.W - 2 * e) * i / (n - 1), up = s.ups[s.lights.length % s.ups.length] === '1'
        spotHead(s, x, y, Math.sin(t), Math.cos(t), rail, rail + 0.08, up)
      }
    })
  }
  // Three spots on a round plate at the ceiling, at thirds of a turn, each looking outwards – the first to the front.
  // Stretched, the plate gets long and the heads move apart. A head that shines upwards stands on the plate, which then
  // hangs lower.
  function spotRing(s) {
    const r = 9, out = 11.5, some = s.ups.indexOf('1') >= 0, plate = some ? 2.5 : 2.9, top = plate + 0.1
    if (some) s.ref = s.ups.indexOf('0') < 0 ? plate : plate - 0.33
    s.box(s.x0 + r, s.y0 + r, s.x1 - r, s.y1 - r, r, plate, top)
    s.disc(24, 24, 2.4, top, top, 'soft')
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + i / 3 * TAU, c = Math.cos(a), d = Math.sin(a), up = s.ups[i % s.ups.length] === '1'
      spotHead(s, 24 + c * (s.W / 2 - out), 24 + d * (s.H / 2 - out), c, d, plate, top, up)
    }
  }

  /* ---------- The symbols */

  const TAU = Math.PI * 2
  HO.planSymbols = {
    // light
    'ceiling-lamp': { label: 'Deckenleuchte', group: 'Licht', w: 22, h: 22, round: true, lamp: 'ceiling', draw(s) {
      const r = 11, l = Math.max(s.W, s.H) / 2 - r, level = s.W >= s.H, i = 4.6
      s.box(s.x0, s.y0, s.x1, s.y1, r, 2.86, 2.98)
      for (const e of [-1, 1]) for (const f of [-1, 1]) {
        const at = q => { const u = e * (l + q * 0.707), v = f * q * 0.707; return level ? [24 + u, 24 + v, 2.98] : [24 + v, 24 + u, 2.98] }
        s.line([at(r - i), at(r)])
      }
      s.box(s.x0 + i, s.y0 + i, s.x1 - i, s.y1 - i, r - i, 2.98, 2.98, 'soft')
      if (l < 3) s.light(24, 24, 2.86, r)
      else s.lights.push({ slot: true, a: level ? [24 - l, 24] : [24, 24 - l], b: level ? [24 + l, 24] : [24, 24 + l], z: 2.86, r })
    } },
    pendant: { label: 'Pendelleuchte', group: 'Licht', w: 24, h: 24, round: true, lamp: 'bulb', draw(s) {
      const level = s.W >= s.H, n = Math.max(1, Math.floor((level ? s.W : s.H) / 24 + 0.25)), l = (level ? s.W : s.H) / 2
      s.row(24 - l, 24 + l, n, 0, (a, b) => {
        const c = (a + b) / 2, x = level ? c : 24, y = level ? 24 : c
        s.disc(x, y, 12, 2.3, 2.4); s.disc(x, y, 8, 2.4, 2.52); s.disc(x, y, 3, 2.52, 2.64, 'soft')
        s.cord(x, y, 2.64); s.light(x, y, 2.3, 12)
      })
    } },
    'floor-lamp': { label: 'Stehlampe', group: 'Licht', w: 36, h: 36, lamp: 'floor', draw(s) {
      // an arc lamp: a weighted foot, a fine curve and the shade at its end
      const fx = s.x0 + 6, fy = s.y1 - 6, x = s.x1 - 10, y = s.y0 + 10, l = Math.hypot(x - fx, y - fy), low = [], high = []
      for (let i = 0; i <= 18; i++) {
        const u = i / 18, q = Math.pow(u, 1.9), w = Math.sin(u * Math.PI) * 3.4, z = 0.12 + 2.1 * Math.sin(u * 1.85), p = [fx + (x - fx) * q + (y - fy) / l * w, fy + (y - fy) * q - (x - fx) / l * w, z]
        if (z < 1.96 || u < 0.5) low.push(p); else { if (!high.length) low.push(p); high.push(p) }
      }
      s.disc(fx, fy, 5.6, 0, 0.07); s.disc(fx, fy, 2.2, 0.07, 0.12, 'mark')
      s.line(low); s.line(high.concat([[x, y, 1.92]]))
      s.tube([x, y, 1.56], [x, y, 1.92], 10, 6.6, 'b')
      s.light(x, y, 1.64, 8); s.neck = 1.3
    } },
    'tripod-lamp': { label: 'Stehlampe (Dreibein)', group: 'Licht', w: 28, h: 28, lamp: 'floor', draw(s) {
      // three splayed legs that show below a fabric shade with a ring at its top and its bottom
      const z = 1.3
      s.disc(24, 24, 4.2, 0.62, 0.66)
      for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i / 3 * TAU, c = Math.cos(a), q = Math.sin(a); s.line([[24 + c * 14, 24 + q * 14, 0], [24 + c * 1.6, 24 + q * 1.6, z]]); s.disc(24 + c * 13, 24 + q * 13, 1, 0, 0.03, 'mark') }
      s.disc(24, 24, 1.8, z, z + 0.06); s.line([[24, 24, z + 0.06], [24, 24, 1.78]])
      s.tube([24, 24, 1.44], [24, 24, 1.94], 9.4, 7, 'b')
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i / 3 * TAU; s.line([[24, 24, 1.95], [24 + Math.cos(a) * 7, 24 + Math.sin(a) * 7, 1.95]]) }
      s.light(24, 24, 1.6, 7); s.neck = z
    } },
    'table-lamp': { label: 'Tischlampe', group: 'Licht', w: 18, h: 18, round: true, lamp: 'floor', portable: true, draw(s) {
      s.disc(24, 24, 4.5, 0, 0.05); s.line([[24, 24, 0.05], [24, 24, 0.36]])
      s.disc(24, 24, 9, 0.36, 0.66); s.disc(24, 24, 4, 0.66, 0.66, 'soft')
      for (let i = 0; i < 8; i++) { const c = Math.cos(i / 8 * TAU), q = Math.sin(i / 8 * TAU); s.line([[24 + c * 5.6, 24 + q * 5.6, 0.66], [24 + c * 9, 24 + q * 9, 0.66]]) }
      s.light(24, 24, 0.42, 9)
    } },
    'wall-lamp': { label: 'Wandleuchte', group: 'Licht', w: 20, h: 15, lamp: 'bulb', draw(s) {
      const n = count(s.W, 34)
      s.row(s.x0, s.x1, n, 0, (a, b) => {
        const x = (a + b) / 2, y = s.y0
        s.box(x - 5, y, x + 5, y + 2.2, 0.8, 1.9, 2.4); s.box(x - 1.2, y + 2.2, x + 1.2, y + 4, 0, 2.1, 2.16)
        s.shape([[x - 10, y + 4, 1.5], [x + 10, y + 4, 1.5], [x + 10, y + 15, 10], [x - 10, y + 15, 10]], 1.98, 2.3)
        s.shape([[x - 5.6, y + 6.4, 0.8], [x + 5.6, y + 6.4, 0.8], [x + 5.6, y + 12.4, 5.6], [x - 5.6, y + 12.4, 5.6]], 2.3, 2.3, 'soft')
        s.light(x, y + 9, 1.98, 6)
      })
    } },
    'light-bar': { label: 'Lichtleiste', group: 'Licht', w: 40, h: 21, lamp: 'bar', draw(s) {
      lightBar(s, 1.75 * s.H / 21, 2.5)     // (as thick as its height is set, whatever its length)
    } },
    'spot-2': { label: 'Spots (2er)', group: 'Licht', w: 36, h: 14, lamp: 'spots', grows: true, draw(s) { spots(s, 2) } },
    'spot-3': { label: 'Spots (3er)', group: 'Licht', w: 44, h: 13, lamp: 'spots', grows: true, draw(s) { spots(s, 3) } },
    'spot-round-3': { label: 'Spots (3er, rund)', group: 'Licht', w: 36, h: 36, round: true, lamp: 'spots', grows: true, draw(s) { spotRing(s) } },
    // living
    sofa: { label: 'Sofa', group: 'Wohnen', w: 40, h: 20, draw(s) { seat(s, 4.2, 5) } },
    'corner-sofa': { label: 'Ecksofa', group: 'Wohnen', w: 40, h: 34, draw(s) {
      // two wings with a depth of their own: the long side under the back, the other down the left edge
      const b = 5, a = 4.2, x = s.x0 + 21, y = s.y0 + 18, i = 0.5, top = 0.6
      s.box(s.x0, s.y0, s.x1, s.y0 + b, 2.4, 0, 1.02)
      s.box(s.x0, s.y0 + b, s.x0 + b, s.y1, 1.8, 0, 1.02)
      s.box(s.x1 - a, s.y0 + b, s.x1, y, 1.8, 0, 0.76)
      s.box(s.x0 + b, s.y1 - a, x, s.y1, 1.8, 0, 0.76)
      s.shape([[s.x0 + b, s.y0 + b, 0], [s.x1 - a, s.y0 + b, 0], [s.x1 - a, y - 1, 0], [x - 1, y - 1, 1], [x - 1, s.y1 - a, 0], [s.x0 + b, s.y1 - a, 0]], 0, 0.34)
      s.box(s.x0 + b + i, s.y0 + b + i, x - i, y - i, 2.2, 0.34, top, 'soft')
      const across = s.x1 - a - x, down = s.y1 - a - y
      s.row(x + 0.4, s.x1 - a - i, count(across, 15 + across / 60), 0.9, (p, q) => s.box(p, s.y0 + b + i, q, y - i, 2.2, 0.34, top, 'soft'))
      s.row(y + 0.4, s.y1 - a - i, count(down, 15 + down / 60), 0.9, (p, q) => s.box(s.x0 + b + i, p, x - i, q, 2.2, 0.34, top, 'soft'))
    } },
    armchair: { label: 'Sessel', group: 'Wohnen', w: 22, h: 22, draw(s) { seat(s, 4, 5) } },
    'coffee-table': { label: 'Couchtisch', group: 'Wohnen', w: 32, h: 19, draw(s) {
      s.legs(s.x0 + 2.4, s.y0 + 2.4, s.x1 - 2.4, s.y1 - 2.4, 0.44)
      s.box(s.x0, s.y0, s.x1, s.y1, 4, 0.44, 0.52)
      s.box(s.x0 + 5, s.y0 + 5, s.x0 + 12, s.y0 + 13.5, 0.6, 0.52, 0.56, 'soft')
      s.disc(s.x1 - 8, s.y1 - 7.5, 3.4, 0.52, 0.6, 'soft'); s.disc(s.x1 - 8, s.y1 - 7.5, 1.1, 0.6, 0.6, 'mark')
    } },
    sideboard: { label: 'Kommode', group: 'Wohnen', w: 40, h: 14, draw(s) {
      const n = count(s.W, 14)
      s.box(s.x0, s.y0, s.x1, s.y1, 1.6, 0, 0.98)
      s.row(s.x0, s.x1, n, 0, (a, b, i) => { if (i) s.front([[a, 0.05], [a, 0.93]]); s.drawers(a, b, s.y1, 0.05, 0.93, 3) })
      s.disc(s.x0 + 8, 24, 4.2, 0.98, 1.1, 'soft'); s.disc(s.x0 + 8, 24, 2, 1.1, 1.1)
      s.box(s.x1 - 15, 21, s.x1 - 5, 27, 0.6, 0.98, 1.04, 'soft'); s.box(s.x1 - 14, 21.8, s.x1 - 7, 26, 0.6, 1.04, 1.09)
    } },
    shelf: { label: 'Regal', group: 'Wohnen', w: 40, h: 12, draw(s) {
      const n = count(s.W - 2, 5.6), WIDE = [3.4, 2.4, 4, 2.8, 3.2], z = 1.75, y = s.y0 + 2
      s.box(s.x0, s.y0, s.x1, s.y1, 1, 0, z)
      for (let i = 1; i < 4; i++) s.front([[s.x0 + 1, z * i / 4], [s.x1 - 1, z * i / 4]])
      s.row(s.x0 + 2, s.x1 - 2, n, 1, (a, b, i) => {
        const w = Math.min(b - a, WIDE[i % 5] + 0.8)
        if (i % 6 !== 4) s.box(a, y, a + w, y + 6.6 + i % 3 * 0.6, 0.4, z, z + 0.26 + i % 4 * 0.03, i % 3 ? 'soft' : 'body')
        for (let k = 0; k < 4; k++) if ((i + k) % 4) s.front([[a + 1, z * k / 4 + 0.03], [a + 1, z * k / 4 + 0.32]])
      })
    } },
    fireplace: { label: 'Kamin', group: 'Wohnen', w: 34, h: 18, draw(s) {
      const x0 = s.x0, x1 = s.x1, y = s.y0 + 4.4, f = s.y1 - 4.5, m = 24
      s.box(x0 + 5, s.y0, x1 - 5, y, 0.6, 0, CEILING)
      s.box(x0 + 1.5, y, x0 + 7.5, f, 0.8, 0, 1.1); s.box(x1 - 7.5, y, x1 - 1.5, f, 0.8, 0, 1.1)
      s.box(x0, f, x1, s.y1, 1.2, 0, 0.1, 'soft')
      s.line([[x0 + 9.5, f - 1.6, 0.06], [x1 - 9.5, f - 4.4, 0.12]]); s.line([[x0 + 9.5, f - 4.4, 0.1], [x1 - 9.5, f - 1.6, 0.16]])
      s.shape([[m, y + 0.8, 0], [m + 2.6, y + 5, 1.8], [m, y + 7.6, 1.8], [m - 2.6, y + 5, 1.8]], 0.2, 0.45, 'mark')
      s.light(m, y + 4.6, 0.32, 5)
    } },
    plant: { label: 'Pflanze', group: 'Wohnen', w: 34, h: 34, round: true, grows: true, varies: true, draw(s) {
      garden(s, 34, plant)
    } },
    monstera: { label: 'Monstera', group: 'Wohnen', w: 36, h: 36, round: true, grows: true, varies: true, draw(s) { garden(s, 36, monstera) } },
    succulent: { label: 'Sukkulente', group: 'Wohnen', w: 14, h: 14, round: true, grows: true, varies: true, portable: true, draw(s) { garden(s, 14, succulent) } },
    // sleeping
    bed: { label: 'Doppelbett', group: 'Schlafen', w: 32, h: 38, draw(s) { bed(s, 14) } },
    'single-bed': { label: 'Einzelbett', group: 'Schlafen', w: 20, h: 38, draw(s) { bed(s, 16) } },
    nightstand: { label: 'Nachttisch', group: 'Schlafen', w: 16, h: 15, draw(s) {
      s.box(s.x0, s.y0, s.x1, s.y1, 1.8, 0, 0.62); s.drawers(s.x0, s.x1, s.y1, 0.04, 0.6, 2)
      s.box(s.x0 + 2.4, s.y0 + 3, s.x0 + 8, s.y0 + 11, 0.6, 0.62, 0.68, 'soft')
      s.disc(s.x1 - 4.4, s.y0 + 5, 2.2, 0.62, 0.76, 'soft')
    } },
    wardrobe: { label: 'Kleiderschrank', group: 'Schlafen', w: 40, h: 17, draw(s) {
      const z = 2.6, n = count(s.W - 6, 5.4, 2), y = s.y0 + 8
      s.box(s.x0, s.y0, s.x1, s.y1, 1.2, 0, z); s.doors(s.x0, s.x1, s.y1, 0.06, z - 0.04, Math.max(2, count(s.W, 13)))
      // from above the rail with its hangers, the sign of a wardrobe in every plan
      s.line([[s.x0 + 2, y, z], [s.x1 - 2, y, z]])
      s.row(s.x0 + 3, s.x1 - 3, n, 0, (a, b, i) => { const x = (a + b) / 2, t = [0.8, -0.6, 1.2, 0.2][i % 4]; s.line([[x - t, y - 5, z], [x + t, y + 5, z]]) })
    } },
    // eating and working
    table: { label: 'Esstisch', group: 'Essen und Arbeiten', w: 42, h: 32, draw(s) {
      const i = 6.2, x0 = s.x0 + i, x1 = s.x1 - i, y0 = s.y0 + i, y1 = s.y1 - i, n = Math.max(1, Math.floor((y1 - y0) / 14))
      s.legs(x0 + 1.6, y0 + 1.6, x1 - 1.6, y1 - 1.6, 0.86)
      s.box(x0, y0, x1, y1, 2.4, 0.86, 0.94)
      chairs(s, x0 + 1, x1 - 1, s.y0 + 2.8, 0); chairs(s, x0 + 1, x1 - 1, s.y1 - 2.8, 180)
      s.row(y0, y1, n, 0, (a, b) => { chair(s, s.x0 + 2.8, (a + b) / 2, -90, 8, 5.6); chair(s, s.x1 - 2.8, (a + b) / 2, 90, 8, 5.6) })
    } },
    'round-table': { label: 'Runder Tisch', group: 'Essen und Arbeiten', w: 36, h: 36, round: true, draw(s) {
      const i = 6.2, x0 = s.x0 + i, x1 = s.x1 - i, y0 = s.y0 + i, y1 = s.y1 - i, r = 11.8, dx = x1 - x0 - 2 * r, dy = y1 - y0 - 2 * r
      if (dx > 14 || dy > 14) { for (const e of [-1, 1]) s.line([[24 + e * dx / 2, 24 + e * dy / 2, 0], [24 + e * dx / 2, 24 + e * dy / 2, 0.86]]) }
      else { s.disc(24, 24, 5.5, 0, 0.05); s.line([[24, 24, 0.05], [24, 24, 0.86]]) }
      s.box(x0, y0, x1, y1, r, 0.86, 0.94)
      s.row(24 - dx / 2 - 4, 24 + dx / 2 + 4, Math.max(1, Math.floor((dx + 11) / 13)), 0, (a, b) => { chair(s, (a + b) / 2, s.y0 + 2.8, 0, 8, 5.6); chair(s, (a + b) / 2, s.y1 - 2.8, 180, 8, 5.6) })
      s.row(24 - dy / 2 - 4, 24 + dy / 2 + 4, Math.max(1, Math.floor((dy + 11) / 13)), 0, (a, b) => { chair(s, s.x0 + 2.8, (a + b) / 2, -90, 8, 5.6); chair(s, s.x1 - 2.8, (a + b) / 2, 90, 8, 5.6) })
    } },
    chair: { label: 'Stuhl', group: 'Essen und Arbeiten', w: 14, h: 15, draw(s) {
      s.row(s.x0, s.x1, count(s.W, 17), 0, (a, b) => s.row(s.y0, s.y1, count(s.H, 22), 0, (c, d) => chair(s, (a + b) / 2, (c + d) / 2, 0, 14, 15)))
    } },
    desk: { label: 'Schreibtisch', group: 'Essen und Arbeiten', w: 40, h: 30, draw(s) {
      const y1 = s.y1 - 12, z = 0.94, n = Math.max(1, Math.floor(s.W / 56)), k = s.y0 + 10.5
      s.legs(s.x0 + 1.6, s.y0 + 1.6, s.x1 - 1.6, y1 - 1.6, 0.86)
      s.box(s.x1 - 11, s.y0 + 2, s.x1 - 2.4, y1 - 1, 0.6, 0.06, 0.86)
      s.box(s.x0, s.y0, s.x1, y1, 1.8, 0.86, z)
      s.row(s.x0, s.x1, n, 0, (a, b) => {
        const x = (a + b) / 2
        s.box(x - 3.5, s.y0 + 2, x + 3.5, s.y0 + 5, 0.8, z, z + 0.04, 'soft')
        s.box(x - 9.5, s.y0 + 2.8, x + 9.5, s.y0 + 4.8, 0.9, z + 0.1, z + 0.62, 'mark')
        s.box(x - 7, k, x + 5, k + 4.2, 1, z, z + 0.03, 'soft'); s.box(x + 7, k + 0.4, x + 9.4, k + 4, 1.2, z, z + 0.04, 'soft')
        // the office chair: a star foot, a column, seat and back
        const c = s.y1 - 6.5
        s.disc(x, c, 4, 0, 0.06); s.line([[x, c, 0.06], [x, c, 0.5]])
        s.box(x - 5.4, c - 5, x + 5.4, c + 4, 2.8, 0.5, 0.62, 'soft'); s.box(x - 5, c + 4, x + 5, c + 6.4, 1.2, 0.62, 1.2)
      })
    } },
    // kitchen
    counter: { label: 'Küchenzeile', group: 'Küche', w: 44, h: 17, draw(s) {
      const z = 1.12, y = 24, wide = s.W > 34, b = s.x0 + 2.6
      s.box(s.x0, s.y0, s.x1, s.y1 - 0.8, 0.8, 0, 1.06); s.doors(s.x0, s.x1, s.y1 - 0.8, 0.1, 1.04, count(s.W, 14))
      s.box(s.x0, s.y0, s.x1, s.y1, 1.2, 1.06, z)
      s.box(b, y - 5, b + 12, y + 5.6, 2, z, z, 'soft'); s.disc(b + 6, y + 0.4, 1, z, z, 'mark'); tap(s, b + 6, y - 6.6, z, 1)
      if (wide) burners(s, s.x1 - 10, y, 4, z)
      if (s.W > 60) s.box(b + 16, y - 4, b + 26, y + 4, 1, z, z + 0.04, 'soft')
    } },
    'kitchen-island': { label: 'Kochinsel', group: 'Küche', w: 42, h: 30, draw(s) {
      const z = 1.12, y = s.y1 - 10
      s.box(s.x0 + 1.4, s.y0 + 1, s.x1 - 1.4, y - 3.4, 0.8, 0, 1.06)
      s.box(s.x0, s.y0, s.x1, y, 1.8, 1.06, z)
      burners(s, s.x0 + 10.5, (s.y0 + y) / 2, 4, z)
      s.box(s.x1 - 17, (s.y0 + y) / 2 - 4, s.x1 - 6, (s.y0 + y) / 2 + 5, 2, z, z, 'soft'); tap(s, s.x1 - 11.5, (s.y0 + y) / 2 - 6.4, z, 1)
      s.row(s.x0 + 2, s.x1 - 2, count(s.W - 4, 13), 0, (a, b) => {
        const x = (a + b) / 2, c = s.y1 - 4.4
        s.disc(x, c, 2.8, 0, 0.04); s.line([[x, c, 0.04], [x, c, 0.76]]); s.disc(x, c, 4.4, 0.76, 0.84, 'soft')
      })
    } },
    stove: { label: 'Herd', group: 'Küche', w: 24, h: 24, draw(s) {
      appliance(s, 1.1)
      const n = Math.max(2, Math.floor(s.W / 11.5)), m = Math.max(2, Math.floor((s.H - 2) / 11))
      s.row(s.x0 + 1, s.x1 - 1, n, 0, (a, b, i) => s.row(s.y0 + 0.6, s.y1 - 2.6, m, 0, (c, d, j) => s.disc((a + b) / 2, (c + d) / 2, (i + j) % 2 ? 3 : 3.9, 1.1, 1.1, 'soft')))
      s.row(s.x0 + 4, s.x1 - 4, 4, 0, (a, b) => s.disc((a + b) / 2, s.y1 - 2, 0.8, 1.1, 1.1, 'mark'))
      s.front([[s.x0 + 3, 0.2], [s.x1 - 3, 0.2], [s.x1 - 3, 0.7], [s.x0 + 3, 0.7], [s.x0 + 3, 0.2]]); s.front([[s.x0 + 4, 0.8], [s.x1 - 4, 0.8]])
    } },
    fridge: { label: 'Kühlschrank', group: 'Küche', w: 24, h: 25, draw(s) {
      const z = 2.25, n = count(s.W, 27), y = s.y1 - 3.8, c = (s.y0 + y) / 2, r = 5.6
      s.box(s.x0, s.y0, s.x1, y, 1.8, 0, z)
      s.row(s.x0, s.x1, n, 0.8, (a, b, i) => {
        s.box(a, y, b, s.y1, 1.2, 0.06, z, 'soft'); s.front([[a, 0.8], [b, 0.8]])
        const h = i % 2 ? a + 2.6 : b - 2.6
        s.front([[h, 1], [h, 1.6]]); s.front([[h, 0.45], [h, 0.7]])
      })
      for (let i = 0; i < 3; i++) { const u = Math.cos(i / 3 * Math.PI + Math.PI / 2) * r, v = Math.sin(i / 3 * Math.PI + Math.PI / 2) * r; s.line([[24 - u, c - v, z], [24 + u, c + v, z]]) }
    } },
    dishwasher: { label: 'Spülmaschine', group: 'Küche', w: 24, h: 24, draw(s) {
      appliance(s, 1.06)
      s.line([[s.x0, s.y1 - 5, 1.06], [s.x1, s.y1 - 5, 1.06]]); s.line([[21, s.y1 - 2.5, 1.06], [27, s.y1 - 2.5, 1.06]], 'mark')
      const c = (s.y0 + s.y1 - 5) / 2
      // a plate between knife and fork
      s.row(s.x0, s.x1, count(s.W, 24), 0, (a, b) => {
        const x = (a + b) / 2
        s.disc(x, c, 5.8, 1.06, 1.06, 'soft'); s.disc(x, c, 3, 1.06, 1.06)
        for (const e of [-1, 1]) s.line([[x + e * 8.8, c - 4.4, 1.06], [x + e * 8.8, c + 4.4, 1.06]])
      })
      s.front([[s.x0 + 5, 0.8], [s.x1 - 5, 0.8]])
    } },
    coffee: { label: 'Kaffeemaschine', group: 'Küche', w: 20, h: 24, portable: true, draw(s) {
      const y = s.y1 - 9.6
      s.box(s.x0, s.y0, s.x1, y, 2.4, 0, 0.5)
      s.box(s.x0 + 3, s.y0 + 2.6, s.x1 - 3, s.y0 + 6.6, 1.2, 0.5, 0.56, 'soft')
      s.disc(s.x0 + 5, y - 3.4, 1, 0.5, 0.5, 'mark'); s.disc(s.x0 + 9, y - 3.4, 1, 0.5, 0.5, 'mark')
      s.box(s.x0 + 1.4, y, s.x1 - 1.4, s.y1, 1.6, 0, 0.06, 'soft')
      s.row(s.x0 + 2, s.x1 - 2, count(s.W - 4, 13), 0, (a, b) => { s.disc((a + b) / 2, y + 4.8, 3.1, 0.06, 0.22); s.disc((a + b) / 2, y + 4.8, 1.4, 0.22, 0.22, 'mark') })
    } },
    // bath and laundry
    bathtub: { label: 'Badewanne', group: 'Bad und Wäsche', w: 38, h: 20, draw(s) {
      const z = 0.7, level = s.W >= s.H
      s.box(s.x0, s.y0, s.x1, s.y1, 4.6, 0, z)
      s.box(s.x0 + 2.8, s.y0 + 2.8, s.x1 - 2.8, s.y1 - 2.8, 6.2, z, z, 'soft')
      s.disc(level ? s.x0 + 8 : 24, level ? 24 : s.y0 + 8, 1.2, z, z, 'mark')
      if (level) s.line([[s.x0 + 1.4, 24, z], [s.x0 + 1.4, 24, z + 0.2], [s.x0 + 5, 24, z + 0.18]]); else tap(s, 24, s.y0 + 1.4, z, 1)
    } },
    shower: { label: 'Dusche', group: 'Bad und Wäsche', w: 30, h: 30, draw(s) {
      const x = s.x0 + 8.5, y = s.y0 + 8.5, z = 2.3
      s.box(s.x0, s.y0, s.x1, s.y1, 1.8, 0, 0.08)
      s.line([[s.x0 + 1, s.y1 - 1, 0.08], [s.x1 - 1, s.y1 - 1, 0.08], [s.x1 - 1, s.y0 + 1, 0.08], [s.x1 - 1, s.y0 + 1, z], [s.x1 - 1, s.y1 - 1, z], [s.x0 + 1, s.y1 - 1, z], [s.x0 + 1, s.y1 - 1, 0.08]])
      s.line([[s.x1 - 1, s.y1 - 1, 0.08], [s.x1 - 1, s.y1 - 1, z]])
      s.disc(s.x1 - 7, s.y1 - 7, 1.5, 0.08, 0.08, 'mark')
      s.line([[s.x0 + 1.2, s.y0 + 1.2, 0.08], [s.x0 + 1.2, s.y0 + 1.2, z + 0.16], [x, y, z + 0.16], [x, y, z + 0.05]])
      s.disc(x, y, 4.8, z, z + 0.05, 'soft')
      for (const p of [[8.5, 1], [6, 6], [1, 8.5]]) s.line([[x + p[0] * 0.8, y + p[1] * 0.8, 0.08], [x + p[0] * 1.15, y + p[1] * 1.15, 0.08]])
    } },
    toilet: { label: 'Toilette', group: 'Bad und Wäsche', w: 17, h: 25, draw(s) {
      s.row(s.x0, s.x1, count(s.W, 26), 0, (a, b) => {
        const x = (a + b) / 2, y = s.y0 + 6.8, e = Math.min(s.y1, y + 24), egg = (i, r) => [[x - 6.6 + i, y + 1 + i, r * 0.55], [x + 6.6 - i, y + 1 + i, r * 0.55], [x + 6.6 - i, e - i, r], [x - 6.6 + i, e - i, r]]
        s.box(x - 8.4, s.y0, x + 8.4, y, 1.6, 0, 1.02); s.box(x - 2.4, s.y0 + 2.2, x + 2.4, s.y0 + 4.6, 1.1, 1.02, 1.02, 'mark')
        s.shape(egg(0, 6.6), 0, 0.52); s.shape(egg(2.6, 4), 0.52, 0.52, 'soft')
      })
    } },
    washbasin: { label: 'Waschbecken', group: 'Bad und Wäsche', w: 26, h: 18, draw(s) {
      const z = 1.06
      s.box(s.x0 + 1.4, s.y0, s.x1 - 1.4, s.y1 - 1.8, 0.8, 0.3, 0.94); s.box(s.x0, s.y0, s.x1, s.y1, 2.6, 0.94, z)
      s.drawers(s.x0 + 1.4, s.x1 - 1.4, s.y1 - 1.8, 0.3, 0.92, 2)
      s.row(s.x0, s.x1, count(s.W, 34), 0, (a, b) => {
        const x = (a + b) / 2, l = Math.min(10, (b - a) / 2 - 3)
        s.box(x - l, s.y0 + 5, x + l, s.y1 - 2.4, 5, z, z, 'soft'); s.disc(x, (s.y0 + s.y1) / 2 + 2.4, 1, z, z, 'mark'); tap(s, x, s.y0 + 2.6, z, 1)
      })
    } },
    washer: { label: 'Waschmaschine', group: 'Bad und Wäsche', w: 24, h: 24, draw(s) {
      const z = 1.06, y = s.y0 + 14.4
      appliance(s, z); porthole(s, 24, 0.44, 6.6); porthole(s, 24, 0.44, 4.4)
      // from above the sign of its front: drawer, dial, drum with water
      s.line([[s.x0 + 3.6, s.y0 + 3.4, z], [s.x0 + 10, s.y0 + 3.4, z]]); s.disc(s.x1 - 4.4, s.y0 + 3.6, 1.2, z, z, 'mark')
      s.disc(24, y, 7.2, z, z, 'soft')
      s.line([-4.8, -2.4, 0, 2.4, 4.8].map((u, i) => [24 + u, y + (i % 2 ? -1.1 : 1.1), z]))
    } },
    dryer: { label: 'Trockner', group: 'Bad und Wäsche', w: 24, h: 24, draw(s) {
      const z = 1.06, y = s.y0 + 14.4
      appliance(s, z); porthole(s, 24, 0.44, 6.6)
      s.line([[s.x1 - 10, s.y0 + 3.4, z], [s.x1 - 3.6, s.y0 + 3.4, z]]); s.disc(s.x0 + 4.4, s.y0 + 3.6, 1.2, z, z, 'mark')
      s.disc(24, y, 7.2, z, z, 'soft'); for (const u of [-3, 0, 3]) s.line([[24 + u, y + 3.2, z], [24 + u - 0.9, y + 1.2, z], [24 + u + 0.9, y - 1.2, z], [24 + u, y - 3.2, z]])
    } },
    // media and technology
    tv: { label: 'Fernseher', group: 'Medien und Technik', w: 42, h: 13, draw(s) {
      const l = Math.min(s.W / 2 - 3.6, 60), y = s.y0 + 4, z = 0.5
      s.box(s.x0, s.y0, s.x1, s.y1, 2, 0, z); s.drawers(s.x0, s.x1, s.y1, 0.04, 0.46, 1)
      s.row(s.x0, s.x1, count(s.W, 14), 0, (a, b, i) => { if (i) s.front([[a, 0.04], [a, 0.46]]) })
      s.box(18, y - 1.4, 30, y + 4.6, 1.2, z, z + 0.04, 'soft'); s.box(22, y + 0.6, 26, y + 2.4, 0, z + 0.04, z + 0.14)
      s.box(24 - l, y, 24 + l, y + 2.8, 1.1, z + 0.14, z + 1.1, 'mark')
    } },
    soundbar: { label: 'Soundbar', group: 'Medien und Technik', w: 40, h: 9, portable: true, draw(s) {
      s.box(s.x0, s.y0, s.x1, s.y1, 4.5, 0, 0.16)
      s.row(s.x0 + 5, s.x1 - 5, count(s.W - 10, 6, 1), 0, (a, b) => s.disc((a + b) / 2, 24, 1.1, 0.16, 0.16, 'mark'))
    } },
    speaker: { label: 'Lautsprecher', group: 'Medien und Technik', w: 22, h: 22, draw(s) {
      const z = 1.15, n = count(s.W, 22), m = count(s.H, 22)
      s.box(s.x0, s.y0, s.x1, s.y1, 5, 0, z)
      s.row(s.x0, s.x1, n, 0, (a, b) => {
        const x = (a + b) / 2
        s.row(s.y0, s.y1, m, 0, (c, d) => { s.disc(x, (c + d) / 2, 6.8, z, z, 'soft'); s.disc(x, (c + d) / 2, 2, z, z, 'mark') })
        porthole(s, x, 0.42, 6); porthole(s, x, 0.42, 2); porthole(s, x, 0.88, 2.8)
      })
    } },
    hifi: { label: 'HiFi-Anlage', group: 'Medien und Technik', w: 40, h: 26, draw(s) {
      const z = 0.75, x = s.x0 + 14.5, y = 24, a = s.x1 - 6.5
      s.box(s.x0, s.y0, s.x1, s.y1, 2.4, 0, z)
      s.front([[s.x0 + 2, 0.4], [s.x1 - 2, 0.4]]); s.front([[s.x0 + 5, 0.2], [s.x1 - 5, 0.2]]); s.front([[s.x0 + 5, 0.58], [s.x1 - 12, 0.58]])
      s.disc(x, y, 9.8, z, z + 0.05, 'soft'); s.disc(x, y, 4, z + 0.05, z + 0.05); s.disc(x, y, 1.2, z + 0.05, z + 0.05, 'mark')
      if (s.W > 66) { s.disc(a - 18, y, 9.8, z, z + 0.05, 'soft'); s.disc(a - 18, y, 4, z + 0.05, z + 0.05); s.disc(a - 18, y, 1.2, z + 0.05, z + 0.05, 'mark') }
      s.disc(a, y - 7.6, 1.8, z, z + 0.1, 'mark'); s.line([[a, y - 7.6, z + 0.1], [a, y + 1, z + 0.1], [s.W > 66 ? a - 6 : Math.max(x + 6.4, a - 7), y + 6.6, z + 0.07]])
      s.line([[a - 2, y + 9, z], [a + 3, y + 9, z]])
    } },
    console: { label: 'Spielkonsole', group: 'Medien und Technik', w: 34, h: 16, portable: true, draw(s) {
      const x0 = s.x0, x1 = s.x1, y0 = s.y0, y1 = s.y1, z = 0.1
      s.shape([[x0 + 2, y0, 6], [x1 - 2, y0, 6], [x1 + 0.4, y1, 4.2], [x1 - 9, y1, 3], [x1 - 11.5, y1 - 5, 2], [x0 + 11.5, y1 - 5, 2], [x0 + 9, y1, 3], [x0 - 0.4, y1, 4.2]], 0, z)
      s.line([[x0 + 6, y0 + 6, z], [x0 + 11, y0 + 6, z]]); s.line([[x0 + 8.5, y0 + 3.5, z], [x0 + 8.5, y0 + 8.5, z]])
      s.disc(x1 - 10, y0 + 7.4, 1.25, z, z, 'mark'); s.disc(x1 - 6.8, y0 + 4.6, 1.25, z, z, 'mark')
    } },
    computer: { label: 'Computer', group: 'Medien und Technik', w: 29, h: 19, portable: true, draw(s) {
      const l = Math.min(s.W, 50) / 2, k = s.y1 - 7.4, n = s.W > 62 ? 2 : 1
      s.row(s.x0, s.x1, n, 2, (a, b) => {
        const x = (a + b) / 2, w = n > 1 ? (b - a) / 2 : l
        s.box(x - 5, s.y0 - 0, x + 5, s.y0 + 6.2, 1.4, 0, 0.04, 'soft'); s.box(x - 1.4, s.y0 + 0.6, x + 1.4, s.y0 + 1.6, 0, 0.04, 0.2)
        s.box(x - w, s.y0 + 1.6, x + w, s.y0 + 4.4, 1.2, 0.14, 0.76, 'mark')
      })
      s.box(24 - l, k, 24 + l - 8, s.y1, 1.6, 0, 0.05); s.line([[24 - l + 3, k + 2.6, 0.05], [24 + l - 11, k + 2.6, 0.05]]); s.line([[24 - l + 5, k + 5, 0.05], [24 + l - 13, k + 5, 0.05]])
      s.box(24 + l - 5.6, k + 0.4, 24 + l - 0.6, s.y1, 2.4, 0, 0.07, 'soft')
    } },
    printer: { label: 'Drucker', group: 'Medien und Technik', w: 28, h: 30, portable: true, draw(s) {
      const y0 = s.y0 + 6.4, y1 = s.y1 - 6.4, z = 0.42
      s.box(s.x0, y0, s.x1, y1, 2.6, 0, z)
      s.box(s.x0 + 5.4, s.y0, s.x1 - 5.4, y0, 0.8, 0.2, 0.34, 'soft'); s.box(s.x0 + 5, y1, s.x1 - 5, s.y1, 0.8, 0.06, 0.1, 'soft')
      s.line([[s.x0 + 5, y0 + 4, z], [s.x1 - 5, y0 + 4, z]]); s.line([[s.x0 + 5, y1 - 4, z], [s.x1 - 12, y1 - 4, z]]); s.disc(s.x1 - 5.4, y1 - 4, 1.2, z, z, 'mark')
      s.front([[s.x0 + 4, 0.18], [s.x1 - 4, 0.18]], y1)
    } },
    router: { label: 'Router', group: 'Medien und Technik', w: 26, h: 23, portable: true, draw(s) {
      const y = s.y0 + 9.4, z = 0.12
      s.box(s.x0, y, s.x1, s.y1, 2.6, 0, z)
      for (const x of [s.x0 + 4.6, s.x1 - 4.6]) { s.line([[x, y + 1, z], [x, s.y0 + 1.4, 0.55]]); s.disc(x, s.y0 + 1.4, 1.3, 0.55, 0.55, 'mark') }
      for (let i = 0; i < 3; i++) s.disc(s.x0 + 5.6 + i * 4.4, s.y1 - 5.4, 1.15, z, z, 'mark')
      s.line([[s.x1 - 7.6, s.y1 - 5.4, z], [s.x1 - 4.4, s.y1 - 5.4, z]])
    } },
    camera: { label: 'Kamera', group: 'Medien und Technik', w: 24, h: 30, draw(s) {
      const y = s.y0, e = s.y1, l = s.W / 2 - 1, sag = 4
      s.box(18.5, y, 29.5, y + 2, 0.6, 2.02, 2.42); s.box(22.8, y + 2, 25.2, y + 3.6, 0, 2.18, 2.26)
      s.box(17, y + 3.6, 31, y + 12.4, 2.6, 2.08, 2.36); s.box(20.6, y + 12.4, 27.4, y + 15, 1, 2.12, 2.32, 'mark')
      // what it sees, down to the floor
      s.line([[21.4, y + 16.6, 2.2], [24 - l, e - sag, 1.2]]); s.line([[26.6, y + 16.6, 2.2], [24 + l, e - sag, 1.2]])
      s.line([-1, -0.6, -0.2, 0.2, 0.6, 1].map(u => [24 + u * l, e - sag * u * u, 1.2]))
    } },
    // animals
    aquarium: { label: 'Aquarium', group: 'Tiere', w: 28, h: 12, portable: true, glow: true, draw(s) {
      // only the tank: it stands on whatever furniture is under it
      const top = 0.52, water = 0.45, b = 0.07, level = s.W >= s.H, l = level ? s.W : s.H, n = count(l, 9), rnd = dice(3)
      const at = (u, v) => level ? [24 + u, 24 + v] : [24 - v, 24 + u], half = l / 2 - 2, deep = (level ? s.H : s.W) / 2 - 2
      s.flat(`M${fmt(s.x0)} ${fmt(s.y0)}H${fmt(s.x1)}V${fmt(s.y1)}H${fmt(s.x0)}Z`, 'g', -1)
      s.box(s.x0 + 0.6, s.y0 + 0.6, s.x1 - 0.6, s.y1 - 0.6, 0.8, 0, b, 'soft')
      // a stone, then plants: a few blades each, rising from the gravel
      const k = at(half * 0.12, deep * 0.35)
      s.shape([[k[0] - 2.2, k[1] + 1, 1], [k[0] - 1.4, k[1] - 1.2, 1], [k[0] + 1, k[1] - 1.4, 0.9], [k[0] + 2.2, k[1] + 0.4, 0.9], [k[0] + 0.7, k[1] + 1.4, 0.9]], b, b + 0.08)
      for (let i = 0; i < n; i++) {
        const u = -half + 1.6 + (2 * half - 3.2) * (i + 0.2 + rnd() * 0.6) / n, p = at(u, (i % 2 ? -0.35 : 0) * deep - rnd() * 0.6), blades = 3 + i % 2
        for (let j = 0; j < blades; j++) {
          const a = j * GOLDEN + rnd(), h = 0.12 + rnd() * 0.18
          s.leaf(p[0], p[1], a, 0.3, { len: 1.8 + rnd() * 1.1, wide: 0.45, bend: (rnd() - 0.5) * 1.6, z: b, rise: h, droop: 1.7 })
        }
      }
      s.box(s.x0, s.y0, s.x1, s.y1, 1, 0, top, 'glass'); s.box(s.x0 + 0.5, s.y0 + 0.5, s.x1 - 0.5, s.y1 - 0.5, 0.7, water, water, 'glass')
      s.tank = { x0: s.x0 + 0.8, y0: s.y0 + 0.8, x1: s.x1 - 0.8, y1: s.y1 - 0.8, z0: b, z1: water, n: Math.min(14, count(l, 7)) }
      // the lid: a slim strip of light along the back
      const p0 = at(-l / 2 + 1.6, -deep - 0.4), p1 = at(l / 2 - 1.6, -deep - 0.4)
      s.box(Math.min(p0[0], p1[0]) - 0.8, Math.min(p0[1], p1[1]) - 0.8, Math.max(p0[0], p1[0]) + 0.8, Math.max(p0[1], p1[1]) + 0.8, 0.6, top, top + 0.04)
      s.lights.push({ slot: true, a: p0, b: p1, z: top + 0.04, r: 0.8 })
      // the plan shows a few of them from the side, as every sign for fish does
      for (let i = 0; i < Math.max(2, Math.floor(l / 16)); i++) {
        const f = Math.max(2, Math.floor(l / 16)), u = -half + 2 * half * (i + 0.5) / f, p = at(u, (i % 2 ? -0.42 : 0.38) * deep), e = i % 2 ? -1 : 1, q = v => fmt(p[0] + e * v), y = v => fmt(p[1] + v)
        s.flat(`M${q(3.04)} ${y(0)}Q${q(0.66)} ${y(-2.38)} ${q(-1.58)} ${y(-0.26)}L${q(-3.3)} ${y(-1.45)}L${q(-2.84)} ${y(0)}L${q(-3.3)} ${y(1.45)}L${q(-1.58)} ${y(0.26)}Q${q(0.66)} ${y(2.38)} ${q(3.04)} ${y(0)}Z`, 'k')
      }
    } },
    'cat-tree': { label: 'Kratzbaum', group: 'Tiere', w: 28, h: 28, draw(s) {
      // a wide or deep box holds several of them
      const post = (x, y, z0, z1) => { const n = Math.max(1, Math.round((z1 - z0) / 0.13)); for (let i = 0; i < n; i++) s.disc(x, y, 1.9, z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n) }
      s.row(s.x0, s.x1, count(s.W, 32), 0, (a, b) => s.row(s.y0, s.y1, count(s.H, 32), 0, (c, d) => {
        const x = (a + b) / 2, y = (c + d) / 2, l = x - 14, t = y - 14
        s.box(l, t, l + 28, t + 28, 2.4, 0, 0.07)
        // the cave with its round door, the way up over two platforms to the bed under the ceiling
        s.box(l + 1.6, t + 1.6, l + 14.6, t + 14.6, 2.2, 0.07, 0.62); porthole(Object.assign({}, s, { front: pts => s.front(pts, t + 14.6) }), l + 8, 0.32, 4)
        post(l + 8.6, t + 21.4, 0.07, 1.04); s.disc(l + 8.6, t + 21.4, 5.6, 1.04, 1.11); s.disc(l + 8.6, t + 21.4, 4, 1.11, 1.11, 'soft')
        post(l + 20, t + 8.6, 0.07, 1.72); s.disc(l + 20, t + 8.6, 7.4, 1.72, 1.86); s.disc(l + 20, t + 8.6, 5.6, 1.86, 1.86, 'soft')
        s.disc(l + 20, t + 10, 1.7, 1.86, 1.86, 'mark')
        for (const p of [[-2.7, -0.1], [-1, -2], [1, -2], [2.7, -0.1]]) s.disc(l + 20 + p[0], t + 8.6 + p[1], 0.8, 1.86, 1.86, 'mark')
        s.line([[l + 20, t + 16, 1.74], [l + 20, t + 18.4, 1.7], [l + 20, t + 18.4, 1.28]]); s.disc(l + 20, t + 18.4, 1.1, 1.2, 1.28, 'mark')
      }))
    } },
    'dog-bed': { label: 'Hundebett', group: 'Tiere', w: 32, h: 25, draw(s) {
      const x0 = s.x0, x1 = s.x1, y0 = s.y0, y1 = s.y1, w = 4.6, r = 9.5, i = r - w, gap = Math.min(7, s.W * 0.22), y = (y0 + y1) / 2 + 0.6
      s.box(x0 + 0.8, y0 + 0.8, x1 - 0.8, y1 - 0.8, r, 0, 0.12)
      s.box(x0 + w + 0.6, y0 + w + 0.6, x1 - w - 0.6, y1 - 1.6, i, 0.12, 0.12, 'soft')
      // a bone, then the soft rim around it, open at the front
      for (const e of [-1, 1]) for (const f of [-1, 1]) s.disc(24 + e * 3.7, y + f * 1.25, 1.5, 0.12, 0.12, 'mark')
      s.box(20.4, y - 1, 27.6, y + 1, 0, 0.12, 0.12, 'mark')
      s.shape([[24 - gap, y1, 2.2], [x0, y1, r], [x0, y0, r], [x1, y0, r], [x1, y1, r], [24 + gap, y1, 2.2], [24 + gap, y1 - w, 2.2], [x1 - w, y1 - w, i], [x1 - w, y0 + w, i], [x0 + w, y0 + w, i], [x0 + w, y1 - w, i], [24 - gap, y1 - w, 2.2]], 0.12, 0.36)
    } },
    // the rest of the house
    fan: { label: 'Ventilator', group: 'Haushalt', w: 28, h: 28, round: true, draw(s) {
      const level = s.W >= s.H, l = Math.max(s.W, s.H) / 2, n = Math.max(1, Math.floor(2 * l / 28 + 0.2))
      s.row(24 - l, 24 + l, n, 0, (a, b) => {
        const c = (a + b) / 2, x = level ? c : 24, y = level ? 24 : c, z = 1.3
        s.disc(x, y, 6, 0, 0.05); s.line([[x, y, 0.05], [x, y, 1.18]]); s.disc(x, y, 14, 1.18, z)
        for (let i = 0; i < 3; i++) s.turned(x, y, i * 120, () => s.shape([[-1, -1.6, 0], [-5.6, -8, 5], [-1.6, -12.4, 2.4], [4, -10.4, 4], [1.6, -1.6, 0]], z, z, 'soft'))
        s.disc(x, y, 2.3, z, z + 0.05, 'mark')
      })
    } },
    'panel-radiator': { label: 'Heizkörper', group: 'Haushalt', w: 38, h: 8, draw(s) {
      const n = count(s.W, 5.4, 3), z = 0.92
      for (const x of [s.x0 + 4, s.x1 - 4]) s.line([[x, 24, 0], [x, 24, 0.14]])
      s.box(s.x0, s.y0, s.x1, s.y1, 1.6, 0.14, z)
      s.row(s.x0, s.x1, n, 0, (a, b, i) => { if (i) { s.line([[a, s.y0, z], [a, s.y1, z]]); s.front([[a, 0.2], [a, z]]) } })
    } },
    vacuum: { label: 'Saugroboter', group: 'Haushalt', w: 26, h: 26, round: true, draw(s) {
      const x = 24, y = s.y1 - 13, z = 0.13
      // stretched, the robot has left its dock at the other end
      if (s.W > 34) { s.box(s.x0, 18, s.x0 + 5, 30, 1.4, 0, 0.45); s.line([[s.x0 + 6, 24, 0.01], [s.x1 - 27, 24, 0.01]]) }
      else if (s.H > 34) { s.box(18, s.y0, 30, s.y0 + 5, 1.4, 0, 0.45); s.line([[24, s.y0 + 6, 0.01], [24, y - 14, 0.01]]) }
      const cx = s.W > 34 ? s.x1 - 13 : x
      s.disc(cx, y, 13, 0, z); s.disc(cx, y - 3.4, 4.6, z, z + 0.04, 'soft'); s.disc(cx, y - 3.4, 1.3, z + 0.04, z + 0.04, 'mark')
      s.arc(cx, y, 9.8, 0.5, Math.PI - 0.5, z)
    } },
    car: { label: 'Auto', group: 'Haushalt', w: 27, h: 40, grows: true, draw(s) {
      const x0 = s.x0 + 2.5, x1 = s.x1 - 2.5, y0 = s.y0, y1 = s.y1, c0 = y0 + 11, c1 = y1 - 6, i = 2.4, z = 0.36, r = 0.6
      for (const y of [y0 + 5.5, y1 - 12]) for (const x of [x0 - 0.5, x1 - 1.9]) s.box(x, y, x + 2.4, y + 6.4, 0.8, 0, 0.1)
      s.shape([[x0 + 0.6, y0, 6.5], [x1 - 0.6, y0, 6.5], [x1, y1, 4.6], [x0, y1, 4.6]], 0.1, z)
      s.box(x0 - 2.4, c0 + 2.6, x0, c0 + 5, 0.9, 0.3, 0.38); s.box(x1, c0 + 2.6, x1 + 2.4, c0 + 5, 0.9, 0.3, 0.38)
      s.line([[x0 + 4.4, y0 + 2.4, z], [x0 + 5.4, c0 - 1.6, z]]); s.line([[x1 - 4.4, y0 + 2.4, z], [x1 - 5.4, c0 - 1.6, z]])
      s.shape([[x0 + i + 0.6, c0, 3], [x1 - i - 0.6, c0, 3], [x1 - i, c1, 3], [x0 + i, c1, 3]], z, 0.5, 'soft')
      s.box(x0 + i + 1.8, c0 + 5.4, x1 - i - 1.8, c1 - 3.6, 2, 0.5, r)
    } }
  }
  // a stored key is any text: without the prototype `constructor` and the like are as unknown as every other
  Object.setPrototypeOf(HO.planSymbols, null)
  // the order of the picker
  HO.planSymbolGroups = ['Licht', 'Wohnen', 'Schlafen', 'Essen und Arbeiten', 'Küche', 'Bad und Wäsche', 'Medien und Technik', 'Tiere', 'Haushalt'].map(label =>
    ({ label, keys: Object.keys(HO.planSymbols).filter(key => HO.planSymbols[key].group === label) }))

  // Objekte without a symbol: a small body per kind (floorplan.js LOAD_KINDS) in a box of 20 × 20.
  const LOADS = {
    lamp(s) {
      s.disc(24, 24, 4.5, 0, 0.05); s.line([[24, 24, 0.05], [24, 24, 1.42]]); s.disc(24, 24, 8, 1.42, 1.7); s.disc(24, 24, 3.6, 1.7, 1.7, 'soft')
      s.light(24, 24, 1.46, 8)
    },
    // a string of lights: a wavy wire on the floor with small bulbs
    string_lights(s) {
      const pts = []
      for (let i = 0; i <= 20; i++) pts.push([10 + i * 1.4, 24 + Math.sin(i / 20 * TAU * 1.5) * 4, 0.05])
      s.line(pts)
      for (const i of [1, 5, 10, 15, 19]) { s.disc(pts[i][0], pts[i][1], 1.6, 0.05, 0.12, 'soft'); s.light(pts[i][0], pts[i][1], 0.12, 1.6) }
    },
    candles(s) {
      s.disc(24, 24, 9, 0, 0.04)
      for (const c of [[20.4, 25, 0.34], [26.6, 20.6, 0.46], [27, 27.6, 0.24]]) { s.disc(c[0], c[1], 2.4, 0.04, c[2], 'soft'); s.line([[c[0], c[1], c[2]], [c[0], c[1], c[2] + 0.06]]); s.light(c[0], c[1], c[2] + 0.1, 1.4) }
    },
    radio(s) {
      s.box(14, 18.5, 34, 29.5, 2.6, 0, 0.42); porthole(Object.assign({}, s, { front: pts => s.front(pts, 29.5) }), 19.5, 0.2, 3.4); s.front([[25, 0.28], [32, 0.28]], 29.5)
      s.disc(29.5, 24, 1.4, 0.42, 0.46, 'mark'); s.line([[16.5, 24, 0.42], [25, 24, 0.42]]); s.line([[32, 20, 0.42], [26, 16.5, 0.95]])
    },
    tv(s) {
      s.box(8, 19, 40, 29, 1.6, 0, 0.45); s.box(19, 21, 29, 26.6, 1, 0.45, 0.49, 'soft'); s.box(22, 23, 26, 24.6, 0, 0.49, 0.58)
      s.box(10, 22.4, 38, 25, 1, 0.58, 1.3, 'mark')
    },
    // a fan on its foot, the blades from above
    fan(s) {
      s.disc(24, 24, 5, 0, 0.05); s.line([[24, 24, 0.05], [24, 24, 1.1]]); s.disc(24, 24, 10.5, 1.1, 1.2)
      for (let i = 0; i < 3; i++) s.turned(24, 24, i * 120, () => s.shape([[-0.8, -1.4, 0], [-4.2, -6, 4], [-1, -9.2, 2], [3, -7.8, 3], [1.2, -1.4, 0]], 1.2, 1.2, 'soft'))
      s.disc(24, 24, 1.8, 1.2, 1.24, 'mark')
    },
    // a small heater on two feet with its ribs
    heater(s) {
      for (const x of [16.5, 28.5]) s.box(x, 18.4, x + 3, 29.6, 0.8, 0, 0.08)
      s.box(14, 20, 34, 28, 2, 0.08, 0.72)
      for (let i = 1; i < 5; i++) { s.line([[14 + i * 4, 20, 0.72], [14 + i * 4, 28, 0.72]]); s.front([[14 + i * 4, 0.14], [14 + i * 4, 0.72]], 28) }
    },
    appliance(s) {
      s.box(15, 15, 33, 33, 2.4, 0, 0.8); s.front([[18, 0.62], [30, 0.62]], 33)
      s.disc(24, 24, 4.2, 0.8, 0.8, 'soft'); s.disc(24, 24, 1.4, 0.8, 0.8, 'mark')
    }
  }

  /* ---------- Laying out, remembering, the view from above */

  let laid = {}, laidCount = 0
  const lowest = e => e.prim.line ? Math.min.apply(null, e.prim.line.map(p => p[2])) : e.prim.z0
  const highest = e => e.prim.line ? Math.max.apply(null, e.prim.line.map(p => p[2])) : e.prim.z1
  // Is this entry covered from above by a solid that lies higher?
  function covered(e, list) {
    if (e.only) return false
    const pts = e.prim.line || e.prim.pts, z = highest(e) - 0.001
    if (list.some(q => q !== e && q.round && lowest(q) >= z - 0.001 && pts.every(p => Math.hypot(p[0] - q.round[0], p[1] - q.round[1]) <= q.round[2]))) return true
    return list.some(q => q !== e && q.prim.tone !== 'glass' && !q.prim.line && q.prim.z0 >= z && q.prim.z1 > q.prim.z0 && pts.every(p => inside(q.prim.pts, p[0], p[1])))
  }
  // The outline of what hides from above, or null: a solid, a leaf or a tube.
  const roof = e => e.only || e.prim.tone === 'glass' ? null : e.prim.leaf ? e.prim.line : e.prim.tube ? e.over : !e.prim.line && e.prim.z1 > e.prim.z0 ? e.prim.pts : null
  // What of a line on the plan stays visible under the outlines `roofs`: the pieces as path data (each there and back, so
  // that it never fills), '' when nothing does, null when all of it does.
  function seen(pts, roofs) {
    const hidden = q => roofs.some(o => inside(o, q[0], q[1])), at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], runs = []
    let run = null, before = hidden(pts[0]), any = before
    if (!before) run = [pts[0]]
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6))
      for (let j = 1; j <= n; j++) {
        const now = hidden(at(a, b, j / n))
        if (now !== before) {
          let lo = (j - 1) / n, hi = j / n
          for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (hidden(at(a, b, m)) === before) lo = m; else hi = m }
          if (now) { run.push(at(a, b, lo)); runs.push(run); run = null; any = true } else run = [at(a, b, hi)]
          before = now
        }
      }
      if (run) run.push(b)
    }
    if (!any) return null
    if (run) runs.push(run)
    return runs.filter(q => q.length > 1).map(q => trail(q.concat(q.slice(0, -1).reverse()))).join('')
  }
  // The parts of one entry in the view from above: what higher parts cover of its lines is left out.
  function above(e, index, list) {
    const own = { d: e.d, cls: e.cls != null ? e.cls : e.prim.line ? 'l' : CLS[e.prim.tone] }, z = highest(e) - 0.001, more = e.more || []
    if (e.only || own.cls === 'k') return [own].concat(more)
    const pts = e.over || e.prim.line || e.fine, x = pts.map(q => q[0]), y = pts.map(q => q[1]), box = [Math.min.apply(null, x), Math.max.apply(null, x), Math.min.apply(null, y), Math.max.apply(null, y)]
    const roofs = list.filter((q, i) => i > index && (lowest(q) >= z || (q.prim.leaf && (e.prim.leaf || e.stem)))).map(roof).filter(o => o &&
      o.some(q => q[0] >= box[0]) && o.some(q => q[0] <= box[1]) && o.some(q => q[1] >= box[2]) && o.some(q => q[1] <= box[3]))
    if (!roofs.length) return [own].concat(more)
    const cut = (part, line, closed) => { const d = seen(closed ? line.concat([line[0]]) : line, roofs); return d == null ? part : { d, cls: part.cls } }
    return [cut(own, pts, !e.prim.line || !!e.over)].concat(more.map(m => m.line ? cut({ d: m.d, cls: m.cls }, m.line, m.cls !== 'l') : m)).filter(q => q.d)
  }
  // A symbol laid out for a box of w × h: {body, shape}, remembered under `id`.
  function lay(id, draw, w, h, variant, ups) {
    if (laid[id]) return laid[id]
    if (laidCount >= REMEMBER) { laid = {}; laidCount = 0 }
    const s = sheet(w, h, variant, ups)
    draw(s)
    const list = s.list.map((e, i) => ({ e, i, z: lowest(e) })).sort((a, b) => a.z - b.z || a.i - b.i).map(o => o.e)
    const parts = []
    list.filter(e => !e.prim.face && !e.prim.cord && e.prim.tone !== 'glass' && !covered(e, list) && (e.only || e.prim.tube ||
      !(e.prim.line && e.prim.line.every(p => Math.hypot(p[0] - e.prim.line[0][0], p[1] - e.prim.line[0][1]) < 0.3))))
      .forEach(e => { for (const q of above(e, list.indexOf(e), list)) parts.push(q) })
    const firm = list.filter(e => !e.prim.cord && !e.only)
    laidCount++
    return (laid[id] = {
      body: { prims: list.filter(e => !e.only).map(e => e.prim), lights: s.lights, w, h, top: Math.max.apply(null, firm.map(highest)), low: Math.min.apply(null, firm.map(lowest)),
        tank: s.tank || null, neck: s.neck || 0, ref: s.ref || 0 },
      shape: { parts, svg: parts.map(p => `<path${p.cls ? ` class="${p.cls}"` : ''} d="${p.d}"/>`).join(''), w, h }
    })
  }
  // A symbol in its stretch and look, or null for an unknown key.
  function symbol(key, ax, ay, variant, ups) {
    const sym = Object.prototype.hasOwnProperty.call(HO.planSymbols, key) ? HO.planSymbols[key] : null
    if (!sym) return null
    ax = Math.max(1, Number(ax) || 1); ay = Math.max(1, Number(ay) || 1)
    const look = sym.varies ? Math.max(0, Math.floor(Number(variant) || 0)) % LOOKS_OF : 0
    const heads = sym.lamp === 'spots' && ups && ups.indexOf('1') >= 0 ? ups : ''
    return lay(key + '|' + ax.toFixed(3) + '|' + ay.toFixed(3) + '|' + look + heads, sym.draw, sym.w * ax, sym.h * ay, look, heads)
  }
  // How far symbols are scaled (floorplan_store SYMBOL_SIZE/SYMBOL_STRETCH and, for a light bar, SYMBOL_LIMITS).
  const LIMITS = { size: [0.5, 4], stretch: [0.25, 8] }, BAR_LIMITS = { size: [0.1, 4], stretch: [0.1, 40] }
  HO.planSymbolLimits = key => key === 'light-bar' ? BAR_LIMITS : LIMITS
  HO.planSymbolScale = (key, e) => {
    const of = name => { const l = HO.planSymbolLimits(key)[name]; return Math.max(l[0], Math.min(l[1], Number(e[name]) || 1)) }
    return { size: of('size'), stretch: of('stretch') }
  }
  HO.planSymbolShape = (key, ax, ay, variant) => { const o = symbol(key, ax, ay, variant); return o && o.shape }
  HO.planSymbolBody = (key, ax, ay, variant, ups) => { const o = symbol(key, ax, ay, variant, ups); return o && o.body }
  HO.planSymbolVariant = (key, id) => {
    if (!HO.planSymbols[key] || !HO.planSymbols[key].varies) return 0
    let h = 7
    for (const c of String(id || '')) h = (h * 31 + c.charCodeAt(0)) % 9973
    return h % LOOKS_OF
  }
  HO.planLoadBody = kind => lay('load:' + (LOADS[kind] ? kind : 'appliance'), LOADS[kind] || LOADS.appliance, 20, 20).body
  // `svg` of a symbol: its top view at rest, laid out when it is first asked for.
  for (const key of Object.keys(HO.planSymbols)) Object.defineProperty(HO.planSymbols[key], 'svg', { enumerable: true, get: () => HO.planSymbolShape(key, 1, 1).svg })

  // A symbol as a small picture of its own (symbol picker); a light bar gets rays, else it is only a stroke.
  HO.planSymbolIcon = key => {
    const sym = HO.planSymbols[key]
    if (!sym) return ''
    const rays = sym.lamp === 'bar' ? '<path class="l" d="M12 16v-2.5M24 16v-2.5M36 16v-2.5M12 32v2.5M24 32v2.5M36 32v2.5"/>' : ''
    return `<svg class="fp-sym-pic" viewBox="0 0 48 48" aria-hidden="true"><g class="fp-sym">${sym.svg}${rays}</g></svg>`
  }

  /* ---------- Icons on a canvas */

  const glyphs = {}
  // The path data of one element of an icon (rect, circle, ellipse, line, polyline, polygon, path).
  function glyphData(tag, a) {
    const n = k => +a[k] || 0
    if (tag === 'path') return (a.d || '').trim().replace(/^m/, 'M0 0m')
    if (tag === 'line') return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`
    if (tag === 'polyline' || tag === 'polygon') return a.points ? 'M' + a.points.trim() + (tag === 'polygon' ? 'Z' : '') : ''
    if (tag === 'rect') {
      const x = n('x'), y = n('y'), w = n('width'), h = n('height'), r = Math.min(n('rx') || n('ry'), w / 2, h / 2)
      return outline([[x, y, r], [x + w, y, r], [x + w, y + h, r], [x, y + h, r]]).d
    }
    const rx = tag === 'circle' ? n('r') : n('rx'), ry = tag === 'circle' ? n('r') : n('ry'), x = n('cx'), y = n('cy')
    return `M${x - rx} ${y}A${rx} ${ry} 0 1 1 ${x + rx} ${y}A${rx} ${ry} 0 1 1 ${x - rx} ${y}Z`
  }
  HO.glyphPath = name => {
    if (Object.prototype.hasOwnProperty.call(glyphs, name)) return glyphs[name]
    const svg = (HO.iconPaths || {})[name], re = /<(rect|circle|ellipse|line|polyline|polygon|path)\b([^>]*?)\/?>/g
    if (!svg || typeof Path2D !== 'function') return null
    let d = '', m
    while ((m = re.exec(svg))) {
      const a = {}
      m[2].replace(/([a-z0-9-]+)="([^"]*)"/g, (all, k, v) => { a[k] = v; return all })
      d += glyphData(m[1], a)
    }
    return (glyphs[name] = d ? new Path2D(d) : null)
  }
})(window.HO)
