# Design system: Summit

The source of truth is `src/renderer/src/styles/tokens.css`. Components in `app.css` use those variables only.

## The idea

One picture fills the window. Everything you work with sits on glass panels above it. The glass is neutral black and grey (or white), so the picture and your classes bring the colour.

- **One sentence on top.** Each screen opens with where you stand, for example "Three left today. Øving 10 is due on Friday." The text is worked out in `src/core/headline.ts`.
- **One colour is yours.** `--spark` marks today, now, and everything the assistant suggests. Nothing else uses it.
- **Class colour carries the information.** A block, a dot and a progress strip in the same colour belong to the same class.
- **A class has a mark.** Its symbol, emoji, picture or letters on its colour (`ClassMark`). Tight places use `plain`, which is the symbol alone.
- **Suggestions are dashed.** Something the assistant proposes has a dashed outline until you accept it.
- **The calendar is a grid.** Straight lines, rounded events. The hours stretch to fill the window.
- **A bar takes days, a block takes hours.** All-day events and events of a day or more are one bar across their days. An exam is filled and outlined, a hand-in is an outline with a circle, and both sit on top of their day in every view.

## What the user can change

The swatch button in the left strip opens the look panel. The choices are saved in `Settings.look`, and `App.tsx` turns them into variables.

| Choice | Variable | Values |
|---|---|---|
| Scene | `.scene-*` on the backdrop | As it is, Dusk, Blue hour, Night, Plain |
| Picture | `--picture` | One from `src/core/pictures.ts`, or your own (stored as `background.jpg` in the app folder) |
| Colour | `--spark`, `--spark-ink` | Any; the ink is chosen for contrast |
| Blur, Solid, Corners | `--blur`, `--tint`, `--r` | Sliders |
| Theme | `data-theme` | Dark, light, system |

Light glass is never thinner than 72 percent, because dark text on a dark picture stops being readable below that.

## Event colours

Set `--c` on the element. The block background mixes `--c` into `--surface` by `--event-mix`, and the text mixes it into `--ink` by `--event-ink-mix`. Any colour a user picks stays readable in both themes. The top of a class uses the same mix.

Thin things on glass (progress, the week of a class) use `--c-seen`, the class colour with its lightness moved far enough from the glass to show when the colour is almost black or white.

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

The rail and the header never move. Below the header sit the side bar, the screen and the assistant, and the screen gets what is left. Its layout follows its own width (`stage`), the header follows the width of everything beside the rail (`deck`). See `responsive.css`.

With the assistant open in a window narrower than about 1260 px, the side bar lies over the screen and closes when the screen is used. When more events overlap than a day has room for, the first ones keep a readable width and a strip counts the rest.

## Rules

- Text needs a contrast of 4.5:1, or 3:1 for the large headline. Check it on Dawn, the brightest scene, and on light glass.
- Everything works from the keyboard, and `prefers-reduced-motion` switches motion off.
- Glass moves, it does not fade. An `opacity` below 1 on something around a glass panel switches its blur off until the animation ends.
- A modifier class must not share its name with a component. `.scrim.top` once picked up the header's rules and moved a dialog to the edge.

## Checking it

`CHRONIQ_SHOTS=some/folder npm run screenshots` saves every screen in every look.
