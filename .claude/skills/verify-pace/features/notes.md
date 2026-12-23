# The desk: notes, to-dos and finding them again

The desk lays out what is worth looking at now. One paper at the top takes notes and to-dos; classes, days and topics are read from the line. A note opens on a sheet with its class, its lecture and what goes with it beside it. The field in the header finds a note from half a word, Ctrl+K finds everything.

## Sub-features

- `capture` saves a line on the paper. One that starts with a dash is a to-do.
- `desk` chooses what lies open and how big: what comes back today, what was just written, the last lecture, what is pinned.
- `sheet` opens one note large, with its class, where it came from, when to bring it back, and what goes with it.
- `topic` groups what has the same `#topic`.
- `list` has boxes to tick inside a note, on the desk and on the sheet.
- `come-back` shows a note again on a day.
- `piles` are one per class, plus everything else, and narrow the desk to one.
- `anywhere` opens the same line in a small window while another program is in front.
- `search` looks through notes, to-dos, classes and events.

## How to get to it (user POV)

- Press `5`, or the desk in the rail. The keyboard lands on the paper.
- Press `/` on the desk for the field that finds a note; `Ctrl+K` anywhere for everything.
- Settings, General, "Write from any program". Then `Alt+Shift+N` in any program.
- A class card shows the notes and to-dos of that class, and opens them on the same sheet.

## Driving it with drive.cjs

Preconditions: a fresh build, and the demo week (`--demo`).

```sh
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/notes.cjs --demo
node .claude/skills/verify-pace/check.cjs notes
```

- **Capture.** `key('5')` puts the keyboard in `.new-note .paper-write`. `.new-read` says how the line is understood.
- **Open one.** Click a `.card`, or arrow to it and press Enter. `.sheet` appears over the desk; `Escape` puts it back. `Alt+Up` and `Alt+Down` step to the next.
- **Tick.** The `.check` in a `.tick` row, on the card or on the sheet.
- **Piles.** `.pile` at the foot of the desk. Press it again to see everything.
- **Find.** `.finder input` in the header for notes; `key('k', 'control')` then `.find .quick-option` for everything.
- **Anywhere.** Switch it on in the settings, call `shortcuts['Alt+Shift+N']()`, and drive the small window with `const small = await other()`.
- **Proof.** `doc().notes` and `doc().todos`, then find the same item through the field.

## Gotchas

- No tool here takes real keys or shows the small window. That it gets the keyboard, and gives it back to the program in front, has to be tried by hand.
- Number keys are shortcuts only when no field has the keyboard, and the paper takes the keyboard when the desk opens, so blur it first.
- A class can be guessed from the text. The small x in `.new-read` refuses it.
- A whole sitting on the sheet is one step of undo: the note is written once, when the sheet closes.
- Ticking a line on a card shows no message on purpose, and does not open the note. Undo still works.
- Only whole cards lie open: how many depends on the window. On the whole desk the rest waits in the piles; narrowed to one pile or to what was found, it is lines by month under "Older".

