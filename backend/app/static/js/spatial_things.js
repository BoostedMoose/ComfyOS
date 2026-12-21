/* ComfyOS – the things of the floor plan in the view "Spatial" (since 0.42.0): plan symbols and Objekte ("Verbraucher",
   internally `loads`) stand at their place, size and turn as very simple bodies – blocks, slabs and discs in the line
   style of the scene, a plausible height per symbol (a table low and flat, a fridge tall, a sofa with a back). They are
   the quiet furniture of the scene: thin edges, faint faces, no colour of their own.

   - Collected for every floor (`collect`, called by spatial.js `buildThings` into `M.things`): every Objekt of a floor
     (with its plan symbol, or as a small body of its kind when it is drawn as a bubble) and every placed device that is
     shown as a plan symbol – but no lamp (its light and look belong to the lamps of the scene), no hub, nothing docked
     at a window, door or radiator.
   - An Objekt on a device shows its state above it: a filled dot while the device is on (with the power it draws), a
     ring while it is off, a dashed ring without contact – never colour alone. A lamp, a string of lights or candles
     among them shines while its device is on (since 0.44.0, spatial.js buildShines): the light is the scene's, the
     top of its body takes its colour.
   - An Objekt that carries a board of the pinboard (`board`, linked in the editor or on the pinboard) shows a small
     note with the count of its open entries (filled while something is new). Tapping the note or the Objekt chooses
     it: the readout lists the open entries (private ones only with their title, as everywhere) and opens the board
     as the dialog of the floor plan (`data-memo-open` → HO.memos.sheet).

   A thing in `M.things`: {id: 'thing:<load id>' | 'thing:dev:<device id>', source: 'load' | 'device', floor, level,
   zb (height of its floor against the floor shown), x, y, top (height of its top above its floor), key (plan symbol
   or null), kind (kind of an Objekt), name, device (id of the device it is or hangs on), board (id or null),
   note (what the board holds right now, see `note`), prims (its bodies in plan units), glow (set by spatial.js on a
   shining Objekt: the id of its light)}.

   HO.spatialThings.collect(M, storey)   the things of all floors of a model
   HO.spatialThings.refresh(M)           take the pinboard over anew (a new entry changes the count at once)
   HO.spatialThings.note(t)              {id, name, icon, open, news, items: [{label, locked, fresh, pinned}]} or null
   HO.spatialThings.painter(env)         {draw, pick} on the canvas of a scene (env: ctx, P, ink, low)
   HO.spatialThings.readHTML(t, help)    the readout of a chosen thing */
(function (HO) {
  'use strict'
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const SYMBOL_CELLS = 2                         // a plan symbol of size 1 covers two cells (floorplan.js SYMBOL_CELLS)
  const ROUND = 14                               // corners of a disc
  const MARK_MAX = 3.1                           // highest mark above a floor: below half a storey (spatial.js STOREY 6.4)
  const LIT_DEPTH = 0.3                          // a shining Objekt: the bodies whose top lies this close to its top take its light (the shade, the candles)
  /* The bodies of every plan symbol, in the units of its drawing (box of 48, centre 24/24, front towards the bottom
     edge; floorplan_symbols.js) and heights in cells (a wall is 3, a door 2.1): ['b', x0, y0, x1, y1, z0, z1] a block,
     ['c', cx, cy, r, z0, z1] a disc or column, ['l', x0, y0, z0, x1, y1, z1] a rod (a leg, a pole). */
  const legs = (x0, y0, x1, y1, z) => [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(p => ['l', p[0], p[1], 0, p[0], p[1], z])
  const SHAPES = {
    tv: [['b', 3, 17.5, 45, 30.5, 0, 0.55], ['b', 6, 21.5, 42, 24.5, 0.55, 1.4]],
    soundbar: [['b', 4, 19.5, 44, 28.5, 0, 0.22]],
    speaker: [['b', 13, 13, 35, 35, 0, 1.15]],
    hifi: [['b', 4, 11, 44, 37, 0, 0.85]],
    console: [['b', 8, 16, 40, 31, 0, 0.14]],
    computer: [['b', 33, 24.5, 38, 32.5, 0, 0.6], ['l', 24, 15.6, 0.88, 24, 15.6, 0.98], ['b', 10, 14, 38, 17.2, 0.98, 1.55]],
    printer: [['b', 10, 9, 38, 39, 0, 0.45]],
    router: [['b', 11, 21.5, 37, 35.5, 0, 0.18], ['l', 16, 23, 0.18, 16, 23, 0.6], ['l', 32, 23, 0.18, 32, 23, 0.6]],
    camera: [['b', 17, 8, 31, 20.5, 0, 0.3]],
    'floor-lamp': [['c', 12, 36, 5.5, 0, 0.05], ['l', 12, 36, 0.05, 12, 36, 1.95], ['l', 12, 36, 1.95, 32, 16, 1.8], ['c', 32, 16, 10, 1.55, 1.8]],
    'ceiling-lamp': [['c', 24, 24, 11, 2.8, 2.95]],
    'light-bar': [['b', 4, 20.5, 44, 27.5, 2.75, 2.85]],
    'spot-2': [['b', 12, 22, 36, 26, 2.92, 2.97], ['c', 13, 24, 7, 2.7, 2.92], ['c', 35, 24, 7, 2.7, 2.92]],
    'spot-3': [['b', 8, 22, 40, 26, 2.92, 2.97], ['c', 8.5, 24, 6.5, 2.7, 2.92], ['c', 24, 24, 6.5, 2.7, 2.92], ['c', 39.5, 24, 6.5, 2.7, 2.92]],
    sofa: [['b', 4, 14, 44, 34, 0, 0.5], ['b', 4, 14, 44, 19, 0.5, 0.95], ['b', 4, 19, 8.5, 34, 0.5, 0.68], ['b', 39.5, 19, 44, 34, 0.5, 0.68]],
    'corner-sofa': [['b', 4, 7, 44, 25, 0, 0.5], ['b', 4, 25, 25, 41, 0, 0.5], ['b', 4, 7, 44, 11.5, 0.5, 0.95], ['b', 4, 11.5, 8.5, 41, 0.5, 0.95]],
    armchair: [['b', 13, 13, 35, 35, 0, 0.5], ['b', 13, 13, 35, 17.5, 0.5, 0.95], ['b', 13, 17.5, 17, 35, 0.5, 0.68], ['b', 31, 17.5, 35, 35, 0.5, 0.68]],
    bed: [['b', 8, 5, 40, 43, 0, 0.55], ['b', 8, 5, 40, 7.5, 0.55, 1.1], ['b', 11, 8, 23, 16, 0.55, 0.66], ['b', 25, 8, 37, 16, 0.55, 0.66]],
    'single-bed': [['b', 14, 5, 34, 43, 0, 0.55], ['b', 14, 5, 34, 7.5, 0.55, 1.1], ['b', 17.5, 8, 30.5, 16, 0.55, 0.66]],
    table: legs(10.5, 15.5, 37.5, 32.5, 0.86).concat([['b', 9, 14, 39, 34, 0.86, 0.92], ['b', 13, 8, 21, 12.5, 0, 0.55], ['b', 27, 8, 35, 12.5, 0, 0.55],
      ['b', 13, 35.5, 21, 40, 0, 0.55], ['b', 27, 35.5, 35, 40, 0, 0.55], ['b', 3, 20, 7.5, 28, 0, 0.55], ['b', 40.5, 20, 45, 28, 0, 0.55]]),
    'round-table': [['l', 24, 24, 0, 24, 24, 0.86], ['c', 24, 24, 10.5, 0.86, 0.92], ['b', 20, 6, 28, 10.5, 0, 0.55], ['b', 20, 37.5, 28, 42, 0, 0.55],
      ['b', 6, 20, 10.5, 28, 0, 0.55], ['b', 37.5, 20, 42, 28, 0, 0.55]],
    desk: legs(5.5, 10.5, 42.5, 25.5, 0.86).concat([['b', 4, 9, 44, 27, 0.86, 0.92], ['b', 18, 30, 30, 39, 0, 0.55]]),
    plant: [['c', 24, 24, 5, 0, 0.5], ['c', 24, 24, 12, 0.6, 1.25]],
    bathtub: [['b', 5, 14, 43, 34, 0, 0.65]],
    fridge: [['b', 12, 11, 36, 36, 0, 2.05]],
    washer: [['b', 12, 12, 36, 36, 0, 1]],
    dishwasher: [['b', 12, 12, 36, 36, 0, 1]],
    stove: [['b', 12, 12, 36, 36, 0, 1]],
    coffee: [['b', 14, 12, 34, 28, 0, 0.5]],
    fan: [['c', 24, 24, 5, 0, 0.05], ['l', 24, 24, 0.05, 24, 24, 1.15], ['c', 24, 24, 14, 1.15, 1.25]],
    vacuum: [['c', 24, 24, 13, 0, 0.12]],
    car: [['b', 13, 4, 35, 44, 0, 0.6], ['b', 15, 14, 33, 35, 0.6, 1.3]]
  }
  // An Objekt drawn as a bubble in the plan (no plan symbol): a small body of its kind (floorplan.js LOAD_KINDS).
  const BUBBLE = {
    lamp: [['c', 24, 24, 5, 0, 0.05], ['l', 24, 24, 0.05, 24, 24, 1.45], ['c', 24, 24, 8, 1.45, 1.7]],
    string_lights: [['b', 10, 21, 38, 27, 0, 0.1]],
    candles: [['c', 20, 24, 2.5, 0, 0.25], ['c', 27, 21, 2.5, 0, 0.35], ['c', 27, 28, 2.5, 0, 0.2]],
    radio: [['b', 14, 17, 34, 31, 0, 0.45]],
    tv: [['b', 8, 20, 40, 28, 0, 0.5], ['b', 10, 22.5, 38, 25.5, 0.5, 1.15]],
    fan: [['c', 24, 24, 5, 0, 0.05], ['l', 24, 24, 0.05, 24, 24, 1.1], ['c', 24, 24, 11, 1.1, 1.2]],
    heater: [['b', 14, 16, 34, 32, 0, 0.6]],
    appliance: [['b', 14, 14, 34, 34, 0, 0.8]]
  }
  // the names of the kinds of Objekte (floorplan.js LOAD_KINDS) for the readout of one without a name
  const KIND_LABEL = { lamp: 'Lampe', string_lights: 'Lichterkette', candles: 'Kerzen und Kamin', radio: 'Radio und Musik', tv: 'Fernseher',
    fan: 'Ventilator', heater: 'Heizgerät', appliance: 'Objekt' }

  // One axis of a drawing stretched by `stretch` (as floorplan_symbols.js lays a symbol out anew): the ends within
  // `cap` of the edge only move outwards, the middle stretches.
  function axisMap(half, cap, stretch) {
    const extra = half * (stretch - 1), inner = half - cap
    if (!(extra > 1e-6)) return t => t
    if (inner < 0.5) return t => t > 1e-6 ? t + extra : t < -1e-6 ? t - extra : t
    const slope = (inner + extra) / inner
    return t => Math.abs(t) <= inner ? t * slope : t + (t > 0 ? extra : -extra)
  }

  // A thing of a floor: its bodies laid out in plan units at its place, size, stretch and turn (as symbolBox of the
  // floor plan; a bubble without a symbol has the size of one).
  function make(id, f, zb, q, key, extra) {
    const spec = key ? SHAPES[key] : BUBBLE[extra.kind] || BUBBLE.appliance, sym = key ? HO.planSymbols[key] : null
    const size = key ? clamp(+q.size || 1, 0.5, 4) : 1, stretch = key ? clamp(+q.stretch || 1, 0.25, 8) : 1
    const rot = key ? ((Math.round(+q.rot || 0) % 360) + 360) % 360 : 0, a = rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a)
    const k = SYMBOL_CELLS * size / 48, kx = k * stretch, m = Math.min(k, kx), w = sym ? sym.w : 20, h = sym ? sym.h : 20
    const fx = axisMap(w / 2, Math.min(w, h) / 2, kx / m), fy = axisMap(h / 2, Math.min(w, h) / 2, k / m)
    const x = +q.x || 0, y = +q.y || 0
    const turn = (lx, ly) => [x + lx * ca - ly * sa, y + lx * sa + ly * ca]
    const at = (ux, uy) => turn(fx(ux - 24) * m, fy(uy - 24) * m)
    const prims = spec.map(s => {
      if (s[0] === 'l') return { line: [at(s[1], s[2]).concat([s[3]]), at(s[4], s[5]).concat([s[6]])] }
      if (s[0] === 'b') return { poly: [at(s[1], s[2]), at(s[3], s[2]), at(s[3], s[4]), at(s[1], s[4])], z0: s[5], z1: s[6], round: false }
      const x0 = fx(s[1] - s[3] - 24) * m, x1 = fx(s[1] + s[3] - 24) * m, y0 = fy(s[2] - s[3] - 24) * m, y1 = fy(s[2] + s[3] - 24) * m, poly = []
      for (let i = 0; i < ROUND; i++) {
        const t = i / ROUND * Math.PI * 2
        poly.push(turn((x0 + x1) / 2 + Math.cos(t) * (x1 - x0) / 2, (y0 + y1) / 2 + Math.sin(t) * (y1 - y0) / 2))
      }
      return { poly, z0: s[4], z1: s[5], round: true }
    })
    // the outward side of every edge of a body, for what faces the eye
    for (const p of prims) {
      if (!p.poly) continue
      const cx = p.poly.reduce((s, q) => s + q[0], 0) / p.poly.length, cy = p.poly.reduce((s, q) => s + q[1], 0) / p.poly.length
      p.norm = p.poly.map((q, i) => {
        const r = p.poly[(i + 1) % p.poly.length], nx = -(r[1] - q[1]), ny = r[0] - q[0], mx = (q[0] + r[0]) / 2 - cx, my = (q[1] + r[1]) / 2 - cy
        return nx * mx + ny * my < 0 ? [-nx, -ny] : [nx, ny]
      })
    }
    const top = Math.max.apply(null, prims.map(p => p.line ? Math.max(p.line[0][2], p.line[1][2]) : p.z1))
    prims.sort((p, q) => (p.line ? p.line[0][2] : p.z0) - (q.line ? q.line[0][2] : q.z0))   // bottom first, once (not every frame)
    return Object.assign({ id, floor: f.id, level: f.level || 0, zb, x, y, top, key: key || null, prims, board: null, note: null }, extra)
  }

  /* The things of every floor of a model (see the head of the file). A device shown as a plan symbol that is a lamp,
     a hub or docked at an opening is left out; so is a symbol this file has no body for. */
  function collect(M, storey) {
    const out = [], here = M.floor.level || 0
    for (const f of M.floors) {
      const zb = ((f.level || 0) - here) * storey, docked = {}
      for (const o of f.openings || []) if (o) [o.device_id].concat(o.extra_ids || []).forEach(id => { if (id) docked[id] = true })
      for (const id of Object.keys(f.devices || {})) {
        const q = f.devices[id], d = M.rowById[id]
        if (!q || !q.furniture || !SHAPES[q.furniture] || docked[id] || !d || d.hub || d.kind === 'light') continue
        out.push(make('thing:dev:' + id, f, zb, q, q.furniture, { source: 'device', device: id, name: d.name || '', kind: d.kind }))
      }
      for (const l of f.loads || []) {
        if (!l || l.x == null || l.y == null) continue
        const key = l.furniture && SHAPES[l.furniture] ? l.furniture : null
        out.push(make('thing:' + l.id, f, zb, l, key, { source: 'load', device: l.device_id || null, board: l.board || null,
          name: l.name || '', kind: BUBBLE[l.kind] ? l.kind : 'lamp' }))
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
    // One body: the sides that face the eye faintly filled, the top a little more, thin edges – the posts at its
    // corners (on a round body only at its outline) and the foot of the sides one sees. `lit`: the colour its top
    // takes from the light of a shining Objekt (since 0.44.0), or null.
    function body(p, z, hs, a, tone, g, lit) {
      const z0 = z + p.z0 * hs, z1 = z + Math.max(p.z1 * hs, p.z0 * hs + 0.02), n = p.poly.length
      const B = p.poly.map(q => P(q[0], q[1], z0)), T = p.poly.map(q => P(q[0], q[1], z1))
      const vis = p.norm.map(v => v[0] * g[0] + v[1] * g[1] > 0)
      if (!env.low) {
        ctx.beginPath()
        for (let i = 0; i < n; i++) {
          if (!vis[i]) continue
          const j = (i + 1) % n
          ctx.moveTo(B[i][0], B[i][1]); ctx.lineTo(B[j][0], B[j][1]); ctx.lineTo(T[j][0], T[j][1]); ctx.lineTo(T[i][0], T[i][1]); ctx.closePath()
        }
        ctx.fillStyle = ink(tone, 0.035 * a); ctx.fill()
      }
      ctx.beginPath()
      T.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]) })
      ctx.closePath()
      ctx.fillStyle = ink(tone, (env.low ? 0.045 : 0.07) * a); ctx.fill()
      if (lit) { ctx.fillStyle = lit; ctx.fill() }
      ctx.strokeStyle = ink(tone, 0.36 * a); ctx.lineWidth = 1; ctx.stroke()
      ctx.beginPath()
      for (let i = 0; i < n; i++) {
        const before = vis[(i + n - 1) % n], j = (i + 1) % n
        if (p.round ? before !== vis[i] : before || vis[i]) { ctx.moveTo(B[i][0], B[i][1]); ctx.lineTo(T[i][0], T[i][1]) }
        if (vis[i]) { ctx.moveTo(B[i][0], B[i][1]); ctx.lineTo(B[j][0], B[j][1]) }
      }
      ctx.strokeStyle = ink(tone, 0.2 * a); ctx.stroke()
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
      /* Draw the things of one floor, the far ones first. o = {floor (its id), z (height of its floor in the scene),
         hs (share of the heights: 1 on the floor shown, lower on the other floors while they are apart), alpha,
         chosen (id of the chosen thing), rows (the rows of the home by id), marks (state and note with their figures:
         the floor shown), lit (since 0.44.0: the colour of the light of a thing's `glow` right now, or null – the
         tops of its uppermost bodies take it)} */
      draw(things, o) {
        const list = things.filter(t => t.floor === o.floor)
        if (!list.length || o.alpha < 0.01) return
        const depth = {}
        list.forEach(t => { depth[t.id] = P(t.x, t.y, o.z)[1] })
        list.sort((p, q) => depth[p.id] - depth[q.id])
        ctx.save()
        ctx.lineJoin = 'round'; ctx.lineCap = 'round'
        for (const t of list) {
          const chosen = t.id === o.chosen, tone = chosen ? 'accent-text' : 'text', a = o.alpha * (chosen ? 2.2 : 1)
          const g = slope(t.x, t.y, o.z), lit = o.lit && t.glow ? o.lit(t.glow) : null
          for (const p of t.prims) {
            if (p.line) {
              const u = P(p.line[0][0], p.line[0][1], o.z + p.line[0][2] * o.hs), v = P(p.line[1][0], p.line[1][1], o.z + p.line[1][2] * o.hs)
              ctx.beginPath(); ctx.moveTo(u[0], u[1]); ctx.lineTo(v[0], v[1]); ctx.strokeStyle = ink(tone, 0.3 * a); ctx.lineWidth = 1; ctx.stroke()
            } else body(p, o.z, o.hs, a, tone, g, lit && p.z1 >= t.top - LIT_DEPTH ? lit : null)
          }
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
            if (p.line) p.line.forEach(q => pts.push(P(q[0], q[1], q[2])))
            else p.poly.forEach(q => { pts.push(P(q[0], q[1], p.z0)); pts.push(P(q[0], q[1], p.z1)) })
          }
          if (inHull(pts, x, y)) return { t, mark: false }
        }
        return null
      }
    }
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

  HO.spatialThings = { collect, refresh, note, painter, readHTML, SHAPES }
})(window.HO)
