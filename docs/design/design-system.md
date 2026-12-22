# Design system: Summit

The source of truth is `src/renderer/src/styles/tokens.css`. Components in `app.css` use those variables only.

## The idea

One picture fills the window. Everything you work with sits on glass panels above it. The glass is neutral black and grey (or white), so the picture and your classes bring the colour.

- **One sentence on top.** Each screen opens with where you stand, for example "Three left today. Øving 10 is due on Friday." The text is worked out in `src/core/headline.ts`.
- **One colour is yours.** `--spark` marks today, now, and everything the assistant suggests. Nothing else uses it.
- **Class colour carries the information.** A block, a dot and a progress strip in the same colour belong to the same class.
- **Suggestions are dashed.** Something the assistant proposes has a dashed outline until you accept it.
- **The calendar is a grid.** Straight lines, rounded events. The hours stretch to fill the window.
- **A bar takes days, a block takes hours.** All-day events and events of a day or more are one bar across their days. An exam is filled and outlined, a hand-in is an outline with a circle, and both sit on top of their day in every view.

## What the user can change

The swatch button in the left strip opens the look panel. The choices are saved in `Settings.look`, and `App.tsx` turns them into variables.

| Choice | Variable | Values |
|---|---|---|
| Scene | `.scene-*` on the backdrop | Dawn, Dusk, Blue hour, Night, Plain |
| Picture | `--picture` | Built in, or your own (stored as `background.jpg` in the app folder) |
| Colour | `--spark`, `--spark-ink` | Any; the ink is chosen for contrast |
| Blur, Solid, Corners | `--blur`, `--tint`, `--r` | Sliders |
| Theme | `data-theme` | Dark, light, system |

Light glass is never thinner than 72 percent, because dark text on a dark picture stops being readable below that.

## Event colours

Set `--c` on the element. The block background mixes `--c` into `--surface` by `--event-mix`, and the text mixes it into `--ink` by `--event-ink-mix`. Any colour a user picks stays readable in both themes.

## Type and space

Inter (variable), bundled with the app. Sizes run from `--text-xs` (12 px) to `--text-3xl` (34 px). Labels use sentence case. Space follows a 4 px base, `--s1` to `--s8`, with `--gap` between panels.

## Narrow windows

Layout follows the width of the area, not of the window, because the assistant takes room too. See the container queries at the end of `app.css`. Below 1060 px the scene switch goes (it is also in the look panel). Below 780 px the header breaks into two rows. Blocks under 88 px show the title only. When more events overlap than a day has room for, the first ones keep a readable width and a strip counts the rest.

## Rules

- Text needs a contrast of 4.5:1, or 3:1 for the large headline. Check it on Dawn, the brightest scene, and on light glass.
- Everything works from the keyboard, and `prefers-reduced-motion` switches motion off.
- A modifier class must not share its name with a component. `.scrim.top` once picked up the header's rules and moved a dialog to the edge.

## Checking it

`CHRONIQ_SHOTS=some/folder npm run screenshots` saves every screen in every look.
