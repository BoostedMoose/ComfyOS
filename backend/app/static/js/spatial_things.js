/* ComfyOS – the things of the floor plan in the view "Spatial" (since 0.42.0): plan symbols and Objekte ("Verbraucher",
   internally `loads`) stand at their place, size and turn as the bodies of the symbol library (floorplan_symbols.js,
   since 0.45.0 the one drawing of every symbol). They are the quiet furniture of the scene: thin edges, faint faces.

   - Collected for every floor (`collect`): every Objekt (its plan symbol, or the small body of its kind) and every
     placed device shown as a plan symbol – but no lamp (it belongs to the lamps of the scene), no hub, nothing docked
     at a window, door or radiator. Something small (`portable` in the library: a coffee machine, a table lamp) that
     stands on a table, a counter or a cupboard is lifted onto it.
   - An Objekt on a device shows its state above it: a filled dot while the device is on (with the power it draws), a
     ring while it is off, a dashed ring without contact – never colour alone.
   - A lamp, a string of lights or candles stays a dark fixture with a thin rim; while its device is on it shines from
     a POINT: a small bulb per outlet of its body in the colour of its light (only a light bar along its line).
   - An Objekt that carries a board of the pinboard (`board`) shows a small note with the count of its open entries
     (filled while something is new). Tapping the note or the Objekt chooses it: the readout lists the open entries
     (private ones only with their title) and opens the board (`data-memo-open` → HO.memos.sheet).

   A thing in `M.things`: {id: 'thing:<load id>' | 'thing:dev:<device id>', source: 'load' | 'device', floor, level,
   zb (height of its floor against the floor shown), x, y, top (height of its top above its floor), lift (height of
   what it stands on), key (plan symbol or null), kind (kind of an Objekt), name, device (id of the device it is or
   hangs on), board (id or null), note (see `note`) and its body as `place` returns it}.

   HO.spatialThings.collect(M, storey)   the things of all floors of a model
   HO.spatialThings.refresh(M)           take the pinboard over anew (a new entry changes the count at once)
   HO.spatialThings.note(t)              {id, name, icon, open, news, items: [{label, locked, fresh, pinned}]} or null
   HO.spatialThings.place(key, kind, q, lift, id)   the body of a symbol (or of a kind when key is null) at its place in the
     plan (q = {x, y, size, rot, stretch, tall (its vertical size in metres), ups (which outlets shine upwards)}): {prims,
     lights ([{x, y, z, r}] or [{slot, a, b, z, r, rise}] in plan cells), top, x, y, unit (cells per drawing unit), turn, tank,
     neck, rise/rise0 (its vertical size now and by its form, 0 = it cannot be stretched), ref}. `id` = whose it is: plants differ by it. For whatever draws a symbol itself (lamps, groups); lay it out once.
   HO.spatialThings.deckAt(floor, x, y)  height of the furniture of a floor of the plan under a point (0 = the floor)
   HO.spatialThings.painter(env)         {draw, pick, solid, bulbs} on the canvas of a scene (env: ctx, P, ink, low)
     solid(t, o)   one placed body; o = {z, hs, alpha, tone, dark (a fixture: ground --bg), rim (colour of its lines
                   instead of the tone), cords (draw its cords; default true)}
     (since 0.45.0 also `now` in ms: what lives in it moves – the fish of an aquarium; null or none = it stands still)
     (and `glow` = what glowOf says: a tank is lit)
     bulbs(t, o)   its points of light; o = {z, hs, color (outlet number → colour or null = not lit)}
   HO.spatialThings.setHeight(t, z)      hang a placed lamp so that its light is at the height z: the whole fixture moves, a
     cord keeps its end at the ceiling; of a floor lamp foot, curve and shade keep their size, only its pole grows
   HO.spatialThings.glowOf(t, rows)      is an aquarium lit: null (off), [r, g, b] or true (its own clear tone)
   HO.spatialThings.readHTML(t, help)    the readout of a chosen thing

   Fish: `draw(things, {now})` with the time of the frame lets them swim. Where each one is follows from the time and the
   seed of its thing alone (nothing is kept, no timer, no redraw asked for): the scene draws them with its own frames and
   they rest whenever it rests, or while `now` is null (less motion, effects off) and on the economical tier. */
(function (HO) {
  'use strict'
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const SYMBOL_CELLS = 2                         // a plan symbol of size 1 covers two cells (floorplan.js SYMBOL_CELLS)
  const MARK_MAX = 3.1                           // highest mark above a floor: below half a storey (spatial.js STOREY 6.4)
  const SECTORS = 48                             // turns of the camera the order of the solids is remembered for
  const FINE = 0.6                               // pixels per drawing unit below which small details are left out
  const EPS = 0.02
  const ROOM = 3, UNIT = 1.25                    // height of a room and of a metre in cells (spatial.js H, LG_ROOM_M)
  const FISH = 14                                // most fish of one aquarium
  const OPAL = 0.3                               // how bright the diffuser of a light bar is while it is off
  // furniture something portable can stand on, and how high its top is
  const DECKS = { desk: 0.94, table: 0.94, 'round-table': 0.94, 'coffee-table': 0.52, sideboard: 0.98, nightstand: 0.62, counter: 1.12,
    'kitchen-island': 1.12, washbasin: 1.06, shelf: 1.75, tv: 0.5, hifi: 0.75, washer: 1.06, dryer: 1.06, dishwasher: 1.06 }
  const SMALL_KINDS = { candles: true, radio: true }   // Objekte without a symbol that stand on furniture too
  // the names of the kinds of Objekte (floorplan.js LOAD_KINDS) for the readout of one without a name
  const KIND_LABEL = { lamp: 'Lampe', string_lights: 'Lichterkette', candles: 'Kerzen und Kamin', radio: 'Radio und Musik', tv: 'Fernseher',
    fan: 'Ventilator', heater: 'Heizgerät', appliance: 'Objekt' }

  /* ----- the order of the solids of a body: what hides what depends only on the turn of the camera */
  const orders = typeof WeakMap === 'function' ? new WeakMap() : null

  // The extent of a solid or a line: outline, box and heights.
  function extent(p) {
    const pts = p.line || p.pts, xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), min = Math.min, max = Math.max
    const zs = p.line ? p.line.map(q => q[2]) : [p.z0, p.z1], w = p.tube ? Math.max(p.tube[0], p.tube[1]) : 0
    return { pts, solid: !p.line, loose: !!p.leaf || !!p.tube, x0: min.apply(null, xs) - w, x1: max.apply(null, xs) + w, y0: min.apply(null, ys) - w, y1: max.apply(null, ys) + w, z0: min.apply(null, zs), z1: max.apply(null, zs) }
  }
  // An axis [x, y] that separates two solids seen from above, pointing from a to b – null when they overlap there.
  function apart(a, b) {
    if (a.x1 <= b.x0 + EPS) return [1, 0]
    if (b.x1 <= a.x0 + EPS) return [-1, 0]
    if (a.y1 <= b.y0 + EPS) return [0, 1]
    if (b.y1 <= a.y0 + EPS) return [0, -1]
    for (const o of [a, b]) {
      if (!o.solid || o.pts.length > 12) continue
      for (let i = 0; i < o.pts.length; i++) {
        const p = o.pts[i], q = o.pts[(i + 1) % o.pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1])
        if (l < 0.5) continue
        const n = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], edge = p[0] * n[0] + p[1] * n[1], at = c => c[0] * n[0] + c[1] * n[1]
        const other = o === a ? b : a
        if (o.pts.every(c => at(c) <= edge + EPS) && other.pts.every(c => at(c) >= edge - EPS)) return o === a ? n : [-n[0], -n[1]]
      }
    }
    return null
  }
  // Which of two parts of a body is drawn first: 1 = a, -1 = b, an axis = it depends on the turn, 0 = never mind.
  function relation(a, b) {
    if (a.z1 <= b.z0 + 0.001) return 1
    if (b.z1 <= a.z0 + 0.001) return -1
    // leaves and heads hang in each other's box: the one whose middle is nearer covers the other
    return apart(a, b) || (a.loose && b.loose ? [(b.x0 + b.x1 - a.x0 - a.x1) / 2, (b.y0 + b.y1 - a.y0 - a.y1) / 2] : 0)
  }
  // The numbers of the parts of a body, the ones to draw first in front, for the way (gx, gy) to the eye in the units of
  // the body. Remembered per body and sector (a body of the library is shared by every thing with that symbol).
  function orderOf(body, gx, gy) {
    const n = body.prims.length, sector = Math.round(Math.atan2(gy, gx) / Math.PI / 2 * SECTORS + SECTORS) % SECTORS
    let known = orders && orders.get(body)
    if (!known) {
      const boxes = body.prims.map(extent), pairs = []
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const r = relation(boxes[i], boxes[j]); if (r) pairs.push([i, j, r]) }
      known = { pairs, at: [] }
      if (orders) orders.set(body, known)
    }
    if (known.at[sector]) return known.at[sector]
    const w = sector / SECTORS * Math.PI * 2, c = Math.cos(w), s = Math.sin(w), before = body.prims.map(() => []), state = [], out = []
    for (const p of known.pairs) {
      const first = typeof p[2] === 'number' ? p[2] > 0 : p[2][0] * c + p[2][1] * s > 0
      if (first) before[p[1]].push(p[0]); else before[p[0]].push(p[1])
    }
    // each part after everything that lies behind or below it
    const visit = i => { if (state[i]) return; state[i] = 1; before[i].forEach(visit); out.push(i) }
    for (let i = 0; i < n; i++) visit(i)
    return (known.at[sector] = out)
  }

  /* ----- a body at its place */

  // The body of a symbol (or of a kind) at its place, size, stretch and turn in the plan (see the head of the file; the
  // scales as symbolBox of the floor plan).
  function place(key, kind, q, lift, id) {
    const sym = key ? HO.planSymbols[key] : null, up = lift || 0
    const scale = sym ? HO.planSymbolScale(key, q) : { size: 1, stretch: 1 }, size = scale.size, stretch = scale.stretch
    const rot = sym ? ((Math.round(+q.rot || 0) % 360) + 360) % 360 : 0, a = rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a)
    const k = SYMBOL_CELLS * size / 48, kx = k * stretch, m = Math.min(k, kx), x = +q.x || 0, y = +q.y || 0
    const body = sym ? HO.planSymbolBody(key, kx / m, k / m, HO.planSymbolVariant(key, id), q.ups) : HO.planLoadBody(kind)
    // heights are real ones, whatever the size – only a car or a plant grows with it (never through the ceiling), and
    // spots, from the ceiling down
    const hung = !!sym && sym.lamp === 'spots', tall = sym && sym.grows ? Math.min(m * 24, hung ? 3 : 2.8 / body.top) : 1
    const plain = v => hung ? ROOM - (ROOM - v) * tall + up : v * tall + up
    // a vertical size of its own stretches it upwards from its lowest point – what hangs moves down where the ceiling is in
    // the way, what stands ends there; a floor lamp grows with the height of its light instead (setHeight)
    const n0 = plain(body.low), rise0 = body.neck ? 0 : plain(body.top) - n0, own = rise0 > 0.001 && +q.tall > 0 ? clamp(+q.tall, 0.02, ROOM / UNIT) * UNIT : 0
    const rise = !own ? rise0 : sym && sym.lamp && sym.lamp !== 'floor' ? own : Math.min(own, ROOM - n0), down = own ? Math.max(0, n0 + rise - ROOM) : 0
    const high = v => own ? n0 + (plain(v) - n0) * rise / rise0 - down : plain(v)
    const at = (ux, uy) => { const lx = (ux - 24) * m, ly = (uy - 24) * m; return [x + lx * ca - ly * sa, y + lx * sa + ly * ca] }
    const prims = body.prims.map(p => {
      if (p.line) return { line: p.line.map(c => at(c[0], c[1]).concat(p.cord && c[2] > 2.99 ? c[2] : high(c[2]))), tone: p.tone, cord: !!p.cord, tube: p.tube ? p.tube.map(v => v * m) : null, leaf: !!p.leaf, rib: p.rib ? p.rib.map(c => at(c[0], c[1]).concat(high(c[2]))) : null,
        face: p.face ? [p.face[0] * ca - p.face[1] * sa, p.face[0] * sa + p.face[1] * ca] : null, fine: !!p.face }
      const poly = p.pts.map(c => at(c[0], c[1])), post = {}, box = extent(p)
      p.posts.forEach(i => { post[i] = true })
      // the outward side of every edge (outlines of the library run clockwise as seen from above)
      const norm = poly.map((c, i) => { const r = poly[(i + 1) % poly.length]; return [r[1] - c[1], c[0] - r[0]] })
      return { poly, norm, post, z0: high(p.z0), z1: high(p.z1), tone: p.tone, round: p.round, fine: Math.max(box.x1 - box.x0, box.y1 - box.y0) < 4.5 }
    })
    const lights = body.lights.map(l => l.slot ? { slot: true, a: at(l.a[0], l.a[1]), b: at(l.b[0], l.b[1]), z: high(l.z), r: l.r * m, rise: high(l.z + (l.rise || 0)) - high(l.z) }
      : { x: at(l.x, l.y)[0], y: at(l.x, l.y)[1], z: high(l.z), r: l.r * m })
    let tank = null
    if (body.tank) {
      // the water of an aquarium: its middle, its longer way, half its length and depth in cells
      const w = body.tank, lx = (w.x1 - w.x0) * m / 2, ly = (w.y1 - w.y0) * m / 2, along = lx >= ly ? a : a + Math.PI / 2, mid = at((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2)
      tank = { x: mid[0], y: mid[1], c: Math.cos(along), s: Math.sin(along), l: Math.max(lx, ly), d: Math.min(lx, ly), z0: high(w.z0), z1: high(w.z1), n: Math.min(FISH, w.n),
        size: Math.min(5.4 * m, Math.min(lx, ly) * 0.8), seed: seedOf(id) }
      for (const p of prims) if (!p.poly || p.tone !== 'glass') {
        const pts = p.poly || p.line, low = p.poly ? p.z0 : Math.min.apply(null, pts.map(c => c[2]))
        if (low >= tank.z0 - 0.001) p.inner = [pts.reduce((sum, c) => sum + c[0], 0) / pts.length, pts.reduce((sum, c) => sum + c[1], 0) / pts.length]
      }
    }
    return { x, y, prims, lights, top: high(body.top), unit: m, turn: a, body, tank, neck: body.neck ? high(body.neck) : 0, foot: up, rise, rise0, ref: body.ref ? high(body.ref) : 0 }
  }

  // A number that is always the same for an id.
  function seedOf(id) {
    let h = 7
    for (const c of String(id || '')) h = (h * 31 + c.charCodeAt(0)) % 9973
    return h
  }
  // Bring the light of a placed lamp (or its `ref`) to the height z (see the head of the file).
  function setHeight(t, z) {
    const l = t.lights[0]
    if (!l || Math.abs(z - (t.ref || l.z)) < 0.001) return t
    const by = z - (t.ref || l.z), neck = t.neck, foot = t.foot + 0.12, k = neck ? Math.max(0.05, (neck + by - foot) / (neck - foot)) : 1
    const to = v => !neck ? v + by : v <= foot ? v : v >= neck ? v + by : foot + (v - foot) * k
    for (const p of t.prims) {
      if (p.line) p.line.forEach(c => { if (!p.cord || c[2] < 2.99) c[2] = to(c[2]) })
      else { p.z0 = to(p.z0); p.z1 = to(p.z1) }
    }
    t.lights.forEach(o => { o.z = to(o.z) })
    t.top = to(t.top); t.neck = neck ? neck + by : 0; if (t.ref) t.ref = z; t.still = null
    return t
  }

  // The height of the furniture of a floor under a point: the top of the highest table, counter … there, else 0 (one with a
  // vertical size of its own is as much higher or lower).
  function deckAt(f, x, y) {
    let z = 0
    // take the top of one piece of furniture when the point lies on it
    const look = q => {
      const deck = q && DECKS[q.furniture], top = deck && +q.tall > 0 ? deck * clamp(+q.tall, 0.02, ROOM / UNIT) * UNIT / HO.planSymbolBody(q.furniture, 1, 1).top : deck
      const sym = top > z ? HO.planSymbols[q.furniture] : null
      if (!sym || q.x == null || q.y == null) return
      const scale = HO.planSymbolScale(q.furniture, q), k = SYMBOL_CELLS * scale.size / 48, a = (+q.rot || 0) * Math.PI / 180, dx = x - q.x, dy = y - q.y
      const lx = dx * Math.cos(a) + dy * Math.sin(a), ly = dy * Math.cos(a) - dx * Math.sin(a)
      if (Math.abs(lx) <= sym.w * k * scale.stretch / 2 && Math.abs(ly) <= sym.h * k / 2) z = top
    }
    for (const id of Object.keys(f.devices || {})) look(f.devices[id])
    for (const l of f.loads || []) look(l)
    return z
  }

  // A thing of a floor: its body at its place, on top of the furniture it stands on.
  function make(id, f, zb, q, key, extra) {
    const small = key ? HO.planSymbols[key].portable : SMALL_KINDS[extra.kind], lift = small ? deckAt(f, +q.x || 0, +q.y || 0) : 0
    return Object.assign({ id, floor: f.id, level: f.level || 0, zb, key: key || null, lift, board: null, note: null }, place(key, extra.kind, q, lift, extra.device && extra.source === 'device' ? extra.device : q.id), extra)
  }

  /* The things of every floor of a model (see the head of the file). A device shown as a plan symbol that is a lamp,
     a hub or docked at an opening is left out; so is a symbol the library does not know. */
  function collect(M, storey) {
    const out = [], here = M.floor.level || 0, known = key => !!key && Object.prototype.hasOwnProperty.call(HO.planSymbols, key)
    for (const f of M.floors) {
      const zb = ((f.level || 0) - here) * storey, docked = {}
      for (const o of f.openings || []) if (o) [o.device_id].concat(o.extra_ids || []).forEach(id => { if (id) docked[id] = true })
      for (const id of Object.keys(f.devices || {})) {
        const q = f.devices[id], d = M.rowById[id]
        if (!q || !known(q.furniture) || docked[id] || !d || d.hub || d.kind === 'light') continue
        out.push(make('thing:dev:' + id, f, zb, q, q.furniture, { source: 'device', device: id, name: d.name || '', kind: d.kind }))
      }
      for (const l of f.loads || []) {
        if (!l || l.x == null || l.y == null) continue
        out.push(make('thing:' + l.id, f, zb, l, known(l.furniture) ? l.furniture : null, { source: 'load', device: l.device_id || null, board: l.board || null,
          name: l.name || '', kind: KIND_LABEL[l.kind] ? l.kind : 'lamp' }))
      }
    }
    refresh({ things: out })
    return out
  }

  // What a board on a thing holds right now (null without a board, while the pinboard is not read, or when the board
  // is gone – then the thing is only a picture, as in the floor plan): its open entries (a private one only with its
  // title, HO.memos.labelOf) and how many are new.
  function note(t) {
    const Mm = HO.memos, b = t && t.board && Mm && Mm.data ? Mm.board(t.board) : null
    if (!b) return null
    const open = Mm.openOf(b)
    return { id: b.id, name: b.name, icon: Mm.icon(b), open: open.length, news: Mm.unread(b.id),
      items: open.map(c => ({ label: Mm.labelOf(c) || 'Eintrag', locked: !!c.locked, fresh: Mm.isNew(b, c), pinned: !!c.pinned })) }
  }
  // Take what the boards hold over into the things of a model (after every refresh of the home page).
  function refresh(M) {
    for (const t of (M && M.things) || []) t.note = note(t)
  }

  /* ----- drawing on the canvas of a scene: env = {ctx, P (plan x, y, z → canvas x, y, scale), ink (token, alpha →
     colour), low (economical tier)} */
  function painter(env) {
    const ctx = env.ctx, P = env.P, ink = env.ink
    // How the screen moves when a point steps one cell along x or along y at the height z: a side faces the eye
    // when stepping outwards moves it down the screen (nearer to the eye).
    function slope(x, y, z) {
      const o = P(x, y, z), a = P(x + 1, y, z), b = P(x, y + 1, z)
      return [a[1] - o[1], b[1] - o[1]]
    }
    // Trace the sides of a solid that face the eye.
    function sides(c, s) {
      for (let i = 0; i < s.n; i++) {
        if (!s.vis[i]) continue
        const j = (i + 1) % s.n, B = s.B, T = s.T
        c.moveTo(B[i][0], B[i][1]); c.lineTo(B[j][0], B[j][1]); c.lineTo(T[j][0], T[j][1]); c.lineTo(T[i][0], T[i][1]); c.closePath()
      }
    }
    // Trace the top of a solid.
    function lid(c, s) {
      for (let i = 0; i < s.n; i++) { if (i) c.lineTo(s.T[i][0], s.T[i][1]); else c.moveTo(s.T[i][0], s.T[i][1]) }
      c.closePath()
    }
    // Trace its edges: the posts at its corners, where the outline turns away, and the foot of the sides one sees.
    function edges(c, s, p) {
      for (let i = 0; i < s.n; i++) {
        const before = s.vis[(i + s.n - 1) % s.n], j = (i + 1) % s.n, B = s.B, T = s.T
        if (before !== s.vis[i] || (p.post[i] && s.vis[i])) { c.moveTo(B[i][0], B[i][1]); c.lineTo(T[i][0], T[i][1]) }
        if (s.vis[i]) { c.moveTo(B[i][0], B[i][1]); c.lineTo(B[j][0], B[j][1]) }
      }
    }
    // Trace all upright edges of a glass tank and its foot.
    function cage(c, s, p) {
      for (let i = 0; i < s.n; i++) {
        const j = (i + 1) % s.n
        if (p.post[i]) { c.moveTo(s.B[i][0], s.B[i][1]); c.lineTo(s.T[i][0], s.T[i][1]) }
        c.moveTo(s.B[i][0], s.B[i][1]); c.lineTo(s.B[j][0], s.B[j][1])
      }
    }
    // The outline of a solid on the canvas; `flat` = a face lying on another body has no sides.
    function shape(p, z, hs, g) {
      const flat = p.z1 - p.z0 < 0.004, z1 = z + p.z1 * hs, T = p.poly.map(q => P(q[0], q[1], z1))
      return { n: p.poly.length, T, B: flat ? T : p.poly.map(q => P(q[0], q[1], z + p.z0 * hs)), flat, vis: flat ? null : p.norm.map(v => v[0] * g[0] + v[1] * g[1] > 0) }
    }
    // Fill or stroke a path: straight on the canvas while the camera moves, from a remembered Path2D while it rests.
    function paint(cache, name, fn, s, p, fill, stroke) {
      let path = cache && cache[name]
      if (cache && !path) { path = cache[name] = new Path2D(); fn(path, s, p) }
      if (!path) { ctx.beginPath(); fn(ctx, s, p) }
      for (const f of fill || []) { ctx.fillStyle = f; if (path) ctx.fill(path); else ctx.fill() }
      if (stroke) { ctx.strokeStyle = stroke; if (path) ctx.stroke(path); else ctx.stroke() }
    }
    // Trace a line in space.
    const rod = (c, s) => { for (let i = 0; i < s.length; i++) { if (i) c.lineTo(s[i][0], s[i][1]); else c.moveTo(s[i][0], s[i][1]) } }

    // The convex outline of points on the canvas.
    function hull(points) {
      const s = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
      const half = list => { const out = []; for (const p of list) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p) } out.pop(); return out }
      return half(s).concat(half(s.slice().reverse()))
    }
    // A cylinder or cone around the line of `p` on the canvas: its outline and the end one looks at. `g` = the way to the
    // eye in the plan (slope), `dz` = how far a step up moves on the canvas.
    function tube(p, z, hs, g, dz) {
      const a = p.line[0], b = p.line[p.line.length - 1], d = [b[0] - a[0], b[1] - a[1], (b[2] - a[2]) * hs], len = Math.hypot(d[0], d[1], d[2]) || 1, n = d.map(v => v / len)
      const l = Math.hypot(n[0], n[1]), e = l > 1e-4 ? [-n[1] / l, n[0] / l] : [1, 0], f = [-n[2] * e[1], n[2] * e[0], n[0] * e[1] - n[1] * e[0]], slant = Math.hypot(g[0], g[1]) || 1
      const end = (c, r) => { const out = []; for (let i = 0; i < 18; i++) { const u = Math.cos(i / 9 * Math.PI) * r, v = Math.sin(i / 9 * Math.PI) * r; out.push(P(c[0] + e[0] * u + f[0] * v, c[1] + e[1] * u + f[1] * v, z + c[2] * hs + f[2] * v)) } return out }
      const A = end(a, p.tube[0]), B = end(b, p.tube[1]), far = (n[0] * g[0] + n[1] * g[1]) / slant * dz + n[2] * slant > 0, all = hull(A.concat(B)), near = far ? B : A
      return { hull: { n: all.length, T: all }, near: { n: near.length, T: near } }
    }

    /* The fish of an aquarium and the bubbles of its filter. Each fish has its stretch of the tank and swims there in long
       loops: an ellipse whose width, height and pace change slowly, always inside the water by half its length – so nothing
       has to be clipped. The four corners of the projection are taken once per tank and frame, the rest is arithmetic on
       arrays that are always the same. */
    const water = new Float64Array(12), fish = new Float64Array(FISH * 8), spot = new Float64Array(3)
    // Where the point (u along the tank, v across it, z above its gravel) lies on the canvas: x, y, scale in `spot`.
    function wet(u, v, z) {
      const w = water[2] + u * water[5] + v * water[8] + z * water[11]
      spot[0] = (water[0] + u * water[3] + v * water[6] + z * water[9]) / w; spot[1] = (water[1] + u * water[4] + v * water[7] + z * water[10]) / w; spot[2] = 1 / w
    }
    // Take the projection of a tank over: its corner and one step along each way, in homogeneous coordinates.
    function dip(k, z, hs) {
      const b = z + k.z0 * hs, h = (k.z1 - k.z0) * hs || 1
      for (let i = 0; i < 4; i++) {
        const p = i === 1 ? P(k.x + k.c, k.y + k.s, b) : i === 2 ? P(k.x - k.s, k.y + k.c, b) : i === 3 ? P(k.x, k.y, b + h) : P(k.x, k.y, b), w = 1 / p[2]
        water[i * 3] = p[0] * w - (i ? water[0] : 0); water[i * 3 + 1] = p[1] * w - (i ? water[1] : 0); water[i * 3 + 2] = w - (i ? water[2] : 0)
      }
      for (let i = 9; i < 12; i++) water[i] /= h
    }
    // A number between 0 and 1 for a fish and one of its traits.
    const trait = (seed, i, j) => { const v = Math.sin(seed * 0.731 + i * 12.9898 + j * 78.233) * 43758.5453; return v - Math.floor(v) }
    // Work out every fish of a tank at the time s (seconds): place, heading, turn of the tail, nearness to the eye.
    function swim(k, s, g, hs) {
      const TAU = Math.PI * 2, len = k.size, reach = Math.min(k.l, 0.95) - len * 0.56, across = k.d - len * 0.42, tall = (k.z1 - k.z0) * hs
      for (let i = 0; i < k.n; i++) {
        const a = trait(k.seed, i, 1), b = trait(k.seed, i, 2), c = trait(k.seed, i, 3), way = i % 2 ? -1 : 1, room = k.l - len * 0.56 - reach
        const pace = (0.11 + 0.08 * a) / Math.max(0.3, reach), th = way * (pace * s + 0.6 * Math.sin(pace * 0.61 * s + b * TAU)) + c * TAU
        const long = reach * (0.8 + 0.12 * Math.sin(pace * 0.23 * s + a * TAU)), wide = across * (0.6 + 0.32 * Math.sin(pace * 0.37 * s + b * TAU)), o = i * 8
        fish[o] = room * (k.n > 1 ? i / (k.n - 1) * 2 - 1 : 0) + long * Math.cos(th); fish[o + 1] = wide * Math.sin(th)
        fish[o + 2] = tall * (0.2 + 0.56 * ((i * 0.618 + a * 0.3) % 1) + 0.08 * Math.sin(pace * 0.83 * s + c * TAU))
        const hx = -long * Math.sin(th) * way, hy = wide * Math.cos(th) * way, h = Math.hypot(hx, hy) || 1
        fish[o + 3] = hx / h; fish[o + 4] = hy / h; fish[o + 5] = Math.sin(s * (5 + 2.5 * b) + a * TAU); fish[o + 6] = 0
        fish[o + 7] = (fish[o] * k.c - fish[o + 1] * k.s) * g[0] + (fish[o] * k.s + fish[o + 1] * k.c) * g[1]
      }
    }
    // Draw the fish that are not drawn yet and lie further away than `depth`.
    function shoal(k, depth, color, eye) {
      const len = k.size
      for (let i = 0; i < k.n; i++) {
        const o = i * 8, u = fish[o], v = fish[o + 1], z = fish[o + 2], hx = fish[o + 3], hy = fish[o + 4]
        if (fish[o + 6] || fish[o + 7] > depth) continue
        fish[o + 6] = 1
        wet(u + hx * len * 0.5, v + hy * len * 0.5, z); const nx = spot[0], ny = spot[1], size = spot[2] * len * (0.86 + 0.28 * trait(k.seed, i, 4))
        wet(u - hx * len * 0.26, v - hy * len * 0.26, z); const sx = spot[0], sy = spot[1], swing = fish[o + 5] * len * 0.13
        wet(u - hx * len * 0.5 - hy * swing, v - hy * len * 0.5 + hx * swing, z); const tx = spot[0], ty = spot[1]
        const dx = nx - sx, dy = ny - sy, d = Math.hypot(dx, dy) || 1, px = -dy / d, py = dx / d, h = size * 0.3, f = size * 0.17, mx = sx + dx * 0.55, my = sy + dy * 0.55
        ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(nx, ny)
        ctx.quadraticCurveTo(mx + px * h, my + py * h, sx + px * size * 0.03, sy + py * size * 0.03); ctx.lineTo(tx + px * f, ty + py * f)
        ctx.lineTo(tx + (sx - tx) * 0.35, ty + (sy - ty) * 0.35); ctx.lineTo(tx - px * f, ty - py * f); ctx.lineTo(sx - px * size * 0.03, sy - py * size * 0.03)
        ctx.quadraticCurveTo(mx - px * h, my - py * h, nx, ny); ctx.fill()
        if (size < 22) continue
        ctx.fillStyle = eye; ctx.beginPath(); ctx.arc(sx + dx * 0.78, sy + dy * 0.78 - size * 0.02, size * 0.035, 0, Math.PI * 2); ctx.fill()
      }
    }
    // Bubbles that rise from the filter at one end of the tank.
    function bubbles(k, s, hs, color) {
      const tall = (k.z1 - k.z0) * hs
      ctx.strokeStyle = color; ctx.lineWidth = 0.8; ctx.beginPath()
      for (let i = 0; i < 5; i++) {
        const f = (s / 3.4 + i * 0.2 + trait(k.seed, i, 5) * 0.12) % 1
        wet(-k.l * 0.86 + Math.sin(s * 2.1 + i * 2) * 0.012, -k.d * 0.45 + Math.cos(s * 1.7 + i) * 0.012, tall * (0.05 + 0.92 * f))
        const r = Math.max(0.6, spot[2] * k.size * (0.045 + 0.05 * f)); ctx.moveTo(spot[0] + r, spot[1]); ctx.arc(spot[0], spot[1], r, 0, Math.PI * 2)
      }
      ctx.stroke()
    }

    // The faint light around a lit tank, behind it (`tint` = its colour at an opacity).
    function halo(t, z, hs, tint, a) {
      const k = t.tank, p = P(k.x, k.y, z + (k.z0 + k.z1) / 2 * hs), r = (k.l + 0.55) * p[2], m = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r)
      m.addColorStop(0, tint(0.34 * a)); m.addColorStop(0.5, tint(0.15 * a)); m.addColorStop(1, tint(0))
      ctx.fillStyle = m; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill()
    }

    /* One placed body (see `solid` in the head of the file), its parts from the back to the front so that near ones
       cover what lies behind them. While the camera rests its paths are kept (`t.still`) and only filled again. */
    function solid(t, o) {
      const z = o.z, hs = o.hs == null ? 1 : o.hs, a = o.alpha == null ? 1 : o.alpha, tone = o.tone || 'text', c = P(t.x, t.y, z), g = slope(t.x, t.y, z)
      const e = P(t.x + 1, t.y, z), u = P(t.x, t.y, z + 1), sign = [c[0], c[1], e[0], e[1], g[1], u[1], hs].map(v => Math.round(v * 50)).join()
      const kept = t.still && t.still.sign === sign ? t.still : null
      if (!kept) t.still = { sign, parts: null }
      else if (!kept.parts && typeof Path2D === 'function') kept.parts = t.prims.map(() => ({}))
      const ca = Math.cos(t.turn), sa = Math.sin(t.turn), order = orderOf(t.body, g[0] * ca + g[1] * sa, g[1] * ca - g[0] * sa)
      const tiny = c[2] * t.unit < FINE * (env.low ? 1.5 : 1)
      // (the diffuser of a light bar is opal: bright even while it is off)
      const opal = o.dark && t.lights.length && t.lights[0].rise > 0 ? [ink('bg', 0.9 * a), ink('text', OPAL * a)] : null
      const wall = opal || (o.dark ? [ink('bg', 0.82 * a)] : [ink('card-2', 0.8 * a)]), face = opal || (o.dark ? [ink('bg', 0.88 * a)] : [ink('card-3', 0.84 * a)])
      const soft = opal || o.dark ? opal || [ink('bg', 0.5 * a), ink(tone, 0.05 * a)] : [ink('line-2', 0.85 * a)], mark = [ink(tone, 0.5 * a)], side = [ink('bg', 0.8 * a), ink(tone, 0.12 * a)]
      const glow = t.tank && o.glow, tint = v => glow && glow !== true ? `rgba(${glow.join()},${v})` : ink('accent-text', v)
      const rim = o.rim || ink(tone, 0.46 * a), wet2 = ink(tone, (glow ? 0.8 : 0.3) * a), thin = o.rim || ink(tone, 0.28 * a), hair = ink(tone, 0.34 * a), cord = ink(tone, 0.2 * a)
      ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.lineCap = 'round'
      // the fish of an aquarium: too small to see, they are left out
      const k = t.tank && t.tank.size * c[2] > 3 ? t.tank : null, s = o.now == null || env.low ? 20 : o.now / 1000, body = k && ink(tone, (glow ? 0.95 : 0.5) * a), eye = k && ink('bg', 0.9 * a)
      if (glow) halo(t, z, hs, tint, a)
      if (k) { dip(k, z, hs); swim(k, s, g, hs) }
      for (const i of order) {
        const p = t.prims[i], cache = kept && kept.parts ? kept.parts[i] : null
        if (k && p.inner) shoal(k, (p.inner[0] - k.x) * g[0] + (p.inner[1] - k.y) * g[1], body, eye)
        if (p.tone === 'glass' && p.z1 > p.z0) {
          if (k) { shoal(k, Infinity, body, eye); if (t.tank.size * c[2] > 7) bubbles(k, s, hs, ink(tone, 0.45 * a)); ctx.lineWidth = 1 }
        }
        if (p.fine && tiny || p.cord && o.cords === false || p.face && p.face[0] * g[0] + p.face[1] * g[1] <= 0) continue
        const geo = cache && cache.geo || (p.tube ? tube(p, z, hs, g, c[1] - u[1]) : p.line ? p.line.map(q => P(q[0], q[1], z + q[2] * hs)) : shape(p, z, hs, g))
        if (cache) cache.geo = geo
        if (p.tube) { paint(cache, 'lid', lid, geo.hull, p, face, rim); paint(cache, 'near', lid, geo.near, p, soft, rim); continue }
        if (p.leaf && !tiny) {
          paint(cache, 'rod', rod, geo, p, glow && p.inner ? [tint(0.3 * a)] : face, p.inner ? wet2 : hair)
          if (p.rib && c[2] * t.unit > 1) paint(cache, 'rib', rod, cache && cache.vein || p.rib.map(q => P(q[0], q[1], z + q[2] * hs)), p, null, thin)
          continue
        }
        if (p.tone === 'glass') {
          // a tank: faint panes, every edge of it seen through the glass
          paint(cache, 'lid', lid, geo, p, [tint((glow ? geo.flat ? 0.26 : 0.12 : geo.flat ? 0.08 : 0.03) * a)], geo.flat ? thin : rim)
          if (!geo.flat) paint(cache, 'cage', cage, geo, p, null, thin)
          continue
        }
        if (p.line) { paint(cache, 'rod', rod, geo, p, null, p.cord ? cord : p.face ? thin : hair); continue }
        const ink2 = p.tone === 'mark'
        if (!geo.flat) paint(cache, 'sides', sides, geo, p, ink2 ? side : wall, null)
        paint(cache, 'lid', lid, geo, p, ink2 ? mark : p.tone === 'soft' ? soft : face, ink2 && geo.flat ? null : geo.flat ? thin : rim)
        if (!geo.flat) paint(cache, 'edges', edges, geo, p, null, thin)
      }
    }
    /* The points of light of a placed body: a small bulb with a soft edge per outlet, a light bar along its line. */
    function bulbs(t, o) {
      const hs = o.hs == null ? 1 : o.hs
      t.lights.forEach((l, i) => {
        const color = o.color(i)
        if (!color) return
        ctx.save()
        if (l.slot) {
          const a = P(l.a[0], l.a[1], o.z + l.z * hs), b = P(l.b[0], l.b[1], o.z + l.z * hs), w = clamp(l.r * a[2] * 0.8, 2, 12)
          ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1])
          ctx.globalAlpha *= 0.3; ctx.lineWidth = w * 2; ctx.stroke(); ctx.globalAlpha /= 0.3; ctx.lineWidth = w; ctx.stroke()
          if (o.core) { ctx.strokeStyle = o.core; ctx.lineWidth = w * 0.45; ctx.stroke() }
        } else {
          const p = P(l.x, l.y, o.z + l.z * hs), r = clamp(l.r * p[2] * 0.32, 1.6, 4.5)
          ctx.fillStyle = color
          ctx.globalAlpha *= 0.28; ctx.beginPath(); ctx.arc(p[0], p[1], r * 2, 0, Math.PI * 2); ctx.fill()
          ctx.globalAlpha /= 0.28; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill()
        }
        ctx.restore()
      })
    }
    // How high the marks of a thing stand above its floor: a little above its top, but never above MARK_MAX – the
    // projection of the scene counts a height past half a storey as the floor above (a note over a ceiling lamp
    // jumped away while the floors were apart).
    const markZ = (t, hs) => Math.min(t.top * hs + 0.45, MARK_MAX)
    // Where the note of a board stands on the canvas, above the top of its thing (`side`: beside the state dot).
    function noteAt(t, z, hs, side) {
      const p = P(t.x, t.y, z + markZ(t, hs))
      return [p[0] - (side ? 11 : 0), p[1]]
    }
    // The state of the device an Objekt hangs on, above it: a filled dot while it is on – with the power it draws –,
    // a ring while it is off, a dashed ring without contact.
    function state(t, d, z, a) {
      const p = P(t.x, t.y, z + markZ(t, 1)), on = !!d.online && d.on === true
      const x = p[0] + (t.note ? 7 : 0)
      ctx.beginPath(); ctx.arc(x, p[1], on ? 3.5 : 3, 0, Math.PI * 2)
      if (on) { ctx.fillStyle = ink('ok', 0.95 * a); ctx.fill() }
      else {
        if (!d.online) ctx.setLineDash([2, 2])
        ctx.strokeStyle = ink(d.online ? 'text' : 'muted', 0.55 * a); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([])
      }
      if (!on || !(+d.power_w >= 1)) return
      ctx.textAlign = 'left'; ctx.fillStyle = ink('text-2', 0.85 * a)
      ctx.fillText(HO.num(Math.round(+d.power_w)) + ' W', x + 8, p[1])
      ctx.textAlign = 'center'
    }
    // The note of a board: a small sheet with a folded corner on a thin stem, the count of its open entries in it –
    // filled while something on it is new. `small`: on another floor, without the count.
    function drawNote(t, z, hs, a, side, small) {
      const at = noteAt(t, z, hs, side), base = P(t.x, t.y, z + t.top * hs), s = small ? 5 : 8, fold = small ? 3 : 5, news = t.note.news > 0
      ctx.beginPath(); ctx.moveTo(base[0], base[1]); ctx.lineTo(at[0], at[1] + s)
      ctx.strokeStyle = ink('text', 0.25 * a); ctx.lineWidth = 1; ctx.stroke()
      ctx.beginPath(); ctx.moveTo(at[0] - s, at[1] - s); ctx.lineTo(at[0] + s - fold, at[1] - s); ctx.lineTo(at[0] + s, at[1] - s + fold)
      ctx.lineTo(at[0] + s, at[1] + s); ctx.lineTo(at[0] - s, at[1] + s); ctx.closePath()
      ctx.fillStyle = news ? ink('accent-fill', 0.95 * a) : ink('bg', 0.9 * a); ctx.fill()
      ctx.strokeStyle = ink('accent-text', 0.9 * a); ctx.lineWidth = 1; ctx.stroke()
      ctx.beginPath(); ctx.moveTo(at[0] + s - fold, at[1] - s); ctx.lineTo(at[0] + s - fold, at[1] - s + fold); ctx.lineTo(at[0] + s, at[1] - s + fold); ctx.stroke()
      if (small || !t.note.open) return
      ctx.fillStyle = news ? ink('on-accent', a) : ink('text', 0.95 * a)
      ctx.fillText(t.note.open > 9 ? '9+' : String(t.note.open), at[0], at[1] + 1)
    }
    return {
      solid, bulbs,
      /* Draw the things of one floor, the far ones first. o = {floor (its id), z (height of its floor in the scene),
         hs (share of the heights: 1 on the floor shown, lower on the other floors while they are apart), alpha,
         chosen (id of the chosen thing), rows (the rows of the home by id), marks (state and note with their figures:
         the floor shown), now (the time of the frame in ms, null = nothing moves)} */
      draw(things, o) {
        const list = things.filter(t => t.floor === o.floor)
        if (!list.length || o.alpha < 0.01) return
        const depth = {}
        list.forEach(t => { depth[t.id] = P(t.x, t.y, o.z)[1] })
        list.sort((p, q) => depth[p.id] - depth[q.id])
        ctx.save()
        for (const t of list) {
          const glow = t.tank ? glowOf(t, o.rows) : null, chosen = t.id === o.chosen, lamp = t.lights.length > 0
          solid(t, { z: o.z, hs: o.hs, alpha: o.alpha, tone: chosen ? 'accent-text' : 'text', now: o.now, glow, dark: lamp && !t.tank, rim: chosen ? ink('accent-text', 0.9 * o.alpha) : null })
          if (glow) bulbs(t, { z: o.z, hs: o.hs, color: () => glow === true ? ink('accent-text', o.alpha) : `rgba(${glow.join()},${o.alpha})`, core: ink('text', 0.85 * o.alpha) })
          const d = o.marks && t.source === 'load' && t.device && o.rows[t.device]
          if (d) state(t, d, o.z, o.alpha)
          if (t.note) drawNote(t, o.z, o.hs, o.alpha, !!d, !o.marks)
        }
        ctx.restore()
      },
      /* The thing under a point of the canvas on the floor shown (z = 0), or null: `mark` = the point lies on the
         note of its board (it wins over the devices), else on the thing itself – only one that does something when
         chosen (a board or a device to show) can be tapped, plain furniture lets the room be chosen through it. */
      pick(things, floor, x, y, rows) {
        let best = null, bd = 22
        for (const t of things) {
          if (t.floor !== floor || !t.note) continue
          const at = noteAt(t, 0, 1, !!(t.source === 'load' && t.device && rows[t.device])), d = Math.hypot(at[0] - x, at[1] - y)
          if (d < bd) { bd = d; best = t }
        }
        if (best) return { t: best, mark: true }
        for (const t of things) {
          if (t.floor !== floor || !(t.note || (t.source === 'load' && t.device && rows[t.device]))) continue
          const pts = []
          for (const p of t.prims) {
            if (p.line) { if (!p.cord) p.line.forEach(q => pts.push(P(q[0], q[1], q[2]))) } else p.poly.forEach(q => { pts.push(P(q[0], q[1], p.z0)); pts.push(P(q[0], q[1], p.z1)) })
          }
          if (inHull(pts, x, y)) return { t, mark: false }
        }
        return null
      }
    }
  }
  /* The light of a thing that glows without being a lamp (`glow` in the library): null while everything it belongs to is
     off, [r, g, b] = the colour of its lamp, or the one chosen for the Objekt, true = the clear tone of water. */
  function glowOf(t, rows) {
    const q = (t.at && t.at.q) || {}, ids = t.device ? [t.device] : q.members || [String(t.id).replace(/^thing:(dev:)?/, '')]
    for (const id of ids) {
      const d = rows && rows[id]
      if (!d || !d.online || d.on !== true) continue
      const own = d.kind === 'light' && HO.lightColors ? HO.lightColors(d)[0] : null
      const set = !own && t.source === 'load' && (q.color || q.tone) && HO.floorplan && HO.floorplan.loadLight ? HO.floorplan.loadLight(q) : null
      return (own || (set && set.rgb) || null) || true
    }
    return null
  }
  // Does the point (x, y) lie inside the convex hull of the points (monotone chain)?
  function inHull(pts, x, y) {
    const s = pts.map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
    if (s.length < 3) return false
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const half = list => { const out = []; for (const p of list) { while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p) } out.pop(); return out }
    const hull = half(s).concat(half(s.slice().reverse()))
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length]
      if (cross(a, b, [x, y]) < 0) return false
    }
    return hull.length > 2
  }

  /* The readout of a chosen thing (help = {head(cap, name), row(device) – a line with its switch, rows (by id)}): the
     device it hangs on, and what is open on its board with the way to the board. */
  function readHTML(t, help) {
    const d = t.device && help.rows[t.device], n = t.note, esc = HO.esc
    const what = t.key && HO.planSymbols[t.key] ? HO.planSymbols[t.key].label : KIND_LABEL[t.kind] || 'Objekt'
    let html = help.head(t.source === 'device' ? 'Gerät' : 'Objekt', t.name || what)
    if (d) html += `<div class="sp-rows">${help.row(d)}</div>`
    if (!n) return html + (d ? '' : '<p class="small muted m0 mt8">Nur ein Symbol im Grundriss.</p>')
    const shown = n.items.slice(0, 5), more = n.items.length - shown.length
    const state = c => c.locked ? 'Privat' : c.fresh ? 'Neu' : c.pinned ? 'Angeheftet' : ''
    html += `<div class="sp-facts"><div><b>${n.open}</b><span>offen</span></div><div><b>${n.news}</b><span>neu</span></div></div>
      <span class="sp-cap">${esc(n.name)}</span>
      ${shown.length ? `<div class="sp-rows">${shown.map(c => `<div class="sp-row"><button type="button" class="sp-row-main" data-memo-open="${esc(n.id)}" title="Board öffnen">
        ${HO.icon(c.locked ? 'lock' : n.icon, 'sm')}<span>${esc(c.label)}</span><small>${state(c)}</small></button></div>`).join('')}</div>`
        : '<p class="small muted m0 mt8">Nichts offen.</p>'}
      ${more > 0 ? `<p class="small muted m0 mt8">und ${more} weitere</p>` : ''}
      <button type="button" class="btn sm mt10" data-memo-open="${esc(n.id)}">${HO.icon(n.icon, 'sm')} Board öffnen</button>`
    return html
  }

  HO.spatialThings = { OPAL, collect, refresh, note, place, setHeight, deckAt, painter, readHTML, glowOf }
})(window.HO)
