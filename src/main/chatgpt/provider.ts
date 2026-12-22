// The conversation on the user's ChatGPT plan: ask, run the calendar tools the
// model calls, hand back the results, until it has nothing more to call.
//
// The request offers the calendar tools and nothing else, and they run through
// the same door as every other assistant, so it can only ever propose.

import { problem, selectModel } from '../../core/chatgpt'
import { TOOLS, ToolError } from '../../core/tools'
import type { ChatProvider } from '../chat'
import { ChatProblem, type ChatGptAccount } from './account'
import { asFunctionCall, calendarTools, streamResponse, type ApiDeps, type FunctionCall, type InputItem } from './responses'

const MAX_ROUNDS = 12

export function chatGptProvider(account: ChatGptAccount, deps: Pick<ApiDeps, 'fetch' | 'sleep'>): Pick<ChatProvider, 'id' | 'run'> {
  const api: ApiDeps = { ...deps, access: account.access }
  return {
    id: 'chatgpt',
    run(req) {
      const stop = new AbortController()
      const call = (c: FunctionCall): string => {
        try {
          return JSON.stringify(req.callTool(c.name, JSON.parse(c.args)))
        } catch (err) {
          // The model can correct these itself.
          if (err instanceof ToolError || err instanceof SyntaxError) return JSON.stringify({ error: err.message })
          throw err
        }
      }
      const done = (async () => {
        const choice = selectModel(await account.models(), req.model, req.effort)
        if (!choice) throw new ChatProblem(problem('modelRejected'))
        const input: InputItem[] = [{ role: 'user', content: [{ type: 'input_text', text: req.prompt }, ...(req.images ?? []).map((i) => ({ type: 'input_image' as const, image_url: `data:${i.mime};base64,${i.base64}` }))] }]
        let answer = ''
        let owner: string | undefined
        for (let round = 0; round < MAX_ROUNDS; round++) {
          let fresh = true
          const say = (delta: string) => {
            // Text after a tool call starts a new paragraph.
            const piece = fresh && answer ? `\n\n${delta}` : delta
            fresh = false
            answer += piece
            req.onText(piece)
          }
          const { items, clientId } = await streamResponse(api, { model: choice.model.slug, instructions: req.system, input, tools: [calendarTools(TOOLS)], ...(choice.effort ? { reasoning: { effort: choice.effort } } : {}), store: false, stream: true }, say, stop.signal)
          owner ??= clientId
          if (clientId !== owner) throw new ChatProblem(problem('interrupted'))
          const calls = items.flatMap((i) => asFunctionCall(i) ?? [])
          if (!calls.length) return answer.trim()
          input.push(...items)
          for (const c of calls) {
            stop.signal.throwIfAborted()
            input.push({ type: 'function_call_output', call_id: c.callId, output: call(c) })
          }
          // A question is the end of the turn: the student answers it.
          if (calls.some((c) => c.name === 'ask_user')) return answer.trim()
        }
        throw new ChatProblem(problem('tooManySteps'))
      })()
      return { done, cancel: () => stop.abort() }
    }
  }
}
