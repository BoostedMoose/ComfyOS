/* ComfyOS – Alarmanlage (since 0.44): the alarm system. Stored and run on the server (alarm_store.py, alarm.py); here:

   - HO.alarm.st: the state (phase, mode, times, hits) – read once at the start and kept up to date by the live message
     {"type": "alarm"}. HO.alarm.stat() is what the button of the top bar, the key figure of the plan, the satellite of
     "Spatial" and the widget "Alarmanlage" show.
   - HO.alarm.sheet(): the dialog to arm and disarm – modes while disarmed; countdown, hits and the field for the code
     while armed. It opens by itself on every open page when the entry delay or an alarm begins.
   - the tile "Alarmanlage" under System → Einstellungen (cardHTML, mount): detectors ("Melder"), the three modes, what
     an alarm does, arming with Zuhause/Abwesend, the code and the test alarm. Every change sends all settings at once;
     while the system is armed nothing can be changed. */
(function (HO) {
  'use strict'
  const A = HO.alarm = { data: null, st: null, devices: null }
  const esc = HO.esc
  const MODES = ['away', 'home', 'night']
  const MODE_NAME = { away: 'Abwesend', home: 'Zuhause', night: 'Nacht' }
  const MODE_ICON = { away: 'away', home: 'home', night: 'clock' }
  const MODE_HINT = { away: 'Niemand ist da – alle Melder zählen.', home: 'Jemand ist da – zum Beispiel nur Türen und Fenster.',
    night: 'Alle schlafen – zum Beispiel Türen, Fenster und das Erdgeschoss.' }
  const PHASE = { off: 'Unscharf', exit: 'Wird scharf', armed: 'Scharf', entry: 'Eingangsverzögerung', alarm: 'Alarm' }
  // what counts as a hit, in the words of the settings (the server keeps the words for log and push)
  const SIGNAL = { open: 'wird geöffnet', motion: 'meldet Bewegung', alarm: 'meldet Alarm', button: 'Taste wird gedrückt',
    on: 'wird von Hand geschaltet', power: 'Verbrauch steigt', playing: 'Wiedergabe startet', position: 'wird bewegt' }
  const DELAYS = [0, 10, 20, 30, 45, 60, 90, 120, 180, 300, 600]
  const DURATIONS = [1, 2, 3, 5, 10, 15, 30, 60]
  const LIGHTS = [['none', 'Aus lassen'], ['on', 'Einschalten'], ['blink', 'Blinken']]
  let skew = 0          // clock of the server minus the clock of this device (ms) – a countdown follows the server
  let sheet = null      // the open dialog to arm and disarm
  let box = null        // the tile under System
  let timer = null      // ticks the countdowns while one is shown

  /* ---------- state */
  // Take a state from the server: remember it, set the clock difference, draw what shows it.
  function take(st) {
    if (!st) return
    A.st = st
    if (st.now) skew = st.now * 1000 - Date.now()
    if (A.data) A.data.state = st
    paintButton()
    redrawSheet()
    redrawCard()
    tick()
  }
  // Seconds left of the running delay or alarm.
  const left = () => A.st && A.st.until ? Math.max(0, Math.ceil(A.st.until - (Date.now() + skew) / 1000)) : 0
  const clock = s => Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2)
  const secs = s => !s ? 'sofort' : s < 60 ? s + ' s' : s % 60 ? Math.floor(s / 60) + ' min ' + s % 60 + ' s' : s / 60 + ' min'
  // A point in time as "heute 14:02" or "12.03. 14:02".
  function when(ts) {
    const d = new Date(ts * 1000), now = new Date(), hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2)
    return d.toDateString() === now.toDateString() ? 'heute ' + hm : ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '. ' + hm
  }
  // The last hit as one line ("Flur · Haustür wurde geöffnet"), '' without one.
  function lastHit(st) {
    const t = st.triggers && st.triggers[st.triggers.length - 1]
    return t ? t.name + ' ' + t.text : ''
  }
  /* What the alarm system shows in one figure: {phase, tone, icon, value, note} – null while it is not set up (no
     detector) and disarmed, so that nothing of it appears in a home that does not use it. tone: 'ok' = armed,
     'warn' = entry delay, 'bad' = alarm, '' = disarmed. */
  A.stat = () => {
    const st = A.st
    if (!st || (!st.ready && st.phase === 'off')) return null
    switch (st.phase) {
      case 'alarm': return { phase: st.phase, tone: 'bad', icon: 'warn', value: st.test ? 'Probealarm' : 'Alarm', note: lastHit(st) || 'läuft' }
      case 'entry': return { phase: st.phase, tone: 'warn', icon: 'warn', value: 'Voralarm', note: lastHit(st) }
      case 'exit': return { phase: st.phase, tone: 'ok', icon: 'shield', value: 'Wird scharf', note: st.mode_name }
      case 'armed': return { phase: st.phase, tone: 'ok', icon: 'shield', value: 'Scharf', note: st.mode_name }
    }
    return { phase: 'off', tone: '', icon: 'shield', value: 'Unscharf', note: st.last ? 'Letzter Alarm ' + when(st.last.at) : 'Antippen zum Scharfschalten' }
  }
  // Devices behind the hits since arming (for the lines of the satellite in "Spatial").
  A.hitIds = () => ((A.st && A.st.triggers) || []).map(t => t.device).filter(Boolean)
  // The button of the top bar: hidden until the system is set up; "on" while armed, red in entry delay and alarm.
  function paintButton() {
    const btn = document.getElementById('alarmBtn'), s = A.stat()
    if (!btn) return
    btn.hidden = !s
    if (!s) return
    const armed = s.phase !== 'off', hot = s.tone === 'bad' || s.tone === 'warn'
    btn.classList.toggle('on', armed && !hot)
    btn.classList.toggle('bad', hot)
    btn.setAttribute('aria-pressed', armed)
    const label = 'Alarmanlage: ' + s.value + (s.note && armed ? ' – ' + s.note : '')
    btn.setAttribute('aria-label', label)
    btn.title = label
  }
  // Read settings and state from the server.
  A.load = async () => {
    A.data = await HO.api('alarm')
    take(A.data.state)
    return A.data
  }
  // Keep the countdown texts moving while one is on screen; stops by itself.
  function tick() {
    const running = A.st && A.st.until && ['exit', 'entry', 'alarm'].indexOf(A.st.phase) >= 0
    const els = document.querySelectorAll('[data-am-count]')
    els.forEach(el => { const t = clock(left()); if (el.textContent !== t) el.textContent = t })
    if (running && els.length && !timer) timer = setInterval(tick, 500)
    else if ((!running || !els.length) && timer) { clearInterval(timer); timer = null }
  }

  /* ---------- dialog to arm and disarm */
  // How many detectors count in a mode.
  const count = mode => ((A.data && A.data.sensors) || []).filter(s => s.modes.indexOf(mode) >= 0 && s.signals.length).length
  // Body of the dialog for the state as it is.
  function sheetBody() {
    const st = A.st, d = A.data
    if (!st || !d) return '<p class="small muted">Wird geladen …</p>'
    const last = st.last ? `<div class="notice warn mt12">${HO.icon('warn', 'sm')}<div><b>Letzter Alarm ${esc(when(st.last.at))}</b>
      <div class="small">${esc(st.last.name + ' ' + st.last.text)}${st.last.mode ? ' · ' + esc(MODE_NAME[st.last.mode]) : ''}</div></div></div>` : ''
    if (st.phase === 'off') {
      const modes = MODES.filter(m => d.modes[m].on)
      if (!st.ready) {
        return `<div class="empty">${HO.icon('shield')}<div>Noch kein Melder eingerichtet.</div>
          <div class="tiny">Jedes Gerät kann Melder sein – Kontakte und Bewegungsmelder, aber auch eine Lampe, eine Steckdose oder ein Taster.</div></div>${last}`
      }
      return `<div class="list">${modes.map(m => `<div class="li"><span class="dev-ic">${HO.icon(MODE_ICON[m], 'sm')}</span>
        <div class="grow"><b>${MODE_NAME[m]}</b><div class="tiny muted">${count(m) === 1 ? '1 Melder' : count(m) + ' Melder'}${d.modes[m].exit ? ' · ' + secs(d.modes[m].exit) + ' zum Verlassen' : ''}${d.modes[m].silent ? ' · stiller Alarm' : ''}</div></div>
        <button type="button" class="btn sm" data-am-arm="${m}" ${count(m) ? '' : 'disabled'}>Scharf schalten</button></div>`).join('')}</div>${last}`
    }
    const cls = st.phase === 'alarm' ? 'bad' : st.phase === 'entry' ? 'warn' : 'accent'
    const head = st.phase === 'alarm' ? (st.test ? 'Probealarm' : 'Alarm') : st.phase === 'entry' ? 'Alarm in' : st.phase === 'exit' ? 'Scharf in' : 'Scharf'
    const sub = st.phase === 'alarm' ? (st.test ? 'So reagiert dein Zuhause auf einen Alarm.' : 'Unscharf schalten beendet den Alarm und stellt Licht und Geräte zurück.')
      : st.phase === 'entry' ? 'Jetzt unscharf schalten, sonst löst der Alarm aus.'
        : st.phase === 'exit' ? 'Zeit, das Haus zu verlassen – solange zählt kein Melder.' : 'Die Melder werden überwacht.'
    const timed = st.phase !== 'armed' && st.until
    const hits = (st.triggers || []).slice().reverse()
    return `<div class="notice ${cls}">${HO.icon(st.phase === 'alarm' || st.phase === 'entry' ? 'warn' : 'shield', 'sm')}<div class="grow">
        <b>${head}${st.mode_name ? ' · ' + esc(st.mode_name) : ''}</b><div class="small">${sub}</div></div>
        ${timed ? `<b class="alarm-count" data-am-count aria-live="off">${clock(left())}</b>` : ''}</div>
      ${st.open && st.open.length ? `<p class="small muted m0 mt12">Beim Scharfschalten offen – zählt erst wieder nach dem Schließen: ${esc(st.open.join(', '))}</p>` : ''}
      ${hits.length ? `<div class="eyebrow mt16">Ausgelöst</div><div class="list">${hits.map(t => `<div class="li"><span class="statusdot bad" role="img" aria-label="Ausgelöst"></span>
        <div class="grow"><b>${esc(t.name)}</b><div class="tiny muted">${esc(t.text)} · ${esc(when(t.at))}</div></div></div>`).join('')}</div>` : ''}
      ${st.pin && !st.test ? `<label class="field mt14"><span>Code</span><input type="password" id="amPin" inputmode="numeric" pattern="[0-9]*" maxlength="${d.limits.pin[1]}" autocomplete="off" placeholder="Code zum Unscharfschalten"></label>` : ''}
      <div class="form-actions"><button type="button" class="btn primary" data-am-disarm>${HO.icon('lock', 'sm')} ${st.phase === 'alarm' && st.test ? 'Probealarm beenden' : 'Unscharf schalten'}</button></div>`
  }
  // Draw the open dialog anew; what is typed into the code field stays.
  function redrawSheet() {
    if (!sheet) return
    if (!sheet.el.isConnected) { sheet = null; return }
    const pin = sheet.el.querySelector('#amPin'), typed = pin ? pin.value : '', focused = pin && document.activeElement === pin
    HO.setHTML(sheet.body(), sheetBody())
    const now = sheet.el.querySelector('#amPin')
    if (now && typed && now.value !== typed) now.value = typed
    if (now && focused && document.activeElement !== now) now.focus()
  }
  // Arm in a mode; names what was open.
  A.arm = async mode => {
    const d = await HO.api('alarm/arm', { method: 'POST', body: { mode } })
    A.data = d
    take(d.state)
    if (d.state.open && d.state.open.length) HO.toast('Offen und deshalb übergangen: ' + d.state.open.join(', '), 'warn')
  }
  // Disarm with the code typed into the dialog (if one is set).
  A.disarm = async pin => {
    const d = await HO.api('alarm/disarm', { method: 'POST', body: pin ? { pin } : {} })
    A.data = d
    take(d.state)
  }
  // Open the dialog (or bring the open one up to date).
  A.sheet = () => {
    if (sheet && sheet.el.isConnected) return redrawSheet()
    sheet = HO.sheet({ title: 'Alarmanlage', body: sheetBody(),
      actions: [{ label: 'Einstellen', kind: 'ghost', onClick: () => { location.hash = 'settings?show=alarm' } }, { label: 'Schließen' }] })
    const s = sheet
    A.load().catch(e => HO.toast(e.message, 'bad'))     // the settings may have changed on another device
    s.el.addEventListener('click', async e => {
      const t = e.target.closest('[data-am-arm], [data-am-disarm]')
      if (!t) return
      try {
        if (t.dataset.amArm) await A.arm(t.dataset.amArm)
        else {
          const pin = s.el.querySelector('#amPin')
          if (pin && !pin.value) { pin.focus(); return HO.toast('Bitte den Code eingeben.', 'warn') }
          await A.disarm(pin ? pin.value : '')
        }
      } catch (err) {
        HO.toast(err.message, 'bad')
        const pin = s.el.querySelector('#amPin')
        if (pin) { pin.value = ''; pin.focus() }
      }
    })
    s.el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.id === 'amPin') { e.preventDefault(); s.el.querySelector('[data-am-disarm]').click() }
    })
    tick()
  }

  /* ---------- tile "Alarmanlage" (System → Einstellungen) */
  A.cardHTML = () => `<section class="card" id="alarmCard"><div class="card-head"><div><div class="eyebrow">Sicherheit</div><h3>Alarmanlage</h3></div>${HO.icon('shield')}</div>
      <p class="small muted">Wird geladen …</p></section>`
  const open = {}      // groups of the tile, closed until opened
  const devOf = id => (A.devices || []).find(x => x.id === id)
  const devName = id => { const x = devOf(id); return x ? x.name : 'Unbekanntes Gerät' }
  // A detector as a row: device, what counts, in which modes, with delay.
  function sensorRow(s) {
    const x = devOf(s.device)
    const parts = [s.signals.map(k => SIGNAL[k]).join(', ') || 'kein Signal gewählt', s.modes.map(m => MODE_NAME[m]).join(', ') || 'in keinem Modus', s.delay ? 'verzögert' : '']
    return `<div class="li"><div class="grow"><b>${esc(devName(s.device))}</b>${x && x.room ? ` <span class="muted small">${esc(x.room)}</span>` : ''}
      <div class="tiny muted">${esc(parts.filter(Boolean).join(' · '))}</div></div>
      <button type="button" class="btn sm" data-am-sensor="${esc(s.device)}" aria-label="${esc(devName(s.device))} bearbeiten">Bearbeiten</button></div>`
  }
  // A mode as a row: delays, schedule, "Bearbeiten" and its switch.
  function modeRow(m) {
    const v = A.data.modes[m]
    const parts = [count(m) === 1 ? '1 Melder' : count(m) + ' Melder', 'Verlassen ' + secs(v.exit), 'Eingang ' + secs(v.entry), v.silent ? 'stiller Alarm' : '',
      v.schedule.on ? 'täglich ' + v.schedule.from + '–' + v.schedule.to : '']
    return `<div class="li"><span class="dev-ic">${HO.icon(MODE_ICON[m], 'sm')}</span><div class="grow"><b>${MODE_NAME[m]}</b><div class="tiny muted">${esc(parts.filter(Boolean).join(' · '))}</div></div>
      <button type="button" class="btn sm" data-am-mode="${m}" aria-label="${MODE_NAME[m]} bearbeiten">Bearbeiten</button>
      <button type="button" class="room-switch${v.on ? ' on' : ''}" data-am-mode-on="${m}" role="switch" aria-checked="${v.on}" aria-label="${MODE_NAME[m]} anbieten"></button></div>`
  }
  // What an alarm does, in one line.
  function actionsText() {
    const a = A.data.actions
    return [a.push ? 'Push' : '', a.lights === 'on' ? 'Licht an' : a.lights === 'blink' ? 'Licht blinkt' : '',
      a.devices.length ? (a.devices.length === 1 ? '1 Gerät an' : a.devices.length + ' Geräte an') : '', a.duration + ' min', a.tamper ? 'Sabotage zählt' : '']
      .filter(Boolean).join(' · ')
  }
  // The whole tile from A.data.
  function cardBody() {
    const d = A.data, st = d.state, locked = st.phase !== 'off', off = locked ? 'disabled' : ''
    const s = A.stat() || { value: 'Nicht eingerichtet', note: 'Lege zuerst Melder an.' }
    const group = (key, title, badge, inner) => `<details class="mgroup" data-g="${key}"${open[key] ? ' open' : ''}><summary><span>${title}</span>
      <span class="badge">${badge}</span></summary><div class="mlist">${inner}</div></details>`
    const auto = d.auto
    return `<p class="small muted">Jedes Gerät kann Melder sein: Kontakte und Bewegungsmelder – aber auch eine Lampe oder Steckdose, die jemand von Hand schaltet, ein Taster oder steigender Verbrauch. Was ComfyOS selbst schaltet, löst nie aus.</p>
      ${d.outdated ? `<div class="notice warn mt12">${HO.icon('warn', 'sm')}<div>Die Einstellungen stammen aus einer anderen Version von ComfyOS und gelten nicht. Die nächste Änderung ersetzt sie.</div></div>` : ''}
      <div class="row between g8 mt12"><div class="minw0"><b>${esc(s.value)}</b><div class="small muted">${esc(s.note || '')}</div></div>
        <button type="button" class="btn sm" data-am-open ${st.ready || locked ? '' : 'disabled'}>${locked ? 'Anzeigen' : 'Scharf schalten'}</button></div>
      ${locked ? `<div class="notice accent mt12">${HO.icon('lock', 'sm')}<div>Solange die Alarmanlage scharf ist, lässt sich hier nichts ändern.</div></div>` : ''}
      <div class="mgroups mt12">
        ${group('sensors', 'Melder', d.sensors.length, `${d.sensors.length ? `<div class="list">${d.sensors.map(sensorRow).join('')}</div>`
          : '<p class="small muted m0 mt8 mb8">Noch kein Melder. Übernimm alle Kontakte und Bewegungsmelder auf einmal oder wähle Geräte einzeln.</p>'}
          <div class="form-actions mt8"><button type="button" class="btn sm" data-am-sensor="" ${off}>${HO.icon('plus', 'sm')} Melder hinzufügen</button>
          ${d.sensors.length ? '' : `<button type="button" class="btn sm" data-am-fill ${off}>Kontakte und Bewegungsmelder übernehmen</button>`}</div>`)}
        ${group('modes', 'Modi', MODES.filter(m => d.modes[m].on).length + '/3', `<div class="list">${MODES.map(modeRow).join('')}</div>`)}
        ${group('actions', 'Im Alarm', d.actions.duration + ' min', `<div class="list"><div class="li"><div class="grow"><b>Das passiert</b><div class="tiny muted">${esc(actionsText() || 'nichts')}</div></div>
          <button type="button" class="btn sm" data-am-actions ${off}>Bearbeiten</button></div></div>
          <div class="form-actions mt8"><button type="button" class="btn sm ghost" data-am-test ${off}>Probealarm</button></div>`)}
        ${group('auto', 'Automatisch', (auto.away ? 1 : 0) + (auto.home ? 1 : 0) + MODES.filter(m => d.modes[m].schedule.on).length, `<div class="list">
          <div class="li"><div class="grow"><b>Mit Zuhause / Abwesend</b><div class="tiny muted">${esc([auto.away ? '„Abwesend“ schaltet scharf (' + MODE_NAME[auto.away] + ')' : '', auto.home ? '„Zuhause“ schaltet unscharf' : ''].filter(Boolean).join(' · ') || 'Aus')}</div></div>
          <button type="button" class="btn sm" data-am-auto ${off}>Bearbeiten</button></div></div>
          <p class="tiny muted m0 mt8">Feste Uhrzeiten stellst du je Modus ein. Alles Weitere erledigt ein Flow mit dem Baustein „Alarmanlage schalten“.</p>`)}
        ${group('pin', 'Code', d.pin ? 'gesetzt' : 'ohne', `<div class="list"><div class="li"><div class="grow"><b>Code zum Unscharfschalten</b>
          <div class="tiny muted">${d.pin ? 'Unscharf schalten verlangt den Code – auch an einem angemeldeten Wand-Tablet.' : 'Ohne Code schaltet jeder unscharf, der eine angemeldete Seite vor sich hat.'}</div></div>
          <button type="button" class="btn sm" data-am-pin ${HO.demo && HO.demo.active ? 'disabled' : ''}>${d.pin ? 'Ändern' : 'Festlegen'}</button></div></div>`)}
      </div>`
  }
  // Draw the tile again (after a change or a live message) – the open groups stay open.
  function redrawCard() {
    if (!box || !box.isConnected || !A.data) return
    const body = box.querySelector('[data-am-body]')
    if (!body) return
    box.querySelectorAll('details.mgroup').forEach(g => { open[g.dataset.g] = g.open })
    HO.setHTML(body, cardBody())
  }
  // Send all settings, with `patch` laid over them; the tile follows.
  async function save(patch) {
    const d = A.data, body = Object.assign({ sensors: d.sensors, modes: d.modes, actions: d.actions, auto: d.auto }, patch)
    A.data = await HO.api('alarm/config', { method: 'PUT', body })
    take(A.data.state)
    redrawCard()
  }
  // Load and draw the tile (from the settings page); the handlers sit on the tile.
  A.mount = async page => {
    const card = page.querySelector('#alarmCard')
    if (!card) return
    box = card
    const head = card.querySelector('.card-head').outerHTML
    try {
      const got = await Promise.all([A.load(), HO.api('alarm/devices').catch(() => ({ devices: [] }))])
      A.devices = got[1].devices.slice().sort((a, b) => HO.byName((a.room || '~') + a.name, (b.room || '~') + b.name))
    } catch (e) {
      card.innerHTML = head + `<div class="notice warn">${HO.icon('warn', 'sm')}<div>Alarmanlage nicht verfügbar. <button type="button" class="link-btn" data-am-retry>Erneut versuchen</button></div></div>`
      card.querySelector('[data-am-retry]').onclick = () => A.mount(page)
      return
    }
    card.innerHTML = head + '<div data-am-body></div>'
    redrawCard()
    if (/(^|&)show=alarm(&|$)/.test(HO.hashParams || '')) card.scrollIntoView({ block: 'start' })
    if (card.__amBound) return
    card.__amBound = true
    card.addEventListener('click', async e => {
      const t = e.target.closest('[data-am-open], [data-am-sensor], [data-am-fill], [data-am-mode], [data-am-mode-on], [data-am-actions], [data-am-auto], [data-am-pin], [data-am-test]')
      if (!t || t.disabled) return
      e.stopPropagation()
      const has = k => t.hasAttribute('data-am-' + k)
      try {
        if (has('open')) return A.sheet()
        if (has('sensor')) return sensorSheet(t.dataset.amSensor || null)
        if (has('fill')) return await fillSensors()
        if (has('mode')) return modeSheet(t.dataset.amMode)
        if (has('mode-on')) {
          const m = t.dataset.amModeOn, modes = JSON.parse(JSON.stringify(A.data.modes))
          modes[m].on = !modes[m].on
          return await save({ modes })
        }
        if (has('actions')) return actionsSheet()
        if (has('auto')) return autoSheet()
        if (has('pin')) return pinSheet()
        if (has('test')) { await HO.api('alarm/test', { method: 'POST' }); return A.sheet() }
      } catch (err) { HO.toast(err.message, 'bad'); redrawCard() }
    })
  }
  // Take every contact and motion detector over as a detector: contacts in every mode, motion only while away.
  async function fillSensors() {
    const have = {}
    A.data.sensors.forEach(s => { have[s.device] = true })
    const add = (A.devices || []).filter(x => !have[x.id] && (x.kind === 'contact' || x.kind === 'motion'))
      .map(x => ({ device: x.id, signals: x.default, delay: false, modes: x.kind === 'contact' ? MODES.slice() : ['away'] }))
    if (!add.length) return HO.toast('Keine Kontakte oder Bewegungsmelder gefunden – wähle Geräte einzeln.', 'info')
    await save({ sensors: A.data.sensors.concat(add).slice(0, A.data.limits.sensors) })
    open.sensors = true
    redrawCard()
    HO.toast(add.length === 1 ? '1 Melder übernommen' : add.length + ' Melder übernommen')
  }
  const chips = (attr, items, on) => `<div class="chips mt8">${items.map(i => `<button type="button" class="chip${on(i[0]) ? ' active' : ''}" ${attr}="${esc(i[0])}" aria-pressed="${on(i[0])}">${esc(i[1])}</button>`).join('')}</div>`
  // Flip a chip of a dialog and the list behind it.
  function flip(t, list, key) {
    const i = list.indexOf(key)
    if (i >= 0) list.splice(i, 1); else list.push(key)
    t.classList.toggle('active', i < 0); t.setAttribute('aria-pressed', i < 0)
  }
  // Dialog of one detector; `id` = null for a new one.
  function sensorSheet(id) {
    const isNew = !id, taken = {}
    A.data.sensors.forEach(s => { taken[s.device] = true })
    const free = (A.devices || []).filter(x => !taken[x.id])
    if (isNew && !free.length) return HO.toast('Jedes Gerät, das etwas melden kann, ist schon Melder.', 'info')
    const first = isNew ? free[0] : null
    const s = isNew ? { device: first.id, signals: first.default.slice(), delay: false, modes: MODES.slice() }
      : JSON.parse(JSON.stringify(A.data.sensors.find(x => x.device === id)))
    // body for the detector as it stands in `s`
    const body = () => {
      const x = devOf(s.device), offered = x ? x.signals : s.signals
      return `${isNew ? `<label class="field"><span>Gerät</span><select id="amDev">${free.map(f => `<option value="${esc(f.id)}"${f.id === s.device ? ' selected' : ''}>${esc((f.room ? f.room + ' · ' : '') + f.name)}</option>`).join('')}</select></label>`
        : `<p class="small muted mt0">${esc(x ? (x.room ? x.room + ' · ' : '') + x.name : 'Dieses Gerät gibt es nicht mehr.')}</p>`}
        <div class="field"><span>Löst aus, wenn es</span>${chips('data-am-sig', offered.map(k => [k, SIGNAL[k]]), k => s.signals.indexOf(k) >= 0)}
          <span class="hint">${offered.indexOf('on') >= 0 || offered.indexOf('power') >= 0 ? 'Schaltet ComfyOS das Gerät selbst (App, Flow, Szene), zählt das nicht.' : 'Nur der Wechsel zählt: was beim Scharfschalten schon offen ist, wird übergangen.'}</span></div>
        <div class="field"><span>Zählt im Modus</span>${chips('data-am-in', MODES.map(m => [m, MODE_NAME[m]]), m => s.modes.indexOf(m) >= 0)}</div>
        <label class="check mt14"><input type="checkbox" id="amDelay"${s.delay ? ' checked' : ''}><span>Mit Eingangsverzögerung</span></label>
        <p class="tiny muted check-note">Für den Weg ins Haus, etwa die Haustür: Es bleibt die Zeit des Modus, um unscharf zu schalten. Ohne Haken löst der Melder sofort aus.</p>`
    }
    const actions = [{ label: 'Abbrechen', kind: 'ghost' }]
    if (!isNew) actions.push({ label: 'Entfernen', kind: 'danger', onClick: async () => { await save({ sensors: A.data.sensors.filter(x => x.device !== id) }) } })
    actions.push({ label: isNew ? 'Hinzufügen' : 'Speichern', kind: 'primary', onClick: async sh => {
      s.delay = sh.el.querySelector('#amDelay').checked
      if (!s.signals.length) throw new Error('Bitte wähle, was auslösen soll.')
      if (!s.modes.length) throw new Error('Bitte wähle mindestens einen Modus.')
      open.sensors = true
      await save({ sensors: isNew ? A.data.sensors.concat([s]) : A.data.sensors.map(x => x.device === id ? s : x) })
    } })
    const sh = HO.sheet({ title: isNew ? 'Melder hinzufügen' : devName(id), body: body(), actions })
    sh.el.addEventListener('click', e => {
      const t = e.target.closest('[data-am-sig], [data-am-in]')
      if (!t) return
      if (t.dataset.amSig) flip(t, s.signals, t.dataset.amSig)
      else flip(t, s.modes, t.dataset.amIn)
    })
    sh.el.addEventListener('change', e => {
      if (e.target.id !== 'amDev') return
      const x = devOf(e.target.value)
      s.device = x.id; s.signals = x.default.slice(); s.delay = sh.el.querySelector('#amDelay').checked
      HO.setHTML(sh.body(), body())
    })
  }
  const options = (list, value, text) => (list.indexOf(value) < 0 ? list.concat([value]).sort((a, b) => a - b) : list)
    .map(v => `<option value="${v}"${v === value ? ' selected' : ''}>${esc(text(v))}</option>`).join('')
  // Dialog of one mode: delays, silent alarm, daily times.
  function modeSheet(m) {
    const v = A.data.modes[m]
    HO.sheet({ title: 'Modus ' + MODE_NAME[m], body: `<p class="small muted mt0">${MODE_HINT[m]} Welche Melder zählen, legst du am Melder fest.</p>
      <div class="grid cols-2"><label class="field"><span>Zeit zum Verlassen</span><select id="amExit">${options(DELAYS, v.exit, secs)}</select></label>
        <label class="field mt0"><span>Zeit zum Unscharfschalten</span><select id="amEntry">${options(DELAYS, v.entry, secs)}</select></label></div>
      <p class="tiny muted m0 mt6">Nach dem Scharfschalten zählt für die erste Zeit kein Melder. Die zweite gilt für Melder mit Eingangsverzögerung.</p>
      <label class="check mt14"><input type="checkbox" id="amSilent"${v.silent ? ' checked' : ''}><span>Stiller Alarm</span></label>
      <p class="tiny muted check-note">Nur die Push-Nachricht – kein Licht, keine Geräte.</p>
      <label class="check mt14"><input type="checkbox" id="amPlan"${v.schedule.on ? ' checked' : ''}><span>Täglich zu festen Zeiten</span></label>
      <div class="grid cols-2 mt8"><label class="field"><span>Scharf um</span><input type="time" id="amFrom" value="${esc(v.schedule.from)}"></label>
        <label class="field mt0"><span>Unscharf um</span><input type="time" id="amTo" value="${esc(v.schedule.to)}"></label></div>
      <p class="tiny muted m0 mt6">Unscharf wird zur zweiten Zeit nur, was der Zeitplan selbst scharf geschaltet hat – nie mitten in einem Alarm.</p>`,
    actions: [{ label: 'Abbrechen', kind: 'ghost' }, { label: 'Speichern', kind: 'primary', onClick: async sh => {
      const q = sel => sh.el.querySelector(sel), time = /^([01]\d|2[0-3]):[0-5]\d$/
      const plan = { on: q('#amPlan').checked, from: q('#amFrom').value, to: q('#amTo').value }
      if (plan.on && (!time.test(plan.from) || !time.test(plan.to) || plan.from === plan.to)) throw new Error('Bitte zwei verschiedene Uhrzeiten eintragen.')
      if (!time.test(plan.from)) plan.from = v.schedule.from
      if (!time.test(plan.to)) plan.to = v.schedule.to
      const modes = JSON.parse(JSON.stringify(A.data.modes))
      modes[m] = { on: v.on, exit: +q('#amExit').value, entry: +q('#amEntry').value, silent: q('#amSilent').checked, schedule: plan }
      await save({ modes })
    } }] })
  }
  // Dialog "Im Alarm": push, lamps, devices to switch on, duration, tamper.
  function actionsSheet() {
    const a = JSON.parse(JSON.stringify(A.data.actions))
    const rooms = [], seen = {}
    ;(A.devices || []).forEach(x => { if (x.kind === 'light' && x.room_id && !seen[x.room_id]) { seen[x.room_id] = true; rooms.push([x.room_id, x.room || x.room_id]) } })
    const extra = (A.devices || []).filter(x => x.kind === 'switch' || x.kind === 'media')
    const sh = HO.sheet({ title: 'Im Alarm', body: `<label class="check"><input type="checkbox" id="amPush"${a.push ? ' checked' : ''}><span>Push-Nachricht an alle Geräte mit Benachrichtigungen</span></label>
      <div class="field mt14"><span>Lampen</span><div class="seg w100" role="group" aria-label="Lampen">${LIGHTS.map(l =>
        `<button type="button" data-am-light="${l[0]}" class="${a.lights === l[0] ? 'active' : ''}" aria-pressed="${a.lights === l[0]}">${l[1]}</button>`).join('')}</div>
        ${rooms.length ? chips('data-am-room', rooms, r => a.rooms.indexOf(r) >= 0) + '<span class="hint">Kein Raum gewählt: das ganze Zuhause. Gesperrte Lampen bleiben, wie sie sind.</span>' : ''}</div>
      ${extra.length ? `<div class="field"><span>Zusätzlich einschalten</span><div class="list">${extra.map(x => `<label class="li check"><input type="checkbox" data-am-dev="${esc(x.id)}"${a.devices.indexOf(x.id) >= 0 ? ' checked' : ''}>
        <span class="grow">${esc(x.name)}${x.room ? ` <span class="muted small">${esc(x.room)}</span>` : ''}</span></label>`).join('')}</div>
        <span class="hint">Eine Steckdose mit Sirene oder Radio, ein Lautsprecher – höchstens ${A.data.limits.devices}.</span></div>
        <label class="field"><span>Lautstärke der Lautsprecher (%)</span><input type="number" id="amVol" inputmode="numeric" min="1" max="100" step="1" value="${a.volume}"></label>` : ''}
      <label class="field"><span>Dauer des Alarms</span><select id="amDur">${options(DURATIONS, a.duration, v => v + ' min')}</select>
        <span class="hint">Danach geht alles in den Zustand von vorher zurück – die Anlage bleibt scharf.</span></label>
      <label class="check mt14"><input type="checkbox" id="amTamper"${a.tamper ? ' checked' : ''}><span>Sabotage: ein Melder ohne Kontakt löst aus</span></label>
      <p class="tiny muted check-note">Für Melder, die sonst zuverlässig erreichbar sind – eine leere Batterie löst dann auch aus.</p>`,
    actions: [{ label: 'Abbrechen', kind: 'ghost' }, { label: 'Speichern', kind: 'primary', onClick: async s => {
      const q = sel => s.el.querySelector(sel), vol = q('#amVol')
      a.push = q('#amPush').checked
      a.tamper = q('#amTamper').checked
      a.duration = +q('#amDur').value
      if (vol) { a.volume = Math.round(+vol.value); if (!(a.volume >= 1 && a.volume <= 100)) throw new Error('Die Lautstärke liegt zwischen 1 und 100 %.') }
      a.devices = Array.prototype.map.call(s.el.querySelectorAll('[data-am-dev]:checked'), x => x.dataset.amDev)
      if (a.devices.length > A.data.limits.devices) throw new Error('Höchstens ' + A.data.limits.devices + ' Geräte.')
      await save({ actions: a })
    } }] })
    sh.el.addEventListener('click', e => {
      const t = e.target.closest('[data-am-light], [data-am-room]')
      if (!t) return
      if (t.dataset.amRoom) return flip(t, a.rooms, t.dataset.amRoom)
      a.lights = t.dataset.amLight
      sh.el.querySelectorAll('[data-am-light]').forEach(b => { const on = b === t; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on) })
    })
  }
  // Dialog "Mit Zuhause / Abwesend".
  function autoSheet() {
    const a = A.data.auto, modes = MODES.filter(m => A.data.modes[m].on)
    HO.sheet({ title: 'Mit Zuhause / Abwesend', body: `<label class="field"><span>Bei „Abwesend“ scharf schalten</span><select id="amAway"><option value="">Nicht automatisch</option>
        ${modes.map(m => `<option value="${m}"${a.away === m ? ' selected' : ''}>${MODE_NAME[m]}</option>`).join('')}</select></label>
      <label class="check mt14"><input type="checkbox" id="amHome"${a.home ? ' checked' : ''}><span>Bei „Zuhause“ unscharf schalten</span></label>
      <p class="tiny muted check-note">Das geht dann ohne Code – auch für alles, was „Zuhause“ setzen darf: ein Flow, ein Sprachassistent über Matter.</p>`,
    actions: [{ label: 'Abbrechen', kind: 'ghost' }, { label: 'Speichern', kind: 'primary', onClick: async s => {
      await save({ auto: { away: s.el.querySelector('#amAway').value, home: s.el.querySelector('#amHome').checked } })
    } }] })
  }
  // Dialog of the code: a new one or none, confirmed with the ComfyOS password.
  function pinSheet() {
    const lim = A.data.limits.pin, has = A.data.pin
    // send the new code (null removes it) with the password typed into the dialog
    const send = async (s, pin) => {
      const pw = s.el.querySelector('#amPw').value
      if (!pw) throw new Error('Bitte das ComfyOS-Passwort eingeben.')
      const r = await HO.api('alarm/pin', { method: 'PUT', body: { password: pw, pin } })
      A.data.pin = r.pin
      await A.load()
      redrawCard()
      HO.toast(pin ? 'Code gespeichert' : 'Code entfernt')
    }
    const actions = [{ label: 'Abbrechen', kind: 'ghost' }]
    if (has) actions.push({ label: 'Code entfernen', kind: 'danger', onClick: s => send(s, null) })
    actions.push({ label: 'Speichern', kind: 'primary', onClick: async s => {
      const pin = s.el.querySelector('#amNew').value
      if (!new RegExp('^\\d{' + lim[0] + ',' + lim[1] + '}$').test(pin)) throw new Error('Der Code hat ' + lim[0] + ' bis ' + lim[1] + ' Ziffern.')
      await send(s, pin)
    } })
    HO.sheet({ title: 'Code zum Unscharfschalten', body: `<p class="small muted mt0">Mit einem Code reicht eine angemeldete Seite nicht mehr, um unscharf zu schalten. Nach fünf falschen Eingaben ist das Feld eine Weile gesperrt.</p>
      <label class="field"><span>Neuer Code (${lim[0]}–${lim[1]} Ziffern)</span><input type="password" id="amNew" inputmode="numeric" pattern="[0-9]*" maxlength="${lim[1]}" autocomplete="off"></label>
      <label class="field"><span>ComfyOS-Passwort</span><input type="password" id="amPw" autocomplete="current-password"></label>
      <p class="tiny muted m0 mt6">Der Code liegt nur als Prüfsumme auf diesem Gerät und ist in keinem Backup. Vergessen? Mit dem Passwort legst du hier einen neuen fest.</p>`, actions })
  }

  /* ---------- live */
  // Read the state once and follow the live message {"type": "alarm"}; when the entry delay or an alarm begins, the
  // dialog opens on every open page. After a gap in the stream ("reload") the state is read once more.
  A.start = () => {
    A.load().catch(() => { /* not readable right now: the next live message or page brings it */ })
    HO.live.on(m => {
      if (m && m.type === 'reload') { A.load().catch(() => { /* the server is away: the next message reads again */ }); return }
      if (!m || m.type !== 'alarm' || !m.state) return
      const before = A.st ? A.st.phase : 'off'
      take(m.state)
      if (m.state.phase !== before && (m.state.phase === 'entry' || m.state.phase === 'alarm') && !document.hidden) A.sheet()
    })
  }
})(window.HO)
