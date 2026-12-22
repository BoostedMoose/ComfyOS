/* ComfyOS – floor plan: view and editor (mouse + touch through pointer events)
   Only walls are drawn. Every area enclosed by walls all around is automatically a room.
   Doors, windows and radiators go onto the walls; devices are placed freely.
   Since 0.25 a plan has several floors (one is shown and edited at a time, see "Several floors") and balconies or
   terraces (`decks`: a closed outline drawn like a wall; they lie outside, the weather passes over them). */
(function (HO) {
  'use strict'
  const SNAP = 0.25, VSNAP = 0.4, WSNAP = 0.3, ESNAP = 0.7, EPS = 1e-3
  // grid snapping can be switched off (editor preference in the browser); snapping to wall points/walls always stays on
  let gridSnap = (() => { try { return localStorage.getItem('ho.fpSnap') !== '0' } catch (e) { return true } })()
  const snap = (v, s = SNAP) => gridSnap ? Math.round(v / s) * s : Math.round(v * 1000) / 1000
  const COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)   // touch: larger handles
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const r3 = v => Math.round(v * 1000) / 1000
  const clone = o => JSON.parse(JSON.stringify(o))
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0]
  /* Devices in the plan. A device is a node of one fixed size (radius R, nodePx); the diamond of a group is
     GROUP_SCALE times as large. Only a plan symbol (floorplan_symbols.js) has a size of its own: at size 1 its box of 48
     units covers SYMBOL_CELLS cells – it keeps its proportion to the rooms at every zoom; SYMBOL_MIN_PX keeps it
     readable on very small plans. DOT = radius of a status dot (docked device, plan symbol), MARK = radius of a mark
     (battery, lock, no contact, fault), both as a share of R. */
  const GROUP_SCALE = 1.3, DOT = 0.38, MARK = 0.48, COUNT_MARK = 0.6
  // radius of the disc of a device in pixels, at `ppu` pixels per cell
  const nodePx = ppu => clamp(ppu * 0.5, 8, 13)
  const MAX_DOCKED = 4   // devices at one window, door or radiator (floorplan_store.MAX_DOCKED)
  const SYMBOL_CELLS = 2, SYMBOL_STEP = 0.1, SYMBOL_TURN = 45, SYMBOL_MIN_PX = 26   // (how far a symbol is scaled: HO.planSymbolLimits)
  const SYMBOL_SNAP = 6   // degrees: turning with the knob snaps to a multiple of SYMBOL_TURN this close to it (since 0.29)
  const BAR_MIN_PX = 14, BAR_BOX = 7   // a light bar may be thin (since 0.46): only its length stays readable; units its frame is high
  // Several floors: what every floor holds of its own (floorplan_store.CONTENT_KEYS, since 0.29 plus `loads`) and how
  // many a plan can have
  const CONTENT = ['walls', 'rooms', 'openings', 'devices', 'groups', 'decks', 'stairs', 'loads'], MAX_FLOORS = 8, GROUND_ID = 'ground'
  const STAIR_MIN = 0.5, STAIR_MAX = 6, STAIR_WIDTH = 2   // width of a staircase in cells (floorplan_store.STAIR_WIDTH)
  /* Loads ("Verbraucher", since 0.29): appliances without intelligence of their own – a floor lamp, a string of lights,
     a radio – put into the plan only for the picture. They hang on a switchable device (`device_id`, optional) and are
     on while it is on: a light glows in its white tone or colour (since 0.29.1 `color`) and brightness, a string of
     lights twinkles, candles flicker, a radio or TV sends sound waves. Kinds as floorplan_store.LOAD_KINDS: label, icon
     of the bubble, the plan symbol a new one gets (where symbols are allowed), light or sound, effect, the white tone a
     light starts with (`tone`, not stored while it is the one of its kind). */
  const LOAD_KINDS = {
    lamp: { label: 'Lampe', icon: 'light', symbol: 'floor-lamp', light: true, tone: 'warm' },
    string_lights: { label: 'Lichterkette', icon: 'light', symbol: 'light-bar', light: true, effect: 'sparkle', tone: 'warm' },
    candles: { label: 'Kerzen und Kamin', icon: 'flame', light: true, effect: 'candle', tone: 'candle' },
    radio: { label: 'Radio und Musik', icon: 'media', symbol: 'hifi', sound: true },
    tv: { label: 'Fernseher', icon: 'media', symbol: 'tv', sound: true },
    fan: { label: 'Ventilator', icon: 'switch', symbol: 'fan' },
    heater: { label: 'Heizgerät', icon: 'flame' },
    appliance: { label: 'Anderes Gerät', icon: 'switch' }
  }
  // white tones of a light among the loads: name and kelvin (floorplan_store.LOAD_TONES; candle light since 0.29.1)
  const LOAD_TONES = { candle: ['Kerzenlicht', 2200], warm: ['Warmweiß', 2700], neutral: ['Neutralweiß', 4000], cold: ['Kaltweiß', 6500] }
  // symbols of the bubble a load can carry instead of a plan symbol (since 0.29.1, `icon` – Basic, like the bubble)
  const LOAD_ICONS = [['light', 'Glühbirne'], ['switch', 'Stecker'], ['media', 'Lautsprecher'], ['flame', 'Flamme'],
    ['sparkle', 'Funkeln'], ['sun', 'Sonne'], ['bolt', 'Strom'], ['note', 'Notiz'], ['cart', 'Einkauf']]
  const HEX = /^#[0-9a-f]{6}$/i
  // The key of the plan symbol a stored entry carries – `furniture` of a device or load, `icon` of a group (which can
  // also be the glyph of a device kind) – or ''; and how that symbol is scaled and turned.
  const SYM_FIELDS = ['size', 'rot', 'stretch']
  // what the view "Spatial" sets: metres above the floor (0 = on it), vertical size in metres, light upwards (since 0.46)
  const STAND_FIELDS = ['height', 'tall', 'up']
  const symKey = e => { const key = e && (e.furniture || (e.members && e.icon)); return key && HO.planSymbols[key] ? key : '' }
  // Is an entry drawn as a symbol that is no lamp but shines while its device is on (an aquarium)? Its light against that
  // of a lamp (as in "Spatial").
  const isTank = e => { const key = symKey(e); return !!key && !!HO.planSymbols[key].glow }
  const GLOW_FAINT = 0.45
  // White tone of a light among the loads: the chosen one or the one of its kind.
  const loadTone = l => LOAD_TONES[l.tone] ? l.tone : ((LOAD_KINDS[l.kind] || LOAD_KINDS.lamp).tone || 'warm')
  // The colour a light among the loads shines in as [r, g, b]: its own colour (since 0.29.1) or its white tone.
  const loadRgb = l => HEX.test(l.color || '') ? HO.hexToRgb(l.color) : HO.mirekToRgb(1e6 / LOAD_TONES[loadTone(l)][1])
  // Brightness of a light of a load in per cent (100 is not stored).
  const loadBrightness = l => clamp(Math.round(+l.brightness || 100), 10, 100)
  const MAX_LOADS = 80   // per floor (floorplan_store.MAX_LOADS)
  // Editor preferences in the browser (like the grid): the neighbouring floor shines through, points snap to its walls
  const readPref = (key, fallback) => { try { const v = localStorage.getItem(key); return v == null ? fallback : v !== '0' } catch (e) { return fallback } }
  const writePref = (key, on) => { try { localStorage.setItem(key, on ? '1' : '0') } catch (e) { } }
  const EFFECTS_PREF = 'ho.fpEffects'   // button "Effekte": lamp light and sound waves on or off, per browser (since 0.28)
  let ghostOn = readPref('ho.fpGhost', true), floorSnap = readPref('ho.fpFloorSnap', true)

  /* ---------- Geometrie */
  const edgeOf = (w, i) => [w.pts[i], w.pts[i + 1], w.bend[i] || null]
  // control point such that the curve passes through m at t = 0.5 (dragging at the middle of the edge)
  const ctrlFor = (a, b, m) => [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2]
  const midOf = (a, b, c) => c ? [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

  // SVG path of a wall: straight pieces as lines, bent ones as quadratic curves.
  function pathOf(w) {
    let d = `M${w.pts[0][0]} ${w.pts[0][1]}`
    for (let i = 0; i < w.pts.length - 1; i++) {
      const [, b, c] = edgeOf(w, i)
      d += c ? `Q${c[0]} ${c[1]} ${b[0]} ${b[1]}` : `L${b[0]} ${b[1]}`
    }
    return d
  }
  // Wall as a sequence of straight pieces – every bend is split into twelve short segments (basis for areas and hits).
  function flatten(w) {
    const out = []
    for (let i = 0; i < w.pts.length - 1; i++) {
      const [a, b, c] = edgeOf(w, i)
      out.push(a)
      if (c) for (let k = 1; k < 12; k++) {
        const t = k / 12, u = 1 - t
        out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]])
      }
    }
    out.push(w.pts[w.pts.length - 1])
    return out
  }
  /* The walls as what stands in the way – of light (castNow) and, in the view "Spatial", of a data line: segments
     [ax, ay, bx, by] without the stretches the openings `cuts` ([{a, b, glass}]) take out of them. `solid` = what is
     left of the walls, `glass` = the stretches of the cuts marked `glass`. An opening lies on its wall: at most 0.2
     cells from it. (Up to 0.40.3 a part of castNow; a function of its own since 0.41.0, HO.floorplan.castSegments.) */
  function castSegments(walls, cuts) {
    // where c0 + c1·s lies between lo and hi on the stretch s = 0…1, or null
    const range = (c0, c1, lo, hi) => {
      if (Math.abs(c1) < 1e-9) return c0 >= lo && c0 <= hi ? [0, 1] : null
      const s0 = (lo - c0) / c1, s1 = (hi - c0) / c1, from = Math.max(0, Math.min(s0, s1)), to = Math.min(1, Math.max(s0, s1))
      return to - from > 1e-6 ? [from, to] : null
    }
    const solid = [], glass = [], near = 0.2
    for (const w of walls) {
      const f = flatten(w)
      for (let i = 0; i < f.length - 1; i++) {
        const p = f[i], q = f[i + 1], ex = q[0] - p[0], ey = q[1] - p[1]
        if (Math.abs(ex) + Math.abs(ey) < 1e-6) continue
        let keep = [[0, 1]]
        for (const o of cuts) {
          // the stretch of this piece of wall that lies within the opening: along it (strictly between its ends –
          // a wall that only meets the jamb stays whole) and close to it
          const ax = o.b[0] - o.a[0], ay = o.b[1] - o.a[1], L = Math.hypot(ax, ay), wx = p[0] - o.a[0], wy = p[1] - o.a[1]
          const along = range((wx * ax + wy * ay) / (L * L), (ex * ax + ey * ay) / (L * L), 0.01 / L, 1 - 0.01 / L)
          const off = along && range((ax * wy - ay * wx) / L, (ax * ey - ay * ex) / L, -near, near)
          if (!off) continue
          const from = Math.max(along[0], off[0]), to = Math.min(along[1], off[1])
          if (to - from < 1e-6) continue
          if (o.glass) glass.push([p[0] + ex * from, p[1] + ey * from, p[0] + ex * to, p[1] + ey * to])
          keep = [].concat.apply([], keep.map(k => [[k[0], Math.min(k[1], from)], [Math.max(k[0], to), k[1]]].filter(part => part[1] - part[0] > 1e-6)))
        }
        for (const k of keep) solid.push([p[0] + ex * k[0], p[1] + ey * k[0], p[0] + ex * k[1], p[1] + ey * k[1]])
      }
    }
    return { solid, glass }
  }
  // Liegt der Punkt im Vieleck? (Strahl-Verfahren)
  function inside(poly, p) {
    let ins = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j]
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) ins = !ins
    }
    return ins
  }
  // Bounding box of a polygon: top left corner, width, height.
  function bbox(poly) {
    const xs = poly.map(p => p[0]), ys = poly.map(p => p[1])
    const x = Math.min(...xs), y = Math.min(...ys)
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  // Signed area of a polygon (the winding direction determines the sign).
  function area(poly) {
    let a = 0
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]
    return a / 2
  }
  // Centroid of a polygon; for an area without extent the centre of its bounding box.
  function centroid(poly) {
    let a = 0, cx = 0, cy = 0
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]
      a += f; cx += (poly[j][0] + poly[i][0]) * f; cy += (poly[j][1] + poly[i][1]) * f
    }
    if (Math.abs(a) < 1e-9) { const b = bbox(poly); return [b.x + b.w / 2, b.y + b.h / 2] }
    return [cx / (3 * a), cy / (3 * a)]
  }
  // Drop a point onto a segment: position on the segment (t = 0…1), foot point and distance.
  function project(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9
    const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1)
    const q = [a[0] + dx * t, a[1] + dy * t]
    return { t, q, d: dist(p, q) }
  }
  // free width of an area at the height of p (for the label); `holes` = rooms lying inside it
  function chord(poly, p, holes) {
    let l = -Infinity, r = Infinity
    for (const ring of [poly].concat(holes || [])) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j]
        if ((yi > p[1]) === (yj > p[1])) continue
        const x = xi + (p[1] - yi) * (xj - xi) / (yj - yi)
        if (x <= p[0]) l = Math.max(l, x); else r = Math.min(r, x)
      }
    }
    return isFinite(l) && isFinite(r) ? r - l : 2
  }
  const edgeDist = (poly, p) => Math.min(...poly.map((a, i) => project(p, a, poly[(i + 1) % poly.length]).d))
  // Does the point lie in the area of a room – inside its outline, but not in a room that lies inside it (`holes`)?
  const inArea = (poly, holes, p) => inside(poly, p) && !(holes || []).some(h => inside(h, p))
  // label point: centroid, unless it lies outside, in a room inside this one (`holes`) or close to a wall (L shape, arcs)
  function labelPoint(poly, holes) {
    const c = centroid(poly), bb = bbox(poly), hs = holes || []
    const gap = q => Math.min(edgeDist(poly, q), ...hs.map(h => edgeDist(h, q)))
    let best = null, bd = -1
    for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
      const q = [bb.x + bb.w * i / 24, bb.y + bb.h * j / 24]
      if (!inArea(poly, hs, q)) continue
      const d = gap(q)
      if (d > bd) { bd = d; best = q }
    }
    if (inArea(poly, hs, c) && gap(c) >= bd * 0.7) return c
    return best || c
  }

  /* ---------- Rooms from walls: intersections, graph, closed areas */
  function segIntersect(p, r, q, s) {   // segments p+t·r and q+u·s → list [t, u]
    const den = cross(r, s), Lr = Math.hypot(...r) || 1e-9, Ls = Math.hypot(...s) || 1e-9
    const qp = [q[0] - p[0], q[1] - p[1]]
    if (Math.abs(den) > 1e-9 * Lr * Ls) {
      const t = cross(qp, s) / den, u = cross(qp, r) / den, tt = 0.01 / Lr, tu = 0.01 / Ls
      return t >= -tt && t <= 1 + tt && u >= -tu && u <= 1 + tu ? [[clamp(t, 0, 1), clamp(u, 0, 1)]] : []
    }
    if (Math.abs(cross(qp, r)) / Lr > 0.01) return []   // parallel, not on one line
    // collinear: end points of the one on the other
    const out = [], rr = Lr * Lr, ss = Ls * Ls
    for (const e of [q, [q[0] + s[0], q[1] + s[1]]]) {
      const t = ((e[0] - p[0]) * r[0] + (e[1] - p[1]) * r[1]) / rr
      if (t > 0 && t < 1) out.push([t, null])
    }
    for (const e of [p, [p[0] + r[0], p[1] + r[1]]]) {
      const u = ((e[0] - q[0]) * s[0] + (e[1] - q[1]) * s[1]) / ss
      if (u > 0 && u < 1) out.push([null, u])
    }
    return out
  }
  // Compute the closed areas (rooms) from the walls: split walls at their intersections, merge nearby points,
  // walk the cycles and leave out the outer area.
  function computeFaces(walls) {
    const segs = []
    for (const w of walls) {
      const f = flatten(w)
      for (let i = 0; i < f.length - 1; i++) if (dist(f[i], f[i + 1]) > EPS) segs.push({ p: f[i], r: [f[i + 1][0] - f[i][0], f[i + 1][1] - f[i][1]], cuts: [0, 1] })
    }
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const A = segs[i], B = segs[j]
      for (const [t, u] of segIntersect(A.p, A.r, B.p, B.r)) { if (t != null) A.cuts.push(t); if (u != null) B.cuts.push(u) }
    }
    // merge nodes (grid hash)
    const verts = [], grid = new Map(), TOL = 0.02
    // Number of the corner point at this place – one already known in the immediate vicinity is reused.
    const vid = q => {
      const gx = Math.round(q[0] / TOL), gy = Math.round(q[1] / TOL)
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const k of grid.get((gx + dx) + ',' + (gy + dy)) || []) if (dist(verts[k], q) < TOL) return k
      }
      verts.push(q); const key = gx + ',' + gy
      grid.set(key, [...(grid.get(key) || []), verts.length - 1])
      return verts.length - 1
    }
    const adj = new Map(), add = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b) }
    for (const s of segs) {
      const ts = [...new Set(s.cuts.map(t => Math.round(t * 1e6) / 1e6))].sort((a, b) => a - b)
      let prev = null
      for (const t of ts) {
        const v = vid([s.p[0] + s.r[0] * t, s.p[1] + s.r[1] * t])
        if (prev != null && prev !== v) { add(prev, v); add(v, prev) }
        prev = v
      }
    }
    // remove open wall ends – they bound no area
    let pruned = true
    while (pruned) {
      pruned = false
      for (const [v, ns] of adj) if (ns.size < 2) { for (const n of ns) adj.get(n).delete(v); adj.delete(v); pruned = true }
    }
    const sorted = new Map()
    for (const [v, ns] of adj) sorted.set(v, [...ns].sort((a, b) =>
      Math.atan2(verts[a][1] - verts[v][1], verts[a][0] - verts[v][0]) - Math.atan2(verts[b][1] - verts[v][1], verts[b][0] - verts[v][0])))
    const seen = new Set(), faces = []
    for (const [u0, ns] of sorted) for (const v0 of ns) {
      if (seen.has(u0 + '>' + v0)) continue
      const poly = []
      let u = u0, v = v0, guard = 0
      while (!seen.has(u + '>' + v) && guard++ < 5000) {
        seen.add(u + '>' + v); poly.push(verts[u])
        const list = sorted.get(v), i = list.indexOf(u)
        const w = list[(i - 1 + list.length) % list.length]
        u = v; v = w
      }
      const A = area(poly)
      if (A > 0.05 && poly.length >= 3) faces.push({ poly, area: A })   // inner areas; the outer border has a negative area
    }
    faces.sort((a, b) => a.area - b.area)
    // A closed run of walls that stands free inside a room (a column, a shaft, a room in a hall) is an area of its own;
    // the room around it keeps its whole outline and gets it as a hole (`holes`): its label and its anchor stay outside
    // of it. `spot` = where the label lay without the holes – the anchor a room had before the inner one was drawn.
    for (const f of faces) {
      // only the areas directly inside: one nested deeper is the hole of the area around it, not of this one
      const inner = faces.filter(g => g.area < f.area && g.label && inside(f.poly, g.label))
      const holes = inner.filter(g => !inner.some(h => h !== g && h.area > g.area && inside(h.poly, g.label))).map(g => g.poly)
      f.holes = holes
      f.label = labelPoint(f.poly, holes)
      f.spot = holes.length ? labelPoint(f.poly) : f.label
    }
    return faces
  }
  // assign the room entries (name, link) to the areas – through their anchor point. An area with a room inside it first
  // takes back the anchor that still lies where its label was before that room was drawn (`spot`), then every area –
  // the smallest first – takes an anchor in its own area, not in the holes.
  function assign(faces, rooms) {
    const used = new Set(), own = new Map()
    const pick = cand => cand.sort((a, b) => (!!b.room_id - !!a.room_id))[0] || null
    for (const f of faces) {
      if (!(f.holes || []).length || rooms.some(r => inArea(f.poly, f.holes, [r.x, r.y]))) continue
      const cand = rooms.filter(r => !used.has(r.id) && dist([r.x, r.y], f.spot) < 0.01)
      // an older plan kept the anchor of a centred inner room at this very point: that room keeps the linked one
      const shared = cand.length > 1 && faces.some(h => f.holes.indexOf(h.poly) >= 0 && dist(h.label, f.spot) < 0.01)
      const room = shared ? cand.sort((a, b) => (!!a.room_id - !!b.room_id))[0] : pick(cand)
      if (room) { used.add(room.id); own.set(f, room) }
    }
    return faces.map(f => {
      let room = own.get(f) || null
      if (!room) {
        room = pick(rooms.filter(r => !used.has(r.id) && inArea(f.poly, f.holes, [r.x, r.y])))
        if (room) used.add(room.id)
      }
      return { face: f, room }
    })
  }

  // convert old plans (rooms as polygons/rectangles, lines) into walls + room anchors
  function normWall(w, closed) {
    let pts = (w.pts || []).map(p => [+p[0], +p[1]])
    let bend = pts.map((_, i) => (w.bend && w.bend[i]) || null)
    if (closed && pts.length >= 3) { pts = [...pts, pts[0]] } else bend = bend.slice(0, pts.length - 1)
    return { id: w.id || uid('w'), pts, bend: bend.slice(0, pts.length - 1) }
  }
  // Balcony or terrace: a closed outline, stored like a wall whose last point repeats the first.
  function normDeck(d) {
    const w = normWall(d, false)
    if (dist(w.pts[0], w.pts[w.pts.length - 1]) > EPS) { w.pts.push([...w.pts[0]]); w.bend.push(null) }
    w.id = d.id || uid('d')
    if (d.surface === 'tiles' || d.surface === 'plain') w.surface = d.surface   // without it: planks of wood
    return w
  }
  // Bring what one floor holds into the form that is drawn: clean walls, openings and decks, switch rooms of the old
  // kind to anchor points, a device is in one group only.
  function normContent(src) {
    const c = {}
    c.walls = (src.walls || []).filter(w => w.pts && w.pts.length >= 2).map(w => normWall(w, false))
    c.rooms = []
    for (const r of src.rooms || []) {
      if (!r.pts && r.w != null) r.pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]
      if (r.pts && r.pts.length >= 3) {
        const w = normWall({ pts: r.pts, bend: r.bend }, true)
        c.walls.push(w)
        const at = labelPoint(flatten(w).slice(0, -1))
        c.rooms.push({ id: r.id || uid('r'), name: r.name || 'Raum', room_id: r.room_id || null, x: at[0], y: at[1] })
      } else if (r.x != null && r.y != null && !r.pts) c.rooms.push({ id: r.id || uid('r'), name: r.name || 'Raum', room_id: r.room_id || null, x: +r.x, y: +r.y })
    }
    for (const l of src.lines || []) if (l.pts && l.pts.length >= 2) c.walls.push(normWall(l, false))
    c.openings = (src.openings || []).map(o => ({ ...o, type: ['door', 'window', 'passage', 'radiator'].includes(o.type) ? o.type : 'window', side: o.side === -1 ? -1 : 1 }))
    c.devices = src.devices && typeof src.devices === 'object' ? src.devices : {}
    const grouped = new Set()
    c.groups = (src.groups || []).map(g => {
      const out = { id: g.id || uid('g'), name: g.name || '', icon: g.icon || '', x: +g.x || 0, y: +g.y || 0,
        members: (g.members || []).filter(id => !grouped.has(id) && grouped.add(id)) }
      // size, turn and stretch of its plan symbol (since 0.45) – also of one this version does not know: kept as stored
      if (out.icon) for (const key of SYM_FIELDS) if (g[key] != null) out[key] = g[key]
      for (const key of STAND_FIELDS) if (g[key] != null) out[key] = g[key]
      return out
    }).filter(g => g.members.length)
    for (const id of grouped) delete c.devices[id]
    c.decks = (src.decks || []).filter(d => d.pts && d.pts.length >= 3).map(normDeck)
    c.stairs = (src.stairs || []).filter(t => t && t.a && t.b).map(t => ({ id: t.id || uid('s'), a: [+t.a[0], +t.a[1]], b: [+t.b[0], +t.b[1]],
      width: clamp(+t.width || STAIR_WIDTH, STAIR_MIN, STAIR_MAX) }))
    // loads (since 0.29): kept as stored, with an id and a known kind
    c.loads = (src.loads || []).filter(l => l && l.x != null && l.y != null).map(l => Object.assign({}, l,
      { id: l.id || uid('l'), x: +l.x || 0, y: +l.y || 0, kind: LOAD_KINDS[l.kind] ? l.kind : 'lamp' }))
    return c
  }

  /* ---------- Several floors (since 0.25)
     Stored (floorplan_store.py): walls, rooms, openings, devices, groups and decks at the top level are the floor with
     level 0, every further floor carries the same six lists in `floors` (level > 0 above, < 0 below). A plan from
     before 0.25 simply has one floor.
     Drawn: the working plan (normPlan) holds all floors in one form in `levels` (bottom to top) and one of them as
     `floor` – the floor shown and edited. `plan.walls`, `plan.rooms`, … always are the lists of this floor, so
     everything that draws or edits works on one floor and cannot reach another one by accident. Size, address and
     display settings are shared. JSON.stringify(plan) – and with it saving and the undo history – yields the stored
     form again (toJSON). */
  // Name of a floor: its own, or one from its level.
  const floorLabel = f => f.name || (f.level === 0 ? 'Erdgeschoss' : f.level > 0 ? f.level + '. Obergeschoss' : f.level === -1 ? 'Keller' : -f.level + '. Untergeschoss')
  const floorShort = f => f.name || (f.level === 0 ? 'EG' : f.level > 0 ? f.level + '. OG' : f.level === -1 ? 'KG' : -f.level + '. UG')
  // Give the floors levels without gaps around `ground` (level 0) and sort them bottom to top. A further floor without
  // a level goes on top.
  function relevel(levels, ground) {
    const rank = f => f.level > 0 ? f.level : 1e9
    const above = levels.filter(f => f !== ground && f.level >= 0).sort((a, b) => rank(a) - rank(b))
    const below = levels.filter(f => f !== ground && f.level < 0).sort((a, b) => b.level - a.level)
    ground.level = 0
    above.forEach((f, i) => { f.level = i + 1 })
    below.forEach((f, i) => { f.level = -i - 1 })
    levels.sort((a, b) => a.level - b.level)
  }
  // The stored form of a working plan: the floor with level 0 at the top level, the others in `floors`.
  function storedPlan(p) {
    const out = Object.assign({}, p), ground = p.levels.find(f => f.level === 0) || p.levels[0]
    CONTENT.forEach(key => { out[key] = ground[key] })
    out.floor_id = ground.id; out.floor_name = ground.name
    out.floors = p.levels.filter(f => f !== ground).map(f => {
      const floor = { id: f.id, name: f.name, level: f.level }
      CONTENT.forEach(key => { floor[key] = f[key] })
      return floor
    })
    return out
  }
  // Bring the plan from the server into the form that is drawn: add defaults, bring every floor into one form and open
  // the floor `floorId` (without it or if it is gone: the one with level 0).
  function normPlan(plan, floorId) {
    const p = clone(plan || {})
    p.width = p.width || 24; p.height = p.height || 14; p.address = p.address || ''; p.show_names = p.show_names !== false; p.weather = p.weather !== false; p.warnings = p.warnings !== false
    p.home_name = p.home_name || ''
    p.shadow = p.shadow !== false; p.north = ((Math.round(+p.north || 0) % 360) + 360) % 360
    const ground = Object.assign({ id: p.floor_id || GROUND_ID, name: p.floor_name || '', level: 0 }, normContent(p)), levels = [ground]
    for (const f of Array.isArray(p.floors) ? p.floors : []) {
      if (f && typeof f === 'object' && levels.length < MAX_FLOORS) levels.push(Object.assign({ id: f.id || uid('f'), name: f.name || '', level: Math.round(+f.level) || 0 }, normContent(f)))
    }
    relevel(levels, ground)
    for (const key of CONTENT.concat(['floors', 'floor_id', 'floor_name', 'lines'])) delete p[key]
    // what belongs to the floors is not an own, listed property of the plan: it is reached through `floor`
    const hide = (key, spec) => Object.defineProperty(p, key, Object.assign({ enumerable: false, configurable: true }, spec))
    hide('levels', { value: levels, writable: true })
    hide('floor', { value: levels.find(f => f.id === floorId) || ground, writable: true })
    CONTENT.forEach(key => hide(key, { get() { return p.floor[key] }, set(value) { p.floor[key] = value } }))
    hide('toJSON', { value: () => storedPlan(p) })
    return p
  }
  // All floors of a plan in one form, bottom to top, each with `label` and `short` – for pages that only read the plan
  // as /api/floorplan delivers it (groups of all floors, choice of a floor, "is anything drawn at all").
  function floorsOf(plan) {
    const p = plan || {}
    let list = p.levels
    if (!list) {
      const ground = { id: p.floor_id || GROUND_ID, name: p.floor_name || '', level: 0 }
      CONTENT.forEach(key => { ground[key] = p[key] || (key === 'devices' ? {} : []) })
      list = [ground].concat((Array.isArray(p.floors) ? p.floors : []).filter(f => f && typeof f === 'object'))
        .sort((a, b) => (a.level || 0) - (b.level || 0))
    }
    return list.map(f => Object.assign({}, f, { label: floorLabel(f), short: floorShort(f) }))
  }

  /* ---------- Turned view (since 0.31): a view can show the plan turned by quarter turns – the view "Grundriss" of the
     home page turns a wide home upright on a phone, so that it fills the screen. The plan is never stored turned: the
     view draws a turned copy (every point, the plan symbols and north move along – text stays upright; sun, wind and
     shadows stay true) and turns it back before anything is handed out or saved (mount: turnIn, planOut). */
  // One point turned a quarter clockwise in a plan of height H: [x, y] -> [H − y, x].
  const turnPoint = (p, H) => [r3(H - p[1]), r3(p[0])]
  // Turn what one floor holds a quarter clockwise, in place (the floor is in the form normContent returns).
  function turnContent(c, H) {
    const pts = list => list.map(p => p ? turnPoint(p, H) : null)
    const move = o => { const p = turnPoint([+o.x || 0, +o.y || 0], H); o.x = p[0]; o.y = p[1] }
    // a plan symbol turns with the plan; a bubble has no direction
    const spin = o => {
      if (!symKey(o)) return
      const rot = (((Math.round(+o.rot || 0) + 90) % 360) + 360) % 360
      if (rot) o.rot = rot; else delete o.rot
    }
    for (const w of (c.walls || []).concat(c.decks || [])) { w.pts = pts(w.pts); w.bend = pts(w.bend || []) }
    for (const r of c.rooms || []) move(r)
    for (const o of c.openings || []) { if (o.a && o.b) { o.a = turnPoint(o.a, H); o.b = turnPoint(o.b, H) } }
    for (const id of Object.keys(c.devices || {})) { move(c.devices[id]); spin(c.devices[id]) }
    for (const g of c.groups || []) { move(g); spin(g) }
    for (const t of c.stairs || []) { t.a = turnPoint(t.a, H); t.b = turnPoint(t.b, H) }
    for (const l of c.loads || []) { move(l); spin(l) }
  }
  // A plan turned by `quarters` quarter turns clockwise (negative = back) – always a fresh copy in the stored form.
  function turnPlan(plan, quarters) {
    const out = clone(normPlan(plan))
    for (let n = ((quarters % 4) + 4) % 4; n > 0; n--) {
      const H = out.height
      turnContent(out, H)
      for (const f of out.floors || []) turnContent(f, H)
      out.height = out.width; out.width = H
      out.north = (out.north + 90) % 360
    }
    return out
  }

  /* ---------- Device symbols */
  // The plan symbol of a stored device, load or group (symKey; `size`, `rot` in degrees, `stretch`) – or null for the
  // standard bubble. Since 0.28 a symbol scales freely: `size` is its height, `stretch` its width against the drawn
  // proportion (a long light bar). k/kx = cells per symbol unit along its height and width; lw/lh = its own half width
  // and height before the turn; hw/hh = half width and height of the box the turned symbol covers, in cells (u = one
  // pixel). The lines keep their width at every scale (non-scaling stroke in app.css).
  // Since 0.29 the drawing is never distorted: it is drawn at one scale `m` (the smaller of k and kx) and stretched
  // smartly by ax/ay along the longer side (HO.planSymbolShape – a slot keeps its round ends); `rot` in whole degrees.
  function symbolBox(entry, u) {
    const key = symKey(entry), sym = key && HO.planSymbols[key]
    if (!sym) return null
    const { size, stretch } = HO.planSymbolScale(key, entry), rot = ((Math.round(Number(entry.rot) || 0) % 360) + 360) % 360, bar = sym.lamp === 'bar'
    const k = Math.max(SYMBOL_CELLS * size / 48, bar ? BAR_MIN_PX * u / (sym.w * stretch) : SYMBOL_MIN_PX * u / 48), kx = k * stretch, m = Math.min(k, kx)
    const a = rot * Math.PI / 180, w = sym.w * kx / 2, h = (bar ? BAR_BOX : sym.h) * k / 2
    return { key, sym, size, rot, stretch, k, kx, m, ax: kx / m, ay: k / m, lw: w, lh: h,
      hw: Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)), hh: Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)) }
  }
  // One mark at a device (centre x/y, radius b): 'battery', 'lock', 'offline', 'error' (extra = 'alarm' lets it blink)
  // or 'count' (extra = the number of devices in a group).
  function markSVG(type, x, y, b, extra) {
    const f = v => Math.round(v * b * 1e4) / 1e4, at = `transform="translate(${r3(x)} ${r3(y)})"`, disc = `<circle r="${f(1)}"/>`
    if (type === 'count') return `<g class="fp-badge count" ${at}>${disc}<text y="${f(0.36)}" font-size="${f(1.05)}" text-anchor="middle">${extra}</text></g>`
    if (type === 'battery') return `<g class="fp-badge battery" ${at}>${disc}<rect x="${f(-0.5)}" y="${f(-0.29)}" width="${f(0.8)}" height="${f(0.58)}" rx="${f(0.1)}"/><rect x="${f(0.32)}" y="${f(-0.14)}" width="${f(0.14)}" height="${f(0.28)}"/></g>`
    if (type === 'lock') return `<g class="fp-badge lock" ${at}><title>${HO.esc(HO.LOCK_HINT || 'Gesperrt')}</title>${disc}<rect x="${f(-0.43)}" y="${f(-0.1)}" width="${f(0.86)}" height="${f(0.57)}" rx="${f(0.1)}"/><path d="M${f(-0.24)} ${f(-0.1)}V${f(-0.29)}a${f(0.24)} ${f(0.24)} 0 0 1 ${f(0.48)} 0V${f(-0.1)}"/></g>`
    if (type === 'offline') return `<g class="fp-badge offline" ${at}>${disc}<path d="M${f(-0.4)} ${f(-0.4)}L${f(0.4)} ${f(0.4)}M${f(0.4)} ${f(-0.4)}L${f(-0.4)} ${f(0.4)}"/></g>`
    return `<g class="fp-badge error ${extra || ''}" ${at}>${disc}<path d="M0 ${f(-0.48)}V${f(0.12)}M0 ${f(0.48)}v.001"/></g>`
  }
  // Does a device carry a mark that asks for attention (deviceMarks, without the lock)?
  const markedRow = d => !d.online || !!d.alarm || !!(d.errors && d.errors.length) || noticed(d) || HO.lowBattery(d)
  // The marks of one device around its symbol (cx/cy = corner bottom right, b = radius of a mark) – the same places for
  // every symbol: lock top left, no contact or fault bottom right, weak battery top right. At a plan symbol the status
  // dot sits top right (`dot`), the battery moves to the bottom left.
  function deviceMarks(d, cx, cy, b, dot) {
    const fault = d.alarm || (d.errors && d.errors.length) || noticed(d)
    return (d.locked ? markSVG('lock', -cx, -cy, b) : '') +
      (HO.lowBattery(d) ? markSVG('battery', dot ? -cx : cx, dot ? cy : -cy, b) : '') +
      (!d.online ? markSVG('offline', cx, cy, b) : fault ? markSVG('error', cx, cy, b, d.alarm ? 'alarm' : '') : '')
  }
  // The light outlets of a plan symbol in its stretch (box = symbolBox), in drawing units (planSymbolBody `lights`); a lamp
  // shown as something that is no fixture shines from its middle.
  function outletsOf(box) {
    const body = HO.planSymbolBody(box.key, box.ax, box.ay)
    return body && body.lights.length ? body.lights : [{ x: 24, y: 24, r: 6 }]
  }
  /* The lamps `rows` of the group `g` by the way they shine (`up`, set in "Spatial") when they share one light – a bar, a
     single bulb, a node –: {up, down}. They lie on top of each other there, each over the whole light, never side by side
     (since 0.48.0): from above one sees the upper lamps in the fixture and the light of the lower ones on the floor. Null
     when all shine the same way or the symbol (`box`) has several outlets, which take the colours in turn. */
  function waysOf(g, box, rows) {
    const lamps = Array.isArray(g.up) ? rows.filter(d => d && d.kind === 'light') : [], up = lamps.filter(d => g.up.indexOf(d.id) >= 0)
    if (!up.length || up.length === lamps.length || (box && outletsOf(box).length > 1)) return null
    return { up, down: lamps.filter(d => up.indexOf(d) < 0) }
  }
  /* Where a lamp at (x, y) shines from, in plan units: {a, b – the line its light and its colours lie along, both the same
     for a single point –, slot – that whole line shines –, pts – its outlets, r – how thick a bar is (0 = a point)}. */
  function lampShape(box, x, y) {
    if (!box) return { a: [x, y], b: [x, y], pts: [[x, y]], slot: false, r: 0 }
    const c = Math.cos(box.rot * Math.PI / 180), s = Math.sin(box.rot * Math.PI / 180), list = outletsOf(box), slot = list[0].slot ? list[0] : null
    const at = q => { const dx = (q[0] - 24) * box.m, dy = (q[1] - 24) * box.m; return [r3(x + dx * c - dy * s), r3(y + dx * s + dy * c)] }
    const pts = slot ? [at(slot.a), at(slot.b)] : list.map(l => at([l.x, l.y]))
    return { a: pts[0], b: pts[pts.length - 1], pts, slot: !!slot, r: slot ? slot.r * box.m : 0 }
  }
  const NARROW = /[iljtfrI1.,:;'|!()\s-]/, WIDE = /[mwMW@%]/, CAPITAL = /[A-ZÄÖÜ0-9&]/
  // About how wide a text is, in font sizes – by kinds of letters, without asking the browser for a layout.
  function textWidth(text) {
    let w = 0
    for (const c of String(text)) w += NARROW.test(c) ? 0.32 : WIDE.test(c) ? 0.88 : CAPITAL.test(c) ? 0.66 : 0.55
    return w
  }
  const crosses = (a, b) => Math.abs(a.x - b.x) < a.hw + b.hw && Math.abs(a.y - b.y) < a.hh + b.hh
  /* Which names have room on the plan (since 0.45): labels = [{key, x, y, hw, hh – the box of the text –, at – its node –,
     rank}], blocks = the nodes and room names [{key, x, y, hw, hh}]. By rank (0 = chosen, always shown), then by key, a
     name stays if it crosses neither one that stays nor the node of another; what its own node stands on does not count.
     Returns the keys that stay. */
  function namesThatFit(labels, blocks) {
    const kept = []
    for (const l of labels.slice().sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : 1))) {
      const under = b => b.key !== 'room' && Math.abs(l.at[0] - b.x) < b.hw && Math.abs(l.at[1] - b.y) < b.hh
      if (l.rank === 0 || (!kept.some(k => crosses(k, l)) && !blocks.some(b => b.key !== l.key && crosses(b, l) && !under(b)))) kept.push(l)
    }
    return new Set(kept.map(l => l.key))
  }
  // Does a watcher report something at this device (since 0.36)? Shown with the mark of a fault.
  const noticed = d => !!(HO.alerts && HO.alerts.issues(d).length)

  /* Position of the sun (simplified NOAA formulas, accurate to ~1°): az = azimuth from north clockwise, el = elevation.
     Purely local – only needs the approximate place, no query to the internet. */
  function sunPos(date, lat, lon) {
    const rad = Math.PI / 180, d = date.getTime() / 864e5 - 10957.5          // Tage seit J2000.0
    const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d
    const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L))
    const ha = ((18.697374558 + 24.06570982441908 * d) % 24) * 15 * rad + lon * rad - ra, la = lat * rad
    const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha))
    const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha))
    return { az: (az / rad + 360) % 360, el: el / rad }
  }
  HO.sunPos = sunPos
  /* Position and phase of the moon (low-precision formulas, accurate to about 2°): az and el like sunPos, phase = lit
     share of the disc (0 = new moon, 1 = full moon). Purely local as well. */
  function moonPos(date, lat, lon) {
    const rad = Math.PI / 180, d = date.getTime() / 864e5 - 10957.5
    const lng = (218.316 + 13.176396 * d) * rad, anomaly = (134.963 + 13.064993 * d) * rad, node = (93.272 + 13.229350 * d) * rad
    const l = lng + 6.289 * rad * Math.sin(anomaly), b = 5.128 * rad * Math.sin(node), e = 23.439 * rad
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l))
    const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l))
    const ha = ((18.697374558 + 24.06570982441908 * d) % 24) * 15 * rad + lon * rad - ra, la = lat * rad
    const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha))
    const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha))
    // phase from the angle between moon and sun along the ecliptic
    const g = (357.529 + 0.98560028 * d) * rad, sun = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad
    return { az: (az / rad + 360) % 360, el: el / rad, phase: (1 - Math.cos(l - sun)) / 2 }
  }
  HO.moonPos = moonPos
  /* Sun and moon right now at the place of the home (geo = [lat, lon]; without one the middle of Germany) – or the time
     of day a preview forces (owner/development: HO.state.fxTime 'day' | 'dusk' | 'night'; or
     any position {az, el, moon: {az, el, phase}}). The night of the preview has a bright moon. One place for the floor
     plan and the view "Spatial" (since 0.42.0). */
  function skyNow(geo) {
    const tm = HO.state && HO.state.fxTime
    if (tm && typeof tm === 'object') return { az: +tm.az || 0, el: +tm.el || 0, moon: tm.moon || null }
    if (tm === 'day') return { az: 215, el: 32, moon: null }
    if (tm === 'dusk') return { az: 262, el: -2, moon: null }
    if (tm === 'night') return { az: 20, el: -25, moon: { az: 150, el: 38, phase: 0.85 } }
    const at = geo || [51.16, 10.45], now = new Date()
    return Object.assign(sunPos(now, at[0], at[1]), { moon: moonPos(now, at[0], at[1]) })
  }
  HO.skyNow = skyNow
  /* The effect lab of the editor ("Effekte testen", since 0.45, js/floorplan_fxlab.js): only under the owner licence. It
     asks for the effective plan, not HO.can – that says yes to everybody while limits are off; the owner's preview as
     Basic or Pro hides it like the rest. */
  const labAllowed = () => !!HO.weatherFx && !!HO.ents && HO.ents.plan === 'owner'
  const ownScript = document.currentScript ? document.currentScript.src : ''
  let labScript = null
  // Load the script of the lab the first time it is opened (same version as this script).
  function loadLab() {
    if (HO.fxLab) return Promise.resolve()
    if (!labScript) {
      labScript = new Promise((resolve, reject) => {
        const s = document.createElement('script')
        s.src = ownScript.replace('/floorplan.js', '/floorplan_fxlab.js')
        s.onload = resolve
        s.onerror = () => { labScript = null; s.remove(); reject(new Error('Die Effekte konnten nicht geladen werden.')) }
        document.head.appendChild(s)
      })
    }
    return labScript
  }

  /* Scale of the heat map – one source for image and legend: only the span of the heating schedule (backend: lowest to
     highest heating value of the active routine, without "off"/frost protection), whole degrees, at least 4 °C wide. What
     the thermostats currently measure or have set does not shift the scale – every room gets the colour that
     corresponds to its temperature on this fixed scale (below without colour, above full). Without a schedule 10–25 °C. */
  function heatScale(range) {
    let lo = range && isFinite(+range[0]) ? +range[0] : 10, hi = range && isFinite(+range[1]) ? +range[1] : 25
    if (lo > hi) { const x = lo; lo = hi; hi = x }
    lo = Math.floor(lo); hi = Math.ceil(hi)
    if (hi - lo < 4) { const c = (lo + hi) / 2; lo = Math.floor(c - 2); hi = Math.ceil(c + 2) }
    return [lo, hi]
  }
  /* ---------- What hangs at an opening, and where its room is – shared by the plan and the view "Spatial" */
  const isContact = d => !!d && d.kind !== 'cover' && (d.kind === 'contact' || d.open != null)
  const dockedIds = o => (o.device_id ? [o.device_id] : []).concat(o.extra_ids || [])
  const faceMemo = new Map()
  // The areas of a list of walls, remembered for the last few lists (every floor and every view asks for its own again).
  function facesOf(walls) {
    const key = JSON.stringify(walls)
    let hit = faceMemo.get(key)
    if (!hit) {
      hit = computeFaces(walls)
      if (faceMemo.size > 15) faceMemo.delete(faceMemo.keys().next().value)
      faceMemo.set(key, hit)
    }
    return hit
  }
  // room side of a window from the geometry (independent of drawing direction and stored side):
  // 1/-1 = the room lies left/right of the edge a→b, null = both sides/no room (interior window) -> the stored side applies
  function openingSide(o, faces) {
    const L = dist(o.a, o.b) || 1, m = midOf(o.a, o.b), n = [-(o.b[1] - o.a[1]) / L, (o.b[0] - o.a[0]) / L]
    const at = k => faces.some(f => inside(f.poly, [m[0] + n[0] * k, m[1] + n[1] * k]))
    const pos = at(0.4), neg = at(-0.4)
    return pos === neg ? null : pos ? 1 : -1
  }
  // side an element points "inwards" to: windows always open into the room, otherwise the chosen side
  const innerSide = (o, faces) => (o.type === 'window' ? openingSide(o, faces) : null) || (o.side === -1 ? -1 : 1)

  /* How a device sounds right now: {plays, level (0…1)}. A further part (surround speaker, sub, second box of a stereo
     pair) has no capability `playing` of its own: its row names its main device (`part_of`) – it plays exactly when that
     one plays, with its volume and mute. */
  function soundOf(row, byId) {
    const m = row && !HO.caps.has(row, 'playing') && row.part_of && byId[row.part_of] ? byId[row.part_of] : row
    const plays = !!m && !!row.online && !!m.online && HO.caps.has(m, 'playing') && !!m.playing && !m.muted && (m.volume == null || m.volume > 0)
    return { plays, level: !m || m.volume == null ? 0.5 : clamp(m.volume / 60, 0.2, 1) }
  }

  /* ---------- Heat map: soft, radial glow around every placed thermostat.
     Colour = measured temperature on the scale of the heating schedule (heatScale), linear: transparent at the lower end
     of the scale, HEAT_MAX at the upper end. Several thermostats do not add up: every place gets the mean of its sources
     weighted by proximity, and only the fall-off with the path through the home thins it out. Walls and windows stop the
     glow, doors let it through. */
  const HEAT_R = 3.6     // half-value distance in grid cells (long, soft fall-off)
  const HEAT_MAX = 0.68  // highest opacity: the warmest places stay restrained, accent outlines stand out
  const heatMemo = new Map()
  /* The heat of one floor as a small image: floor = its lists as stored, width/height = the plan, devices = the rows of
     the home, heatRange = the span of the heating schedule. Returns {key (the same as long as the image is), canvas (to
     be stretched over the plan), width, height, cold: [{x, y, r}] – where an open window lets cold air in, in plan units}
     or null without a thermostat that measures. Only computed when plan or temperatures change. */
  function heatImage({ floor, width: W, height: H, devices, heatRange }) {
    const db = {}, walls = floor.walls || [], openings = (floor.openings || []).filter(o => o.a && o.b), placed = floor.devices || {}
    for (const d of devices || []) db[d.id] = d
    const faces = facesOf(walls), rows = o => dockedIds(o).map(id => db[id]).filter(Boolean)
    const [lo, hi] = heatScale(heatRange), k = d => clamp((+d.temperature - lo) / (hi - lo), 0, 1)
    const live = d => d && d.kind === 'thermostat' && d.online && d.temperature != null
    // heat sources: radiators with a docked thermostat (whole width; several thermostats: the mean) …
    const warmth = o => { const list = rows(o).filter(live); return list.length ? list.reduce((sum, x) => sum + k(x), 0) / list.length : null }
    // into the room from an opening: unit vector
    const inwards = o => { const sd = innerSide(o, faces), L = dist(o.a, o.b) || 1; return [-(o.b[1] - o.a[1]) / L * sd, (o.b[0] - o.a[0]) / L * sd] }
    const src = openings.filter(o => o.type === 'radiator' && warmth(o) != null).map(o => {
      const n = inwards(o), count = Math.max(2, Math.ceil(dist(o.a, o.b) / 0.15)), seeds = []
      for (let i = 0; i <= count; i++) { const t = i / count; seeds.push([r3(o.a[0] + (o.b[0] - o.a[0]) * t + n[0] * 0.3), r3(o.a[1] + (o.b[1] - o.a[1]) * t + n[1] * 0.3)]) }
      return { seeds, k: warmth(o) }
    })
    // … and freely placed thermostats (not docked)
    const docked = new Set([].concat.apply([], openings.map(dockedIds)))
    for (const id of Object.keys(placed)) if (live(db[id]) && !docked.has(id)) src.push({ seeds: [[+placed[id].x, +placed[id].y]], k: k(db[id]) })
    if (!src.length) return null
    // open windows: slightly inside the room, as large as the window is wide
    const cold = openings.filter(o => o.type === 'window' && rows(o).some(x => isContact(x) && x.online && x.open)).map(o => {
      const n = inwards(o), m = midOf(o.a, o.b)
      return { x: r3(m[0] + n[0] * 0.15), y: r3(m[1] + n[1] * 0.15), r: r3(clamp(dist(o.a, o.b) * 0.75, 1.2, 2.4)) }
    })
    const tint = HO.accentRGB()   // the heat map glows in the accent colour (follows an own Pro colour)
    const key = JSON.stringify([W, H, walls, openings.map(o => [o.type, o.a, o.b, o.side]), src, tint])
    let canvas = heatMemo.get(key)
    if (!canvas) {
      canvas = heatCanvas(W, H, walls, openings, faces.map(f => f.poly), src, tint)
      if (heatMemo.size > 7) heatMemo.delete(heatMemo.keys().next().value)
      heatMemo.set(key, canvas)
    }
    return { key, canvas, width: W, height: H, cold }
  }
  // Compute the image of heatImage: heat spreads from the sources through the rooms, walls stop it.
  function heatCanvas(W, H, walls, openings, polys, src, tint) {
    const cs = Math.max(0.08, W / 320), gw = Math.ceil(W / cs), gh = Math.ceil(H / cs), N = gw * gh
    const cx = i => (i + 0.5) * cs
    // 1) blocking: outside the rooms, walls; open doors again
    const blocked = new Uint8Array(N)
    if (polys.length) {
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const p = [cx(x), cx(y)]
        if (!polys.some(poly => inside(poly, p))) blocked[y * gw + x] = 1
      }
    }
    // Block or release all cells of the heat grid within distance r around a segment (walls, passages).
    const stamp = (a, b, r, val) => {
      const x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - r) / cs)), x1 = Math.min(gw - 1, Math.ceil((Math.max(a[0], b[0]) + r) / cs))
      const y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r) / cs)), y1 = Math.min(gh - 1, Math.ceil((Math.max(a[1], b[1]) + r) / cs))
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (project([cx(x), cx(y)], a, b).d < r) blocked[y * gw + x] = val
    }
    for (const w of walls) { const f = flatten(w); for (let i = 0; i < f.length - 1; i++) stamp(f[i], f[i + 1], cs * 0.8, 1) }
    for (const o of openings) if (o.type === 'door' || o.type === 'passage') stamp(o.a, o.b, cs * 1.3, 0)
    // 2) per thermostat: path distance (Dijkstra on the grid, 8 neighbours, no diagonal through wall corners)
    //    Per cell: warm = sum (value × proximity), near = sum of the proximity, gap = how far all sources are away
    //    (product of the fall-off remainders). Proximity = (HEAT_R / path)² – right at a source only it counts. The
    //    fall-off has a broad shoulder (remainder squared): around the thermostat the full colour of the room stands,
    //    only further away does it thin out – that way a warm room reads as warm as a whole.
    const warm = new Float32Array(N), near = new Float32Array(N), gap = new Float32Array(N).fill(1), maxD = HEAT_R * 7
    const dd = new Float64Array(N)   // Float32 would round when comparing and discard nodes
    for (const s of src) {
      dd.fill(Infinity)
      const heap = []
      for (const q of s.seeds) {
        const sx = clamp(Math.floor(q[0] / cs), 0, gw - 1), sy = clamp(Math.floor(q[1] / cs), 0, gh - 1), i0 = sy * gw + sx
        if (dd[i0] !== 0) { dd[i0] = 0; heap.push([0, i0]) }
      }
      const push = (d, i) => { heap.push([d, i]); let c = heap.length - 1; while (c > 0) { const pa = (c - 1) >> 1; if (heap[pa][0] <= heap[c][0]) break; [heap[pa], heap[c]] = [heap[c], heap[pa]]; c = pa } }
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m } } return top }
      while (heap.length) {
        const [d, i] = pop()
        if (d > dd[i] || d > maxD) continue
        const x = i % gw, y = (i / gw) | 0
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue
          const nx = x + dx, ny = y + dy
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue
          const j = ny * gw + nx
          if (blocked[j]) continue
          if (dx && dy && (blocked[y * gw + nx] || blocked[ny * gw + x])) continue
          const nd = d + (dx && dy ? 1.4142 : 1) * cs
          if (nd < dd[j]) { dd[j] = nd; push(nd, j) }
        }
      }
      for (let i = 0; i < N; i++) {
        if (dd[i] >= maxD) continue
        const far = (dd[i] / HEAT_R) ** 2, weight = 1 / (far + 0.02), rest = far / (1 + far)
        warm[i] += s.k * weight; near[i] += weight; gap[i] *= rest * rest
      }
    }
    // 3) image (scaled up softly; the walls lie on top)
    const cv = document.createElement('canvas'); cv.width = gw; cv.height = gh
    const ctx = cv.getContext('2d', { willReadFrequently: true }), img = ctx.createImageData(gw, gh), px = img.data
    for (let i = 0; i < N; i++) {
      // temperature of the place on the scale (0…1) × fall-off: linear up to HEAT_MAX, nothing adds up
      const a = near[i] ? HEAT_MAX * (warm[i] / near[i]) * (1 - gap[i]) : 0
      px[i * 4] = tint[0]; px[i * 4 + 1] = tint[1]; px[i * 4 + 2] = tint[2]; px[i * 4 + 3] = Math.round(a * 255)
    }
    ctx.putImageData(img, 0, 0)
    return cv
  }
  const SHADOW_H = 1.2, SHADOW_MAX = 4.5   // shadow length in grid cells: height / tan(sun elevation), capped
  const SHADOW_STEPS = 32
  // Opacity of the building shadow: cast shadow by day, soft halo at night (toned down since 0.20.1 – the
  // shadow around the walls was too strong)
  const SHADOW_DAY = 0.4, SHADOW_NIGHT = 0.34
  // Himmelsrichtungen in 16 Schritten ab Norden im Uhrzeigersinn (Windpfeil am Grundriss)
  const COMPASS = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']

  const TOOLS = [['select', 'pointer', 'Auswählen'], ['room', 'square', 'Raum'], ['wall', 'wall', 'Wand'], ['door', 'door', 'Tür'],
    ['window', 'contact', 'Fenster'], ['passage', 'passage', 'Durchbruch'], ['radiator', 'radiator', 'Heizkörper'],
    ['deck', 'deck', 'Balkon'], ['stair', 'stairs', 'Treppe'], ['load', 'light', 'Objekt']]
  const HINTS = {
    select: 'Antippen zum Bearbeiten. Bei einer ausgewählten Wand: Punkte ziehen (verbundene Wände ziehen mit), Mitte ziehen = Bogen, Mitte doppelt antippen = neuer Punkt, Punkt doppelt antippen = löschen.',
    room: 'Ziehen spannt einen rechteckigen Raum auf – vier Wände auf einmal. Danach bekommt er seinen Namen; die Form änderst du an den Wänden (Punkte ziehen, Mitte ziehen = Bogen).',
    wall: 'Punkte nacheinander antippen. Ist eine Fläche rundum von Wänden umschlossen, wird sie automatisch ein Raum. Ersten Punkt erneut antippen schließt den Zug; „Fertig“ oder Doppeltippen beendet ihn. Shift = 45°-Schritte.',
    door: 'Entlang einer Wand ziehen – rastet ein. Aufschlag-Seite danach umschaltbar.',
    window: 'Entlang einer Wand ziehen – rastet ein. Mit einem Fensterkontakt verknüpfbar.',
    passage: 'Entlang einer Wand ziehen – öffnet die Wand ohne Tür (z. B. offener Durchgang). Die Heatmap fließt hindurch.',
    radiator: 'Entlang einer Wand ziehen – der Heizkörper sitzt auf der Raumseite. Mit einem Thermostat verknüpfbar.',
    stair: 'Von der untersten zur obersten Stufe ziehen. Im Stockwerk darüber erscheint an derselben Stelle der Abgang. In der Ansicht wechselt Antippen der Treppe das Stockwerk.',
    deck: 'Balkon oder Terrasse: Ecken nacheinander antippen, den ersten Punkt erneut antippen schließt die Fläche („Fertig“ ebenso). Rastet an Wänden ein. Die Fläche liegt außen – Regen, Schnee und Sonne ziehen darüber hinweg.',
    load: 'Antippen stellt ein Objekt auf: etwas ohne eigene Steuerung wie die Stehlampe am Zwischenstecker, die Lichterkette, das Radio oder den Kühlschrank. Hängt es an einem Gerät, das ComfyOS schaltet, leuchtet oder spielt es im Plan, solange das Gerät an ist; ein Board der Pinnwand ziehst du aus „Nicht verknüpft“ darauf. Es dient nur dem Bild – in Listen, Szenen und Flows erscheint es nicht.'
  }
  const OPEN_LABEL = { door: 'Tür', window: 'Fenster', passage: 'Durchbruch', radiator: 'Heizkörper' }
  const HOME_DEFAULT = 'Wohnung', MAX_MEMBERS = 24

  /* ---------- The frame around the home: title, wind, floor buttons, effects switch, legend and tooltip. One piece for
     the floor plan and the widget "Spatial" (since 0.45); everything is written only on a change. */
  const FRAME_HTML = `<div class="fp-tip hidden"></div>
          <div class="fp-title hidden" aria-live="polite"></div>
          <div class="fp-wind hidden" role="img"></div>
          <div class="fp-floornav hidden"></div>
          <button type="button" class="fp-fxbtn hidden"></button>
          <div class="fp-legend hidden"><span class="fp-lo"></span><i></i><span class="fp-hi"></span></div>`
  const effectsHeard = []
  // Switch the effects of the devices in this browser: every plan and scene on the page follows at once.
  function setEffects(on) {
    writePref(EFFECTS_PREF, on)
    effectsHeard.slice().forEach(fn => fn(!!on))
  }
  // Listen to that switch; returns the function that ends it.
  function onEffects(fn) {
    effectsHeard.push(fn)
    return () => { const i = effectsHeard.indexOf(fn); if (i >= 0) effectsHeard.splice(i, 1) }
  }
  // Tooltip of a group: its devices with their states.
  const groupTip = (name, rows) => `<b>${HO.esc(name || 'Gruppe')}</b><div class="muted">${rows.length} Geräte</div>
            ${rows.map(x => `<div class="mt4">${HO.esc(x.name)} <span class="muted">· ${HO.esc(HO.devState(x))}</span></div>`).join('')}`
  // Tooltip of a load: its kind, the device it hangs on with that one's state (since 0.29) and its board.
  function loadTip(l, carrier) {
    const board = (l.board && HO.memos && HO.memos.board(l.board)) || null, news = board ? HO.memos.unread(board.id) : 0
    // what is still to do on its board, entry by entry (since 0.37) – at most TIP_OPEN, then how many more
    const open = board ? HO.memos.openOf(board) : [], TIP_OPEN = 5, kind = (LOAD_KINDS[l.kind] || LOAD_KINDS.lamp).label
    const clip = s => s.length > 60 ? s.slice(0, 59) + '…' : s
    return `<b>${HO.esc(l.name || kind)}</b><div class="muted">Objekt · ${HO.esc(kind)}</div>
            ${carrier ? `<div class="mt4">an ${HO.esc(carrier.name)} · ${HO.esc(HO.devState(carrier))}</div>` : ''}
            ${board ? `<div class="mt4">Board: ${HO.esc(board.name)}${news ? ` · ${news} neu` : ''}</div>
              ${open.length ? `<div class="mt4 muted">${open.length} offen</div>${open.slice(0, TIP_OPEN).map(c => `<div>· ${HO.esc(clip(HO.memos.labelOf(c)))}</div>`).join('')}
                ${open.length > TIP_OPEN ? `<div class="muted">und ${open.length - TIP_OPEN} weitere</div>` : ''}` : '<div class="muted">nichts offen</div>'}` : ''}
            ${carrier || board ? '' : '<div class="mt4">nur Symbol</div>'}`
  }
  // Tooltip of a device: room, kind, state and what is to know about it.
  const deviceTip = d => `<b>${HO.esc(d.name)}</b><div class="muted">${HO.esc(d.room)}${d.hub ? '' : ' · ' + HO.esc(HO.kindLabel[d.kind] || 'Gerät')}</div>
          <div class="mt4">${HO.esc(HO.devState(d))}</div>
          ${d.battery != null ? `<div class="${HO.lowBattery(d) ? '' : 'muted'}" style="${HO.lowBattery(d) ? 'color:var(--warn)' : ''}">Batterie ${d.battery} %</div>` : ''}
          ${!d.online && d.status_detail ? `<div class="muted">${HO.esc(String(d.status_detail).slice(0, 70))}</div>` : ''}
          ${d.last_seen ? `<div class="muted">Zuletzt gesehen ${HO.relTime(d.last_seen)}</div>` : ''}`
  /* The edges of a widget (w × h pixels) its frame needs, so that nothing of it covers a home of the proportions bw : bh:
     either a row at the bottom (`row`: the floor buttons lie side by side) or the two sides – whichever leaves the home
     larger. In a narrow row (`slim`) the buttons stand without the name of the floor, the title names it.
     has = {nav: short name of the floor or '', heat}. */
  function framePad(w, h, bw, bh, has) {
    const fx = !!HO.weatherFx, side = has.nav ? clamp(has.nav.length * 7 + 28, 50, 122) : 8
    const row = { top: 44, right: 8, bottom: fx || has.nav ? 50 : has.heat ? 38 : 8, left: 8, row: true, slim: !!has.nav && w < 340 }
    const col = { top: 44, right: side, bottom: has.heat ? 38 : 8, left: fx ? 52 : 8, row: false }
    const scale = p => Math.min((w - p.left - p.right) / bw, (h - p.top - p.bottom) / bh)
    return h >= 160 && scale(col) >= scale(row) ? col : row
  }
  // Take hold of the frame in `wrap` (holds FRAME_HTML); step(±1) = change the floor. Returns its writers.
  function homeFrame(wrap, step) {
    const part = name => wrap.querySelector('.fp-' + name), last = {}
    const title = part('title'), wind = part('wind'), nav = part('floornav'), fxBtn = part('fxbtn'), legend = part('legend'), tip = part('tip')
    // Has this part changed since it was written?
    const fresh = (name, key) => last[name] !== key && ((last[name] = key), true)
    // the buttons are no part of the plan: neither a tap on it nor the start of a gesture
    for (const box of [nav, fxBtn]) box.addEventListener('pointerdown', e => e.stopPropagation())
    nav.addEventListener('click', e => {
      e.stopPropagation()
      const button = e.target.closest('[data-floorstep]')
      if (button && !button.disabled) step(+button.dataset.floorstep)
    })
    // lamp light and sound waves (since 0.30), the same preference as the button "Effekte" of the classic home page
    fxBtn.addEventListener('click', e => {
      e.stopPropagation()
      const on = fxBtn.getAttribute('aria-pressed') !== 'true'
      setEffects(on)
      HO.toast(on ? 'Effekte an' : 'Effekte aus')
    })
    return {
      // Bubble top left: the home with the average of its room temperatures, or a room {name, temp} with its own; null
      // = none. `at` = where the plan lies in its frame (classic view).
      title(home, temps, room, at) {
        const ts = (temps || []).filter(v => v != null), t = room ? room.temp : ts.length ? ts.reduce((a, b) => a + b, 0) / ts.length : null
        const name = room ? room.name : home
        const html = home == null ? '' : `<b>${HO.esc(name)}${t != null ? ':' : ''}</b>${t != null ? `<span>${room ? '' : 'Ø '}${HO.temp(t)}C</span>` : ''}`
        if (!fresh('title', [html, !!room, at ? at.left + '/' + at.top : ''].join('|'))) return
        title.classList.toggle('hidden', !html)
        if (!html) return
        if (at) { title.style.left = (at.left + 10) + 'px'; title.style.top = (at.top + 10) + 'px' }
        title.classList.toggle('room', !!room)
        title.innerHTML = html
      },
      /* Wind arrow top right (since 0.20.1, only with weather effects): shows where the wind blows to, `turn` = degrees
         the plan stands turned on the screen (its north, the camera). Next to it the speed. With `outside` (view "Home",
         since 0.35.2) the same arrow is written into that element – the line of the weather – and the pill stays hidden. */
      wind(fx, turn, at, outside) {
        const box = outside || wind
        const kmh = fx ? Math.round(typeof fx.wind_kmh === 'number' ? fx.wind_kmh : (fx.wind || 0) * 80) : 0
        const on = !!fx && typeof fx.wind_dir === 'number' && kmh >= 1
        const from = on ? ((Math.round(fx.wind_dir) % 360) + 360) % 360 : 0
        wrap.classList.toggle('has-wind', on && !outside)
        if (!fresh('wind', on ? [from, kmh, turn, at ? at.left + '/' + at.top + '/' + at.width + '/' + at.frame : ''].join('|') : '')) return
        box.classList.toggle('hidden', !on)
        if (!on) return
        if (at) { box.style.right = (at.frame - at.left - at.width + 10) + 'px'; box.style.top = (at.top + 10) + 'px' }
        if (fresh('windText', from + '|' + kmh)) {
          const label = `Wind aus ${COMPASS[Math.round(from / 22.5) % 16]} mit ${kmh} km/h – der Pfeil zeigt, wohin er weht`
          box.setAttribute('title', label); box.setAttribute('aria-label', label)
          box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5M6.5 10.5 12 5l5.5 5.5"/></svg><span>${kmh} km/h</span>`
        }
        // wind_dir = where the wind comes from; the arrow points the opposite way
        box.querySelector('svg').style.transform = `rotate(${from + 180 + turn}deg)`
      },
      // Legend of the heat map, with the same scale as the image.
      legend(on, range) {
        const s = heatScale(range), lo = Math.round(s[0]) + '°', hi = Math.round(s[1]) + '°'
        if (!fresh('legend', [!!on, lo, hi].join('|'))) return
        legend.classList.toggle('hidden', !on)
        legend.querySelector('.fp-lo').textContent = lo
        legend.querySelector('.fp-hi').textContent = hi
      },
      // Buttons to change the floor: {label, short, up, down} = the floor shown and whether there is one above and below.
      nav(f) {
        if (!fresh('nav', f ? [f.label, f.short, !!f.up, !!f.down].join('|') : '')) return
        nav.classList.toggle('hidden', !f)
        if (!f) return
        const button = (d, name, on) => `<button type="button" data-floorstep="${d}" title="${name}" aria-label="${name}" ${on ? '' : 'disabled'}>${HO.icon('chevron', 'sm')}</button>`
        nav.innerHTML = `${button(1, 'Ein Stockwerk nach oben', f.up)}<span title="${HO.esc(f.label)}">${HO.esc(f.short)}</span>${button(-1, 'Ein Stockwerk nach unten', f.down)}`
      },
      // The effects switch: shown or not, on or off.
      effects(show, on) {
        if (!fresh('effects', show ? (on ? 'on' : 'off') : '')) return
        fxBtn.classList.toggle('hidden', !show)
        if (!show) return
        const label = 'Effekte der Geräte: Licht der Lampen und Schallwellen der Lautsprecher'
        fxBtn.classList.toggle('on', on)
        fxBtn.setAttribute('aria-pressed', on ? 'true' : 'false')
        fxBtn.setAttribute('title', label); fxBtn.setAttribute('aria-label', label)
        fxBtn.innerHTML = HO.icon('sparkle', 'sm')
      },
      // Tooltip over the point (x, y) of the frame; without a text it closes. In a widget (`inside`) it stays within the
      // tile: below the point where there is no room above it.
      tip(html, x, y, inside) {
        tip.classList.toggle('hidden', !html)
        if (!html) return
        tip.innerHTML = html
        const half = inside ? tip.offsetWidth / 2 + 6 : 0, w = wrap.clientWidth
        tip.classList.toggle('below', !!inside && y - tip.offsetHeight - 14 < 0)
        tip.style.left = (inside ? clamp(x, half, Math.max(half, w - half)) : x) + 'px'; tip.style.top = y + 'px'
      },
      // Lay the parts out as framePad() decided.
      place(pad) {
        wrap.classList.toggle('fp-row', !!pad.row)
        wrap.classList.toggle('fp-slim', !!pad.slim)
      }
    }
  }

  // The devices of a plan plus the markers of the hubs (since 0.40, HO.hubs): they are placed like devices.
  const withHubs = list => (list || []).filter(d => !d.hub).concat(HO.hubs ? HO.hubs.rows() : [])

  HO.floorplan = {
    computeFaces, assign, heatScale, floorsOf, turnPlan, flatten, castSegments, heatImage, soundOf,
    // Are the effects of the devices (lamp light, sound waves – button "Effekte") switched on in this browser?
    effectsOn: () => readPref(EFFECTS_PREF, true), setEffects, onEffects,
    // The frame around the home, shared with the widget "Spatial" (since 0.45).
    FRAME_HTML, homeFrame, framePad, deviceTip, groupTip, loadTip,
    // The name of the home for that frame: with several floors it names the floor shown, in a small tile (`slim`) only that.
    homeTitle: (plan, floor, several, slim) => several && slim ? floor : (plan.home_name || HOME_DEFAULT) + (several ? ' · ' + floor : ''),
    // Is anything drawn on any floor of this stored plan?
    hasWalls: plan => floorsOf(plan).some(f => (f.walls || []).length > 0),
    // The device groups and the rooms of all floors of a stored plan.
    groupsOf: plan => [].concat.apply([], floorsOf(plan).map(f => f.groups || [])),
    roomsOf: plan => [].concat.apply([], floorsOf(plan).map(f => f.rooms || [])),
    // The loads ("Verbraucher") of all floors, each with the label of its kind and its floor (since 0.30 –
    // the device dialog says which loads hang on a device).
    loadsOf: plan => [].concat.apply([], floorsOf(plan).map(f => (f.loads || []).map(l =>
      Object.assign({}, l, { kind_label: (LOAD_KINDS[l.kind] || LOAD_KINDS.lamp).label, floor_label: f.label })))),
    // How a load shines while its device is on, as the plan draws it (since 0.44.0 also for the view "Spatial"):
    // {rgb (its white tone or colour), brightness (per cent), effect (of its kind: a string of lights twinkles, candles
    // flicker)} – null for a kind that gives no light. An entry drawn as a symbol that glows (an aquarium) shines in its
    // own colour or tone, else in the accent; whoever draws that light dims it (GLOW_FAINT).
    loadLight(l) {
      if (l && isTank(l)) return { rgb: l.color || l.tone ? loadRgb(l) : HO.hexToRgb(getComputedStyle(document.documentElement).getPropertyValue('--accent-text').trim()), brightness: 100, effect: null }
      const kind = LOAD_KINDS[l && l.kind] || LOAD_KINDS.lamp
      return l && kind.light ? { rgb: loadRgb(l), brightness: loadBrightness(l), effect: kind.effect || null } : null
    },
    // The devices placed on any floor of a stored plan – alone, in a group or at a door, window or radiator – each once,
    // with the point where it shows and its floor (since 0.37: the pinboard puts a board beside one).
    placedOf(plan) {
      const out = [], seen = {}
      const put = (id, p, f) => { if (id && !seen[id]) { seen[id] = true; out.push({ id, x: +p[0] || 0, y: +p[1] || 0, floor_id: f.id, floor_label: f.label }) } }
      floorsOf(plan).forEach(f => {
        Object.keys(f.devices || {}).forEach(id => { const q = f.devices[id]; put(id, [q.x, q.y], f) })
        ;(f.groups || []).forEach(g => (g.members || []).forEach(id => put(id, [g.x, g.y], f)))
        ;(f.openings || []).forEach(o => { if (o.a && o.b) [o.device_id].concat(o.extra_ids || []).forEach(id => put(id, midOf(o.a, o.b), f)) })
      })
      return out
    },
    /* Hang a board of the pinboard on an Objekt of a stored plan (since 0.37 – chosen on the pinboard, not only in the
       editor): to = {load: id} an Objekt on any floor, {device: id} a new Objekt beside a placed device (like one the
       editor makes for a board dropped on empty space), null = on none. Every other Objekt lets go of the board. Returns
       the plan to store (a copy); an Error with a text for the user when the target is gone or its floor is full. */
    linkBoard(plan, board, to) {
      const out = clone(plan || {})
      const raw = [out].concat(Array.isArray(out.floors) ? out.floors.filter(f => f && typeof f === 'object') : [])
      raw.forEach(f => (f.loads || []).forEach(l => { if (l.board === board.id) delete l.board }))
      if (!to) return out
      if (to.load) {
        for (const f of raw) { const l = (f.loads || []).find(x => x.id === to.load); if (l) { l.board = board.id; return out } }
        throw new Error('Dieses Objekt gibt es im Grundriss nicht mehr.')
      }
      const spot = HO.floorplan.placedOf(out).find(d => d.id === to.device)
      const f = spot && (spot.floor_id === (out.floor_id || GROUND_ID) ? out : raw.find(x => x !== out && x.id === spot.floor_id))
      if (!f) throw new Error('Dieses Gerät steht nicht mehr im Grundriss.')
      f.loads = f.loads || []
      if (f.loads.length >= MAX_LOADS) throw new Error(`Höchstens ${MAX_LOADS} Objekte je Stockwerk.`)
      f.loads.push({ id: uid('l'), x: r3(clamp(spot.x + 0.9, 0, +out.width || 24)), y: r3(clamp(spot.y, 0, +out.height || 14)),
        kind: 'appliance', name: board.name.slice(0, 40), icon: board.layout === 'shopping' ? 'cart' : 'note', board: board.id })
      return out
    },
    // Mount the floor plan into an element. opts: plan, devices, rooms, heat/heatRange, weather, camera (full screen with
    // a free camera; with it `embed` and `still` for the floor plan widget, `fitContent` = the overall view shows what is
    // drawn instead of the whole area, `pad` = pixels {top, right, bottom, left} that controls cover at the edges – an
    // object or a function –, `autoTurn` = turn the plan by a quarter when it fills the frame better that way,
    // `windBox` = an element outside the plan that shows the wind arrow instead of the pill in the plan), floor
    // (id of the floor shown first), floorNav (buttons in the frame to change the floor) and callbacks (onSave,
    // onDeviceClick, onRoomClick, onGroupClick, onBackgroundClick, onAssign, onNewRoom, onRoomsRenamed, onFloor,
    // onTurn, onRooms = the button "Räume" of the editor). Returns the controller: update, setEditing, setHeat, zoomBy, fit, highlight, ungroup, floors, setFloor,
    // stepFloor, turn, setTurn, autoTurn, setAutoTurn, destroy.
    mount(el, opts) {
      const st = {
        plan: normPlan(opts.plan, opts.floor), floorId: null, devices: withHubs(opts.devices), rooms: opts.rooms || [],
        editing: false, tool: 'select', sel: null, msel: [], armed: null, drag: null, draft: null, ppu: 30, base: 30, zoom: 1, zc: null, lastTap: null,
        heat: opts.heat != null ? !!opts.heat : !!(opts.plan && opts.plan.heatmap), hm: { key: null, url: null },
        heatRange: opts.heatRange || null,
        hl: null, tap: null, focus: null,
        turn: 0, autoTurn: !!opts.autoTurn,      // turned view (since 0.31): quarter turns clockwise, chosen by itself
        wx: opts.weather || null, fxView: null,  // weather effects: fx from /api/weather (home page), canvas view
        effects: readPref(EFFECTS_PREF, true)    // effects of the devices – lamp light, sound waves (since 0.28)
      }
      // Full screen: infinite surface, centre cx/cy in plan units, s = pixels per unit. The view on the
      // home page keeps st.zoom (multiple of the overall view) and st.zc (centre) instead. `look()` and `aim()`
      // further down read and set both uniformly – gestures and buttons only know this form.
      const cam = opts.camera ? { cx: 0, cy: 0, s: 0, fit: 0, cw: 0, ch: 0 } : null
      const born = performance.now()     // when this plan was mounted (ms): effects that start with it do not fade in (syncFx)
      // prefix of every id the SVG of this mount defines: url(#…) and href="#…" resolve in the whole document, so two
      // plans on one page (a widget per floor) must not share ids
      const ns = uid('fp')
      st.floorId = st.plan.floor.id
      // Floor plan as a widget (since 0.24): `embed` = the camera view inside a tile (labels sit at its edge, not below a
      // top bar), `still` = the section stays as it is – no panning, no zooming, the page scrolls over it; taps still count.
      const still = !!(cam && opts.still)
      const heatOn = () => st.heat && !st.editing
      const devById = () => Object.fromEntries(st.devices.map(d => [d.id, d]))
      const roomById = () => Object.fromEntries(st.rooms.filter(r => r.room_id).map(r => [r.room_id, r]))
      const undoStack = [], redoStack = []
      let lastSnap = clone(st.plan), snapped = true
      // the plan as it is stored and handed out: a turned view turns it back first (since 0.31); and a plan that comes in
      const planOut = () => st.turn ? turnPlan(st.plan, -st.turn) : st.plan
      const turnIn = stored => st.turn ? turnPlan(stored, st.turn) : stored
      // Save the plan 500 ms after the last change. Not in the middle of a drag in the editor: the undo base and the
      // stored plan would be a half-dragged state – it waits until the drag is over (its end saves anyway).
      const _flush = HO.debounce(() => {
        if (st.drag) return _flush()
        lastSnap = clone(st.plan); snapped = true; opts.onSave && opts.onSave(planOut())
      }, 500)
      const save = () => {
        if (snapped) { undoStack.push(lastSnap); if (undoStack.length > 50) undoStack.shift(); redoStack.length = 0; snapped = false }
        _flush()
      }
      // Undo the last step in the editor and save.
      function doUndo() {
        if (!undoStack.length) return
        redoStack.push(clone(st.plan)); openPlan(undoStack.pop())
        lastSnap = clone(st.plan); snapped = true; syncRooms(); st.sel = null; st.msel = []
        if (opts.onSave) opts.onSave(planOut()); render()
      }
      // Redo the undone step and save.
      function doRedo() {
        if (!redoStack.length) return
        undoStack.push(clone(st.plan)); openPlan(redoStack.pop())
        lastSnap = clone(st.plan); snapped = true; syncRooms(); st.sel = null; st.msel = []
        if (opts.onSave) opts.onSave(planOut()); render()
      }
      const listOf = type => type === 'room' ? st.plan.rooms : type === 'wall' ? st.plan.walls : type === 'open' ? st.plan.openings
        : type === 'group' ? st.plan.groups : type === 'deck' ? st.plan.decks : type === 'stair' ? st.plan.stairs
          : type === 'load' ? st.plan.loads : []
      const groupById = id => st.plan.groups.find(g => g.id === id)
      const groupOf = id => st.plan.groups.find(g => g.members.includes(id))
      const posOf = id => st.plan.devices[id] || (g => g && { x: g.x, y: g.y })(groupOf(id))

      /* ---------- Floors: st.plan.floor is the floor shown and edited, st.floorId its id (it survives a fresh plan from
         the server, an undo and a reload of the data). A device stands on exactly one floor: everything that puts a
         device onto this floor calls claim() first, which takes it off every other one – and the store drops a
         device that two floors hold all the same (floorplan_store._clean). */
      // Take over a stored plan (fresh data, a step of the history) and stay on the floor shown – if it still exists.
      function openPlan(stored) {
        st.plan = normPlan(stored, st.floorId)
        st.floorId = st.plan.floor.id
      }
      // Show the plan turned by `quarters` quarter turns clockwise (0 = as drawn). The history of the editor belongs to
      // the plan as drawn and is dropped; the overall view is fitted anew. Does not draw. True if the turn changed.
      function applyTurn(quarters) {
        const next = ((quarters % 4) + 4) % 4
        if (next === st.turn) return false
        const stored = planOut()
        st.turn = next
        openPlan(turnIn(stored))
        undoStack.length = 0; redoStack.length = 0; lastSnap = clone(st.plan); snapped = true
        st.sel = null; st.msel = []; st.draft = null
        if (cam) cam.s = 0; else { st.zoom = 1; st.zc = null }
        if (opts.onTurn) opts.onTurn(next)
        return true
      }
      const levels = () => st.plan.levels
      // Outline of everything drawn on any floor (walls and decks with their bends) – the whole area if nothing is drawn.
      function contentBox() {
        const pts = []
        for (const f of levels()) for (const w of f.walls.concat(f.decks)) for (const p of flatten(w)) pts.push(p)
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
        for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]) }
        return pts.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: st.plan.width, h: st.plan.height }
      }
      const floorAtLevel =level => levels().find(f => f.level === level) || null
      const allRooms = () => [].concat.apply([], levels().map(f => f.rooms))
      // the floor that shines through in the editor and whose walls points snap to: the one below, for the lowest
      // floor the one above
      const neighbour = () => floorAtLevel(st.plan.floor.level - 1) || floorAtLevel(st.plan.floor.level + 1)
      // a floor below the ground has no weather and no sun
      const underground = () => st.plan.floor.level < 0
      // Does this floor hold the device – as a position, as a member of a group or docked to an element?
      const holds = (floor, id) => !!floor.devices[id] || floor.groups.some(g => g.members.includes(id)) ||
        floor.openings.some(o => o.device_id === id || (o.extra_ids || []).includes(id))
      const floorOf = id => levels().find(f => holds(f, id)) || null
      const isPlaced = id => !!floorOf(id)
      // Take a device off a floor entirely: its position, its place at an element, its membership of a group (a group
      // with one device left dissolves).
      function removeFrom(floor, id) {
        delete floor.devices[id]
        for (const o of floor.openings) {
          const ids = (o.device_id ? [o.device_id] : []).concat(o.extra_ids || [])
          if (!ids.includes(id)) continue
          const rest = ids.filter(x => x !== id)
          o.device_id = rest[0] || null
          if (rest.length > 1) o.extra_ids = rest.slice(1); else delete o.extra_ids
        }
        for (const g of floor.groups.slice()) {
          if (!g.members.includes(id)) continue
          g.members = g.members.filter(x => x !== id)
          if (g.members.length < 2) {
            for (const m of g.members) floor.devices[m] = { x: g.x, y: g.y }
            floor.groups = floor.groups.filter(x => x !== g)
          }
        }
      }
      // Before a device is put onto the floor shown: take it off every other floor.
      function claim(id) {
        for (const f of levels()) if (f !== st.plan.floor) removeFrom(f, id)
      }
      // Show another floor. Selection, drafts and highlights belong to the floor left behind and are dropped.
      function setFloor(id) {
        const floor = levels().find(f => f.id === id)
        if (!floor || floor === st.plan.floor) return false
        settleLive()
        st.plan.floor = floor; st.floorId = floor.id
        st.sel = null; st.msel = []; st.armed = null; st.draft = null; st.drag = null; st.focus = null; st.hl = null
        pills.tip()
        render()
        if (opts.onFloor) opts.onFloor(floor.id)
        return true
      }
      // One floor up (1) or down (−1), if there is one.
      function stepFloor(direction) {
        const next = floorAtLevel(st.plan.floor.level + (direction > 0 ? 1 : -1))
        return next ? setFloor(next.id) : false
      }
      // Add a floor on top of the highest (`where` = 'above') or below the lowest one. `copy` takes over walls, doors,
      // windows, radiators and decks of the floor shown – with new ids, without devices, without room names and
      // without links to rooms of a hub: the new rooms are rooms of their own. Stairs are not copied: the stairs of the
      // floor below show on the new floor as the stairwell by themselves.
      function addFloor(where, copy) {
        const all = levels(), from = st.plan.floor
        if (all.length >= MAX_FLOORS) return HO.toast(`Mehr als ${MAX_FLOORS} Stockwerke passen nicht in einen Grundriss.`, 'warn')
        if (!HO.can('multi_floorplan')) return HO.upsell({ title: 'Mehrere Stockwerke', message: 'Weitere Stockwerke im Grundriss gehören zu ComfyOS Pro.' })
        const floor = { id: uid('f'), name: '', level: where === 'below' ? all[0].level - 1 : all[all.length - 1].level + 1,
          walls: [], rooms: [], openings: [], devices: {}, groups: [], decks: [], stairs: [], loads: [] }
        if (copy) {
          floor.walls = from.walls.map((w, i) => ({ id: uid('w') + i, pts: clone(w.pts), bend: clone(w.bend) }))
          floor.openings = from.openings.map((o, i) => ({ id: uid('o') + i, type: o.type, a: [...o.a], b: [...o.b], side: o.side, device_id: null }))
          floor.decks = from.decks.map((d, i) => Object.assign({ id: uid('d') + i, pts: clone(d.pts), bend: clone(d.bend) }, d.surface ? { surface: d.surface } : {}))
        }
        save()                                   // the step before goes into the history
        all.push(floor)
        all.sort((a, b) => a.level - b.level)
        setFloor(floor.id)
        syncRooms(); save(); render()
      }
      // Delete the floor shown, after a confirmation. Its devices are unplaced again. If it was the floor with level
      // 0, the one above it (otherwise the one below) takes that place.
      async function deleteFloor() {
        const floor = st.plan.floor
        if (levels().length < 2) return
        const sure = await HO.confirm(`„${floorLabel(floor)}“ mit allen Wänden und Räumen löschen? Die Geräte dieses Stockwerks sind danach wieder unplatziert.`,
          { title: 'Stockwerk löschen?', ok: 'Löschen', danger: true })
        if (!sure || st.plan.floor !== floor || levels().length < 2) return
        save()
        const next = floorAtLevel(floor.level - 1) || floorAtLevel(floor.level + 1)
        st.plan.levels = levels().filter(f => f !== floor)
        const ground = floor.level === 0 ? floorAtLevel(1) || floorAtLevel(-1) : floorAtLevel(0)
        relevel(st.plan.levels, ground)
        st.plan.floor = next; st.floorId = next.id
        st.sel = null; st.msel = []; st.armed = null; st.draft = null
        save(); render()
        if (opts.onFloor) opts.onFloor(next.id)
      }
      // Move a device of the floor shown to another floor: it stands free at the same place there.
      function moveToFloor(id, floorId) {
        const target = levels().find(f => f.id === floorId), here = st.plan.floor, pos = posOf(id)
        if (!target || target === here || !pos) return
        const entry = { x: pos.x, y: pos.y }, stored = here.devices[id] || {}
        // (what the view "Spatial" sets goes along)
        for (const key of ['furniture'].concat(SYM_FIELDS, STAND_FIELDS)) if (stored[key] != null) entry[key] = stored[key]
        for (const f of levels()) removeFrom(f, id)
        target.devices[id] = entry
        st.sel = null
        save(); render()
        HO.toast(`Gerät steht jetzt im Stockwerk „${floorLabel(target)}“.`)
      }
      const selItem = () => st.sel ? listOf(st.sel.type).find(x => x.id === st.sel.id) : null
      // multi-selection (st.msel = [{type, id}]): drag a frame, Shift/Ctrl+click or "Alles"
      const isSel = (type, id) => (st.sel && st.sel.type === type && st.sel.id === id) || st.msel.some(x => x.type === type && x.id === id)
      let faceCache = { key: null, faces: [] }
      // The areas of the plan – recomputed only if the walls have changed.
      const faces = () => {
        const key = JSON.stringify(st.plan.walls)
        if (faceCache.key !== key) faceCache = { key, faces: facesOf(st.plan.walls) }
        return faceCache.faces
      }
      const layout = () => assign(faces(), st.plan.rooms)
      const roomKey = r => r.room_id || 'plan:' + r.id
      // room (floor plan) at a place of the plan
      const roomAt = p => { const hit = layout().find(({ face, room }) => room && inside(face.poly, p)); return hit ? hit.room : null }
      // device dropped on the plan: if it lies in another room, it is assigned to that one
      /* Docking: contacts and covers (roller shutters, blinds) belong to windows and doors, thermostats to radiators.
         Several devices can hang on one element (since 0.24.3, at most MAX_DOCKED) – a window with its contact and its
         shutter, a radiator with two thermostats. Stored: `device_id` = the first one (as before), `extra_ids` = the
         further ones. A device hangs on at most one element. */
      const dockTypes = d => !d ? [] : d.kind === 'thermostat' ? ['radiator'] : (d.kind === 'cover' || isContact(d)) ? ['window', 'door'] : []
      const setDocked = (o, ids) => { o.device_id = ids[0] || null; if (ids.length > 1) o.extra_ids = ids.slice(1); else delete o.extra_ids }
      const dockedTo = id => st.plan.openings.find(o => dockedIds(o).includes(id))
      // Detach a device from its element (`except` = the element it should stay on).
      const undock = (id, except) => { for (const o of st.plan.openings) if (o !== except && dockedIds(o).includes(id)) setDocked(o, dockedIds(o).filter(x => x !== id)) }
      // The docked devices of an element that the home knows, as device rows.
      const dockedDevices = (o, db) => dockedIds(o).map(id => db[id]).filter(Boolean)
      // the sides of an opening on the floor shown (openingSide, innerSide)
      const roomSideOf = o => openingSide(o, faces()), baseSide = o => innerSide(o, faces())
      // t = Position entlang des Elements (0…1), off = Abstand ins Rauminnere
      function dockPoint(o, off = 0.55, t = 0.5) {
        const sd = baseSide(o), L = dist(o.a, o.b) || 1, n = [-(o.b[1] - o.a[1]) / L * sd, (o.b[0] - o.a[0]) / L * sd]
        const m = [o.a[0] + (o.b[0] - o.a[0]) * t, o.a[1] + (o.b[1] - o.a[1]) * t]
        return [r3(m[0] + n[0] * off), r3(m[1] + n[1] * off)]
      }
      // Fitting opening (window/door for contacts, radiator for thermostats) within reach of the point – what the device
      // would dock to.
      function nearestDock(d, p, keep = null) {
        const types = dockTypes(d)
        let best = null
        for (const o of st.plan.openings) {
          if (!types.includes(o.type) || (dockedIds(o).length >= MAX_DOCKED && !dockedIds(o).includes(d.id))) continue
          // docked holds on a little longer (no flutter at the border); dragging clearly away detaches the device
          const pr = project(p, o.a, o.b), lim = o === keep ? 1.15 : 0.9
          if (pr.d < lim && pr.t > -0.1 && pr.t < 1.1 && (!best || pr.d < best.d)) best = { o, d: pr.d }
        }
        return best
      }
      // Docking: the device hangs on the element and appears there as a dot in the middle (view and editor alike).
      // Stored is a place next to the element in the room (for the room assignment); the old position along the element
      // and side of before 0.19 (`t`/`s`) are no longer read – since 0.29.1 the place along it is `along` (slideDock).
      function dock(id, o) {
        const stays = !!o && dockedIds(o).includes(id)     // already at this element: it keeps its place along it
        undock(id, o)
        if (o) {
          if (!stays) setDocked(o, dockedIds(o).concat(id))
          const q = dockPoint(o, 0.55 * (o.type === 'radiator' ? 1 : -1), 0.5)
          const kept = Object.assign({}, st.plan.devices[id] || {})
          delete kept.t; delete kept.s
          if (!stays) delete kept.along                     // at a new element the dot starts in the middle
          st.plan.devices[id] = Object.assign(kept, { x: q[0], y: q[1] })
        }
      }
      /* Move a docked dot along its element (since 0.29.1 – several elements on each other, a window above a radiator):
         it snaps to either end and to the middle, in between it stays where it is let go (Shift: no snapping). Stored as
         `along` on the device: 0 = at the start, 1 = at the end of the element (drawn inside its ends at every zoom),
         0.5 = the middle, which is not stored. */
      function slideDock(id, o, p, free) {
        const entry = st.plan.devices[id]
        if (!entry) return
        const L = dist(o.a, o.b) || 1, u = 1 / st.ppu, r = nodePx(st.ppu) * u * DOT
        const inset = Math.min(0.5, (r + 2 * u) / L), grab = Math.max(r * 1.6, 0.2) / L
        let t = clamp(project(p, o.a, o.b).t, 0, 1)
        if (!free) {
          if (t < inset + grab) t = 0
          else if (t > 1 - inset - grab) t = 1
          else if (Math.abs(t - 0.5) < grab) t = 0.5
        }
        if (Math.abs(t - 0.5) < 1e-3) delete entry.along; else entry.along = Math.round(t * 1000) / 1000
      }
      // positions of all docked devices: the dots of one element lie side by side, centred on it – since 0.29.1 each at
      // its place along the element (`along`), dots that would overlap spread around the middle of their places;
      // overlaps between elements (radiator below a window) are pushed apart
      function dockLayout(db, R, u) {
        const list = []
        for (const o of st.plan.openings) {
          const ids = dockedIds(o).filter(id => db[id] && st.plan.devices[id])
          if (!ids.length) continue
          const L = dist(o.a, o.b) || 1, dir = [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L]
          // view and editor alike: radiator dot in front of the body in the room (distance as if a window contact sat
          // behind it); window/door at the outer wall: dot outside in front of the element; interior ones: centred in the opening
          const bs = baseSide(o), r = R * DOT, step = 2 * r + 4 * u
          let n = [-dir[1] * bs, dir[0] * bs], off = 0
          if (o.type === 'radiator') off = Math.max(4 * u + Math.max(0.2, 7 * u) / 2, 2 * r + 3 * u)
          else {
            const rs = roomSideOf(o)   // a room on only one side = outer wall
            if (rs) { n = [dir[1] * rs, -dir[0] * rs]; off = r + 6 * u }
          }
          // where each dot wants to be along the element (inside its ends), then rows of dots that would overlap: every
          // row is centred on the mean of the places of its dots and stays on the element – all in the middle (the
          // standard) gives the row centred on the element as before
          const edge = Math.min(L / 2, r + 2 * u), blocks = []
          const want = ids.map((id, i) => {
            const at = st.plan.devices[id].along
            return { id, i, s: clamp((at != null && isFinite(+at) ? clamp(+at, 0, 1) : 0.5) * L, edge, L - edge) }
          }).sort((x, y) => x.s - y.s || x.i - y.i)
          for (const w of want) {
            blocks.push({ items: [w], sum: w.s })
            for (;;) {
              const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2]
              if (!a || b.sum / b.items.length - a.sum / a.items.length >= (a.items.length + b.items.length) / 2 * step) break
              a.items = a.items.concat(b.items); a.sum += b.sum; blocks.pop()
            }
          }
          for (const b of blocks) {
            const half = (b.items.length - 1) / 2 * step, lo = edge + half, hi = L - edge - half
            const c = lo <= hi ? clamp(b.sum / b.items.length, lo, hi) : L / 2
            b.items.forEach((w, k) => {
              const s = c + (k - (b.items.length - 1) / 2) * step, m = [o.a[0] + dir[0] * s, o.a[1] + dir[1] * s]
              // grab area: generous for a single dot, half the distance to the neighbour for several
              list.push({ id: w.id, r, n, m, off, hit: ids.length > 1 ? step / 2 : 0, p: [m[0] + n[0] * off, m[1] + n[1] * off] })
            })
          }
        }
        for (let pass = 0; pass < 6; pass++) {
          let moved = false
          for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
            const A = list[i], B = list[j], need = A.r + B.r + 2 * u, dd = dist(A.p, B.p)
            if (dd >= need) continue
            const F = A.off > B.off ? A : B   // push the one lying further out further out
            F.off += need - dd + u; F.p = [F.m[0] + F.n[0] * F.off, F.m[1] + F.n[1] * F.off]; moved = true
          }
          if (!moved) break
        }
        return new Map(list.map(e => [e.id, e]))
      }
      // The first place of a device: a computer stands there as its plan symbol, everything else as a node.
      const freshPlace = id => (devById()[id] || {}).kind === 'computer' && HO.can('custom_appearance') ? { furniture: 'computer' } : {}
      // Put a device on the plan (tap after selecting or by drag & drop from the list); docks if close enough
      function placeDevice(id, p) {
        const fresh = freshPlace(id)
        claim(id)
        const nd = nearestDock(devById()[id], p), mt = !nd && mergeTarget(id, p)
        st.plan.devices[id] = Object.assign(fresh, { x: r3(p[0]), y: r3(p[1]) })
        if (nd) dock(id, nd.o)
        else if (mt) return mergeInto(id, mt)
        st.sel = { type: 'dev', id }
        save(); render(); assignByPosition(id)
      }
      // Assign the device to the room it now lies in (reports it through onAssign if the room changes).
      function assignByPosition(id) {
        const d = devById()[id], pos = posOf(id), r = pos && roomAt([pos.x, pos.y])
        if (!d || d.hub || !r || !r.room_id || roomKey(r) === d.room_id || !opts.onAssign) return
        opts.onAssign(d, roomKey(r), roomLabel(r))
      }

      /* ---------- Loads ("Verbraucher", since 0.29): only for the picture – no device of ComfyOS, nothing to switch. */
      const loadById = id => st.plan.loads.find(l => l.id === id) || null
      // The device a load hangs on (a row of the home) or null; `on` = it is reachable and on.
      const carrierOf = (l, db) => (l && l.device_id && db[l.device_id]) || null
      const loadOn = (l, db) => { const d = carrierOf(l, db); return !!(d && d.online && d.on === true) }
      // a board of the pinboard on a load (since 0.35; since 0.35.1 also on one that hangs on a device) – null while it
      // is unknown or gone
      const boardOf = l => (l && l.board && HO.memos && HO.memos.board(l.board)) || null
      const boardGone = l => !!(l && l.board && HO.memos && HO.memos.data && !HO.memos.board(l.board))
      // state of a load: as its device; without one it carries a board ("memo") or is only a picture ("passive", since 0.35)
      const loadClass = (l, db) => {
        const d = carrierOf(l, db)
        if (d) return !d.online ? 'off' : d.on === true ? 'on' : ''
        return l.board && !boardGone(l) ? 'memo' : 'passive'
      }
      // The symbol of its bubble: the chosen one (since 0.29.1) or the one of its kind.
      const loadIcon = l => (l.icon && HO.iconPaths[l.icon] ? l.icon : (LOAD_KINDS[l.kind] || LOAD_KINDS.lamp).icon)
      // Devices a load can hang on: everything ComfyOS switches on and off (plug, switching actuator, lamp), by name.
      const carriers = () => st.devices.filter(d => HO.caps.has(d, 'on', true)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'))
      // The entry of a selection {type, id} whose symbol can be chosen: a free device, a load or a group – read
      // anew every time (fresh data from the server replaces the plan during a drag).
      const symEntryOf = sel => !sel ? null : sel.type === 'dev' ? (dockedTo(sel.id) ? null : st.plan.devices[sel.id] || null)
        : sel.type === 'load' ? loadById(sel.id) : sel.type === 'group' ? groupById(sel.id) || null : null
      // May the symbol of this entry be scaled and turned? For a group that belongs to Pro ("Gerätedarstellung"); one that
      // already is stays editable.
      const scalable = e => !!symKey(e) && (!e.members || HO.can('custom_appearance') || SYM_FIELDS.some(key => e[key] != null))
      // The same for the single selection: what frame, handles and panel scale and turn.
      const symEntry = () => { const e = st.msel.length ? null : symEntryOf(st.sel); return e && scalable(e) ? e : null }
      // Tool "Objekt" (before 0.35.1 "Verbraucher"): a new lamp at the tapped place – with the plan symbol of its kind
      // where symbols are allowed (Pro "Gerätedarstellung"), otherwise as a bubble. It is selected at once, the panel asks
      // what it hangs on. With a board (dropped on empty space, since 0.35.1) it is an appliance with the board's name
      // and a bubble with the cart or the note.
      function addLoad(p, board) {
        if (st.plan.loads.length >= MAX_LOADS) { HO.toast(`Höchstens ${MAX_LOADS} Objekte je Stockwerk.`, 'warn'); renderTools(); return }
        const load = { id: uid('l'), x: r3(clamp(p[0], 0, st.plan.width)), y: r3(clamp(p[1], 0, st.plan.height)), kind: 'lamp' }
        if (board) Object.assign(load, { kind: 'appliance', name: board.name.slice(0, 40), icon: board.layout === 'shopping' ? 'cart' : 'note', board: board.id })
        else if (HO.can('custom_appearance')) load.furniture = LOAD_KINDS.lamp.symbol
        st.plan.loads.push(load)
        st.tool = 'select'; st.sel = { type: 'load', id: load.id }
        save(); render()
      }

      /* ---------- Boards of the pinboard on Objekte (since 0.35.1): dragged from "Nicht verknüpft" onto an Objekt, or
         tapped there and the Objekt tapped – like a device is placed. Up to 0.35.0 they were chosen at "Hängt an". */
      // boards that hang on no Objekt of any floor – the tray group "Nicht verknüpft"
      function unlinkedBoards() {
        if (!HO.memos || !HO.memos.data) return []
        const used = {}
        for (const f of levels()) for (const l of f.loads || []) if (l.board) used[l.board] = true
        return HO.memos.boards().filter(b => !used[b.id]).sort((a, b) => HO.byName(a.name, b.name))
      }
      // The Objekt a board dropped at p snaps onto: the nearest one whose edge lies within about 48 screen pixels.
      function boardTarget(p) {
        const ctm = svg.getScreenCTM(), reach = 48 / ((ctm && ctm.a) || st.ppu || 1)
        let best = null
        for (const l of st.plan.loads) {
          const box = symbolBox(l, 1 / st.ppu), ext = box ? Math.max(box.hw, box.hh) : 0
          const d = dist(p, [l.x, l.y]) - ext
          if (d < reach && (!best || d < best.d)) best = { l, d }
        }
        return best && best.l
      }
      // Hang the board on the Objekt at p (one it had goes back to the tray), or bring a new Objekt along on empty space.
      function linkBoard(bid, p) {
        const b = HO.memos && HO.memos.board(bid)
        if (!b) return renderTools()
        const l = boardTarget(p)
        if (!l) return addLoad(p, b)
        l.board = bid
        st.tool = 'select'; st.sel = { type: 'load', id: l.id }
        save(); render()
      }
      // What a tapped or dragged chip of the tray carries: a device id, or {board} for a board of the pinboard.
      const armOf = chip => chip.dataset.armBoard ? { board: chip.dataset.armBoard } : chip.dataset.arm
      const sameArm = (a, b) => a === b || !!(a && b && a.board && a.board === b.board)
      // Put down what was armed or dragged from the tray at p.
      const placeArm = (arm, p) => arm.board ? linkBoard(arm.board, p) : placeDevice(arm, p)

      /* ---------- Groups (like folders): drag a device onto a device or a group */
      function mergeTarget(id, p) {
        const R = nodePx(st.ppu) / st.ppu, db = devById()
        let best = null
        for (const g of st.plan.groups) { const dd = dist(p, [g.x, g.y]); if (dd < R * 1.6 && (!best || dd < best.d)) best = { type: 'group', id: g.id, d: dd } }
        for (const [oid, q] of Object.entries(st.plan.devices)) {
          if (oid === id || !db[oid] || dockedTo(oid)) continue      // a hub groups like every device (since 0.40.1)
          const dd = dist(p, [q.x, q.y]); if (dd < R * 1.2 && (!best || dd < best.d)) best = { type: 'dev', id: oid, d: dd }
        }
        return best
      }
      // Device dragged onto another device or a group: both form a group or the device joins it (at most
      // MAX_MEMBERS).
      function mergeInto(id, tgt) {
        let g = tgt.type === 'group' ? groupById(tgt.id) : null
        if (g && g.members.length >= MAX_MEMBERS) { HO.toast(`Höchstens ${MAX_MEMBERS} Geräte je Gruppe.`, 'warn'); save(); return render() }
        undock(id)
        if (g) { if (!g.members.includes(id)) g.members.push(id) }
        else {
          const q = st.plan.devices[tgt.id]
          g = { id: uid('g'), name: '', x: q.x, y: q.y, members: [tgt.id, id] }
          delete st.plan.devices[tgt.id]
          st.plan.groups.push(g)
        }
        delete st.plan.devices[id]
        st.sel = { type: 'group', id: g.id }
        save(); render(); assignByPosition(id)
      }
      // Detach a device from the group and place it singly to the right; if only one is left, the group dissolves
      function ungroup(gid, id) {
        const g = groupById(gid)
        if (!g || !g.members.includes(id)) return
        g.members = g.members.filter(x => x !== id)
        st.plan.devices[id] = { x: r3(clamp(g.x + 1.1, 0, st.plan.width)), y: r3(g.y) }
        if (g.members.length < 2) {
          for (const m of g.members) st.plan.devices[m] = { x: g.x, y: g.y }
          st.plan.groups = st.plan.groups.filter(x => x !== g)
          if (st.sel && st.sel.type === 'group' && st.sel.id === gid) st.sel = null
        }
      }
      // Dissolve a group: its devices then stand singly in a circle around the old place.
      function dissolve(gid) {
        const g = groupById(gid)
        if (!g) return
        g.members.forEach((id, i) => {
          const a = i * 2 * Math.PI / g.members.length
          st.plan.devices[id] = { x: r3(clamp(g.x + Math.cos(a) * 0.9, 0, st.plan.width)), y: r3(clamp(g.y + Math.sin(a) * 0.9, 0, st.plan.height)) }
        })
        st.plan.groups = st.plan.groups.filter(x => x !== g)
        st.sel = null
      }
      // Steps per 1 a scale is rounded to: 5 %, for a light bar 1 % (since 0.46).
      const grainOf = entry => symKey(entry) === 'light-bar' ? 100 : 20
      // Size of a plan symbol (1 = standard); the standard size is not stored. The proportion stays.
      function setSymbolSize(entry, size) {
        const g = grainOf(entry), l = HO.planSymbolLimits(symKey(entry)).size, v = clamp(Math.round(size * g) / g, l[0], l[1])
        if (v === 1) delete entry.size; else entry.size = v
      }
      // Width and height of a plan symbol on their own (since 0.28, 1 = as drawn at standard size): the
      // height is `size`, the width is `size × stretch`. null keeps that side as it is.
      function setSymbolSides(entry, width, height) {
        const key = symKey(entry), before = HO.planSymbolScale(key, entry), g = grainOf(entry), l = HO.planSymbolLimits(key).stretch
        if (height != null) setSymbolSize(entry, height)
        const h = HO.planSymbolScale(key, entry).size, w = width != null ? Math.round(width * g) / g : before.size * before.stretch
        const v = clamp(Math.round(w / h * 100) / 100, l[0], l[1])   // two places, as floorplan_store keeps it
        if (v === 1) delete entry.stretch; else entry.stretch = v
      }
      // Collective state of a group: the most conspicuous wins (motion, heating, on, open)
      const groupClass = ms => {
        const c = ms.map(HO.devClass)
        return c.includes('motion live') ? 'motion live' : c.includes('heat') ? 'heat' : c.includes('on') ? 'on' : c.includes('open') ? 'open'
          : c.includes('motion') ? 'motion' : c.every(x => x === 'off') ? 'off' : ''
      }

      // after every wall change: new areas get a room, vanished rooms drop out
      function syncRooms() {
        const out = [], names = new Set(allRooms().map(r => r.name))
        let n = 1
        for (const { face, room } of layout()) {
          let r = room
          if (!r) {
            while (names.has('Raum ' + n)) n++
            r = { id: uid('r'), name: 'Raum ' + n, room_id: null }; names.add(r.name)
          }
          r.x = r3(face.label[0]); r.y = r3(face.label[1])
          out.push(r)
        }
        st.plan.rooms = out
        if (st.sel && st.sel.type === 'room' && !out.some(r => r.id === st.sel.id)) st.sel = null
      }
      // After a change to the walls: reconcile rooms, save, draw – and report newly created rooms for
      // naming.
      const changed = () => {
        const before = new Set(st.plan.rooms.map(r => r.id))
        syncRooms(); save(); render()
        const created = st.plan.rooms.filter(r => !before.has(r.id))
        if (created.length && opts.onNewRoom) created.forEach(r => opts.onNewRoom(r, st.rooms))
      }

      el.innerHTML = `<div class="fp-tools hidden"></div>
        <div class="fp-wrap view${cam ? ' cam' : ''}${cam && opts.embed ? ' embed' : ''}${still ? ' still' : ''}"><svg class="fp-base" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg><svg class="fp-svg" xmlns="http://www.w3.org/2000/svg"></svg>${FRAME_HTML}</div>
        <div class="fp-hintbar hidden"></div>
        <div class="fp-tray hidden"></div>
        <div class="fp-side hidden"></div>`
      const tools = el.querySelector('.fp-tools'), wrap = el.querySelector('.fp-wrap'),
        svg = el.querySelector('.fp-svg'), base = el.querySelector('.fp-base'), side = el.querySelector('.fp-side'),
        trayBox = el.querySelector('.fp-tray'), hintBar = el.querySelector('.fp-hintbar')
      const pills = homeFrame(wrap, direction => stepFloor(direction))
      // editor: where across the plan the last press went (0 left … 1 right) – the panel of the selection floats over
      // the plan and takes the other side, so that it never covers what was just chosen
      let pressAt = 0, panelFor = ''
      wrap.addEventListener('pointerdown', e => { const r = wrap.getBoundingClientRect(); pressAt = (e.clientX - r.left) / (r.width || 1) }, true)
      let downType = 'mouse'   // pointer of the last press on the plan in the editor: a long press of a finger is no right click
      // Right-click in the editor: while drawing it cancels the draft (since 0.30, wish of the operator) – a wall, a
      // stair, an opening or a deck in the making disappears. Otherwise it opens the menu of what lies under the
      // pointer (since 0.40): the element is selected and its actions stand right there; on the free area the menu
      // offers undo, the tools and "Objekt hier aufstellen". In the view the browser menu stays as it is.
      wrap.addEventListener('contextmenu', e => {
        if (!st.editing) return
        e.preventDefault()
        if (st.draft) {
          if (downType !== 'mouse') return   // Android: holding a finger still while drawing keeps the draft
          st.draft = null; st.drag = null; return render()
        }
        const target = e.target.closest('[data-kind]'), kind = target && target.dataset.kind, id = target && target.dataset.id
        if (['dev', 'load', 'open', 'group', 'room', 'wall', 'deck', 'stair'].includes(kind) && id) { st.tool = 'select'; st.msel = []; st.armed = null; st.sel = { type: kind, id }; render() }
        else { st.sel = null; render() }
        HO.contextMenu(e.clientX, e.clientY, menuItems(toPlan(e)))
      })
      // The entries of the context menu for the selection – or, without one, for the free area at the plan point `p`.
      function menuItems(p) {
        const it = selItem(), type = st.sel && st.sel.type, act = (name, v) => () => onAct({ dataset: { act: name, v } })
        const remove = { label: 'Löschen', icon: 'trash', danger: true, onClick: act('delete') }
        if (type === 'wall' || type === 'deck') return (it && it.bend.some(Boolean) ? [{ label: 'Begradigen', icon: 'minus', onClick: act('straighten') }, { sep: true }] : []).concat([remove])
        if (type === 'room') return [{ label: 'Umbenennen', icon: 'edit', onClick: () => { const i = side.querySelector('[data-f="name"]'); if (i) { i.focus(); i.select() } } }, { sep: true }, remove]
        if (type === 'open' && it) {
          return ['window', 'door', 'passage', 'radiator'].filter(k => k !== it.type).map(k => ({ label: 'In ' + OPEN_LABEL[k] + ' ändern', icon: k === 'window' ? 'contact' : k, onClick: act('otype', k) }))
            .concat(it.type === 'passage' ? [] : [{ label: 'Spiegeln', icon: 'mirror', onClick: act('oswap') }, { label: 'Auf die andere Wandseite', icon: 'flip', onClick: act('oside') }], [{ sep: true }, remove])
        }
        if (type === 'stair') return [{ label: 'Richtung tauschen', icon: 'flip', onClick: act('stairflip') }, { sep: true }, remove]
        if (type === 'group') return [{ label: 'Gruppe auflösen', icon: 'layers', onClick: act('gdissolve') }]
        if (type === 'load') return [remove]
        if (type === 'dev') {
          const moves = levels().filter(f => f !== st.plan.floor).map(f => ({ label: `Nach „${floorLabel(f)}“ umziehen`, icon: 'layers', onClick: () => moveToFloor(st.sel.id, f.id) }))
          return moves.concat(moves.length ? [{ sep: true }] : [], [{ label: 'Vom Plan nehmen', icon: 'x', danger: true, onClick: act('unplace') }])
        }
        const tool = (id, icon, label) => ({ label, icon, onClick: () => onAct({ dataset: { tool: id } }) })
        return [{ label: 'Rückgängig', icon: 'undo', disabled: !undoStack.length, onClick: act('histundo') },
          { label: 'Wiederholen', icon: 'redo', disabled: !redoStack.length, onClick: act('histredo') }, { sep: true },
          tool('room', 'square', 'Raum aufziehen'), tool('wall', 'wall', 'Wand zeichnen'),
          { label: 'Objekt hier aufstellen', icon: 'light', onClick: () => { st.tool = 'load'; addLoad(p) } }, { sep: true },
          { label: 'Alles auswählen', icon: 'maximize', disabled: !st.plan.walls.length, onClick: act('selall') },
          { label: gridSnap ? 'Raster ausschalten' : 'Raster einschalten', icon: 'grid', onClick: act('gridsnap') },
          { label: 'Einstellungen', icon: 'settings', onClick: act('plansettings') }]
      }
      // the switch "Effekte", wherever on the page it was pressed
      const effectsOff = onEffects(on => { st.effects = on; renderEffectsBtn(); syncFx() })
      // Show the switch only as a widget – the classic view and the full screen have buttons of their own
      // (same condition as there: the effects module is loaded). Written only on a change.
      function renderEffectsBtn() { pills.effects(!!(cam && opts.embed) && !st.editing && !!HO.weatherFx, st.effects) }

      /* ---------- Display */
      // Write an attribute only if it changes – even writing the same value can trigger a repaint
      const setAttr = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value) }
      /* The plan is drawn in three layers: `base` (shadow, decks, floors, heat, data lines – nothing to tap), the canvas of
         the effects above it, and `svg` with everything that stands on the floor or can be tapped. Light so falls on the
         floors and never on a wall, a device or a name. Size, section and the transform of a gesture are always set on both. */
      const setBoth = (name, value) => { setAttr(base, name, value); setAttr(svg, name, value) }
      const moveBoth = transform => { base.style.transform = transform; svg.style.transform = transform }
      /* Where the SVG lies in its frame (title and wind arrow sit at its corners). Measured only when it can have moved
         (since 0.30.3): new size of the frame or of the drawing surface, editor on or off – never with a live message.
         Reading it right after the SVG was rewritten made the browser lay the page out in the middle of every update. */
      let place = null
      const placeOf = () => place || (place = { left: svg.offsetLeft, top: svg.offsetTop, width: svg.offsetWidth, frame: wrap.clientWidth })
      let frame = null
      // Size of the frame, likewise: read once and again when the observer reports a new size (browsers without the
      // observer read it every time, as before).
      const frameOf = () => {
        if (frame && window.ResizeObserver && !st.editing) return frame
        const now = { w: wrap.clientWidth, h: wrap.clientHeight }
        frame = now.w && now.h ? now : null
        return now
      }
      let screenBasis = { w: 0, h: 0 }
      // Screen height the view is sized by. On the phone it keeps changing a little while scrolling (the
      // address bar folds in and out) – if the floor plan followed that, it would grow and shrink in the middle of scrolling,
      // the page would jerk and the weather effects would start over. Small changes at the same width do not count there.
      function screenHeight() {
        const w = window.innerWidth, h = window.innerHeight, slack = COARSE ? 0.2 * screenBasis.h : 0
        if (w !== screenBasis.w || Math.abs(h - screenBasis.h) > slack) screenBasis = { w, h }
        return screenBasis.h
      }
      // Set the size of the drawing surface. View: as wide as the frame, at most a good half of the screen height; the
      // zoom only changes the section. Full screen: see sizeCam.
      function size() {
        if (cam && st.autoTurn && !st.editing && !live) autoTurn()   // before anything reads the plan: it may turn
        const { width: W, height: H } = st.plan
        if (cam) return sizeCam()
        // before measuring: in the view the frame reaches the edge of the tile (CSS)
        if (wrap.classList.contains('view') === st.editing) { wrap.classList.toggle('view', !st.editing); frame = null; place = null }
        const cw = Math.max(260, frameOf().w || el.clientWidth || 600)
        const maxH = screenHeight() * (st.editing ? 0.62 : 0.56)
        // zoom only changes the section (viewBox), the surface on the page stays the same size
        // Editor (since 0.40.3): the plan fills the whole width of its frame – no dark strips left and right – as long
        // as it stays within 0.8 of the screen height; only a plan that would get taller than that is limited by maxH
        const wide = st.editing && cw / W * H <= screenHeight() * 0.8
        const base = Math.max(10, wide ? cw / W : Math.min(cw / W, maxH / H))
        st.base = base
        st.ppu = base * st.zoom
        // View (since 0.19.1): the frame always fills the whole width. If the plan is narrower (the height limits it),
        // it stays the same size in the middle and the section gets wider left and right (viewW in plan units) –
        // more room around the house. In the editor the frame still is exactly the plan.
        st.viewW = st.editing ? W : Math.max(W, cw / base)
        const dim = (st.viewW * base).toFixed(0) + 'x' + (H * base).toFixed(0) + (st.editing ? 'e' : 'v')
        if (dim !== st.dim || st.editing) { st.dim = dim; place = null }   // the surface changed: measure its place anew
        setBoth('width', (st.viewW * base).toFixed(0))
        setBoth('height', (H * base).toFixed(0))
        wrap.classList.toggle('zoomed', st.zoom > 1.001 && !st.editing)
        applyZoomBox()
      }
      // view: limit the centre so that the section stays in the plan (if it shows more than the plan, it stays centred)
      function clampCentre(c) {
        const { width: W, height: H } = st.plan, vw = (st.viewW || W) / st.zoom, vh = H / st.zoom
        const lim = (v, size, w) => w >= size ? size / 2 : clamp(v, w / 2, size - w / 2)
        return [lim(c[0], W, vw), lim(c[1], H, vh)]
      }
      // Write the section of the view as the viewBox (zoom and centre, limited to the edge of the plan).
      function applyZoomBox() {
        const { width: W, height: H } = st.plan, vw = (st.viewW || W) / st.zoom, vh = H / st.zoom
        st.zc = clampCentre(st.zc || [W / 2, H / 2])
        setBoth('viewBox', `${r3(st.zc[0] - vw / 2)} ${r3(st.zc[1] - vh / 2)} ${r3(vw)} ${r3(vh)}`)
      }

      /* ---------- Camera: zoom 0.8× to 8× of the overall view; at most a quarter of the screen may be empty next to the plan */
      const FIT_MARGIN = 0.9, TURN_GAIN = 1.08
      // What the frame of the widget shows besides title and effects switch.
      const frameHas = () => ({ nav: navShown() ? floorShort(st.plan.floor) : '', heat: heatOn() })
      // What the overall view has to show and where (since 0.31): the whole area, or with `fitContent` what is drawn plus
      // FIT_MARGIN cells – inside the frame without the edges that controls cover (`pad`). Returns the box in plan
      // units, the free width and height in pixels and the pad.
      function fitBox() {
        const at = frameOf()
        const cw = Math.max(200, at.w || window.innerWidth), ch = Math.max(200, at.h || window.innerHeight)
        const snug = opts.fitContent || opts.embed
        const box = snug ? contentBox() : { x: 0, y: 0, w: st.plan.width, h: st.plan.height }
        const m = snug ? FIT_MARGIN : 0
        // a widget leaves the edges free that its frame needs
        const raw = opts.pad ? (typeof opts.pad === 'function' ? opts.pad() : opts.pad) : opts.embed ? framePad(cw, ch, box.w + 2 * m, box.h + 2 * m, frameHas()) : null
        const pad = Object.assign({ top: 0, right: 0, bottom: 0, left: 0 }, raw)
        return { x: box.x - m, y: box.y - m, w: box.w + 2 * m, h: box.h + 2 * m, pad, cw, ch,
          fw: Math.max(80, cw - pad.left - pad.right), fh: Math.max(80, ch - pad.top - pad.bottom) }
      }
      // Auto turn: if the plan would be clearly larger in the frame turned by a quarter, turn it (and back again when
      // the frame changes its shape – a phone held the other way). TURN_GAIN keeps it from flipping at a near tie.
      function autoTurn() {
        const at = frameOf()
        if (!at.w || !at.h) return
        const b = fitBox(), now = Math.min(b.fw / b.w, b.fh / b.h), turned = Math.min(b.fw / b.h, b.fh / b.w)
        if (turned > now * TURN_GAIN) applyTurn(st.turn ? 0 : 1)
      }
      // Size the camera view: measure the frame, fit the overall view and keep the zoom level when the frame changes.
      function sizeCam() {
        const b = fitBox()
        if (opts.embed) pills.place(b.pad)
        if (still) cam.s = 0        // nobody moves it: always the overall view
        cam.cw = b.cw
        cam.ch = b.ch
        const fit = Math.min(b.fw / b.w, b.fh / b.h) * (opts.fitContent || opts.embed ? 1 : 0.9)
        if (!cam.s) {
          // the middle of what is shown lies in the middle of the free part of the frame
          cam.s = fit
          cam.cx = b.x + b.w / 2 + (b.pad.right - b.pad.left) / 2 / fit
          cam.cy = b.y + b.h / 2 + (b.pad.bottom - b.pad.top) / 2 / fit
        }
        else if (cam.fit && Math.abs(fit - cam.fit) > 1e-6) cam.s *= fit / cam.fit   // rotating/resizing: keep the zoom level
        cam.fit = fit
        clampCam()
        st.ppu = cam.s
        setBoth('width', '100%'); setBoth('height', '100%')
        applyBox()
      }
      // Limit the camera of the full screen: zoom 0.8 to 8 times the overall view, at most a quarter of the screen empty
      // next to the plan.
      function clampCam() {
        const { width: W, height: H } = st.plan
        cam.s = clamp(cam.s, cam.fit * 0.8, cam.fit * 8)
        const lim = (c, size, v) => { const pad = v * 0.25, lo = v / 2 - pad, hi = size - v / 2 + pad; return lo > hi ? size / 2 : clamp(c, lo, hi) }
        cam.cx = lim(cam.cx, W, cam.cw / cam.s); cam.cy = lim(cam.cy, H, cam.ch / cam.s)
      }
      // the dot grid of the infinite surface (full screen) moves with the camera
      function moveDots() {
        const x = cam.cx - cam.cw / cam.s / 2, y = cam.cy - cam.ch / cam.s / 2
        const dots = `${cam.s}px ${cam.s}px|${(-x * cam.s).toFixed(1)}px ${(-y * cam.s).toFixed(1)}px`
        if (dots === moveDots.last) return
        moveDots.last = dots
        wrap.style.backgroundSize = dots.split('|')[0]
        wrap.style.backgroundPosition = dots.split('|')[1]
      }
      // Write the section of the full screen as the viewBox; dot grid and resting weather image follow.
      function applyBox() {
        const vw = cam.cw / cam.s, vh = cam.ch / cam.s, x = cam.cx - vw / 2, y = cam.cy - vh / 2
        setBoth('viewBox', `${x.toFixed(3)} ${y.toFixed(3)} ${vw.toFixed(3)} ${vh.toFixed(3)}`)
        moveDots()
        // the weather image is laid over the whole area the camera can reach from here (placeFx); a calm image
        // follows the camera, a running animation draws anyway
        if (st.fxView && !placeFx()) st.fxView.redraw()
      }

      /* ---------- Tick of the animations in the SVG (the cold-air pulse at open windows)
         A running SVG animation makes the browser repaint the image 60 times per second – with the blurs
         of the shadows each of these frames costs as much as a complete rebuild. But the pulse only breathes once
         every three seconds: PULSE_FPS frames per second look just the same. Therefore the clock of the SVG is paused and
         a tick of our own advances it. During a gesture and with a hidden tab the pulse stands still entirely. */
      // (tier "Voll" chosen by hand, since 0.31: no limit – every frame of the screen)
      const PULSE_FPS = HO.perf.low ? 4 : HO.perf.unlimited ? 30 : 8     // "Voll": 30, not 60 (0.31.2) – every beat repaints the SVG
      const pulse = {
        timer: 0,
        step() { if (!live && !document.hidden) { try { base.setCurrentTime(performance.now() / 1000) } catch (err) { } } },
        // After a rebuild: if there are animations in the SVG, pause their clock and start the own tick – otherwise end
        // the tick.
        sync() {
          const needed = !!base.querySelector('animate') && typeof base.pauseAnimations === 'function'
          if (needed) { try { base.pauseAnimations() } catch (err) { } }
          if (needed && !this.timer) this.timer = setInterval(() => this.step(), 1000 / PULSE_FPS)
          else if (!needed && this.timer) this.stop()
        },
        stop() { clearInterval(this.timer); this.timer = 0 }
      }

      /* ---------- One camera for view and full screen (maths and gestures: floorplan_camera.js)
         look() reads it as {cx, cy, s, cw, ch}, aim() sets it with the limits of the respective view.
         During a gesture (live) the painted image stays and is only moved and scaled; only
         settleLive() draws the new section. That saves a complete repaint of the SVG per movement. */
      const look = () => cam ? { cx: cam.cx, cy: cam.cy, s: cam.s, cw: cam.cw, ch: cam.ch }
        : { cx: st.zc[0], cy: st.zc[1], s: st.ppu, cw: st.viewW * st.base, ch: st.plan.height * st.base }
      const limitScale = s => cam ? clamp(s, cam.fit * 0.8, cam.fit * 8) : clamp(s, st.base * 0.5, st.base * 4)
      // Set the camera, with the limits of the respective view – without drawing yet.
      function aim(next) {
        if (cam) { cam.s = limitScale(next.s); cam.cx = next.cx; cam.cy = next.cy; clampCam(); st.ppu = cam.s; return }
        st.zoom = limitScale(next.s) / st.base
        st.ppu = st.base * st.zoom
        st.zc = clampCentre([next.cx, next.cy])
      }
      const LIVE_RANGE = [0.5, 2]   // outside this scale a redraw happens once in the middle of the gesture too
      let live = null, liveFrame = 0, svgOffset = [0, 0]
      const fxCanvas = () => wrap.querySelector('canvas.fp-fx')
      // Pointer position on the drawing surface. The position of the SVG in the frame is only measured at rest – during
      // the gesture it carries a transform.
      function pointerAt(e) {
        const box = wrap.getBoundingClientRect()
        if (!live) { const sb = svg.getBoundingClientRect(); svgOffset = [sb.left - box.left, sb.top - box.top] }
        return [e.clientX - box.left - svgOffset[0], e.clientY - box.top - svgOffset[1]]
      }
      // A gesture begins: remember the painted state; from now on it is only moved and scaled.
      function beginLive() {
        if (live) return
        live = { from: look(), dirty: false, mask: null, shift: null }
        wrap.classList.add('fp-moving')
        pills.tip()
        pinFx()
      }
      /* Fix the weather image to the state painted just now: its building outline (live.mask) holds until it is redrawn.
         The weather is attached to the plot and moves along with every movement: the canvas keeps drawing at its own
         pace with the offset live.shift and holds its image on the plan in between (weather_fx.js `follow`) – on
         every device since 0.30.3; before, economical ones froze the image and moved it like the SVG. */
      function pinFx() {
        live.mask = null; live.shift = null
        live.mask = fxMask()
        if (st.fxView) st.fxView.gesture(true)
      }
      // Remove the transform of the gesture from plan and weather image.
      function clearTransforms() {
        moveBoth('')
        const cv = fxCanvas()
        if (cv) cv.style.transform = ''
      }
      // One frame of the gesture: put the painted SVG and the weather image by a transform where the camera is now.
      function drawLive() {
        liveFrame = 0
        if (!live) return
        const now = look(), t = HO.planCamera.between(live.from, now)
        if (t.k < LIVE_RANGE[0] || t.k > LIVE_RANGE[1]) {   // has become too blurry or too small: redraw and continue
          clearTransforms()
          live.from = now
          live.dirty = false
          live.mask = null; live.shift = null
          renderSVG(true)
          pinFx()
          if (st.fxView) st.fxView.follow(true)   // the image for the freshly painted section, in this frame
          return
        }
        moveBoth(`translate(${t.tx.toFixed(1)}px, ${t.ty.toFixed(1)}px) scale(${t.k.toFixed(4)})`)
        // the weather image covers the whole frame, the SVG can lie offset in it – hold on to the same point
        // (the canvas begins fxOver pixels outside the frame, its own origin moves with the scale too)
        const over = st.fxOver || NO_OVER
        live.shift = { k: t.k, x: t.tx + (svgOffset[0] + over.l) * (1 - t.k), y: t.ty + (svgOffset[1] + over.t) * (1 - t.k) }
        if (st.fxView) st.fxView.follow()      // the weather moves with the plan in the same frame
        if (cam) moveDots()
      }
      function moveLive(next) {
        aim(next)
        if (live && !liveFrame) liveFrame = requestAnimationFrame(drawLive)
      }
      // The gesture is over: remove the transform and draw the new section properly once.
      function settleLive() {
        if (!live) return
        if (liveFrame) { cancelAnimationFrame(liveFrame); liveFrame = 0 }
        const was = live
        live = null
        clearTransforms()
        wrap.classList.remove('fp-moving')
        // only moved: the section is enough; zoomed (or new data meanwhile): size everything anew
        if (was.dirty || Math.abs(look().s / was.from.s - 1) > 0.001) renderSVG()
        else if (cam) applyBox()
        else applyZoomBox()
        if (st.fxView) st.fxView.gesture(false)   // only now: the new section stands, the weather image reads it fresh
      }
      /* ---------- Title top left: the home with its average, on pointing/tapping the room with its temperature */
      // Bubble top left: the home with its average temperature, on pointing or tapping the room with its
      // temperature.
      function renderTitle() {
        if (st.editing || !st.plan.walls.length) return pills.title(null)
        const rb = roomById(), tempOf = r => { const i = rb[roomKey(r)]; return i && i.temperature != null ? i.temperature : null }
        const r = st.focus && st.plan.rooms.find(x => x.id === st.focus)
        pills.title(HO.floorplan.homeTitle(st.plan, floorLabel(st.plan.floor), levels().length > 1, wrap.classList.contains('fp-slim')), st.plan.rooms.map(tempOf), r ? { name: roomLabel(r), temp: tempOf(r) } : null, cam ? null : placeOf())
      }
      // Highlighted room (pointed at or tapped): as a class on the finished SVG, not in the markup – otherwise the
      // image would count as changed on every change and would be rebuilt
      function markRooms() {
        svg.querySelectorAll('.fp-room').forEach(g => {
          const id = g.dataset.id
          g.classList.toggle('hl', !st.editing && !!id && (id === st.hl || id === st.focus))
        })
      }
      /* Names of the devices: all are in the markup (they stay readable for screen readers), a class hides those without
         room (namesThatFit). Decided anew only when places, sizes, names, marks, the choice or the scale changed – not
         when a device merely switches, and not while something is dragged in the editor. */
      let named = { key: '', labels: [], shown: new Set() }, pointed = null
      // Take in the names and nodes of this drawing and decide anew if needed.
      function fitNames(labels, blocks) {
        const key = JSON.stringify([labels.map(l => [l.key, l.x, l.y, l.hw, l.hh, l.fixed]), blocks.map(b => [b.x, b.y, b.hw, b.hh])])
        if (key !== named.key && !(st.editing && st.drag && st.drag.moved && named.key)) named = { key, labels, shown: namesThatFit(labels, blocks) }
        markNames()
      }
      // Hide the names without room; the one the mouse points at shows, and what it crosses steps back meanwhile.
      function markNames() {
        const top = pointed && named.labels.find(l => l.key === pointed)
        const over = top ? new Set(named.labels.filter(l => l !== top && crosses(l, top)).map(l => l.key)) : null
        svg.querySelectorAll('.fp-device-name').forEach(text => {
          const { kind, id } = text.parentNode.dataset, key = kind + ':' + id
          text.classList.toggle('quiet', !(top && key === pointed) && (!named.shown.has(key) || !!over && over.has(key)))
        })
      }
      // The mouse points at this device, group or load ('kind:id') or at none (null).
      function pointAt(key) {
        if (key === pointed) return
        pointed = key
        if (st.plan.show_names) markNames()
      }
      // Highlight a room (pointing with the mouse, tapping) or lift the highlight.
      function setFocus(id) {
        id = id || null
        if (st.focus === id) return
        st.focus = id
        markRooms()
        renderTitle()
      }
      function roomLabel(r) {
        const linked = r && r.room_id && roomById()[r.room_id]
        return linked ? linked.name : r ? r.name : ''
      }

      // The outline of a room as path data; a room inside it is cut out (evenodd): it is neither filled twice nor hidden
      // under this room's hit area.
      const ringPath = poly => 'M' + poly.map(p => p.join(' ')).join('L') + 'Z'
      const roomPath = face => [face.poly].concat(face.holes || []).map(ringPath).join('')
      const roomRule = face => (face.holes || []).length ? ' fill-rule="evenodd"' : ''
      // Floor of a room (base layer): it covers the ground, tinted by the temperature of the room – not under the heat map,
      // which has colours of its own.
      function floorSVG({ face, room }, rb, heat) {
        const info = room ? rb[roomKey(room)] : null, t = info && !heat ? info.temperature : null, d = roomPath(face), rule = roomRule(face)
        return `<path class="fp-ground" d="${d}"${rule}/><path class="fp-floor" d="${d}"${rule}${t != null ? ` fill="rgb(${HO.tempRGB(t).join(',')})" fill-opacity=".11"` : ''}/>`
      }
      // Area of a room as a hit area. The highlight (pointing, tapping) is set by markRooms() – it is deliberately not in
      // the markup, see renderSVG.
      function roomSVG({ face, room }) {
        const sel = room && isSel('room', room.id)
        return `<g class="fp-room ${sel ? 'sel' : ''}" data-kind="room" data-id="${HO.esc(room ? room.id : '')}"${roomRule(face)}><path class="body" d="${roomPath(face)}"/></g>`
      }
      /* The walls as path data, without the stretches that windows, doors and passages take out of them (a bent wall that
         has no opening keeps its curve): [{w, d}]. `extra` = an opening that is just being drawn, `solid` = walls run on
         behind windows (for their light on the floor). */
      function wallPaths(extra, solid) {
        const cuts = st.plan.openings.concat(extra || []).filter(o => o.type !== 'radiator' && !(solid && o.type === 'window') && dist(o.a, o.b) > 0.05)
        return st.plan.walls.map(w => {
          const near = cuts.filter(o => { const f = flatten(w); return f.some((p, i) => i && project(midOf(o.a, o.b), f[i - 1], p).d < 0.2) })
          if (!near.length) return { w, d: pathOf(w) }
          let d = '', at = null
          for (const q of castSegments([w], near).solid) {
            d += (at && Math.abs(at[0] - q[0]) + Math.abs(at[1] - q[1]) < 1e-6 ? '' : `M${r3(q[0])} ${r3(q[1])}`) + `L${r3(q[2])} ${r3(q[3])}`
            at = [q[2], q[3]]
          }
          return { w, d }
        })
      }
      // The soft light at the foot of the walls, inside the rooms only: a few wide, faint strokes on each other instead of
      // a blur. Widths in cells.
      const WALL_GLOW = [0.12, 0.26, 0.42, 0.6, 0.8, 1.02, 1.26]
      // Draw it (base layer; economical devices: none).
      function wallGlowSVG(lay) {
        if (!lay.length || HO.perf.low) return ''
        const d = wallPaths(null, true).map(x => x.d).join('')
        return `<defs><clipPath id="${ns}rooms"><path d="${lay.map(it => ringPath(it.face.poly)).join('')}"/></clipPath></defs>
          <g class="fp-wallglow" clip-path="url(#${ns}rooms)">${WALL_GLOW.map(g => `<path d="${d}" stroke-width="${g}"/>`).join('')}</g>`
      }
      /* The data lines of the view "Spatial" on the floor (base layer): quiet, from every device to its hub and on to
         ComfyOS. The ways come from there (HO.spatial.routes, remembered per plan); a line lights up for a moment when its
         device reports or is switched (spark). Not in the editor. */
      function tracesSVG() {
        if (st.editing || !HO.spatial || !HO.spatial.routes) return ''
        const ways = HO.spatial.routes({ plan: st.plan, floorId: st.floorId, devices: st.devices })
        if (!ways) return ''
        const path = pts => 'M' + pts.map(p => r3(p[0]) + ' ' + r3(p[1])).join('L')
        return `<g class="fp-traces"><path class="rest" d="${ways.idle.map(path).join('')}"/>${Object.keys(ways.backs).map(id =>
          `<path class="back" data-trace="${HO.esc(id)}" d="${path(ways.backs[id])}"/>`).join('')}${Object.keys(ways.lines).map(id =>
          `<path class="way" data-trace="${HO.esc(id)}" d="${path(ways.lines[id])}"/>`).join('')}</g>`
      }
      const sparks = {}
      // Light the data line of a device for a moment (its element keeps the class, the markup stays as it is).
      function spark(id) {
        if (sparks[id] || document.hidden || st.editing || !base.querySelector('.fp-traces')) return
        const lines = Array.prototype.filter.call(base.querySelectorAll('[data-trace]'), e => e.dataset.trace === String(id))
        if (!lines.length) return
        lines.forEach(e => e.classList.add('lit'))
        sparks[id] = setTimeout(() => { delete sparks[id]; lines.forEach(e => e.classList.remove('lit')) }, 700)
      }
      const offLive = HO.live.on(m => { if (m && m.id != null) spark(m.id) })

      // Label of a room in the editor: name and – if there is room – temperature, in a size fitting the scale.
      function roomTextSVG({ face, room }, rb, u) {
        const info = room ? rb[roomKey(room)] : null, t = info ? info.temperature : null
        const [cx, cy] = face.label, room_w = chord(face.poly, face.label, face.holes)
        // the font grows with the scale (small screen = daintier) but stays legible
        const fpx = clamp(st.ppu * 0.42, 8.5, 11.5), tpx = clamp(st.ppu * 0.48, 9.5, 13.5), fs = fpx * u, tfs = tpx * u
        const showTemp = t != null && edgeDist(face.poly, face.label) * st.ppu > 18
        let name = roomLabel(room) || ''
        const chars = Math.max(3, Math.floor((room_w * st.ppu - 8) / (fpx * 0.6)))
        if (name.length > chars) name = name.slice(0, chars - 1) + '…'
        const y0 = showTemp ? cy - tfs * 0.15 : cy + fs * 0.35
        return `<g class="fp-rlabel"><text class="rn" x="${cx}" y="${y0}" font-size="${fs}" text-anchor="middle">${HO.esc(name)}</text>
          ${showTemp ? `<text class="rt" x="${cx}" y="${y0 + tfs * 1.1}" font-size="${tfs}" text-anchor="middle">Ø ${HO.temp(t)}</text>` : ''}</g>`
      }

      // Draw a window, door or radiator – with the state of the docked device (open/closed, heating).
      function openingSVG(o, u, db, extra = '') {
        const a = o.a, b = o.b, L = dist(a, b)
        if (L < 0.05) return ''
        const sd = baseSide(o), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-d[1] * sd, d[0] * sd]
        const docked = dockedDevices(o, db), contacts = docked.filter(isContact), heating = docked.filter(x => HO.devClass(x) === 'heat')
        const sel = !!o.id && isSel('open', o.id)
        const ln = (p, q, cls) => `<line class="${cls}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"/>`
        // with a contact: open only if reachable and reported open – otherwise (also without contact to the device) draw it closed
        // (several contacts: one open one is enough; several thermostats: one heating one is enough – the strongest counts)
        const contact = o.type !== 'radiator' && contacts.length ? (contacts.some(x => x.online && x.open) ? 'open' : 'closed') : null
        const isHeat = o.type === 'radiator' && heating.length > 0
        const heatIntensity = isHeat ? Math.min(1, Math.max(0.2, Math.max.apply(null, heating.map(x => (x.target || 0) - (x.temperature || 0))) / 5)) : 0
        const state = o.type === 'radiator' ? (isHeat ? 'is-heat' : '') : contact === 'open' ? 'is-open' : contact === 'closed' ? 'is-closed' : ''
        let g = `<g class="fp-open ${o.type} ${state} ${sel ? 'sel' : ''} ${extra}" data-kind="open" data-id="${HO.esc(o.id || '')}" ${isHeat ? `style="--heat:${heatIntensity.toFixed(2)}"` : ''}>`
        if (o.type === 'radiator') {
          // schematic: flat box with fins, on the room side in front of the wall
          const g0 = 4 * u, th = Math.max(0.2, 7 * u), at = k => [n[0] * k, n[1] * k]
          const P = (p, k) => [p[0] + at(k)[0], p[1] + at(k)[1]]
          const c = [P(a, g0), P(b, g0), P(b, g0 + th), P(a, g0 + th)]
          g += `<path class="rad" d="M${c.map(p => p.join(' ')).join('L')}Z"/>`
          const fins = Math.max(2, Math.round(L / 0.25))
          for (let k = 1; k < fins; k++) { const q = [a[0] + d[0] * L * k / fins, a[1] + d[1] * L * k / fins]; g += ln(P(q, g0), P(q, g0 + th), 'fin') }
          return g + ln(P(a, g0 + th / 2), P(b, g0 + th / 2), 'hit') + '</g>'
        }
        if (o.type === 'passage') {
          // passage: the wall is open, short strokes at both ends
          const t = 3 * u
          for (const e of [a, b]) g += ln([e[0] + n[0] * t, e[1] + n[1] * t], [e[0] - n[0] * t, e[1] - n[1] * t], 'jamb')
          return g + ln(a, b, 'hit') + '</g>'
        }
        const cr = (p, q) => (p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0])
        if (o.type === 'window') {
          // the pane as a thin frame lying in the wall
          const off = 2.2 * u, P = (p, k) => `${r3(p[0] + n[0] * k)} ${r3(p[1] + n[1] * k)}`
          g += `<path class="win" d="M${P(a, off)}L${P(b, off)}L${P(b, -off)}L${P(a, -off)}Z"/>`
          if (contact === 'open') {
            // sash opened into the room (about 45°) with a swing arc
            const S = L * 0.75, ang = Math.PI / 4
            const P = [a[0] + (d[0] * Math.cos(ang) + n[0] * Math.sin(ang)) * S, a[1] + (d[1] * Math.cos(ang) + n[1] * Math.sin(ang)) * S]
            const E = [a[0] + d[0] * S, a[1] + d[1] * S]
            g += ln(a, P, 'sash') + `<path class="swing" d="M${P[0]} ${P[1]}A${S} ${S} 0 0 ${cr(P, E) > 0 ? 1 : 0} ${E[0]} ${E[1]}"/>`
          }
        } else if (contact === 'closed') {
          // door closed: the leaf lies in the opening
          g += ln(a, b, 'leaf')
        } else {
          // open (the contact reports open) or without a contact: classic door symbol with a swing arc
          const P = [a[0] + n[0] * L, a[1] + n[1] * L]
          g += ln(a, P, 'leaf') + `<path class="swing" d="M${P[0]} ${P[1]}A${L} ${L} 0 0 ${cr(P, b) > 0 ? 1 : 0} ${b[0]} ${b[1]}"/>`
        }
        return g + ln(a, b, 'hit') + '</g>'
      }

      // The heat map of the floor shown (heatImage) with its picture as a data URL, made once per image – or null.
      function heatNow() {
        const image = heatImage({ floor: st.plan.floor, width: st.plan.width, height: st.plan.height, devices: st.devices, heatRange: st.heatRange })
        if (image && st.hm.key !== image.key) st.hm = { key: image.key, url: image.canvas.toDataURL() }
        return image && { url: st.hm.url, cold: image.cold }
      }

      /* Building shadow: the floor plan (rooms + walls) offset in SHADOW_STEPS steps along the shadow direction,
         painted over from back (light) to front (dark) – in a luminance mask, so that nothing adds up.
         That way the side edges stay sharp; only towards the back, away from the building, does the shadow fade out. */
      // Position of the sun for drawing to a tenth of a degree: otherwise the shadow would change by fractions of a pixel
      // every few seconds – and with it the whole image, which would then be repainted every time
      const steadySun = sun => ({ az: Math.round(sun.az * 10) / 10, el: Math.round(sun.el * 10) / 10 })
      // Cast shadow of the building by the position of the sun; at night a soft halo instead (nightShadowSVG).
      function shadowSVG(lay) {
        if (!st.plan.shadow || !lay.length && !st.plan.walls.length) return ''
        const sun = steadySun(sunNow())
        if (underground()) return nightShadowSVG(lay, { el: -6 })   // below the ground: no sun, only the soft halo
        if (sun.el < 1) return nightShadowSVG(lay, sun)
        const len = Math.min(SHADOW_MAX, SHADOW_H / Math.tan(sun.el * Math.PI / 180))
        const a = (st.plan.north + sun.az + 180) * Math.PI / 180, v = [Math.sin(a) * len, -Math.cos(a) * len]
        const pts = lay.flatMap(it => it.face.poly).concat(st.plan.walls.flatMap(w => w.pts))
        if (!pts.length) return ''
        const N = SHADOW_STEPS, sw = Math.max(0.12, len / N * 1.5), pad = len + sw + 0.5
        const x0 = Math.min(...pts.map(p => p[0])) - pad, y0 = Math.min(...pts.map(p => p[1])) - pad
        const x1 = Math.max(...pts.map(p => p[0])) + pad, y1 = Math.max(...pts.map(p => p[1])) + pad
        const d = ps => 'M' + ps.map(p => r3(p[0]) + ' ' + r3(p[1])).join('L')
        const body = lay.map(it => `<path d="${d(it.face.poly)}Z"/>`).join('')
          + st.plan.walls.filter(w => w.pts.length > 1).map(w => `<path d="${d(w.pts)}" fill="none"/>`).join('')
        let copies = ''
        for (let i = N; i >= 0; i--) {
          const t = i / N, g = Math.round(255 * Math.min(1, 1 - t + 0.5 / N)), c = `rgb(${g},${g},${g})`
          copies += `<use href="#${ns}shB" transform="translate(${r3(v[0] * t)} ${r3(v[1] * t)})" fill="${c}" stroke="${c}"/>`
        }
        const box = `x="${r3(x0)}" y="${r3(y0)}" width="${r3(x1 - x0)}" height="${r3(y1 - y0)}"`
        // weather effects (Pro): clouds make the shadow weaker and softer – without the feature it stays as before
        const fx = fxShown(), cloud = fx ? clamp(+fx.cloud || 0, 0, 1) : 0
        // economical devices (HO.perf): the shadow stays, only without blur
        const blur = cloud > 0.05 && !HO.perf.low ? `<filter id="${ns}shblur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${r3(0.05 + cloud * 0.45)}"/></filter>` : ''
        return `<defs><g id="${ns}shB" stroke-width="${r3(sw)}" stroke-linejoin="round" stroke-linecap="round">${body}</g>
          <mask id="${ns}shmask" maskUnits="userSpaceOnUse" ${box}>${copies}</mask>${blur}</defs>
          <g class="fp-shadow" opacity="${(SHADOW_DAY * Math.min(1, sun.el / 12) * (1 - 0.6 * cloud)).toFixed(2)}"${blur ? ` filter="url(#${ns}shblur)"` : ''}><rect ${box} mask="url(#${ns}shmask)"/></g>`
      }

      /* Night: no cast shadow (no sun), but a soft, even halo around the building – it still stands out
         from the ground, only more subtly. Fades in at dusk (sun 1° … −6°); clouds dampen it. */
      function nightShadowSVG(lay, sun) {
        const fx = fxShown(), cloud = fx ? clamp(+fx.cloud || 0, 0, 1) : 0
        const k = clamp((1 - sun.el) / 7, 0, 1) * (1 - 0.4 * cloud)
        const d = ps => 'M' + ps.map(p => r3(p[0]) + ' ' + r3(p[1])).join('L')
        const body = lay.map(it => `<path d="${d(it.face.poly)}Z"/>`).join('')
          + st.plan.walls.filter(w => w.pts.length > 1).map(w => `<path d="${d(w.pts)}" fill="none"/>`).join('')
        if (!body || k < 0.02) return ''
        // economical devices (HO.perf): the same halo from three stacked borders that get paler outwards instead of
        // a blur – an SVG filter over the whole building costs noticeable time there on every repaint
        if (HO.perf.low) {
          const ring = (width, alpha) => `<g stroke-width="${width}" opacity="${alpha}">${body}</g>`
          return `<g class="fp-shadow night" opacity="${(SHADOW_NIGHT * k).toFixed(2)}" fill="black" stroke="black"
            stroke-linejoin="round" stroke-linecap="round">${ring(1.5, 0.22)}${ring(1.0, 0.3)}${ring(0.5, 0.5)}</g>`
        }
        return `<defs><filter id="${ns}shblur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="0.4"/></filter></defs>
          <g class="fp-shadow night" opacity="${(SHADOW_NIGHT * k).toFixed(2)}" filter="url(#${ns}shblur)" fill="black" stroke="black"
            stroke-width="0.6" stroke-linejoin="round" stroke-linecap="round">${body}</g>`
      }

      /* Stairs. A staircase runs from its foot `a` to its head `b` and has a width. On its own floor it is the way up:
         its treads. On the floor above, the same place is the stairwell (stairwellSVG): a
         pit whose shade deepens towards the foot, with side walls and treads that narrow and fade – it reads as the
         way down. A tap on either changes the floor (viewTap).
         Stairs above each other (a stairwell of a house): if a staircase of the floor shown lies on the stairwell of
         the floor below, the two share the width – one half the flight up, the other half the way down (`span`), so
         both stay visible and both can be tapped. */
      // Geometry of a staircase: `point(t, k)` = point at t along the run (0 foot … 1 head) and k across (−1 … 1).
      // `span` = the part of the width that is drawn ([−1, 0] or [0, 1] for one half), without it the whole width.
      function stairShape(stair, span) {
        const L = dist(stair.a, stair.b) || 1, dir = [(stair.b[0] - stair.a[0]) / L, (stair.b[1] - stair.a[1]) / L]
        const half = (stair.width || STAIR_WIDTH) / 2, from = span ? span[0] : -1, to = span ? span[1] : 1
        const across = k => from + (k + 1) / 2 * (to - from)
        const at = (t, k) => [r3(stair.a[0] + dir[0] * L * t - dir[1] * half * across(k)), r3(stair.a[1] + dir[1] * L * t + dir[0] * half * across(k))]
        const line = pts => 'M' + pts.map(p => p.join(' ')).join('L')
        return { L, point: at, line, steps: Math.max(3, Math.round(L / 0.5)), outline: line([at(0, -1), at(1, -1), at(1, 1), at(0, 1)]) + 'Z' }
      }
      // A staircase of the floor shown: the way up.
      function stairSVG(stair, extra, span) {
        const shape = stairShape(stair, span), sel = !!stair.id && isSel('stair', stair.id)
        let treads = ''
        for (let i = 1; i < shape.steps; i++) treads += shape.line([shape.point(i / shape.steps, -1), shape.point(i / shape.steps, 1)])
        return `<g class="fp-stair ${sel ? 'sel' : ''} ${extra || ''}" data-kind="stair" data-id="${HO.esc(stair.id || '')}"><path class="hit" d="${shape.outline}"/><path class="body" d="${shape.outline}"/><path class="tread" d="${treads}"/></g>`
      }
      // A staircase of the floor below, seen from above: the stairwell. The head is level with this floor, the foot
      // lies deepest – there the shade is darkest, the treads are narrowest and palest.
      function stairwellSVG(stair, index, span) {
        const shape = stairShape(stair, span), narrow = 0.24
        let treads = ''
        for (let i = 1; i < shape.steps; i++) {
          const t = i / shape.steps, k = 1 - narrow * (1 - t)
          treads += `<path class="tread" opacity="${(0.35 + 0.55 * t).toFixed(2)}" d="${shape.line([shape.point(t, -k), shape.point(t, k)])}"/>`
        }
        const side = sign => `<path class="side" d="${shape.line([shape.point(1, sign), shape.point(0, sign), shape.point(0, sign * (1 - narrow))])}Z"/>`
        return `<defs><linearGradient id="${ns}well${index}" gradientUnits="userSpaceOnUse" x1="${stair.b[0]}" y1="${stair.b[1]}" x2="${stair.a[0]}" y2="${stair.a[1]}">
            <stop offset="0" stop-color="black" stop-opacity="0"/><stop offset=".45" stop-color="black" stop-opacity=".35"/><stop offset="1" stop-color="black" stop-opacity=".92"/></linearGradient></defs>
          <g class="fp-stair well" data-kind="stairwell" data-id="${HO.esc(stair.id)}"><path class="hit" d="${shape.outline}"/><path class="pit" d="${shape.outline}"/>${side(-1)}${side(1)}${treads}
            <path class="shade" d="${shape.outline}" fill="url(#${ns}well${index})"/><path class="rim" d="${shape.outline}"/></g>`
      }
      // Run of a staircase as a unit vector, and whether a point lies on the staircase.
      const stairDir = stair => { const L = dist(stair.a, stair.b) || 1; return [(stair.b[0] - stair.a[0]) / L, (stair.b[1] - stair.a[1]) / L] }
      function onStair(stair, q) {
        const dir = stairDir(stair), v = [q[0] - stair.a[0], q[1] - stair.a[1]], along = v[0] * dir[0] + v[1] * dir[1]
        return along >= 0 && along <= dist(stair.a, stair.b) && Math.abs(v[1] * dir[0] - v[0] * dir[1]) <= (stair.width || STAIR_WIDTH) / 2
      }
      // Do two staircases lie above each other – running along the same line, the middle of one on the other?
      function stacked(one, other) {
        const d1 = stairDir(one), d2 = stairDir(other)
        return Math.abs(d1[0] * d2[0] + d1[1] * d2[1]) > 0.7 && (onStair(one, midOf(other.a, other.b)) || onStair(other, midOf(one.a, one.b)))
      }
      // All stairs to draw: the stairwells of the floor below, then the stairs of the floor shown. A staircase above a
      // stairwell takes the half on its left, the stairwell the other half – whichever way the two run.
      function stairsSVG() {
        const below = floorAtLevel(st.plan.floor.level - 1), wells = below ? below.stairs : [], own = st.plan.stairs
        return wells.map((well, i) => {
          const above = own.find(stair => stacked(stair, well)), d1 = above && stairDir(above), d2 = stairDir(well)
          return stairwellSVG(well, i, !above ? null : d1[0] * d2[0] + d1[1] * d2[1] > 0 ? [-1, 0] : [0, 1])
        }).join('') + own.map(stair => stairSVG(stair, '', wells.some(well => stacked(stair, well)) ? [0, 1] : null)).join('')
      }

      /* Balconies and terraces of the floor shown: a floor of planks (a pattern of fine lines with staggered joints,
         running along the longest edge), of square tiles or plain (`surface`), inside a thin railing line. They lie below the rooms and are cut out where a
         room is – a deck is always outside. */
      function decksSVG(lay) {
        const decks = st.plan.decks, { width: W, height: H } = st.plan
        if (!decks.length) return ''
        let defs = '', body = ''
        decks.forEach((d, i) => {
          let longest = 0, turn = 0
          for (let k = 0; k < d.pts.length - 1; k++) {
            const a = d.pts[k], b = d.pts[k + 1], L = dist(a, b)
            if (L > longest) { longest = L; turn = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI }
          }
          const path = pathOf(d) + 'Z', sel = isSel('deck', d.id)
          // the floor: planks of wood (long boards with staggered joints), square tiles, or plain without a pattern
          const lines = d.surface === 'plain' ? '' : d.surface === 'tiles' ? ['1', '1', 'M0 0H1M0 0V1'] : ['7', '1', 'M0 0H7M0 .5H7M2 0V.5M5.5 .5V1']
          if (lines) defs += `<pattern id="${ns}plank${i}" width="${lines[0]}" height="${lines[1]}" patternUnits="userSpaceOnUse" patternTransform="rotate(${r3(turn)})"><path class="fp-plank" d="${lines[2]}"/></pattern>`
          body += `<g class="fp-deckfloor${sel ? ' sel' : ''}"><path class="floor" d="${path}"/>${lines ? `<path class="planks" d="${path}" fill="url(#${ns}plank${i})"/>` : ''}<path class="rail" d="${path}"/></g>`
        })
        // economical devices (HO.perf) save the mask: there a deck drawn across a room shows through its floor
        const cut = lay.length > 0 && !HO.perf.low
        if (cut) {
          defs += `<mask id="${ns}deckcut" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect x="0" y="0" width="${W}" height="${H}" fill="white"/>${
            lay.map(it => `<path d="M${it.face.poly.map(p => p.join(' ')).join('L')}Z" fill="black"/>`).join('')}</mask>`
        }
        return `<defs>${defs}</defs><g class="fp-decks"${cut ? ` mask="url(#${ns}deckcut)"` : ''}>${body}</g>`
      }
      // The decks as hit areas for the editor (front layer, below the rooms).
      const deckHitsSVG = () => st.plan.decks.map(d => `<g class="fp-deck" data-kind="deck" data-id="${HO.esc(d.id)}"><path class="body" d="${pathOf(d)}Z"/></g>`).join('')
      // Editor: walls and decks of the neighbouring floor shine through faintly for orientation (can be switched off).
      function underlaySVG() {
        const floor = st.editing && ghostOn ? neighbour() : null
        if (!floor || (!floor.walls.length && !floor.decks.length)) return ''
        return `<g class="fp-under">${floor.decks.map(d => `<path class="deck" d="${pathOf(d)}Z"/>`).join('')}${floor.walls.map(w => `<path d="${pathOf(w)}"/>`).join('')}</g>`
      }

      // Draw the whole floor plan: shadows, decks, rooms, heat map, walls, openings, devices, groups and – in the editor –
      // the neighbouring floor, draft and handles. The SVG is only rebuilt if the result changes.
      function renderSVG(inGesture) {
        // in the middle of a gesture the image stands still (only moved): new data is remembered and drawn afterwards
        if (live && !inGesture) { live.dirty = true; return }
        size()
        const u = 1 / st.ppu, { width: W, height: H } = st.plan
        const rb = roomById(), db = devById(), lay = layout()
        // stroke widths (CSS) scale along: slimmer on the phone, full width from about 30 px per cell
        wrap.style.setProperty('--fp-k', clamp(st.ppu / 30, 0.55, 1).toFixed(3))
        const heat = heatOn() ? heatNow() : null, dr = st.draft
        const walls = wallPaths(dr && dr.kind === 'open' ? [{ type: dr.type, a: dr.a, b: dr.b }] : null)
        // ---- the base layer: `b`; the front layer: `s`
        let b = shadowSVG(lay) + underlaySVG() + decksSVG(lay)
        for (const it of lay) b += floorSVG(it, rb, !!heat)
        if (heat) {
          // open windows: cold air displaces the heat – pulsing radial mask on the heat map (no colour of its own,
          // only the room shows through there)
          const cold = heat.cold.map(c => `<circle cx="${c.x}" cy="${c.y}" r="${c.r}" fill="url(#${ns}cold)">${REDUCED ? ''
            : `<animate attributeName="r" values="${r3(c.r * 0.7)};${r3(c.r * 1.15)};${r3(c.r * 0.7)}" dur="3.2s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"/>`}</circle>`)
          if (cold.length) {
            b += `<defs><radialGradient id="${ns}cold"><stop offset="0" stop-color="black"/><stop offset=".45" stop-color="black" stop-opacity=".85"/>
                <stop offset="1" stop-color="black" stop-opacity="0"/></radialGradient>
              <mask id="${ns}heatmask" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect x="0" y="0" width="${W}" height="${H}" fill="white"/>${cold.join('')}</mask></defs>`
          }
          b += `<image class="fp-heat" href="${heat.url}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none"${cold.length ? ` mask="url(#${ns}heatmask)"` : ''}/>`
        }
        b += wallGlowSVG(lay) + tracesSVG()
        if (st.editing) b += `<defs><pattern id="${ns}dots" width="1" height="1" patternUnits="userSpaceOnUse"><circle class="fp-grid-dot" cx="0" cy="0" r="${1.3 * u}"/></pattern></defs><rect x="0" y="0" width="${W}" height="${H}" fill="url(#${ns}dots)"/>`
        // the sheet of the plan is not drawn (the plan lies on the ground of its frame) – it stays as the measure of the
        // area for whoever asks where the plan lies
        let s = cam ? `<rect class="fp-plane" x="0" y="0" width="${W}" height="${H}"/>` : ''
        s += deckHitsSVG()
        for (const it of lay) s += roomSVG(it)
        s += stairsSVG()
        for (const { w, d } of walls) {
          s += `<g class="fp-wall ${isSel('wall', w.id) ? 'sel' : ''}" data-kind="wall" data-id="${HO.esc(w.id)}"><path class="wall" d="${d}"/><path class="hit" d="${pathOf(w)}"/></g>`
        }
        for (const o of st.plan.openings) s += openingSVG(o, u, db)
        const labels = [], blocks = []   // the names and what they must not cover (fitNames)
        if (st.editing) {   // Ansicht: Raum steht oben links (renderTitle)
          for (const it of lay) {
            s += roomTextSVG(it, rb, u)
            const fs = clamp(st.ppu * 0.42, 8.5, 11.5) * u, wide = Math.min(textWidth(roomLabel(it.room) || '') * fs, chord(it.face.poly, it.face.label, it.face.holes))
            if (wide) blocks.push({ key: 'room', x: it.face.label[0], y: it.face.label[1] + fs * 0.3, hw: wide / 2, hh: fs * 1.1 })
          }
        }
        const R = nodePx(st.ppu) * u, nfs = clamp(st.ppu * 0.3, 7.5, 11) * u, mark = R * MARK
        // Note the node of a device, group or load and its name for fitNames: hw, hh = half its size, `mark` = it carries a
        // mark (fault, no contact, battery), `active` = it is on, open or plays.
        const note = (kind, id, x, y, hw, hh, name, mark, active, below) => {
          const key = kind + ':' + id, chosen = !!st.sel && st.sel.type === kind && st.sel.id === id
          blocks.push({ key, x, y, hw, hh })
          if (name && st.plan.show_names) {
            labels.push({ key, x, y: y + (below || hh) + nfs * 0.85, hw: textWidth(name) * nfs / 2, hh: nfs * 0.55, at: [x, y],
              rank: chosen ? 0 : mark ? 1 : active ? 2 : 3, fixed: chosen ? 0 : mark ? 1 : 2 })
          }
        }
        const nameSVG = (name, below) => st.plan.show_names ? `<text class="fp-device-name" x="0" y="${r3(below + nfs * 1.15)}" font-size="${nfs}" stroke-width="${nfs * 0.28}" text-anchor="middle">${HO.esc(name)}</text>` : ''
        st.dockPos = dockLayout(db, R, u)
        const mg = st.drag && st.drag.merge, css = c => `rgb(${c.map(Math.round).join(',')})`
        const glows = {}
        let defs = ''
        // soft halo of the bulbs: one gradient per colour
        const glowOf = c => {
          const key = css(c)
          if (!glows[key]) {
            glows[key] = `${ns}glow${Object.keys(glows).length}`
            defs += `<radialGradient id="${glows[key]}"><stop offset="0" stop-color="${key}" stop-opacity=".85"/><stop offset=".45" stop-color="${key}" stop-opacity=".3"/><stop offset="1" stop-color="${key}" stop-opacity="0"/></radialGradient>`
          }
          return `url(#${glows[key]})`
        }
        /* The light in a fixture: a small bulb per outlet in the colour it shines (`cols`, several in turn) with a soft
           halo, an empty one while it is off; a light bar shines along its line, its colours laid out as the strip does. */
        const bulbsSVG = (box, cols, gmode) => {
          const out = outletsOf(box).map((l, i) => {
            if (!l.slot) {
              const r = r3(Math.min(l.r * 0.85, R * 0.42 / box.m)), at = `cx="${r3(l.x)}" cy="${r3(l.y)}"`, c = cols[i % (cols.length || 1)]
              return c ? `<circle class="halo" ${at} r="${r3(r * 3.2)}" fill="${glowOf(c)}"/><circle class="bulb" ${at} r="${r}" fill="${css(c)}"/>` : `<circle class="bulb" ${at} r="${r}"/>`
            }
            const d = `M${r3(l.a[0])} ${r3(l.a[1])}L${r3(l.b[0])} ${r3(l.b[1])}`, w = r3(Math.max(Math.min(l.r * 1.5, R * 0.8 / box.m), 2 * u / box.m))   // (never thinner than 2 pixels)
            if (!cols.length) return `<path class="bulb line" d="${d}"/>`
            let paint = css(cols[0])
            if (cols.length > 1) {
              const list = gmode === 'interpolated_palette_mirrored' ? cols.concat(cols.slice(0, -1).reverse()) : cols, id = `${ns}bar${defs.length}`
              const hard = gmode === 'random_pixelated' || gmode === 'segmented_palette'
              defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${r3(l.a[0])}" y1="${r3(l.a[1])}" x2="${r3(l.b[0])}" y2="${r3(l.b[1])}">${list.map((c, k) => hard
                ? `<stop offset="${r3(k / list.length)}" stop-color="${css(c)}"/><stop offset="${r3((k + 1) / list.length)}" stop-color="${css(c)}"/>`
                : `<stop offset="${r3(k / (list.length - 1))}" stop-color="${css(c)}"/>`).join('')}</linearGradient>`
              paint = `url(#${id})`
            }
            return `<path class="halo" d="${d}" stroke="${paint}" stroke-width="${r3(w * 2.6)}"/><path class="bulb" d="${d}" stroke="${paint}" stroke-width="${w}"/>`
          })
          return out.join('')
        }
        // The drawing of a plan symbol; `cols` = the colours it shines in ([] = a lamp that is off, null = no light), `id` =
        // whose it is (it decides how a plant looks, here as in "Spatial").
        const symbolSVG = (box, id, cols, gmode) => {
          const hx = Math.max(box.hw, R), hy = Math.max(box.hh, R), at = `transform="rotate(${box.rot}) scale(${box.m.toFixed(5)}) translate(-24 -24)"`
          return `<rect class="hit" x="${r3(-hx)}" y="${r3(-hy)}" width="${r3(2 * hx)}" height="${r3(2 * hy)}" rx="${r3(R * 0.3)}"/>
            <g class="fp-sym${cols && !box.sym.glow ? ' lamp' : ''}${box.sym.lamp === 'bar' ? ' bar' : ''}" ${at}>${HO.planSymbolShape(box.key, box.ax, box.ay, HO.planSymbolVariant(box.key, id)).svg}</g>${cols ? `<g class="fp-bulbs" ${at}>${bulbsSVG(box, cols, gmode)}</g>` : ''}`
        }
        // The node of a device or load without a plan symbol: a dark disc with its glyph; the bulb of a lamp fills with
        // the colour it shines in.
        const glyphSVG = (icon, size, attr) => `<g class="glyph" transform="translate(${r3(-size / 2)} ${r3(-size / 2)}) scale(${(size / 24).toFixed(5)})"${attr || ''}>${HO.iconPaths[icon] || HO.iconPaths.device}</g>`
        const litStyle = cols => cols && cols.length ? ` style="--lamp:${css(cols[0])}"` : ''
        const nodeSVG = (icon, cols) => `<circle class="hit" r="${r3(R * 1.35)}"/><circle class="bg" r="${r3(R)}"/>${cols && cols.length ? `<circle class="halo" r="${r3(R * 0.94)}" fill="${glowOf(cols[0])}"/>` : ''}${glyphSVG(icon, R * 1.22)}`
        // A hub from above: ComfyOS = a square with an inner square, every other one = a ring with its core; the hubs of a
        // group are one such shape with a second ring.
        const hubSVG = (core, stack) => core ? `<circle class="hit" r="${r3(R * 1.35)}"/><rect class="bg" x="${r3(-R * 0.9)}" y="${r3(-R * 0.9)}" width="${r3(R * 1.8)}" height="${r3(R * 1.8)}" rx="${r3(R * 0.12)}"/><rect class="core" x="${r3(-R * 0.42)}" y="${r3(-R * 0.42)}" width="${r3(R * 0.84)}" height="${r3(R * 0.84)}" rx="${r3(R * 0.06)}"/>`
          : `<circle class="hit" r="${r3(R * 1.35)}"/>${stack ? `<circle class="bg" r="${r3(R * 1.3)}"/>` : ''}<circle class="bg" r="${r3(R)}"/><circle class="core" r="${r3(R * 0.38)}"/>`
        // Where the marks of a symbol sit: the corner of its box, closer in at a round one.
        const cornerOf = box => box.sym.round ? [box.hw * 0.71, box.hh * 0.71] : [box.hw, box.hh]
        const more = n => n > 9 ? '9+' : n
        // What stands on what: furniture lowest, on it what is `portable` (an aquarium, a table lamp), nodes and docked dots
        // on top – whatever the order in the plan; the topmost is also the one that is tapped.
        const tiers = ['', '', '']
        const put = (box, svg) => { tiers[!box ? 2 : box.sym.portable ? 1 : 0] += svg }
        // loads: like a device – a node with the glyph of their kind or a plan symbol –, but without marks; the status dot
        // only when they hang on a device and are no lamp. One that carries a board of the pinboard counts what is new
        // there.
        for (const l of st.plan.loads) {
          const carrier = carrierOf(l, db), box = symbolBox(l, u), board = boardOf(l), kind = LOAD_KINDS[l.kind] || LOAD_KINDS.lamp
          const news = board && !st.editing ? HO.memos.unread(board.id) : 0
          const glow = isTank(l), on = (kind.light || glow) && loadOn(l, db), cols = on ? [HO.floorplan.loadLight(l).rgb] : kind.light && !glow ? [] : null
          const cls = `fp-dev fp-load ${loadClass(l, db)} ${isSel('load', l.id) ? 'sel' : ''}`
          const at = `data-kind="load" data-id="${HO.esc(l.id)}" transform="translate(${l.x} ${l.y})"`
          note('load', l.id, l.x, l.y, box ? box.hw : R, box ? box.hh : R, l.name, news, loadOn(l, db))
          if (box && !carrier) blocks.pop()   // plain furniture is a drawing on the floor: a name may lie on it
          if (box) {
            const [cx, cy] = cornerOf(box), dot = carrier && (!cols || glow), nx = dot ? -cx : cx   // the count leaves the corner of the status dot to it
            put(box, `<g class="${cls} symbol" ${at}>${symbolSVG(box, l.id, cols)}
              ${dot ? `<circle class="fp-dot" cx="${r3(cx)}" cy="${r3(-cy)}" r="${r3(R * DOT)}"/>` : ''}${news ? markSVG('count', nx, -cy, R * COUNT_MARK, more(news)) : ''}${l.name ? nameSVG(l.name, box.hh) : ''}</g>`)
          } else {
            put(null, `<g class="${cls}${cols ? ' lamp' : ''}" ${at}${litStyle(cols)}>${nodeSVG(loadIcon(l), cols)}
              ${news ? markSVG('count', R * 0.8, -R * 0.8, R * COUNT_MARK, more(news)) : ''}${l.name ? nameSVG(l.name, R) : ''}</g>`)
          }
        }
        // devices: a docked one is a dot at its element, a plan symbol stands free with a status dot (a lamp shows its
        // light instead), a hub has its own shape, all others are a node – one size for all
        for (const [id, stored] of Object.entries(st.plan.devices)) {
          const d = db[id]
          if (!d) continue
          const sel = isSel('dev', id) ? 'sel' : '', merge = mg && mg.type === 'dev' && mg.id === id ? 'merge' : ''
          const dp = dockedTo(id) && st.dockPos.get(id), box = !dp && symbolBox(stored, u)
          const glow = !!box && isTank(stored), cols = glow ? tankColors(stored, [d]) : d.kind === 'light' ? HO.lightColors(d) : null, gmode = d.light && d.light.gmode
          const at = `data-kind="dev" data-id="${HO.esc(id)}" transform="translate(${stored.x} ${stored.y})"`
          if (dp) blocks.push({ key: 'dev:' + id, x: dp.p[0], y: dp.p[1], hw: dp.r, hh: dp.r })
          else note('dev', id, stored.x, stored.y, box ? box.hw : R, box ? box.hh : R, d.name, markedRow(d), d.on === true || d.open === true || soundOf(d, db).plays)
          if (dp) {
            // docked = small dot at the element itself (radiator: on the body, window/door: outside) – in the
            // view and in the editor. In the editor the grab area is larger: dragging the dot away detaches the device.
            const iss = d.alarm || (d.errors && d.errors.length) ? 'ind-bad' : HO.lowBattery(d) || noticed(d) ? 'ind-warn' : ''
            put(null, `<g class="fp-dev ${HO.devClass(d)} ${sel} docked dock-ind ${iss}" data-kind="dev" data-id="${HO.esc(id)}" transform="translate(${dp.p[0]} ${dp.p[1]})">
            <circle class="hit" r="${dp.hit || dp.r * (st.editing ? 3.4 : 2.2)}"/><circle class="bg" r="${dp.r}"/></g>`)
          } else if (box) {
            const [cx, cy] = cornerOf(box)
            put(box, `<g class="fp-dev symbol ${HO.devClass(d)} ${sel} ${merge}" ${at}>${symbolSVG(box, id, cols, gmode)}
            ${cols && !glow ? '' : `<circle class="fp-dot" cx="${r3(cx)}" cy="${r3(-cy)}" r="${r3(R * DOT)}"/>`}
            ${deviceMarks(d, cx, cy, mark, !cols || glow)}${nameSVG(d.name, box.hh)}</g>`)
          } else {
            put(null, `<g class="fp-dev ${HO.devClass(d)} ${d.hub ? 'hub' : ''}${cols ? 'lamp' : ''} ${sel} ${merge}" ${at}${litStyle(cols)}>${d.hub ? hubSVG(d.core) : nodeSVG(d.kind, cols)}
            ${deviceMarks(d, R * 0.78, R * 0.78, mark, false)}${nameSVG(d.name, R)}</g>`)
          }
        }
        s += tiers.join('')
        // groups: one symbol for several devices – the plan symbol chosen for them (its outlets shine in the colours of the
        // members in turn) with their number beside it, or a diamond with the number or with the glyph of a device kind
        for (const g of st.plan.groups) {
          const ms = g.members.map(id => db[id]).filter(Boolean)
          if (!ms.length) continue
          const n = ms.length, box = symbolBox(g, u), kindIcon = !box && g.icon && HO.iconPaths[g.icon] ? g.icon : '', hubs = !box && !kindIcon && ms.every(d => d.hub)
          const glow = !!box && isTank(g), colours = list => [].concat.apply([], list.map(d => HO.lightColors(d))), ways = glow ? null : waysOf(g, box, ms), top = ways ? colours(ways.up) : []
          const cols = glow ? tankColors(g, ms) : top.length ? top : ms.some(d => d.kind === 'light') ? colours(ms) : null
          const hasErr = ms.some(d => d.alarm || (d.errors && d.errors.length)), hasOffline = ms.some(d => !d.online), low = ms.some(HO.lowBattery)
          const r0 = R * GROUP_SCALE, edge = r0 * 0.74, [cx, cy] = box ? cornerOf(box) : [edge, edge]
          const countX = box ? cx : hubs ? r0 : r0 * 0.86, countY = box ? -cy : hubs ? -r0 * 0.8 : -r0 * 0.7
          const count = markSVG('count', countX, countY, R * COUNT_MARK, n)
          blocks.push({ key: 'group:' + g.id, x: g.x + countX, y: g.y + countY, hw: R * COUNT_MARK, hh: R * COUNT_MARK })
          const reach = box ? box.hh : r0 * (hubs ? 1 : 1.2)
          note('group', g.id, g.x, g.y, box ? box.hw : r0, box ? box.hh : r0, g.name || 'Gruppe', hasErr || hasOffline || low, ms.some(d => d.on === true || d.open === true), reach)
          let body
          if (box) body = symbolSVG(box, g.id, cols) + count
          else if (hubs) body = hubSVG(false, true) + count
          else {
            const e = r0 * 0.86   // half an edge of the diamond before its turn
            body = `<circle class="hit" r="${r3(r0 * 1.2)}"/><rect class="bg" x="${r3(-e)}" y="${r3(-e)}" width="${r3(2 * e)}" height="${r3(2 * e)}" rx="${r3(e * 0.16)}" transform="rotate(45)"/>
              ${cols && cols.length ? `<circle class="halo" r="${r3(r0 * 0.86)}" fill="${glowOf(cols[0])}"/>` : ''}${kindIcon ? glyphSVG(kindIcon, r0 * 1.02) + count
              : `<g class="fp-badge count in"><text y="${r3(R * 0.38)}" font-size="${r3(R * 1.08)}" text-anchor="middle">${n}</text></g>`}`
          }
          s += `<g class="fp-dev fp-group ${box ? 'symbol' : ''} ${cols && !glow ? 'lamp' : ''} ${hubs ? 'hub' : ''} ${groupClass(ms)} ${isSel('group', g.id) ? 'sel' : ''} ${mg && mg.type === 'group' && mg.id === g.id ? 'merge' : ''}" data-kind="group" data-id="${HO.esc(g.id)}" transform="translate(${g.x} ${g.y})"${litStyle(cols)}>
            ${body}
            ${hasErr ? markSVG('error', cx, cy, mark) : ''}${hasOffline ? markSVG('offline', hasErr ? -cx : cx, cy, mark) : ''}${!hasErr && !hasOffline && low ? markSVG('battery', cx, cy, mark) : ''}
            ${nameSVG(g.name || 'Gruppe', reach)}
          </g>`
        }
        if (defs) s = `<defs>${defs}</defs>` + s
        // the draft
        if (dr && dr.kind === 'wall' && dr.pts.length) {
          const pts = dr.cur ? [...dr.pts, dr.cur] : dr.pts
          s += `<polyline class="fp-draft" points="${pts.map(p => p.join(',')).join(' ')}"/>`
          dr.pts.forEach((p, i) => {
            const close = i === 0 && dr.pts.length >= 3
            s += `<circle class="fp-draft-pt ${close ? 'close' : ''}" cx="${p[0]}" cy="${p[1]}" r="${(close ? 9 : 4) * u}"/>`
          })
        } else if (dr && dr.kind === 'rect') {
          s += `<rect class="fp-draft" x="${Math.min(dr.a[0], dr.b[0])}" y="${Math.min(dr.a[1], dr.b[1])}" width="${Math.abs(dr.b[0] - dr.a[0])}" height="${Math.abs(dr.b[1] - dr.a[1])}"/>`
        } else if (dr && dr.kind === 'stair') {
          if (dist(dr.a, dr.b) > 0.2) s += stairSVG({ a: dr.a, b: dr.b, width: STAIR_WIDTH }, 'draft')
        } else if (dr && dr.kind === 'open') {
          s += openingSVG({ type: dr.type, a: dr.a, b: dr.b, side: dr.side || 1 }, u, db, 'draft')
        }
        // Griffe der Auswahl
        const it = st.editing && selItem()
        if (it && (st.sel.type === 'wall' || st.sel.type === 'deck')) {
          for (let i = 0; i < it.pts.length - 1; i++) {
            const [a, b, c] = edgeOf(it, i), m = midOf(a, b, c)
            s += `<circle class="fp-mid ${c ? 'bent' : ''}" data-kind="mid" data-i="${i}" cx="${m[0]}" cy="${m[1]}" r="${6 * u}"/>`
          }
          // a deck is closed: its last point is its first one and gets no handle of its own
          const corners = st.sel.type === 'deck' ? it.pts.slice(0, -1) : it.pts
          corners.forEach((p, i) => { s += `<circle class="fp-handle" data-kind="vtx" data-i="${i}" cx="${p[0]}" cy="${p[1]}" r="${8 * u}"/>` })
        } else if (it && st.sel.type === 'stair') {
          for (const e of ['a', 'b']) s += `<circle class="fp-handle" data-kind="send" data-end="${e}" cx="${it[e][0]}" cy="${it[e][1]}" r="${8 * u}"/>`
        } else if (it && st.sel.type === 'open') {
          for (const e of ['a', 'b']) s += `<circle class="fp-handle" data-kind="oend" data-end="${e}" cx="${it[e][0]}" cy="${it[e][1]}" r="${8 * u}"/>`
        }
        // selected plan symbol: a frame turned with the symbol – the corner changes its size (the proportion stays), the
        // middle of the right side its width, the middle of the bottom side its height (since 0.28: free scaling); the
        // knob above the top side turns it (since 0.29, `symrot`: free, snaps to steps of 45°, Shift = steps of 15°)
        const framed = st.editing && symEntry()          // a free device or – since 0.29 – a load
        if (framed && (st.sel.type !== 'dev' || db[st.sel.id])) {
          const e = framed, box = symbolBox(e, u)
          if (box) {
            const pad = 5 * u, hs = (COARSE ? 18 : 10) * u, x1 = box.lw + pad, y1 = box.lh + pad, arm = (COARSE ? 30 : 22) * u
            const grip = (c, x, y, round) => `<rect class="fp-mhandle ${c === 'se' ? 'corner' : 'side ' + c}" data-kind="symscale" data-c="${c}" x="${r3(x - hs / 2)}" y="${r3(y - hs / 2)}" width="${hs}" height="${hs}" rx="${round ? hs / 2 : 3 * u}"/>`
            s += `<g transform="translate(${e.x} ${e.y}) rotate(${box.rot})"><rect class="fp-mbox" x="${r3(-x1)}" y="${r3(-y1)}" width="${r3(2 * x1)}" height="${r3(2 * y1)}" rx="${4 * u}"/>
              <path class="fp-rotarm" d="M0 ${r3(-y1)}V${r3(-y1 - arm)}"/>
              <circle class="fp-mhandle rot" data-kind="symrot" cx="0" cy="${r3(-y1 - arm)}" r="${r3(hs * 0.62)}"><title>Drehen</title></circle>
              ${grip('e', x1, 0, true)}${grip('s', 0, y1, true)}${grip('se', x1, y1, false)}</g>`
          }
        }
        // Mehrfachauswahl: Rahmen mit Griffen (Ecken + Seitenmitten)
        const md = st.drag && (st.drag.mode === 'mmove' || st.drag.mode === 'mscale') ? st.drag : null
        st.mbox = st.editing && st.msel.length ? mselBox(md ? md.T : mselTargets()) : null
        if (st.mbox) {
          const b = st.mbox, pad = 6 * u, x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.w + pad, y1 = b.y + b.h + pad
          const hs = (COARSE ? 18 : 10) * u
          s += `<rect class="fp-mbox" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="${4 * u}"/>`
          const hp = { nw: [x0, y0], n: [(x0 + x1) / 2, y0], ne: [x1, y0], e: [x1, (y0 + y1) / 2], se: [x1, y1], s: [(x0 + x1) / 2, y1], sw: [x0, y1], w: [x0, (y0 + y1) / 2] }
          for (const [c, q] of Object.entries(hp)) {
            s += `<rect class="fp-mhandle ${c.length === 2 ? 'corner' : ''}" data-kind="mscale" data-c="${c}" x="${q[0] - hs / 2}" y="${q[1] - hs / 2}" width="${hs}" height="${hs}" rx="${c.length === 2 ? 3 * u : hs / 2}"/>`
          }
        }
        if (st.drag && st.drag.mode === 'marquee' && st.drag.moved) {
          const a = st.drag.start, c = st.drag.cur
          s += `<rect class="fp-marquee" x="${Math.min(a[0], c[0])}" y="${Math.min(a[1], c[1])}" width="${Math.abs(c[0] - a[0])}" height="${Math.abs(c[1] - a[1])}"/>`
        }
        // Only rebuild if the image really changes. The home page reports fresh device data every few
        // seconds; mostly everything is as before afterwards – and a rebuild would mean: repaint everything (with shadows and
        // blurs) and start every running animation over.
        if (b !== st.drawnBase) {
          base.innerHTML = b
          st.drawnBase = b
          pulse.sync()
        }
        if (s !== st.drawn) {
          svg.innerHTML = s
          st.drawn = s
        }
        markRooms()
        fitNames(labels, blocks)
        pills.legend(heatOn(), st.heatRange)
        renderTitle()
        renderFloorNav()
        renderEffectsBtn()
        syncFx()
      }
      // Buttons in the frame to change the floor (opts.floorNav: floor plan widget) – only with several floors, never in
      // the editor.
      const navShown = () => !!opts.floorNav && !st.editing && levels().length > 1
      // Write them for the floor shown.
      function renderFloorNav() {
        const f = st.plan.floor
        pills.nav(navShown() ? { label: floorLabel(f), short: floorShort(f), up: floorAtLevel(f.level + 1), down: floorAtLevel(f.level - 1) } : null)
      }

      /* ---------- Weather effects (Pro floorplan_weather, weather_fx.js): only in the view, only with weather and rooms */
      const fxAllowed = () => !!HO.weatherFx && HO.can('floorplan_weather') && st.plan.weather !== false && st.plan.fx !== false
      // Position of the sun – one place for shadows and weather effects; `moon` = position and phase of the moon (az, el,
      // phase) or null. Preview (owner/development): force day or night – the night of the preview has a bright moon.
      // "Effekte testen" brings its own sky (st.test); skyNow is shared with the view "Spatial".
      function sunNow() { return st.test ? st.test.sky : skyNow(HO.state.overview && HO.state.overview.geo) }
      // The weather this drawing shows: the test scene of the effect lab (st.test: {weather, level, sky, sound, shutters},
      // whatever the switches of the plan say), none in the editor, else the weather of the view.
      function fxShown() {
        if (st.test) return HO.weatherFx.preset(st.test.weather, st.test.sky.el > 0)
        return st.editing ? null : fxNow()
      }
      // How far the roller shutters at a window are closed (0…100), null = none there; a test scene may set all of them.
      function shutOf(o, db) {
        if (st.test && st.test.shutters != null) return st.test.shutters
        const at = dockedDevices(o, db).filter(d => d.kind === 'cover' && d.online && d.position != null).map(d => +d.position || 0)
        return at.length ? Math.max.apply(null, at) : null
      }
      // Weather for the effects: the real weather of the home page or a chosen preview; null if effects are not
      // allowed or switched off.
      function fxNow() {
        if (!fxAllowed()) return null
        const pv = HO.state.fxPreview, tm = HO.state.fxTime
        if (pv) return HO.weatherFx.preset(pv, tm ? tm === 'day' : (st.wx ? st.wx.is_day !== false : sunNow().el > 0))
        return st.wx && tm ? Object.assign({}, st.wx, { is_day: tm === 'day' }) : st.wx
      }
      // The colours of an entry that glows (isTank) while one of its devices `rows` is on: those of its lamps, else its
      // own; null = dark.
      function tankColors(entry, rows) {
        const on = rows.filter(d => d && d.online && d.on === true)
        const own = [].concat.apply([], on.filter(d => d.kind === 'light').map(d => HO.lightColors(d)))
        return !on.length ? null : own.length ? own : [HO.floorplan.loadLight(entry).rgb]
      }
      /* What the effects show inside the rooms (plan units): `windows` = the windows in an outer wall – a, b, n = unit vector
         into the room, room = index of the room area (as in fxMask().polys), open = share of light a docked roller shutter
         lets through (none below the ground); `speakers` = every placed device or group that plays right now (soundOf) – x, y,
         r = radius of its symbol, room, level = volume 0…1; `lamps` = every placed light that is on, or a group with such
         members – x, y, room, shape = where it shines from (lampShape), colours = what it shines right now (HO.lightColors:
         white tone, colour or the points of a gradient), level = brightness 0…1, effect = running light effect or null,
         segs = pixels a running effect plays over. How the light falls is cast by the effects against `cast` (castNow):
         walls throw shadows, open doors and windows let it through.
         Loads take part like devices while the device they hang on is on: a light as a lamp (id `load:<id>`, its white tone
         or colour and brightness, the effect of its kind), a radio or TV as a speaker.
         light = false: no window light (Basic, weather effects switched off); the button "Effekte" (st.effects) switches
         lamps and speakers. */
      function indoorNow(light) {
        const fs = faces(), db = devById(), u = 1 / st.ppu, R = nodePx(st.ppu) * u
        const roomOf = p => fs.findIndex(f => inside(f.poly, p))
        const windows = [], speakers = [], lamps = [], lit = light && !underground(), own = st.effects || !!st.test
        for (const o of lit ? st.plan.openings : []) {
          const side = o.type === 'window' ? roomSideOf(o) : null, L = dist(o.a, o.b)
          if (!side || L < 0.2) continue
          const n = [-(o.b[1] - o.a[1]) / L * side, (o.b[0] - o.a[0]) / L * side], m = midOf(o.a, o.b)
          const room = roomOf([m[0] + n[0] * 0.4, m[1] + n[1] * 0.4])
          if (room < 0) continue
          windows.push({ a: o.a, b: o.b, n, room, open: clamp(1 - (shutOf(o, db) || 0) / 100, 0, 1) })
        }
        // lamps: what they shine right now – a Home Base lamp without a light model counts as warm white, full brightness
        const shine = d => d && d.kind === 'light' && d.on && d.online ? HO.lightColors(d) : []
        const level = d => clamp(0.3 + 0.7 * (d.brightness == null ? 100 : clamp(+d.brightness || 0, 1, 100)) / 100, 0.3, 1)
        const effectOf = d => { const e = d.light && d.light.effect; return e && e !== 'no_effect' ? String(e) : null }
        for (const [id, pos] of Object.entries(own ? st.plan.devices : {})) {
          const d = db[id], glow = isTank(pos), colors = (glow ? tankColors(pos, [d]) : shine(d)) || []
          if (!colors.length || dockedTo(id)) continue
          const room = roomOf([pos.x, pos.y]), box = symbolBox(pos, u)
          if (room < 0) continue
          const shape = lampShape(box, pos.x, pos.y)
          // gmode (since 0.30): how a gradient strip lays its colours out – the light follows it (weather_fx.paint)
          // segs (since 0.30.2): pixels a running effect plays over – a gradient strip has several (HO.effectColors)
          lamps.push({ id, x: pos.x, y: pos.y, room, shape, colors, level: level(d) * (glow ? GLOW_FAINT : 1), effect: effectOf(d),
            gmode: (d.light && d.light.gmode) || null, segs: (d.light && d.light.caps && d.light.caps.gradient) || 0 })
        }
        for (const g of own ? st.plan.groups : []) {
          const glow = isTank(g), rows = g.members.map(id => db[id]), tank = glow && tankColors(g, rows)
          const box = symbolBox(g, u), ways = glow ? null : waysOf(g, box, rows), room = roomOf([g.x, g.y])
          let members = rows.filter(d => tank ? d && d.online && d.on === true : shine(d).length)
          if (!members.length || room < 0) continue
          // lamps that shine both ways from one light: the floor belongs to those that shine down while one of them is on
          const below = ways ? ways.down.filter(d => shine(d).length) : []
          if (below.length) members = below
          const colors = (tank || [].concat.apply([], members.map(shine))).slice(0, 8)
          lamps.push({ id: 'group:' + g.id, x: g.x, y: g.y, room, shape: lampShape(box, g.x, g.y), colors,
            level: Math.max.apply(null, members.map(level)) * (glow ? GLOW_FAINT : 1), effect: members.map(effectOf).filter(Boolean)[0] || null })
        }
        // loads (since 0.29): a light whose device is on shines in its white tone or colour and its brightness; a string
        // of lights twinkles, candles flicker (the effect of its kind)
        for (const l of own ? st.plan.loads : []) {
          const light = loadOn(l, db) && HO.floorplan.loadLight(l)
          if (!light) continue
          const room = roomOf([l.x, l.y]), box = symbolBox(l, u)
          if (room < 0) continue
          const shape = lampShape(box, l.x, l.y)
          lamps.push({ id: 'load:' + l.id, x: l.x, y: l.y, room, shape, colors: [light.rgb],
            level: level(light) * (isTank(l) ? GLOW_FAINT : 1), effect: light.effect })
        }
        const sound = st.test ? st.test.sound : null   // a test scene lets every speaker of the plan play
        const plays = d => sound == null ? soundOf(d, db).plays : !!d && (HO.caps.has(d, 'playing') || !!d.part_of)
        const loud = d => sound == null ? soundOf(d, db).level : sound
        for (const [id, pos] of Object.entries(own ? st.plan.devices : {})) {
          const d = db[id]
          if (!plays(d) || dockedTo(id)) continue
          const room = roomOf([pos.x, pos.y]), box = symbolBox(pos, u)
          if (room >= 0) speakers.push({ x: pos.x, y: pos.y, r: box ? Math.max(box.hw, box.hh) : R, room, level: loud(d) })
        }
        for (const g of own ? st.plan.groups : []) {
          const playing = g.members.map(id => db[id]).filter(plays), room = roomOf([g.x, g.y])
          const box = symbolBox(g, u)
          if (playing.length && room >= 0) speakers.push({ x: g.x, y: g.y, r: box ? Math.max(box.hw, box.hh) : R * GROUP_SCALE, room, level: Math.max.apply(null, playing.map(loud)) })
        }
        // a radio or TV among the loads (since 0.29) plays while its device is on – at a middle volume, it has none
        for (const l of own ? st.plan.loads : []) {
          if (!(LOAD_KINDS[l.kind] || LOAD_KINDS.lamp).sound || (sound == null && !loadOn(l, db))) continue
          const room = roomOf([l.x, l.y]), box = symbolBox(l, u)
          if (room >= 0) speakers.push({ x: l.x, y: l.y, r: box ? Math.max(box.hw, box.hh) : R, room, level: sound == null ? 0.5 : sound })
        }
        const cast = windows.length || lamps.length ? castNow(db, fs, roomOf) : null
        return { windows, speakers, lamps, cast }
      }
      let castCache = { key: '', val: null, rev: 0 }
      /* What stands in the way of light on the floor shown (since 0.33, plan units) – the effects cast the light of
         every lamp and window against it (weather_fx.js `castField`: what a source sees is lit, a wall throws a shadow,
         an opening lets a cone of light through). `solid` = the walls as segments [ax, ay, bx, by] without their
         openings that light passes: an open door, a passage; `glass` = the pieces of wall that are a window – light
         passes them dimmed, to the next room and to the outside. A door whose docked contact reports it closed stays
         wall; one without a contact counts as open between two rooms and as closed towards the outside (a front door
         is shut). A window behind a closed roller shutter stays wall. `rooms` = the room areas, in the order of
         fxMask().polys; `leaky` = a door or passage to the outside stands open; `rev` counts every change, so the
         effects cast anew only then. */
      function castNow(db, fs, roomOf) {
        const cuts = []
        for (const o of st.plan.openings) {
          const L = dist(o.a, o.b)
          if (L < 0.2) continue
          if (o.type === 'window') {
            if ((shutOf(o, db) || 0) < 90) cuts.push({ a: o.a, b: o.b, glass: true })
          } else if (o.type === 'door' || o.type === 'passage') {
            const contacts = dockedDevices(o, db).filter(d => isContact(d) && d.online)
            const m = midOf(o.a, o.b), n = [-(o.b[1] - o.a[1]) / L, (o.b[0] - o.a[0]) / L]
            const inner = roomOf([m[0] + n[0] * 0.4, m[1] + n[1] * 0.4]) >= 0 && roomOf([m[0] - n[0] * 0.4, m[1] - n[1] * 0.4]) >= 0
            if (contacts.length ? contacts.some(d => d.open) : inner || o.type === 'passage') cuts.push({ a: o.a, b: o.b, glass: false, out: !inner })
          }
        }
        const key = JSON.stringify([st.floorId, st.plan.walls, cuts])
        if (castCache.key === key) return castCache.val
        const { solid, glass } = castSegments(st.plan.walls, cuts)
        const val = { rev: castCache.rev + 1, solid, glass, rooms: fs.map(f => f.poly), leaky: cuts.some(o => !o.glass && o.out) }
        castCache = { key, val, rev: val.rev }
        return val
      }
      // Effects without weather: only what happens inside (lamps, sound waves) – the weather is unknown or below the ground.
      const INDOOR_ONLY = { kind: 'none', cloud: 0, rain: 0, snow: 0, wind: 0, indoor_only: true }
      // Mount, update or remove the effect canvas – depending on whether effects should run right now. Without weather
      // (no address, a floor below the ground, Basic, weather effects switched off) it still runs while a lamp shines or a
      // speaker plays: the effects of the devices need no weather and belong to Basic (button "Effekte"); the light
      // through the windows is part of the Pro weather effects (button "Wetter").
      function syncFx() {
        // the editor (since 0.33) shows the light of the lamps and nothing else: a lamp moved there casts its light
        // live – through an open door, against a wall –, so its place can be judged while it is dragged
        const shown = faces().length > 0 && !!HO.weatherFx
        let fx = shown && !underground() ? fxShown() : null
        st.indoor = shown ? indoorNow(!!st.test || !st.editing && HO.can('floorplan_weather') && st.plan.fx !== false) : null   // window light is Pro, the devices are not
        if (st.indoor && st.editing && !(st.test && st.test.sound != null)) st.indoor.speakers = []
        renderWind(fx)
        if (!fx && st.indoor && (st.indoor.speakers.length || st.indoor.lamps.length)) fx = INDOOR_ONLY
        if (!fx) { if (st.fxView) { st.fxView.destroy(); st.fxView = null } return }
        if (!st.fxView) {
          st.fxOver = fxOverscan()
          // a plan that has just been opened by a page change shows its effects at once; switched on later (button,
          // weather arriving, the first start of the app) they fade in
          st.fxView = HO.weatherFx.mount(wrap, { after: base, overscan: st.fxOver, instant: !!HO.prevTab && performance.now() - born < 1500, getMask: fxMask, getSun: fxSun, getShift: fxShift, getIndoor: () => st.indoor })
        }
        st.fxView.update(fx, { level: st.test ? st.test.level : st.plan.fx_level })
      }
      let lab = null, labWanted = false
      // Button "Effekte testen" of the editor: open the lab beside the plan or close it. The scene lives in st.test only;
      // closing brings the plan back as it was.
      async function toggleLab() {
        if (lab) { lab.close(); return }
        if (!labAllowed() || labWanted) return
        labWanted = true
        try { await loadLab() } catch (e) { HO.toast(e.message, 'bad'); return } finally { labWanted = false }
        if (!st.editing || !el.isConnected || !labAllowed()) return
        lab = HO.fxLab.open({
          root: el, plan: wrap, geo: HO.state.overview && HO.state.overview.geo, level: st.plan.fx_level === 'subtle' ? 'subtle' : 'normal',
          show(test) { st.test = test; if (!st.drag) renderSVG() },
          // the panel is gone: the plan as it was, and the focus back on the button that opened it
          closed(byUser) {
            lab = null; st.test = null; render()
            const button = byUser && tools.querySelector('[data-act="fxlab"]')
            if (button) button.focus()
          }
        })
        if (lab) render()
      }
      // Wind arrow top right, turned by the north of the plan – the way the wind lines and clouds move.
      function renderWind(fx) { pills.wind(fx, st.plan.north, fx && !cam && !opts.windBox ? placeOf() : null, opts.windBox) }
      // building in pixels of the container – holds with zoom and camera (viewBox), cached per section
      let maskCache = { key: null, val: null }
      /* What lies under the floor shown: the room areas of all other floors (plan units). The weather takes it for
         ground that is built over – no puddle lies there. Looked at once per plan and floor shown (the home page hands
         in a fresh plan every few seconds); the areas are only computed anew if the walls of those floors changed
         (`rev` counts that and is part of the id of the building). */
      let groundCache = { plan: null, floor: null, key: '', rev: 0, polys: [] }
      // The room areas of all floors but the one shown (plan units), from the cache above.
      function builtOver() {
        if (groundCache.plan !== st.plan || groundCache.floor !== st.floorId) {
          const others = levels().filter(f => f !== st.plan.floor), key = JSON.stringify(others.map(f => [f.id, f.walls]))
          if (key !== groundCache.key) {
            groundCache.polys = [].concat.apply([], others.map(f => computeFaces(f.walls).map(face => face.poly)))
            groundCache.key = key; groundCache.rev++
          }
          groundCache.plan = st.plan; groundCache.floor = st.floorId
        }
        return groundCache.polys
      }
      // the weather image covers at most FX_MOST times the area of the frame (FX_MOST_LOW on frugal devices), reaches at
      // least FX_LEAST pixels beyond it per side and is at least FX_SHARP pixels dense where the budget allows;
      // NO_OVER = an image exactly as large as the frame
      const FX_MOST = 4, FX_MOST_LOW = 2.25, FX_SHARP = 1.25, FX_LEAST = 64, NO_OVER = { l: 0, t: 0, r: 0, b: 0 }
      // One axis of the area the camera can be moved to (clampCam): c = frame (px), size = plan (units), s = scale
      // -> [first, last] in plan units.
      const camReach = (c, size, s) => { const v = c / s; return [Math.min(-0.25 * v, size / 2 - v / 2), Math.max(size + 0.25 * v, size / 2 + v / 2)] }
      /* Under the camera the weather image covers the whole area the camera can be moved to at this zoom (since
         0.33.1; 0.32 gave it a narrow rim of 64…200 px): {l, t, r, b} = pixels it reaches beyond the frame on each side,
         from the section shown to the limits of clampCam. Whatever comes into view while the plan is moved is then
         already there – puddles, hoarfrost, wind, precipitation – instead of being laid out when it arrives (wish of
         the operator). Since 0.33.3 on every device, the frugal ones too (they had the exact size, and their image
         showed an empty edge between two of its frames), and by area instead of per axis: at the overall view the
         whole area fits everywhere. Zoomed in, that area grows beyond any image: the image is then a window of FX_MOST
         times the frame around the section shown, with more of it on the side that has more room – what the plan
         pushes out of it on one side comes back in on the other (weather_fx.js `carry`), so nothing is laid out late
         there either. Plans without a camera (the editor) keep the exact size. */
      function fxOverscan() {
        if (!cam || !cam.s || still) return NO_OVER   // a plan that stands still (widget) moves nothing into view
        // the image keeps within the pixels the effects can afford (weather_fx.js PIXELS) at a density of FX_SHARP at
        // least: on a very large frame it reaches less far, but never less than FX_LEAST pixels per side
        const low = HO.perf.low, sharp = Math.min(window.devicePixelRatio || 1, low ? 1 : FX_SHARP), room = (HO.weatherFx.PIXELS || 7e6) / (sharp * sharp)
        const most = clamp(room / Math.max(1, cam.cw * cam.ch), 1, low ? FX_MOST_LOW : FX_MOST)
        // one axis: pixels from the section shown to the limits of the camera -> [before, after]
        const need = (c, size, at) => { const v = c / cam.s, lim = camReach(c, size, cam.s); return [Math.max(0, (at - v / 2 - lim[0]) * cam.s), Math.max(0, (lim[1] - at - v / 2) * cam.s)] }
        const nx = need(cam.cw, st.plan.width, cam.cx), ny = need(cam.ch, st.plan.height, cam.cy)
        // how many times the frame each axis would need, and what it gets if both together are too much
        const wx = 1 + (nx[0] + nx[1]) / cam.cw, wy = 1 + (ny[0] + ny[1]) / cam.ch
        let sx = wx, sy = wy
        if (wx * wy > most) { sx = Math.min(wx, Math.max(Math.sqrt(most), most / wy)); sy = Math.min(wy, most / sx) }
        // share an axis' pixels between its two sides: [before, after]
        const axis = (c, span, want, n) => {
          const all = Math.max((span - 1) * c, Math.min(2 * FX_LEAST, (want - 1) * c)), a = Math.min(n[0], Math.max(all / 2, all - n[1]))
          return [Math.round(a), Math.round(Math.min(n[1], all - a))]
        }
        const x = axis(cam.cw, sx, wx, nx), y = axis(cam.ch, sy, wy, ny)
        return { l: x[0], t: y[0], r: x[1], b: y[1] }
      }
      // Lay the weather image over the area the camera reaches from the section shown now and draw it there at once.
      // Not while a gesture holds on to the painted image (live.mask). Returns whether the image was moved.
      function placeFx() {
        if (!st.fxView || (live && live.mask)) return false
        const now = fxOverscan(), was = st.fxOver || NO_OVER
        if (now.l === was.l && now.t === was.t && now.r === was.r && now.b === was.b) return false
        st.fxOver = now
        st.fxView.place(now)
        return true
      }
      // The ground the weather may lie on (plan units, {x0, y0, x1, y1}): everything the camera can ever show – its reach
      // at the smallest zoom. Puddles and hoarfrost are laid out for it once, whatever section is shown at that moment.
      function fxGround() {
        if (!cam || !cam.fit) return null
        const x = camReach(cam.cw, st.plan.width, cam.fit * 0.8), y = camReach(cam.ch, st.plan.height, cam.fit * 0.8)
        return { x0: x[0], y0: y[0], x1: x[1], y1: y[1] }
      }
      // Outline of the building in pixels of the weather image (for the weather effects, which only draw outside);
      // remembered per section. The image begins fxOver pixels outside the frame (over).
      function fxMask() {
        if (live && live.mask) return live.mask      // in the middle of a gesture: the outline of the painted image
        const m = svg.getScreenCTM()
        if (!m) return null
        const base = wrap.getBoundingClientRect(), sr = svg.getBoundingClientRect()
        // position in the frame, not on the screen: otherwise the outline would count as new on every scroll of the page –
        // the weather effects would then keep recomputing their flow field and the wind lines jumped
        const over = st.fxOver || NO_OVER
        const ox = m.e - base.left + over.l, oy = m.f - base.top + over.t, bx = sr.left - base.left, by = sr.top - base.top
        const fine = v => Math.round(v * 64)
        // the building is the floor shown: its walls, its decks – and what the other floors build over
        const covered = builtOver()
        const shape = [faceCache.key, st.floorId, JSON.stringify(st.plan.decks.map(d => d.pts)), groundCache.rev].join('|')
        const key = [m.a, m.b, m.c, m.d, fine(ox), fine(oy), fine(bx), fine(by), sr.width, sr.height, over.r, over.b, shape].join('|')
        if (maskCache.key === key) return maskCache.val
        const T = p => [m.a * p[0] + m.c * p[1] + ox, m.b * p[0] + m.d * p[1] + oy]
        // view = how plan units become pixels (origin and scale): with it puddles lie fixed on the ground;
        // shape = id of the building (stays the same during camera moves);
        // decks = balconies and terraces of this floor (outside: the weather passes over them), covered = areas of the
        // other floors – on neither of them a puddle of the ground may lie
        const val = { box: { x: bx, y: by, w: sr.width + over.l + over.r, h: sr.height + over.t + over.b },
          polys: faces().map(f => f.poly.map(T)), walls: st.plan.walls.map(w => flatten(w).map(T)),
          decks: st.plan.decks.map(d => flatten(d).map(T)), covered: covered.map(poly => poly.map(T)),
          wall: 2 * clamp(st.ppu / 30, 0.55, 1) + 2, view: { x: ox, y: oy, s: m.a }, shape, ground: fxGround() }
        maskCache = { key, val }
        return val
      }
      // offset of the painted plan during a gesture (the weather image stays in its place and draws along itself)
      const fxShift = () => live ? live.shift : null
      // Sun and moon for the effects: elevation and direction towards them in the plan (north of the plan applied).
      function fxSun() {
        const sun = sunNow(), towards = az => { const a = (st.plan.north + az) * Math.PI / 180; return [Math.sin(a), -Math.cos(a)] }
        const moon = sun.moon ? { el: sun.moon.el, dir: towards(sun.moon.az), phase: clamp(+sun.moon.phase || 0, 0, 1) } : null
        return { el: sun.el, dir: towards(sun.az), north: st.plan.north, moon }
      }

      // settings "Wettereffekte" (next to "Wetter anzeigen"): on/off, strength, preview only for owner and COMFYOS_DEV=1
      function fxSettingsHTML() {
        if (!HO.weatherFx) return ''
        const can = HO.can('floorplan_weather'), off = st.plan.weather === false || !can, lv = st.plan.fx_level === 'subtle' ? 'subtle' : 'normal'
        const lic = HO.license || {}, preview = lic.licensed_plan === 'owner' || !!lic.dev
        return `<label class="check mt10"><input type="checkbox" data-f="fx" ${st.plan.fx !== false && can ? 'checked' : ''} ${off ? 'disabled' : ''}>
            <span>Wettereffekte rund um den Grundriss ${HO.proTag('floorplan_weather')} <span class="muted small">(Regen, Schnee, Wind, Gewitter und Sonnenlicht rund ums Haus, Licht von Sonne und Mond durch die Fenster)</span></span></label>
          <label class="field mt8"><span>Stärke der Wettereffekte</span>
            <select data-f="fx_level" ${off || st.plan.fx === false ? 'disabled' : ''}><option value="subtle" ${lv === 'subtle' ? 'selected' : ''}>Dezent</option><option value="normal" ${lv === 'normal' ? 'selected' : ''}>Normal</option></select></label>
          ${preview ? `<label class="field mt8"><span>Wetter-Vorschau <span class="muted small">(nur Owner/Entwicklung, gilt bis zum Neuladen; auch per <code>#home?fx=thunder&amp;time=night</code>)</span></span>
            <div class="row"><select class="grow" data-f="fx_preview"><option value="">Echtes Wetter</option>${HO.weatherFx.KINDS.map(k =>
              `<option value="${k}" ${HO.state.fxPreview === k ? 'selected' : ''}>${HO.esc(HO.weatherFx.LABELS[k])}</option>`).join('')}</select>
            <select data-f="fx_time" aria-label="Tageszeit der Vorschau">${[['', 'Jetzt'], ['day', 'Tag'], ['dusk', 'Dämmerung'], ['night', 'Nacht']].map(([v, l]) =>
              `<option value="${v}" ${(HO.state.fxTime || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></label>` : ''}`
      }

      /* ---------- Tools & sidebar (only in edit mode) */
      // Symbol picker of the editor: the standard look first, then every plan symbol as a picture (`kinds` = the symbols
      // of the device kinds too, for groups). A tap sets the symbol of the selected device or group (data-act="sym").
      // `kinds`: true = the symbols of the device kinds after the plan symbols (a group), a list [[icon, label], …] =
      // these symbols of a bubble right after "Standard" (a load, since 0.29.1).
      function symbolPicker(current, firstLabel, firstIcon, kinds) {
        const button = (key, label, picture) => `<button type="button" data-act="sym" data-v="${key}" class="${(current || '') === key ? 'active' : ''}" title="${HO.esc(label)}" aria-label="${HO.esc(label)}" aria-pressed="${(current || '') === key}">${picture}</button>`
        const icons = Array.isArray(kinds) ? kinds : kinds ? Object.entries(HO.kindLabel).filter(([key]) => HO.iconPaths[key]) : []
        const named = icons.find(([key]) => key === current)
        const chosen = !current ? firstLabel : HO.planSymbols[current] ? HO.planSymbols[current].label : named ? named[1] : firstLabel
        const bubbles = icons.map(([key, label]) => button(key, label, HO.icon(key))).join('')
        return `<div class="field mt12"><span>Symbol · ${HO.esc(chosen)}</span><div class="fp-sympick">
          ${button('', firstLabel, firstIcon)}${Array.isArray(kinds) ? bubbles : ''}${HO.planSymbolGroups.map(g => `<span class="fp-symcap">${HO.esc(g.label)}</span>${
            g.keys.map(key => button(key, HO.planSymbols[key].label, HO.planSymbolIcon(key))).join('')}`).join('')}
          ${Array.isArray(kinds) || !bubbles ? '' : `<span class="fp-symcap">Zeichen der Geräteart</span>${bubbles}`}</div></div>`
      }
      // Size, width, height and turn of a plan symbol (a device or a load) for the panel – the finger needs no handle.
      // Size keeps the proportion, width and height go on their own (since 0.28), the turn goes to the next 45° (0.29).
      function symbolControlsHTML(box) {
        const width = box.size * box.stretch, limits = HO.planSymbolLimits(box.key), size = limits.size, ratio = limits.stretch
        const step = (act, label, value, lo, hi) => `<div class="row wrap g8 mt8"><span class="small muted fp-symlabel">${label}</span>
          <button class="btn sm" data-act="${act}" data-v="-1" title="${label}: kleiner" aria-label="${label}: kleiner" ${value <= lo + 1e-6 ? 'disabled' : ''}>${HO.icon('minus', 'sm')}</button>
          <b class="fp-symsize">${Math.round(value * 100)} %</b>
          <button class="btn sm" data-act="${act}" data-v="1" title="${label}: größer" aria-label="${label}: größer" ${value >= hi - 1e-6 ? 'disabled' : ''}>${HO.icon('plus', 'sm')}</button></div>`
        return `<div class="mt2">${step('symsize', 'Größe', box.size, size[0], size[1])}
          ${step('symwidth', 'Breite', width, box.size * ratio[0], box.size * ratio[1])}
          ${step('symheight', 'Höhe', box.size, Math.max(size[0], width / ratio[1]), Math.min(size[1], width / ratio[0]))}</div>
          <div class="row wrap g8 mt8"><span class="small muted fp-symlabel">Drehung</span>
            <button class="btn sm" data-act="symturn" data-v="-1" title="Nach links drehen (45°-Schritte)" aria-label="Nach links drehen">${HO.icon('minus', 'sm')}</button>
            <b class="fp-symsize">${box.rot}°</b>
            <button class="btn sm" data-act="symturn" data-v="1" title="Nach rechts drehen (45°-Schritte)" aria-label="Nach rechts drehen">${HO.icon('plus', 'sm')}</button></div>
          ${box.stretch !== 1 ? `<div class="row wrap g8 mt10"><button class="btn sm" data-act="symratio" title="Breite und Höhe wieder im Verhältnis der Zeichnung">Seitenverhältnis zurücksetzen</button></div>` : ''}
          <p class="small muted m0 mt8">Auch direkt im Plan: Ecke des Rahmens = Größe, Mitte rechts = Breite, Mitte unten = Höhe, der Knopf über dem Rahmen dreht frei (rastet bei 45° ein, mit Umschalttaste in 15°-Schritten). Die Linien bleiben gleich stark, runde Enden bleiben rund.</p>`
      }
      // Panel of a load (since 0.29): name, kind, the device it hangs on, its board with "Trennen" (since 0.35.1), light
      // colour (white tone or – since 0.29.1 – an own colour) and brightness of a light, symbol (a bubble with a symbol of
      // its own since 0.29.1, or a plan symbol).
      function loadPanelHTML(l, db) {
        const kind = LOAD_KINDS[l.kind] || LOAD_KINDS.lamp, box = symbolBox(l, 1 / st.ppu), list = carriers(), carrier = carrierOf(l, db)
        const colored = HEX.test(l.color || '')
        const gone = l.device_id && !list.some(d => d.id === l.device_id)
        const board = boardOf(l)
        const hint = carrier ? `Gerade: ${HO.esc(HO.devState(carrier))} – das Objekt ist an, solange es an ist.`
          : 'Ein Zwischenstecker, Schaltaktor oder eine Lampe, die ComfyOS schaltet. Ohne Gerät ist das Objekt nur ein Symbol.'
        return `<div class="fp-panel"><div class="row between"><h4>Objekt</h4>
            <button class="btn sm ghost danger" data-act="delete">${HO.icon('trash', 'sm')} Löschen</button></div>
          <label class="field mt10"><span>Name</span><input type="text" data-f="lname" maxlength="40" placeholder="${HO.esc(kind.label)}" value="${HO.esc(l.name || '')}" autocomplete="off"></label>
          <label class="field"><span>Art</span><select data-f="lkind">${Object.keys(LOAD_KINDS).map(k =>
            `<option value="${k}" ${k === l.kind ? 'selected' : ''}>${HO.esc(LOAD_KINDS[k].label)}</option>`).join('')}</select></label>
          <label class="field"><span>Hängt an</span><select data-f="ldev"><option value="">Nichts – nur ein Symbol</option>
            <optgroup label="Geräte">${list.map(d =>
            `<option value="${HO.esc(d.id)}" ${d.id === l.device_id ? 'selected' : ''}>${HO.esc(d.name)}${d.room ? ' · ' + HO.esc(d.room) : ''}</option>`).join('')}
            ${gone ? `<option value="${HO.esc(l.device_id)}" selected>Gerät nicht mehr vorhanden</option>` : ''}</optgroup></select>
            <span class="hint">${hint}</span></label>
          <div class="field"><span>Board der Pinnwand</span>${l.board ? `<div class="row between g8">
              <span class="row g6 grow">${HO.icon(board ? HO.memos.icon(board) : 'note', 'sm')}<b class="mrow-sub">${board ? HO.esc(board.name) : 'Board nicht mehr vorhanden'}</b></span>
              <button type="button" class="btn sm ghost" data-act="unlinkBoard">Trennen</button></div>
            <span class="hint">Antippen in der Ansicht öffnet das Board; die Zahl am Symbol zeigt, was dort neu ist.</span>`
            : '<span class="hint">Keins. Ein Board – etwa die Einkaufsliste – ziehst du aus „Nicht verknüpft“ unter dem Plan auf das Objekt, oder du wählst das Objekt auf der Pinnwand unter „Board bearbeiten“; neue legst du auf der Pinnwand an.</span>'}</div>
          ${kind.light ? `<label class="field"><span>Lichtfarbe</span><select data-f="ltone">${Object.keys(LOAD_TONES).map(k =>
            `<option value="${k}" ${!colored && loadTone(l) === k ? 'selected' : ''}>${LOAD_TONES[k][0]} (${LOAD_TONES[k][1]} K)</option>`).join('')}
            <option value="color" ${colored ? 'selected' : ''}>Eigene Farbe</option></select></label>
          ${colored ? `<label class="field"><span>Farbe</span><input type="color" data-f="lcolor" value="${HO.esc(l.color.toLowerCase())}" aria-label="Farbe des Lichts"></label>` : ''}` : ''}
          ${kind.light ? `<label class="field"><span>Helligkeit: <b data-lbri-val>${loadBrightness(l)} %</b></span>
            <input type="range" data-f="lbri" min="10" max="100" step="5" value="${loadBrightness(l)}" aria-label="Helligkeit"></label>` : ''}
          ${symbolPicker(HO.planSymbols[l.furniture] ? l.furniture : l.icon && HO.iconPaths[l.icon] ? l.icon : '', 'Standard', HO.icon(kind.icon), LOAD_ICONS)}
          ${HO.can('custom_appearance') ? '' : '<p class="tiny muted m0 mt6">Die Blasen sind frei, Symbole in Draufsicht gehören zu ComfyOS Pro.</p>'}
          ${box ? symbolControlsHTML(box) : ''}
          <p class="small muted m0 mt10">Nur für das Bild: ein Objekt erscheint in keiner Liste, keiner Szene und keinem Flow
            und schaltet nichts. In der Ansicht öffnet Antippen sein Board oder das Gerät, an dem es hängt; ohne beides ist es ein ruhiges, gestricheltes Symbol.
            Sein Licht und seine Schallwellen zeigt die Ansicht mit „Effekte“.</p></div>`
      }
      // Second line of the toolbar – everything about the floors in one place (since 0.40): the floors to switch
      // between (bottom to top), the dialog of the floor shown (name, delete), "add a floor" and – with a neighbouring
      // floor – the switches for shining through and snapping.
      function floorBarHTML() {
        const near = neighbour(), here = floorLabel(st.plan.floor)
        return `<div class="fp-floorbar fp-toolscroll"><span class="row g8"><span class="small muted">Stockwerk</span>
          <span class="seg">${levels().map(f => `<button data-floor="${HO.esc(f.id)}" class="${f === st.plan.floor ? 'active' : ''}" title="${HO.esc(floorLabel(f))}">${HO.esc(floorShort(f))}</button>`).join('')}</span>
          <button class="btn-icon sm" data-act="flooredit" title="„${HO.esc(here)}“ umbenennen oder löschen" aria-label="„${HO.esc(here)}“ umbenennen oder löschen" aria-haspopup="dialog">${HO.icon('edit', 'sm')}</button>
          <button class="btn sm" data-act="flooradd" title="Ein weiteres Stockwerk anlegen" aria-haspopup="dialog">${HO.icon('plus', 'sm')} Stockwerk${HO.proTag('multi_floorplan')}</button>
          ${near ? `<button class="btn sm ${ghostOn ? 'on' : ''}" data-act="ghost" aria-pressed="${ghostOn}" title="„${HO.esc(floorLabel(near))}“ zur Orientierung durchscheinen lassen">${HO.icon('eye', 'sm')} Durchscheinen</button>
          <button class="btn sm ${floorSnap ? 'on' : ''}" data-act="floorsnap" aria-pressed="${floorSnap}" title="An den Wänden von „${HO.esc(floorLabel(near))}“ einrasten">${HO.icon('layers', 'sm')} Einrasten</button>` : ''}</span></div>`
      }
      // Dialog "Neues Stockwerk": above or below, with the outline of the floor shown or empty.
      function addFloorSheet() {
        if (levels().length >= MAX_FLOORS) return HO.toast(`Mehr als ${MAX_FLOORS} Stockwerke passen nicht in einen Grundriss.`, 'warn')
        if (!HO.can('multi_floorplan')) return HO.upsell({ title: 'Mehrere Stockwerke', message: 'Weitere Stockwerke im Grundriss gehören zu ComfyOS Pro.' })
        // the outline of the floor shown is offered as the starting point as soon as something is drawn on it
        const n = { where: 'above', copy: st.plan.walls.length > 0 }
        const pick = (key, value, on, label) => `<button type="button" data-nf="${key}" data-v="${value}" class="${on ? 'active' : ''}" aria-pressed="${on}">${label}</button>`
        const body = () => `<div class="field"><span>Lage</span><div class="seg">${pick('where', 'above', n.where !== 'below', 'Ganz oben')}${pick('where', 'below', n.where === 'below', 'Ganz unten')}</div></div>
          <div class="field"><span>Grundriss</span><div class="seg">${pick('copy', '1', n.copy, `Von „${HO.esc(floorShort(st.plan.floor))}“ übernehmen`)}${pick('copy', '0', !n.copy, 'Leer anfangen')}</div>
            <span class="hint">Übernommen werden Wände, Türen, Fenster, Heizkörper und Balkone – keine Geräte. Die Räume des neuen Stockwerks sind eigene Räume.
              Beim Zeichnen scheint das Stockwerk darunter durch.</span></div>`
        const sh = HO.sheet({ title: 'Neues Stockwerk', body: body(), actions: [{ label: 'Abbrechen', kind: 'ghost' },
          { label: 'Anlegen', kind: 'primary', onClick: () => { st.tool = 'select'; st.sel = null; st.msel = []; st.armed = null; st.draft = null; addFloor(n.where, n.copy) } }] })
        sh.el.addEventListener('click', e => {
          const b = e.target.closest('[data-nf]')
          if (!b) return
          if (b.dataset.nf === 'where') n.where = b.dataset.v === 'below' ? 'below' : 'above'; else n.copy = b.dataset.v === '1'
          sh.body().innerHTML = body()
        })
      }
      // Dialog of the floor shown: its name, how many devices stand here and elsewhere, delete.
      function floorSheet() {
        const floor = st.plan.floor, known = new Set(st.devices.map(d => d.id))
        const count = f => Object.keys(f.devices).filter(id => known.has(id)).length + f.groups.reduce((sum, g) => sum + g.members.filter(id => known.has(id)).length, 0)
        const elsewhere = levels().filter(f => f !== floor).reduce((sum, f) => sum + count(f), 0), several = levels().length > 1
        const sh = HO.sheet({ title: 'Stockwerk', body: `<label class="field"><span>Name</span><input type="text" data-f="floorname" maxlength="40"
            placeholder="${HO.esc(floorLabel({ name: '', level: floor.level }))}" value="${HO.esc(floor.name)}" autocomplete="off">
            <span class="hint">Ohne eigenen Namen heißt es nach seiner Lage.</span></label>
          <p class="small muted m0 mt12">${count(floor)} Geräte hier${several ? `, ${elsewhere} auf anderen Stockwerken` : ''}. Ein Gerät steht immer nur auf einem Stockwerk –
            zum Umziehen das Gerät antippen und unter „Stockwerk“ ein anderes wählen.</p>`,
          actions: (several ? [{ label: 'Stockwerk löschen', kind: 'ghost danger', icon: 'trash', onClick: () => { deleteFloor() } }] : []).concat([{ label: 'Fertig', kind: 'primary', onClick: () => { render() } }]) })
        sh.el.addEventListener('input', onInput)
      }
      // What applies to the whole plan (since 0.40 a dialog of its own behind "Einstellungen" in the toolbar; before, it
      // stood below the plan under the hint of the tool): drawing area, name and address of the home, weather and
      // warnings, weather effects, shadow and north, heat map and device names.
      function planSettingsHTML() {
        return `<div class="field"><span>Zeichenfläche <span class="muted small">(Kästchen, gilt für alle Stockwerke)</span></span>
            <span class="row g8 fp-size"><input type="number" min="6" max="80" step="1" value="${st.plan.width}" data-size="width" aria-label="Breite"> ×
            <input type="number" min="4" max="60" step="1" value="${st.plan.height}" data-size="height" aria-label="Höhe"></span></div>
            <label class="check mt12"><input type="checkbox" data-f="heatmap" ${st.plan.heatmap ? 'checked' : ''}>
              <span>Heatmap immer einblenden <span class="muted small">(Schein um die platzierten Thermostate)</span></span></label>
              <label class="check mt10"><input type="checkbox" data-f="show_names" ${st.plan.show_names ? 'checked' : ''}><span>Gerätenamen anzeigen</span></label>
            <label class="field mt12"><span>Name des Zuhauses</span><input type="text" data-f="home_name" maxlength="40" placeholder="${HOME_DEFAULT}" value="${HO.esc(st.plan.home_name)}">
              <span class="hint">Steht oben links im Grundriss, daneben die Durchschnittstemperatur.</span></label>
              <label class="field mt12"><span>Adresse</span><input type="text" data-f="address" maxlength="120" placeholder="Straße, Ort" value="${HO.esc(st.plan.address)}">
              <span class="hint">Steht auf der Startseite unter dem Grundriss. Wetter und Warnungen (unten, abschaltbar) nutzen davon nur PLZ bzw. Ort.</span></label>
              <label class="check mt10"><input type="checkbox" data-f="weather" ${st.plan.weather !== false ? 'checked' : ''}>
                <span>Außentemperatur und Wetter anzeigen <span class="muted small">(lädt aus dem Internet von Open-Meteo; übertragen wird nur PLZ/Ort, nie die Straße. Der gefundene Ort dient auch für Sonnenzeiten in Flows)</span></span></label>
              <label class="check mt10"><input type="checkbox" data-f="warnings" ${st.plan.warnings !== false ? 'checked' : ''} ${st.plan.weather === false ? 'disabled' : ''}>
                <span>Amtliche Wetterwarnungen anzeigen <span class="muted small">(lädt aus dem Internet vom Deutschen Wetterdienst; übertragen werden nur die auf ca. 1 km gerundeten Koordinaten des Orts. Warnt auf der Startseite und erinnert an offene Fenster – nur für Orte in Deutschland)</span></span></label>
              ${fxSettingsHTML()}
              <label class="check mt12"><input type="checkbox" data-f="shadow" ${st.plan.shadow ? 'checked' : ''}>
                <span>Schatten nach Sonnenstand <span class="muted small">(wird im Gerät berechnet, ohne Internet)</span></span></label>
              <label class="field mt10"><span>Norden im Grundriss · <b data-north-val>${st.plan.north}°</b></span>
                <div class="row"><svg class="fp-compass" viewBox="-12 -12 24 24" style="transform:rotate(${st.plan.north}deg)" aria-hidden="true">
                  <circle r="11"/><path d="M0 -9L4 4L0 1.5L-4 4Z"/></svg>
                  <input type="range" class="grow" min="0" max="355" step="5" value="${st.plan.north}" data-f="north" aria-label="Richtung Norden"></div>
                <span class="hint">Pfeil auf Norden drehen (Handy-Kompass oder Karte). Danach fällt der Schatten in die richtige Richtung.</span></label>`
      }
      let planSheet = null
      // Open the dialog "Einstellungen" of the plan; its fields are handled like those of the panels.
      function planSettingsSheet() {
        planSheet = HO.sheet({ title: 'Grundriss – Einstellungen', body: planSettingsHTML(), actions: [{ label: 'Fertig', kind: 'primary' }] })
        planSheet.el.addEventListener('change', onChange)
        planSheet.el.addEventListener('input', onInput)
        planSheet.el.addEventListener('click', e => { const t = e.target.closest('[data-act]'); if (t) onAct(t) })
      }
      // The dialog "Einstellungen" follows the plan (a switch may enable another one) – not while somebody types in it.
      function syncPlanSheet() {
        if (!planSheet) return
        if (!document.body.contains(planSheet.el)) { planSheet = null; return }
        const at = document.activeElement
        if (at && planSheet.el.contains(at) && at.matches('input[type=text], input[type=number], input[type=range], select')) return
        planSheet.body().innerHTML = planSettingsHTML()
      }
      // Panel of a selected hub (since 0.40): a marker only – it has a place and a floor, and it joins groups like a
      // device (since 0.40.1).
      function hubPanelHTML(h) {
        return `<div class="fp-panel"><div class="row between"><div><b>${HO.esc(h.name)}</b><div class="small muted">${HO.esc(h.room)}</div></div>
          <button class="btn sm" data-act="unplace">Vom Plan nehmen</button></div>
          ${levels().length > 1 ? `<label class="field mt12"><span>Stockwerk</span><select data-f="devfloor">${levels().slice().reverse().map(f =>
            `<option value="${HO.esc(f.id)}" ${f === st.plan.floor ? 'selected' : ''}>${HO.esc(floorLabel(f))}</option>`).join('')}</select></label>` : ''}
          <p class="small muted m0 mt10">${h.core ? 'Die Marke zeigt, wo ComfyOS steht.' : 'Die Marke zeigt, wo dieser Hub steht.'}
            In der Ansicht „Spatial“ laufen die Datenwege der Geräte hierher. Auf ein Gerät oder einen anderen Hub ziehen = Gruppe bilden.</p></div>`
      }
      // The hub a device hangs on in the view "Spatial" (since 0.40): by itself the one of its plugin, else ComfyOS –
      // here another one can be chosen (`tethers` of the plan). Only offered when there is a choice.
      function tetherHTML(d) {
        const hubs = st.devices.filter(x => x.hub)
        if (hubs.length < 2) return ''
        const tied = (st.plan.tethers || {})[d.id], auto = hubs.find(h => h.id === HO.hubs.of(d, null, hubs))
        return `<label class="field mt12"><span>Hängt an</span><select data-f="devtether">
          <option value="">Automatisch (${HO.esc(auto ? auto.name : 'ComfyOS')})</option>${hubs.map(h =>
            `<option value="${HO.esc(h.id)}" ${tied === h.id ? 'selected' : ''}>${HO.esc(h.name)}</option>`).join('')}</select>
          <span class="hint">Der Hub, zu dem der Datenweg dieses Geräts in der Ansicht „Spatial“ läuft.</span></label>`
      }
      // Tie a device to a hub of its own choice; an empty choice lets it hang on the hub of its plugin again.
      function setTether(id, hub) {
        const map = Object.assign({}, st.plan.tethers)
        if (hub && HO.hubs.is(hub)) map[id] = hub; else delete map[id]
        st.plan.tethers = map
      }
      // Draw the toolbar and the panel of the editor: tools, the settings of the selection and the unplaced devices.
      // While a wall or a deck is drawn, "Fertig", "Punkt zurück" and "Abbrechen" lie over the usual buttons, which
      // stay in place invisibly (.fp-toolset.drawing): the toolbar keeps its height and the plan does not jump away
      // under the finger.
      function renderTools() {
        pills.legend(heatOn(), st.heatRange)
        tools.classList.toggle('hidden', !st.editing)
        el.classList.toggle('fp-editing', st.editing)
        side.classList.toggle('hidden', !st.editing)
        hintBar.classList.toggle('hidden', !st.editing)
        trayBox.classList.toggle('hidden', !st.editing)
        wrap.classList.toggle('view', !st.editing)
        if (lab && (!st.editing || !labAllowed())) { lab.close(); return }
        if (!st.editing) return
        if (lab) lab.below(underground())
        const drawing = st.draft && st.draft.kind === 'wall' && st.draft.pts.length
        tools.innerHTML = `
          <div class="fp-toolscroll"><div class="seg">${TOOLS.map(([id, ic, l]) => `<button data-tool="${id}" class="${st.tool === id ? 'active' : ''}">${HO.icon(ic, 'sm')} ${l}</button>`).join('')}</div></div>
          <div class="row wrap g8 fp-toolset ${drawing ? 'drawing' : ''}">${drawing ? `<div class="row g8 fp-drawbar"><button class="btn sm primary" data-act="finish">${HO.icon('check', 'sm')} Fertig</button>
            <button class="btn sm" data-act="undo">Punkt zurück</button><button class="btn sm ghost" data-act="cancel">Abbrechen</button></div>` : ''}
          <span class="row g2"><button class="btn sm" data-act="histundo" title="Rückgängig (Strg+Z)" aria-label="Rückgängig" ${undoStack.length ? '' : 'disabled'}>${HO.icon('undo', 'sm')}</button><button class="btn sm" data-act="histredo" title="Wiederholen (Strg+Y)" aria-label="Wiederholen" ${redoStack.length ? '' : 'disabled'}>${HO.icon('redo', 'sm')}</button></span>
          <button class="btn sm ${gridSnap ? 'on' : ''}" data-act="gridsnap" aria-pressed="${gridSnap}" title="Am Raster einrasten">${HO.icon('grid', 'sm')} Raster</button>
          ${st.plan.walls.length ? `<button class="btn sm" data-act="selall" title="Ganzen Grundriss samt Geräten auswählen (Strg+A)">${HO.icon('maximize', 'sm')} Alles</button>` : ''}
          ${allRooms().length || !st.rooms.some(r => r.room_id) ? '' : `<button class="btn sm" data-act="autorooms" title="Für jeden vorhandenen Raum ein Rechteck anlegen und die Geräte hineinsetzen">${HO.icon('wand', 'sm')} ${HO.roomHub() ? 'Räume aus ' + HO.esc(HO.roomHub()) : 'Räume automatisch anlegen'}</button>`}
          <button class="btn sm" data-act="autoplace" title="Geräte, die noch nicht platziert sind, in ihre Räume setzen">${HO.icon('wand', 'sm')} Geräte verteilen</button>
          ${opts.onRooms ? `<button class="btn sm" data-act="rooms" title="Räume anlegen, umbenennen, löschen" aria-haspopup="dialog">${HO.icon('layers', 'sm')} Räume</button>` : ''}
          <button class="btn sm" data-act="plansettings" title="Zeichenfläche, Name und Adresse, Wetter, Schatten, Heatmap" aria-haspopup="dialog">${HO.icon('settings', 'sm')} Einstellungen</button>
          ${labAllowed() ? `<button class="btn sm ${lab ? 'on' : ''}" data-act="fxlab" aria-pressed="${!!lab}" title="Wetter, Tageszeit und Licht ausprobieren – nur zur Ansicht">${HO.icon('eye', 'sm')} Effekte testen</button>` : ''}</div>
          ${floorBarHTML()}`
        const db = devById(), it = selItem()
        const unplaced = st.devices.filter(d => !isPlaced(d.id)).sort((a, b) => HO.byName(a.room + a.name, b.room + b.name))
        let panel = ''
        if (st.msel.length) {
          const cnt = t => st.msel.filter(x => x.type === t).length
          const parts = [['room', 'Raum', 'Räume'], ['wall', 'Wand', 'Wände'], ['open', 'Element', 'Elemente'], ['deck', 'Balkon', 'Balkone'], ['stair', 'Treppe', 'Treppen'], ['dev', 'Gerät', 'Geräte'], ['group', 'Gruppe', 'Gruppen'], ['load', 'Objekt', 'Objekte']]
            .map(([t, one, many]) => [cnt(t), one, many]).filter(([n]) => n).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
          panel = `<div class="fp-panel"><div class="row between"><h4>Auswahl</h4><div class="row">
              <button class="btn sm ghost" data-act="selnone">Aufheben</button>
              <button class="btn sm danger" data-act="delete">${HO.icon('trash', 'sm')} Löschen</button></div></div>
            <p class="small m0 mt8">${parts.join(' · ')}</p>
            <p class="small muted m0 mt8">Im Rahmen ziehen verschiebt alles. Ecken skalieren gleichmäßig (Umschalt = frei), Seitenmitten nur in eine Richtung.
              Gerätesymbole behalten ihre Größe und bleiben an ihrer Stelle im Raum; Geräte in ausgewählten Räumen wandern mit.</p></div>`
        } else if (st.sel && st.sel.type === 'room' && it) {
          const ro = st.rooms.filter(x => x.room_id && !String(x.room_id).startsWith('plan:')).sort((a, b) => HO.byName(a.name, b.name))
          const hub = HO.roomHub()      // who manages the rooms (e.g. "Home Base"); without a hub there is nothing to link
          panel = `<div class="fp-panel"><div class="row between"><h4>Raum</h4>
              <button class="btn sm danger" data-act="delete" title="Die Wände entfernen, die nur diesen Raum umschließen">${HO.icon('trash', 'sm')} Löschen</button></div>
            <label class="field mt10" ${hub || ro.length ? '' : 'hidden'}><span>Verknüpfter Raum${hub ? ' (' + HO.esc(hub) + ')' : ''}</span>
              <select data-f="link"><option value="">${hub ? '— neu (wird dort angelegt) —' : '— keiner —'}</option>${ro.map(o => {
                const taken = allRooms().some(x => x.id !== it.id && x.room_id === o.room_id)   // on any floor
                return `<option value="${HO.esc(o.room_id)}" ${o.room_id === it.room_id ? 'selected' : ''} ${taken ? 'disabled' : ''}>${HO.esc(o.name)} (${o.devices} Geräte)${taken ? ' – schon verknüpft' : ''}</option>`
              }).join('')}</select>
              <span class="hint">Vorhandenen Raum übernehmen: hier auswählen. Verknüpfte Räume zeigen ihre Durchschnittstemperatur; „Geräte verteilen“ setzt deren Geräte hinein.</span></label>
            <label class="field"><span>Name${it.room_id ? ' (gilt in ganz ComfyOS)' : ''}</span><input type="text" data-f="name" maxlength="40" value="${HO.esc(roomLabel(it))}"></label>
            <p class="small muted m0 mt10">Die Form ergibt sich aus den Wänden – zum Ändern eine Wand antippen. Ein neuer Raum: Werkzeug „Raum“ und ein Rechteck aufziehen.</p></div>`
        } else if (st.sel && st.sel.type === 'wall' && it) {
          const bent = it.bend.some(Boolean)
          panel = `<div class="fp-panel"><div class="row between"><h4>Wand</h4><div class="row">
              ${bent ? `<button class="btn sm" data-act="straighten">Begradigen</button>` : ''}
              <button class="btn sm danger" data-act="delete">${HO.icon('trash', 'sm')} Löschen</button></div></div>
            <p class="small muted m0 mt10">Punkte ziehen (verbundene Wände ziehen mit) · Mitte ziehen = Bogen · Mitte doppelt antippen = neuer Punkt · Punkt doppelt antippen = löschen</p></div>`
        } else if (st.sel && st.sel.type === 'stair' && it) {
          panel = `<div class="fp-panel"><div class="row between"><h4>Treppe</h4>
              <button class="btn sm danger" data-act="delete">${HO.icon('trash', 'sm')} Löschen</button></div>
            <div class="row wrap g8 mt10"><span class="small muted">Breite</span>
              <button class="btn sm" data-act="stairwidth" data-v="-1" title="Schmaler" aria-label="Schmaler" ${it.width <= STAIR_MIN ? 'disabled' : ''}>${HO.icon('minus', 'sm')}</button>
              <b class="fp-symsize">${String(it.width).replace('.', ',')}</b>
              <button class="btn sm" data-act="stairwidth" data-v="1" title="Breiter" aria-label="Breiter" ${it.width >= STAIR_MAX ? 'disabled' : ''}>${HO.icon('plus', 'sm')}</button>
              <button class="btn sm" data-act="stairflip" title="Unten und oben tauschen">${HO.icon('flip', 'sm')} Richtung</button></div>
            <p class="small muted m0 mt10">Ziehen verschiebt · Enden ziehen = Länge und Richtung · „Richtung“ tauscht unten und oben.</p>
            <p class="small muted m0 mt8">Im Stockwerk darüber erscheint an derselben Stelle der Abgang. In der Ansicht wechselt Antippen der Treppe das Stockwerk.</p></div>`
        } else if (st.sel && st.sel.type === 'deck' && it) {
          panel = `<div class="fp-panel"><div class="row between"><h4>Balkon / Terrasse</h4><div class="row">
              ${it.bend.some(Boolean) ? `<button class="btn sm" data-act="straighten">Begradigen</button>` : ''}
              <button class="btn sm danger" data-act="delete">${HO.icon('trash', 'sm')} Löschen</button></div></div>
            <div class="field mt10"><span>Boden</span><div class="seg">${[['', 'Holz'], ['tiles', 'Fliesen'], ['plain', 'Glatt']].map(([key, label]) =>
              `<button data-act="decksurface" data-v="${key}" class="${(it.surface || '') === key ? 'active' : ''}">${label}</button>`).join('')}</div></div>
            <p class="small muted m0 mt10">Fläche ziehen = verschieben · Punkte ziehen (rasten an Wänden ein) · Mitte ziehen = Bogen · Mitte doppelt antippen = neuer Punkt · Punkt doppelt antippen = löschen</p>
            <p class="small muted m0 mt8">Die Fläche liegt außen: Wettereffekte ziehen darüber hinweg, Pfützen bleiben am Boden daneben.</p></div>`
        } else if (st.sel && st.sel.type === 'open' && it) {
          const rad = it.type === 'radiator'
          const here = dockedDevices(it, db), full = dockedIds(it).length >= MAX_DOCKED
          const links = st.devices.filter(d => dockTypes(d).includes(it.type) && !dockedIds(it).includes(d.id)).sort((a, b) => HO.byName(a.room + a.name, b.room + b.name))
          panel = `<div class="fp-panel"><div class="row between"><div class="seg">
              ${['window', 'door', 'passage', 'radiator'].map(k => `<button data-act="otype" data-v="${k}" class="${it.type === k ? 'active' : ''}">${HO.icon(k === 'window' ? 'contact' : k, 'sm')} ${OPEN_LABEL[k]}</button>`).join('')}</div>
              <button class="btn sm danger" data-act="delete">${HO.icon('trash', 'sm')}</button></div>
            ${it.type === 'passage' ? '' : `<div class="row wrap mt10">
              <button class="btn sm" data-act="oswap" title="Links/rechts spiegeln">${HO.icon('mirror', 'sm')} Spiegeln</button>
              ${it.type === 'window' && roomSideOf(it) ? '' : `<button class="btn sm" data-act="oside" title="Auf die andere Wandseite">${HO.icon('flip', 'sm')} Wandseite</button>`}</div>
            <p class="small muted m0 mt8">Ziehen verschiebt entlang der Wand · über die Wand ziehen = andere Seite · Enden ziehen = Breite</p>`}
            ${it.type === 'passage' ? `<p class="small muted m0 mt10">Ziehen verschiebt entlang der Wand · Enden ziehen = Breite</p>` : `
            <div class="field mt12"><span>Angedockte Geräte</span>
              <div class="fp-gm">${here.map(d => `<div class="row between"><span class="row">${HO.icon(d.kind, 'sm')}${HO.esc(d.name)}</span>
                <button class="btn sm" data-act="oundock" data-v="${HO.esc(d.id)}">Lösen</button></div>`).join('') || '<span class="small muted">Noch keines.</span>'}</div></div>
            ${full ? `<p class="small muted m0 mt8">Mehr als ${MAX_DOCKED} Geräte passen nicht an ein Element.</p>` : `
            <label class="field"><span>${rad ? 'Thermostat andocken' : 'Kontakt oder Rollladen andocken'}</span><select data-f="odev"><option value="">— wählen —</option>
              ${links.map(d => { const at = floorOf(d.id); return `<option value="${HO.esc(d.id)}">${HO.esc(d.name)} · ${HO.esc(d.room)}${at && at !== st.plan.floor ? ' (steht in „' + HO.esc(floorShort(at)) + '“)' : ''}</option>` }).join('')}</select>
              <span class="hint">${rad ? 'Heizt ein Thermostat, wird der Heizkörper hervorgehoben.' : `Ist ein Kontakt offen, wird ${it.type === 'door' ? 'die Tür' : 'das Fenster'} im Plan markiert.`}
                Mehrere Geräte liegen als Punkte nebeneinander.</span></label>`}`}</div>`
        } else if (st.sel && st.sel.type === 'group' && it) {
          panel = `<div class="fp-panel"><div class="row between"><h4>Gruppe</h4><button class="btn sm" data-act="gdissolve">Auflösen</button></div>
            <label class="field mt10"><span>Name</span><input type="text" data-f="gname" maxlength="40" placeholder="Gruppe" value="${HO.esc(it.name)}"></label>
            ${symbolPicker(it.icon, 'Raute mit Anzahl', HO.icon('grid'), true)}
            ${scalable(it) ? symbolControlsHTML(symbolBox(it, 1 / st.ppu)) : ''}
            <div class="fp-gm">${it.members.map(id => db[id] ? `<div class="row between"><span class="row">${HO.icon(db[id].kind, 'sm')}${HO.esc(db[id].name)}</span>
              <button class="btn sm" data-act="gout" data-v="${HO.esc(id)}">Herauslösen</button></div>` : '').join('')}</div>
            <p class="small muted m0 mt10">Gerät auf die Gruppe ziehen = hinzufügen · Herauslösen = wieder einzeln platzieren.</p></div>`
        } else if (st.sel && st.sel.type === 'load' && it) {
          panel = loadPanelHTML(it, db)
        } else if (st.sel && st.sel.type === 'dev') {
          const d = db[st.sel.id], entry = st.plan.devices[st.sel.id] || {}, box = d && !dockedTo(d.id) && symbolBox(entry, 1 / st.ppu)
          if (d && d.hub) panel = hubPanelHTML(d)
          else if (d) panel = `<div class="fp-panel"><div class="row between"><div><b>${HO.esc(d.name)}</b><div class="small muted">${HO.esc(d.room)} · ${HO.esc(HO.kindLabel[d.kind] || '')}</div></div>
            <button class="btn sm" data-act="unplace">Vom Plan nehmen</button></div>
            ${dockedTo(d.id) ? '' : symbolPicker(HO.planSymbols[entry.furniture] ? entry.furniture : '', 'Standard', HO.icon(d.kind), false)}
            ${box ? symbolControlsHTML(box) : ''}
            ${levels().length > 1 ? `<label class="field mt12"><span>Stockwerk</span><select data-f="devfloor">${levels().slice().reverse().map(f =>
              `<option value="${HO.esc(f.id)}" ${f === st.plan.floor ? 'selected' : ''}>${HO.esc(floorLabel(f))}</option>`).join('')}</select>
              <span class="hint">Ein anderes Stockwerk wählen = das Gerät zieht dorthin um und steht dort frei an derselben Stelle.</span></label>` : ''}
            ${tetherHTML(d)}
            ${d.room_pending ? `<p class="small m0 mt10 c-warn">${HO.esc(HO.roomHub() || 'Hub')}: noch in „${HO.esc(d.hb_room || 'kein Raum')}“ – Übertragen unter dem Grundriss.</p>` : ''}
            <p class="small muted m0 mt10">In einen anderen Raum ziehen = Gerät diesem Raum zuordnen.
              ${dockTypes(d).length ? (d.kind === 'thermostat' ? ' Auf einen Heizkörper ziehen = andocken, der Heizkörper strahlt dann in der Heatmap.' : ' Auf ein Fenster oder eine Tür ziehen = andocken – auch neben ein Gerät, das dort schon sitzt.') : ''}
              ${dockedTo(d.id) ? ' <b>Angedockt</b> – das Gerät sitzt als Punkt am Element. Entlang des Elements ziehen = verschieben, er rastet an den Enden und in der Mitte ein (Umschalttaste = frei); zum Lösen den Punkt wegziehen.' : ' Auf ein anderes Gerät ziehen = Gruppe bilden.'}</p></div>`
        }
        // the panel of the same selection is not rebuilt while somebody types in one of its text fields: fresh data
        // (a linked room renamed a moment ago comes back from the server) would take the caret away mid-word
        const key = st.sel ? st.sel.type + ':' + st.sel.id : '', at = document.activeElement
        const typing = key === panelFor && at && side.contains(at) && at.matches('input[type=text], textarea')
        if (!typing) side.innerHTML = panel
        side.classList.toggle('empty', !panel)
        // the panel floats over the plan (wide screen): on the side away from the last press, decided once per
        // selection so that it does not jump while something is dragged; never taller than the plan
        if (key !== panelFor) { panelFor = key; side.classList.toggle('left', pressAt > 0.55) }
        side.style.maxHeight = Math.max(200, wrap.clientHeight - 24) + 'px'
        // the hint of the tool in use: one quiet line right below the plan, always in the same place
        const linked = new Set(allRooms().map(r => r.room_id).filter(Boolean))
        const missing = st.tool === 'select' && st.plan.rooms.length ? st.rooms.filter(r => r.room_id && !String(r.room_id).startsWith('plan:') && !linked.has(r.room_id)) : []
        HO.setHTML(hintBar, `<div class="fp-hint">${HO.icon('info', 'sm')}<span>${HINTS[st.tool]}</span></div>
          ${missing.length ? `<div class="fp-hint">${HO.icon('map', 'sm')}<span>Noch nicht im Grundriss: <b>${missing.map(r => HO.esc(r.name)).join(', ')}</b>. Raum im Plan antippen und unter „Verknüpfter Raum“ auswählen.</span></div>` : ''}`)
        // bar right below the plan (one line, swipe sideways – like the nodes in the flow editor)
        renderTray(unplaced)
        syncPlanSheet()
      }
      // The bar right below the plan (one line each, swipe sideways – like the nodes in the flow editor): devices that are
      // not placed, and – since 0.35.1, only when there are some – boards of the pinboard that hang on no Objekt.
      function renderTray(unplaced) {
        if (!unplaced) unplaced = st.devices.filter(d => !isPlaced(d.id)).sort((a, b) => HO.byName(a.room + a.name, b.room + b.name))
        const boards = unlinkedBoards(), rows = trayBox.querySelectorAll('.chips')
        const scrolled = [0, 1].map(i => (rows[i] || {}).scrollLeft || 0)
        const armedBoard = !!(st.armed && st.armed.board)
        trayBox.innerHTML = `<div class="row between fp-tray-head"><h4>Nicht platziert (${unplaced.length})</h4>
          ${st.armed && !armedBoard ? `<span class="badge accent">Jetzt auf den Plan tippen</span>` : unplaced.length ? `<span class="small muted">antippen oder auf den Plan ziehen</span>` : ''}</div>
          <div class="chips scroll">${unplaced.map(d => `<button type="button" class="chip ${st.armed === d.id ? 'armed' : ''}" data-arm="${HO.esc(d.id)}" aria-pressed="${st.armed === d.id}">${HO.icon(d.kind, 'sm')}${HO.esc(d.name)} <span class="muted">· ${HO.esc(d.room)}</span></button>`).join('') || '<span class="muted small">Alle Geräte sind platziert.</span>'}</div>
          ${boards.length ? `<div class="row between fp-tray-head mt10"><h4>Nicht verknüpft (${boards.length})</h4>
            ${armedBoard ? `<span class="badge accent">Jetzt ein Objekt antippen</span>` : `<span class="small muted">auf ein Objekt ziehen</span>`}</div>
          <div class="chips scroll">${boards.map(b => `<button type="button" class="chip ${armedBoard && st.armed.board === b.id ? 'armed' : ''}" data-arm-board="${HO.esc(b.id)}" aria-pressed="${armedBoard && st.armed.board === b.id}">${HO.icon(HO.memos.icon(b), 'sm')}${HO.esc(b.name)}</button>`).join('')}</div>` : ''}`
        trayBox.querySelectorAll('.chips').forEach((row, i) => { if (scrolled[i]) row.scrollLeft = scrolled[i]; HO.fadeEdges(row) })
      }
      const render = () => { renderSVG(); renderTools() }

      /* ---------- Snapping: grid, wall points, walls */
      function toPlan(e) {
        const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY
        const p = pt.matrixTransform(svg.getScreenCTM().inverse())
        return [clamp(p.x, 0, st.plan.width), clamp(p.y, 0, st.plan.height)]
      }
      const clampPt = q => [r3(clamp(q[0], 0, st.plan.width)), r3(clamp(q[1], 0, st.plan.height))]
      // All straight wall pieces – what windows, doors and radiators can sit on (`walls`: of another floor, for snapping).
      function straightEdges(skip, walls = st.plan.walls) {
        const out = []
        for (const w of walls) for (let i = 0; i < w.pts.length - 1; i++) {
          if (w.bend[i] || (skip && skip.some(s => s.w === w && (s.i === i || s.i === i + 1)))) continue
          out.push({ a: w.pts[i], b: w.pts[i + 1], w, i })
        }
        return out
      }
      // skip: list {w, i} of points being dragged right now (do not snap to itself)
      function snapPt(p, { from = null, skip = null, free = false } = {}) {
        // the neighbouring floor that shines through: its corners and walls catch points too (can be switched off)
        const near = floorSnap && !free ? neighbour() : null
        if (!free) {
          let best = null, bd = VSNAP
          for (const w of st.plan.walls.concat(st.plan.decks)) w.pts.forEach((q, i) => {
            if (skip && skip.some(s => s.w === w && s.i === i)) return
            const d = dist(p, q); if (d < bd) { bd = d; best = q }
          })
          if (near) for (const w of near.walls.concat(near.decks)) for (const q of w.pts) { const d = dist(p, q); if (d < bd) { bd = d; best = q } }
          if (st.draft && st.draft.pts) st.draft.pts.forEach(q => { const d = dist(p, q); if (d < bd) { bd = d; best = q } })
          if (best) return [...best]
        }
        if (from) {   // 45°-Schritte
          const dx = p[0] - from[0], dy = p[1] - from[1], len = Math.hypot(dx, dy), ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
          return clampPt([snap(from[0] + Math.cos(ang) * len), snap(from[1] + Math.sin(ang) * len)])
        }
        if (!free) {   // onto a wall (T junction): grid point on the wall, otherwise the foot of the perpendicular
          const g = clampPt([snap(p[0]), snap(p[1])])
          let best = null
          for (const e of straightEdges(skip).concat(near ? straightEdges(null, near.walls) : [])) {
            const pr = project(p, e.a, e.b)
            if (pr.d < WSNAP && (!best || pr.d < best.d)) best = { ...pr, e }
          }
          if (best) return project(g, best.e.a, best.e.b).d < 0.02 ? g : clampPt(best.q)
          return g
        }
        return clampPt([snap(p[0]), snap(p[1])])
      }
      // The straight wall piece closest to the point (within the snapping distance).
      function nearestEdge(p) {
        let best = null
        for (const e of straightEdges()) {
          const pr = project(p, e.a, e.b)
          if (pr.d < ESNAP && (!best || pr.d < best.d)) best = { ...e, ...pr }
        }
        return best
      }
      function onEdge(e, t) {   // point on a wall (grid along the wall)
        const L = dist(e.a, e.b), s = clamp(snap(t * L), 0, L)
        return clampPt([e.a[0] + (e.b[0] - e.a[0]) * s / L, e.a[1] + (e.b[1] - e.a[1]) * s / L])
      }
      function edgeSnap(p) {
        const e = nearestEdge(p)
        return e ? { p: onEdge(e, e.t), edge: { a: e.a, b: e.b } } : { p: snapPt(p, { free: true }), edge: null }
      }
      // side of a wall on which a room lies (doors open inwards, radiators sit inside)
      function roomSide(a, b) {
        const L = dist(a, b) || 1, m = midOf(a, b), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]
        const probe = k => [m[0] + n[0] * k, m[1] + n[1] * k]
        const fs = faces(), inA = fs.some(f => inside(f.poly, probe(0.4))), inB = fs.some(f => inside(f.poly, probe(-0.4)))
        return inA || !inB ? 1 : -1
      }

      // doors/windows/radiators remember their wall edge and move along when it is moved
      function attachOpenings() {
        const out = []
        for (const o of st.plan.openings) {
          const m = midOf(o.a, o.b)
          for (const e of straightEdges()) {
            if (project(o.a, e.a, e.b).d > 0.05 || project(o.b, e.a, e.b).d > 0.05) continue
            const L = dist(e.a, e.b) || 1, dir = [(e.b[0] - e.a[0]) / L, (e.b[1] - e.a[1]) / L]
            out.push({ o, w: e.w, i: e.i, t: project(m, e.a, e.b).t, len: dist(o.a, o.b), sgn: ((o.b[0] - o.a[0]) * dir[0] + (o.b[1] - o.a[1]) * dir[1]) >= 0 ? 1 : -1 })
            break
          }
        }
        return out
      }
      // Take openings along when their wall moves: they keep position and length on the wall piece.
      function carryOpenings(att) {
        for (const c of att) {
          const a = c.w.pts[c.i], b = c.w.pts[c.i + 1]
          if (!a || !b) continue
          const L = dist(a, b) || 1, dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], m = [a[0] + (b[0] - a[0]) * c.t, a[1] + (b[1] - a[1]) * c.t]
          const h = Math.min(c.len, L) / 2 * c.sgn
          c.o.a = clampPt([m[0] - dir[0] * h, m[1] - dir[1] * h]); c.o.b = clampPt([m[0] + dir[0] * h, m[1] + dir[1] * h])
        }
      }
      // all wall points at the same place (corners/junctions) – are dragged together
      const jointAt = q => st.plan.walls.flatMap(w => w.pts.map((p, i) => dist(p, q) < EPS * 5 ? { w, i } : null).filter(Boolean))

      /* ---------- Bearbeitungsaktionen */
      function finishDraft(close) {
        const d = st.draft
        st.draft = null
        if (d && d.kind === 'wall' && d.deck) {
          // a balcony or terrace is always a closed area: three corners at least, the outline closes by itself
          if (d.pts.length < 3) { HO.toast('Ein Balkon braucht mindestens drei Ecken.', 'warn'); return render() }
          const deck = { id: uid('d'), pts: [...d.pts, [...d.pts[0]]], bend: d.pts.map(() => null) }
          st.plan.decks.push(deck)
          st.tool = 'select'; st.sel = { type: 'deck', id: deck.id }
          save()
          return render()
        }
        if (d && d.kind === 'wall') {
          const pts = close ? [...d.pts, [...d.pts[0]]] : d.pts
          if (pts.length >= 2) {
            const w = { id: uid('w'), pts, bend: pts.slice(1).map(() => null) }
            st.plan.walls.push(w)
            return changed()
          }
        }
        render()
      }
      // Set the next point of a new wall; a double tap or tapping the start closes the run.
      function addDraftPoint(p, e) {
        if (!st.draft || st.draft.kind !== 'wall') st.draft = { kind: 'wall', deck: st.tool === 'deck', pts: [], cur: null, lastAt: 0 }
        const d = st.draft, last = d.pts[d.pts.length - 1]
        const q = snapPt(p, { from: e.shiftKey && last ? last : null })
        const now = Date.now()
        if (last && now - d.lastAt < 380 && dist(q, last) < 0.3) return finishDraft()           // Doppeltippen
        if (d.pts.length >= 3 && dist(q, d.pts[0]) < VSNAP + 0.05) return finishDraft(true)     // close the run
        if (last && dist(q, last) < 0.05) return
        d.pts.push(q); d.cur = null; d.lastAt = now
        render()
      }
      // Delete a corner point of a wall; if less than a segment is left, the whole wall goes. A closed wall (a room drawn
      // with "Raum", a run closed with "Fertig": the last point repeats the first) stays closed – its first corner goes
      // with the closing point, like a corner of a deck; of a triangle the side away from the corner stays as a wall.
      function deleteVertex(w, i) {
        if (w.pts.length <= 2) return deleteSelection()
        const n = w.pts.length, closed = n >= 4 && dist(w.pts[0], w.pts[n - 1]) < EPS
        if (closed && (i === 0 || i === n - 1)) {
          w.pts.pop(); w.bend.pop()
          w.pts.shift(); w.bend.shift()
          if (w.pts.length >= 3) { w.pts.push([...w.pts[0]]); w.bend.push(null) }
          return changed()
        }
        w.pts.splice(i, 1)
        if (i === 0) w.bend.splice(0, 1)
        else if (i === n - 1) w.bend.splice(n - 2, 1)
        else { w.bend.splice(i, 1); w.bend[i - 1] = null }
        if (closed && w.pts.length === 3) {   // a triangle lost a corner: the two copies of its first point would remain
          if (i === 1) { w.pts.shift(); w.bend.shift() } else { w.pts.pop(); w.bend.pop() }
        }
        changed()
      }
      // The points of a deck at corner i: the corner itself, and for the first corner the closing point at the end too.
      const deckJoint = (deck, i) => i === 0 || i === deck.pts.length - 1 ? [{ w: deck, i: 0 }, { w: deck, i: deck.pts.length - 1 }] : [{ w: deck, i }]
      // Delete a corner of a deck; the outline stays closed. With three corners left the whole deck goes.
      function deleteDeckVertex(deck, i) {
        const n = deck.pts.length
        if (n <= 4) return deleteSelection()
        if (i === 0 || i === n - 1) {
          deck.pts.pop(); deck.bend.pop()
          deck.pts.shift(); deck.bend.shift()
          deck.pts.push([...deck.pts[0]]); deck.bend.push(null)
        } else { deck.pts.splice(i, 1); deck.bend.splice(i, 1); deck.bend[i - 1] = null }
        save(); render()
      }
      // Tapping the middle of a wall piece: a bend becomes straight again, a straight piece gets a new
      // corner point.
      function midAction(w, i) {
        const [a, b, c] = edgeOf(w, i)
        if (c) w.bend[i] = null
        else { w.pts.splice(i + 1, 0, clampPt(midOf(a, b, null))); w.bend.splice(i + 1, 0, null) }
        changed()
      }
      // Was this the second tap on the same element within 380 ms?
      function doubleTap(key) {
        const now = Date.now(), l = st.lastTap
        st.lastTap = { key, t: now }
        return !!(l && l.key === key && now - l.t < 380)
      }
      /* ---------- Multi-selection: move and scale.
         With a room or wall all wall points at the same place move along (rooms stay closed), doors/windows on
         fully moved edges are scaled along, on partly moved ones carried along. Device symbols never scale – only their
         position in the room (selected devices and all free devices/groups in selected rooms). */
      const vkey = (w, i) => w.id + ':' + i
      // Select everything: walls, rooms, openings, groups and free-standing devices.
      function selectAll() {
        st.sel = null
        st.msel = [...st.plan.walls.map(w => ({ type: 'wall', id: w.id })), ...st.plan.decks.map(d => ({ type: 'deck', id: d.id })),
          ...st.plan.stairs.map(t => ({ type: 'stair', id: t.id })),
          ...st.plan.rooms.map(r => ({ type: 'room', id: r.id })),
          ...st.plan.openings.map(o => ({ type: 'open', id: o.id })), ...st.plan.groups.map(g => ({ type: 'group', id: g.id })),
          ...Object.keys(st.plan.devices).filter(id => !dockedTo(id)).map(id => ({ type: 'dev', id })),
          ...st.plan.loads.map(l => ({ type: 'load', id: l.id }))]
        render()
      }
      // Add an element to the multi-selection or remove it from it (Shift/Ctrl+click).
      function toggleSel(type, id) {
        if (!st.msel.length && st.sel) st.msel = [{ ...st.sel }]
        st.sel = null
        const i = st.msel.findIndex(x => x.type === type && x.id === id)
        if (i >= 0) st.msel.splice(i, 1); else st.msel.push({ type, id })
        if (st.msel.length === 1) { st.sel = st.msel[0]; st.msel = [] }
        render()
      }
      // Select everything that lies entirely in the dragged frame.
      function selectRect(a, b) {
        const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1])
        const inR = p => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1
        const out = [
          ...st.plan.walls.filter(w => w.pts.every(inR)).map(w => ({ type: 'wall', id: w.id })),
          ...st.plan.decks.filter(d => d.pts.every(inR)).map(d => ({ type: 'deck', id: d.id })),
          ...st.plan.stairs.filter(t => inR(t.a) && inR(t.b)).map(t => ({ type: 'stair', id: t.id })),
          ...layout().filter(it => it.room && it.face.poly.every(inR)).map(it => ({ type: 'room', id: it.room.id })),
          ...st.plan.openings.filter(o => inR(o.a) && inR(o.b)).map(o => ({ type: 'open', id: o.id })),
          ...st.plan.groups.filter(g => inR([g.x, g.y])).map(g => ({ type: 'group', id: g.id })),
          ...Object.entries(st.plan.devices).filter(([id, q]) => !dockedTo(id) && inR([q.x, q.y])).map(([id]) => ({ type: 'dev', id })),
          ...st.plan.loads.filter(l => inR([l.x, l.y])).map(l => ({ type: 'load', id: l.id }))]
        st.sel = out.length === 1 ? out[0] : null
        st.msel = out.length > 1 ? out : []
      }
      // What moves with the multi-selection: corner points, bends, openings, devices and groups – also the walls
      // of selected rooms.
      function mselTargets() {
        const has = t => new Set(st.msel.filter(x => x.type === t).map(x => x.id))
        const ws = has('wall'), rs = has('room'), os = has('open'), ds = has('dev'), gs = has('group'), ks = has('deck')
        const V = new Map(), add = (w, i) => V.set(vkey(w, i), { w, i })
        for (const w of st.plan.walls) if (ws.has(w.id)) w.pts.forEach((_, i) => add(w, i))
        const lay = layout(), selFaces = lay.filter(it => it.room && rs.has(it.room.id)).map(it => it.face.poly)
        for (const poly of selFaces) for (const w of st.plan.walls) w.pts.forEach((q, i) => { if (poly.some(p => dist(p, q) < EPS * 5)) add(w, i) })
        for (const v of [...V.values()]) for (const j of jointAt(v.w.pts[v.i])) add(j.w, j.i)
        // selected decks move as a whole; they take no wall along (added after the joints of the walls)
        for (const d of st.plan.decks) if (ks.has(d.id)) d.pts.forEach((_, i) => add(d, i))
        const bends = []
        for (const w of st.plan.walls.concat(st.plan.decks)) w.bend.forEach((c, i) => { if (c && V.has(vkey(w, i)) && V.has(vkey(w, i + 1))) bends.push({ w, i }) })
        const opAff = new Set(), carry = []
        for (const c of attachOpenings()) {
          const a = V.has(vkey(c.w, c.i)), b = V.has(vkey(c.w, c.i + 1))
          if (a && b) opAff.add(c.o); else if (a || b) carry.push(c)
        }
        for (const o of st.plan.openings) if (os.has(o.id) && !carry.some(c => c.o === o)) opAff.add(o)
        const inSel = p => selFaces.some(poly => inside(poly, p))
        const devs = Object.keys(st.plan.devices).filter(id => !dockedTo(id) && (ds.has(id) || inSel([st.plan.devices[id].x, st.plan.devices[id].y])))
        const groups = st.plan.groups.filter(g => gs.has(g.id) || inSel([g.x, g.y]))
        // stairs: selected ones and those standing in a selected room
        const picked = has('stair'), stairs = st.plan.stairs.filter(t => picked.has(t.id) || inSel(midOf(t.a, t.b)))
        // loads (since 0.29): selected ones and those standing in a selected room – like free devices
        const ls = has('load'), loads = st.plan.loads.filter(l => ls.has(l.id) || inSel([l.x, l.y]))
        // fasten room anchors to the corners that move (along) – otherwise a deformed neighbouring room loses name and link
        const roomRefs = lay.filter(it => it.room).map(it => ({ room: it.room, refs: it.face.poly.map(p => jointAt(p)[0]).filter(Boolean) }))
        return { V: [...V.values()], bends, opAff: [...opAff], carry, devs, groups, stairs, loads, roomRefs }
      }
      // Frame around everything that belongs to the multi-selection – or null.
      function mselBox(T) {
        const pts = [...T.V.map(v => v.w.pts[v.i]), ...T.opAff.flatMap(o => [o.a, o.b]),
          ...T.devs.map(id => [st.plan.devices[id].x, st.plan.devices[id].y]), ...T.groups.map(g => [g.x, g.y]),
          ...T.stairs.reduce((list, t) => list.concat([t.a, t.b]), []), ...T.loads.map(l => [l.x, l.y])]
        return pts.length ? bbox(pts) : null
      }
      // Start moving or scaling the multi-selection: remember the starting position of all affected points.
      function mselStart(mode, p, extra = {}) {
        const T = mselTargets(), box = mselBox(T)
        if (!box) return false
        const O = { V: T.V.map(v => [...v.w.pts[v.i]]), bends: T.bends.map(b => [...b.w.bend[b.i]]), op: T.opAff.map(o => ({ a: [...o.a], b: [...o.b] })),
          dev: T.devs.map(id => [st.plan.devices[id].x, st.plan.devices[id].y]), grp: T.groups.map(g => [g.x, g.y]),
          stair: T.stairs.map(t => ({ a: [...t.a], b: [...t.b] })), load: T.loads.map(l => [l.x, l.y]) }
        st.drag = { mode, T, O, box, start: p, moved: false, ...extra }
        return true
      }
      // Recompute the multi-selection from its starting position (move, scale) – everything stays in the plan.
      function mselApply(d, f) {
        const { T, O } = d
        T.V.forEach((v, k) => { v.w.pts[v.i] = clampPt(f(O.V[k])) })
        T.bends.forEach((b, k) => { b.w.bend[b.i] = clampPt(f(O.bends[k])) })
        T.opAff.forEach((o, k) => { o.a = clampPt(f(O.op[k].a)); o.b = clampPt(f(O.op[k].b)) })
        carryOpenings(T.carry)
        T.devs.forEach((id, k) => { const q = clampPt(f(O.dev[k])); st.plan.devices[id] = { ...st.plan.devices[id], x: q[0], y: q[1] } })
        T.groups.forEach((g, k) => { const q = clampPt(f(O.grp[k])); g.x = q[0]; g.y = q[1] })
        T.stairs.forEach((t, k) => { t.a = clampPt(f(O.stair[k].a)); t.b = clampPt(f(O.stair[k].b)) })
        T.loads.forEach((l, k) => { const q = clampPt(f(O.load[k])); l.x = q[0]; l.y = q[1] })   // a load keeps its size, like a symbol
        for (const r of T.roomRefs) {
          const poly = r.refs.map(v => v.w.pts[v.i])
          if (poly.length >= 3) { const c = labelPoint(poly); r.room.x = r3(c[0]); r.room.y = r3(c[1]) }
        }
      }
      // drag a corner (nw/ne/sw/se) or a side centre (n/e/s/w); the opposite side stays, never beyond the edge of the plan
      function mselScale(d, p, free) {
        const b = d.box, c = d.c, W = st.plan.width, H = st.plan.height
        const hx = c.includes('e') || c.includes('w'), hy = c.includes('n') || c.includes('s')
        const ax = c.includes('w') ? b.x + b.w : b.x, ay = c.includes('n') ? b.y + b.h : b.y
        const cx = c.includes('w') ? b.x : b.x + b.w, cy = c.includes('n') ? b.y : b.y + b.h
        let q = [p[0] - d.off[0], p[1] - d.off[1]]
        if (gridSnap) q = [snap(q[0]), snap(q[1])]
        const spanX = cx - ax, spanY = cy - ay
        let sx = hx && Math.abs(spanX) > 1e-6 ? (q[0] - ax) / spanX : 1, sy = hy && Math.abs(spanY) > 1e-6 ? (q[1] - ay) / spanY : 1
        if (hx && hy && !free) {   // uniform: projection onto the diagonal
          const L2 = spanX * spanX + spanY * spanY
          sx = sy = L2 > 1e-9 ? ((q[0] - ax) * spanX + (q[1] - ay) * spanY) / L2 : 1
        }
        const limX = !hx || Math.abs(spanX) < 1e-6 ? Infinity : spanX > 0 ? (W - ax) / spanX : ax / -spanX
        const limY = !hy || Math.abs(spanY) < 1e-6 ? Infinity : spanY > 0 ? (H - ay) / spanY : ay / -spanY
        if (hx && hy && !free) sx = sy = clamp(sx, 0.1, Math.min(limX, limY))
        else { sx = clamp(sx, 0.1, limX); sy = clamp(sy, 0.1, limY) }
        mselApply(d, o => [ax + (o[0] - ax) * sx, ay + (o[1] - ay) * sy])
        d.moved = true
      }
      // Move the multi-selection, aligned to the grid and never beyond the edge of the plan.
      function mselMove(d, p) {
        const b = d.box, W = st.plan.width, H = st.plan.height
        const dx = clamp(snap(p[0] - d.start[0]), -b.x, W - b.x - b.w), dy = clamp(snap(p[1] - d.start[1]), -b.y, H - b.y - b.h)
        mselApply(d, o => [o[0] + dx, o[1] + dy])
        d.moved = d.moved || dx !== 0 || dy !== 0
      }
      // Before walls are deleted: the doors, windows and radiators on them go too – unless a wall that stays runs there
      // as well (two rooms drawn side by side each have their own wall on the shared side).
      function dropOpeningsOn(gone) {
        const on = (walls, p) => walls.some(w => { const pts = flatten(w); return pts.some((a, i) => i < pts.length - 1 && dist(a, p) + dist(p, pts[i + 1]) - dist(a, pts[i + 1]) < 0.05) })
        const rest = st.plan.walls.filter(w => gone.indexOf(w) < 0)
        st.plan.openings = st.plan.openings.filter(o => { const m = midOf(o.a, o.b); return !on(gone, m) || on(rest, m) })
      }
      // Delete everything selected; groups are dissolved.
      function deleteMulti() {
        const has = t => new Set(st.msel.filter(x => x.type === t).map(x => x.id))
        const ws = has('wall'), os = has('open'), ds = has('dev'), gs = has('group'), ks = has('deck')
        dropOpeningsOn(st.plan.walls.filter(w => ws.has(w.id)))
        st.plan.walls = st.plan.walls.filter(w => !ws.has(w.id))
        st.plan.decks = st.plan.decks.filter(d => !ks.has(d.id))
        const gone = has('stair')
        st.plan.stairs = st.plan.stairs.filter(t => !gone.has(t.id))
        st.plan.openings = st.plan.openings.filter(o => !os.has(o.id))
        const ls = has('load')
        st.plan.loads = st.plan.loads.filter(l => !ls.has(l.id))
        for (const id of ds) removeFrom(st.plan.floor, id)   // a docked device lets go of its element too
        for (const id of gs) dissolve(id)
        st.msel = []; st.sel = null
        changed()
      }

      // Delete the selected element. Rooms cannot be deleted – they arise from walls.
      // Does a wall run along one of these areas? Looked up a little to both sides of each of its straight pieces.
      function borders(w, polys) {
        const pts = flatten(w)
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1], len = dist(a, b)
          if (len < EPS) continue
          const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nx = -(b[1] - a[1]) / len * 0.2, ny = (b[0] - a[0]) / len * 0.2
          if (polys.some(poly => inside(poly, [m[0] + nx, m[1] + ny]) || inside(poly, [m[0] - nx, m[1] - ny]))) return true
        }
        return false
      }
      // Delete a room (since 0.40; before, one had to find and delete its walls): the walls that enclose only this room
      // go, together with the doors and windows on them. A wall it shares with a neighbour stays – the neighbour keeps
      // its shape. The devices stay where they are.
      function deleteRoom(room) {
        const lay = layout(), mine = room && lay.find(x => x.room && x.room.id === room.id)
        if (!mine) return
        const others = lay.filter(x => x !== mine).map(x => x.face.poly)
        const gone = st.plan.walls.filter(w => borders(w, [mine.face.poly]) && !borders(w, others))
        if (!gone.length) return HO.toast('Dieser Raum teilt alle Wände mit seinen Nachbarn – lösche die Wand, die ihn abtrennt.', 'warn', 5000)
        dropOpeningsOn(gone)
        st.plan.walls = st.plan.walls.filter(w => gone.indexOf(w) < 0)
        st.sel = null
        changed()
      }
      // Delete what is selected: several elements at once, a room with the walls that are its own, or one element.
      function deleteSelection() {
        if (st.msel.length) return deleteMulti()
        if (!st.sel) return
        if (st.sel.type === 'dev') removeFrom(st.plan.floor, st.sel.id)
        else if (st.sel.type === 'group') { dissolve(st.sel.id); save(); return render() }
        else if (st.sel.type === 'room') return deleteRoom(selItem())
        else {
          const key = st.sel.type === 'wall' ? 'walls' : st.sel.type === 'deck' ? 'decks' : st.sel.type === 'stair' ? 'stairs'
            : st.sel.type === 'load' ? 'loads' : 'openings'
          if (key === 'walls') dropOpeningsOn(st.plan.walls.filter(x => x.id === st.sel.id))
          st.plan[key] = st.plan[key].filter(x => x.id !== st.sel.id)
        }
        st.sel = null
        changed()
      }

      /* ---------- Zeiger */
      svg.addEventListener('pointerdown', e => {
        const p = toPlan(e), target = e.target.closest('[data-kind]')
        const kind = target && target.dataset.kind
        if (!st.editing) {
          // view: only trigger on release (viewTap) – swiping/scrolling over the plan no longer opens anything
          if (cam && !still) return
          // second finger during a tap = gesture, not a tap
          const now = Date.now(), multi = st.tap && st.tap.id !== e.pointerId && now - st.tap.t < TAP_MS
          st.tap = multi ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: now, target }
          return   // panning and zooming: camera gestures at the frame (further down)
        }
        downType = e.pointerType
        // only the main button edits: the right one opens the context menu (it must neither place an armed device nor
        // start a draft), the middle one does nothing
        if (e.pointerType === 'mouse' && e.button !== 0) return
        e.preventDefault()
        if (st.armed) { const arm = st.armed; st.armed = null; return placeArm(arm, p) }
        const tool = st.tool
        if (tool === 'wall' || tool === 'deck') {
          // The first point swaps the toolbar ("Fertig", "Abbrechen") and the plan shifts under the finger: the click
          // that belongs to this tap would then land on whatever lies there now – a tool, a device of the bar below –
          // and end the draft. It is swallowed.
          st.suppressClick = true
          setTimeout(() => { st.suppressClick = false }, 400)
          return addDraftPoint(p, e)
        }
        svg.setPointerCapture(e.pointerId)
        if (tool === 'room') {   // drag a rectangle: four walls at once, a room of its own (since 0.40)
          const from = snapPt(p)
          st.draft = { kind: 'rect', a: from, b: from }; st.drag = { mode: 'room-new' }; return
        }
        if (tool === 'stair' && !['stair', 'send'].includes(kind)) {   // drag from the lowest to the highest step
          const foot = snapPt(p, { free: true })
          st.draft = { kind: 'stair', a: foot, b: foot }; st.drag = { mode: 'stair-new' }; return
        }
        if (OPEN_LABEL[tool] && !['oend', 'open', 'dev'].includes(kind)) {   // on an element/a handle: edit instead of new
          const s = edgeSnap(p)
          st.draft = { kind: 'open', type: tool, a: s.p, b: s.p, edge: s.edge }; st.drag = { mode: 'open-new' }; return
        }
        const mod = e.shiftKey || e.ctrlKey || e.metaKey
        if (st.msel.length) {
          if (kind === 'mscale') {
            const c = target.dataset.c
            if (mselStart('mscale', p, { c })) {
              const b = st.drag.box
              st.drag.off = [p[0] - (c.includes('w') ? b.x : c.includes('e') ? b.x + b.w : p[0]),
                p[1] - (c.includes('n') ? b.y : c.includes('s') ? b.y + b.h : p[1])]
            }
            return
          }
          const b = st.mbox, pad = 10 / st.ppu
          if (!mod && b && p[0] >= b.x - pad && p[0] <= b.x + b.w + pad && p[1] >= b.y - pad && p[1] <= b.y + b.h + pad) { mselStart('mmove', p); return }
          if (!mod) st.msel = []   // outside the frame: lift the selection, then as usual
        }
        if (mod && ['wall', 'open', 'dev', 'group', 'room', 'deck', 'stair', 'load'].includes(kind) && target.dataset.id) return toggleSel(kind, target.dataset.id)
        // selecting
        const it = selItem()
        if ((kind === 'vtx' || kind === 'mid') && it) {
          const i = +target.dataset.i
          const isDeck = st.sel.type === 'deck'
          if (doubleTap(kind + i + it.id)) return kind !== 'vtx' ? midAction(it, i) : isDeck ? deleteDeckVertex(it, i) : deleteVertex(it, i)
          // a corner of a deck moves alone (with its closing point), a corner of a wall takes the connected walls along
          const joint = kind !== 'vtx' ? [] : isDeck ? deckJoint(it, i) : jointAt(it.pts[i])
          st.drag = { mode: kind, it, i, joint, att: attachOpenings(), moved: false }; return
        }
        if (kind === 'oend' && it) { st.drag = { mode: 'oend', it, end: target.dataset.end, moved: false }; return }
        if (kind === 'send' && it) { st.drag = { mode: 'send', it, end: target.dataset.end, moved: false }; return }
        if (kind === 'stair') {
          const stair = st.plan.stairs.find(x => x.id === target.dataset.id)
          st.sel = { type: 'stair', id: stair.id }
          st.drag = { mode: 'smove', it: stair, start: p, orig: { a: [...stair.a], b: [...stair.b] }, moved: false }
          return render()
        }
        if (kind === 'symscale' && symEntry()) {
          // frame of a plan symbol (a device, a load or a group): the corner sets the size by its distance to the centre, a side
          // the width or the height by the distance along the turned axis of the symbol
          const e = symEntry(), c = target.dataset.c || 'se', box = symbolBox(e, 1 / st.ppu)
          const a = (box ? box.rot : 0) * Math.PI / 180, axis = c === 'e' ? [Math.cos(a), Math.sin(a)] : c === 's' ? [-Math.sin(a), Math.cos(a)] : null
          const along = q => axis ? Math.abs((q[0] - e.x) * axis[0] + (q[1] - e.y) * axis[1]) : dist(q, [e.x, e.y])
          const { size, stretch } = HO.planSymbolScale(symKey(e), e)
          st.drag = { mode: 'symscale', sel: { ...st.sel }, c, along, size, width: size * stretch, reach: Math.max(along(p), EPS), moved: false }
          return
        }
        if (kind === 'symrot' && symEntry()) {
          st.drag = { mode: 'symrot', sel: { ...st.sel }, moved: false }   // knob above the frame: turn the plan symbol
          return
        }
        if (tool === 'load' && kind !== 'load') return addLoad(p)       // tool "Objekt": a new one at this place
        if (kind === 'load') {
          const l = loadById(target.dataset.id)
          if (l) {
            st.sel = { type: 'load', id: l.id }
            st.drag = { mode: 'lmove', it: l, off: [p[0] - l.x, p[1] - l.y], moved: false }
            return render()
          }
        }
        if (kind === 'dev') {
          const id = target.dataset.id, o = dockedTo(id), dp = o && st.dockPos && st.dockPos.get(id)
          const pos = dp ? { x: dp.p[0], y: dp.p[1] } : st.plan.devices[id]
          st.sel = { type: 'dev', id }
          st.drag = { mode: 'dev', id, off: [p[0] - pos.x, p[1] - pos.y], moved: false, dock: o || null }
          return render()
        }
        if (kind === 'group') {
          const g = groupById(target.dataset.id)
          st.sel = { type: 'group', id: g.id }
          st.drag = { mode: 'gmove', it: g, off: [p[0] - g.x, p[1] - g.y], moved: false }
          return render()
        }
        if (kind === 'wall') {
          const w = st.plan.walls.find(x => x.id === target.dataset.id)
          st.sel = { type: 'wall', id: w.id }
          // connected points of other walls move along, so that rooms stay closed
          const joint = [...new Map(w.pts.flatMap(q => jointAt(q)).map(j => [j.w.id + ':' + j.i, j])).values()]
          st.drag = { mode: 'move', it: w, start: p, joint, orig: joint.map(j => [...j.w.pts[j.i]]), bend: clone(w.bend), att: attachOpenings(),
            bb: bbox(joint.map(j => j.w.pts[j.i])), moved: false }
          return render()
        }
        if (kind === 'deck') {
          // a balcony or terrace moves as a whole – like a wall, only that nothing is connected to it
          const deck = st.plan.decks.find(x => x.id === target.dataset.id)
          const joint = deck.pts.map((_, i) => ({ w: deck, i }))
          st.sel = { type: 'deck', id: deck.id }
          st.drag = { mode: 'move', it: deck, start: p, joint, orig: joint.map(j => [...j.w.pts[j.i]]), bend: clone(deck.bend), att: [],
            bb: bbox(deck.pts), moved: false }
          return render()
        }
        if (kind === 'open') {
          const o = st.plan.openings.find(x => x.id === target.dataset.id)
          st.sel = { type: 'open', id: o.id }
          st.drag = { mode: 'omove', it: o, start: p, orig: { a: [...o.a], b: [...o.b] }, moved: false }
          return render()
        }
        // room or empty area: dragging a frame = multi-selection; only tapping = choose the room or lift the selection
        st.drag = { mode: 'marquee', start: p, cur: p, room: kind === 'room' ? target.dataset.id || null : null, add: mod, moved: false }
      })
      // Set the selection: one element becomes the single selection, several the multi-selection (without duplicates).
      function setSelection(list) {
        const uniq = [...new Map(list.map(x => [x.type + ':' + x.id, x])).values()]
        st.sel = uniq.length === 1 ? uniq[0] : null
        st.msel = uniq.length > 1 ? uniq : []
      }

      // tapping in the view: device → details, window/door/radiator → linked device, load → the device it hangs on
      // (since 0.29) or the board of the pinboard it carries (since 0.35), room → room, otherwise background
      function viewTap(target) {
        const kind = target && target.dataset.kind
        // stairs change the floor: a staircase leads up, the stairwell of the floor below leads down
        if (kind === 'stair' || kind === 'stairwell') { stepFloor(kind === 'stair' ? 1 : -1); return }
        if (kind === 'dev') {
          const d = devById()[target.dataset.id]
          if (d && d.hub) return HO.hubs.sheet(d)
          if (d && opts.onDeviceClick) return opts.onDeviceClick(d)
        }
        else if (kind === 'load') {
          const l = loadById(target.dataset.id), board = boardOf(l)
          if (board) return HO.memos.sheet(board.id)   // the board it carries (since 0.35), e.g. the shopping list on the fridge
          const d = carrierOf(l, devById()); if (d && opts.onDeviceClick) return opts.onDeviceClick(d)
        } else if (kind === 'open') {
          // one docked device: its details; several: all of them together, like a group
          const o = st.plan.openings.find(x => x.id === target.dataset.id), list = o ? dockedDevices(o, devById()) : []
          if (list.length > 1 && opts.onGroupClick) return opts.onGroupClick({ id: 'open:' + o.id, name: OPEN_LABEL[o.type], members: list.map(d => d.id) }, list)
          if (list.length && opts.onDeviceClick) return opts.onDeviceClick(list[0])
        } else if (kind === 'group') {
          const g = groupById(target.dataset.id)
          if (g && opts.onGroupClick) return opts.onGroupClick(g, g.members.map(id => devById()[id]).filter(Boolean))
        } else if (kind === 'room') {
          const r = st.plan.rooms.find(x => x.id === target.dataset.id)
          if (r) {
            setFocus(r.id)
            if (opts.onRoomClick) return opts.onRoomClick({ ...r, key: roomKey(r), name: roomLabel(r) }, roomById()[roomKey(r)])
            return
          }
        }
        setFocus(null)
        if (opts.onBackgroundClick) opts.onBackgroundClick()
      }
      const TAP_MOVE = 8, TAP_MS = 650
      // A valid tap is noted on release and only executed with the following click –
      // that way the click does not hit the dialog backdrop that was just opened (iOS) and close it again.
      const armTap = target => { st.tapHit = { target, at: Date.now() } }
      svg.addEventListener('pointerup', e => {
        const tp = st.tap; st.tap = null
        if (!st.editing && (!cam || still) && tp && tp.id === e.pointerId && Date.now() - tp.t < TAP_MS) armTap(tp.target)
      })
      svg.addEventListener('pointercancel', () => { st.tap = null })   // the browser scrolls the page → not a tap
      wrap.addEventListener('click', () => {
        const h = st.tapHit; st.tapHit = null
        if (h && !st.editing && Date.now() - h.at < 700) viewTap(h.target)
      })

      svg.addEventListener('pointermove', e => {
        if (!st.editing) {
          if (st.tap && st.tap.id === e.pointerId && Math.hypot(e.clientX - st.tap.x, e.clientY - st.tap.y) > TAP_MOVE) st.tap = null
          return live ? undefined : hover(e)
        }
        const p = toPlan(e)
        if ((st.tool === 'wall' || st.tool === 'deck') && st.draft && st.draft.pts && st.draft.pts.length) {
          const last = st.draft.pts[st.draft.pts.length - 1]
          st.draft.cur = snapPt(p, { from: e.shiftKey ? last : null })
          return renderSVG()
        }
        const d = st.drag
        if (!d) return
        if (d.mode === 'marquee') {
          d.cur = p; d.moved = d.moved || dist(p, d.start) * st.ppu > 6
          if (d.moved) renderSVG()
          return
        }
        if (d.mode === 'mmove') { mselMove(d, p); return renderSVG() }
        if (d.mode === 'mscale') { mselScale(d, p, e.shiftKey); return renderSVG() }
        const W = st.plan.width, H = st.plan.height
        if (d.mode === 'stair-new') { st.draft.b = snapPt(p, { free: true }); return renderSVG() }
        if (d.mode === 'room-new') { st.draft.b = snapPt(p); return renderSVG() }
        if (d.mode === 'send') {
          // an end of a staircase moves freely: length and direction; it never gets shorter than a step and a half
          const q = snapPt(p, { free: true })
          if (dist(q, d.it[d.end === 'a' ? 'b' : 'a']) >= 0.75) { d.it[d.end] = q; d.moved = true }
          return renderSVG()
        }
        if (d.mode === 'smove') {
          const box = bbox([d.orig.a, d.orig.b])
          const dx = clamp(snap(p[0] - d.start[0]), -box.x, W - box.x - box.w), dy = clamp(snap(p[1] - d.start[1]), -box.y, H - box.y - box.h)
          d.it.a = [r3(d.orig.a[0] + dx), r3(d.orig.a[1] + dy)]; d.it.b = [r3(d.orig.b[0] + dx), r3(d.orig.b[1] + dy)]
          d.moved = d.moved || dx !== 0 || dy !== 0
          return renderSVG()
        }
        if (d.mode === 'open-new') {
          const dr = st.draft
          if (dr.edge) { const pr = project(p, dr.edge.a, dr.edge.b); dr.b = onEdge({ a: dr.edge.a, b: dr.edge.b }, pr.t) }
          else dr.b = snapPt(p, { free: true })
          if (dist(dr.a, dr.b) > 0.05) dr.side = roomSide(dr.a, dr.b)
        } else if (d.mode === 'vtx') {
          const q = snapPt(p, { skip: d.joint })
          for (const j of d.joint) j.w.pts[j.i] = [...q]
          carryOpenings(d.att); d.moved = true
        } else if (d.mode === 'mid') {
          const [a, b] = edgeOf(d.it, d.i)
          const straight = project(p, a, b).d < 0.15
          d.it.bend[d.i] = straight ? null : clampPt(ctrlFor(a, b, p)); d.moved = true
        } else if (d.mode === 'oend') {
          // move the end along its own direction (stays on the wall)
          const o = d.it, other = d.end === 'a' ? o.b : o.a, L = dist(o.a, o.b) || 1
          const dir = [(o[d.end][0] - other[0]) / L, (o[d.end][1] - other[1]) / L]
          const len = Math.max(0.25, snap((p[0] - other[0]) * dir[0] + (p[1] - other[1]) * dir[1]))
          o[d.end] = clampPt([other[0] + dir[0] * len, other[1] + dir[1] * len]); d.moved = true
        } else if (d.mode === 'move') {
          const bb = d.bb
          const dx = clamp(snap(p[0] - d.start[0]), -bb.x, W - bb.x - bb.w), dy = clamp(snap(p[1] - d.start[1]), -bb.y, H - bb.y - bb.h)
          d.joint.forEach((j, k) => { j.w.pts[j.i] = [r3(d.orig[k][0] + dx), r3(d.orig[k][1] + dy)] })
          d.it.bend = d.bend.map(c => c ? clampPt([c[0] + dx, c[1] + dy]) : null)
          carryOpenings(d.att); d.moved = dx !== 0 || dy !== 0 || d.moved
        } else if (d.mode === 'omove') {
          // move a door/window/radiator; snaps onto the nearest wall
          const o = d.it, L = dist(d.orig.a, d.orig.b), m0 = midOf(d.orig.a, d.orig.b)
          const m = [m0[0] + p[0] - d.start[0], m0[1] + p[1] - d.start[1]], e = nearestEdge(m)
          if (e) {
            const EL = dist(e.a, e.b), od = [d.orig.b[0] - d.orig.a[0], d.orig.b[1] - d.orig.a[1]]
            let dir = [(e.b[0] - e.a[0]) / EL, (e.b[1] - e.a[1]) / EL]
            if (dir[0] * od[0] + dir[1] * od[1] < 0) dir = [-dir[0], -dir[1]]   // Anschlag bleibt, wie er war
            const c = onEdge(e, e.t), half = Math.min(L, EL) / 2
            o.a = clampPt([c[0] - dir[0] * half, c[1] - dir[1] * half]); o.b = clampPt([c[0] + dir[0] * half, c[1] + dir[1] * half])
            // dragged over the wall -> onto the other side of the wall
            const v = [p[0] - c[0], p[1] - c[1]], s = -dir[1] * v[0] + dir[0] * v[1]
            if (Math.abs(s) > 0.2) o.side = s > 0 ? 1 : -1
          } else {
            const dx = snap(p[0] - d.start[0]), dy = snap(p[1] - d.start[1])
            o.a = clampPt([d.orig.a[0] + dx, d.orig.a[1] + dy]); o.b = clampPt([d.orig.b[0] + dx, d.orig.b[1] + dy])
          }
          d.moved = true
        } else if (d.mode === 'dev') {
          const raw = [clamp(p[0] - d.off[0], 0, W), clamp(p[1] - d.off[1], 0, H)]
          const nd = nearestDock(devById()[d.id], raw, d.dock)
          d.dock = nd ? nd.o : null
          if (!nd) undock(d.id)
          // close to a fitting element: dock at once (the dot appears centred at the element – clear feedback); at the
          // element it already hangs on it moves along it (since 0.29.1); dragged away: the bubble in the hand again
          if (nd) {
            const stays = dockedTo(d.id) === nd.o
            dock(d.id, nd.o)
            if (stays) slideDock(d.id, nd.o, raw, e.shiftKey)
          } else st.plan.devices[d.id] = { ...st.plan.devices[d.id], x: clamp(r3(raw[0]), 0, W), y: clamp(r3(raw[1]), 0, H) }
          d.merge = nd ? null : mergeTarget(d.id, raw)
          d.moved = true
        } else if (d.mode === 'symscale') {
          const e = symEntryOf(d.sel)
          const f = d.along(p) / d.reach
          if (e && d.c === 'e') setSymbolSides(e, d.width * f, null)
          else if (e && d.c === 's') setSymbolSides(e, d.width, d.size * f)
          else if (e) setSymbolSize(e, d.size * f)
          if (e) d.moved = true
        } else if (d.mode === 'symrot') {
          // the knob points to where the top of the symbol faces: whole degrees, near a multiple of 45° it snaps there,
          // with Shift it goes in steps of 15°
          const entry = symEntryOf(d.sel)
          if (entry && dist(p, [entry.x, entry.y]) > EPS) {
            const free = ((Math.round(Math.atan2(p[1] - entry.y, p[0] - entry.x) * 180 / Math.PI + 90) % 360) + 360) % 360
            const near = Math.round(free / SYMBOL_TURN) * SYMBOL_TURN
            const rot = (e.shiftKey ? Math.round(free / 15) * 15 : Math.abs(free - near) <= SYMBOL_SNAP ? near : free) % 360
            if (rot) entry.rot = rot; else delete entry.rot
            d.moved = true
          }
        } else if (d.mode === 'gmove' || d.mode === 'lmove') {      // a group or a load (since 0.29) moves freely
          d.it.x = clamp(r3(p[0] - d.off[0]), 0, W); d.it.y = clamp(r3(p[1] - d.off[1]), 0, H); d.moved = true
        }
        renderSVG()
      })

      // Finish a drag in the editor: evaluate the selection frame, dock the device, group it or assign it to a room,
      // save.
      const endDrag = () => {
        const d = st.drag
        st.drag = null
        if (!d) return
        if (d.mode === 'marquee') {
          if (d.moved) {
            const before = d.add ? (st.msel.length ? st.msel : st.sel ? [st.sel] : []) : []
            selectRect(d.start, d.cur)
            setSelection([...before, ...(st.msel.length ? st.msel : st.sel ? [st.sel] : [])])
          } else if (d.room) { st.sel = { type: 'room', id: d.room }; st.msel = [] }
          else if (!d.add) { st.sel = null; st.msel = [] }
          return render()
        }
        if (d.mode === 'mmove' || d.mode === 'mscale') { if (d.moved) changed(); else render(); return }
        if (d.mode === 'room-new') {
          const dr = st.draft
          st.draft = null
          if (!dr) return render()                              // the draft was cancelled meanwhile
          const x0 = Math.min(dr.a[0], dr.b[0]), x1 = Math.max(dr.a[0], dr.b[0]), y0 = Math.min(dr.a[1], dr.b[1]), y1 = Math.max(dr.a[1], dr.b[1])
          if (x1 - x0 < 1 || y1 - y0 < 1) return render()      // too small for a room: nothing happens
          st.plan.walls.push({ id: uid('w'), pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], bend: [null, null, null, null] })
          st.tool = 'select'
          return changed()
        }
        if (d.mode === 'stair-new') {
          const dr = st.draft
          st.draft = null
          if (dr && dist(dr.a, dr.b) >= 1) {
            const stair = { id: uid('s'), a: dr.a, b: dr.b, width: STAIR_WIDTH }
            st.plan.stairs.push(stair)
            st.tool = 'select'; st.sel = { type: 'stair', id: stair.id }
            save()
          }
          return render()
        }
        if (d.mode === 'open-new') {
          const dr = st.draft
          st.draft = null
          if (dr && dist(dr.a, dr.b) >= 0.3) {
            const o = { id: uid('o'), type: dr.type, a: dr.a, b: dr.b, side: roomSide(dr.a, dr.b), device_id: null }
            st.plan.openings.push(o); st.sel = { type: 'open', id: o.id }; save()
          }
          render()
        } else if (d.moved && ['vtx', 'mid', 'move'].includes(d.mode)) changed()
        else if (d.moved && d.mode === 'dev' && d.merge) mergeInto(d.id, d.merge)
        else if (d.moved && d.mode === 'gmove') { save(); render(); d.it.members.forEach(assignByPosition) }
        else if (d.moved) { save(); render(); if (d.mode === 'dev') assignByPosition(d.id) }
      }
      svg.addEventListener('pointerup', endDrag)
      svg.addEventListener('pointercancel', endDrag)

      /* ---------- Tooltip (Maus) */
      function hover(e) {
        if (e.pointerType !== 'mouse') return
        const m = svg.getScreenCTM(), base = wrap.getBoundingClientRect()   // holds with the camera (viewBox) too
        if (!m) return
        const rr = roomAt([(e.clientX - m.e) / m.a, (e.clientY - m.f) / m.d])
        setFocus(rr ? rr.id : null)
        const g = e.target.closest('.fp-dev, .fp-open')
        pointAt(g && g.classList.contains('fp-dev') ? g.dataset.kind + ':' + g.dataset.id : null)
        let d = null, pos = null
        const show = (q, html) => pills.tip(html, q[0] * m.a + m.e - base.left, q[1] * m.d + m.f - base.top - 6, !!(cam && opts.embed))
        if (g && g.dataset.kind === 'group') {
          const gr = groupById(g.dataset.id), ms = gr ? gr.members.map(id => devById()[id]).filter(Boolean) : []
          return gr && ms.length ? show([gr.x, gr.y], groupTip(gr.name, ms)) : pills.tip()
        }
        if (g && g.dataset.kind === 'load') {
          const l = loadById(g.dataset.id)
          return l ? show([l.x, l.y], loadTip(l, carrierOf(l, devById()))) : pills.tip()
        }
        if (g && g.classList.contains('fp-dev')) {
          d = devById()[g.dataset.id]
          const dp = st.dockPos && st.dockPos.get(g.dataset.id), q = st.plan.devices[g.dataset.id]
          pos = dp ? dp.p : q && [q.x, q.y]
        } else if (g) { const o = st.plan.openings.find(x => x.id === g.dataset.id); d = o && dockedDevices(o, devById())[0]; pos = o && midOf(o.a, o.b) }
        if (d && pos) show(pos, deviceTip(d)); else pills.tip()
      }
      svg.addEventListener('pointerleave', e => { pills.tip(); pointAt(null); if (e.pointerType === 'mouse') setFocus(null) })

      /* ---------- Drag & drop from "Nicht platziert" */
      let tray = null
      trayBox.addEventListener('pointerdown', e => {
        const chip = e.target.closest('[data-arm],[data-arm-board]')
        if (!chip || !st.editing || e.button > 0) return
        tray = { arm: armOf(chip), x: e.clientX, y: e.clientY, ghost: null, chip, touch: e.pointerType === 'touch', snap: null }
      })
      // A board dragged over the plan marks the Objekt it would snap onto (class merge, without drawing anew – looked up
      // on every move, so a plan drawn anew in between gets the mark back).
      function snapMark(l) {
        const old = svg.querySelector('.fp-load.merge'), now = l && svg.querySelector(`[data-kind="load"][data-id="${HO.esc(l.id)}"]`)
        if (old && old !== now) old.classList.remove('merge')
        if (now) now.classList.add('merge')
        tray.snap = l ? l.id : null
      }
      // Drag a device out of the bar: only after some distance does the image appear under the finger – on a touch device
      // only when dragging upwards, swiping sideways scrolls the bar.
      const trayMove = e => {
        if (!tray) return
        if (!tray.ghost) {
          const dx = e.clientX - tray.x, dy = e.clientY - tray.y
          if (Math.hypot(dx, dy) < 6) return
          // finger: swiping sideways scrolls through the bar; only dragging upwards (to the plan) takes the device along
          if (tray.touch && !(dy < 0 && Math.abs(dy) > Math.abs(dx))) { tray = null; return }
          tray.ghost = tray.chip.cloneNode(true); tray.ghost.classList.add('fp-ghost'); document.body.appendChild(tray.ghost)
          st.armed = null
        }
        e.preventDefault()
        tray.ghost.style.left = e.clientX + 'px'; tray.ghost.style.top = e.clientY + 'px'
        const r = svg.getBoundingClientRect()
        const over = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
        wrap.classList.toggle('drop', over)
        if (tray.arm.board) snapMark(over ? boardTarget(toPlan(e)) : null)
      }
      // Release a device from the bar: over the plan it is dropped there.
      const trayUp = e => {
        if (!tray) return
        if (tray.snap) snapMark(null)
        const t = tray; tray = null
        wrap.classList.remove('drop')
        if (!t.ghost) return                     // only tapped -> normal click (select, then tap on the plan)
        t.ghost.remove(); st.suppressClick = true; setTimeout(() => { st.suppressClick = false }, 0)
        const r = svg.getBoundingClientRect()
        if (e.type !== 'pointercancel' && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) placeArm(t.arm, toPlan(e))
        else renderTools()
      }
      document.addEventListener('pointermove', trayMove, { passive: false })
      document.addEventListener('pointerup', trayUp)
      document.addEventListener('pointercancel', trayUp)

      /* ---------- Klicks in Werkzeugleiste/Seitenleiste */
      el.addEventListener('click', e => {
        const t = e.target.closest('[data-tool],[data-act],[data-arm],[data-arm-board],[data-floor]')
        if (t) onAct(t)
      })
      // One action of the editor: a button of the toolbar, of a panel or of a dialog, or an entry of the context menu
      // (`t` = the element, or anything with the same `dataset`).
      function onAct(t) {
        if (!st.editing || st.suppressClick) return
        if (t.dataset.floor) { setFloor(t.dataset.floor); return }
        if (t.dataset.tool) { st.tool = t.dataset.tool; st.sel = null; st.msel = []; st.armed = null; st.draft = null; render(); return }
        if (t.dataset.arm || t.dataset.armBoard) { const arm = armOf(t); st.armed = sameArm(st.armed, arm) ? null : arm; st.tool = 'select'; st.draft = null; renderTools(); return }
        const act = t.dataset.act, it = selItem()
        if (act === 'finish') finishDraft()
        else if (act === 'undo') { if (st.draft && st.draft.pts) { st.draft.pts.pop(); if (!st.draft.pts.length) st.draft = null } render() }
        else if (act === 'cancel') { st.draft = null; render() }
        else if (act === 'histundo') { doUndo(); return }
        else if (act === 'histredo') { doRedo(); return }
        else if (act === 'gridsnap') {
          gridSnap = !gridSnap
          try { localStorage.setItem('ho.fpSnap', gridSnap ? '1' : '0') } catch (err) { }
          renderTools(); return
        }
        else if (act === 'ghost') { ghostOn = !ghostOn; writePref('ho.fpGhost', ghostOn); render(); return }
        else if (act === 'floorsnap') { floorSnap = !floorSnap; writePref('ho.fpFloorSnap', floorSnap); renderTools(); return }
        else if (act === 'flooradd') { addFloorSheet(); return }
        else if (act === 'flooredit') { floorSheet(); return }
        else if (act === 'plansettings') { planSettingsSheet(); return }
        else if (act === 'rooms') { opts.onRooms(); return }
        else if (act === 'fxlab') { toggleLab(); return }
        else if (act === 'selall') { selectAll(); return }
        else if (act === 'selnone') { st.msel = []; render(); return }
        else if (act === 'delete') deleteSelection()
        else if (act === 'unlinkBoard' && st.sel && st.sel.type === 'load') {   // the board goes back to "Nicht verknüpft"
          const l = loadById(st.sel.id); if (l) { delete l.board; save(); render() }
        }
        else if (act === 'unplace') { removeFrom(st.plan.floor, st.sel.id); st.sel = null; save(); render() }
        else if (act === 'sym') {
          // symbol picker: plan symbol of the selected device (empty = standard bubble) or symbol of the selected group
          const key = t.dataset.v || '', entry = st.sel && symEntryOf(st.sel), load = st.sel && st.sel.type === 'load'
          // (the vertical size belongs to the old symbol)
          if (entry && symKey(entry) !== key) delete entry.tall
          if (entry && entry.members) { entry.icon = key; if (!symKey(entry)) SYM_FIELDS.forEach(f => delete entry[f]) }
          else if (entry && HO.planSymbols[key]) { entry.furniture = key; delete entry.icon }
          else if (entry) {
            // the standard bubble – for a load (since 0.29.1) also with a symbol of its own (`icon`)
            delete entry.furniture; delete entry.size; delete entry.rot; delete entry.stretch
            if (load && key && HO.iconPaths[key]) entry.icon = key; else delete entry.icon
          }
          else return
          save(); render()
        }
        else if (['symsize', 'symwidth', 'symheight', 'symturn', 'symratio'].includes(act)) {
          const entry = symEntry(), box = entry && symbolBox(entry, 1 / st.ppu)
          if (!box) return
          // (a light bar gets thin and short in finer steps)
          const now = act === 'symwidth' ? box.size * box.stretch : box.size, fine = grainOf(entry) > 20 && now < (t.dataset.v === '-1' ? 0.31 : 0.29)
          const by = (t.dataset.v === '-1' ? -1 : 1) * (fine ? 0.05 : SYMBOL_STEP)
          if (act === 'symsize') setSymbolSize(entry, box.size + by)
          else if (act === 'symwidth') setSymbolSides(entry, box.size * box.stretch + by, null)
          else if (act === 'symheight') setSymbolSides(entry, null, box.size + by)
          else if (act === 'symratio') delete entry.stretch
          else {
            // to the next multiple of 45° in that direction – from a free angle as well (since 0.29 both directions)
            const turn = t.dataset.v === '-1' ? Math.ceil(box.rot / SYMBOL_TURN) - 1 : Math.floor(box.rot / SYMBOL_TURN) + 1
            const rot = ((turn * SYMBOL_TURN) % 360 + 360) % 360
            if (rot) entry.rot = rot; else delete entry.rot
          }
          save(); render()
        }
        else if (act === 'oundock' && it && st.sel.type === 'open') {
          // detach a device from the selected element: it stands free next to it again
          undock(t.dataset.v); save(); render()
        }
        else if (act === 'gout' && it) { ungroup(it.id, t.dataset.v); save(); render() }
        else if (act === 'gdissolve' && it) { dissolve(it.id); save(); render() }
        else if (act === 'straighten' && it) { it.bend = it.bend.map(() => null); changed() }
        else if (act === 'stairwidth' && it && st.sel.type === 'stair') {
          it.width = clamp(Math.round((it.width + (t.dataset.v === '-1' ? -0.25 : 0.25)) * 100) / 100, STAIR_MIN, STAIR_MAX); save(); render()
        }
        else if (act === 'decksurface' && it && st.sel.type === 'deck') {
          if (t.dataset.v) it.surface = t.dataset.v; else delete it.surface
          save(); render()
        }
        else if (act === 'stairflip' && it && st.sel.type === 'stair') { [it.a, it.b] = [it.b, it.a]; save(); render() }
        else if (act === 'otype' && it) { it.type = t.dataset.v; save(); render() }
        else if (act === 'oside' && it) { it.side = -it.side; save(); render() }
        else if (act === 'oswap' && it) { [it.a, it.b] = [it.b, it.a]; it.side = -it.side; save(); render() }
        else if (act === 'autorooms') {
          autoRooms(); autoPlace(); save(); render()
          HO.toast('Räume angelegt – Wände antippen und ziehen zum Anpassen.')
        } else if (act === 'autoplace') {
          const n = autoPlace()
          if (n) { save(); render(); return HO.toast(`${n} Geräte in ihre Räume gesetzt.`, 'ok') }
          // nothing to place: everything stands already, or the remaining devices belong to no room linked in the plan
          if (!st.devices.some(d => !isPlaced(d.id))) return HO.toast('Alle Geräte sind platziert.')
          HO.toast('Die übrigen Geräte gehören zu keinem Raum im Plan – Raum antippen und unter „Verknüpfter Raum“ auswählen oder die Geräte auf den Plan ziehen.', 'warn', 5000)
        }
      }
      // A field of the editor was changed (a panel or the dialog "Einstellungen"): take the value over and save.
      function onChange(e) {
        const t = e.target
        if (t.dataset.size) {
          st.plan[t.dataset.size] = clamp(parseInt(t.value, 10) || 10, t.dataset.size === 'width' ? 6 : 4, t.dataset.size === 'width' ? 80 : 60)
          // the area is shared by all floors: everything on every floor stays inside it
          for (const f of levels()) {
            for (const w of f.walls.concat(f.decks)) { w.pts = w.pts.map(clampPt); w.bend = w.bend.map(c => c ? clampPt(c) : null) }
            for (const o of f.openings.concat(f.stairs)) { o.a = clampPt(o.a); o.b = clampPt(o.b) }
            for (const d of [...Object.values(f.devices), ...f.groups, ...f.loads]) { [d.x, d.y] = clampPt([d.x, d.y]) }
          }
          return changed()
        }
        if (t.dataset.f === 'heatmap') { st.plan.heatmap = t.checked; st.heat = t.checked; save(); return }
        if (t.dataset.f === 'show_names') { st.plan.show_names = t.checked; save(); renderSVG(); return }
        if (t.dataset.f === 'weather') { st.plan.weather = t.checked; save(); renderTools(); return }
        if (t.dataset.f === 'fx') { st.plan.fx = t.checked; save(); renderTools(); return }
        if (t.dataset.f === 'fx_level') { st.plan.fx_level = t.value === 'subtle' ? 'subtle' : 'normal'; save(); return }
        if (t.dataset.f === 'warnings') { st.plan.warnings = t.checked; save(); return }
        if (t.dataset.f === 'fx_preview') { HO.state.fxPreview = HO.weatherFx.KINDS.indexOf(t.value) >= 0 ? t.value : null; return }
        if (t.dataset.f === 'fx_time') { HO.state.fxTime = ['day', 'dusk', 'night'].indexOf(t.value) >= 0 ? t.value : null; return }
        if (t.dataset.f === 'shadow') { st.plan.shadow = t.checked; save(); renderSVG(); return }
        if (t.dataset.f === 'north') { save(); return }
        if (t.dataset.f === 'devfloor' && st.sel && st.sel.type === 'dev') { moveToFloor(st.sel.id, t.value); return }
        if (t.dataset.f === 'devtether' && st.sel && st.sel.type === 'dev') { setTether(st.sel.id, t.value); save(); return }
        const it = selItem()
        if (!it) return
        if (t.dataset.f === 'link' && st.sel.type === 'room') {
          const prevLinked = it.room_id
          it.room_id = t.value || null
          if (it.room_id && (!prevLinked && /^Raum \d+$/.test(it.name))) it.name = roomById()[it.room_id].name
          save(); render()
        } else if (t.dataset.f === 'lkind' && st.sel.type === 'load' && LOAD_KINDS[t.value]) {
          // another kind: a symbol that was the one of the old kind becomes the one of the new kind (or the bubble)
          const was = LOAD_KINDS[it.kind] || LOAD_KINDS.lamp, next = LOAD_KINDS[t.value]
          if (it.furniture && it.furniture === was.symbol) {
            if (next.symbol !== was.symbol) delete it.tall
            if (next.symbol) it.furniture = next.symbol
            else { delete it.furniture; delete it.size; delete it.rot; delete it.stretch }
          }
          it.kind = t.value
          save(); render()
        } else if (t.dataset.f === 'ldev' && st.sel.type === 'load') {
          // the device it hangs on – a board stays (since 0.35.1 it is linked by dragging, linkBoard)
          delete it.device_id
          if (t.value) it.device_id = t.value
          save(); render()
        } else if (t.dataset.f === 'ltone' && st.sel.type === 'load') {
          // a white tone (the one of its kind is not stored) or an own colour, starting from the light it has now
          const standard = (LOAD_KINDS[it.kind] || LOAD_KINDS.lamp).tone || 'warm'
          if (t.value === 'color') { if (!HEX.test(it.color || '')) it.color = HO.rgbToHex.apply(null, loadRgb(it)); delete it.tone }
          else { delete it.color; if (LOAD_TONES[t.value] && t.value !== standard) it.tone = t.value; else delete it.tone }
          save(); render()
        } else if (t.dataset.f === 'lcolor' && st.sel.type === 'load') {
          if (HEX.test(t.value)) { it.color = t.value.toLowerCase(); delete it.tone }
          save(); renderSVG()
        } else if (t.dataset.f === 'lbri' && st.sel.type === 'load') {
          save()
        } else if (t.dataset.f === 'odev' && st.sel.type === 'open') {
          // dock a further device to the selected element (a device from a group leaves its group for that)
          const id = t.value, grp = id && groupOf(id)
          if (!id || dockedIds(it).length >= MAX_DOCKED) return
          claim(id)                              // a device from another floor moves here
          if (grp) ungroup(grp.id, id)
          dock(id, it); save(); render()
        }
      }
      el.addEventListener('change', onChange)
      const renameLinked = HO.debounce(async (roomId, name) => {
        try {
          await HO.api(`rooms/${encodeURIComponent(roomId)}/name`, { method: 'PUT', body: { name } })
          if (opts.onRoomsRenamed) opts.onRoomsRenamed()
        } catch (err) { HO.toast(err.message, 'bad') }
      }, 700)
      // Typing in a field of the editor (a panel or a dialog): names, address, north and the light of a load follow live.
      function onInput(e) {
        const t = e.target
        if (t.dataset.f === 'address') { st.plan.address = t.value.slice(0, 120); save(); return }
        if (t.dataset.f === 'home_name') { st.plan.home_name = t.value.slice(0, 40); save(); return }
        if (t.dataset.f === 'floorname') {   // the button of the floor in the toolbar follows while typing
          st.plan.floor.name = t.value.replace(/\s+/g, ' ').slice(0, 40)
          const button = tools.querySelector('[data-floor].active')
          if (button) { button.textContent = floorShort(st.plan.floor); button.title = floorLabel(st.plan.floor) }
          save(); return
        }
        if (t.dataset.f === 'north') {   // rotate live, saved on release (change)
          st.plan.north = +t.value
          const box = t.closest('.field'), c = box && box.querySelector('.fp-compass'), v = box && box.querySelector('[data-north-val]')
          if (c) c.style.transform = `rotate(${st.plan.north}deg)`
          if (v) v.textContent = st.plan.north + '°'
          renderSVG(); return
        }
        if (t.dataset.f === 'gname') { const g = selItem(); if (g) { g.name = t.value.slice(0, 40); save(); renderSVG() } return }
        if (['lname', 'lbri', 'lcolor'].includes(t.dataset.f) && st.sel && st.sel.type === 'load') {   // a load (since 0.29)
          const l = selItem()
          if (!l) return
          if (t.dataset.f === 'lname') { const name = t.value.replace(/\s+/g, ' ').trim().slice(0, 40); if (name) l.name = name; else delete l.name }
          else if (t.dataset.f === 'lcolor') { if (!HEX.test(t.value)) return; l.color = t.value.toLowerCase(); delete l.tone }   // live while picking
          else {
            const level = clamp(Math.round(+t.value || 100), 10, 100), shown = t.closest('.field') && t.closest('.field').querySelector('[data-lbri-val]')
            if (level < 100) l.brightness = level; else delete l.brightness
            if (shown) shown.textContent = level + ' %'
          }
          save(); renderSVG(); return
        }
        if (t.dataset.f !== 'name' || !st.sel || st.sel.type !== 'room') return
        const r = selItem()
        if (!r) return
        r.name = t.value
        if (r.room_id) {
          const info = roomById()[r.room_id]
          if (info) info.name = t.value
          renameLinked(r.room_id, t.value)
        }
        save(); renderSVG()
      }
      el.addEventListener('input', onInput)
      // Keys in the editor: undo/redo, Enter and Esc while drawing, Del deletes, Ctrl+A selects everything, arrows
      // move.
      const onKey = e => {
        if (!st.editing || ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return
        if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); return }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'Z' || (e.key === 'z' && e.shiftKey) || e.key === 'y')) { e.preventDefault(); doRedo(); return }
        if (st.draft && st.draft.pts) {
          if (e.key === 'Enter') { e.preventDefault(); finishDraft() }
          else if (e.key === 'Escape') { st.draft = null; render() }
          else if (e.key === 'Backspace') { e.preventDefault(); st.draft.pts.pop(); if (!st.draft.pts.length) st.draft = null; render() }
          return
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); selectAll(); return }
        if (e.key === 'Escape' && (st.sel || st.msel.length)) { st.sel = null; st.msel = []; render() }
        else if ((e.key === 'Delete' || e.key === 'Backspace') && (st.sel || st.msel.length)) { e.preventDefault(); deleteSelection() }
      }
      document.addEventListener('keydown', onKey)

      /* ---------- Automatik */
      function autoRooms() {
        // rooms that another floor already shows are not drawn a second time
        const elsewhere = new Set(levels().filter(f => f !== st.plan.floor).reduce((ids, f) => ids.concat(f.rooms.map(r => r.room_id)), []))
        const list = st.rooms.filter(r => r.room_id && r.devices > 0 && !elsewhere.has(r.room_id)).sort((a, b) => HO.byName(a.name, b.name))
        if (!list.length) return
        const cols = Math.ceil(Math.sqrt(list.length * 1.6)), rw = 6, rh = 4.5, m = 0.5
        const rows = Math.ceil(list.length / cols), shared = levels().length > 1   // the area of other floors never shrinks
        st.plan.width = Math.max(shared ? st.plan.width : 12, cols * rw + 2 * m)
        st.plan.height = Math.max(shared ? st.plan.height : 8, rows * rh + 2 * m)
        // grid cells; shared edges only once as a wall
        const segs = new Map(), key = (a, b) => [a, b].map(p => p.join(',')).sort().join('|')
        st.plan.walls = []; st.plan.rooms = []
        list.forEach((r, i) => {
          const x = m + (i % cols) * rw, y = m + Math.floor(i / cols) * rh
          const c = [[x, y], [x + rw, y], [x + rw, y + rh], [x, y + rh]]
          for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4]; segs.set(key(a, b), [a, b]) }
          st.plan.rooms.push({ id: uid('r') + i, name: r.name, room_id: r.room_id, x: x + rw / 2, y: y + rh / 2 })
        })
        st.plan.walls = [...segs.values()].map((s, i) => ({ id: uid('w') + i, pts: s.map(p => [...p]), bend: [null] }))
        syncRooms()
      }
      // Put devices that are not placed yet into their rooms – lined up from bottom left, the room centre stays free for
      // name and temperature.
      function autoPlace() {
        const placed = new Set(st.devices.filter(d => isPlaced(d.id)).map(d => d.id))
        const target = {}
        for (const { face, room } of layout()) {
          if (!room) continue
          const k = roomKey(room)
          if (!target[k] || face.area > target[k].face.area) target[k] = { face }
        }
        let n = 0
        const byRoom = {}
        for (const d of st.devices) if (!placed.has(d.id) && target[d.room_id]) (byRoom[d.room_id] = byRoom[d.room_id] || []).push(d)
        for (const [rid, devs] of Object.entries(byRoom)) {
          // fill from bottom left upwards – the centre stays free for room name and temperature
          const { face } = target[rid], poly = face.poly, bb = bbox(poly), cell = 1.25, c = face.label
          const cols = Math.max(1, Math.floor((bb.w - 0.4) / cell))
          devs.forEach((d, i) => {
            let q = [snap(bb.x + 0.2 + cell / 2 + (i % cols) * cell), snap(bb.y + bb.h - 0.75 - Math.floor(i / cols) * cell)]
            if (!inArea(poly, face.holes, q) || dist(q, c) < 1) q = [snap(c[0] + (i % 3 - 1) * cell), snap(c[1] + 1.2 + Math.floor(i / 3) * cell * 0.8)]
            st.plan.devices[d.id] = Object.assign(freshPlace(d.id), { x: q[0], y: q[1] })
            n++
          })
        }
        return n
      }

      /* ---------- Camera gestures (view and full screen, floorplan_camera.js)
         Full screen: one finger or the mouse pans, two fingers zoom, mouse wheel and trackpad zoom.
         View:        two fingers zoom, as do Ctrl+mouse wheel and pinching on the trackpad (the mouse wheel alone scrolls
                   the page); one finger or the mouse pans as soon as it is zoomed in – otherwise it scrolls the page.
                   Plus the buttons −, + and "Ansicht zurücksetzen" above the floor plan.
         A tap only counts without movement and with one finger – navigating opens no rooms. */
      HO.planCamera.gestures(wrap, {
        enabled: () => !st.editing && !still,
        canPan: () => !!cam || st.zoom > 1.001,
        wheel: e => !!cam || !!e.ctrlKey,
        local: pointerAt,
        get: look,
        set: moveLive,
        limit: limitScale,
        begin: beginLive,
        end: settleLive,
        multi: () => { st.tap = null },
        tap: target => { st.tap = null; armTap(target) },
        fit: () => { st.tap = null; settleLive(); if (cam) cam.s = 0; else { st.zoom = 1; st.zc = null } render() }
      })

      /* ---------- Size */
      let lastW = 0, lastH = 0
      const ro = window.ResizeObserver ? new ResizeObserver(() => {
        const w = wrap.clientWidth, h = wrap.clientHeight
        place = null; frame = null
        if (Math.abs(w - lastW) > 6 || (cam && Math.abs(h - lastH) > 6)) { lastW = w; lastH = h; requestAnimationFrame(() => renderSVG()) }
      }) : null
      if (ro) ro.observe(wrap)
      // what is new on the pinboard changes the count on a load that carries a board (since 0.35); in the editor a board
      // that was added, renamed or deleted changes the tray group "Nicht verknüpft" (since 0.35.1, not during a drag)
      const memoOff = HO.memos ? HO.memos.onChange(() => {
        if (st.editing && !tray) renderTray()
        if (!st.drag && st.plan.loads.some(l => l.board)) renderSVG()
      }) : null
      render()

      return {
        // Take over fresh data (devices, rooms, plan, temperature range) and draw – except in the middle of a drag.
        update(data) {
          if (data.devices) st.devices = withHubs(data.devices)
          if (data.rooms) st.rooms = data.rooms
          if (data.heatRange !== undefined) st.heatRange = data.heatRange || null
          if (data.plan && !st.editing) openPlan(turnIn(data.plan))
          st.effects = readPref(EFFECTS_PREF, true)   // another view may have switched the effects (since 0.30)
          if (!st.drag) render()
        },
        // Switch the editor on or off: selection and tool start fresh, the sizes are measured anew.
        setEditing(on) {
          if (on) applyTurn(0)     // the editor works on the plan as drawn
          st.editing = on; st.sel = null; st.msel = []; st.armed = null; st.tool = 'select'; st.draft = null
          frame = null; place = null
          pills.tip(); render()
        },
        // the plan as stored – a turned view hands it out turned back
        get plan() { return planOut() },
        // the floors bottom to top ({id, level, name, short, active}), the id of the floor shown, and changing it
        get floors() { return levels().map(f => ({ id: f.id, level: f.level, name: floorLabel(f), short: floorShort(f), active: f === st.plan.floor })) },
        get floor() { return st.plan.floor.id },
        setFloor(id) { return setFloor(id) },
        stepFloor(direction) { return stepFloor(direction) },
        // turned view (since 0.31): quarter turns clockwise the plan is shown with; set by hand or chosen by itself
        // (`autoTurn`: whichever of "as drawn" and "a quarter turned" fills the frame better)
        get turn() { return st.turn },
        setTurn(quarters) { if (st.editing) return false; settleLive(); const changed = applyTurn(quarters); if (changed) render(); return changed },
        get autoTurn() { return st.autoTurn },
        // Switch the auto turn on or off; off puts the plan back as drawn.
        setAutoTurn(on) {
          st.autoTurn = !!on
          settleLive()
          if (!st.autoTurn && !st.editing) applyTurn(0)
          render()
        },
        get heat() { return st.heat },
        setHeat(on) { st.heat = !!on; render() },
        // Zoom in or out by the factor (buttons + and −), around the centre of the section.
        zoomBy(factor) {
          settleLive()
          const c = look()
          aim({ cx: c.cx, cy: c.cy, s: c.s * factor })
          render()
        },
        // reset the view: whole floor plan, centred
        fit() { settleLive(); if (cam) cam.s = 0; else { st.zoom = 1; st.zc = null } render() },
        // zoom level as a multiple of the overall view (1 = whole floor plan) – for buttons and tests
        get zoom() { return cam ? (cam.fit ? cam.s / cam.fit : 1) : st.zoom },
        get moving() { return !!live },
        highlight(id) { if (st.hl !== (id || null)) { st.hl = id || null; if (!id) st.focus = null; renderSVG() } },
        // take a device out of a group (view): save at once, so that a reload does not overwrite the change
        ungroup(gid, id) { ungroup(gid, id); render(); if (opts.onSave) opts.onSave(planOut()) },
        // undo the last editor step from outside (since 0.30: "Abbrechen" in the naming dialog of a freshly
        // drawn room removes it again – the step that created it is taken back)
        undo() { doUndo() },
        get camera() { return cam ? { s: cam.s, fit: cam.fit, cx: cam.cx, cy: cam.cy } : null },
        // device names on/off (button "Namen") – saved at once like toggleFx, so that live data arriving before a
        // delayed save does not put back the old plan
        toggleNames() { st.plan.show_names = !st.plan.show_names; render(); if (opts.onSave) opts.onSave(planOut()) },
        // weather effects on/off (button "Wetter" above the floor plan) – the same setting as in the editor; saved at once,
        // so that a reload does not overwrite the change
        toggleFx() { st.plan.fx = st.plan.fx === false; render(); if (opts.onSave) opts.onSave(planOut()); return st.plan.fx },
        // effects of the devices on/off (button "Effekte", since 0.28): light of the lamps and sound waves of the
        // speakers – remembered per browser (`ho.fpEffects`), nothing is saved in the plan
        get effects() { return st.effects },
        toggleEffects() { setEffects(!st.effects); return st.effects },
        resize() { frame = null; place = null; render() },
        // weather of the home page (fx from /api/weather) – weather effects and building shadows follow
        setWeather(fx) {
          st.wx = fx || null
          if (!st.drag) renderSVG()
        },
        get fx() { return st.fxView },
        // Tear down: unregister tick, weather image, observers and keys.
        destroy() {
          st.editing = false   // a lab still loading does not open any more
          if (lab) { lab.close(true); lab = null }
          pulse.stop()
          if (liveFrame) cancelAnimationFrame(liveFrame)
          if (st.fxView) { st.fxView.destroy(); st.fxView = null }
          if (ro) ro.disconnect(); document.removeEventListener('keydown', onKey)
          document.removeEventListener('pointermove', trayMove); document.removeEventListener('pointerup', trayUp); document.removeEventListener('pointercancel', trayUp)
          if (memoOff) memoOff()
          effectsOff()
          offLive(); Object.keys(sparks).forEach(id => clearTimeout(sparks[id]))
          st.drag = null   // a save still due goes through instead of waiting for a drag that never ends (_flush)
        }
      }
    }
  }
})(window.HO)
