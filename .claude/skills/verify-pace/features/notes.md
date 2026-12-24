# The desk: notes, to-dos and finding them again

The desk is everything you wrote down, day by day. One paper at the top takes notes and to-dos; classes, days, topics and pages are read from the line. A note opens on a sheet with its class, its lecture and what goes with it beside it. A note whose first line is a heading is a page: a plan with steps, and pages, classes and topics have a column of their own on the right. The field in the header finds a note from half a word, Ctrl+K finds everything.

## Sub-features

- `capture` saves a line on the paper. One that starts with a dash is a to-do.
- `desk` lists every note under its day, and after two weeks under its month. Lifted out on top: what was just written,
  what comes back today, the last lecture of a class in one now, and what is pinned. The rule is `listByDay` in `src/core/desk.ts`.
- `sheet` opens one note large, with its class, where it came from, when to bring it back, and what goes with it.
- `topic` groups what has the same `#topic`.
- `list` has boxes to tick inside a note, on the desk and on the sheet.
- `markdown` shows what is written as what it means, while it is written: `# ` to `### ` headings, `**bold**`, `*italic*`,
  `_italic_`, `~~struck~~`, `` `code` ``, `[words](address)`, `> ` quotes, `1. ` numbered lists, `---` a line across, and
  Tab to step a list in. The text itself stays plain markdown, character for character.
- `pages` are notes whose first line is a heading. A to-do with `pageId` is one of the page's steps and a note
  with `pageId` was written about it; both are optional and nothing else about a page is stored. The sheet of a page
  holds its steps, what is written about it, and the button that puts the `# ` there or takes it away.
- `page-links` point one note at another by name. `[[Name]]` in the text is the page of that name: `[[` offers the
  pages under the caret, the brackets fold away like the other marks, and a press opens the page. Nothing is stored
  but the characters.
  The hard cases are in `journeys/page-links-kept.cjs`: names with brackets or marks, a title finished with Enter.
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
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/paper.cjs --demo
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/pages.cjs --demo
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/page-links.cjs --demo
node .claude/skills/verify-pace/check.cjs notes
```

- **Capture.** `key('5')` puts the keyboard in `.new-note .paper-write`. `.new-read` says how the line is understood.
- **Open one.** Click a `.card`, or arrow to it and press Enter. `.sheet` appears over the desk; `Escape` puts it back. `Alt+Up` and `Alt+Down` step to the next.
- **Tick.** The `.check` in a `.tick` row, on the card or on the sheet.
- **To-dos and notes together.** `journeys/todos-and-notes.cjs`: a to-do is tied to a page or note from its own row (`.note-pick`), while it is typed (`.new-page`), and beside the open note (`.beside-steps`), where one that exists is offered (`.beside-same`).
- **Crowded lines.** `journeys/desk-crowded.cjs --size=900x620`: the words keep their room and the tools cover only the time.
- **Piles.** `.pile` in the right column (`.desk-side`), or at the foot of the desk where the window is too narrow for one. Press it again to see everything.
- **Find.** `.finder input` in the header for notes; `key('k', 'control')` then `.find .quick-option` for everything.
- **Anywhere.** `journeys/quick-note.cjs` also checks that the window's own layout holds. Switch it on in the settings, call `shortcuts['Alt+Shift+N']()`, and drive the small window with `const small = await other()`.
- **Pages.** `.pages .page-row` in the right column, or `.page-chip` where the window is too narrow for one;
  `.page-head i` says "2 of 8" and `.page-next em` the step that comes next. On the sheet, `.beside-steps` holds the
  steps and `.sheet-about` what is written about it. `.sheet-acts [aria-label="Make it a page"]` is the toggle, and
  `.beside-tie` on an ordinary note chooses the page it belongs to. In the to-do list `.row-page` names the step's page.
- **Page links.** `[[` under the caret opens `[role="listbox"]` with a `[role="option"]` per page, the chosen one
  `aria-selected`; the arrows walk it, Enter and Tab take one, Esc sends it away and leaves what was typed. The last
  row makes a page of the name that was typed. In the words a link is `span.pl-page[data-page]`, with `pl-gone` where
  no page has that name yet; its brackets are `span.pl-mark`, folded away unless the caret stands in them. A press
  opens the page, Alt+Enter opens the one the caret stands in, and a press on a `pl-gone` one makes the page first.
- **Proof.** `doc().notes` and `doc().todos`, then find the same item through the field.
- **Markdown.** Type the mark and its space with char events, then read `.paper-write` back: a line wears `pl-head pl-h2`,
  `pl-quote`, `pl-number` (with `data-n`, the number it is drawn with), `pl-rule`, `pl-list`, `pl-tick`, and `pl-in1` to
  `pl-in4` for how far it stands in. The marks inside a line are `span.pl-mark` under `strong.pl-bold`, `em.pl-italic`,
  `s.pl-strike`, `code.pl-code` or `span.pl-link`; a mark is `display: none` unless the caret stands in that piece, where
  it also wears `pl-seen`. A note that is only read uses `nl-head nl-h1`, `nl-quote`, `nl-number`, `nl-rule` and `li`.
  Always check `doc().notes` as well: what is drawn may never change what is stored.

## Gotchas

- No tool here takes real keys or shows the small window. That it gets the keyboard, and gives it back to the program in front, has to be tried by hand.
- Number keys are shortcuts only when no field has the keyboard, and the paper takes the keyboard when the desk opens, so blur it first.
- A class can be guessed from the text. The small x in `.new-read` refuses it.
- A whole sitting on the sheet is one step of undo: the note is written once, when the sheet closes.
- Ticking a line on a card shows no message on purpose, and does not open the note. Undo still works.
- A mark takes shape only once it is closed and only at the place it belongs: `#topic` is a topic, `>word` is an arrow,
  `snake_case` is one word, `2 * 3` is arithmetic, and `1995. I was born` keeps its full stop.
- The numbers beside a list are counted for the run the line stands in, not taken from the text, so `1. 1. 1.` is drawn
  1, 2, 3 and a line stepped in with Tab starts at 1. The text keeps the numbers that were typed.
- The marks fold away when the caret leaves the piece, so the words after them move by the width of the marks. Stepping
  over a folded mark with an arrow key lands against the words: the caret never stands inside a mark it cannot see.
- Ctrl+B and Ctrl+I are bold and italic while the caret is in a note with words in it, and the side bar and the chat
  everywhere else, the empty paper included.
  Tab steps a list in and out; on any other line it moves the keyboard on, as it must.
- A heading that is the first line of a note is the title of the note on its card and in Ctrl+K, with the hashes gone.
- A page is a note like any other: it is deleted, pinned, brought back and found the same way. Deleting one leaves its
  steps and the notes written about it alone, and undo brings the ties back with the note.
- A page is not also one of the cards, nor in the list. A note written about a page wears its name as `button.card-chip`. While something is being looked for it is, because
  there it is an answer, and it is ranked above an ordinary note that says the same words.
- A step with a day stands in the to-do list like any to-do. Of the ones with no day only the **first open** step of
  each page is there; ticking it brings the next. The rest are seen on the page.
- A link is the name and nothing else: `[[Money]]` opens, of the pages called Money, the one made first, so a page
  made later never takes an older one's links. A note that links a page is written about it however short the name
  is, and so is a page that links a page, because a link was meant where a word in passing was not.
- Renaming a page rewrites `[[the old name]]` in the other notes, but only once the name is finished: the caret has
  left that line, or the sheet has. It goes with the writing, so one press of undo brings the name and the links
  back together. Nothing is rewritten while a second page is called the old name, or when the heading is taken off.
- The paper guesses a page as it guesses a class: only when the line says the whole name, or `#name` of it, and always
  as a chip with a cross. A name already written as a link raises no chip: the link is the tie. The one-line
  "Add a to-do" field guesses nothing, because it has no room for the cross.
- The list draws a hundred rows at a time, with `.desk-more` under them. In a wide window only `.desk-list` scrolls and
  the paper stands still; in a narrow one `.desk-main` scrolls with the paper in it.
- A to-do can wait for an event (`Todo.waits`): "Bring the goggles to the lab" stands on the day of the next lab, lies in
  that event, in Today and in its reminder, and moves to the one after when it is not ticked. A day set by hand wins.
  Nothing is guessed for a note, for a line with a day in it, or from one word in the middle of a line ("Lab report 4").
  Two or three classes that fit become a choice under the line; left alone, the to-do is kept without one.
  Journey: `journeys/moments.cjs`.
