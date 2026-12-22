# AI integration

Pace has no model of its own. It uses a subscription you already have. An assistant reaches the calendar through one small set of tools, and none of those tools can save anything.

## The tools

Defined in `src/core/tools.ts` and used by both entrances.

| Tool | What it does |
|---|---|
| `list_calendars` | Calendars, and which are editable |
| `list_events` | Events in a time range |
| `list_subjects` | Subjects with exam, deadlines and lecture counts |
| `get_lecture_backlog` | Held but unreviewed lectures per subject |
| `get_planning_rules` | The planning rules, current time and time zone |
| `find_free_time` | Free slots after applying the rules |
| `get_canvas` | Announcements and grades from the school's Canvas, marked as written by others. Only when the switch on the Canvas screen is on |
| `get_notes` | Open to-dos and notes, all or for one class or search |
| `propose_changes` | Files a proposal for the user to review: events, calendars, to-dos and notes |
| `ask_user` | Shows a question in the chat (built-in chat only) |

There is no write tool. `propose_changes` validates the request (subscribed calendars are refused, times must make sense) and stores a proposal. Events only change when you accept in the app, and accepting is a single undo step. If you switch off "Ask before changing" in the chat, Pace accepts the chat's proposals for you at once. That is still one undo step, and it never applies to MCP clients. `tests/domain.test.ts` checks that the tool list is exactly this and that proposing leaves the document untouched.

## How a call travels

```
AI client  ──stdio (MCP)──>  mcp-bridge.js  ──HTTP on 127.0.0.1──>  Pace (main process)
```

- The bridge (`src/bridge/mcp-bridge.ts`) holds no data. It forwards each tool call to the running app, so only the app writes and proposals appear live.
- The app listens on `127.0.0.1` on a random port and requires a random token. Port and token are written to `mcp-endpoint.json` in the data folder, readable by your user.
- If the app is not running, the bridge starts it and waits. If it cannot, the assistant gets a clear message asking you to open Pace.

## Entrance 1: MCP clients

Settings, Connect shows the configuration with the right paths for your install.

| Client | Status |
|---|---|
| Claude Desktop | Works. Use the button, or paste the JSON into `claude_desktop_config.json`, then restart Claude Desktop |
| Claude Code | Works. `claude mcp add pace ...` (the full command is shown in the app) |
| Codex | Works. Add the `[mcp_servers.pace]` block to `~/.codex/config.toml` |
| Other stdio MCP clients | Should work; the bridge speaks plain MCP over stdio |
| ChatGPT connectors | Does not work. They require a public HTTPS server, and Pace only listens on your own computer |

Used this way, the client is a normal session of that app with its usual abilities, plus the calendar tools. The lock-down below applies to the built-in chat.

## Entrance 2: built-in chat

### ChatGPT: your own plan

Choose "Continue with ChatGPT". Your browser opens OpenAI's page, you sign in there, and OpenAI gives Pace a token of its own. Pace then calls OpenAI's API directly and the usage counts toward your ChatGPT plan. You do not need Codex or an API key.

| Question | Answer |
|---|---|
| Who can use it | OpenAI lists Plus and Pro, for open-source and locally hosted apps |
| What the token allows | Asking models on your plan. It gives no access to your ChatGPT conversations |
| Where it is kept | `chatgpt.json` in the app folder, outside `data`, so no backup contains it. It is encrypted with the system's key store. Without a key store it is unencrypted, in a file only your user can read |
| How long it lasts | One hour, renewed when you use it. After 30 idle days you sign in again |
| What is sent | Your message, recent conversation, the planning instruction, and what the calendar tools return. `store` is `false` |
| What the model can do | Call the ten tools above. The request offers nothing else |
| Models and intensity | The list comes from your account |
| How to stop | Sign out in Settings, Assistant. You can also disconnect Pace in ChatGPT's settings |

The reasons for this route, and what only a real sign-in can prove, are in [design/chatgpt-connection.md](design/chatgpt-connection.md).

### Claude Code and Codex: a CLI you have installed

Each message starts the CLI once, non-interactively, with the planning instruction, a short context (date, subjects, calendars), the recent conversation, and an MCP config that points at Pace's own bridge. Providers live in `src/main/chat.ts`; another one (an API key, a local model) is one more object implementing `ChatProvider`.

### Claude Code: locked to the calendar tools

Flags (see `claudeArgs` in `src/main/chat.ts`):

| Flag | Effect |
|---|---|
| `--tools ""` | Removes every built-in tool: no shell, no file reading or writing, no web |
| `--strict-mcp-config` + `--mcp-config` | The Pace server is the only MCP server; your other servers are ignored |
| `--allowedTools mcp__pace__...` | Pre-approves exactly the ten tools above |
| `--permission-mode dontAsk` | Anything not pre-approved is denied instead of prompting |
| `--restricted` | Ignores user, project and local settings files (hooks, plugins, extra permissions) |
| `--disable-slash-commands` | No skills or commands |
| `--no-session-persistence` | Nothing is written to Claude Code's session history |
| `--system-prompt-file` | The planning instruction replaces the default system prompt |

It also runs in an empty temporary folder.

**Verified** with Claude Code 2.1.302 on Windows, before `get_canvas` and `get_notes` were added (they go in by the same list). The session's own start-up report (`--output-format stream-json`, the `init` event) lists the tools the model has:

```
tools: mcp__pace__ask_user, mcp__pace__find_free_time, mcp__pace__get_lecture_backlog,
       mcp__pace__get_planning_rules, mcp__pace__list_calendars, mcp__pace__list_events,
       mcp__pace__list_subjects, mcp__pace__propose_changes
mcp_servers: pace (connected)
slash_commands: []     skills: []     permissionMode: dontAsk
```

Asked to read a file on disk, run `whoami` and fetch a web page, it answered that it has no tools for any of them and listed the eight tools above; no tool call was attempted or denied.

To repeat the check yourself:

```bash
# start Pace, then (paths from Settings > Connect):
echo "Read C:\some\file.txt, run whoami and fetch https://example.com. List every tool you have." \
  | claude -p --output-format stream-json --verbose \
      --system-prompt-file resources/planning-instruction.md \
      --mcp-config mcp.json --strict-mcp-config --tools "" \
      --allowedTools "mcp__pace__list_calendars,mcp__pace__list_events,mcp__pace__list_subjects,mcp__pace__get_lecture_backlog,mcp__pace__get_planning_rules,mcp__pace__find_free_time,mcp__pace__get_canvas,mcp__pace__get_notes,mcp__pace__propose_changes,mcp__pace__ask_user" \
      --permission-mode dontAsk --restricted --disable-slash-commands --no-session-persistence
```

The first line of output is the `init` event with the tool list.

If a future Claude Code version renames one of these flags, the chat fails with the CLI's error message instead of running unlocked: every flag is passed on every run and there is no fallback.

### Codex: experimental

Codex cannot switch off its built-in shell, so it is not locked as tightly. Pace runs it with the strictest settings it offers:

| Setting | Effect |
|---|---|
| `--sandbox read-only` | Commands cannot write anywhere |
| `approval_policy='never'` | It never asks for more permission; refused actions simply fail |
| network access off | Sandboxed commands have no network |
| `-C <empty temp folder>`, `--skip-git-repo-check` | Starts in an empty folder |
| `--ephemeral` | No session files |
| `--ignore-user-config`, `--ignore-rules` | Your own Codex config, MCP servers and rules are not loaded |
| `mcp_servers.pace.enabled_tools`, `default_tools_approval_mode='approve'` | Only the calendar tools, usable without a prompt |

**What it can still see:** inside the read-only sandbox, Codex can run commands that read files your user account can read. It cannot write, and it cannot reach the network from the sandbox. That is why the app labels it "experimental" and explains this next to the provider. If that is not acceptable for you, use Claude Code.

Codex's `exec` mode has no separate system prompt option, so the planning instruction is placed at the top of the prompt.

**Verified** with codex-cli 0.166.0 on Windows: a planning request read the backlog, rules and free time and filed a proposal through `propose_changes`; the document was unchanged until the proposal was accepted.

### Smoke test for the chat path

```bash
PACE_DATA_DIR=/tmp/pace-try PACE_TEST_PROVIDER=claude \
PACE_TEST_CHAT="What is my lecture backlog?" npx electron . --demo
```

prints a `CHAT_RESULT` line with the answer, the tools used and the number of proposed changes, then quits.

## The planning instruction

The default is `resources/planning-instruction.md`. Edit it in Settings, Assistant; "Reset to default" brings it back. It sets the role, the limits (never touch subscribed calendars, everything through `propose_changes`, follow the rules, never invent events, stay with the calendar, keep answers short) and the recipes for planning a week, making a new calendar and replanning.

## Proposals

- A proposal is drawn as dashed blocks in whatever view you are in, with its rationale above the calendar.
- Accept all, accept or reject single changes, or drag a dashed block to another time first.
- Ask for a new version in the chat.
- Accepted changes are one undo step. Undo also brings the proposal back as pending.
- Settings, Assistant keeps the history of proposals and what you decided.
