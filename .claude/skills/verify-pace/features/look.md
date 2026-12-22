# Look

The picture behind the app, light or dark, and how strong the glass is.

## Sub-features

- `picture` chooses one of the pictures that come with the app.
- `own-picture` uses a file of the user.
- `theme` is light, dark or as the computer.

## How to get to it (user POV)

- The palette near the bottom of the rail, `Change the look`.
- The same choices are in Settings, `Ctrl+,`.

## Driving it with drive.cjs

Preconditions: a fresh build, and the demo week (`--demo`).

```sh
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/look.cjs --demo
node .claude/skills/verify-pace/check.cjs shell
```

- **Choose.** `press('.rail button', 'Change the look')`, then a button in `.look-pictures`.
- **Own picture.** Set `files.open` to a path first. No file dialog opens.
- **Proof.** `doc().settings`, and a picture of the app with the panel closed. Text must be readable on the lightest part.

## Gotchas

- The list of pictures scrolls. Use `rect`, which brings the button into view first.
- Judge a picture with the app in front of it. One that is fine alone can be too busy behind the week.
