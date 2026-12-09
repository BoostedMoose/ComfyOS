/* KI-Assistent – the tile under System → Plugins and the panel behind the button in the top bar.

   Provider, keys, model, mode and permissions come from manifest.json and are drawn by ComfyOS above the tile's content.
   The tile adds: "Verbindung testen" and the rooms the assistant may see.
   The panel (manifest "panel", API revision 9) is the conversation: question, answer, and – in the mode
   "Erst fragen" – the proposed changes with "Abbrechen" and "Ausführen".

   Own routes (routes.py): ask, confirm, discard, test, rooms. The conversation only lives in this page
   (variable `talk`) and is never stored; reloading the page forgets it.
   Text from the model or the user is always written with HO.esc. */
(function (HO) {
  'use strict'

  const MAX_KEEP = 12              // earlier messages sent along with a question (routes.py: history)
  let talk = []                    // [{ role: 'user' | 'assistant', text }]
  let pendingOpen = null           // { id, actions } – proposal waiting for "Ausführen"

  /* ---------- Tile under System */
  function roomsHTML(data) {
    if (!data.rooms.length) return '<p class="small muted">Noch keine Räume mit Geräten.</p>'
    return `<form data-ai-rooms><div class="small muted mb6">Der Assistent sieht nur Geräte in diesen Räumen (Geräte ohne Raum nur, wenn alle gewählt sind):</div>
      ${data.rooms.map(room => `<label class="check"><input type="checkbox" value="${HO.esc(room.id)}" ${room.allowed ? 'checked' : ''}><span>${HO.esc(room.name)}</span></label>`).join('')}
      <div class="form-actions"><button class="btn" type="submit">Räume speichern</button></div></form>`
  }

  async function render(body, tools) {
    const st = tools.plugin.status || {}
    body.innerHTML = `<div class="notice accent mt12">${HO.icon('shield', 'sm')}<div class="small">Der Assistent sieht nur, was hier erlaubt ist –
        nie Adresse, genauen Standort, Anwesenheit von Personen oder Kennungen deiner Geräte. Geschaltet wird über ComfyOS:
        gesperrte Geräte bleiben gesperrt, jede Schaltung steht im Ereignisprotokoll. Unterhaltungen werden nicht gespeichert.</div></div>
      <div class="row wrap mt12"><button class="btn sm" data-ai-test ${st.configured ? '' : 'disabled'}>${HO.icon('check', 'sm')} Verbindung testen</button>
        <span class="small muted" data-ai-test-result>${HO.esc(st.message || '')}</span></div>
      <details class="mgroup mt12"><summary><span>Erlaubte Räume</span></summary><div class="mt8" data-ai-rooms-box><p class="small muted">Lädt …</p></div></details>`
    body.querySelector('[data-ai-test]').addEventListener('click', async () => {
      const out = body.querySelector('[data-ai-test-result]')
      try {
        const r = await tools.api('test', { method: 'POST' })
        out.textContent = r.message
        HO.refreshConn()
      } catch (err) { out.textContent = err.message; HO.refreshConn() }
    })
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
  function logHTML() {
    if (!talk.length) {
      return `<div class="empty small muted">Frag etwas wie „Ist irgendwo noch Licht an?“, „Mach das Wohnzimmer gemütlich“
        oder „Wird es heute noch regnen?“.</div>`
    }
    return talk.map(entry => entry.role === 'user'
      ? `<p class="small mb8"><b>Du:</b> ${HO.esc(entry.text)}</p>`
      : `<div class="notice accent mb8">${HO.icon('sparkle', 'sm')}<div class="small">${HO.esc(entry.text)}${(entry.lines || []).map(line =>
          `<br><span class="muted">${HO.esc(line)}</span>`).join('')}</div></div>`).join('')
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
      draw()
      try {
        const r = await tools.api('ask', { method: 'POST', body: { text, history } })
        talk.push({ role: 'assistant', text: r.answer, lines: resultLines(r) })
        pendingOpen = r.pending || null
        if ((r.done || []).length) HO.state.overview = null
      } catch (err) {
        talk.push({ role: 'assistant', text: err.message })
      }
      draw()
    })
    body.addEventListener('click', async e => {
      if (e.target.closest('[data-ai-clear]')) {
        if (pendingOpen) tools.api('discard', { method: 'POST', body: { id: pendingOpen.id } }).catch(() => {})
        talk = []; pendingOpen = null; draw(); input.focus()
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
