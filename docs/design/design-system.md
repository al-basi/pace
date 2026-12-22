# Design system: Summit

The source of truth is `src/renderer/src/styles/tokens.css`. Components in `app.css` use those variables only.

## The idea

One picture fills the window. Everything you work with sits on glass panels above it. The glass is neutral black and grey (or white), so the picture and your classes bring the colour.

- **One sentence on top.** Each screen opens with where you stand, for example "Three left today. Øving 10 is due on Friday." The text is worked out in `src/core/headline.ts`.
- **One colour is yours.** `--spark` marks today, now, and everything the assistant suggests. Nothing else uses it.
- **Class colour carries the information.** A block, a dot and a progress strip in the same colour belong to the same class.
- **Suggestions are dashed.** Something the assistant proposes has a dashed outline until you accept it.
- **The calendar is a grid.** Straight lines, rounded events. The hours stretch to fill the window.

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

## Widgets

A widget is laid out for the box it gets, never for a fixed size. `.widget` is a size container named `tile`, and `home.css` changes the layout at three points:

| Box | What happens |
|---|---|
| One row (under 130 px) | One line: the number and what it is. Lists show their first row |
| Two columns (under 240 px) | Time and date move into the line under the title |
| Anything larger | A large, light number first; the chart or the list takes the rest |

`WIDGET_MIN` in `core/defaults.ts` holds the smallest size at which a widget still says something. A list that goes on below its box fades at the bottom. An empty widget says so in a few words and offers the next step.

## Motion

Widgets slide, grow in and shrink away on `transform` and `opacity` only (`home/grid-motion.ts`). `--slow` is for things that travel, `--med` for things that leave. The animation starts from what is on screen, so a second change in the middle of the first does not jump. A script animation has to check `prefers-reduced-motion` itself.

## Narrow windows

Layout follows the width of the area, not of the window, because the assistant takes room too. See the container queries at the end of `app.css`. Below 1060 px the scene switch goes (it is also in the look panel). Below 780 px the header breaks into two rows. Day columns under 92 px show the title only.

## Rules

- Text needs a contrast of 4.5:1, or 3:1 for the large headline. Check it on Dawn, the brightest scene, and on light glass.
- Everything works from the keyboard, and `prefers-reduced-motion` switches motion off.
- A modifier class must not share its name with a component. `.scrim.top` once picked up the header's rules and moved a dialog to the edge.

## Checking it

`CHRONIQ_SHOTS=some/folder npm run screenshots` saves every screen in every look.
