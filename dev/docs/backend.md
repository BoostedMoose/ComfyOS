# Backend: structure, storage, background tasks, tests

Area documentation of ComfyOS – part of the guide `CLAUDE.md` (which says when to read this file).
This file says how the area is built and what to watch out for when changing it; version notes ("since 0.x") name
when something was added.

## Since the audit of 20.12.2026

- **Logs (`logstore.py`):** `read` opens only month files from the month of `since` on, reads newest-first for a query with
  only a `limit` and holds `_lock` only while copying a file, not while parsing it; the size limit (`MAX_BYTES`) never removes
  the newest month file. The routes in `api/history.py` and the PIN derivation in `api/memos.py` run through
  `asyncio.to_thread`.
- **Restore (`backup_store._write_files`):** every file is written as `.tmp` first and replaces its target only when all writes
  succeeded; a failed write leaves the previous files and no `.tmp` behind. Afterwards `_restored_data` drops the runtime state
  of the flow engine (variables and memory from before the restore), so it writes nothing over the restored `flows.json`.

## Since 0.40.2

### Notice of a new version (`update_watch.py`, routes in `api/update.py`)

- **Off by default.** The switch "Automatisch nach Updates suchen" (`POST /api/update/auto` `{"on": bool}`) allows one
  request a day to GitHub through the egress target `updates` – the same `updater.check_github` as the button. Without
  it the loop (`tasks.spawn("update-suche", update_watch.loop)`, looks every 30 min whether a search is due) never
  touches the network; `/api/system/egress` reports `on` / "einmal täglich" only then.
- **`data/update.json`** (`version: 1`): `auto`, `checked`, `latest`, `pushed`. State of the installation – no backup
  file. A failed search keeps what is known and is tried again after 6 h.
- **Where it shows:** `GET /api/update` carries `watch` (`auto`, `checked`, `available`), `/api/overview` carries
  `update` (`{"version"}` or null) for `HO.updateNote` (a standing hint in every view of the home page; the cross stores
  `ho.update.seen` per browser). One push per version (`pushed`), url `/#settings?show=update`. A search by hand
  records its result too (`record`), without a push.
- **Demo:** the update routes are refused there anyway; `hint`, `view` and `record` see and keep nothing.
- **Installing (`updater.py`):** only one update installs at a time (`updater.busy()`; a second `POST /api/update/apply`
  or `/api/update/github` answers 409). A failed install plays the backup back and also removes the files the new version
  added; an aborted upload (too big, connection dropped, disk full) leaves no file behind.
- Guards: `tests/core/test_update_watch.py`, `security/test_privacy` (no request without the switch), `test_tasks`.

## Since 0.44

### Alarm system "Alarmanlage" (`alarm_store.py`, engine `alarm.py`, routes `api/alarm.py`)

- **Idea:** a home without security devices can still be watched – **every device can be a detector** ("Melder"): a contact,
  motion, a smoke detector, but also a lamp or socket somebody switches by hand, a socket whose power rises, a button, a
  speaker that starts to play, a blind that moves. Three fixed modes (`away`, `home`, `night`) say which detectors count.
- **`data/alarm.json`** (format in the docstring of the store, `version: 1`): `sensors`, `modes` (delays, silent, daily
  times), `actions`, `auto` and the `state` – kept in the file so that a restart leaves an armed home armed. Another
  `version` is `outdated`: not read, nothing armed, replaced by the next change. The settings change only while disarmed (409).
- **Phases:** `off → exit → armed → entry → alarm`; after `actions.duration` minutes an alarm ends and the system is armed
  again; `disarm` leads to `off` from everywhere (`state.last` keeps the last alarm).
- **Hits are changes, never states** (`_feed`): the first look after arming only remembers, so a window open while arming
  is named (`state.open`) and does not count until it closed once; a restart starts from what it finds. Values come from a
  round (`tick`, every `TICK` s while armed – `core.merged_devices` like an open page) and at once from what a plugin
  reports by itself (`pushed`, `pressed`, called by `core._plugin_device_changed`/`_plugin_button_pressed`).
- **What ComfyOS switched itself never counts:** `control.send_light` and `control.apply_device` call `alarm.commanded(id)`;
  for `QUIET` s a change of on, power, playback or position at that device is no hit. **A new switching path must call it
  too.** Contacts, motion and alarm signals always count.
- **An alarm** (`_react`): one push (`push.send_all`, existing egress entry `push`), lamps on or blinking, chosen sockets and
  speakers on – through `core.apply_device` with the source `alarm.SOURCE` (device lock, event log "(Alarmanlage)"). What
  was on before is remembered and set back when the alarm ends (`_undo`). A mode with `silent` only sends the push.
  `actions.tamper`: a detector that loses contact is a hit (not while its whole plugin is gone or the list is incomplete).
- **Arming by itself:** `core.apply_home` → `alarm.home_changed` (`auto`), the daily times per mode (`_schedule`, once per
  minute; it only disarms what it armed itself), the flow hook `core.flow_alarm` (needs no code). `run_test` is a test alarm
  of `TEST_SECONDS`; `raise_alarm` an alarm at once, armed or not.
- **The code** to disarm (4–8 digits, optional): only its PBKDF2 hash with salt in the secret store (`alarm:pin`), compared
  with `hmac.compare_digest`; the fifth wrong one in a row blocks the keypad (60 s, doubling up to an hour, logged as
  `security`). Setting or removing it asks for the ComfyOS password (`core.step_up`). It is in no backup; the demo has none.
- **Engine:** `alarm.loop` (`tasks.spawn`, task `alarmanlage`) – every `TICK` s while armed, every `IDLE` s otherwise (only
  the daily times, no device is asked). Every change of the state goes to the pages as `{"type": "alarm", "state": …}`
  with `to_plugins=False`. Event log kind `alarm`.
- **Routes (7):** `GET /api/alarm`, `GET /api/alarm/devices` (candidates with their signals), `PUT /api/alarm/config`,
  `POST /api/alarm/arm`, `POST /api/alarm/disarm` (403 wrong code, 429 blocked; a test alarm ends without), `POST /api/alarm/test`,
  `PUT /api/alarm/pin`.
- **Backup and demo:** `alarm.json` is a backup file; a restore always ends disarmed (`alarm.restored`). The demo is seeded
  ready to arm (`demo_world._alarm`), has its own memory per home, runs `tick` in `core.demo_live_loop`, writes
  `data/demo/alarm.json`, never sends a push; `pin` is the one write it may not do.
- **Basic**, no gate. Guards: `tests/core/test_alarm.py`, `test_stores` (sample file), `test_tasks`, `flow/test_flow_nodes`
  (section 5), `security/test_inputs` (C10g).

## Since 0.36

### Watchers "Wächter" (`alerts_store.py`, engine `alerts.py`, routes `api/alerts.py`)

- **`data/alerts.json`** (format in the docstring of the store, `version: 1`): the watchers (`rules`), the browsers that want no
  push of them (`mute`, push subscription ids) and the raised notices (`active`, key `"<rule>|<device id>"`,
  `"<rule>|plugin:<id>"` or `"sync|sync:heating"`). The store checks and limits everything; another `version` is `outdated`,
  never converted, replaced by the next change.
- **Built-in and own watchers:** `DEFAULTS` (14: heating below/above the target, window open while heating, frost, humidity
  high/low, smoke alarm, no contact, battery, fault, window open/light on while away, plugin connection, heating sync) cannot be
  deleted and keep type and value; one a newer version brings is added with its defaults (additive). Own watchers are `range` (a value of
  `PROPS` below/above limits) or `state` (a yes/no value of `STATES`). Each holds for device types (`kinds`, `[]` = every type
  that reports the value) or chosen devices (`devices`); every device can be uncoupled (`exceptions`: own parameters and `hold`,
  or `off`).
- **Engine:** `alerts.loop` (`tasks.spawn`, task `wächter`) runs `tick` every `TICK` s; a change of the watchers runs one at once
  (`kick` → `tasks.fire`). `findings` is pure (condition True/False/None per watcher and device), `_step` keeps the timers in
  memory: `hold` minutes without a break, a new signature (target, fault text) starts anew, an end only after `END_MINUTES`
  without the condition (an alarm at once). None (no value, no contact) changes nothing. An incomplete device list
  (`core.last_merge().complete` false) ends nothing.
- **"Obwohl sonst alles passt":** below the target does not count with an open window in the room or a target below `MIN_HEAT`;
  above the target only with an open valve (`valve` > 0) – without a valve value only when it is colder outside than the target.
  The outdoor temperature comes from `weather.outdoor_temperature()`: only what is cached in memory, never a request (no new
  connection). "No contact" is left out while the whole plugin is gone – the plugin watcher reports that once.
- **Heating sync (since 0.41.0, built-in `sync`, type `sync`, in `PLUGIN_TYPES` – no device, no `kinds`/`exceptions`):** took
  over "Magenta-Sync gestört" from the removed key figure "Geräte online"/"Handlungsbedarf" (`interface.md` "Since 0.36").
  `_round` passes `heating_sync.public_status()` as `context(…, sync=…)` – only for the real home and only while the
  watcher is on (the demo never asks the sync). Holds while a sync is configured and its last result is `ok: false`
  (no result yet = unknown); place = the name the plugin gives ("Magenta"), detail a fixed "Abgleich gestört" – never the
  plugin's `last_error`. Without a configured sync there is no finding, the notice ends at once (like a plugin notice it
  does not wait for a complete device list). Defaults: on, no push, 30 min. `MAX_RULES` went from 60 to 61, so the room for
  own watchers stays 47 and a stored file keeps all of them. The other cases of the old figure were covered already: no
  contact → `offline`, weak battery → `battery`, alarm → `smoke`, fault → `fault`, window open while away → `away_open`; "device
  list incomplete" (`devices_error`, the merge itself failed) is no watcher – the round cannot run then and
  `tasks.report` writes the failure to the event log.
- **Out:** a new notice goes to the event log (kind `alert`, "Behoben – …" when it ends), to the open pages as
  `{"type": "alerts", "active": […]}` with `to_plugins=False`, and as one push (`push.send_all(…, skip=alerts_store.muted())`) for
  the watchers with `push`; more than one in a round are bundled. The notices are kept in the file, so a restart sends nothing
  twice. `GET /api/overview` carries them as `alerts`.
- **Routes (5):** `GET /api/alerts` (watchers with their defaults, notices, `props`, `states`, `kinds`, `params`, `limits`,
  `outdated`), `PUT /api/alerts/rules` (all watchers at once), `POST /api/alerts/dismiss` (hide until the condition is gone, 404
  for an unknown notice), `POST /api/alerts/clear` (since 0.38.0 "Löschen": `{"key": …}` or `{"all": true}` – `alerts_store.remove`
  takes the notices out, `alerts.forget` drops their timers and logs "Gelöscht – …"; while the condition still holds the watcher
  raises the notice again after its `hold`, with a push, like a new one; 404 for an unknown key, 400 without key and `all`),
  `PUT /api/alerts/device` (push of the watchers for this browser, found by its endpoint via `push.id_for`). Once the list of
  mutes is full (`MAX_MUTE`), `set_mute` drops the mutes of push subscriptions that no longer exist. The push text names the
  device's own `hold` (an exception per device), not the watcher's.
- **Basic:** everything is free – no gate.
- **Backup and demo:** `alerts.json` is a backup file. The demo has its own timers (`_pending[True]`), runs `tick` in
  `core.demo_live_loop`, writes `data/demo/alerts.json` and never sends a push; `rules`, `dismiss` and `clear` are allowed writes, `device` is not.
- Guards: `tests/core/test_alerts.py`, `test_stores` (sample file), `test_tasks` (loop list), `security/test_inputs` (C10e).

## Since 0.35

### Pinboard "Pinnwand" (`memos_store.py`, routes `api/memos.py`)

- **`data/memos.json`** (format in the docstring of the store, `version: 1`, written with `private=True`): folders, boards
  (layout `list` | `shopping` | `notes` | `kanban`, Kanban columns, the recent items of a shopping list) with their entries,
  and `devices` (push per browser). `rev` counts every change (`change()` moves it on, `_save` writes as it is – loading and
  writing back gives the same bytes). The store checks and limits everything (`MAX_*`), ids by a fixed pattern; it never converts
  – another `version` is `outdated`, shown as such and replaced by the next change.
- **No persons:** an entry carries only `dev`, the random mark of the browser that wrote it last (`ho.memoDev`). "New" is decided
  in the browser (entries of other marks newer than what it saw, `ho.memoSeen`); push leaves out the writing browser by the same
  mark.
- **Private notes:** `lock = {salt, nonce, data}` instead of the text – AES-GCM (`cryptography`) under a key from the PIN
  (`hashlib.pbkdf2_hmac`, `ITERATIONS`), the card id as associated data. The PIN is never stored, logged or returned; a new text
  and unlocking need it, deleting does not (the way out of a forgotten PIN). Wrong PINs are counted per note in memory
  (`_fails`): the fifth blocks for 60 s, doubling up to an hour, with `events.log("security", …)` – 403 wrong, 429 blocked.
  `view_card` never hands out `lock`.
- **Routes (14):** `GET /api/memos?dev=` (with `me`: push on, subscription known), folders (`POST`, `PUT`, `DELETE`), `PUT
  /api/memos/order`, boards (`POST`, `PUT`, `DELETE`), entries (`POST …/cards` with up to `MAX_ADD` items, `PUT`, `DELETE`,
  `POST …/clear`, `POST …/open` with the PIN) and `PUT /api/memos/device`. Every change publishes `{"type": "memos", "board",
  "dev"}` with `to_plugins=False` – without content; the pages read anew. Plugins never hear of the pinboard.
- **Push (Pro `memo_push`):** `notify` bundles new entries of a board for `BUNDLE_SECONDS` (one `tasks.fire`), then
  `push.send_all(…, skip=skipped_subs(senders))` – not to the writing browsers, not to those that switched the pinboard off. A
  private note goes out as "Neue private Notiz". Nothing in the demo, nothing from a board with `notify: false`, nothing in Basic
  when enforced (shadow mode only notes it). `PUT /api/memos/device` learns the subscription of a browser by its endpoint
  (`push.id_for`); switching push on there calls `entitlements.gate("memo_push")`, switching off always works.
- **Backup and demo:** `memos.json` is a backup file (private notes stay sealed in it). In the demo it lies in `data/demo/`;
  `^/api/memos/.+$` is an allowed write; `demo_world.seed` writes the boards "Einkauf" (`bdemoeinkauf`, on the fridge of the
  sample plan), "Familie" (`bdemofamilie`, on the desk since 0.42.0) and "Haushalt" (`bdemohaushalt`, on the washing machine
  in the cellar since 0.42.0, with "Rauchmelder testen" due on the day of the seed).
- Guards: `tests/core/test_memos.py`, `test_stores` (sample file), `test_push` (`skip`), `security/test_inputs` (C10d), the
  interface `ui/ui_memos`.

## Since 0.24

### Widget view (`widgets_store.py`, routes `api/widgets.py`)

- **`data/widgets.json`** (format in the docstring of the store, `version: 1`): pages with widgets – per widget type, title, look
  (style, colour accent, scale, alignment), a place in the wide grid, optionally one for the phone, and `opts` (settings of the
  type: simple values only). The store only checks and limits: ids by a fixed pattern (a missing, invalid or repeated one is
  replaced), numbers in their range, texts cut, at most `MAX_PAGES` pages with `MAX_WIDGETS` widgets and `MAX_OPTS` settings each,
  unknown types (`TYPES`) and keys dropped. What a widget shows is decided in the browser.
- **Routes:** `GET /api/widgets` (pages, `outdated`, `limits`) and `PUT /api/widgets` (the whole view; first
  `entitlements.check_widgets(old, new)`, then save). No route per widget – the view is small and one writer at a time is enough.
- **Outdated format:** a file with another `version` is neither converted nor shown (`outdated: true`, the interface says so);
  the next save replaces it (rule "no conversion of old data").
- **Plans (`entitlements.py`):** `WIDGET_FEATURES` maps (type, setting) to the Pro feature it shows; `check_widgets` is monotonic
  like `check_floorplan` – only one more page beyond the first (`advanced_dashboard`), one more
  widget with a Pro setting is refused.
- **Backup and demo:** `widgets.json` is a backup file (`backup_store._DATA_FILES`). In the demo it lies in `data/demo/` through
  `jsonfile`; `PUT /api/widgets` is an allowed write there (`demo.ALLOWED_WRITES`); `demo_world.seed` writes a sample page.
- Guards: `tests/core/test_widgets.py`, `test_stores` (sample file), `test_demo`, `security/test_inputs` (C10c).

### Connection state `connecting`

`plugins.Record.started_at` (set in `plugins._start`) and `core.CONNECT_GRACE`: `core.integrations()` marks a configured plugin
that is not connected within 45 s after its start as `connecting`; `connection_items` passes that on instead of `bad`. The mark
ends for good as soon as the plugin was connected once.

## Since 0.23.1

### Heating scheduler (`heating_scheduler.py`)

ComfyOS runs the active heating routine itself – before, a schedule only had an effect through the Magenta sync.

- **What it does:** per room of the active routine `plan()` finds the switching point in force (`point_in_force`: last point of
  today up to now, otherwise of the days before, up to a week back). `tick()` sets the target of every thermostat in that room
  (`row["room_id"]`, any plugin) through `core.apply_device(d, {"target": …}, "schedule")` – device lock and event log included,
  the log line ends in " (Heizplan)" (`core.source_tag`).
- **Who is left out:** thermostats of the plugin whose system runs the schedule itself – `heating_sync.synced_plugin()`, the
  plugin with `syncs_heating` whose sync is configured (so far the Home Base with the Magenta sync). Two schedulers on one
  thermostat would get in each other's way. Without a sync every thermostat is run by ComfyOS.
- **Only at a switching point:** what was set last per room is kept as `(routine key, day, time, temp)` in `_applied` – memory
  only, per home (real/demo). A room is set again only when that changes: next switching point, another routine active, a changed
  value in force. A target set by hand stays until the next point. A thermostat that already has the value gets no command; a
  locked one is skipped; an offline one keeps the room due (tried again each round). A room without any thermostat in the device
  list stays due too (right after the start a plugin may not have reported yet). After a restart every room gets its current
  value once.
- **When:** long runner `heizplan` (`tasks.spawn`, every `TICK` = 60 s, the first round one tick after the start);
  `heating_scheduler.kick()` (`tasks.fire`) right after activating a routine, home/away, a schedule change and an import. Two
  rounds never run side by side: a second one asks for one more round instead.
- **Demo:** the demo home runs its schedule in `core.demo_live_loop` (every `TICK`, while a page of the demo is open; the same loop
  turns the demo's dynamic scenes with `core.scene_step` on every pass (`LIVE_TICK`) – `scene_loop` runs only for the real home); `kick()`
  from a request of the demo inherits the mark. The demo never reaches a real thermostat and the real home never sees the demo.
- Guard: `tests/core/test_heating_scheduler.py`.

## Since 0.23

### Demo home (`demo.py`, `demo_world.py`, routes `api/demo.py`)

A sample home **per browser session** – never a global mode: while one session looks at the demo, ComfyOS keeps running
unchanged for the real home (flow engine, live comparison, heating sync, plugins, every other session).

- **Mark per session:** `POST /api/demo/start` puts the hash of the session token into `demo._sessions` (memory only – after a
  restart every session is back in its home; at most `MAX_SESSIONS`). `GET /api/demo` says whether this session is in the demo,
  `POST /api/demo/stop` ends it (also on logout), `POST /api/demo/reset` sets the sample home up anew (only from the demo).
  Marks of sessions that no longer exist (signed out elsewhere, password change, expired) are dropped in `demo.start` and
  `demo.sessions` (`demo._forget_ended`, against `auth.list_sessions`).
- **The middleware** `main.require_login` sets the context variable `demo._flag` for every request of such a session
  (`demo.enter`/`demo.leave`). Before that it refuses what could reach the real home: `demo.allowed` – reading is allowed except
  `DENIED` (backups, updates, server setup, HTTPS, security, live audio, restart, log export, flow test runs and webhooks, the
  bridge import of scenes, power export and reset, push, every plugin route except `/api/plugins/demo/devices`), writing only what
  `ALLOWED_WRITES` names (device commands and names, light, effects, floor plan, flows except `/api/flows/vars`, home/away, rooms,
  routines, scenes, layout and accent colour, demo stop/reset, logout). Refused: 403 with `demo.REFUSED`.
- **Where the mark is looked at (`demo.active()`):**
  - `jsonfile.read`/`write` map files under `data/` to `data/demo/` (`demo.path`) – every store follows without a change. Stores with
    their own file access do the same (`device_store._load` caches per file). `data/demo/` is no backup file (`backup_store._DATA_FILES`).
  - `settings_store`: the demo keeps only `layout` and `accent_color` of its own (`data/demo/settings.json`, `DEMO_KEYS`); everything
    else is the real `settings.json`, which the demo never writes.
  - `plugins._registry`: the demo sees only the plugin "Demo-Wohnung" (`demo_world.DemoPlugin`, id `demo` – reserved for real plugins,
    `plugins.RESERVED_IDS`). `records`, `active`, `get`, `collect`, `having`, `owner_by_id`, `unsettled_prefixes`, `static_file` use it.
    So no real plugin can be listed, configured or switched from the demo, and no room hub or heating sync takes part.
  - `core`: the merged state of the demo is kept apart (`core.last_merge`, `_demo_merged` – the real `_index` for live messages of
    plugins stays untouched); `_observe` records nothing (history, consumption); `publish` delivers only to pages of the same side
    (`core.listen` marks a queue with `demo`) and never calls `plugins.notify` for the demo; the first page in the demo starts
    `core.demo_live_loop` (ends 30 s after the last one; it runs the heating schedule, the watchers and the demo's dynamic
    scenes).
  - `events.log`/`recent`: an event log of the demo in memory (`demo.note`, `MAX_EVENTS`); `logstore` writes and reads nothing.
  - `power_store._load`: an empty state, never the one in memory. `weather.current`/`alerts`: sample weather, no query.
  - Flow engine: `reload`, `flush`, `flow_enabled` do nothing in the demo; `GET /api/flows` and `/api/flows/vars` show no real
    variables. Demo flows are stored and shown but never run.
  - `tasks.spawn`: a long runner never inherits the mark (`demo.outside` in `_supervise`); one-off tasks (`tasks.fire`) do – they
    finish what a request of the demo began.
- **The sample home (`demo_world`):** since 0.24.1 a flat with seven rooms (`ROOMS`: `wohnen`, `kueche`, `schlafen`, `kind`,
  `arbeit`, `bad`, `flur`, reported like a hub), since 0.41.0 a house: these rooms are the ground floor, with a basement (`hobby`,
  `technik`, `waschkeller`), an upper floor (`gast`, `duschbad`, `galerie`) and the attic – and about 55 devices in memory (`_START`, ids `demo:…`) – lamps with colour, sockets
  with consumption, thermostats moving towards their set point, window contacts and the front door, motion detectors with ambient
  light following the time of day, climate sensors, smoke detectors, blinds, two speakers with favourites, a wall switch with four
  buttons, two presences. The floor plan (`PLAN`) shows what the editor can: a bay window as a curved wall, a slanted corner, a
  passage between kitchen and living room, docked contacts and thermostats, furniture symbols, a device group; since 0.42.0 passive furniture, lamps of every
  form (floor lamp, spot rail, light bar, a lowered pendant) and boards on Objekte of two floors (`dev/docs/floorplan.md`). `seed` (inside the
  demo) writes floor plan, scene rooms, a heating plan per room (`HEATING`), three flows and a widget page.
- **README and wiki pictures** come from this demo (`tools/readme_screenshot.py`, since 0.24.1); only the flow editor in a test run
  and the plugin page come from the test world `world_demo`, because the demo refuses test runs and shows no real plugins. A
  change to `PLAN` is a change to those pictures – generate them anew and look at them.
- **Rule for new code:** whatever reads or writes data, talks to plugins or the internet, or runs in the background has to fit the
  demo – through the existing seams above or by checking `demo.active()`. `tests/core/test_demo.py` guards the promise.

## Since 0.22.3

- **Live audio (`live_audio.py`, routes `api/audio.py`):** the sound of a browser as one endless WAV stream for
  speakers. The browser sends 16-bit samples (stereo, 44.1 or 48 kHz) to `POST /api/audio/live/chunk` (at most
  512 KiB per piece, with login); `live_audio.feed` hands each piece to every listener's queue (40 pieces, a slow
  listener loses the oldest) – nothing is stored. `…/start` `{rate}` begins a transmission, `…/play` `{device_id}`
  sends `{"live_audio": true}` to a device through `core.apply_device` (device lock, event log), `…/stop` ends it and
  sends `false` to the devices that played; `GET /api/audio/live` is the state. One transmission at a time; without
  a piece for `IDLE_SECONDS` (8 s) it is over.
- **The stream `GET /stream/live.wav` answers without login** (`main.live_audio_stream`, decision of 19.11.2026 for a
  fixed address). It lies outside `/api/` and is therefore not in `PUBLIC_API`; `test_access` holds the list of such
  pages exactly. Kept narrow in `live_audio.refusal`: 403 for a client outside the home network, 404 while nothing
  runs, 503 above `MAX_LISTENERS` (6); only GET and HEAD. **With HTTPS the HTTP port answers this one path itself**
  (`tls.redirect_app` → `live_audio.asgi`, same process, same relay) instead of redirecting – speakers do not accept
  a self-signed certificate.
- **`egress.own_address_towards(host)`:** which own address leads to a device in the home network (a UDP socket is
  aimed, nothing is sent). `live_audio.url_for` builds the address a speaker is told from it and from
  `COMFYOS_HTTP_PORT`. Tests replace both (`egress.own_address_towards`, `live_audio.http_port`).

## Since 0.22.1

- **English code base:** comments, docstrings, test labels, tool output and this documentation are English. Everything
  that reaches the interface stays German for now: error texts of the API (`HTTPException(detail=…)`), texts of the
  event log (`events.log`), labels in manifests and in `static/flow_nodes.json`, and all strings of the interface.
  Messages of the installer and the start scripts for the operator stay German too.
- **Labelled capabilities (`control.py`):** a command that addresses a capability with a `label` (plugin API revision 5)
  always takes the generic path through `plugins.command` – also for lamps and sockets, which otherwise go through
  `send_light`. `_extra_text` builds the text for the event log (`Modus: auto`). `device_merge._caps` and
  `plugins.device_view` carry the label to the interface.

## Since 0.22

- **UDP in the home network (`egress.py`):** `open_datagram()` and `ssdp_search()` for plugins (`context.open_datagram`,
  `context.discover`) – details and limits in `dev/docs/plugins.md`. The core itself uses no UDP.
- **New route:** `GET /api/media/image/{plugin_id}/{image_id}` (cover picture of the playback through the plugin; with
  login; `tests/routes.json`, attack in `security/test_files`).

## Since 0.21

- **Helper programs only through `helpers.py`:** the only place in the core that starts a process for a plugin
  (`context.start_helper`, only with `helper` in the manifest) – without a shell, with an empty environment, JSON lines
  over stdin/stdout, supervised by `tasks.py`. Details in `plugins.md`; guard `tests/security/test_helpers.py`.
- **`tasks.cancel(name)`:** ends a single long-running task and waits for it (helper of a plugin that is switched
  off).
- **Commands take their device from the last merge (since 0.39, `core.device_for_command`):** `POST
  /api/devices/{id}/command`, `context.command` and `context.switch` asked every plugin for its devices before each
  command. Now the row comes from the last merged state if it is at most `COMMAND_ROW_AGE` (5 s) old, no `reload` was
  published since, and the device is known, switchable and online there; otherwise `all_devices()` as before. The lock
  is still read from the store on every path (`control.check_lock`); the demo always asks fresh. `/api/overview` reads
  the rooms of the hub while it reads the devices.
- **Live stream (since 0.39):** the sign of life is the message `{"type": "ping"}` (was an SSE comment); a listener
  whose queue overflowed is marked (`q.missed`) and gets a `reload` from the stream.
- **Gaps in the live comparison:** devices missing from a round (their plugin did not answer) keep their last state in the
  comparison, so changes made during the gap are sent when they return.
- **`core.live_loop` also runs without an open page** as long as a switched-on plugin listens for device changes
  (`plugins.watching()`, e.g. the running Matter plugin). `core.publish` passes every live message on to these
  plugins too (`plugins.notify`).
- **`core.source_tag(source, device)`:** one place for the addition in the log that says who switched
  ("(Flow)", "(durch <Plugin>)") – used by `apply_device`, `apply_lights`, scenes and `apply_home`.

## Since 0.20

- **Data files only through `jsonfile.py`:** `read(path, default, expect=dict, keep=True)` returns the default for a
  missing, broken or wrongly typed file and keeps an unreadable file as `<name>.defekt-<time>` (at most 3, readable only
  for the owner, event in the log); `write()` writes atomically. No store opens its file itself.
  `tests/core/test_stores.py` checks with sample files (`tests/data/stores/`): load and write back unchanged.
- **Background tasks only through `tasks.py`:** `tasks.spawn(name, factory)` for long-running tasks (restart after a
  crash), `tasks.fire(coro, name)` for one-off work, `tasks.report()` for faults (throttled into the event log),
  `tasks.cancel_all()` on shutdown. No loose `asyncio.create_task` in the core (`test_tasks`).
- **`core.py` is facade and state**, `control.py` carries commands/light/scenes, `flow_nodes.py` the flow nodes. What
  tests replace (`core.publish`, `core.all_devices`, `core.scene_step`, `core.restart_soon`, `flow_engine.rand/clock/_sleep/
  http_client/in_window`, `egress._transport`) is read through the module at runtime – never by `from … import`.
- **Style rules enforced by `tests/core/test_style.py`:** every function, method and class has a description; a
  swallowed error (`except …: pass`) needs a comment with the reason; text, list and object fields of the
  input models carry `max_length`; source with LF, without tabs.
- **No automatic API description:** `/docs`, `/redoc`, `/openapi.json` are switched off (they would live outside of
  `/api/` and therefore before the login). `test_access` checks the list of all pages outside of `/api/`.
- **Shutdown:** `core.shutdown` says goodbye to open pages (a full live stream does not hold it up), cancels
  tasks, stops plugins and writes power consumption and flow state – each on its own.
- **Tests:** folders `tests/core`, `flow`, `plugins`, `security`, `ui`; common scaffolding `tests/support/` (`boot.isolate`,
  `homebase`, `attack`, `ui`, test worlds `world_*`). `tests/run_all.py --group <folder>`, `--only <names>`, `--ui-only`.
  `dev/test_inventory.py` compares the check points of two runs, `dev/measure.py` measures for `dev/perf.md`.

## Structure and rules

- **Routes & structure (since 0.11):** a new route goes into the fitting router `api/<area>.py` (`router = APIRouter()`, included through `main.ROUTERS` – the order counts for placeholder paths). Read/set shared state only through `core.<name>` at runtime (`core.publish` – tests replace exactly that; tests put the Home Base into the plugin through `tests/support/homebase.install_homebase`). Routers never import `main`. Life cycle only through `lifespan` (`core.startup`/`core.shutdown`), no `on_event`. New/removed route ⇒ adapt `tests/routes.json` (`test_structure.py` checks the snapshot and shadowed routes). List routes with `main.routes()` (FastAPI includes routers as a whole, `app.routes` does not show them individually).
- **Backend (`backend/app/`):** `async` FastAPI. `*_store.py`: validate/limit inputs (`_num`, lengths, `MAX_*`), write atomically (`.tmp` → `replace`), add new fields to `_clean()`. Old formats are not converted (see "No conversion of old data").
