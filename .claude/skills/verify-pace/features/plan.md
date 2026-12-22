# Chat and suggestions

The assistant, with or without AI, can only suggest. Nothing changes until the user accepts, and one undo takes it all back.

## Sub-features

- `toggle` opens and closes the chat.
- `plan` fills free time with study sessions, without AI.
- `review` accepts, rejects or changes a suggestion.
- `conversations` can be found, renamed and deleted.
- `chatgpt` signs in and answers. This part needs the stand-in.

## How to get to it (user POV)

- Press `Ctrl+I`, or `Ask` at the top.
- Press `Ctrl+Shift+N` for a new conversation.
- `Plan them` in the Lectures to catch up widget makes the same kind of suggestion.

## Driving it with drive.cjs

Preconditions: a fresh build, and the demo week (`--demo`).

```sh
npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/plan.cjs --demo
node .claude/skills/verify-pace/check.cjs chat calendar
```

- **Plan.** `press('.chat-ideas button', 'Plan my week without AI')`. `.proposal` appears above the week.
- **Accept.** `press('.proposal .btn.spark')`.
- **Proof.** `doc().events` is the same before the yes, longer after it, and the same again after one `Ctrl+Z`.

## Gotchas

- Signing in and answers from a model are checked by the `chat` part only. `drive.cjs` would reach the real service.
- `.chat-ideas` has other buttons once ChatGPT is connected.
