/* ComfyOS – effect lab of the floor plan editor ("Effekte testen", since 0.45, owner licence only): a panel that shows
   any weather, time of day, sound and shutter position on the plan. A pure preview: it keeps its values here, hands them
   to the editor as a test scene and sends, saves and switches nothing. floorplan.js loads this script on first use. */
(function (HO) {
  'use strict'

  const DAY = 1440, LAPSE_MS = 60000          // minutes of a day; the time lapse runs through one in a minute
  const WIND_KMH = 80                         // wind 1 = this many km/h (weather_fx.js)
  const LUNATION = 29.53
  const POINTS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW']
  const PHASES = [['', 'Wie am gewählten Tag'], ['0', 'Neumond'], ['0.25', 'Zunehmender Halbmond'], ['0.5', 'Vollmond'], ['0.75', 'Abnehmender Halbmond']]
  const percent = v => v + ' %'
  // Minutes since midnight as a time of day.
  const clock = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0')
  // The moment a day of this year (1…366) and a minute stand for, in the time zone of the browser.
  const moment = (day, minute) => new Date(new Date().getFullYear(), 0, day, 0, minute)
  // Sliders: key -> [label, first, last, step, text of a value]; weather values count in percent here, 0…1 in the scene.
  const SLIDERS = {
    minute: ['Uhrzeit', 0, DAY - 1, 1, clock],
    day: ['Tag im Jahr', 1, 365, 1, v => moment(v, 720).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })],
    cloud: ['Wolken', 0, 100, 5, percent],
    rain: ['Regen', 0, 100, 5, percent],
    snow: ['Schnee', 0, 100, 5, percent],
    fog: ['Nebel', 0, 100, 5, percent],
    wind: ['Wind', 0, 100, 5, v => Math.round(v / 100 * WIND_KMH) + ' km/h'],
    wind_dir: ['Wind kommt aus', 0, 345, 15, v => POINTS[Math.round(v / 45) % 8] + ' (' + v + '°)'],
    heat: ['Hitze', 0, 100, 5, percent],
    frost_level: ['Raureif', 5, 100, 5, percent],
    sound: ['Lautstärke', 5, 100, 5, percent],
    shutters: ['Rollläden geschlossen', 0, 100, 5, percent]
  }
  const CHECKS = { thunder: 'Gewitter', hail: 'Hagel', storm: 'Sturmböen', frost: 'Frost', soundOn: 'Lautsprecher spielen lassen', shuttersOn: 'Rollläden selbst einstellen' }
  const SHARES = ['cloud', 'rain', 'snow', 'fog', 'wind', 'heat', 'frost_level']   // percent here, 0…1 in the scene
  // Which slider only counts while which switch is on.
  const NEEDS = { frost_level: 'frost', sound: 'soundOn', shutters: 'shuttersOn' }

  // The values of a weather kind as the panel counts them.
  function valuesOf(kind) {
    const w = HO.weatherFx.preset(kind, true), v = { kind, wind_dir: w.wind_dir, thunder: w.thunder, hail: w.hail, storm: w.storm, frost: w.frost, frost_level: 100 }
    for (const key of SHARES) if (key !== 'frost_level') v[key] = Math.round(w[key] * 100)
    return v
  }

  // How far the moon is through its month on a day (0 = new, 0.5 = full), from two looks at its lit share.
  function moonAge(at, geo) {
    const lit = HO.moonPos(at, geo[0], geo[1]).phase, later = HO.moonPos(new Date(at.getTime() + 36e5), geo[0], geo[1]).phase
    const half = Math.acos(1 - 2 * lit) / (2 * Math.PI)
    return later >= lit ? half : 1 - half
  }
  // Days from the chosen day to the nearest one with the wanted phase: its moon stands where such a moon really stands.
  function moonShift(day, phase, geo) {
    if (phase === '') return 0
    const off = +phase - moonAge(moment(day, 720), geo)
    return Math.round((off - Math.round(off)) * LUNATION)
  }

  const slider = (key, v) => { const [label, min, max, step, text] = SLIDERS[key]
    return `<label class="field"><span>${label} · <b data-lab-val="${key}">${text(v[key])}</b></span>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${v[key]}" data-lab="${key}" aria-label="${label}"></label>` }
  const check = (key, v) => `<label class="check"><input type="checkbox" data-lab="${key}" ${v[key] ? 'checked' : ''}><span>${CHECKS[key]}</span></label>`
  const group = (title, body) => `<details class="mgroup"><summary><span>${title}</span></summary><div class="fp-labgroup">${body}</div></details>`

  // The content of the panel for the values `v`.
  const panelHTML = v => `<div class="row between"><h4>Effekte testen</h4>
      <button class="btn-icon" data-lab-act="close" aria-label="Schließen">${HO.icon('close')}</button></div>
    <p class="small muted m0">Nur zur Ansicht: Es wird nichts gespeichert und kein Gerät geschaltet.</p>
    <p class="notice warn fp-labbelow">Unter der Erde gibt es kein Wetter. Wähle ein anderes Stockwerk.</p>
    <div class="chips" role="group" aria-label="Wetter">${HO.weatherFx.KINDS.map(k => `<button class="chip" data-lab-kind="${k}">${HO.esc(HO.weatherFx.LABELS[k])}</button>`).join('')}</div>
    ${slider('minute', v)}
    <button class="btn sm" data-lab-act="lapse" aria-pressed="false" ${HO.weatherFx.REDUCED ? 'disabled title="Dein Gerät ist auf wenig Bewegung eingestellt"' : ''}>${HO.icon('play', 'sm')} Zeitraffer</button>
    ${group('Wetter einstellen', ['cloud', 'rain', 'snow', 'fog', 'wind', 'wind_dir'].map(k => slider(k, v)).join(''))}
    ${group('Unwetter, Frost und Hitze', ['thunder', 'hail', 'storm', 'frost'].map(k => check(k, v)).join('') + slider('frost_level', v) + slider('heat', v))}
    ${group('Jahreszeit und Mond', slider('day', v) + `<label class="field"><span>Mond</span><select data-lab="moon">${PHASES.map(([id, l]) => `<option value="${id}">${l}</option>`).join('')}</select></label>`)}
    ${group('Ton, Rollläden und Stärke', check('soundOn', v) + slider('sound', v) + check('shuttersOn', v) + slider('shutters', v) +
      `<label class="field"><span>Stärke der Effekte</span><select data-lab="level"><option value="subtle">Dezent</option><option value="normal">Normal</option></select></label>`)}
    <button class="btn sm" data-lab-act="close">Zurück zum echten Wetter</button>`

  /* Open the lab. o = {root: the editor, plan: the frame of the plan, geo: [lat, lon] or nothing, level: 'subtle' | 'normal',
     show(scene): draw this test scene, closed(byUser): the lab is gone, `byUser` = by its own button}. Returns
     {below(on): the floor shown lies below the ground, close(silent)}, or null without the owner licence. */
  function open(o) {
    if (!HO.ents || HO.ents.plan !== 'owner') return null
    const now = new Date(), geo = o.geo || [51.16, 10.45]
    const v = Object.assign(valuesOf('clear'), { minute: now.getHours() * 60 + now.getMinutes(), moon: '', level: o.level, sound: 50, soundOn: false, shutters: 50, shuttersOn: false,
      day: Math.min(365, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12) - moment(1, 720)) / 864e5) + 1) })
    let frame = 0, timer = null, last = 0, shift = 0
    const box = document.createElement('section'), sign = document.createElement('span')
    box.className = 'fp-lab'; box.setAttribute('aria-label', 'Effekte testen'); box.innerHTML = panelHTML(v)
    sign.className = 'badge accent fp-labsign'; sign.textContent = 'Testszene'
    o.plan.insertAdjacentElement('afterend', box); o.plan.appendChild(sign); o.root.classList.add('fp-testing')
    const all = q => Array.prototype.slice.call(box.querySelectorAll(q)), field = key => box.querySelector(`[data-lab="${key}"]`)
    field('level').value = v.level

    // Hand the values to the plan as a scene, at most once per frame.
    function show() {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const weather = { base: v.kind, wind_dir: v.wind_dir, thunder: v.thunder, hail: v.hail, storm: v.storm, frost: v.frost }
        for (const key of SHARES) weather[key] = v[key] / 100
        const at = moment(v.day, v.minute), sky = HO.sunPos(at, geo[0], geo[1])
        sky.moon = HO.moonPos(new Date(at.getTime() + shift * 864e5), geo[0], geo[1])
        o.show({ weather, sky, level: v.level, sound: v.soundOn ? v.sound / 100 : null, shutters: v.shuttersOn ? v.shutters : null })
      })
    }
    // Write the values into the controls; `kind` stays marked only while its values are untouched.
    function sync() {
      for (const key of Object.keys(SLIDERS)) {
        field(key).value = v[key]
        box.querySelector(`[data-lab-val="${key}"]`).textContent = SLIDERS[key][4](v[key])
        if (NEEDS[key]) field(key).disabled = !v[NEEDS[key]]
      }
      for (const key of Object.keys(CHECKS)) field(key).checked = !!v[key]
      const pure = valuesOf(v.kind), same = Object.keys(pure).every(key => pure[key] === v[key])
      for (const b of all('[data-lab-kind]')) {
        const on = same && b.dataset.labKind === v.kind
        b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on))
      }
    }
    // Start or stop the time lapse; it goes by the real time that passed, so a slow device only takes larger steps.
    function lapse(on) {
      clearInterval(timer); timer = null
      if (on) {
        last = performance.now()
        timer = setInterval(() => {
          const t = performance.now()
          v.minute = (v.minute + (t - last) / LAPSE_MS * DAY) % DAY; last = t
          field('minute').value = v.minute
          box.querySelector('[data-lab-val="minute"]').textContent = clock(v.minute)
          show()
        }, HO.perf.low ? 500 : 200)
      }
      const b = box.querySelector('[data-lab-act="lapse"]')
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on))
      b.innerHTML = `${HO.icon(on ? 'pause' : 'play', 'sm')} Zeitraffer`
    }
    // Take the panel away; the plan draws itself without the scene (`silent` = the whole plan goes, nothing is drawn).
    function close(silent, byUser) {
      if (!box.parentNode) return
      clearInterval(timer); cancelAnimationFrame(frame)
      box.remove(); sign.remove(); o.root.classList.remove('fp-testing')
      if (!silent) o.closed(!!byUser)
    }
    // A control was moved or switched.
    function changed(e) {
      const t = e.target, key = t.dataset.lab
      if (!key) return
      if (key === 'minute' && timer) lapse(false)
      v[key] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value
      if (key === 'day' || key === 'moon') shift = moonShift(v.day, v.moon, geo)
      sync(); show()
    }
    box.addEventListener('input', changed)
    box.addEventListener('change', changed)
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-lab-kind],[data-lab-act]')
      if (!b) return
      if (b.dataset.labKind) { Object.assign(v, valuesOf(b.dataset.labKind)); sync(); show() }
      else if (b.dataset.labAct === 'lapse') lapse(!timer)
      else close(false, true)
    })
    sync(); show()
    return { below: on => box.classList.toggle('below', on), close: silent => close(silent) }
  }

  HO.fxLab = { open }
})(window.HO)
