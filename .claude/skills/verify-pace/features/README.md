# What there is to verify in Pace

One page per feature: what it does, how a user gets there, how to drive it and what proves it. Each has a journey that can be run as it is.

| Page | Journey | Parts of the self-test |
|---|---|---|
| [Calendar and quick add](calendar.md) | `journeys/calendar.cjs` | `calendar`, `quickadd`, `views` |
| [Notes, to-dos and search](notes.md) | `journeys/notes.cjs` | `notes` |
| [Home screen](home.md) | `journeys/home.cjs` | `home` |
| [Chat and suggestions](plan.md) | `journeys/plan.cjs` | `chat`, `calendar` |
| [Look](look.md) | `journeys/look.cjs` | `shell` |

No page yet: classes (`classes`), Canvas (`canvas`), backup and import (`data`), settings (`shell`).

## Rules for all of them

- Start from a new data folder. Both tools do that for you.
- Go in the way the user does. Use `act` only for something the demo week lacks.
- Show the action, what the document holds after it, and a picture you have looked at.
- When a way in is not tried, say so. Another way in does not prove it.
- When the app changes a label or a class name on purpose, change the page and the journey in the same commit.
