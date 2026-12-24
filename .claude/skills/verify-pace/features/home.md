# Home screen

Widgets the user arranges: today, hand-ins, study time, focus timer, habits and more.

## Sub-features

- `arrange` moves, resizes and removes widgets.
- `add` takes one from the tray.
- `presets` lays out the whole screen.
- `missed` finds new times for study sessions that did not happen.
- `review` closes the week: what got done, what is left over, what is coming. From Friday noon to Sunday it is about this week, otherwise the last one.

## How to get to it (user POV)

- Press `1`, or the house in the rail.
- Press `E`, or `Arrange` at the top. `Done` or Escape ends it.

## Driving it with drive.cjs

Preconditions: a fresh build, and the demo week (`--demo`).

```sh
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/home.cjs --demo
node .claude/skills/verify-pace/check.cjs home
```

- **Arrange.** `key('e')` opens `.tray`. Focus a `[data-widget]`: arrows move it, Shift with arrows changes its size, Delete takes it away.
- **One widget.** Its box is `.widget-<type>`, such as `.widget-habits`.
- **To-dos with a date.** `journeys/todo-widgets.cjs`: they stand in Today, This week, Day and the dots of the month, and the headline counts them.
- **To-dos with time set aside.** `journeys/todo-time.cjs`: one event, at the time the to-do says, and each once in every calendar view.
- **Proof.** The number and order of `[data-widget]`, and a picture. Look for text cut off at the smallest size.

## Gotchas

- The demo week has no missed study session. `missed` needs one, set with `act`. The self-test does this.
- A widget in the middle of an animation is not yet where `rect` says. Wait half a second.
- After Delete the keyboard stays in the tray. Blur before `Ctrl+Z`.
