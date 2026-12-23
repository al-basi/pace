# Notes, to-dos and search

One field takes notes and to-dos. Classes, days and topics are read from the line. Search finds all of it again.

## Sub-features

- `capture` saves a line. One that starts with a dash is a to-do.
- `topic` groups what has the same `#topic`.
- `list` has boxes to tick inside a note.
- `come-back` shows a note again on a day.
- `anywhere` opens the same line in a small window while another program is in front.
- `search` looks through notes, to-dos, classes and events.

## How to get to it (user POV)

- Press `5`, or the notes in the rail.
- Press `Ctrl+K` anywhere for search.
- Settings, General, "Write from any program". Then `Alt+Shift+N` in any program.
- A class card shows the notes and to-dos of that class.

## Driving it with drive.cjs

Preconditions: a fresh build, and the demo week (`--demo`).

```sh
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/notes.cjs --demo
node .claude/skills/verify-pace/check.cjs notes
```

- **Capture.** `key('5')` puts the keyboard in `.capture textarea`. `.capture-read` says how the line is understood.
- **Tick.** The `.check` in the row.
- **Search.** `key('k', 'control')`, `type(...)`, then `.find .quick-option`.
- **Anywhere.** Switch it on in the settings, call `shortcuts['Alt+Shift+N']()`, and drive the small window with `const small = await other()`.
- **Proof.** `doc().notes` and `doc().todos`, then find the same item through search.

## Gotchas

- No tool here takes real keys or shows the small window. That it gets the keyboard, and gives it back to the program in front, has to be tried by hand.
- Number keys are shortcuts only when no field has the keyboard.
- A class can be guessed from the text. The small x in `.capture-read` refuses it.
- Ticking a line in a note shows no message on purpose. Undo still works.
