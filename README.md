<img src="docs/design/logo/icon.svg" width="72" alt="">

# Pace

A desktop calendar built for students. Bring in your timetable, tick off lectures as you review them, arrange your own home screen, and let the assistant plan the week on your ChatGPT plan. It suggests, and you decide.

<a href="https://github.com/al-basi/pace/releases/latest/download/Pace-Setup.exe"><img src="docs/download.svg" width="264" height="52" alt="Download for Windows"></a>

Free and open source. It updates itself. [What is new](https://github.com/al-basi/pace/releases/latest)

![Home](docs/screenshots/home.jpg)

- **Your calendars in one place.** Subscribe to your school's timetable, Google Calendar or any iCal link (read-only, kept up to date), and keep your own calendars next to them.
- **To-dos and hand-ins become time.** Drag one onto an hour in the week, and that time is set aside for it. Drag it to another day, or let the planner find the time.
- **Everything you wrote down, day by day.** Press `5` and write. Pace reads the class, the day and the topic out of the line, and asks before it guesses wrong. What comes back today, what you pinned and the last lecture of the class you are in stand on top, and the rest lies under the day you wrote it. Your pages, classes and topics are beside it, and one press narrows the list. Open a note and it grows into a sheet with its class, its lecture, when to bring it back and the notes that go with it. `/` finds a note from half a word, misspelled.
- **A note can grow into a plan.** Start a note with `# ` and it becomes a page: a name, steps with their days, and everything you have written about it under its text. The plans that are running stand beside the list with how far each has come and the one step that comes next, and of the steps with no day only the next is ever in the to-do list.
- **Lecture progress.** Classes are found from course codes. Lectures are told apart from exercises, labs and seminars, and you see held, reviewed and remaining per class.
- **Classes you recognise at a glance.** Give each one a symbol, an emoji or your own logo. A column shows its week, what it needs now, what to catch up on and what to hand in, and you drag them into the order you like.
- **Canvas.** Hand-ins, announcements and grades from your school's Canvas, matched to your classes and ticked when you hand in. [How it works](docs/canvas.md).
- **An assistant that asks first.** Sign in with ChatGPT and use the plan you already pay for, with your account's models and intensity levels. Claude Code, Claude Desktop and other MCP clients work too. Proposals appear as dashed blocks you can drag, accept one by one, or reject. Accepting is one undo step. A new day starts a new conversation, and the old ones stay searchable.
- **A planner that works without AI.** "Plan them" fits your unreviewed lectures into free time under your own rules.
- **Widgets.** Today, now, to do, habits, free time, links, notes, a small day, week or month, hand-ins, lecture progress, catch-up list, exam status, countdown, focus timer, week review, hours and study time, heatmap, streak. Press `E` to drag them in, move and resize them.
- **Your look.** Thirteen backgrounds, from painted countryside to pixel art, or your own pictures. Four kinds of light, any colour, light or dark, and sliders for blur, glass and corners.
- **Yours.** Everything is stored on your computer. No account, no cloud, no telemetry. MIT licensed.

| | |
|---|---|
| ![Week with a suggestion](docs/screenshots/chat-proposal.jpg) | ![Month](docs/screenshots/month.jpg) |
| ![Notes and to-dos](docs/screenshots/notes.jpg) | ![Week](docs/screenshots/week.jpg) |
| ![Classes](docs/screenshots/classes.jpg) | ![Changing the look](docs/screenshots/look.jpg) |
| ![Dusk](docs/screenshots/home-dusk.jpg) | ![Light](docs/screenshots/home-light.jpg) |

## Download

1. [Download Pace-Setup.exe](https://github.com/al-basi/pace/releases/latest/download/Pace-Setup.exe). The link always gives the newest version.
2. Open the file. Windows may say that it does not know the app, because the installer is not signed yet. Choose "More info", then "Run anyway".
3. Pace starts by itself. It is installed for your user only, so you do not need administrator rights.

You need 64-bit Windows 10 or 11. Older versions are under [Releases](https://github.com/al-basi/pace/releases).

Pace looks for a new version when it starts and every six hours, downloads it, and shows "Restart to update". You can switch that off under Settings, General. macOS and Linux have no download yet, but Pace runs there from the source code.

## Run from the source code

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/al-basi/pace.git
cd pace
npm install
npm run dev        # start the app with live reload
```

Other commands:

| Command | What it does |
|---|---|
| `npm run build` then `npm start` | Build and run the production version |
| `npm test` | Unit tests for the domain logic |
| `npm run selftest` | Drives the real UI off-screen (drag, check-off, proposals, undo, the ChatGPT flow and Canvas against stand-ins) and checks the result |
| `node .claude/skills/verify-pace/check.cjs` | Builds and runs every check side by side, in two to three minutes. The folder also explains how to drive the app from a script |
| `npm run screenshots` | Regenerates `docs/screenshots` from demo data (`PACE_SHOTS=folder` for every screen) |
| `npm run typecheck` | TypeScript check |
| `npm run dist` | Build a Windows installer (`dist/Pace-Setup.exe`) with electron-builder |

To look around without your own data, choose "Try the demo week" on first start, or run `npx electron . --demo` with an empty data folder (`PACE_DATA_DIR=some/folder`).

## First steps

1. **Add your timetable.** Open Settings, Calendars, "Add a calendar", and "My school". Choose your school and Pace fetches the timetable of your classes, then asks which groups are yours. New classes and new terms come by themselves. So far this works for eleven Norwegian schools on TP.
   - Any other school: choose "By link". Look for export, subscribe or iCal in its timetable and copy the link. With TimeEdit, the address of the page is enough.
   - Google Calendar: Settings, pick the calendar, copy "Secret address in iCal format".
2. **Accept the suggested classes.** Pace finds course codes such as `MATH2100` and offers to create classes. Rename them and pick colours.
3. **Tick off lectures** when you have gone through them. "Done" always means *you* ticked it; nothing is marked automatically unless you turn on "Count attended lectures as done automatically" for a class.
4. **Connect Canvas** if your school has it. Press `4` and follow the steps. "Add all" under Courses makes the classes you do not have yet.
5. **Plan.** Press "Catch up" on a class, or press `Ctrl+I` and ask.

Keyboard: `1` `2` `3` `4` `5` home, calendar, classes, Canvas, desk, `/` find a note, `N` add event, `T` today, arrows previous/next, `D` `W` `M` `A` views, `Ctrl+I` open and close the assistant (`Esc` also closes it), `Ctrl+Shift+N` new conversation, `Ctrl+B` side bar in the calendar, `E` arrange home, `Ctrl+Z` undo, `?` all shortcuts.

To write a note or a to-do while another program is in front, switch on "Write from any program" under Settings, General. `Alt+Shift+N` then opens one line: `Enter` saves it, `Esc` closes it and keeps the words.

## Connecting an assistant

Pace has no AI model of its own. Every way in uses the same ten tools.

**ChatGPT.** Press `Ctrl+I`, then "Continue with ChatGPT", and sign in on OpenAI's page. OpenAI offers this to Plus and Pro. The sign-in stays on your computer and is never part of a backup.

**Claude Code or Codex.** If [Claude Code](https://claude.com/claude-code) (`claude`) or [Codex](https://github.com/openai/codex) (`codex`) is installed and signed in, you can choose it in the model menu. Each message starts the CLI non-interactively with the planning instruction and only the calendar tools.

**MCP.** Settings, Connect shows ready-made configuration for Claude Desktop (with a button that writes it for you), Claude Code and Codex. Keep Pace open while you chat; if it is closed, the connection starts it.

What works and what does not, how the CLIs are locked down, and the test that proves it: [docs/ai-integration.md](docs/ai-integration.md).

## Your data

Your calendar lives in the app's data folder (Settings, Data and templates, "Show data folder"):

- Windows: `%APPDATA%\Pace\data`
- macOS: `~/Library/Application Support/Pace/data`
- Linux: `~/.config/Pace/data`

Saving is automatic and atomic. The previous save is kept as `pace.json.bak`, a snapshot is taken once a day (ten are kept) and before every restore. A file that cannot be read is moved aside, never overwritten, and the newest readable backup is loaded instead. "Export backup" writes everything to one JSON file; "Restore from backup" validates the file completely before it replaces anything.

The only network traffic is fetching the calendars you subscribe to (your school's timetable is asked for by class code, with nothing about you, and the names come from its list of all classes), reading your school's Canvas if you connect it, asking GitHub for a newer version (this can be switched off), and what the assistant sends to OpenAI or your AI tool sends to its provider. Your ChatGPT sign-in, Canvas login and background pictures are kept one folder up, outside `data`, and are not in backups.

## How the code is organised

```
src/core/      Domain logic. Pure TypeScript, no Electron, no React. Tested in tests/.
  time.ts        time zones and day arithmetic (Intl based, DST safe)
  ical.ts        iCalendar reader and writer
  recur.ts       RRULE expansion
  feed.ts        feed events to occurrences (EXDATE, RECURRENCE-ID overrides)
  subjects.ts    subject rules, lecture/exercise/lab classification, backlog
  freetime.ts    free time under the planning rules
  planner.ts     the built-in planner
  proposals.ts   validating and applying proposed changes
  tools.ts       the assistant's tools (the only API an AI gets)
  grid.ts        where widgets land on the home screen
  reducer.ts     every change to the document, as pure actions
  canvas.ts      what Canvas answers, and hand-ins into classes
  backup.ts      reading damaged or old data safely
src/main/      Electron main process: storage, feed fetching, tool server, chat providers
  chatgpt/       signing in with ChatGPT and talking to it
  canvas/        the connection to the school's Canvas
src/bridge/    The MCP server (stdio) that forwards to the running app
src/preload/   The narrow API the window is allowed to use
src/renderer/  React UI. styles/tokens.css holds every design token
resources/     planning-instruction.md, the default system prompt
docs/          design system, AI integration notes, Canvas, screenshots
```

Some choices worth knowing about:

- **Electron + React + TypeScript**, because the MCP bridge and starting `claude`/`codex` are plain Node work. The main process owns the data; the window sends actions and receives the new document.
- **JSON files instead of SQLite.** The data is small, a JSON file is easy to back up and inspect, and there is no native module to rebuild per platform.
- **No calendar or date library.** Time zones use `Intl`, and the iCal and RRULE code is in `src/core` with tests, including daylight-saving changes.
- **Overlays.** What you add to a read-only event (done, note, subject) is stored separately, keyed by the event's `UID` plus `RECURRENCE-ID`, so it survives every refresh.
- **Text is translatable.** UI strings go through `t()` in `src/renderer/src/i18n.ts`; add a dictionary there to add a language. Only English ships.
- **Two-way Google sync** is not included. A sync provider would sit next to `src/main/feeds.ts` and write into a calendar the same way the reducer does.

- **Motion follows the document.** The home grid animates by comparing where widgets were with where they are (`home/grid-motion.ts`), so undo and reset move like a drag does.

## Making a release

1. Raise the version: `npm version minor` (or `patch`). This commits it and makes the tag.
2. `git push --follow-tags`. GitHub tests the code, builds the installer and puts it in a draft release (`.github/workflows/release.yml`).
3. Read the draft under Releases, write what is new, and publish it. Everyone who has Pace gets it from then on, and the download link gives it to everyone else.

The installer is called `Pace-Setup.exe` in every release. The download link depends on that name.
Updates are read without a login, so they work only while the repository is public.

## Contributing

Issues and pull requests are welcome. Please keep domain logic in `src/core` with a test next to it in `tests/`, run `npm test`, `npm run typecheck` and `npm run selftest` before you open a pull request, and use the tokens in `styles/tokens.css` rather than new colour or spacing values (see [docs/design/design-system.md](docs/design/design-system.md)).

## License

[MIT](LICENSE). The backgrounds were made with an image generator.
