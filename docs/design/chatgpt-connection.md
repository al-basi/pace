# How Chroniq uses a ChatGPT plan, and why this way

Decided in December 2026 after comparing three independent designs. How it works from the outside is in [ai-integration.md](../ai-integration.md).

## The decision

Chroniq signs in with ChatGPT itself and calls `POST https://api.openai.com/v1/responses` with the user's own token. No Codex, no server, no API key. OpenAI documents this for [open-source and locally hosted apps](https://developers.openai.com/siwc/token-sharing-open-source).

## The code

| File | Owns |
|---|---|
| `src/core/chatgpt.ts` | What the window may know: models, intensities, problems. It has no field that can hold a token |
| `src/main/chatgpt/oauth.ts` | The sign-in protocol |
| `src/main/chatgpt/account.ts` | Who is signed in. The only code that touches `chatgpt.json` |
| `src/main/chatgpt/responses.ts` | The model list and one streamed answer |
| `src/main/chatgpt/provider.ts` | The conversation: ask, run calendar tools, answer |
| `src/main/chatgpt/fake.ts` | A stand-in for OpenAI for the tests |

## The comparison

Three designs were written without seeing each other. All three chose this route. Scores are 0 to 5, given by the author of this note. No second judge from another vendor was available, so treat them as one opinion.

| | 1 | 2 | 3 |
|---|---|---|---|
| Follows OpenAI's documented flow | 5 | 5 | 5 |
| Keeps the token secret | 5 | 4 | 4 |
| Clear ownership, small size | 3 | 4 | 5 |
| The assistant can only propose | 5 | 5 | 5 |
| Model and intensity | 4 | 4 | 5 |
| Failures and testing | 4 | 5 | 5 |

Design 3 is the base. In its types, a registration ID cannot be stored as an issued one, and the picker and the request share one function for the choice of model.

- **Taken from 2:** keep the Codex provider until a real sign-in has worked. Read each output item as it finishes. Add the assistant's question to its answer.
- **Taken from 1:** accept tool names with or without the namespace in front.
- **Not taken from 1:** keeping tokens in memory only when the system has no key store. Chroniq then saves them unencrypted in a file only your user can read, as OpenAI's guide allows. Otherwise some Linux users would sign in at every start.

## Rejected

| Alternative | Why not |
|---|---|
| Start `codex app-server` with the user's Codex login | It worked in a trial, but it also started the user's own MCP servers, it has a shell, and Codex must be installed |
| Sign in ourselves, then feed the token to app-server | All the sign-in work remains, and the process must restart every hour with a new token |
| Read Codex's `auth.json` | The login was given to another app. Two programs would compete for one refresh token |
| The `openai` package | It does not help with sign-in, and the app has no runtime dependencies |
| A server that holds logins | It would hold users' tokens, and OpenAI requires separate approval for hosted apps |

## Not proven yet

The tests use the stand-in. Only a real sign-in can show:

- that OpenAI accepts Chroniq's registration and this account
- how the model list describes intensity. The field names are inferred from Codex. If they are missing, the app offers low, medium and high
- how tool names come back, and that pictures are accepted in the form we send

When a real sign-in has passed, the `codex exec` provider in `src/main/chat.ts` can go.
