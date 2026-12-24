# Calendar and quick add

Events on a week, a day, a month or a list. They are typed in plain words or drawn with the mouse, and moved by dragging.

## Sub-features

- `quick-add` turns "Math exercise fri 14-16" into an event, and says how it understood it.
- `draw` makes an event by dragging over empty space.
- `move` and `resize` drag a block, or its bottom edge.
- `tick` marks an event as done. For a subscribed calendar this is stored beside the event.
- `to-do-day` drags a to-do to another day.
- `set-aside` drags a to-do or a hand-in onto an hour, which sets that time aside. Doing it again with a to-do moves that time.
- `views` are month, week, day and list.

## How to get to it (user POV)

- Press `2`, or the calendar in the rail on the left.
- Press `N` anywhere, or the `+` at the top, for quick add.
- Press `M`, `W`, `D` or `A` for the view, `T` for today, and the arrows to move.

## Driving it with drive.cjs

Preconditions: a fresh build, and the demo week (`--demo`).

```sh
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/calendar.cjs --demo
node .claude/skills/verify-pace/check.cjs calendar quickadd views
```

- **Quick add.** `key('n')`, `type(...)`, then read `.quick-when` before `key('Enter')`.
- **Move.** Take `rect('[data-key="l:<event id>"]')` and drag from 12 px below its top. The height of one hour is that of `.tg-hours div`.
- **Resize.** Drag from 3 px above the bottom edge.
- **Proof.** `start` and `end` in `doc().events`, and a picture with the block in its new place.

## Gotchas

- A view (`SavedView`) keeps what it leaves out by name: `hideClasses`, and `hideLectures` by the hour of the week. New
  classes and lectures show. `core/views.ts` is the one place that says what a view shows. Journey: `view-lectures.cjs`.
- A school's timetable (`Calendar.school`) has no link. `timetableLinks` works out what to ask from the classes and the
  date, `activitiesOf` which groups show. The driver and the self-test ask a stand-in (`fake-timetable.ts`), never a school.
  The schools refuse a term that is over or not out yet (400 or 403), so `fetchSchool` keeps what the last copy had of it.
- Events from a subscribed calendar have the class `readonly` and cannot be dragged. That is right, not a bug.
- A drag snaps to steps of time. Move whole or half hours.
- Escape closes the details of an event before a shortcut works again.
- A message at the bottom can cover the lowest hours for some seconds.
