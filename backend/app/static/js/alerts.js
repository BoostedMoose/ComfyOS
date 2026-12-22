/* ComfyOS – Wächter (since 0.36): watchers that report when something stays outside its range for a while, and the
   notices ("Hinweise") they raised. Stored and run on the server (alerts_store.py, alerts.py); here:

   - HO.alerts.of(id), issues(d), stat(), summary(): the raised notices for the device flags, the floor plan, the key
     figure "Wächter" and the widget "Geräte und Wächter" (they arrive with /api/overview and as the live message
     {"type": "alerts"}). Since 0.41.0 they are the one place for warnings – the former key figure "Geräte online"
     with "Handlungsbedarf" is gone.
   - the tile "Wächter" under System → Alarm & Wächter (cardHTML, mount): every watcher with its switch, a dialog to set it
     up, own watchers, the notices raised right now and push of the watchers on this device.
   - the part "Wächter" in the dialog of a device (deviceHTML, bindDevice): which watchers look at the device and own
     values for it ("entkoppeln") or off for this device alone. */
(function (HO) {
  'use strict'
  const A = HO.alerts = { data: null }
  const esc = HO.esc
  const GROUPS = [['heat', 'Heizung', ['heat_low', 'heat_high', 'window_heat', 'frost']],
    ['climate', 'Raumklima', ['humid_high', 'humid_low']],
    ['safety', 'Geräte und Sicherheit', ['smoke', 'offline', 'battery', 'fault', 'away_open', 'away_on', 'plugin', 'sync']]]
  const HOLDS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440, 2880, 4320, 10080]
  // what the device flags show anyway – a notice of these types adds nothing there
  const SHOWN = ['offline', 'battery', 'fault', 'alarm']
  // types that watch no device: a plugin's connection, the heating sync (since 0.41.0)
  const NO_DEVICE = ['plugin', 'sync']
  // device types a built-in type can watch at all
  const TYPE_KINDS = { below_target: ['thermostat'], above_target: ['thermostat'], window_heating: ['contact'],
    away_open: ['contact'], away_on: ['light', 'switch'] }
  const HINTS = {
    heat_low: 'Fenster zu, Thermostat erreichbar, Soll ab 10 °C – und der Raum bleibt trotzdem kalt: Ventil klemmt, Luft im Heizkörper oder die Heizung läuft nicht. Ein neues Soll (Heizplan) startet die Wartezeit neu.',
    heat_high: 'Der Raum bleibt deutlich über dem Soll, obwohl das Ventil offen ist oder es draußen kälter als das Soll ist – das Ventil klemmt oder das Thermostat misst falsch.',
    window_heat: 'Ein Fenster bleibt offen, während im Raum geheizt wird (Soll ab 10 °C) und es draußen kühler als 15 °C ist.',
    frost: 'Ein Raum kühlt so weit aus, dass Leitungen einfrieren könnten.',
    humid_high: 'Feuchte Luft über längere Zeit begünstigt Schimmel – Zeit zum Lüften.',
    humid_low: 'Sehr trockene Luft über viele Stunden.',
    smoke: 'Ein Rauchmelder meldet Alarm – sofort und immer als Push.',
    offline: 'Ein Gerät antwortet länger nicht. Ist ein ganzes Plugin weg, meldet das der Wächter „Verbindung gestört“.',
    battery: 'Ein Gerät meldet eine schwache Batterie oder höchstens 20 %.',
    fault: 'Ein Gerät meldet einen Fehler.',
    away_open: 'Ein Fenster oder eine Tür ist offen, obwohl ComfyOS auf „Abwesend“ steht.',
    away_on: 'Licht bleibt an, obwohl ComfyOS auf „Abwesend“ steht.',
    plugin: 'Ein Plugin hat länger keine Verbindung zu seinem Gerät (Home Base, Bridge, Broker …).',
    sync: 'Der Abgleich der Heizpläne mit einem anderen System (bisher der Magenta-Sync der Home Base) klappt länger nicht – Änderungen kommen dort nicht an.' }

  /* ---------- notices */
  // The raised notices (newest first) as the home page knows them.
  A.active = () => (HO.state.overview && HO.state.overview.alerts) || []
  // Visible notices of one device.
  A.of = id => A.active().filter(a => a.device === id && !a.dismissed)
  // Notices of a device as issues (HO.devIssues) – without those the device flags show anyway. Since 0.41.0 with
  // "Fenster offen bei Abwesenheit": the key figure that used to name it is gone.
  A.issues = d => A.of(d.id).filter(a => SHOWN.indexOf(a.type) < 0)
    .map(a => ({ k: 'error', t: a.title + ': ' + a.detail, alert: a.key }))
  // Lines for the widget "Geräte und Wächter": every notice still shown; three and more as one line.
  A.summary = () => {
    const list = A.active().filter(a => !a.dismissed)
    if (list.length > 2) return [list.length + ' Hinweise der Wächter']
    return list.map(a => a.title + ': ' + a.place)
  }
  // The key figure "Wächter" of the home page (since 0.37.1): notices still shown, whether an alarm is among them, the note.
  A.stat = () => {
    const shown = A.active().filter(a => !a.dismissed), bad = shown.some(a => a.level === 'bad')
    return { count: shown.length, tone: bad ? 'bad' : shown.length ? 'warn' : '',
      note: !shown.length ? 'Alles im Rahmen' : shown.length === 1 ? shown[0].title : shown.length + ' Hinweise' }
  }
  // Dialog of the key figure: the notices raised right now, each with "Ausblenden" and "Löschen", "Alle löschen" and the
  // way to the watchers.
  A.sheet = () => {
    // The content: the notices, or that nothing is reported.
    const body = () => {
      const list = A.active()
      return list.length ? noticeList(list)
        : `<div class="empty">${HO.icon('check')}<div>Alles im Rahmen.</div><div class="tiny">Die Wächter melden sich, wenn etwas länger außerhalb des Sollbereichs bleibt.</div></div>`
    }
    const s = HO.sheet({ title: 'Wächter', body: `<div data-al-sheet>${body()}</div>`,
      actions: [{ label: 'Wächter einstellen', kind: 'ghost', onClick: () => { location.hash = 'settings?show=alerts' } }, { label: 'Fertig', kind: 'primary' }] })
    s.el.addEventListener('click', async e => {
      if (!await noticeAction(e)) return
      HO.setHTML(s.el.querySelector('[data-al-sheet]'), body())
    })
  }
  // "Ausblenden", "Löschen" or "Alle löschen" on a list of notices (tile and dialog); true if one was tapped.
  async function noticeAction(e) {
    const t = e.target.closest('[data-al-dismiss], [data-al-clear], [data-al-clear-all]')
    if (!t) return false
    e.stopPropagation()
    if (t.dataset.alDismiss) await A.dismiss(t.dataset.alDismiss)
    else await A.clear(t.dataset.alClear || null)
    return true
  }
  // Delete one notice (`key`) or all (null), since 0.38.0: gone on every device – while its condition still holds, its
  // watcher raises it again after its waiting time (unlike "Ausblenden", which hides it until the condition is gone).
  A.clear = async key => {
    try {
      await HO.api('alerts/clear', { method: 'POST', body: key ? { key } : { all: true } })
      const keep = a => key ? a.key !== key : false, ov = HO.state.overview
      if (ov && ov.alerts) ov.alerts = ov.alerts.filter(keep)
      if (A.data && A.data.active) A.data.active = A.data.active.filter(keep)
    } catch (e) { HO.toast(e.message, 'bad') }
  }
  // Hide a notice on every device until its condition is gone.
  A.dismiss = async key => {
    try {
      await HO.api('alerts/dismiss', { method: 'POST', body: { key } })
      A.active().concat((A.data && A.data.active) || []).forEach(a => { if (a.key === key) a.dismissed = true })
    } catch (e) { HO.toast(e.message, 'bad') }
  }

  /* ---------- texts */
  const fmtHold = m => !m ? 'sofort' : m < 60 ? m + ' min' : m % 1440 === 0 ? (m / 1440 === 1 ? '1 Tag' : m / 1440 + ' Tage')
    : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '')
  const unitOf = prop => ((A.data && A.data.props[prop]) || {}).unit || ''
  const val = (v, unit) => HO.num(v) + (unit ? ' ' + unit : '')
  // What a watcher reacts to with the parameters `p` (the watcher, or the watcher with the values of a device).
  function condText(r, p) {
    switch (r.type) {
      case 'below_target': return val(p.delta, '°C') + ' unter Soll'
      case 'above_target': return val(p.delta, '°C') + ' über Soll'
      case 'window_heating': return 'offen beim Heizen'
      case 'range': {
        const info = (A.data && A.data.props[r.prop]) || { label: r.prop, unit: '' }
        const parts = [p.below != null ? 'unter ' + val(p.below, info.unit) : '', p.above != null ? 'über ' + val(p.above, info.unit) : ''].filter(Boolean)
        return info.label + ' ' + (parts.join(' oder ') || '– keine Grenze')
      }
      case 'state': {
        const words = (A.data && A.data.states[r.prop]) || { on: 'ja', off: 'nein' }
        return p.value === false ? words.off : words.on
      }
      case 'alarm': return 'Alarm'
      case 'offline': return 'kein Kontakt'
      case 'battery': return 'Batterie schwach'
      case 'fault': return 'Fehlermeldung'
      case 'away_open': return 'offen bei Abwesenheit'
      case 'away_on': return 'an bei Abwesenheit'
      case 'plugin': return 'Plugin ohne Verbindung'
      case 'sync': return 'Abgleich gestört'
    }
    return ''
  }
  // Which devices a watcher looks at, in words.
  function scopeText(r) {
    if (r.type === 'plugin') return 'alle Plugins'
    if (r.type === 'sync') return 'Heizungsabgleich'
    if (r.devices.length) return r.devices.length === 1 ? '1 Gerät' : r.devices.length + ' Geräte'
    if (!r.kinds.length) return 'alle Geräte'
    return r.kinds.map(k => HO.kindLabel[k] || k).join(', ')
  }
  // One line under the name of a watcher: condition · after how long · for which devices · exceptions.
  function summary(r) {
    const n = Object.keys(r.exceptions || {}).length
    return [condText(r, r), r.hold ? 'nach ' + fmtHold(r.hold) : 'sofort', scopeText(r), n ? (n === 1 ? '1 Ausnahme' : n + ' Ausnahmen') : '']
      .filter(Boolean).join(' · ')
  }

  /* ---------- which devices fit */
  const devices = () => ((HO.state.overview && HO.state.overview.devices) || []).slice()
    .sort((a, b) => HO.byName((a.room || '~') + a.name, (b.room || '~') + b.name))
  // Can this watcher look at the device at all (the type of the device or the value it reports)?
  function fits(r, d) {
    if (NO_DEVICE.indexOf(r.type) >= 0) return false
    if (r.type === 'range' || r.type === 'state') return d[r.prop] != null
    const kinds = TYPE_KINDS[r.type]
    if (r.type === 'alarm') return d.alarm != null || d.kind === 'smoke'
    return !kinds || kinds.indexOf(d.kind) >= 0
  }
  // Does the watcher look at this device (scope and fit)?
  function watches(r, d) {
    if (!fits(r, d)) return false
    return r.devices.length ? r.devices.indexOf(d.id) >= 0 : !r.kinds.length || r.kinds.indexOf(d.kind) >= 0
  }
  // Device types worth offering for a watcher: those of the fitting devices and those already chosen.
  function kindChoices(r) {
    const have = {}
    devices().forEach(d => { if (fits(r, d)) have[d.kind || 'unknown'] = true })
    r.kinds.forEach(k => { have[k] = true })
    return ((A.data && A.data.kinds) || Object.keys(HO.kindLabel)).filter(k => have[k])
  }

  /* ---------- loading and saving */
  // Load the watchers from the server (the tile and the dialogs share them).
  A.load = async () => {
    A.data = await HO.api('alerts')
    if (HO.state.overview) HO.state.overview.alerts = A.data.active
    return A.data
  }
  // A watcher in the form the server takes.
  const plain = r => ({ id: r.id, type: r.type, name: r.builtin ? '' : r.name, on: r.on, push: r.push, hold: r.hold, prop: r.prop,
    below: r.below, above: r.above, delta: r.delta, value: r.value, kinds: r.kinds, devices: r.devices, exceptions: r.exceptions || {} })
  // Save all watchers, one of them replaced (`changed`), added (not there yet) or removed (`drop`).
  async function save(changed, drop) {
    const list = A.data.rules.filter(r => r.id !== drop).map(r => changed && r.id === changed.id ? changed : r)
    if (changed && !A.data.rules.some(r => r.id === changed.id)) list.push(changed)
    A.data = await HO.api('alerts/rules', { method: 'PUT', body: { rules: list.map(plain) } })
    if (HO.state.overview) HO.state.overview.alerts = A.data.active
    redraw()
    return A.data
  }

  /* ---------- tile "Wächter" (System → Alarm & Wächter) */
  let box = null
  A.cardHTML = () => `<section class="card" id="alertsCard"><div class="card-head"><div><div class="eyebrow">Hinweise</div><h3>Wächter</h3></div>${HO.icon('bell')}</div>
      <p class="small muted">Wird geladen …</p></section>`
  // A watcher as a row: name, what it watches, "Bearbeiten" and its switch.
  const ruleRow = r => `<div class="li"><div class="grow"><b>${esc(r.name)}</b><div class="tiny muted">${esc(summary(r))}${r.push ? ' · Push' : ''}</div></div>
      <button type="button" class="btn sm" data-al-edit="${esc(r.id)}" aria-label="${esc(r.name)} bearbeiten">Bearbeiten</button>
      <button type="button" class="room-switch${r.on ? ' on' : ''}" data-al-on="${esc(r.id)}" role="switch" aria-checked="${r.on}" aria-label="${esc(r.name)} ein/aus"></button></div>`
  // The notices raised right now as a collapsible group, closed until opened (since 0.37 – before an open list above the
  // watchers); its head carries the dot of the worst notice still shown and the count. "Ausblenden" for those still shown.
  // From the data of the tile – the system page may be open without the overview of the home page.
  function activeHTML() {
    const list = A.data.active || A.active()
    if (!list.length) return ''
    const shown = list.filter(a => !a.dismissed), bad = shown.some(a => a.level === 'bad')
    const state = bad ? 'Alarm' : shown.length ? 'Hinweis' : 'Alle ausgeblendet'
    return `<details class="mgroup" data-g="now"${open.now ? ' open' : ''}><summary><span class="row g8"><span class="statusdot ${bad ? 'bad' : shown.length ? 'warn' : ''}" role="img" aria-label="${state}" title="${state}"></span>Gerade gemeldet</span>
      <span class="badge">${list.length}</span></summary><div class="mlist">${noticeList(list)}</div></details>`
  }
  // The notices as rows: dot, what, where, since when – "Ausblenden" for those still shown (tile and dialog of the key figure).
  function noticeList(list) {
    const since = ts => fmtHold(Math.max(1, Math.round((Date.now() / 1000 - ts) / 60)))
    return `<div class="list">${list.map(a => `<div class="li">
        <span class="statusdot ${a.level === 'bad' ? 'bad' : 'warn'}" role="img" aria-label="${a.level === 'bad' ? 'Alarm' : 'Hinweis'}"></span>
        <div class="grow"><b>${esc(a.title)}</b><div class="small muted">${esc(a.place)}${a.detail ? ': ' + esc(a.detail) : ''}</div>
        <div class="tiny muted">seit ${esc(since(a.since))}${a.dismissed ? ' · ausgeblendet' : ''}</div></div>
        <div class="row g8">${a.dismissed ? '' : `<button type="button" class="btn sm ghost" data-al-dismiss="${esc(a.key)}">Ausblenden</button>`}
        <button type="button" class="btn-icon sm" data-al-clear="${esc(a.key)}" aria-label="${esc(a.title)} löschen" title="Löschen – kommt wieder, solange es anhält">${HO.icon('trash', 'sm')}</button></div></div>`).join('')}</div>
      ${list.length > 1 ? `<div class="form-actions mt8"><button type="button" class="btn sm ghost" data-al-clear-all>${HO.icon('trash', 'sm')} Alle löschen</button></div>` : ''}
      <p class="tiny muted m0 mt8">Ausblenden versteckt einen Hinweis, bis alles wieder passt. Gelöschte Hinweise kommen wieder, solange der Zustand anhält.</p>`
  }
  // The whole tile from A.data.
  function cardBody() {
    const d = A.data, byId = {}
    d.rules.forEach(r => { byId[r.id] = r })
    const own = d.rules.filter(r => !r.builtin)
    const group = (key, title, rows, extra) => `<details class="mgroup" data-g="${key}"${open[key] ? ' open' : ''}><summary><span>${title}</span>
        <span class="badge">${rows.filter(r => r.on).length}/${rows.length}</span></summary><div class="mlist"><div class="list">${rows.map(ruleRow).join('')}</div>${extra || ''}</div></details>`
    return `<p class="small muted">Die Wächter melden, wenn etwas länger außerhalb des Sollbereichs bleibt – am Gerät, im Grundriss und auf der Startseite, mit Push auch auf dem Handy.</p>
      ${d.outdated ? `<div class="notice warn mt12">${HO.icon('warn', 'sm')}<div>Die Wächter stammen aus einer anderen Version von ComfyOS und gelten nicht. Es gelten die Standardwerte; die nächste Änderung ersetzt sie.</div></div>` : ''}
      <div data-al-push></div>
      <div class="mgroups">${activeHTML()}${GROUPS.map(g => group(g[0], g[1], g[2].map(id => byId[id]).filter(Boolean))).join('')}
        ${group('own', 'Eigene Wächter', own, `${own.length ? '' : '<p class="small muted m0 mt8 mb8">Eigene Grenzen für einen Messwert oder einen Zustand – zum Beispiel die Temperatur im Gefrierschrank, eine Steckdose, die zu lange Strom zieht, oder eine Kühlschranktür, die offen bleibt.</p>'}
          <div class="form-actions mt8"><button type="button" class="btn sm" data-al-new ${own.length >= d.limits.own ? 'disabled' : ''}>${HO.icon('plus', 'sm')} Wächter anlegen</button></div>`)}</div>`
  }
  const open = {}     // every group closed until opened (since 0.38.0; before "Heizung" and "Eigene Wächter" were open)
  // Draw the tile again (after a change or a live message) – the open groups stay open.
  function redraw() {
    if (!box || !box.isConnected || !A.data) return
    box.querySelectorAll('details.mgroup').forEach(g => { open[g.dataset.g] = g.open })
    HO.setHTML(box.querySelector('[data-al-body]'), cardBody())
    pushLine()
  }
  // The switch "Push auf diesem Gerät" – only where this browser has push switched on (System → Benachrichtigungen).
  async function pushLine() {
    const el = box && box.querySelector('[data-al-push]')
    if (!el) return
    let sub = null
    try {
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        const reg = await navigator.serviceWorker.getRegistration('/')
        sub = reg ? await reg.pushManager.getSubscription() : null
      }
    } catch (e) { sub = null }
    let st = { linked: false, push: false }
    if (sub) { try { st = await HO.api('alerts/device', { method: 'PUT', body: { endpoint: sub.endpoint } }) } catch (e) { st = { linked: false, push: false } } }
    HO.setHTML(el, st.linked ? `<div class="row between g8 mt12"><div class="minw0"><b>Push auf diesem Gerät</b>
        <div class="small muted">Hinweise der Wächter mit Push kommen hier als Nachricht an.</div></div>
        <button type="button" class="room-switch${st.push ? ' on' : ''}" data-al-mypush="${st.push ? 0 : 1}" role="switch" aria-checked="${st.push}" aria-label="Hinweise der Wächter auf diesem Gerät melden"></button></div>`
      : '<p class="tiny muted mt8">Push-Nachrichten schaltest du unter System → Einstellungen → „Benachrichtigungen“ einmal für dieses Gerät ein.</p>')
    A.endpoint = sub ? sub.endpoint : null
  }
  // Load and draw the tile (from the settings page); the handlers sit on the tile.
  A.mount = async page => {
    const card = page.querySelector('#alertsCard')
    if (!card) return
    box = card
    const head = card.querySelector('.card-head').outerHTML
    try { await A.load() } catch (e) {
      card.innerHTML = head + `<div class="notice warn">${HO.icon('warn', 'sm')}<div>Wächter nicht verfügbar. <button type="button" class="link-btn" data-al-retry>Erneut versuchen</button></div></div>`
      card.querySelector('[data-al-retry]').onclick = () => A.mount(page)
      return
    }
    card.innerHTML = head + '<div data-al-body></div>'
    redraw()
    if (card.__alBound) return      // mounted again on the same tile (push switched): its handler is there already
    card.__alBound = true
    card.addEventListener('click', async e => {
      if (await noticeAction(e)) return redraw()
      const t = e.target.closest('[data-al-edit], [data-al-on], [data-al-new], [data-al-mypush]')
      if (!t) return
      e.stopPropagation()
      if (t.dataset.alEdit) return ruleSheet(A.data.rules.find(r => r.id === t.dataset.alEdit))
      if (t.hasAttribute('data-al-new')) return ruleSheet(null)
      if (t.dataset.alMypush) {
        try { await HO.api('alerts/device', { method: 'PUT', body: { endpoint: A.endpoint, push: t.dataset.alMypush === '1' } }) } catch (err) { HO.toast(err.message, 'bad') }
        return pushLine()
      }
      const r = A.data.rules.find(x => x.id === t.dataset.alOn)
      if (!r) return
      try { await save(Object.assign({}, r, { on: !r.on })) } catch (err) { HO.toast(err.message, 'bad'); redraw() }
    })
  }

  /* ---------- dialog of a watcher */
  const holdSelect = (id, value) => `<select id="${id}">${(HOLDS.indexOf(value) < 0 ? HOLDS.concat([value]).sort((a, b) => a - b) : HOLDS)
    .map(m => `<option value="${m}"${m === value ? ' selected' : ''}>${m ? 'nach ' + fmtHold(m) : 'sofort'}</option>`).join('')}</select>`
  const numInput = (id, value, attrs) => `<input type="number" id="${id}" inputmode="decimal" step="any" value="${value == null ? '' : esc(String(value))}" ${attrs || ''}>`
  // The fields of the parameters of a type (`p` = current values, `pre` = prefix of the ids).
  function paramsHTML(r, p, pre) {
    if (r.type === 'below_target' || r.type === 'above_target') {
      return `<label class="field"><span>Abweichung vom Soll (°C)</span>${numInput(pre + 'Delta', p.delta, 'min="0.5" max="10" step="0.5"')}
        <span class="hint">So weit ${r.type === 'below_target' ? 'unter' : 'über'} dem Soll darf ein Raum bleiben.</span></label>`
    }
    if (r.type === 'range') {
      const unit = unitOf(r.prop)
      return `<div class="grid cols-2"><label class="field"><span>Melden unter${unit ? ' (' + esc(unit) + ')' : ''}</span>${numInput(pre + 'Below', p.below)}</label>
          <label class="field mt0"><span>Melden über${unit ? ' (' + esc(unit) + ')' : ''}</span>${numInput(pre + 'Above', p.above)}</label></div>
        <p class="tiny muted m0 mt6">Ein leeres Feld zählt nicht.</p>`
    }
    if (r.type === 'state') {
      const words = (A.data.states[r.prop]) || { on: 'ja', off: 'nein' }
      return `<label class="field"><span>Melden, wenn</span><select id="${pre}Value"><option value="1"${p.value !== false ? ' selected' : ''}>${esc(words.on)}</option>
        <option value="0"${p.value === false ? ' selected' : ''}>${esc(words.off)}</option></select></label>`
    }
    return ''
  }
  // Read the parameters of a type back from the fields (`pre` = prefix of the ids). Throws with a sentence if one is wrong.
  function readParams(root, r, pre) {
    const get = id => root.querySelector('#' + pre + id)
    const out = {}
    if (r.type === 'below_target' || r.type === 'above_target') {
      const v = parseFloat(String(get('Delta').value).replace(',', '.'))
      if (!(v >= 0.5 && v <= 10)) throw new Error('Die Abweichung liegt zwischen 0,5 und 10 °C.')
      out.delta = v
    } else if (r.type === 'range') {
      const num = id => { const s = String(get(id).value).replace(',', '.').trim(); return s === '' ? null : parseFloat(s) }
      out.below = num('Below'); out.above = num('Above')
      if ((out.below != null && !isFinite(out.below)) || (out.above != null && !isFinite(out.above))) throw new Error('Bitte Zahlen eintragen.')
    } else if (r.type === 'state') out.value = get('Value').value === '1'
    return out
  }
  // Dialog to set up a watcher; `r` = null for a new own watcher.
  function ruleSheet(r) {
    const isNew = !r
    const d = A.data
    const firstProp = Object.keys(d.props)[0], firstState = Object.keys(d.states)[0]
    r = r ? JSON.parse(JSON.stringify(r)) : { id: '', type: 'range', name: '', builtin: false, on: true, push: true, hold: 30,
      prop: firstProp, below: null, above: null, delta: null, value: true, kinds: [], devices: [], exceptions: {} }
    const scope = r.devices.length ? 'devices' : 'kinds'
    // body of the dialog for the watcher as it stands in `r` (redrawn when the kind or the value changes)
    const bodyHTML = () => {
      const custom = !r.builtin, kinds = kindChoices(r), devs = devices().filter(x => fits(r, x))
      const exc = Object.keys(r.exceptions || {})
      return `${HINTS[r.id] ? `<p class="small muted mt0">${esc(HINTS[r.id])}</p>` : ''}
        ${custom ? `<label class="field"><span>Name</span><input type="text" id="alName" maxlength="${d.limits.name}" value="${esc(r.name)}" placeholder="z. B. Gefrierschrank zu warm"></label>
          <div class="field"><span>Wächter für</span><div class="seg" role="group" aria-label="Art">
            <button type="button" data-al-kind="range" class="${r.type === 'range' ? 'active' : ''}" aria-pressed="${r.type === 'range'}">Messwert</button>
            <button type="button" data-al-kind="state" class="${r.type === 'state' ? 'active' : ''}" aria-pressed="${r.type === 'state'}">Zustand</button></div></div>
          <label class="field"><span>${r.type === 'range' ? 'Messwert' : 'Zustand'}</span><select id="alProp">${Object.keys(r.type === 'range' ? d.props : d.states)
            .map(k => `<option value="${k}"${k === r.prop ? ' selected' : ''}>${esc(r.type === 'range' ? d.props[k].label : d.states[k].on + ' / ' + d.states[k].off)}</option>`).join('')}</select></label>` : ''}
        ${paramsHTML(r, r, 'al')}
        <label class="field"><span>Melden</span>${holdSelect('alHold', r.hold)}<span class="hint">So lange muss der Zustand ohne Unterbrechung anhalten.</span></label>
        ${NO_DEVICE.indexOf(r.type) >= 0 ? '' : `<div class="field"><span>Gilt für</span><div class="seg" role="group" aria-label="Gilt für">
            <button type="button" data-al-scope="kinds" class="${scope === 'kinds' ? 'active' : ''}" aria-pressed="${scope === 'kinds'}">Gerätetypen</button>
            <button type="button" data-al-scope="devices" class="${scope === 'devices' ? 'active' : ''}" aria-pressed="${scope === 'devices'}">Einzelne Geräte</button></div>
          <div data-al-part="kinds"${scope === 'kinds' ? '' : ' hidden'}>${kinds.length ? `<div class="chips mt8">${kinds.map(k => `<button type="button" class="chip${r.kinds.indexOf(k) >= 0 ? ' active' : ''}" data-al-k="${k}" aria-pressed="${r.kinds.indexOf(k) >= 0}">${esc(HO.kindLabel[k] || k)}</button>`).join('')}</div>` : ''}
            <span class="hint">${kinds.length ? 'Keiner gewählt: alle Geräte, die dazu passen.' : 'Noch kein Gerät passt dazu – der Wächter wirkt, sobald eins da ist.'}</span></div>
          <div data-al-part="devices"${scope === 'devices' ? '' : ' hidden'}>${devs.length ? `<div class="list">${devs.map(x => `<label class="li check"><input type="checkbox" data-al-d="${esc(x.id)}"${r.devices.indexOf(x.id) >= 0 ? ' checked' : ''}>
              <span class="grow">${esc(x.name)}${x.room ? ` <span class="muted small">${esc(x.room)}</span>` : ''}</span></label>`).join('')}</div>` : '<span class="hint">Kein Gerät meldet diesen Wert.</span>'}</div></div>`}
        <label class="check mt14"><input type="checkbox" id="alPush"${r.push ? ' checked' : ''}><span>Als Push-Nachricht senden</span></label>
        ${exc.length ? `<div class="eyebrow mt16">Eigene Werte einzelner Geräte</div><div class="list">${exc.map(id => {
          const dev = devices().find(x => x.id === id), own = r.exceptions[id]
          return `<div class="li"><div class="grow"><b>${esc(dev ? dev.name : id)}</b><div class="tiny muted">${esc(own.off ? 'Aus für dieses Gerät' : [condText(r, Object.assign({}, r, own)), own.hold != null ? (own.hold ? 'nach ' + fmtHold(own.hold) : 'sofort') : ''].filter(Boolean).join(' · '))}</div></div>
            <button type="button" class="btn sm ghost" data-al-unexc="${esc(id)}">Entfernen</button></div>`
        }).join('')}</div><p class="tiny muted m0 mt6">Eigene Werte legst du im Dialog des Geräts fest.</p>` : ''}`
    }
    // take what is typed into `r` before the body is drawn anew
    const take = root => {
      const name = root.querySelector('#alName'), prop = root.querySelector('#alProp')
      if (name) r.name = name.value.trim()
      if (prop) r.prop = prop.value
      r.hold = +root.querySelector('#alHold').value
      r.push = root.querySelector('#alPush').checked
      try { Object.assign(r, readParams(root, r, 'al')) } catch (e) { /* half-typed value: it is checked on saving */ }
    }
    const actions = [{ label: 'Abbrechen', kind: 'ghost' }]
    if (r.builtin) actions.push({ label: 'Zurücksetzen', onClick: async () => { await save(Object.assign({}, r.defaults, { exceptions: r.exceptions })); HO.toast('Zurückgesetzt') } })
    else if (!isNew) {
      actions.push({ label: 'Löschen', kind: 'danger', onClick: async () => {
        if (!await HO.confirm(`Wächter „${r.name}“ löschen?`, { title: 'Wächter löschen', ok: 'Löschen', danger: true })) return true
        await save(null, r.id)
      } })
    }
    actions.push({ label: isNew ? 'Anlegen' : 'Speichern', kind: 'primary', onClick: async s => {
      const root = s.el
      take(root)
      Object.assign(r, readParams(root, r, 'al'))
      if (!r.builtin && !r.name) throw new Error('Bitte gib dem Wächter einen Namen.')
      if (r.type === 'range' && r.below == null && r.above == null) throw new Error('Bitte mindestens eine Grenze eintragen.')
      const devPart = root.querySelector('[data-al-part="devices"]')
      if (devPart && !devPart.hidden) {
        r.devices = Array.prototype.map.call(root.querySelectorAll('[data-al-d]:checked'), x => x.dataset.alD)
        if (!r.devices.length) throw new Error('Bitte mindestens ein Gerät wählen.')
      } else r.devices = []
      await save(r)
      if (isNew) HO.toast('Wächter angelegt')
    } })
    const s = HO.sheet({ title: isNew ? 'Wächter anlegen' : r.name, body: bodyHTML(), actions })
    s.el.addEventListener('click', e => {
      const t = e.target.closest('[data-al-kind], [data-al-scope], [data-al-k], [data-al-unexc]')
      if (!t) return
      take(s.el)
      if (t.dataset.alKind && t.dataset.alKind !== r.type) {
        r.type = t.dataset.alKind
        r.prop = r.type === 'range' ? firstProp : firstState
        r.kinds = []; r.devices = []
      } else if (t.dataset.alScope) {
        s.el.querySelectorAll('[data-al-scope]').forEach(b => { const on = b === t; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on) })
        s.el.querySelectorAll('[data-al-part]').forEach(p => { p.hidden = p.dataset.alPart !== t.dataset.alScope })
        return
      } else if (t.dataset.alK) {
        const i = r.kinds.indexOf(t.dataset.alK)
        if (i >= 0) r.kinds.splice(i, 1); else r.kinds.push(t.dataset.alK)
        t.classList.toggle('active', i < 0); t.setAttribute('aria-pressed', i < 0)
        return
      } else if (t.dataset.alUnexc) {
        delete r.exceptions[t.dataset.alUnexc]
      }
      HO.setHTML(s.body(), bodyHTML())
    })
    s.el.addEventListener('change', e => {
      if (e.target.id !== 'alProp') return
      take(s.el)
      r.kinds = []; r.devices = []; r.below = null; r.above = null
      HO.setHTML(s.body(), bodyHTML())
    })
  }

  /* ---------- part "Wächter" in the dialog of a device */
  A.deviceHTML = () => '<div data-al-dev></div>'
  // Fill the part of the device dialog `s` for device `d`: the watchers that look at it, with "Anpassen".
  A.bindDevice = async (s, d) => {
    const el = s.el.querySelector('[data-al-dev]')
    if (!el) return
    try { if (!A.data) await A.load() } catch (e) { return }
    const list = A.data.rules.filter(r => r.on && watches(r, d))
    if (!list.length) return
    el.innerHTML = `<details class="mgroup mb14"><summary><span>Wächter</span><span class="badge">${list.length}</span></summary><div class="mlist"><div class="list">${list.map(r => {
      const own = (r.exceptions || {})[d.id]
      return `<div class="li"><div class="grow"><b>${esc(r.name)}</b><div class="tiny muted">${esc(own && own.off ? 'Aus für dieses Gerät'
        : condText(r, Object.assign({}, r, own || {})) + ' · ' + ((own && own.hold != null ? own.hold : r.hold) ? 'nach ' + fmtHold(own && own.hold != null ? own.hold : r.hold) : 'sofort'))}</div></div>
        ${own ? '<span class="badge accent">Eigene Werte</span>' : ''}<button type="button" class="btn sm" data-al-exc="${esc(r.id)}">Anpassen</button></div>`
    }).join('')}</div></div></details>`
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-al-exc]')
      if (!t) return
      e.stopPropagation()
      s.close()        // a sheet replaces the sheet before it
      excSheet(A.data.rules.find(r => r.id === t.dataset.alExc), d)
    })
  }
  // Own values of one device for one watcher: like its device type, own values, or off for this device.
  function excSheet(rule, d) {
    const r = JSON.parse(JSON.stringify(rule))
    const own = (r.exceptions || {})[d.id]
    let mode = !own ? 'same' : own.off ? 'off' : 'own'
    const p = Object.assign({}, r, own && !own.off ? own : {})
    const body = () => `<p class="small muted mt0">${esc(d.name)} · ${esc(condText(r, r))}, ${r.hold ? 'nach ' + fmtHold(r.hold) : 'sofort'} – so gilt der Wächter für ${esc(scopeText(r))}.</p>
      <div class="seg w100" role="group" aria-label="Für dieses Gerät">${[['same', 'Wie alle'], ['own', 'Eigene Werte'], ['off', 'Aus']].map(([k, l]) =>
        `<button type="button" data-al-mode="${k}" class="${mode === k ? 'active' : ''}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>
      <div data-al-own${mode === 'own' ? '' : ' hidden'} class="mt14">${paramsHTML(r, p, 'ex')}
        <label class="field"><span>Melden</span>${holdSelect('exHold', p.hold)}</label></div>`
    const s = HO.sheet({ title: r.name, body: body(), actions: [{ label: 'Abbrechen', kind: 'ghost' },
      { label: 'Speichern', kind: 'primary', onClick: async sh => {
        const ex = Object.assign({}, r.exceptions || {})
        if (mode === 'same') delete ex[d.id]
        else if (mode === 'off') ex[d.id] = { off: true }
        else {
          const vals = readParams(sh.el, r, 'ex')
          if (r.type === 'range' && vals.below == null && vals.above == null) throw new Error('Bitte mindestens eine Grenze eintragen.')
          ex[d.id] = Object.assign({}, vals, { hold: +sh.el.querySelector('#exHold').value })
          if (ex[d.id].below === null) delete ex[d.id].below
          if (ex[d.id].above === null) delete ex[d.id].above
        }
        r.exceptions = ex
        await save(r)
        HO.toast('Gespeichert')
      } }] })
    s.el.addEventListener('click', e => {
      const t = e.target.closest('[data-al-mode]')
      if (!t) return
      mode = t.dataset.alMode
      s.el.querySelectorAll('[data-al-mode]').forEach(b => { const on = b === t; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on) })
      s.el.querySelector('[data-al-own]').hidden = mode !== 'own'
    })
  }

  /* ---------- live */
  // Follow the live message {"type": "alerts"}: keep the notices of the home page, a short toast for a new one, the tile.
  // After a gap in the stream ("reload") read the watchers once more if they were loaded – the home page reads
  // /api/overview (with the notices) on its own.
  A.start = () => {
    HO.live.on(m => {
      if (m && m.type === 'reload') {
        if (A.data) A.load().then(redraw).catch(() => { /* the server is away: the next message reads again */ })
        return
      }
      if (!m || m.type !== 'alerts') return
      const ov = HO.state.overview
      const before = ov && ov.alerts ? ov.alerts.map(a => a.key) : null
      const now = m.active || []
      if (ov) ov.alerts = now
      if (A.data) A.data.active = now
      if (before && !document.hidden) {
        const fresh = now.filter(a => !a.dismissed && before.indexOf(a.key) < 0)
        if (fresh.length === 1) HO.toast(fresh[0].title + ': ' + fresh[0].place, fresh[0].level === 'bad' ? 'bad' : 'warn')
        else if (fresh.length > 1) HO.toast(fresh.length + ' neue Hinweise der Wächter', 'warn')
      }
      redraw()
    })
  }
})(window.HO)
