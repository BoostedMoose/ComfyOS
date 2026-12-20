/* ComfyOS – pinboard ("Pinnwand", since 0.35): boards for the household – a shopping list, messages to each other,
   chores as Kanban, private notes behind a PIN. Stored on the server (memos_store.py, data/memos.json).

   No persons: ComfyOS has one password. A browser carries a random mark (`ho.memoDev`) that goes with what it writes;
   "new" is what another browser wrote since this one last looked at the board (`ho.memoSeen`: board id -> time of the
   newest entry seen, in server time). The count of what is new shows on the button in the top bar, on the board
   tiles, on a load in the floor plan that carries a board (floorplan.js) and in the widget "Pinnwand".

     HO.memos.start()          once after login: load, follow the live stream, tell the server the push subscription
     HO.memos.load()           read the pinboard anew (GET /api/memos)
     HO.memos.board(id)        a board, HO.memos.unread(id) what is new on it, HO.memos.total() on all of them,
                               HO.memos.icon(board) the symbol of its layout
     HO.memos.onChange(fn)     redraw when the pinboard or what is new changed; returns the function to unregister
     HO.memos.sheet(id)        a board as a dialog (from the floor plan and the widget)
     HO.memos.linkPush(force)  tell the server which push subscription this browser has (System → Benachrichtigungen)

   Layouts: "list" (to tick off), "shopping" (to tick off, several items at once separated by commas, suggestions of
   what was bought lately), "notes" (cards in a grid) and "kanban" (columns; a card moves through its dialog, with a
   mouse also by dragging). The same entries in every layout – switching never loses anything. */
(function (HO) {
  'use strict'
  const LAYOUTS = [['list', 'Liste', 'list'], ['shopping', 'Einkauf', 'cart'], ['notes', 'Notizen', 'note'], ['kanban', 'Kanban', 'cols3']]
  const LAYOUT_HINT = {
    list: 'Einträge zum Abhaken – für Aufgaben und Erinnerungen.',
    shopping: 'Mehrere Dinge auf einmal mit Komma trennen. Zuletzt Gekauftes steht zum schnellen Nachtragen bereit.',
    notes: 'Zettel nebeneinander – für Nachrichten an alle.',
    kanban: 'Karten in Spalten, z. B. Offen, In Arbeit, Erledigt.'
  }
  const PLACEHOLDER = { list: 'Neuer Eintrag', shopping: 'Was fehlt? Mehrere mit Komma', notes: 'Neue Notiz', kanban: 'Neue Karte' }
  const COLORS = ['', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']
  const KANBAN_START = ['Offen', 'In Arbeit', 'Erledigt']
  const DEV_KEY = 'ho.memoDev', SEEN_KEY = 'ho.memoSeen', LINK_KEY = 'ho.memoLink'
  const esc = HO.esc
  const read = key => { try { return localStorage.getItem(key) } catch (e) { return null } }
  const write = (key, value) => { try { localStorage.setItem(key, value) } catch (e) { /* private mode: kept for this visit only */ } }
  const layoutOf = key => LAYOUTS.find(l => l[0] === key) || LAYOUTS[0]
  const latest = b => b.cards.reduce((t, c) => Math.max(t, c.updated || 0), 0)
  const firstLine = text => String(text || '').split('\n')[0]
  const labelOf = c => c.locked ? (c.title || 'Private Notiz') : (c.title || firstLine(c.text))

  // The random mark of this browser – no person, only "this browser wrote it".
  function devMark() {
    let mark = read(DEV_KEY)
    if (!/^[a-z0-9]{4,16}$/.test(mark || '')) {
      const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
      mark = ''
      for (let i = 0; i < 10; i++) mark += chars[Math.floor(Math.random() * chars.length)]
      write(DEV_KEY, mark)
    }
    return mark
  }

  const M = HO.memos = { data: null, dev: devMark(), viewing: null }
  let seen = null
  try { seen = JSON.parse(read(SEEN_KEY) || 'null') } catch (e) { seen = null }
  const saveSeen = () => write(SEEN_KEY, JSON.stringify(seen))
  const listeners = []

  // Tell every view that the pinboard or what is new changed.
  function emit() {
    listeners.slice().forEach(fn => { try { fn() } catch (e) { /* one broken view must not stop the others */ } })
    topButton()
  }
  M.onChange = fn => { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1) } }
  M.boards = () => (M.data && M.data.boards) || []
  M.board = id => M.boards().find(b => b.id === id) || null
  M.icon = b => layoutOf(b.layout)[2]   // the symbol of a board's layout (the floor plan editor, since 0.35.1)
  M.seenAt = id => (seen && seen[id]) || 0
  M.isNew = (b, c, since) => !!c.dev && c.dev !== M.dev && (c.updated || 0) > (since == null ? M.seenAt(b.id) : since)
  M.unread = id => { const b = M.board(id); return b ? b.cards.filter(c => M.isNew(b, c)).length : 0 }
  M.total = () => M.boards().reduce((n, b) => n + M.unread(b.id), 0)
  // The board was looked at: everything on it counts as seen.
  M.markSeen = id => {
    const b = M.board(id)
    if (!b || !seen) return
    const t = latest(b)
    if (t > M.seenAt(id)) { seen[id] = t; saveSeen(); emit() }
  }

  let loading = null, again = false
  // Read the pinboard anew; a change that arrives meanwhile reads once more afterwards.
  M.load = () => {
    if (loading) { again = true; return loading }
    loading = HO.api('memos?dev=' + encodeURIComponent(M.dev)).then(d => {
      loading = null
      M.data = d
      if (!seen) {   // the first visit of this browser: what is there already is not "new"
        seen = {}
        d.boards.forEach(b => { seen[b.id] = latest(b) })
        saveSeen()
      }
      emit()
      if (again) { again = false; return M.load() }
      return d
    }, err => { loading = null; again = false; throw err })
    return loading
  }

  // Button in the top bar (app.js draws it): the count of what is new, as a number and in its label. While the pinboard
  // is shown it is pressed and leads back to the page before (since 0.37, app.js).
  function topButton() {
    const btn = document.getElementById('memoBtn')
    if (!btn) return
    const n = M.total(), count = btn.querySelector('.memo-count'), open = !!M.pageOpen
    const label = open ? 'Pinnwand schließen' : 'Pinnwand'
    count.textContent = n > 99 ? '99+' : String(n)
    count.hidden = !n
    btn.classList.toggle('on', open)
    btn.setAttribute('aria-pressed', String(open))
    btn.setAttribute('aria-label', n ? `${label} – ${n} neu` : label)
    btn.title = n ? `${label} – ${n} neu` : label
  }
  M.topButton = topButton

  /* Push: the server has to know which subscription is this browser's, so that it hears nothing of what it wrote
     itself and can switch the pinboard off for itself alone. Told once per subscription. */
  M.linkPush = async function (force) {
    if (HO.demo && HO.demo.active) return
    if (!('serviceWorker' in navigator) || !window.PushManager || !window.isSecureContext) return
    try {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const sub = reg ? await reg.pushManager.getSubscription() : null
      const endpoint = sub ? sub.endpoint : ''
      if (!endpoint || (!force && read(LINK_KEY) === endpoint)) return
      await HO.api('memos/device', { method: 'PUT', body: { dev: M.dev, endpoint }, busy: false })
      write(LINK_KEY, endpoint)
    } catch (e) { /* no push on this device, or the server is away: told again on the next start */ }
  }

  let liveOff = null
  M.start = function () {
    topButton()
    if (liveOff) return
    liveOff = HO.live.on(m => {
      // after a gap in the stream (restart, network gone) messages may be missing: read everything again
      if (m.type === 'reload') { M.load().catch(() => { /* the server is away: the next message reads again */ }); return }
      if (m.type !== 'memos') return
      const before = M.total()
      M.load().then(() => {
        // a short note when someone else added something – not on the board that is open right now
        if (m.dev && m.dev !== M.dev && M.total() > before && M.viewing !== m.board) {
          const b = M.board(m.board)
          if (b) HO.toast('Neu an der Pinnwand: ' + b.name, 'info')
        }
      }).catch(() => { /* the server is away: the next message reads again */ })
    })
    M.load().catch(() => { /* drawn without a count until the next message */ })
    M.linkPush()
    // back from the background: messages may have been missed while the stream slept
    document.addEventListener('visibilitychange', () => { if (!document.hidden && M.data) M.load().catch(() => { /* next time */ }) })
  }

  /* ---------- Pieces of markup */
  const colorCls = c => c.color ? ' memo-c-' + c.color : ''
  // Due date as a badge: overdue and today in yellow, later quiet.
  function dueHTML(c) {
    if (!c.due) return ''
    const p = c.due.split('-').map(Number), day = new Date(p[0], p[1] - 1, p[2])
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const text = day.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })
    if (c.done) return `<span class="badge sm">${esc(text)}</span>`
    if (day < today) return `<span class="badge sm warn">${HO.icon('clock', 'sm')}überfällig · ${esc(text)}</span>`
    if (+day === +today) return `<span class="badge sm warn">${HO.icon('clock', 'sm')}heute</span>`
    return `<span class="badge sm">${HO.icon('calendar', 'sm')}bis ${esc(text)}</span>`
  }
  // Marks of an entry: pinned, private, new, due.
  function marksHTML(b, c, since) {
    return `${c.pinned ? `<span class="memo-mark" title="Angeheftet">${HO.icon('tack', 'sm')}</span>` : ''}${c.locked ? `<span class="memo-mark" title="Privat">${HO.icon('lock', 'sm')}</span>` : ''}`
      + `${M.isNew(b, c, since) ? '<span class="badge sm accent">neu</span>' : ''}${dueHTML(c)}`
  }
  // Title and text of an entry: the title (or the first line) as the label, the rest below.
  function linesOf(c) {
    if (c.locked) return [c.title || 'Private Notiz', 'Zum Lesen antippen']
    if (c.title) return [c.title, c.text]
    const lines = String(c.text || '').split('\n')
    return [lines[0], lines.slice(1).join('\n').trim()]
  }
  const sorted = cards => cards.filter(c => c.pinned).concat(cards.filter(c => !c.pinned))
  /* What is still to do on a board (since 0.37 – the tooltip of an Objekt in the floor plan, the key figure of the home
     page): every entry not ticked off; on a Kanban board also none in its last column – with two or more columns that
     one is "Erledigt" by convention, whatever it is called. Pinned ones first. */
  M.openOf = b => {
    const cols = b.layout === 'kanban' ? b.columns : [], last = cols.length > 1 ? cols[cols.length - 1].id : ''
    return sorted(b.cards).filter(c => !c.done && !(last && c.col === last))
  }
  M.openTotal = () => M.boards().reduce((n, b) => n + M.openOf(b).length, 0)
  M.labelOf = labelOf

  // A row of a list or shopping list: the round tick on the left, the entry as a button.
  function rowHTML(b, c, since) {
    const lines = linesOf(c)
    return `<div class="li memo-row${c.done ? ' done' : ''}${colorCls(c)}" data-card="${esc(c.id)}">
      <button type="button" class="memo-check${c.done ? ' on' : ''}" data-m="done" data-card="${esc(c.id)}" role="checkbox" aria-checked="${!!c.done}" aria-label="${esc(labelOf(c))} – erledigt">${HO.icon('check')}</button>
      <button type="button" class="memo-main" data-m="edit"><span class="memo-line"><span class="memo-label">${esc(lines[0])}</span>${marksHTML(b, c, since)}</span>
        ${lines[1] ? `<span class="memo-sub">${esc(lines[1])}</span>` : ''}</button></div>`
  }
  // A card of the notes or Kanban layout.
  function noteHTML(b, c, since, kanban) {
    const lines = linesOf(c)
    return `<button type="button" class="memo-note${kanban ? ' sm' : ''}${c.done ? ' done' : ''}${colorCls(c)}" data-card="${esc(c.id)}" data-m="edit"${kanban ? ' draggable="true"' : ''}>
      <b class="memo-label">${esc(lines[0])}</b>${lines[1] ? `<span class="memo-sub">${esc(lines[1])}</span>` : ''}
      <span class="memo-foot">${marksHTML(b, c, since)}<span class="tiny muted">${esc(HO.relTime(c.updated))}</span></span></button>`
  }

  // What a board shows under the input line, by its layout.
  function bodyHTML(b, since, openDone) {
    const cards = sorted(b.cards)
    if (b.layout === 'kanban') {
      const first = b.columns.length ? b.columns[0].id : ''
      return `<div class="memo-cols" data-scrolls>${b.columns.map(col => {
        const list = cards.filter(c => (c.col || first) === col.id)
        return `<section class="memo-col" data-col="${esc(col.id)}"><div class="memo-col-head"><b>${esc(col.name)}</b><span class="badge sm">${list.length}</span></div>
          <div class="memo-col-body">${list.map(c => noteHTML(b, c, since, true)).join('') || '<div class="memo-drop tiny muted">Leer</div>'}</div></section>`
      }).join('')}</div>`
    }
    if (!cards.length) {
      const what = b.layout === 'shopping' ? 'Die Liste ist leer – trag oben ein, was fehlt.' : 'Noch nichts hier – schreib oben den ersten Eintrag.'
      return `<div class="empty">${HO.icon(layoutOf(b.layout)[2])}<div>${what}</div></div>`
    }
    if (b.layout === 'notes') return `<div class="memo-notes">${cards.map(c => noteHTML(b, c, since)).join('')}</div>`
    const open = cards.filter(c => !c.done), done = cards.filter(c => c.done)
    const recent = b.layout === 'shopping' ? recentHTML(b, open) : ''
    return `${recent}${open.length ? `<div class="list memo-list">${open.map(c => rowHTML(b, c, since)).join('')}</div>`
      : `<div class="empty">${HO.icon('check')}<div>Alles erledigt.</div></div>`}
      ${done.length ? `<details class="mgroup memo-done mt12"${openDone ? ' open' : ''}><summary><span>Erledigt</span><span class="badge">${done.length}</span></summary>
        <div class="list memo-list">${done.map(c => rowHTML(b, c, since)).join('')}</div>
        <div class="memo-done-foot"><button type="button" class="btn sm" data-m="clear">${HO.icon('trash', 'sm')}Erledigte löschen</button></div></details>` : ''}`
  }
  // Shopping list: what was bought lately and is not on the list now – one tap puts it back on.
  function recentHTML(b, open) {
    const there = {}
    open.forEach(c => { there[String(c.text).toLowerCase()] = true })
    const list = (b.recent || []).filter(r => !there[r.toLowerCase()]).slice(0, 12)
    if (!list.length) return ''
    return `<div class="eyebrow mb8">Zuletzt</div><div class="chips scroll memo-recent mb12">${list.map(r =>
      `<button type="button" class="chip" data-m="again" data-text="${esc(r)}" aria-label="${esc(r)} wieder auf die Liste">${HO.icon('plus', 'sm')}${esc(r)}</button>`).join('')}</div>`
  }

  /* ---------- A board: input line and entries – on the page and in a dialog
     view = boardView(host, id, { sheet })  sheet = the dialog it stands in (an entry then opens in place of it and the
     board comes back afterwards); view.destroy() */
  function boardView(host, bid, o) {
    o = o || {}
    const since = M.seenAt(bid)   // what is "new" stays marked while the board is open
    let openDone = false, dragId = null
    host.innerHTML = `<form class="memo-add" data-add autocomplete="off">
        <input type="text" class="memo-input" maxlength="1000" aria-label="Neuer Eintrag" enterkeyhint="done">
        <button type="submit" class="btn-icon" aria-label="Hinzufügen" title="Hinzufügen">${HO.icon('plus')}</button></form>
      <div class="memo-body"></div>`
    const form = host.querySelector('[data-add]'), input = form.querySelector('input'), body = host.querySelector('.memo-body')
    // the way back after an entry dialog: the board dialog again, or nothing on the page
    const back = () => { if (o.sheet) M.sheet(bid) }
    const leave = () => { if (o.sheet) o.sheet.close() }

    // draw the entries anew (only what changed) and count the board as seen
    function draw() {
      if (!document.body.contains(host)) return destroy()
      const b = M.board(bid)
      if (!b) { HO.setHTML(body, `<div class="empty">${HO.icon('note')}<div>Dieses Board gibt es nicht mehr.</div></div>`); return }
      input.placeholder = PLACEHOLDER[b.layout] || PLACEHOLDER.list
      HO.setHTML(body, bodyHTML(b, since, openDone))
      HO.fadeEdges(body.querySelector('.memo-cols'))   // Kanban: fade where columns are cut off
      M.viewing = bid
      M.markSeen(bid)
    }
    const off = M.onChange(draw)
    function destroy() {
      off()
      if (M.viewing === bid) M.viewing = null
    }

    async function add(b, items) {
      await HO.api(`memos/boards/${encodeURIComponent(b.id)}/cards`, { method: 'POST', body: { items, dev: M.dev } })
      await M.load()
    }
    form.addEventListener('submit', async e => {
      e.preventDefault()
      const b = M.board(bid), raw = input.value.trim()
      if (!b || !raw) return
      const parts = b.layout === 'shopping' ? raw.split(/[,;\n]/).map(s => s.trim()).filter(Boolean) : [raw]
      input.value = ''
      try { await add(b, parts.slice(0, 30).map(text => ({ text }))) } catch (err) { input.value = raw; HO.toast(err.message, 'bad') }
    })
    body.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('memo-done')) openDone = e.target.open }, true)
    body.addEventListener('click', async e => {
      const t = e.target.closest('[data-m]')
      const b = M.board(bid)
      if (!t || !b) return
      const el = t.closest('[data-card]'), c = el ? b.cards.find(x => x.id === el.dataset.card) : null
      const act = t.dataset.m
      try {
        if (act === 'again') await add(b, [{ text: t.dataset.text }])
        else if (act === 'clear') {
          await HO.api(`memos/boards/${encodeURIComponent(b.id)}/clear`, { method: 'POST' })
          await M.load()
        } else if (act === 'done' && c) {
          c.done = !c.done   // shown at once, rolled back if the server says no
          draw()
          try { await putCard(b, c, { done: c.done }) } catch (err) { c.done = !c.done; draw(); throw err }
        } else if (act === 'edit' && c) {
          leave()
          if (c.locked) openLocked(b, c, back)
          else editCard(b, c, back)
        }
      } catch (err) { HO.toast(err.message, 'bad') }
    })
    // Kanban with a mouse or pen: drag a card into another column (a finger moves it in its dialog)
    body.addEventListener('dragstart', e => {
      const el = e.target.closest && e.target.closest('[data-card]')
      if (!el) return
      dragId = el.dataset.card
      try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move' } catch (err) { /* old browsers: the id is kept above */ }
      el.classList.add('dragging')
    })
    body.addEventListener('dragend', () => {
      dragId = null
      body.querySelectorAll('.dragging, .memo-col.drop').forEach(x => x.classList.remove('dragging', 'drop'))
    })
    body.addEventListener('dragover', e => {
      const col = dragId && e.target.closest && e.target.closest('.memo-col')
      if (!col) return
      e.preventDefault()
      body.querySelectorAll('.memo-col.drop').forEach(x => { if (x !== col) x.classList.remove('drop') })
      col.classList.add('drop')
    })
    body.addEventListener('drop', async e => {
      const col = dragId && e.target.closest && e.target.closest('.memo-col'), b = M.board(bid)
      if (!col || !b) return
      e.preventDefault()
      const over = e.target.closest('[data-card]'), id = dragId
      dragId = null
      const fields = { col: col.dataset.col, before: over && over.dataset.card !== id ? over.dataset.card : '' }
      try { await putCard(b, { id }, fields); await M.load() } catch (err) { HO.toast(err.message, 'bad') }
    })
    draw()
    return { destroy, draw, focus: () => input.focus() }
  }

  const putCard = (b, c, fields) => HO.api(`memos/boards/${encodeURIComponent(b.id)}/cards/${encodeURIComponent(c.id)}`,
    { method: 'PUT', body: Object.assign({ dev: M.dev }, fields) })

  /* A dialog that stands in for another one (an entry of the board dialog): closing it in any way – ✕, beside it,
     Escape, "Abbrechen" – brings the one before back. */
  function returning(s, back) {
    if (!back) return
    s.el.addEventListener('click', e => { if (e.target === s.el || e.target.closest('[data-close]')) setTimeout(back, 0) })
  }

  /* ---------- Dialog of an entry: new or edit. `unlocked` = {pin, text} of a private note opened just now */
  function editCard(b, c, back, unlocked) {
    const isNew = !c, locked = !!(c && c.locked)
    let color = c ? c.color : ''
    const text = locked ? (unlocked ? unlocked.text : '') : (c ? c.text : '')
    const first = b.columns.length ? b.columns[0].id : ''
    const body = `<label class="field"><span>Titel (optional)</span><input type="text" id="mTitle" maxlength="80" value="${esc(c ? c.title : '')}" autocomplete="off"></label>
      <label class="field"><span>Text</span><textarea id="mText" rows="5" maxlength="1000">${esc(text)}</textarea></label>
      ${b.layout === 'kanban' ? `<label class="field"><span>Spalte</span><select id="mCol">${b.columns.map(col =>
        `<option value="${esc(col.id)}" ${col.id === ((c && c.col) || first) ? 'selected' : ''}>${esc(col.name)}</option>`).join('')}</select></label>` : ''}
      <div class="field"><span>Farbe</span><div class="sc-pal m0" role="group" aria-label="Farbe">${COLORS.map((k, i) =>
        `<button type="button" class="sc-sw${k ? ' memo-c-' + k : ' none'}${k === color ? ' sel' : ''}" data-color="${k}" aria-pressed="${k === color}" aria-label="${k ? 'Farbe ' + i : 'Keine Farbe'}">${k ? '' : HO.icon('x', 'sm')}</button>`).join('')}</div></div>
      <label class="field"><span>Fällig am (optional)</span><input type="date" id="mDue" value="${esc(c ? c.due : '')}" placeholder="JJJJ-MM-TT"></label>
      <div class="stack memo-checks">
        <label class="check"><input type="checkbox" id="mPinned" ${c && c.pinned ? 'checked' : ''}><span>Oben anheften</span></label>
        <label class="check"><input type="checkbox" id="mPriv" ${locked ? 'checked' : ''}><span>Privat – nur mit PIN lesbar</span></label>
      </div>
      <div id="mPinBox" class="panel mt12" ${locked ? '' : 'hidden'}>${locked
        ? '<p class="small muted m0">Geschützt mit deiner PIN. Ohne Haken wird die Notiz wieder für alle lesbar.</p>'
        : `<label class="field"><span>PIN</span><input type="password" id="mPin1" maxlength="32" autocomplete="new-password"></label>
           <label class="field"><span>PIN wiederholen</span><input type="password" id="mPin2" maxlength="32" autocomplete="new-password"></label>
           <p class="small muted m0 mt8">4 bis 32 Zeichen. Ohne die PIN lässt sich der Text nicht mehr lesen – auch nicht von dir. Der Titel bleibt sichtbar.</p>`}</div>
      <div class="err mt8" id="mErr"></div>`
    const actions = []
    if (!isNew) actions.push({ label: 'Löschen', kind: 'ghost danger', onClick: async s => {
      if (!await HO.confirm(`„${labelOf(c)}“ löschen?`, { title: 'Eintrag löschen?', ok: 'Löschen', danger: true })) return true
      await HO.api(`memos/boards/${encodeURIComponent(b.id)}/cards/${encodeURIComponent(c.id)}`, { method: 'DELETE' })
      await M.load()
      s.close(); if (back) back()
      return true
    } })
    actions.push({ label: 'Abbrechen', kind: 'ghost', onClick: () => { if (back) setTimeout(back, 0) } })
    actions.push({ label: isNew ? 'Anlegen' : 'Speichern', kind: 'primary', onClick: async s => {
      const q = sel => s.el.querySelector(sel), err = q('#mErr')
      const title = q('#mTitle').value.trim(), txt = q('#mText').value, due = q('#mDue').value || ''
      const priv = q('#mPriv').checked, pinned = q('#mPinned').checked
      if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) { err.textContent = 'Das Datum bitte als JJJJ-MM-TT.'; return true }
      if (!title && !txt.trim() && !locked) { err.textContent = 'Schreib etwas in Titel oder Text.'; return true }
      let pin = ''
      if (priv && !locked) {
        pin = q('#mPin1').value
        if (pin.length < 4) { err.textContent = 'Die PIN braucht mindestens 4 Zeichen.'; return true }
        if (pin !== q('#mPin2').value) { err.textContent = 'Die beiden PINs sind verschieden.'; return true }
      }
      const col = q('#mCol') ? q('#mCol').value : ''
      if (isNew) {
        await HO.api(`memos/boards/${encodeURIComponent(b.id)}/cards`, { method: 'POST', body: { dev: M.dev,
          items: [{ title, text: txt, col, color, due, pinned, pin }] } })
      } else {
        const f = {}
        if (title !== c.title) f.title = title
        if (txt !== text) { f.text = txt; if (locked) f.pin = unlocked.pin }
        if (color !== c.color) f.color = color
        if (due !== c.due) f.due = due
        if (pinned !== !!c.pinned) f.pinned = pinned
        if (col && col !== (c.col || first)) f.col = col
        if (priv && !locked) { f.lock = true; f.pin = pin }
        if (!priv && locked) { f.lock = false; f.pin = unlocked.pin }
        if (Object.keys(f).length) await putCard(b, c, f)
      }
      await M.load()
      s.close(); if (back) back()
      return true
    } })
    const s = HO.sheet({ title: isNew ? 'Neuer Eintrag' : (locked ? 'Private Notiz' : 'Eintrag'), body, actions })
    returning(s, back)
    s.el.addEventListener('click', e => {
      const sw = e.target.closest('[data-color]')
      if (!sw) return
      color = sw.dataset.color
      s.el.querySelectorAll('[data-color]').forEach(x => {
        x.classList.toggle('sel', x.dataset.color === color)
        x.setAttribute('aria-pressed', String(x.dataset.color === color))
      })
    })
    s.el.querySelector('#mPriv').addEventListener('change', e => { if (!locked) s.el.querySelector('#mPinBox').hidden = !e.target.checked })
  }

  /* ---------- A private note: first the PIN, then its dialog */
  function openLocked(b, c, back) {
    const s = HO.sheet({ title: c.title || 'Private Notiz',
      body: `<p class="small muted m0 mb12">Diese Notiz ist mit einer PIN geschützt.</p>
        <label class="field"><span>PIN</span><input type="password" id="mPin" maxlength="32" autocomplete="off"></label><div class="err mt8" id="mErr"></div>`,
      actions: [{ label: 'Abbrechen', kind: 'ghost', onClick: () => { if (back) setTimeout(back, 0) } },
        { label: 'Öffnen', kind: 'primary', onClick: async sh => {
          const pin = sh.el.querySelector('#mPin').value
          try {
            const r = await HO.api(`memos/boards/${encodeURIComponent(b.id)}/cards/${encodeURIComponent(c.id)}/open`, { method: 'POST', body: { pin } })
            sh.close()
            editCard(b, c, back, { pin, text: r.text })
          } catch (err) { sh.el.querySelector('#mErr').textContent = err.message }
          return true
        } }] })
    returning(s, back)
    s.el.querySelector('#mPin').addEventListener('keydown', e => { if (e.key === 'Enter') s.el.querySelector('[data-a="1"]').click() })
  }

  /* ---------- A board in the floor plan (since 0.37): chosen in its dialog here as well, not only by dragging it onto an
     Objekt in the floor plan editor – many never find that way. On an Objekt of any floor, or on a new one beside a
     placed device (floorplan.js linkBoard). */
  // What the dialog offers: the Objekte by floor, the placed devices, and where the board hangs now ("" = nowhere).
  async function planChoices(b) {
    const ov = HO.state.overview
    const got = await Promise.all([HO.api('floorplan', { busy: false }), ov && ov.devices ? ov.devices : HO.api('devices', { busy: false })])
    const plan = got[0], dev = {}
    if (!HO.floorplan || !HO.floorplan.hasWalls(plan)) return { none: true }
    ;(got[1] || []).forEach(d => { dev[d.id] = d })
    const floors = HO.floorplan.floorsOf(plan), many = floors.length > 1, kind = {}
    HO.floorplan.loadsOf(plan).forEach(l => { kind[l.id] = l.kind_label })
    const byLabel = (x, y) => HO.byName(x.label, y.label), groups = []
    let was = ''
    floors.forEach(f => {
      const opts = (f.loads || []).map(l => {
        if (l.board === b.id) was = 'load:' + l.id
        const other = l.board && l.board !== b.id ? M.board(l.board) : null, carrier = l.device_id && dev[l.device_id]
        return { value: 'load:' + l.id, label: (l.name || kind[l.id] || 'Objekt') + (carrier ? ' · an ' + carrier.name : '') + (other ? ` – trägt „${other.name}“` : '') }
      }).sort(byLabel)
      if (opts.length) groups.push({ label: 'Objekte' + (many ? ' · ' + f.label : ''), opts })
    })
    const placed = HO.floorplan.placedOf(plan).filter(p => dev[p.id]).map(p => ({ value: 'dev:' + p.id,
      label: dev[p.id].name + (dev[p.id].room ? ' · ' + dev[p.id].room : '') + (many ? ' · ' + p.floor_label : '') })).sort(byLabel)
    if (placed.length) groups.push({ label: 'Neues Objekt neben einem Gerät', opts: placed })
    return { groups, value: was, was }
  }
  // The field "Im Grundriss" of the board dialog: while it is read, without a floor plan, or the choice.
  function placeHTML(place) {
    const head = '<span>Im Grundriss</span>'
    if (!place) return `${head}<span class="hint">Wird gelesen …</span>`
    if (place.failed) return `${head}<span class="hint">Der Grundriss ließ sich gerade nicht lesen.</span>`
    if (place.none) return `${head}<span class="hint">Noch kein Grundriss gezeichnet. Steht einer, hängst du das Board hier an ein Objekt – etwa den Kühlschrank.</span>`
    return `${head}<select id="mbLoad" aria-label="Im Grundriss"><option value="">Nicht verknüpft</option>${place.groups.map(g =>
      `<optgroup label="${esc(g.label)}">${g.opts.map(o => `<option value="${esc(o.value)}" ${o.value === place.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</optgroup>`).join('')}</select>
      <span class="hint">Antippen des Objekts im Grundriss öffnet das Board, seine Zahl zeigt, was neu ist. Bei einem Gerät steht das Board als neues Objekt daneben – verschieben kannst du es im Grundriss-Editor.</span>`
  }
  // Store the choice: the floor plan read anew (the editor may have saved meanwhile), the board moved, saved.
  async function placeBoard(b, value) {
    const plan = await HO.api('floorplan')
    const to = !value ? null : value.indexOf('load:') === 0 ? { load: value.slice(5) } : { device: value.slice(4) }
    const saved = await HO.api('floorplan', { method: 'PUT', body: HO.floorplan.linkBoard(plan, b, to) })
    if (HO.state.overview && saved && typeof saved === 'object') HO.state.overview.floorplan = saved   // the home page shows it at once
  }

  /* ---------- Dialog of a board: new (with a layout to start from) or its settings */
  function editBoard(b, preset) {
    const isNew = !b, d = M.data
    const st = { name: b ? b.name : (preset === 'shopping' ? 'Einkauf' : ''), folder: b ? b.folder : (HO.memos.folderShown || ''), place: null,
      layout: b ? b.layout : (preset || 'list'), notify: b ? b.notify !== false : true,
      cols: b && b.columns.length ? b.columns.map(c => ({ id: c.id, name: c.name })) : KANBAN_START.map(name => ({ id: '', name })) }
    const html = () => `<label class="field"><span>Name</span><input type="text" id="mbName" maxlength="40" value="${esc(st.name)}" placeholder="z. B. Familie" autocomplete="off"></label>
      <div class="field"><span>Darstellung</span><div class="seg memo-layouts">${LAYOUTS.map(l =>
        `<button type="button" data-layout="${l[0]}" class="${l[0] === st.layout ? 'active' : ''}" aria-pressed="${l[0] === st.layout}" aria-label="${l[1]}">${HO.icon(l[2], 'sm')}<span class="lbl">${l[1]}</span></button>`).join('')}</div>
        <span class="hint">${esc(LAYOUT_HINT[st.layout])}</span></div>
      <label class="field"><span>Ordner</span><select id="mbFolder"><option value="">Ohne Ordner</option>${d.folders.map(f =>
        `<option value="${esc(f.id)}" ${f.id === st.folder ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
      ${st.layout === 'kanban' ? `<div class="field"><span>Spalten</span><div class="stack memo-colsedit">${st.cols.map((c, i) =>
        `<div class="row g8"><input type="text" class="grow" data-col="${i}" maxlength="40" value="${esc(c.name)}" aria-label="Name der Spalte ${i + 1}">
          <button type="button" class="btn-icon" data-coldel="${i}" aria-label="Spalte ${i + 1} entfernen" title="Spalte entfernen" ${st.cols.length < 2 ? 'disabled' : ''}>${HO.icon('trash', 'sm')}</button></div>`).join('')}</div>
        <div><button type="button" class="btn sm" data-coladd ${st.cols.length >= 8 ? 'disabled' : ''}>${HO.icon('plus', 'sm')}Spalte</button></div>
        <span class="hint">Karten einer entfernten Spalte wandern in die erste.</span></div>` : ''}
      <div class="row between g8 mt14"><div class="minw0"><b>Push-Nachrichten</b> ${HO.proTag('memo_push')}
        <div class="small muted">Neue Einträge auf die Geräte melden, die Push für die Pinnwand eingeschaltet haben.</div></div>
        <button type="button" class="room-switch${st.notify ? ' on' : ''}" data-notify role="switch" aria-checked="${st.notify}" aria-label="Push-Nachrichten für dieses Board"></button></div>
      ${isNew ? '' : `<div class="field mt14" id="mbPlace">${placeHTML(st.place)}</div>`}
      <div class="err mt8" id="mbErr"></div>`
    // keep what was typed before the dialog draws itself anew
    const keep = s => {
      st.name = s.el.querySelector('#mbName').value
      st.folder = s.el.querySelector('#mbFolder').value
      s.el.querySelectorAll('[data-col]').forEach(x => { st.cols[+x.dataset.col].name = x.value })
      const at = s.el.querySelector('#mbLoad')
      if (at && st.place) st.place.value = at.value
    }
    const actions = []
    if (!isNew) actions.push({ label: 'Löschen', kind: 'ghost danger', onClick: async () => {
      if (!await HO.confirm(`„${b.name}“ und alle Einträge darin löschen?`, { title: 'Board löschen?', ok: 'Löschen', danger: true })) return true
      await HO.api('memos/boards/' + encodeURIComponent(b.id), { method: 'DELETE' })
      await M.load()
      location.hash = 'memos'
    } })
    actions.push({ label: 'Abbrechen', kind: 'ghost' })
    actions.push({ label: isNew ? 'Anlegen' : 'Speichern', kind: 'primary', onClick: async s => {
      keep(s)
      const name = st.name.trim()
      if (!name) { s.el.querySelector('#mbErr').textContent = 'Gib dem Board einen Namen.'; return true }
      const cols = st.cols.map(c => ({ id: c.id, name: c.name.trim() || 'Spalte' }))
      let id = b && b.id
      if (isNew) {
        const made = await HO.api('memos/boards', { method: 'POST', body: { name, layout: st.layout, folder: st.folder } })
        id = made.id
        if (st.layout === 'kanban') await HO.api('memos/boards/' + encodeURIComponent(id), { method: 'PUT', body: { columns: cols, notify: st.notify } })
        else if (!st.notify) await HO.api('memos/boards/' + encodeURIComponent(id), { method: 'PUT', body: { notify: false } })
      } else {
        const body = { name, layout: st.layout, folder: st.folder, notify: st.notify }
        if (st.layout === 'kanban') body.columns = cols
        await HO.api('memos/boards/' + encodeURIComponent(id), { method: 'PUT', body })
        if (st.place && st.place.value !== st.place.was) await placeBoard(Object.assign({}, b, { name, layout: st.layout }), st.place.value)
      }
      await M.load()
      if (isNew) location.hash = 'memos?board=' + encodeURIComponent(id)
    } })
    const s = HO.sheet({ title: isNew ? 'Board anlegen' : 'Board bearbeiten', body: html(), actions })
    // where the board hangs in the floor plan: read after the dialog opened, only that field draws anew
    if (!isNew) {
      planChoices(b).then(place => { st.place = place }, () => { st.place = { failed: true } }).then(() => {
        const box = s.el.querySelector('#mbPlace')
        if (box) HO.setHTML(box, placeHTML(st.place))
      })
    }
    s.el.addEventListener('click', e => {
      const lay = e.target.closest('[data-layout]'), del = e.target.closest('[data-coldel]')
      if (lay) { keep(s); st.layout = lay.dataset.layout; HO.setHTML(s.body(), html()) }
      else if (del) { keep(s); st.cols.splice(+del.dataset.coldel, 1); HO.setHTML(s.body(), html()) }
      else if (e.target.closest('[data-coladd]')) { keep(s); st.cols.push({ id: '', name: '' }); HO.setHTML(s.body(), html()); const all = s.el.querySelectorAll('[data-col]'); all[all.length - 1].focus() }
      else if (e.target.closest('[data-notify]')) {
        st.notify = !st.notify
        const sw = e.target.closest('[data-notify]')
        sw.classList.toggle('on', st.notify); sw.setAttribute('aria-checked', String(st.notify))
      }
    })
  }

  /* ---------- Folders: name, add, delete (boards stay, without a folder) – saved as you go */
  function foldersSheet() {
    const html = () => {   // the folders as name fields, the line for a new one
      const fs = M.data.folders
      return `${fs.length ? `<div class="stack">${fs.map(f => `<div class="row g8"><input type="text" class="grow" data-fname="${esc(f.id)}" maxlength="40" value="${esc(f.name)}" aria-label="Name des Ordners">
          <button type="button" class="btn-icon" data-fdel="${esc(f.id)}" aria-label="Ordner „${esc(f.name)}“ löschen" title="Löschen">${HO.icon('trash', 'sm')}</button></div>`).join('')}</div>`
        : '<p class="small muted m0">Noch keine Ordner. Mit Ordnern sortierst du Boards – etwa „Familie“, „Haushalt“, „Privat“.</p>'}
        <form class="row g8 mt14" data-fadd><input type="text" class="grow" id="mfNew" maxlength="40" placeholder="Neuer Ordner" aria-label="Name des neuen Ordners" autocomplete="off">
          <button type="submit" class="btn">${HO.icon('plus', 'sm')}Anlegen</button></form>`
    }
    const s = HO.sheet({ title: 'Ordner', body: html(), actions: [{ label: 'Fertig', kind: 'primary' }] })
    const redraw = () => HO.setHTML(s.body(), html())
    s.el.addEventListener('submit', async e => {
      e.preventDefault()
      const name = s.el.querySelector('#mfNew').value.trim()
      if (!name) return
      try { await HO.api('memos/folders', { method: 'POST', body: { name } }); await M.load(); redraw() } catch (err) { HO.toast(err.message, 'bad') }
    })
    s.el.addEventListener('change', async e => {
      const id = e.target.dataset && e.target.dataset.fname
      if (!id || !e.target.value.trim()) return
      try { await HO.api('memos/folders/' + encodeURIComponent(id), { method: 'PUT', body: { name: e.target.value.trim() } }); await M.load() } catch (err) { HO.toast(err.message, 'bad') }
    })
    s.el.addEventListener('click', async e => {
      const del = e.target.closest('[data-fdel]')
      if (!del) return
      const f = M.data.folders.find(x => x.id === del.dataset.fdel)
      if (!f || !await HO.confirm(`Ordner „${f.name}“ löschen? Die Boards darin bleiben erhalten.`, { title: 'Ordner löschen?', ok: 'Löschen', danger: true })) return
      try { await HO.api('memos/folders/' + encodeURIComponent(f.id), { method: 'DELETE' }); await M.load(); redraw() } catch (err) { HO.toast(err.message, 'bad') }
    })
  }

  /* ---------- A board as a dialog (floor plan, widget): the same view as on the page */
  M.sheet = function (bid) {
    const b = M.board(bid)
    if (!b) { HO.toast('Dieses Board gibt es nicht mehr.', 'warn'); return }
    const s = HO.sheet({ title: b.name, size: 'xl',
      body: '<div class="memo-board in-sheet"></div>',
      actions: [{ label: 'Pinnwand öffnen', kind: 'ghost', onClick: () => { location.hash = 'memos?board=' + encodeURIComponent(bid) } },
        { label: 'Fertig', kind: 'primary' }] })
    boardView(s.el.querySelector('.memo-board'), bid, { sheet: s })
  }

  /* ---------- The page */
  // Summary line of a board tile.
  function stateOf(b) {
    if (b.layout === 'kanban') {
      const first = b.columns.length ? b.columns[0].id : ''
      return b.columns.map(col => `${col.name} ${b.cards.filter(c => (c.col || first) === col.id).length}`).join(' · ')
    }
    if (b.layout === 'notes') return b.cards.length === 1 ? '1 Notiz' : `${b.cards.length} Notizen`
    const open = b.cards.filter(c => !c.done).length
    return open ? `${open} offen` : (b.cards.length ? 'alles erledigt' : 'leer')
  }
  // A tile of the overview: symbol of the layout, count of what is new, state and the first open entries.
  function tileHTML(b) {
    const n = M.unread(b.id), preview = M.openOf(b).slice(0, 3).map(labelOf).join(', ')
    return `<button type="button" class="tile memo-tile" data-open="${esc(b.id)}" aria-label="${esc(b.name)}${n ? `, ${n} neu` : ''}">
      <span class="t-top"><span class="dev-ic">${HO.icon(layoutOf(b.layout)[2])}</span>${n ? `<span class="badge accent">${n} neu</span>` : ''}</span>
      <span class="t-name">${esc(b.name)}</span>
      <span class="t-state">${esc(stateOf(b))}${preview ? `<span class="memo-preview">${esc(preview)}</span>` : ''}</span></button>`
  }
  // The overview: head, folder chips, the tiles by folder (or the empty state) and the push switch of this device.
  function overviewHTML(folder) {
    const d = M.data, boards = d.boards, folders = d.folders
    const loose = boards.filter(b => !b.folder)
    const groups = folder ? folders.filter(f => f.id === folder).concat(folder === '-' ? [{ id: '', name: 'Ohne Ordner' }] : [])
      : folders.concat(loose.length ? [{ id: '', name: 'Ohne Ordner' }] : [])
    const chips = folders.length ? `<div class="chips scroll mb12" role="group" aria-label="Ordner">
        <button type="button" class="chip${!folder ? ' active' : ''}" data-folder="" aria-pressed="${!folder}">Alle</button>
        ${folders.map(f => `<button type="button" class="chip${folder === f.id ? ' active' : ''}" data-folder="${esc(f.id)}" aria-pressed="${folder === f.id}">${HO.icon('folder', 'sm')}${esc(f.name)}</button>`).join('')}
        ${loose.length ? `<button type="button" class="chip${folder === '-' ? ' active' : ''}" data-folder="-" aria-pressed="${folder === '-'}">Ohne Ordner</button>` : ''}</div>` : ''
    const me = d.me || {}, can = HO.can('memo_push'), on = can && me.push !== false
    return `<div class="section-head"><div class="minw0"><h2 class="m0">Pinnwand</h2><div class="small muted">Einkauf, Nachrichten und Notizen für alle im Haushalt.</div></div>
        <div class="row g8"><button type="button" class="btn" data-m="folders" aria-label="Ordner">${HO.icon('folder', 'sm')}<span class="lbl">Ordner</span></button>
          <button type="button" class="btn primary" data-m="new" aria-label="Board anlegen">${HO.icon('plus', 'sm')}<span class="lbl">Board anlegen</span></button></div></div>
      ${d.outdated ? `<div class="notice warn mb12">${HO.icon('warn')}<div>Die Pinnwand stammt aus einer anderen Version von ComfyOS und wird nicht gezeigt. Was du jetzt anlegst, ersetzt sie.</div></div>` : ''}
      ${chips}
      ${!boards.length ? `<div class="card"><div class="empty">${HO.icon('note')}<div><b>Noch keine Boards</b></div>
          <div class="small mt4">Hier hängen eure Einkaufsliste, Nachrichten an alle und private Notizen.</div>
          <button type="button" class="btn mt12" data-m="shopping">${HO.icon('cart', 'sm')}Einkaufsliste anlegen</button></div></div>`
        : groups.map(g => {
          const list = boards.filter(b => b.folder === g.id)
          if (!list.length) return folder ? `<div class="card"><div class="empty">${HO.icon('folder')}<div>Dieser Ordner ist leer.</div></div></div>` : ''
          return `${folders.length ? `<div class="eyebrow mt16 mb8">${esc(g.name)}</div>` : ''}<div class="tiles memo-tiles">${list.map(tileHTML).join('')}</div>`
        }).join('')}
      <section class="card mt20"><div class="card-head"><div><div class="eyebrow">Dieses Gerät</div><h3>Benachrichtigungen</h3></div>${HO.icon('bell')}</div>
        <div class="row between g8"><div class="minw0"><b>Neue Einträge melden</b> ${HO.proTag('memo_push')}
          <div class="small muted">${can ? 'Als Push-Nachricht, wenn jemand anderes etwas an ein Board schreibt. Push schaltest du unter System → Benachrichtigungen für dieses Gerät ein.'
            : 'Push-Nachrichten der Pinnwand gehören zu ComfyOS Pro. In der App siehst du Neues immer an der Zahl oben rechts.'}</div></div>
          <button type="button" class="room-switch${on ? ' on' : ''}" data-m="push" role="switch" aria-checked="${on}" aria-label="Neue Einträge auf diesem Gerät melden" ${can ? '' : 'disabled'}></button></div></section>`
  }
  // Head of a board page: back, name, menu, and the boards of its folder as tabs.
  function boardPageHTML(b) {
    const d = M.data, folder = d.folders.find(f => f.id === b.folder)
    const sib = d.boards.filter(x => x.folder === b.folder)
    return `<div class="section-head"><div class="row g8 minw0"><button type="button" class="btn-icon" data-m="back" aria-label="Zur Übersicht der Pinnwand" title="Übersicht">${HO.icon('back')}</button>
        <div class="minw0"><h2 class="m0 memo-title">${esc(b.name)}</h2><div class="small muted">${folder ? esc(folder.name) + ' · ' : ''}${layoutOf(b.layout)[1]}</div></div></div>
        <button type="button" class="btn-icon" data-m="menu" aria-label="Weitere Aktionen" title="Weitere Aktionen">${HO.icon('more')}</button></div>
      ${sib.length > 1 ? `<div class="chips scroll memo-tabs mb12" role="group" aria-label="Boards${folder ? ' in ' + esc(folder.name) : ''}">${sib.map(x => {
        const n = M.unread(x.id)
        return `<button type="button" class="chip${x.id === b.id ? ' active' : ''}" data-open="${esc(x.id)}" aria-pressed="${x.id === b.id}">${esc(x.name)}${n ? ` <span class="badge sm accent">${n} neu</span>` : ''}</button>`
      }).join('')}</div>` : ''}
      <div class="card memo-board" id="memoBoard"></div>`
  }

  let pageOff = null, view = null
  HO.pages.memos = {
    title: 'Pinnwand',
    // the overview, or a board with `board=` in the hash
    async render(page) {
      const params = {}
      String(HO.hashParams || '').split('&').forEach(p => { const i = p.indexOf('='); if (i > 0) params[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)) })
      if (!M.data) {
        page.innerHTML = '<div class="card"><div class="spinner"></div></div>'
        await M.load()
      }
      const bid = params.board && M.board(params.board) ? params.board : ''
      M.folderShown = bid ? M.board(bid).folder : (params.folder || '')
      const draw = () => {   // draw the page; a board keeps its view and only gets a new head
        if (bid) {
          const b = M.board(bid)
          if (!b) { location.hash = 'memos'; return }
          const head = boardPageHTML(b)
          if (!view) { page.innerHTML = head; view = boardView(page.querySelector('#memoBoard'), bid) }
          else {   // redraw only the head – the board draws itself
            const tmp = document.createElement('div')
            tmp.innerHTML = head
            HO.setHTML(page.querySelector('.section-head'), tmp.querySelector('.section-head').innerHTML)
            const chips = page.querySelector('.memo-tabs'), fresh = tmp.querySelector('.memo-tabs')
            if (chips && fresh) HO.setHTML(chips, fresh.innerHTML)
          }
        } else HO.setHTML(page, overviewHTML(M.folderShown))
      }
      draw()
      pageOff = M.onChange(draw)
      M.pageOpen = true
      topButton()
      page.addEventListener('click', async e => {
        const t = e.target.closest('[data-m], [data-open], [data-folder]')
        if (!t) return
        if (t.dataset.open != null) { location.hash = 'memos?board=' + encodeURIComponent(t.dataset.open); return }
        if (t.dataset.folder != null) { location.hash = 'memos' + (t.dataset.folder ? '?folder=' + encodeURIComponent(t.dataset.folder) : ''); return }
        const b = bid && M.board(bid)
        try {
          switch (t.dataset.m) {
            case 'new': editBoard(null); break
            case 'shopping': editBoard(null, 'shopping'); break
            case 'folders': foldersSheet(); break
            case 'back': location.hash = 'memos' + (b && b.folder ? '?folder=' + encodeURIComponent(b.folder) : ''); break
            case 'push': {
              const want = !(M.data.me && M.data.me.push !== false)
              M.data.me = await HO.api('memos/device', { method: 'PUT', body: { dev: M.dev, push: want } })
              draw()
              if (want) M.linkPush(true)
              break
            }
            case 'menu': if (b) boardMenu(b); break
          }
        } catch (err) { HO.toast(err.message, 'bad') }
      })
    },
    // leave the page: unsubscribe, the board stops counting as open
    destroy() {
      if (pageOff) pageOff()
      if (view) view.destroy()
      pageOff = null; view = null
      M.pageOpen = false
      topButton()
    }
  }

  // Further actions of a board on its page.
  function boardMenu(b) {
    const d = M.data, at = d.boards.indexOf(b), done = b.cards.filter(c => c.done).length
    const move = async step => {   // one place forward or back in the order of the boards
      const ids = d.boards.map(x => x.id), j = at + step
      if (j < 0 || j >= ids.length) return
      ids.splice(at, 1); ids.splice(j, 0, b.id)
      try { await HO.api('memos/order', { method: 'PUT', body: { folders: d.folders.map(f => f.id), boards: ids } }); await M.load() } catch (err) { HO.toast(err.message, 'bad') }
    }
    const items = [{ label: 'Bearbeiten', icon: 'edit', onClick: () => editBoard(b) }]
    if (done && b.layout !== 'kanban' && b.layout !== 'notes') items.push({ label: `Erledigte löschen (${done})`, icon: 'trash', onClick: async () => {
      try { await HO.api(`memos/boards/${encodeURIComponent(b.id)}/clear`, { method: 'POST' }); await M.load() } catch (err) { HO.toast(err.message, 'bad') }
    } })
    if (at > 0) items.push({ label: 'Nach vorn', icon: 'back', onClick: () => move(-1) })
    if (at < d.boards.length - 1) items.push({ label: 'Nach hinten', icon: 'chevron', onClick: () => move(1) })
    items.push({ label: 'Löschen', icon: 'trash', danger: true, onClick: async () => {
      if (!await HO.confirm(`„${b.name}“ und alle Einträge darin löschen?`, { title: 'Board löschen?', ok: 'Löschen', danger: true })) return
      try { await HO.api('memos/boards/' + encodeURIComponent(b.id), { method: 'DELETE' }); await M.load(); location.hash = 'memos' } catch (err) { HO.toast(err.message, 'bad') }
    } })
    HO.menu(b.name, items)
  }

  // A tap on something that opens a board (the widget "Pinnwand"): the board as a dialog.
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-memo-open]')
    if (!t || t.closest('.wg-board.editing')) return   // the widget editor: a tap selects the widget
    M.sheet(t.dataset.memoOpen)
  })
})(window.HO)
