# Design system

The source of truth is `src/renderer/src/styles/tokens.css`. Components in `app.css` use only those variables, so a new theme is one more block of variables.

## Direction: Marker

The subject is a student's week, so the look borrows from a student's desk: cool paper, ink, and a highlighter.

- **Paper and ink.** Cool off-white paper with a white sheet on top for the calendar; deep blue-black ink for text. Dark mode is neutral black and dark grey, so the subject colours are the only colour on screen.
- **The highlighter is the signature.** Today is marked with an uneven highlighter swipe behind the date, in the week header, the month grid, the mini month and the agenda. It is the one decorative shape in the app, and it always means "today".
- **Subject colour carries the information.** An event is a tinted block with a solid spine in its subject (or calendar) colour. The same colour runs through progress bars, widgets and proposals.
- **Proposals are pencil sketches.** Something the assistant suggests is dashed and hatched until you accept it; then it becomes a solid block. Events a proposal would move or delete are shown faded or struck through.
- **Checking off is the reward.** The tick draws itself, the circle pops, and a marker line strikes through the title.

Two more schemes ship with the same structure and different materials: **Fjord** (sea-glass greens, coral marker) and **Plum** (warm evening tones, mint marker). Each has a light and a dark version; the dark versions share the same black and grey base and differ in accent and marker colour.

## The three directions

`docs/design/mockups/` holds three clickable mockups of the same NTNU week (open `index.html`), with screenshots of week and month in both themes in `mockups/screens/`:

| | Direction | What sets it apart |
|---|---|---|
| A | **Marker** | Paper, ink, highlighter. Tinted blocks with a spine; proposals as pencil hatching. Widgets and assistant stacked on the right. |
| B | **Blokk** | A printed timetable. Solid colour blocks, square corners, heavy rules, condensed type. Widgets as a strip across the top. |
| C | **Rund** | Soft and friendly. Large rounded cards, pastel blocks, serif titles. Widgets left, assistant right. |

The app is currently built in direction A. The mockups were made after the first implementation rather than before it, because the project owner asked for the build to go straight through; the choice between them is still open, and since every value is a token, switching direction is a stylesheet change rather than a rewrite.

## Colour tokens

| Token | Role | Marker light | Marker dark |
|---|---|---|---|
| `--paper` | Window background | `#f4f5fa` | `#0e0e0f` |
| `--surface` | Calendar sheet, cards, inputs | `#ffffff` | `#171718` |
| `--raised` | Panels and dialogs | `#ffffff` | `#202022` |
| `--sunken` | Wells, hover, tracks | `#eceef6` | `#0a0a0b` |
| `--ink` | Text | `#1b2140` | `#ededee` |
| `--ink-2` | Secondary text | `#454c6e` | `#c5c5c9` |
| `--muted` | Labels, hints | `#6f7696` | `#8e8e96` |
| `--line`, `--line-strong` | Hairlines, input borders | `#e1e4ef`, `#cdd2e3` | `#29292c`, `#3a3a3f` |
| `--accent`, `--accent-ink`, `--accent-soft` | Actions, selection, the assistant | `#3d4ee8`, `#ffffff`, `#e8ebff` | `#8d9bff`, `#0d0f24`, `#23263f` |
| `--hl`, `--hl-ink` | Highlighter: today | `#ffe066`, `#3b2f00` | `#f2c94c`, `#2b2200` |
| `--done` | Completed, on track | `#17a673` | `#3ecf9a` |
| `--warn` | Behind, due soon | `#d98a00` | `#f0b429` |
| `--danger` | Overdue, delete, the "now" line | `#e5484d` | `#ff6b70` |

Event blocks are computed from one colour `--c` set on the element:

- background: `color-mix(in srgb, var(--c) var(--event-mix), var(--surface))`
- text: `color-mix(in srgb, var(--c) var(--event-ink-mix), var(--ink))`
- spine: `var(--c)`

so any colour a user picks stays readable in both themes. Ten starting swatches are in `src/core/util.ts`; the picker accepts any colour.

## Type

| Token | Face | Used for |
|---|---|---|
| `--font-display` | Bricolage Grotesque (variable) | Titles, dates, big numbers, widget headings |
| `--font-ui` | Instrument Sans (variable) | Everything else |

Both are bundled with the app, so it looks the same offline. Numbers that line up (times, counts) use `font-variant-numeric: tabular-nums`.

Scale: `--text-xs` 11.5, `--text-sm` 12.5, `--text-md` 13.5 (body), `--text-lg` 15, `--text-xl` 19, `--text-2xl` 26, `--text-3xl` 38 px. Labels are sentence case; there are no all-caps labels.

## Space, corners, elevation

- Space: a 4 px base, `--s1` 4 to `--s8` 32.
- Corners: `--r-sm` 6 (controls), `--r-md` 10 (event blocks, small cards), `--r-lg` 16 (panels, widgets), `--r-full` (pills, checks).
- Elevation: `--shadow-1` for the calendar sheet and hover, `--shadow-2` for anything floating (panels, dialogs, menus, toasts).
- Layout: `--topbar-h` 48, `--sidebar-w` 248, `--dock-w` 344, `--hour-h` 52 (height of one hour in the time grid).

## Motion

| Token | Value | Used for |
|---|---|---|
| `--fast` | 120 ms | Hover, colour changes |
| `--med` | 220 ms | Panels, view changes, the tick |
| `--slow` | 420 ms | Progress bars, strike-through, proposals appearing |
| `--ease` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Default |
| `--ease-spring` | `cubic-bezier(0.34, 1.4, 0.64, 1)` | Things that pop: check, panels, proposals |

Motion answers an action: checking off, a proposal arriving, a panel opening, a block being dropped. Nothing loops except the small dot that says a proposal is waiting. `prefers-reduced-motion` turns all of it off.

## Components

- **Event block** (`.ev`): tinted, spine left, check top right, resize handle at the bottom edge. States: `done`, `past`, `ghost` (proposed), `leaving-move`, `leaving-delete`, `dragging`, `readonly`.
- **Check** (`.check`): round, takes the event colour.
- **Pill** (`.pill`): `good`, `warn`, `bad`, `muted`. Status always has a word, never colour alone.
- **Meter** (`.meter`): track, a lighter "held" layer and a solid "done" layer.
- **Widget** (`.widget`): card with a draggable header and a menu.
- **Panel** (`.panel`): floating details next to the event, topped with the event colour.
- **Proposal** (`.proposal`): dashed accent border, the same language as the ghost blocks.

## Adding a theme

1. Copy a `[data-palette='…']` block and its dark twin in `tokens.css` and change the values.
2. Add it to `PALETTES` in `src/renderer/src/settings/Settings.tsx`.

Check text contrast for `--ink` on `--surface`, `--accent-ink` on `--accent` and `--hl-ink` on `--hl`.
