---
name: verify-pace
description: Drives Pace, the Electron study calendar in this repo, off-screen with real mouse and keyboard input, and proves that a feature works. Use after changing anything a user can see or do, before saying that it works, and when looking for bugs.
---

# Verify Pace

Pace is a desktop app: `src/main` owns the document, `src/renderer` draws it, `src/core` holds the rules. Two tools here drive the built app.

- `check.cjs` builds, then runs the type check, the unit tests and the self-test, side by side. Run it after every change.
- `drive.cjs` runs a short script of your own against the app. Use it for what the self-test does not cover, and for pictures.

Both start their own copy of the app, off-screen, on a new folder with made-up data. Several can run at once. They never open the user's data, and the user's own Pace can stay open.

## Launch

```sh
npm ci                                                 # once
node .claude/skills/verify-pace/check.cjs              # everything, two to three minutes
node .claude/skills/verify-pace/check.cjs home notes   # some parts, under a minute
```

The parts are `calendar`, `views`, `quickadd`, `data`, `chat`, `home`, `shell`, `classes`, `canvas` and `notes`. It is done at the line `ALL PASSED` or `SOMETHING FAILED`, and the exit code says the same.

For a script of your own, build first. Both tools use `out/`, and a build that fails leaves the old one there.

```sh
npx electron-vite build
npx electron .claude/skills/verify-pace/drive.cjs path/to/my-check.cjs --demo
```

`--demo` fills in a made-up week: four classes, events, to-dos, notes and habits. Without it you get the first start of a new user. `--size=900x620` sets the window, `--now=2027-03-28T01:30` sets the clock.

## Doctor

```sh
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/doctor.cjs --demo
```

It must end in `PASSED  doctor`. If it does not, build again and read the first `CRASH` or `PAGE ERRORS` line before you suspect the feature.

## Drive

A script exports one function. This is all of `doctor.cjs`:

```js
module.exports = async ({ doc, has, press, check, shot }) => {
  check('the demo week is there', (await doc()).subjects.length === 4)
  await press('.rail button', 'Notes')
  check('the notes page opens', await has('.notes'))
  await shot('notes')
}
```

| Call | Does |
|---|---|
| `press(selector, text?)` | Clicks the first visible match, by its text or `aria-label` |
| `click(x, y)`, `drag(x0, y0, x1, y1)`, `rect(selector, text?)` | Mouse, and where something is |
| `key('Z', 'control')`, `type('text')` | Keyboard. `type` goes to the field in focus |
| `has(selector, text?)`, `js(code)` | What is on screen |
| `doc()` | The document as it is saved |
| `act(action)` | Sends an action from `src/core/reducer.ts`. For setting the scene only |
| `check(what, pass, detail?)` | One line of the result |
| `shot(name)` | A picture in the evidence folder |
| `files.open`, `files.save`, `opened` | The answer to the next file dialog, and what would have opened outside the app |
| `shortcuts[keys]()`, `other()` | Presses a shortcut that works in every program, and the same calls for the window it opened |
| `wait(ms)`, `win`, `data`, `evidence` | Time, the window and the two folders |

Prefer `aria-label`, `data-key` and `data-day` over position. The keys of items are `l:<event id>`, `t:<to-do id>`, `d:<hand-in id>` and `x:<class id>` for an exam.

## Evidence

Pictures go to `<temp>/pace-verify/evidence/<script name>/`, and logs of `check.cjs` to `<temp>/pace-verify/logs-*/`. The last line of each run prints the folder.

A proof has three things:

1. The action a user would take, with `press`, `drag`, `key` or `type`. An `act` proves only the reducer, and the unit tests do that already.
2. What the document holds after it, from `doc()`.
3. A picture, and you have looked at it. The scripts do not see a title squeezed to a word per line, or an emoji where a tick should be.

Look at both themes, at 1480x920 and 900x620. Try undo (`Ctrl+Z`) on everything that changes the document.

OpenAI and Canvas are stand-ins under `--selftest` only. `drive.cjs` runs the real code without a login, so do not press `Continue with ChatGPT` or connect Canvas in it.

## Cleanup

Nothing to do. Each run ends its own app and deletes its data folder, and leaves the evidence. If a run was cut off, stop the process by the id you started. Never stop Electron by name: the user's own Pace may be open.

## What there is to verify

Read [features/README.md](features/README.md), then the page of the feature.
