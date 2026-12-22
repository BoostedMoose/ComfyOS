/* Netzwerk – content of the plugin's tile under System → Plugins.

   The two timing settings come from manifest.json and are drawn by ComfyOS above this content.
   This file adds the list of watched devices ("Handy im WLAN") with their state and a form to add or change one.
   With "Wake on LAN" an entry is a computer ComfyOS can wake instead of a presence.

   The tile talks to two places:
     tools.api('targets' | 'targets/<key>' | 'targets/<key>/check')   own routes of the plugin (routes.py)
     tools.devices(), tools.adopt()                                   generic routes ComfyOS offers for every plugin
     POST /api/devices/<id>/command                                   waking: the same way as everywhere in ComfyOS
   A new target is adopted right away, so it appears as a device without a second step.
   Text the user entered is always written with HO.esc. */
(function (HO) {
  'use strict'

  const HINT = 'ComfyOS versucht regelmäßig, das Gerät im Heimnetz zu erreichen. Jede Antwort zählt als „anwesend“ – auch ein abgelehnter ' +
    'Verbindungsversuch. Am zuverlässigsten ist eine feste Adresse (im Router einstellen) und ein Port, auf dem das Gerät antwortet: ' +
    'beim iPhone meist 62078, sonst 80 oder 443 probieren. „Jetzt prüfen“ zeigt, ob es klappt.'

  const WAKE_HINT = 'Wake on LAN muss im BIOS/UEFI und im Betriebssystem des Computers eingeschaltet sein und klappt in der Regel nur mit ' +
    'Netzwerkkabel. Ob er an ist, erkennt ComfyOS am Port: unter Windows meist 445 (Dateifreigabe) oder 3389, unter Linux und am Mac 22.'
  const WAKE_PORT = 445, PRESENCE_PORT = 80     // what the port field offers for each kind of entry

  function stateBadge(target) {
    if (target.problem) return '<span class="badge bad">Fehler</span>'
    if (target.mac) {
      if (target.present === true) return '<span class="badge ok">An</span>'
      if (target.wake === 'starting') return '<span class="badge">Startet …</span>'
      return `<span class="badge">${target.present === false ? 'Aus' : 'unbekannt'}</span>`
    }
    if (target.present === true) return '<span class="badge ok">Anwesend</span>'
    if (target.present === false) return '<span class="badge">Abwesend</span>'
    return '<span class="badge">unbekannt</span>'
  }

  /* One row per watched device. `isAdopted` is false when the user removed it from ComfyOS but kept the target. */
  function targetRow(target, isAdopted, tools) {
    const lastAnswer = target.last_answer_at ? HO.relTime(target.last_answer_at) : 'noch nie'
    return `<details class="mrow" data-row="${HO.esc(target.key)}"><summary><span class="mrow-name">${HO.esc(target.name)}</span>
        <span class="mrow-sub small muted">${HO.esc(target.host)}:${target.port}</span>${stateBadge(target)}</summary>
      <div class="mrow-body">
        ${target.problem ? `<div class="small c-warn mb6">${HO.esc(target.problem)}</div>` : ''}
        <dl class="kv small"><dt>Adresse</dt><dd>${HO.esc(target.host)}:${target.port}</dd><dt>Zuletzt erreichbar</dt><dd>${HO.esc(lastAnswer)}</dd>${target.mac ? `<dt>MAC-Adresse</dt><dd>${HO.esc(target.mac)}</dd>` : ''}</dl>
        ${target.wake === 'failed' && !target.present ? '<div class="small c-warn mt8">Hat nach dem Aufwecken nicht geantwortet.</div>' : ''}
        <div class="row wrap mt10">
          <button class="btn sm" data-check="${HO.esc(target.key)}">${HO.icon('refresh', 'sm')} Jetzt prüfen</button>
          ${target.mac && isAdopted && target.present !== true && target.wake !== 'starting' ? `<button class="btn sm" data-wake="${HO.esc(target.device_id)}" data-name="${HO.esc(target.name)}">${HO.icon('power', 'sm')} Aufwecken</button>` : ''}
          ${isAdopted ? '' : `<select class="sm" data-adopt-room="${HO.esc(target.device_id)}">${tools.roomOptions('')}</select>
            <button class="btn sm primary" data-adopt="${HO.esc(target.device_id)}" data-name="${HO.esc(target.name)}">${HO.icon('plus', 'sm')} In ComfyOS zeigen</button>`}
          <button class="btn sm ghost danger" data-delete="${HO.esc(target.key)}" data-name="${HO.esc(target.name)}">${HO.icon('trash', 'sm')} Löschen</button>
        </div>
        <details class="mt10"><summary class="small muted ptr">Bearbeiten</summary>
          <form data-target-form="${HO.esc(target.key)}" class="mt8">${fieldsHTML(target)}
            <div class="form-actions"><button class="btn primary sm" type="submit">${HO.icon('check', 'sm')} Speichern</button></div></form></details>
        </div></details>`
  }

  /* The fields of an entry, for a new one (`target` null) and for changing one. */
  function fieldsHTML(target) {
    const wakes = !!(target && target.mac)
    return `<label class="field"><span>Name</span><input type="text" name="name" maxlength="60" required placeholder="z. B. Handy Anna" autocomplete="off" value="${HO.esc(target ? target.name : '')}"></label>
        <div class="row">
          <label class="field grow2"><span>Adresse im Heimnetz</span><input type="text" name="host" maxlength="120" required placeholder="192.168.178.40" autocomplete="off" value="${HO.esc(target ? target.host : '')}"></label>
          <label class="field grow m0"><span>Port</span><input type="number" name="port" min="1" max="65535" value="${target ? target.port : PRESENCE_PORT}" required></label>
        </div>
        <label class="check"><input type="checkbox" name="wake" ${wakes ? 'checked' : ''}><span>Computer mit Wake on LAN aufwecken</span></label>
        <div data-wake-fields ${wakes ? '' : 'hidden'}>
          <label class="field mt8"><span>MAC-Adresse</span><input type="text" name="mac" maxlength="20" placeholder="AA:BB:CC:DD:EE:FF" autocomplete="off" value="${HO.esc(target ? target.mac : '')}">
            <span class="hint">Leer lassen, während der Computer an ist: ComfyOS versucht dann, sie selbst zu finden.</span></label>
          <p class="tiny muted">${WAKE_HINT}</p>
        </div>`
  }

  function formHTML(tools) {
    return `<details class="mgroup" data-g="Gerät hinzufügen"><summary><span>Gerät hinzufügen</span></summary>
      <form data-target-form="" class="mrow-body">${fieldsHTML(null)}
        <label class="field"><span>Raum</span><select name="room">${tools.roomOptions('')}</select></label>
        <div class="form-actions"><button class="btn primary" type="submit">${HO.icon('plus', 'sm')} Hinzufügen</button></div>
      </form></details>`
  }

  function contentHTML(tools, targetList, devices) {
    const notAdopted = new Set((devices.new || []).map(device => device.id))
    const targets = targetList.targets || []
    return `
      ${targets.length ? `<div class="mlist mb12">${targets.map(target => targetRow(target, !notAdopted.has(target.device_id), tools)).join('')}</div>`
        : '<p class="small muted mt4">Noch kein Gerät eingetragen.</p>'}
      <div class="mgroups">${formHTML(tools)}</div>
      <p class="tiny muted mt12">${HINT}</p>`
  }

  function answerText(result) {
    if (result.answered === true) return `${result.name} antwortet`
    if (result.answered === false) return `${result.name} antwortet gerade nicht`
    return result.problem || 'Diese Adresse lässt sich nicht prüfen.'
  }

  function formValues(form) {
    const field = form.elements
    return { name: field.name.value.trim(), host: field.host.value.trim(), port: Number(field.port.value), wake: field.wake.checked, mac: field.mac.value.trim() }
  }

  async function changeTarget(form, tools) {
    const changed = await tools.api('targets/' + encodeURIComponent(form.dataset.targetForm), { method: 'PUT', body: formValues(form) })
    HO.toast(answerText(changed), changed.answered ? 'ok' : 'warn', 5000)
    HO.state.overview = null
    return tools.reloadAll()
  }

  async function createTarget(form, tools) {
    const values = formValues(form)
    const created = await tools.api('targets', { method: 'POST', body: values })
    await tools.adopt(created.device_id, form.elements.room.value)
    HO.toast(answerText(created), created.answered ? 'ok' : 'warn', 5000)
    HO.state.overview = null
    return tools.reloadAll()
  }

  async function handleClick(event, body, tools) {
    const target = event.target.closest('[data-check],[data-wake],[data-adopt],[data-delete]')
    if (!target || !body.contains(target)) return
    try {
      if (target.dataset.check) {
        target.disabled = true
        const result = await tools.api(`targets/${encodeURIComponent(target.dataset.check)}/check`, { method: 'POST' })
        HO.toast(answerText(result), result.answered ? 'ok' : 'warn')
        return tools.reload()
      }
      if (target.dataset.wake) {
        target.disabled = true
        await HO.api(`devices/${encodeURIComponent(target.dataset.wake)}/command`, { method: 'POST', body: { state: { on: true } } })
        HO.toast(`${target.dataset.name} wird aufgeweckt`)
        return tools.reload()
      }
      if (target.dataset.adopt) {
        const roomSelect = body.querySelector(`[data-adopt-room="${CSS.escape(target.dataset.adopt)}"]`)
        await tools.adopt(target.dataset.adopt, roomSelect ? roomSelect.value : null)
        HO.toast(`${target.dataset.name} wird in ComfyOS gezeigt`)
        HO.state.overview = null
        return tools.reload()
      }
      if (target.dataset.delete) {
        const confirmed = await HO.confirm(`„${target.dataset.name}“ nicht mehr beobachten? Das Gerät verschwindet auch aus ComfyOS.`,
          { title: 'Gerät löschen', ok: 'Löschen', danger: true })
        if (!confirmed) return
        await tools.api('targets/' + encodeURIComponent(target.dataset.delete), { method: 'DELETE' })
        HO.toast('Gelöscht')
        HO.state.overview = null
        return tools.reloadAll()
      }
    } catch (error) {
      target.disabled = false
      HO.toast(error.message, 'bad', 5000)
    }
  }

  /* "Wake on LAN" shows its fields and offers the usual port of a computer, unless the user chose another one. */
  function handleChange(event) {
    const box = event.target
    if (box.name !== 'wake') return
    box.form.querySelector('[data-wake-fields]').hidden = !box.checked
    const port = box.form.elements.port, from = box.checked ? PRESENCE_PORT : WAKE_PORT
    if (Number(port.value) === from) port.value = box.checked ? WAKE_PORT : PRESENCE_PORT
  }

  HO.plugins.register('network', {
    /* Draw the tile content. Called when the System page opens and after every change. */
    async render(body, tools) {
      const [targetList, devices] = await Promise.all([
        tools.api('targets').catch(error => ({ targets: [], error: error.message })),
        tools.devices().catch(() => ({ devices: [], new: [], removed: [] }))
      ])
      const openGroups = tools.ui.openState(body)
      const openRows = Array.from(body.querySelectorAll('.mrow[open]')).map(row => row.dataset.row)
      body.innerHTML = contentHTML(tools, targetList, devices)
      tools.ui.restoreOpen(body, openGroups)
      body.querySelectorAll('.mrow').forEach(row => { row.open = openRows.indexOf(row.dataset.row) >= 0 })
      body.querySelectorAll('[data-target-form]').forEach(form => {
        form.onsubmit = async event => {
          event.preventDefault()
          const save = form.dataset.targetForm ? changeTarget : createTarget
          try { await save(form, tools) } catch (error) { HO.toast(error.message, 'bad', 6000) }
        }
      })
      body.onchange = handleChange
      body.onclick = event => handleClick(event, body, tools)
    }
  })
})(window.HO)
