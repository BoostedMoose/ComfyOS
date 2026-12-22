/* KI-Assistent – the tile under System → Plugins and the panel behind the button in the top bar.

   Provider, keys, model, mode and permissions come from manifest.json and are drawn by ComfyOS above the tile's content.
   The tile adds: "Verbindung testen", the setup of a local model (search on one host, choose, test) with a short help,
   and the rooms the assistant may see.
   The panel (manifest "panel", API revision 9) is the conversation: question, answer, and – in the mode
   "Erst fragen" – the proposed changes with "Abbrechen" and "Ausführen".

   While it waits for an answer, the panel shows the steps, the answer as it is written and the model's reasoning, if it
   shows any (since 0.47: ask/progress).
   Own routes (routes.py): ask, ask/progress, confirm, discard, wake, test, local, local/search, rooms. The conversation only lives in this page
   (variable `talk`) and is never stored; reloading the page forgets it.
   Text from the model or the user is always written with HO.esc. */
(function (HO) {
  'use strict'

  const MAX_KEEP = 12              // earlier messages sent along with a question (routes.py: history)
  let talk = []                    // [{ role: 'user' | 'assistant', text }]
  const SLOW_AFTER = 10000         // ms after which the panel explains why an answer may take long
  const OTHER = 'other'            // choice "Anderen Namen eintragen" in the list of models
  let pendingOpen = null           // { id, actions } – proposal waiting for "Ausführen"
  let localOpen = false            // the setup of the local model stays open when the tile is drawn again
  let testLines = null             // result of the last test of the local model, kept for the same reason

  /* ---------- Tile under System */
  function roomsHTML(data) {
    if (!data.rooms.length) return '<p class="small muted">Noch keine Räume mit Geräten.</p>'
    return `<form data-ai-rooms><div class="small muted mb6">Der Assistent sieht nur Geräte in diesen Räumen (Geräte ohne Raum nur, wenn alle gewählt sind):</div>
      ${data.rooms.map(room => `<label class="check"><input type="checkbox" value="${HO.esc(room.id)}" ${room.allowed ? 'checked' : ''}><span>${HO.esc(room.name)}</span></label>`).join('')}
      <div class="form-actions"><button class="btn" type="submit">Räume speichern</button></div></form>`
  }

  /* ---------- The local model */
  // What the test found out: one line per finding, as text with a mark.
  const linesHTML = lines => lines.map(l => `<div class="row g8 ai-start mt8">${HO.icon(l.level === 'ok' ? 'check' : 'warn', 'sm')}
    <span class="small wrap-any grow">${HO.esc(l.text)}</span></div>`).join('')

  // Result of a search or a test below the buttons: accent = all fine, amber = works in part or not at all.
  function resultHTML(lines) {
    const good = lines.every(l => l.level === 'ok')
    return `<div class="notice ${good ? 'accent' : 'warn'} mt12"><div class="grow minw0">${linesHTML(lines).replace(' mt8', '')}</div></div>`
  }

  // How to open the model program for the home network, per program.
  function helpHTML() {
    const part = (title, steps) => `<p class="small mt12 mb4"><b>${title}</b></p><ul class="small muted note-list">${steps.map(s => `<li>${s}</li>`).join('')}</ul>`
    return `<details class="mgroup mt14"><summary><span>So machst du dein Modell im Heimnetz erreichbar</span></summary><div class="pad-note">
      ${part('Ollama (Port 11434)', [
        'Ollama-App: <b>Settings → Expose Ollama to the network</b> einschalten. <b>Context length</b> auf mindestens 16k stellen.',
        'Windows ohne diesen Schalter: Umgebungsvariable <code>OLLAMA_HOST</code> mit dem Wert <code>0.0.0.0</code> anlegen, Ollama beenden und neu starten.',
        'Linux: <code>sudo systemctl edit ollama</code>, unter <code>[Service]</code> die Zeilen <code>Environment="OLLAMA_HOST=0.0.0.0"</code> und <code>Environment="OLLAMA_CONTEXT_LENGTH=16384"</code> eintragen, dann <code>sudo systemctl restart ollama</code>.',
        'Mac ohne App-Schalter: <code>launchctl setenv OLLAMA_HOST "0.0.0.0"</code>, dann Ollama neu starten.'])}
      ${part('LM Studio (Port 1234)', [
        'Unter <b>Developer</b> den Server starten und in den <b>Server Settings</b> die Option <b>Serve on Local Network</b> einschalten.',
        'Modell mit mindestens 16.000 Token Kontext laden. Bei <b>Require Authentication</b> einen Token anlegen und hier als Schlüssel eintragen.'])}
      ${part('llama.cpp (Port 9931, früher 8080)', ['<code>llama-server -m modell.gguf --host 0.0.0.0 --jinja</code>'])}
      ${part('Andere Programme', [
        'vLLM, LocalAI, Jan, KoboldCpp, text-generation-webui, Open WebUI, LiteLLM: Jede Adresse mit OpenAI-kompatibler Schnittstelle passt. Das Programm muss auf <code>0.0.0.0</code> hören, nicht nur auf <code>localhost</code>.',
        'vLLM schaltet nur mit <code>--enable-auto-tool-choice</code> und passendem <code>--tool-call-parser</code>. Open WebUI verlangt einen API-Schlüssel.'])}
      ${part('Netz und Firewall', [
        'Im Router einstellen, dass der Computer immer dieselbe IP-Adresse bekommt.',
        'Den Port nur für das private Netz freigeben. Fragt Windows nach, <b>Private Netzwerke</b> ankreuzen, öffentliche nicht.',
        '<b>Den Port nie im Router ins Internet freigeben.</b> Die meisten dieser Programme fragen nicht nach einem Passwort.'])}
      ${part('Welches Modell passt?', [
        'Zum Schalten braucht es Unterstützung für <b>Tools</b>, dazu gutes Deutsch.',
        'Ab etwa 8 GB Grafikspeicher: Ministral 3 (8B) oder Qwen3 (8B). Ab 16 GB: Ministral 3 (14B) oder gpt-oss (20B).'])}
    </div></details>`
  }

  // The setup: address, key, model, computer. `servers` is the result of a search (null = none yet).
  function localHTML(setup, servers) {
    const choices = []
    ;(servers || []).forEach((server, s) => server.models.forEach((model, m) => choices.push({ value: s + ':' + m, server, model })))
    const usable = choices.filter(c => c.model.chat), keep = choices.find(c => c.model.name === setup.model && c.server.url === setup.address) ||
      choices.find(c => c.model.name === setup.model)
    const chosen = keep || (usable.length === 1 ? usable[0] : null)
    const label = c => c.model.name + (c.model.chat ? '' : ' (nicht für Gespräche)') +
      (servers.length > 1 ? ' – ' + (c.server.program || c.server.place) : '')
    const list = choices.length ? `<label class="field"><span>Modell</span><select data-ai-model>
        ${chosen ? '' : '<option value="">Bitte wählen</option>'}${choices.map(c => `<option value="${c.value}" ${c === chosen ? 'selected' : ''}>${HO.esc(label(c))}</option>`).join('')}
        <option value="${OTHER}">Anderen Namen eintragen …</option></select></label>` : ''
    return `<form data-ai-local-form><p class="small muted m0 mb12">Für ein Sprachmodell auf einem Computer bei dir zu Hause: Ollama, LM Studio, llama.cpp und alles
        mit OpenAI-kompatibler Schnittstelle. Nichts davon verlässt dein Heimnetz.</p>
      <label class="field"><span>Adresse des Computers</span><input type="text" data-ai-address maxlength="300" autocomplete="off" autocapitalize="none" spellcheck="false"
        value="${HO.esc(setup.address)}" placeholder="192.168.178.20"><span class="hint">IP-Adresse oder Name, der Port ist nicht nötig. ComfyOS fragt nur diesen Computer.</span></label>
      <label class="field"><span>Schlüssel (nur falls verlangt)</span><input type="password" data-ai-key maxlength="400" autocomplete="off" ${HO.pwAttrs(setup.has_key)}>
        <span class="hint">Geht nur an diesen Computer. Bei einer neuen Adresse bitte neu eingeben.</span></label>
      <div class="form-actions"><button class="btn" type="button" data-ai-search>${HO.icon('refresh', 'sm')} Modelle suchen</button></div>
      <div class="mt14" data-ai-choice ${choices.length || setup.model ? '' : 'hidden'}>${list}
        <label class="field" data-ai-name-field ${choices.length ? 'hidden' : ''}><span>${choices.length ? 'Name des Modells' : 'Modell'}</span><input type="text" data-ai-name maxlength="200"
          autocomplete="off" autocapitalize="none" spellcheck="false" value="${HO.esc(setup.model)}"></label>
        ${setup.computers.length ? `<label class="field"><span>Läuft auf (zum Aufwecken)</span><select data-ai-computer><option value="">Keine Angabe</option>
          ${setup.computers.map(c => `<option value="${HO.esc(c.id)}" ${c.id === setup.computer ? 'selected' : ''}>${HO.esc(c.name)}</option>`).join('')}</select>
          <span class="hint">Ist der Computer aus, bietet der Assistent an, ihn aufzuwecken.</span></label>` : ''}
        <div class="form-actions"><button class="btn" type="submit">Übernehmen und testen</button></div></div>
      <div data-ai-local-result role="status"></div></form>${helpHTML()}`
  }

  // Bind the setup of the local model in its box.
  async function mountLocal(box, tools) {
    let setup = await tools.api('local'), servers = null
    const get = name => box.querySelector(`[data-ai-${name}]`)
    const show = lines => HO.setHTML(get('local-result'), lines ? resultHTML(lines) : '')
    const draw = () => { box.innerHTML = localHTML(setup, servers) }
    draw()
    if (testLines) { show(testLines); testLines = null }
    // keep what was typed when the form is drawn again after a search
    const typed = () => {
      setup = Object.assign({}, setup, { address: get('address').value.trim() })
      if (get('computer')) setup.computer = get('computer').value
      return { address: setup.address, key: HO.pwValue(get('key')) }
    }
    async function search() {
      const input = typed()
      if (!input.address) { show([{ level: 'warn', text: 'Trag zuerst die Adresse des Computers ein.' }]); get('address').focus(); return }
      show(null)
      try {
        const r = await tools.api('local/search', { method: 'POST', body: input })
        servers = r.servers
        draw()
        get('key').value = input.key || get('key').value
        const names = servers.map(s => (s.program ? s.program + ' ' : 'Modell-Programm ') + 'unter ' + s.place)
        show([{ level: 'ok', text: 'Gefunden: ' + names.join(', ') + '. Wähle ein Modell und tippe auf „Übernehmen und testen“.' }])
      } catch (err) {
        // the name can still be entered by hand – some servers do not list their models
        servers = null
        get('choice').hidden = false
        show([{ level: 'warn', text: err.message }])
      }
    }
    async function save() {
      const input = typed(), pick = get('model'), value = pick ? pick.value : OTHER
      const at = value.split(':'), server = value !== OTHER && value ? servers[+at[0]] : null
      const model = server ? server.models[+at[1]].name : value === OTHER ? get('name').value.trim() : ''
      if (!model) { show([{ level: 'warn', text: 'Wähle zuerst ein Modell.' }]); return }
      const only = !server && servers && servers.length === 1 ? servers[0] : server      // a typed name on the one server found
      show([{ level: 'ok', text: 'Teste das Modell … Beim ersten Mal wird es geladen, das kann ein paar Minuten dauern.' }])
      try {
        await tools.api('local', { method: 'PUT', body: { address: only ? only.url : input.address, exact: !!only, key: input.key, model, computer: setup.computer } })
        try { testLines = (await tools.api('test', { method: 'POST' })).lines } catch (err) { testLines = [{ level: 'warn', text: err.message }] }
        localOpen = true
        HO.refreshConn()
        await tools.reloadAll()                       // provider and badge of the tile have changed
      } catch (err) { show([{ level: 'warn', text: err.message }]) }
    }
    box.addEventListener('click', e => { if (e.target.closest('[data-ai-search]')) search() })
    box.addEventListener('submit', e => { e.preventDefault(); if (get('choice').hidden) search(); else save() })
    box.addEventListener('input', e => {
      if (e.target === get('model')) get('name-field').hidden = e.target.value !== OTHER
      if (e.target === get('address') && servers) {   // another host: the list no longer belongs to it
        const input = typed(), at = e.target.selectionStart
        servers = null
        draw()
        if (input.key) get('key').value = input.key
        get('address').focus(); get('address').setSelectionRange(at, at)
      }
    })
  }

  async function render(body, tools) {
    const st = tools.plugin.status || {}
    body.innerHTML = `<div class="notice accent mt12">${HO.icon('shield', 'sm')}<div class="small">Der Assistent sieht nur, was hier erlaubt ist –
        nie Adresse, genauen Standort, Anwesenheit von Personen oder Kennungen deiner Geräte. Geschaltet wird über ComfyOS:
        gesperrte Geräte bleiben gesperrt, jede Schaltung steht im Ereignisprotokoll. Unterhaltungen werden nicht gespeichert.</div></div>
      <div class="row wrap mt12"><button class="btn sm" data-ai-test ${st.configured ? '' : 'disabled'}>${HO.icon('check', 'sm')} Verbindung testen</button>
        <span class="small muted" data-ai-test-status>${HO.esc(st.message || '')}</span></div><div data-ai-test-result role="status"></div>
      <details class="mgroup mt12" data-ai-local ${localOpen ? 'open' : ''}><summary><span>Lokales Modell im Heimnetz</span></summary><div class="pad-note" data-ai-local-box><p class="small muted">Lädt …</p></div></details>
      <details class="mgroup mt12"><summary><span>Erlaubte Räume</span></summary><div class="pad-note" data-ai-rooms-box><p class="small muted">Lädt …</p></div></details>`
    body.querySelector('[data-ai-test]').addEventListener('click', async () => {
      const out = body.querySelector('[data-ai-test-result]')
      HO.setHTML(out, '')
      try {
        HO.setHTML(out, resultHTML((await tools.api('test', { method: 'POST' })).lines))
      } catch (err) { HO.setHTML(out, resultHTML([{ level: 'warn', text: err.message }])) }
      body.querySelector('[data-ai-test-status]').textContent = ''
      HO.refreshConn()
    })
    // choosing the local provider above leads to its setup
    const group = body.querySelector('[data-ai-local]'), localBox = body.querySelector('[data-ai-local-box]')
    const card = body.closest('[data-plugin]'), provider = card && card.querySelector('[data-field="provider"]')
    group.addEventListener('toggle', () => { localOpen = group.open })
    if (provider) {
      if (provider.value === 'local' && !st.configured) group.open = true
      provider.addEventListener('change', () => { if (provider.value === 'local') group.open = true })
    }
    mountLocal(localBox, tools).catch(err => HO.setHTML(localBox, `<p class="small muted">${HO.esc(err.message)}</p>`))
    const box = body.querySelector('[data-ai-rooms-box]')
    try {
      HO.setHTML(box, roomsHTML(await tools.api('rooms')))
    } catch (err) { HO.setHTML(box, `<p class="small muted">${HO.esc(err.message)}</p>`) }
    box.addEventListener('submit', async e => {
      e.preventDefault()
      const chosen = Array.prototype.slice.call(box.querySelectorAll('input:checked')).map(input => input.value)
      try {
        await tools.api('rooms', { method: 'PUT', body: { rooms: chosen } })
        HO.toast('Gespeichert')
      } catch (err) { HO.toast(err.message, 'bad', 5000) }
    })
  }

  /* ---------- Panel: the conversation */
  const POLL = 700                 // ms between two looks at the progress of a running question (since 0.47)
  // While the model is at work: { steps, text, thoughts, slow } – what ask/progress reports, shown instead of an answer.
  let waiting = null
  // A key nobody can guess, under which the panel follows its question (routes.py: ask/progress).
  function progressKey() {
    const bytes = new Uint8Array(16)
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes)
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
    return Array.prototype.map.call(bytes, b => ('0' + b.toString(16)).slice(-2)).join('')
  }
  // Text with its paragraphs, each line escaped.
  const paragraphs = text => text.split(/\n+/).map(HO.esc).join('<br>')
  // The answer being written: its text so far (or "Denkt nach …"), the steps, the latest reasoning and – while nothing
  // comes – why it may take long.
  function waitingHTML(w) {
    const muted = text => `<br><span class="muted">${HO.esc(text)}</span>`
    return `<div class="notice accent mb8" aria-live="polite">${HO.icon('sparkle', 'sm')}<div class="small">${w.text ? paragraphs(w.text) : 'Denkt nach …'}${
      w.steps.map(muted).join('')}${w.thoughts ? muted('Gedanken: …' + w.thoughts) : ''}${w.slow && !w.text
      ? muted('Das dauert etwas. Ein lokales Modell wird bei der ersten Frage erst geladen, das kann ein paar Minuten dauern.') : ''}</div></div>`
  }
  function logHTML() {
    if (!talk.length) {
      return `<div class="empty small muted">Frag etwas wie „Ist irgendwo noch Licht an?“, „Mach das Wohnzimmer gemütlich“
        oder „Wird es heute noch regnen?“.</div>`
    }
    return talk.map(entry => entry.role === 'user'
      ? `<p class="small mb8"><b>Du:</b> ${HO.esc(entry.text)}</p>`
      : `<div class="notice accent mb8">${HO.icon('sparkle', 'sm')}<div class="small">${HO.esc(entry.text)}${(entry.lines || []).map(line =>
          `<br><span class="muted">${HO.esc(line)}</span>`).join('')}${entry.wake
          ? '<div class="mt8"><button class="btn sm" type="button" data-ai-wake>Computer aufwecken</button></div>' : ''}</div></div>`).join('') +
      (waiting ? waitingHTML(waiting) : '')
  }

  function pendingHTML() {
    if (!pendingOpen) return ''
    return `<div class="notice warn mb8">${HO.icon('warn', 'sm')}<div class="grow small"><b>Soll ich das ausführen?</b>
        ${pendingOpen.actions.map(text => `<br>• ${HO.esc(text)}`).join('')}
        <div class="form-actions"><button class="btn" type="button" data-ai-discard>Abbrechen</button>
          <button class="btn primary" type="button" data-ai-confirm>Ausführen</button></div></div></div>`
  }

  function resultLines(r) {
    return (r.done || []).map(text => '✓ ' + text).concat((r.failed || []).map(text => '✗ ' + text), r.notes || [])
  }

  async function panel(body, tools) {
    body.innerHTML = `<div data-ai-log></div><div data-ai-pending></div>
      <form data-ai-form><label class="field"><span>Deine Frage</span><textarea rows="2" maxlength="2000" data-ai-text></textarea></label>
        <div class="form-actions"><button class="btn" type="button" data-ai-clear>Verlauf leeren</button>
          <button class="btn primary" type="submit">Fragen</button></div></form>`
    const logBox = body.querySelector('[data-ai-log]'), pendingBox = body.querySelector('[data-ai-pending]')
    const input = body.querySelector('[data-ai-text]')
    const draw = () => { HO.setHTML(logBox, logHTML()); HO.setHTML(pendingBox, pendingHTML()) }
    draw()
    input.focus()
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); body.querySelector('[data-ai-form] [type=submit]').click() } })
    body.querySelector('[data-ai-form]').addEventListener('submit', async e => {
      e.preventDefault()
      const text = input.value.trim()
      if (!text) return
      const history = talk.slice(-MAX_KEEP).map(entry => ({ role: entry.role, text: entry.text }))
      if (pendingOpen) { tools.api('discard', { method: 'POST', body: { id: pendingOpen.id } }).catch(() => {}); pendingOpen = null }
      talk.push({ role: 'user', text })
      input.value = ''
      const key = progressKey(), mine = { steps: [], text: '', thoughts: '', slow: false }
      waiting = mine
      draw()
      const timer = setTimeout(() => { mine.slow = true; if (waiting === mine) draw() }, SLOW_AFTER)
      // follow the progress until the answer is there (or the panel was closed)
      let poll = 0
      const look = async () => {
        if (waiting !== mine || !document.body.contains(body)) return
        try {
          const p = await tools.api('ask/progress?id=' + key, { busy: false, timeout: 5000 })
          if (waiting !== mine) return
          if (p.running) { mine.steps = p.steps; mine.text = p.text; mine.thoughts = p.thoughts; draw() }
        } catch (err) { /* a look that fails changes nothing: the answer itself still comes, or its error */ }
        if (waiting === mine) poll = setTimeout(look, POLL)
      }
      poll = setTimeout(look, POLL)
      try {
        const r = await tools.api('ask', { method: 'POST', body: { text, history, progress: key } })
        talk.push({ role: 'assistant', text: r.answer, lines: resultLines(r), wake: !!r.wake })
        if (r.wake && !input.value) input.value = text          // to ask again once the computer is up
        pendingOpen = r.pending || null
        if ((r.done || []).length) HO.state.overview = null
      } catch (err) {
        talk.push({ role: 'assistant', text: err.message })
      } finally { clearTimeout(timer); clearTimeout(poll); waiting = null }
      draw()
    })
    body.addEventListener('click', async e => {
      if (e.target.closest('[data-ai-clear]')) {
        if (pendingOpen) tools.api('discard', { method: 'POST', body: { id: pendingOpen.id } }).catch(() => {})
        talk = []; pendingOpen = null; draw(); input.focus()
        return
      }
      if (e.target.closest('[data-ai-wake]')) {
        try { talk.push({ role: 'assistant', text: (await tools.api('wake', { method: 'POST' })).answer }) } catch (err) { talk.push({ role: 'assistant', text: err.message }) }
        talk.forEach(entry => { entry.wake = false })
        draw()
        return
      }
      const discard = e.target.closest('[data-ai-discard]'), confirm = e.target.closest('[data-ai-confirm]')
      if (!pendingOpen || (!discard && !confirm)) return
      const id = pendingOpen.id
      pendingOpen = null
      try {
        if (discard) {
          await tools.api('discard', { method: 'POST', body: { id } })
          talk.push({ role: 'assistant', text: 'Abgebrochen – nichts geschaltet.' })
        } else {
          const r = await tools.api('confirm', { method: 'POST', body: { id } })
          talk.push({ role: 'assistant', text: r.answer, lines: resultLines(r) })
          HO.state.overview = null
        }
      } catch (err) { talk.push({ role: 'assistant', text: err.message }) }
      draw()
    })
  }

  HO.plugins.register('assistant', { render, panel })
})(window.HO)
