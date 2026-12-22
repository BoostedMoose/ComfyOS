# Design system

Area documentation of ComfyOS – part of the guide `CLAUDE.md` (which says when to read this file).
This file fixes the look and feel of the interface: what every value is, which component answers which need, how a
control behaves in each state. It was derived from the interface as it stood in 0.33.4 (`backend/app/static/app.css`,
the scripts, the screenshots of the UI tests), checked against current standards and applied to the whole interface
in 0.34.0. The standards: WCAG 2.2 AA (contrast, target
size, focus), Apple HIG and Material 3 (touch targets, motion, feedback), and the usual structure of design tokens.

**How to read it.** Sections 1–9 are the rule: a new feature uses only what stands there. Section 10 is the checklist
before a feature counts as done. Section 11 says what the audit of 0.33.4 found, what 0.34.0 did about it and where
the interface still differs from the rule – those points are no licence to add more of the same.
`tests/core/test_design.py` guards the part a machine can check: colours only as tokens, radii, font sizes, weights
and durations only from the scales, one focus ring, no static inline style in a script.

**Where the truth lives.** Values: `:root` in `app.css`. Components: the sections of `app.css` (table of contents at
its top). Behaviour of dialogs, toasts and feedback: `core.js` (`HO.sheet`, `HO.confirm`, `HO.toast`, `HO.busy`).
Technical limits (Safari 13, flex `gap`, performance tiers): `CLAUDE.md` section 6 and `dev/docs/interface.md`.
If this file and `app.css` disagree, that is a finding for section 11 – fix one of them, never work around it.

## 1. Character

ComfyOS looks like an instrument panel for a home: dark, quiet, exact. Six principles decide every question the
tables below do not answer.

1. **The home is the interface.** Floor plan, rooms and devices are the content; chrome stays out of the way. A
   surface that carries no state and no control is not drawn.
2. **Dark and neutral, one accent.** Five near-black surfaces, three text levels, one teal accent. No second brand
   colour, no gradients as decoration, no light theme.
3. **Colour means state.** Teal = ComfyOS itself, a choice, idle. Green = active right now. Yellow = needs attention.
   Red = fault or destruction. Grey = no contact. Nothing is coloured to look nicer.
4. **Light only for a state.** Glow, halo and tint appear where something really shines or runs (a lamp that is on,
   the weather, a running flow) – never as ornament.
5. **Tap first.** Every function is reachable by a tap with a thumb; dragging, hover and keyboard are additions.
   What was tapped answers at once.
6. **Calm.** Nothing moves without a reason, nothing jumps, nothing flickers on a page change. Motion explains where
   something came from or that something is alive – and stops when the user asks for less motion.

## 2. Foundations

### 2.1 Colour

All colours are variables of `:root`. **No hex and no `rgb()`/`rgba()` literal outside `:root`** – in `app.css`, in
scripts and in plugin scripts. The exceptions are data, not design: lamp and scene colours, the picker palette of the
accent colour, the weather canvas (masks), fallbacks that mirror a token (`weather_fx.js`). One more exception is a
**veil of pure black or white** (`rgba(0, 0, 0, …)`, `rgba(255, 255, 255, …)`): the shade over a picture, the inner
edge of a colour swatch, a text shadow.

**Surfaces** – from back to front; a nested surface is always exactly one step lighter than its parent.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0e0e11` | the window, full-screen views |
| `--bg-2` | `#131316` | sunken areas: sidebar, inputs, tracks of `.seg`, the ground of the floor plan |
| `--card` | `#18181c` | cards, tiles, sheets |
| `--card-2` | `#1e1e23` | controls and panels on a card (buttons, chips, inner panels) |
| `--card-3` | `#26262c` | the raised part of a control: selected segment, toast, tooltip, icon box, bar tracks |
| `--line` | `#2a2a30` | borders of containers, separators |
| `--line-2` | `#36363d` | borders of controls and of everything that floats |

**Text**

| Token | Value | Contrast on `--card` | Use |
|---|---|---|---|
| `--text` | `#f2f1f4` | 15.7 : 1 | titles, values, labels of controls |
| `--text-2` | `#c2c0c8` | 9.8 : 1 | running text, secondary labels, idle icons |
| `--muted` | `#8e8c96` | 5.4 : 1 | captions, units, hints (4.5 : 1 even on `--card-3`) |

**Accent** (the user may replace it with a colour of their own – Pro, `HO.applyAccent`; so never assume it is teal)

| Token | Value | Use |
|---|---|---|
| `--accent` | `#109482` | fills without text and lines: switch, progress, selection outline, state of a device |
| `--accent-fill` | `#0e8575` | the ground of a filled control **with text** (`.btn.primary`): `--on-accent` reaches 4.5 : 1 on it; computed for an own colour |
| `--accent-2` | `#0a7b6c` | the pressed/hover step of a filled accent surface |
| `--accent-text` | `#61d1c2` | accent as **text or icon** (9.6 : 1). `--accent` is never a text colour (4.7 : 1 at best) |
| `--accent-soft` | accent at 15 % | background of something chosen or switched on |
| `--accent-line` | accent at 55 % | border of something chosen or switched on |
| `--on-accent` | `#fff` (computed) | text and icons **on** an accent fill – always this token, never `#fff` |

**State** – each state colour comes in three strengths: the colour itself (text, icon, dot), *soft* (background,
14 %) and *line* (border, 45 %).

| Meaning | Colour | Soft | Line |
|---|---|---|---|
| active, connected, success | `--ok` `#45e85a` | `--ok-soft` | `--ok-line` |
| attention, pending, battery | `--warn` `#f2b33d` | `--warn-soft` | `--warn-line` |
| fault, offline, destructive | `--bad` `#f2657a` | `--bad-soft` | `--bad-line` |

**No contact and floor plan:** `--off` (ground), `--off-line` (frame), `--off-ink` (symbol, 3 : 1 on `--off`) for a
device that does not answer – since 0.36 also the flat line of a chart for a time without contact (`.chart .offline`,
legend "Kein Kontakt"); `--fp-wall`, `--fp-line` for walls and openings.

**Translucent grounds:** `--glass`, `--glass-2`, `--glass-3` (2.5), `--bar` (bars over scrolling content), `--veil`,
`--veil-2` (dimmed content under an editor surface), `--scrim`, `--scrim-2` (behind a dialog, behind the restart notice).

**Special purpose:** `--soll` (set-point line), `--valve` (valve/heating demand), `--series-1…8` (chart series in
fixed order; also the colour accents a user can give a widget), `--fx-*` (weather canvas). Temperature colours are
computed from the accent (`HO.tempColor`).

**Rules**
- State is never carried by colour alone: add an icon, a word or a shape (the device frame *and* its glow, the port
  shapes of Flow, the icon of a toast).
- Text needs 4.5 : 1 against its surface, large text (from 19 px bold or 24 px) and everything graphic that must be
  recognised (icons, state dots, focus ring, chart lines) 3 : 1.
- Translucent "glass" exists for exactly one case: a control floating on a canvas (2.5). Everything else is opaque.

### 2.2 Typography

One family (`--font`, the system font), no web fonts. Body is 15 px / 1.45. Sizes are a fixed scale – no half pixels,
no `rem`/`em` outside the widget scaling (`--wg-k`, `--wg-z`).

| Role | Size / weight | Where |
|---|---|---|
| Display | 26 or 30 px / 700, tabular (widgets scale theirs) | the one big figure of a view (weather now, countdown) |
| Page title `h1` | 22 px (26 from 900 px) / 700 | top bar |
| Section title `h2` | 20 px / 700 | `.section-head`, key figures (`.stat b`) |
| Card title `h3` | 16–17 px / 700 | card heads, sheet titles, room names |
| Body | 15 px / 400 | running text, buttons (600) |
| Label | 14 px / 600 | names in rows and tiles, values in lists |
| Small `.small` | 13 px | secondary lines, chips, small buttons, hints |
| Caption `.tiny` | 12 px | meta lines, badges, units, chart legends |
| Micro | 11 px | `.eyebrow`, bottom navigation, chart axes – never for running text, nothing below 11 px |

- **Sizes in use:** 11 · 12 · 13 · 14 · 15 · 16 · 17 · 20 · 22 · 26 · 30 px – the guard test knows no others.
- **Weights:** 400 text · 600 everything that is a label or a control · 700 titles and figures. Nothing else.
- **Uppercase label:** exactly one form – `.eyebrow` (11 px, 600, `letter-spacing: .12em`, `--muted`). It names a
  group above a title or a list; never more than three words.
- **Numbers** that change or stand in a column carry `font-variant-numeric: tabular-nums`. Units follow with a narrow
  gap in the same line (`21,5 °C`, `84 W`), decimal comma.
- **Titles** `letter-spacing: -.01em`; body text none.
- **Overflow:** one-line names end in an ellipsis; a tile name may take two lines (`-webkit-line-clamp: 2`). A value
  is never cut.

### 2.3 Space

Spacing runs on a 2 px grid; these steps are the scale: **2 · 4 · 6 · 8 · 10 · 12 · 14 · 16 · 20 · 24 · 28**.

| Distance | Value |
|---|---|
| icon ↔ its label | 6–8 px |
| controls side by side | 8 px (dense toolbars 6 px) |
| rows in a list, tiles in a small grid | 8–10 px |
| parts of a card (head ↔ body, field ↔ field) | 12–14 px |
| cards in a grid | 14 px |
| blocks on a page (`.page > * + *`) | 16 px, before a section head 22 px |
| inside a card (`--card-pad`) | 16 px, 20 px from 900 px |
| inside a tile or panel | 12–14 px |
| page margin | 16 px, 24 × 28 px from 900 px |
| sheet | 18 px to the sides |

- Space between siblings comes from the **container** (`gap`, `.stack`, `.row.g6/.g8`, `.field + .field`), never from
  an inline `style` and never from a margin on the child that only fits this one place.
- `gap` in a flex container needs its class (`CLAUDE.md` section 6); grids are free.
- **Utilities** (end of `app.css`) for the single element that needs its own distance or a small fix: `.m0`,
  `.mt0 … .mt20`, `.mb2 … .mb16`, `.w100`, `.minw0`, `.fnone`, `.jc-center`, `.ai-start`, `.c-warn`, `.c-bad`, `.wrap-any`,
  `.mono`, `.sep-top`, `.pre-box` … They carry `!important`, so a utility always wins. Only steps of the scale.

### 2.4 Shape

| Token | Value | Use |
|---|---|---|
| `--r-xs` | 8 px | small things inside a control: thumbnails, timeline bars, small icon boxes |
| `--r-sm` | 10 px | compact controls (32 px), the parts inside a group |
| `--r-md` | 12 px | **controls**: buttons, inputs, menu rows, icon boxes, notices |
| `--r` | 14 px | **groups and panels**: `.seg`, the capsule, inner panels, key figures and small tiles inside a card, toasts, flow nodes |
| `--r-tile` | 16 px | **tiles** that stand on the page: device, scene, media, power |
| `--r-lg` | 20 px | **cards**, room cards, widgets |
| `--r-sheet` | 22 px | sheets and dialogs |
| – | 999 px | pills: chips, badges, switches, labels floating on a canvas |
| – | 50 % | dots, avatars, a single floating round button |

- **Nested corners are concentric:** inner radius = outer radius − padding (`.seg`: 14 − 4 = 10).
- **A group of controls is a rounded rectangle** with the numbers of `.seg` (radius 14, padding 4, parts radius 10);
  **only a single floating button is round** (wish of the operator, 0.33.4).
- Bars and tracks: height 6 px (in rows and widgets) or 8 px (on their own), radius half the height.
- Borders are 1 px. 2 px only for a selection outline, a focus ring and marks in a canvas.

### 2.5 Depth

Depth comes from the surface step first (2.1), a shadow only where something really floats.

| Level | Shadow | What |
|---|---|---|
| 0 | none | cards, tiles, everything in the page |
| 1 `--shadow-1` | `0 4px 16px rgba(0, 0, 0, .35)` | controls floating on a canvas, flow nodes |
| 2 `--shadow-2` | `0 10px 30px rgba(0, 0, 0, .45)` | popovers on a canvas: room info, palette, the capsule |
| 3 `--shadow` | `0 12px 32px rgba(0, 0, 0, .35)` | sheets, toasts, tooltips, what is being dragged |

**Glass – the floating control on a canvas** (floor plan, Flow, the view "Home"): `--glass` (`--card` at 82 %),
border `1px solid var(--line-2)`, `backdrop-filter: blur(12px)` (with `-webkit-`), shadow level 1. One recipe for
title pills, weather chips, round buttons, floor switch. A floating panel that carries text (room info, palette, the
capsule) uses `--glass-2` (94 %) and shadow level 2; `--glass-3` is the widget style "Glas". Bars that stay put over
scrolling content (top bar, bottom navigation) use `--bar` (`--bg` at 90 %) and `blur(14px)`. `html.perf-low` removes every blur – a glass surface must stay readable without it.

**Layers** (`z-index`) – inside a component use 0–7 freely; across the app only these:

| 20 | 30 | 40 | 50–60 | 100 | 200 | 300 |
|---|---|---|---|---|---|---|
| top bar | bottom navigation | full-screen views (plan, Flow editor) | what is being dragged | sheets | toasts | "ComfyOS startet neu" |

### 2.6 Icons

- Own line icons on a 24 × 24 grid (`HO.iconPaths`, `HO.icon(name, cls)`): no fill, `stroke: currentColor`, width
  1.9, round caps and joins. No icon font, no emoji, no pictures as icons.
- Sizes: **16** (`.ic.sm` – in small buttons, chips, meta lines) · **20** (default) · **26** (`.ic.lg`) · **34** (empty
  states). An icon in a 12-px line may be 12–13 px.
- An icon takes the colour of its text. It is coloured only for a state (2.1) or as the accent of a widget.
- **Icon box** (`.dev-ic`): a rounded square behind an icon – 38 px (radius 12) in tiles and rows, 32 px (radius 10)
  in compact lists, 28 px (radius 8) in widgets. Its frame carries the state of a device: accent = idle, `--ok` =
  active, grey = no contact; problems are marks (`.t-flag`, `.fp-badge`), never a recoloured frame.
- An icon without a visible word needs `aria-label` (and `title` on a pointer device).

### 2.7 Motion

| Token | Duration | Easing | Use |
|---|---|---|---|
| `--t-press` | 50 ms | – | the pressed state |
| `--t-fast` | 150 ms | `ease` | answer of a control: hover, toggle, focus, border |
| `--t-move` | 200 ms | `ease-out` | something enters, leaves or moves: sheet, palette, widget snapping, collapse |
| `--t-value` | 400 ms | `ease` | a value changes: bar width, gauge arc |
| `--t-ambient` | 600 ms | `ease` | light and weather fade: glow, tint, canvas |

- Animate `transform` and `opacity`; colour and border only on small elements. Never animate layout (`height`, `top`,
  `width`) of something that pushes other content – the only exception is a bar that fills.
- **Entering** is animated (fade 150 ms, slide up 200 ms), **leaving** uses the same motion backwards or none – never
  a longer one.
- **Infinite animation only for "alive right now"**: a spinner (one speed: 0.8 s linear), the pulse of something
  live (one keyframe `pulse`, 1.2 s; the permanent connection dot 2.4 s), a running wire. Never for decoration, never
  more than one per tile.
- **`prefers-reduced-motion: reduce`**: one block at the end of `app.css` ends every animation and transition at once
  (slides, pulses, flowing wires, fades); only the spinner keeps turning. Motion driven by a script (weather canvas,
  pulse of the plan) asks `HO.perf`/the media query itself. New motion must make sense when it does not run.
- Expensive effects (blur, large halos, SVG filters) sit behind `html.perf-low` (`CLAUDE.md` section 6); a design
  never depends on them to be understood.

### 2.8 Layout and breakpoints

Mobile first; five breakpoints, nothing in between:

| Width | What changes |
|---|---|
| < 380 px | smallest phones: secondary words are dropped |
| < 560 px | phone: buttons of toolbars show icons only (`.lbl` hidden), address lines stack |
| ≥ 700 px | sheets become centred dialogs (max 560 px, `.wide` 760 px, `.xl` 1040 px and up to 88 % of the height); grids get 2 columns |
| ≥ 900 px | sidebar (248 px) instead of bottom navigation; larger page margins and titles |
| ≥ 1100 px | grids get 3 columns |

- Content is at most 1320 px wide and centred. Grids: `.grid` (`minmax(0, 1fr)`, children `min-width: 0`).
- Nothing makes the page wider than the window; long values wrap (`overflow-wrap`) or end in an ellipsis.
- Safe areas (`--safe-t`, `--safe-b`) belong to everything that touches the top or bottom edge.
- A row of chips or tools that does not fit scrolls sideways without a scrollbar and fades at the cut edge – it never
  wraps into a second line that makes a tile jump.

### 2.9 Sizes of controls

| Height | What |
|---|---|
| 32 px | compact: `.btn.sm`, `.btn-icon.sm`, tools inside a card head or toolbar |
| 40 px | standard: `.btn`, `.btn-icon`, round floating buttons |
| 44 px | inputs, selects, the parts of a navigation bar or capsule, list rows that are tapped, the big action of a tile |
| 52 px | the one decisive choice of a view: `.seg.lg` (Zuhause/Abwesend), the power button of a lamp |

Chips are 34 px (28 px only in a dense matrix such as the heating levels).

**Touch target:** what a finger must hit is at least **44 × 44 px** including the invisible area around it (HIG;
Material: 48). Smaller visible controls (32–34 px) keep at least 8 px distance to the next target or extend their
hit area with a pseudo-element (pattern: `.fl-port::after`, `.fp-stair .hit`). **Never below 24 × 24 px** (WCAG 2.2,
2.5.8) – not even for a mark that can be tapped.

## 3. States

Every interactive element defines all of these – in one consistent language:

| State | Look | Notes |
|---|---|---|
| Rest | as in section 4 | |
| Hover | one surface step lighter (`--card-2` → `--card-3`); a tile or card: border `--line` → `--line-2` | only in `@media (hover: hover)`; hover never reveals a function that touch cannot reach |
| Pressed | `transform: scale(.98)` (round buttons .95) | every tappable control – on touch it is the only immediate answer. One list of selectors in `app.css` ("Pressed"): a new control joins it |
| Focus | `outline: 2px solid var(--accent-text); outline-offset: 2px` on `:focus-visible` – one rule for the whole app; a component only moves it (`outline-offset: -2px` inside a clipped container) | inputs instead: border `--accent-text` + ring `0 0 0 3px var(--accent-soft)`. Never `outline: none` without this replacement |
| Chosen (one of several) | `.seg`: `--card-3` surface + `--text` · `.chip.active`: `--accent-soft` + `--accent-line` + `--text` | segmented control = a setting; chip = a filter or option |
| On (a function is running) | `--accent-soft` + `--accent-line` + icon in `--accent-text` (`.btn.on`, `.btn-icon.on`, `.pv-btn.on`); a switch: `--accent` fill | a button that toggles is **never** `.primary` while on; it carries `aria-pressed` |
| Picked (a colour, a swatch) | ring in `--text` (2 px) with an inner gap | the swatch itself keeps its colour |
| Busy | the tapped control shows a ring instead of its content (`.tap-busy`, automatic through `HO.api`) | nothing to build – only send the request through `HO.api` |
| Disabled (cannot be used now) | `opacity: .4`, `cursor: default`, no hover, no press – one rule for every `button:disabled`; explain why in a hint or `title` | prefer hiding what never applies; disable what applies later |
| Inactive (off, offline, switched off) | the whole item at `opacity: .55` – it stays operable | its text must stay readable: the state word starts from `--text` |
| Locked (device lock) | padlock mark, control at `.4`, `cursor: not-allowed` | |
| Error | field: border `--bad` + ring in `--bad-soft`, message below in `--bad` 13 px (`.err`) | never colour alone – always the sentence |
| Selected in an editor | 2 px `--accent`, dashed while a draft | floor plan, Flow, widget board |

## 4. Components

One component per need. Before writing a new class, find the need in this table; a variant is a modifier of the
existing class, never a copy under a new name.

### Actions

| Component | Class | Use and rules |
|---|---|---|
| Button | `.btn` | 40 px, radius 12, `--card-2`. Label: a verb, at most two words; an icon (16–20 px) may precede it |
| Primary | `.btn.primary` | **the one** main action of a view or dialog – at most one visible at a time; never a state |
| Quiet | `.btn.ghost` | the way back or out: "Abbrechen", secondary action without weight |
| Destructive | `.btn.danger` | deletes or disconnects; always behind `HO.confirm(…, {danger: true})` |
| Small | `.btn.sm` | 32 px, 13 px – inside card heads and toolbars |
| Icon button | `.btn-icon` (`.sm`, `.plain`, `.round`, `.bad`) | square 40/32 px; `.plain` without a frame (close, more); needs `aria-label`. `.bad` (since 0.44) is `.on` in `--bad`: only the alarm button of the top bar during entry delay and alarm |
| Floating button | `.pv-btn` (`.sm`) | round, glass (2.5) – only on a canvas, only alone |
| Link | `.link-btn`, `a` | inside a sentence; colour `--accent-text`, underlined |
| Menu | `HO.menu`, `.menu-list` | several actions on one object: one row each, icon left, destructive last |

### Choices and input

| Component | Class | Use and rules |
|---|---|---|
| Segmented control | `.seg` (`.lg`) | 2–4 exclusive options that are a **mode or setting**; all visible, equal width |
| Chips | `.chip`, `.chips`, `.chips.scroll` | filters, options, quick actions – any number; one line that scrolls rather than wraps on the phone |
| Switch | `.room-switch` (`role="switch"`, `aria-checked`) | on/off that applies at once. Never for something that needs "Speichern" |
| Checkbox | `.check` | on/off inside a form that is saved as a whole |
| Field | `.field` > `span` + input + `.hint` | label above, 13 px/600; hint below, 12 px; error in `.err`. Input 44 px, `--bg-2`, radius 12 |
| Select | `select` | more than four options or little room; own arrow, never the native look |
| Slider | `input[type=range]` (30 px pill – the look of every range input), `.lt-bri` (brightness track), `.lc-bri` (46 px), `.lc-ct` | never the browser's look. Drags sideways, the page scrolls up and down |
| Stepper | `.stepper` | − value + for a number with few steps (temperature) |
| Colour | `.lc-wheel`, `.lc-seg`, `.sc-sw` | wheel for free choice, squares/swatches for a fixed palette. A pinboard entry takes `.sc-sw` + `.memo-c-s1…s8` (the series colours) or `.none` |

### Containers

| Component | Class | Use and rules |
|---|---|---|
| Card | `.card`, `.card-head` | a topic on a page. Head: `.eyebrow` + `h3`, tools on the right. Radius 20, `--card`, border `--line` |
| Section head | `.section-head` | starts a page or a block without a tile: `h2`, one line of explanation, buttons right |
| Tile | `.tile` (`.tiles`, `.tiles.sm`) | one object that can be tapped: device, scene, speaker. Radius 16; icon box, name, state, at most one row of controls |
| Panel | `.panel` | a grouped area inside a card or sheet: `--card-2`, radius 14, padding 14, border `--line` |
| Key figure | `.stat` | label 12 px `--muted`, value 20 px/700, optional note; `.warn`/`.bad` colour the value. Radius 14, padding 12 × 14. A tappable one is a `button.stat` (hover: border `--line-2`; `disabled` while there is nothing to open). In `.stats` two (phone) or four per row; `.stats.n5` (a fifth figure, the pinboard since 0.37) lets the fifth span the row below and stands five side by side from 1100 px; `.stats.n6` (the watchers as well, since 0.37.1) stands three per row from 700 px and six side by side from 1300 px |
| List | `.list` > `.li`, `.dev-row` | rows with a hairline between, 12 px padding; icon box, main (name + state), control right |
| Key/value | `.kv` | facts: term left in `--muted`, value right |
| Collapsible | `details.mgroup`, `.mrow` | chevron right, turns when open |
| Room card | `.room-card`, `.rc-head` | room head with light (glow = lamps that are on), body with controls |
| Widget | `.wg` | a card on the board; styles Kachel/Glas/Akzent/ohne Rahmen; content scales with `--wg-k`/`--wg-z` |
| Pinboard entry | `.memo-row` (`.memo-check` + `.memo-main`), `.memo-note`, `.memo-cols` > `.memo-col` | the three looks of a board: a row with a round tick (44 px target, filled `--accent` when done; the label then `--muted` and struck through), a note card (`--card-2`, radius 14; `--card-3` inside a Kanban column), Kanban columns side by side that scroll sideways when they do not fit – without a scrollbar and fading at the cut edge (`.more-l` / `.more-r`, as every sideways row, 2.8). The colour of an entry is data: only a 2 px stripe (`--memo-c`, left on a row, top on a note), never the ground behind text |

### Status and feedback

| Component | Class | Use and rules |
|---|---|---|
| Badge | `.badge` (`.ok`, `.warn`, `.bad`, `.accent`, `.sm`) | a state as a word: 12 px/600 pill (`.sm`: 11 px). Not clickable |
| Count on a button | `.memo-count` | how many things are new behind an icon button of the top bar: 18 px pill, `--accent-fill` with `--on-accent`, 11 px/700, ringed in `--bg`; hidden at 0. Always a number – never a bare dot (section 8) |
| Pro mark | `.pro-tag` (`HO.proTag`) | marks what needs Pro; the server enforces |
| State dot | `.statusdot` (`.ok`, `.warn`, `.bad`, `.spin`) | 8 px; always with a word or an `aria-label` |
| Flag | `.t-flag`, `.fp-badge` | a problem on a device: battery, offline, error, alarm, lock |
| Notice | `.notice` (`.warn`, `.accent`, `.bad`) | a hint that stays in the page: icon + text, 13 px. `.bad` (since 0.44) only for a running alarm; `.alarm-count` at its end is the countdown of a delay (22 px/700, tabular figures) |
| Alarm widget | `button.wg-alarm` (`.ok`, `.warn`, `.bad`) | the widget "Alarmanlage" (since 0.44): one button that fills its tile – shield and state, below it mode or countdown; the tone colours the symbol, in an alarm the word too |
| Toast | `HO.toast(msg, kind)` | the result of an action, 1 line; kinds `ok`, `info`, `warn`, `bad` (rules: section 5) |
| Standing hint | `.toast.keep` (`HO.updateNote`) | since 0.40.2, the one hint that must show in every view of the home page (a new version): text, one action, a cross; stays until answered. Not for results – and no second use without a reason of the same weight |
| Empty state | `.empty` | icon 34 px, one sentence, one action |
| Loading | `.spinner`, `.statusdot.spin`, busy ring | first visit only (5.5) |
| Progress | `.sys-bar` / `.sys-fill` | 8 px bar; `.warn`/`.danger` by threshold |
| Tooltip | `.fp-tip`, `.chart-tip` | on a canvas or chart; `--card-3`, radius 12, shadow level 3 |

### Overlays and navigation

| Component | Class | Use and rules |
|---|---|---|
| Sheet | `HO.sheet`, `.sheet` | every dialog: bottom sheet below 700 px, centred dialog above; grip, title, ✕, body, foot. Sizes (`HO.sheet({size})`): normal 560 px for forms and questions, `wide` 760 px for tables and pickers, `xl` 1040 px for a whole working view opened from elsewhere (a board of the pinboard) – there it also starts tall (`min-height` 60 vh), so it does not jump while its content grows. Below 700 px every size is the same bottom sheet |
| Confirm, prompt | `HO.confirm`, `HO.prompt` (`secret: true` for passwords, `max` for the length limit) | section 5.2 |
| Popover on a canvas | `.pv-peek` + `.pull-grip` | short info that stays while the canvas is used; glass, shadow level 2 |
| Blocking overlay | `.overlay` | only while the server restarts |
| Navigation | `.bottomnav` (phone), `.sidebar` (from 900 px) | at most six destinations; icon + word; active: word `--text`, icon accent |
| Top bar | `.topbar` | page title left, connection pill, pinboard (with `.memo-count`) and refresh right |
| Tabs of a page | `.seg.sys-tabs` | two to four sub-pages; the choice is kept in the hash. Below 1100 px as wide as their words; on the phone without icons, a long name with a short word (`.tab-long`/`.tab-short`, full name in `aria-label`) |
| Capsule | `.cp-bar`, `.cp-glyph` | the one control group of the full screen of "Klassisch" (the former view "Home") |
| Satellite | `.sp-sat` (a `.cp-glyph` as a single floating button: pill, glass) | view "Spatial" only (since 0.41.0): one key figure of the capsule on the ring of the day; `.sel` while its devices are shown; it stands still under the pointer, the keyboard focus and with reduced motion. In `.sp-tags` the same pill, 32 px high and not tappable, shows the figures of one floor while the floors are apart |
| Caption of a satellite | `.sp-brief` (`.lit`, `.warn` tint the symbol) > `.sp-brief-ic`, `.sp-brief-txt` (`b` label + figure), `.cp-glyph.sp-brief-list` ("Liste", `aria-expanded`, `aria-controls`), `.cp-glyph.sp-brief-x` (✕) | view "Spatial" only (since 0.42.0): what a chosen satellite shows instead of its readout, so the effects stay free. A group like the capsule – glass `--glass-2`, radius 14, padding 4, parts `.cp-glyph` (radius 10, 44 px); `role="group"`, `aria-label` "Auswahl: …", no live region. Wide: bottom centre between the height button and the floor switch; phone (< 700 px): one line at the right edge, the floor switch and the hint step back. The chevron points up to open and down to fold; the open readout `.sp-read` carries `.sp-fold` (the chevron in place of ✕) and on a phone a `.pull-grip` (`HO.pullToClose`). No blur on `perf-low` |
| Height mode of "Spatial" | `.sp-lg` > `.btn-icon.sp-lg-btn` (`.on`, `aria-pressed`) + `.sp-lg-panel` (`.sp-lg-hint`, `.sp-lg-foot`); `.sp-lg-on` on the view | view "Spatial" only (since 0.42.0, "Höhen einstellen"): a single round floating button in glass (44 px, `--glass`, `.on` = `--accent-soft`) at the lower left edge, shown only while the floor has something to set; above it the panel on a veil like `.sp-read` (`--veil`, radius 14, padding 14, 264 px): head with "Alle zurücksetzen" (`.btn.sm.ghost`), `select` by room, `.stepper` with 44 px buttons, the range input, a hint 12 px `--text-2`, "Auf den Boden" / "An die Decke" / "Auf das Möbel" / "Zurücksetzen" (`.btn.sm`), since 0.46 a second pair for the vertical size and the way of the light (`.seg`, in a group one per lamp in `.sp-lg-lamps`), each under a caption (`.sp-lg-cap`); that part scrolls (`.sp-lg-body`), foot "Abbrechen" (`.ghost`) / "Fertig" (`.primary`). In the mode room names, satellites and the readout are hidden (`visibility: hidden`), on a phone the floor switch too. `perf-low`: `--glass-2`, no blur. In the "Pressed" list |
| Readout of "Spatial" | `.sp-read` > `.sp-read-acts` ("Details" `.btn.sm` + ✕), rows with `.sp-ic` (lamp colour as data) and `.sp-act` (flags `.t-flag`, quick controls of the tiles, 8 px apart) | view "Spatial" only (since 0.43.0): the chosen device, room or group; everything else opens the dialogs of the floor plan |
| Context menu | `HO.contextMenu`, `.ctx-menu`, `.ctx-sep` | the menu at the pointer on a canvas (right button): a card of radius 14 with rows of radius 10, icon + word, destructive entries in `--bad` with the trash icon; at most about ten entries in groups; never the only way to an action |

## 5. Patterns

### 5.1 A page

- Top bar → `.section-head` (title, one sentence, actions right: quiet actions first, the primary last) → cards or
  a grid. No card around a page head.
- A revisit draws at once from the last state; the spinner is for the first visit (`dev/docs/interface.md`).
- Full-screen tools (plan, Flow editor) hide the chrome (`body.chromeless`) and carry a back button top left.

### 5.2 Dialogs

- **Always `HO.sheet`** – never a second kind of popup. Title = the object or the question, sentence case, no full
  stop. One topic per sheet; long forms group with `.eyebrow` and panels.
- **Buttons in the foot:** the way out left ("Abbrechen", `.ghost`), the action right (`.primary` or `.danger`).
  At most three. The action button **names the action** ("Löschen", "Speichern", "Übernehmen") – never "OK" or "Ja".
- **Closing:** ✕, the grip pulled down, a tap beside the sheet, Escape – all mean "Abbrechen". A sheet with unsaved
  input asks before it throws it away, or saves as it goes ("Fertig").
- **Confirmation only for what cannot be undone** or reaches beyond ComfyOS (deletes on a bridge, switches a lock,
  restarts). Where "Rückgängig" exists, there is no question – a toast offers the way back.
- The text of a confirmation says what happens and to what, in one or two sentences: »„Wohnzimmer“ löschen? Die
  Szenen des Raums bleiben erhalten.«
- A sheet that follows live data rewrites only its body (`HO.setHTML`); the grip and the head stay.

### 5.3 Feedback

| Situation | Answer |
|---|---|
| a control was tapped | pressed state at once; busy ring if the request takes longer (automatic) |
| the value is known | show it optimistically, hold it against older live messages, roll back with a toast on failure |
| an action succeeded and the page shows it | **nothing more** – no toast for what is visible anyway |
| an action succeeded invisibly (saved, copied, sent) | toast `ok`: one or two words, no full stop ("Gespeichert") |
| something is missing or was not done | toast `warn`: a full sentence that says what to do |
| something failed | toast `bad`: what failed + the reason of the server; stays longer |
| something starts that takes a moment | toast `info` ("Lade hoch …") – never `warn`, nothing is wrong |
| something takes long | a line with a spinner in place, not a toast; the page stays usable |

A toast shows for 4 s plus 1 s per 20 characters above 40 (errors at least 6 s), is announced to screen readers
(`role="status"`, errors `role="alert"`), closes on a tap and never carries the only copy of an important message.
`HO.toast` does all of that by itself – pass a duration only for a reason.

### 5.4 Forms

- One column; label above the field; related short fields may share a line from 700 px.
- Optional is the exception and says so in the label ("Name (optional)"); required fields are not marked.
- Validate when the user leaves a field or saves – not on every key. The message stands at the field and says how to
  fix it. Saving stays possible to tap; it explains what is missing.
- A setting that applies at once is a switch or a segmented control and needs no "Speichern". A form that is saved
  as a whole has exactly one "Speichern" (`.primary`) at its end (`.form-actions`).
- Stored passwords show dots, never the value (`HO.pwAttrs`).
- Inputs keep 15 px text or more and their 44 px height – smaller text makes Safari zoom the page.

### 5.5 Empty, loading, error

- **Empty:** `.empty` with the icon of the thing, one sentence what belongs here and the button that creates it.
  Never a bare "Keine Daten".
- **Loading:** first visit → `.spinner` centred in the place of the content. Afterwards content stays and is
  replaced when the answer is there. A part that loads later keeps its height (no jumping).
- **Error instead of content:** `.notice.warn` with the reason and "Erneut versuchen".
- **Outdated data:** dashed border + badge "veraltet" + the way to build it anew (`.fl-item.outdated`).

### 5.6 Canvases (floor plan, Flow editor, widget board, "Home")

- Ground: dot grid on `--bg`/`--bg-2`. Selection: `--accent` 2 px, handles filled `--text` with accent line, drafts
  dashed, drop targets dashed `--accent-line`.
- Controls float as glass (2.5): **single** actions round, **groups** as a rounded rectangle; top left = where am I /
  back, top right = view and status, bottom = tools of the canvas. Nothing floats in the middle.
- Whatever stands on a canvas keeps `--cp-inset` from its edges and the safe areas.
- Tap selects and opens; drag moves (mouse and pen everywhere, a finger only on a handle); pinch and wheel zoom.
- Editors offer undo/redo and never lose work on a failed save (toast + the state stays).
- **The view "Spatial"** (since 0.40) is the one canvas that draws its content itself. It takes every colour from the
  tokens (accent = ComfyOS and selection, `--ok` = active, lamp colour and temperature as data), type and radii from
  the scales, and keeps the rules of this section: controls float as glass at the edges, nothing but the model in the
  middle. Text over the model stands on a **veil** (the readout `.sp-read`, the labels `.sp-lb`: translucent ground, blurred above `perf-low`) so that it
  keeps 4.5 : 1 over any light. Traces lie on the floor, one per hub and kind of device with a branch to every device, pass from room to room through doors, and turn only in arcs; at rest they are faint, a trace lights up only while a signal travels on it or it is selected. Instruments at the edges are plain text without a frame and show only what changes (consumption, climate, network, flows, trace). Ambient motion stops under `prefers-reduced-motion`.
  Since 0.42.0: things (furniture, Objekte, plan symbols) are quiet bodies – only the sides facing the eye filled
  faintly in `--text` ink, no state colour of their own; a state stands above them as a mark that never relies on
  colour alone (filled `--ok` dot with watts, ring when off, dashed `--muted` ring without contact), the note of a
  board is the count mark drawn on the canvas (`--accent-fill`/`--on-accent` while something is new, "9+" above nine,
  a 44 px target). A chosen satellite shows its effects and the caption `.sp-brief`; its readout opens only on demand,
  and its lines fade in over `--t-value` and out over `--t-move` instead of carrying dots. Weather shadows (the home,
  the clouds) are a veil of pure black like `.fp-shadow` – `--fx-cloud` is the ground of the view and would not show.
- **The floor plan looks like "Spatial" from above** (since 0.45): thin walls in `--text`, openings and devices at rest in
  `--accent-text`, furniture as translucent thin lines, a device as a small dark disc with a rim in its state colour and
  its glyph, a group as a diamond with its number or as a plan symbol with the number beside it. A lamp is a dark
  fixture whose bulb shines in its colour; off = empty, no contact = grey.
- **Hub markers** (since 0.40): ComfyOS = a square with an inner square, every other hub = a ring with its core
  (`.fp-dev.hub`); it shows a place, never a state.
- **Passive symbols on the floor plan** (an Objekt without a device, since 0.35): they only show where something stands –
  dashed rim (`4 3`) or fainter lines, ink `--text-2`, no glow and no state. One that carries a board
  of the pinboard looks like a device at rest and shows what is new there with the count mark (`.fp-badge.count`,
  "9+" above nine); a tap opens the board. In the editor a board is linked like a device is placed: from the tray group
  "Nicht verknüpft" dragged onto an Objekt (it snaps to the nearest, which is marked while dragging) or tapped and then
  the Objekt tapped; dropped on empty space it brings a new Objekt along.

## 6. Accessibility baseline

The measure is WCAG 2.2 AA where a home interface can meet it; these points are binding:

- **Contrast** as in 2.1; check a new pair before using it (`text` on its real surface, including a tinted one).
- **Targets** as in 2.9.
- **Keyboard:** everything that can be tapped is a `<button>`, `<a>`, input or carries `role` + `tabindex="0"` +
  Enter/Space. A visible focus ring (section 3). Escape closes the topmost overlay.
- **Dialogs:** `role="dialog"`, `aria-modal="true"`, labelled by their title; focus moves into the dialog, stays in
  it and returns to the control that opened it.
- **Names:** icon-only controls have `aria-label`; switches `role="switch"` + `aria-checked`; toggles `aria-pressed`;
  collapsibles `aria-expanded`; decorative icons `aria-hidden` (`HO.icon` sets it).
- **Live changes** that matter are announced (toasts: `role="status"`/`"alert"`); a state that only changes colour
  also changes its text or label.
- **Motion:** `prefers-reduced-motion` (2.7). Nothing flashes more than three times per second.
- **Zoom and text size:** layouts survive 200 % text zoom of the browser; no text in pictures.
- **Language:** `lang="de"`; foreign text only through `HO.esc`.

## 7. Wording (German interface)

- **Du, friendly, short.** Address the user with "du"; never "Sie", no exclamation marks, no jokes in errors.
- **Sentence case** everywhere; no ALL CAPS in text (only `.eyebrow` by CSS).
- **Buttons:** verb or verb + object – "Speichern", "Szene anlegen". **Titles:** noun or object name. No full stop
  in buttons, titles, labels and one-word toasts; full sentences end with one.
- **Fixed verbs:** *Anlegen* (new object) · *Speichern* (keep changes) · *Übernehmen* (apply a choice) · *Fertig*
  (close something that saved as it went) · *Abbrechen* (leave without change) · *Löschen* (the data is gone) ·
  *Entfernen* (taken out of ComfyOS, the thing itself stays) · *Trennen* (end a connection) · *Zurücksetzen* (back to
  the start value) · *Verwerfen* (leave and drop changes that could not be saved) · *Bearbeiten* · *Umbenennen* ·
  *Duplizieren* · *Erneut versuchen*.
- **Fixed terms:** Plugin · Gerät · Raum · Szene · Flow · Heizplan/Heizroutine · Grundriss · Zuhause/Abwesend ·
  Online · "Kein Kontakt" (device offline) · Basic/Pro · Objekt (something placed on the plan without a device of its
  own – a lamp, an appliance, the fridge that carries a list; before 0.35.1 "Verbraucher") · Board (a list, notes or Kanban of the pinboard). One thing, one word.
- **Typography:** quotation marks „…“ (both typographic), dash – with spaces, ellipsis as " …" for something still
  running ("Lade hoch …"), narrow units ("21,5 °C", "84 W", "68 %"), decimal comma, times as "07:30", "vor 5 min".
- **Errors** say what happened and what helps, in the user's terms – no codes, no stack traces, no "Fehler: Fehler".
- **Hints** explain the consequence, not the mechanics; one sentence, two at most.
- Localisation comes later: no text glued from fragments that another language could not reorder.

## 8. What the system deliberately does not have

No light theme · no second accent · no decorative gradients, illustrations or emoji · no shadows on cards in the
page · no modal over a modal (a sheet replaces the sheet before it, a confirmation is the only exception) · no
hover-only function · no carousel that moves by itself · no skeleton shimmer · no notification dots without a
number or word · no native `alert()`/`confirm()` · no third-party fonts or icons.

## 9. Changing the system

A new token, component or pattern is a decision, not a side effect: add it **here first** (value, use, rule), then
to `:root` or its section of `app.css`, then use it. A new step of a scale (a font size, a radius) also goes into
`tests/core/test_design.py`. Removing a deviation of section 11 strikes its line there.
After a change to a `gap` in `app.css`: `python dev/make_compat_css.py`.

## 10. Checklist for a new feature

1. Every colour is a token; every size, distance, radius and duration is a step of its scale (section 2).
2. Every need is met by an existing component (section 4); a new one stands in this file first.
3. All states exist: hover (behind `hover: hover`), pressed, focus, on/chosen, busy, disabled, inactive (section 3).
4. Phone at 360 px and wide screen at 1280 px: nothing overflows, nothing wraps a toolbar, safe areas respected.
5. Targets ≥ 44 px (or 8 px apart); contrast checked; `aria-label` on icon-only controls; keyboard reaches it.
6. Empty, loading and error look as in 5.5; feedback as in 5.3; dialogs as in 5.2.
7. Texts follow section 7 – verbs and terms from the fixed lists.
8. Motion from 2.7 with its `prefers-reduced-motion` counterpart; blur and halos behind `html.perf-low`.
9. No inline `style` except a computed value (a width in percent, a colour that is data).
10. Looked at in a screenshot next to a neighbouring page: it must not be recognisable as "the new part".

## 11. Audit of 0.33.4 and the pass of 0.34.0

The audit counted `app.css` (1870 lines) and the scripts of 0.33.4: 27 radii, 28 font sizes, 13 transition durations,
59 literal `rgba()` colours and 11 hex values below `:root`, about 400 inline `style` attributes, six forms of the
uppercase label, five looks of "on", six strengths of "disabled". 0.34.0 brought the whole interface to this file in
one pass. **It was done without a browser at hand – the UI tests and a look at every page on the phone are the
acceptance** (`Roadmap.md`, section 3).

### Done in 0.34.0

| Area | What changed |
|---|---|
| Colour | all colours below `:root` are tokens (state colours in three strengths, glass, bar, veil, scrim, "no contact", floor plan); the older red and amber of the tints are gone; `--on-accent` instead of `#fff` on accent fills; `--accent` no longer a text colour |
| Contrast | `.btn.primary` on `--accent-fill` (4.5 : 1, also for an own accent colour); `--muted` raised to `#8e8c96`; offline items at .55 with their state word from `--text`; the symbol of a device without contact reaches 3 : 1 |
| Shape, type, space | radii, font sizes, weights only from the scales; one uppercase label (11 px, .12em, 600); gaps on the 2-px grid; grids break at 700 and 1100 px |
| Motion | durations as tokens; one keyframe `pulse`, one spinner speed; one block for `prefers-reduced-motion` |
| States | one focus ring; a pressed state for every control; `.btn.on` for toggles (plan toolbar, editor snaps, further functions of a device); one strength for disabled (.4) and one for inactive (.55); hover unified; scene chips like every chip |
| Components | every range input wears the slider look; key figures, inner panels and icon boxes share their numbers; `.preview-bar` of the heating dialog renamed `.tl-preview` (it had overridden the bar of the test view); `.panel`, `.badge.sm` |
| Dialogs | `HO.sheet`: labelled by its title, takes the focus, keeps Tab inside, returns the focus, Escape closes only the topmost dialog (before, it closed all and left `HO.confirm` unanswered), the page behind no longer scrolls |
| Toasts | announced (`role`), duration by length, close on a tap, kind `info` for "under way", an icon per kind |
| Scripts | no static inline style left (utilities and a few named classes at the end of `app.css`); typographic closing quotes; − / + of the steppers are labelled |
| Guard | `tests/core/test_design.py` |

One finding of the audit was wrong: `HO.confirm` was said to be called about 30 times without naming its action – it
was one call (the yes/no functions of a device, now "Umstellen").

### Still different from the rule

| # | Finding | Why it stays for now |
|---|---|---|
| R1 | Input borders (`--line-2` on `--bg-2`) are 1.6 : 1, WCAG asks 3 : 1 for the edge of a control | decision of the operator (07.12.2026): keep the quiet borders – the fill sets inputs apart |
| R2 | `user-scalable=no, maximum-scale=1` blocks pinch zoom on Android | decision of the operator: keep – the floor plan uses pinch itself, and it keeps Safari from zooming into 15-px inputs |
| R3 | Floating controls come in three height systems: full screen 42 px (`.pv-btn`, `.pv-chip`, `.fp-title`), the view "Home" 38 px (view switch, `.cp-refresh`, greeting line), widget 36 px (`.fp-fxbtn`) – the rule says 40 | each system is tuned in itself (offsets in `app.css`, `PANEL_PAD` in `overview.js`); change only with the device in hand |
| R4 | Phone tweaks at 420 and 480 px beside the five breakpoints (`.pw-stats`, the capsule) | tuned on the device (0.33.4) |
| R5 | Inline tags `.fl-role`, `.pro-tag`, `.fl-pro-tag` keep their own padding beside `.badge.sm` | they sit inside a line of text; a taller pill would move the ports of a Flow node |
| R6 | Key figures still have four class names (`.stat`, `.pw-stat`, `.mt-stat`, `.cp-fact`) with shared numbers | merging the markup touches four scripts and their UI tests – no visible gain |
| R7 | The switch is called `.room-switch` everywhere | historical name, kept on purpose |
| R8 | The accent picker (System) marks the chosen colour with `.primary` instead of the ring of "picked" | small; with the next change to that tile |
| R9 | Some success toasts repeat what the page shows ("Gelöscht", "Effekte an") | harmless; drop when the place is touched |
| R10 | A sheet appears with motion and vanishes without | allowed by 2.7; an exit animation would leave two sheets in the page for a moment (UI tests, `HO.menu`) |
| R11 | Selected widget in the editor: veil at 45 % like the others (before 28 %) | one token; look at it on the device |
| R12 | The lamp button of "Spatial" (`.btn-icon.sp-lg-btn`, since 0.42.0) is a round glass floating button of its own, 44 px, instead of the floating button `.pv-btn` (42 px) | it lives in the HTML layer of the view beside the satellites and the caption (44 px targets); bring it onto `.pv-btn` – or `.pv-btn` to 44 px – when floating buttons are next touched |
