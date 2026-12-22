// api.openai.com with the user's own token: the model list and one streamed answer.
// https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference

import { parseModels, problem, type ChatGptModel, type Effort, type Problem } from '../../core/chatgpt'
import type { ToolDef } from '../../core/tools'
import { ChatProblem, type AccessGrant } from './account'
import { RESOURCE, type Fetch } from './oauth'

export interface ApiDeps {
  fetch: Fetch
  access(rejected?: string): Promise<AccessGrant>
  sleep(ms: number): Promise<void>
}

/** Sent back exactly as received: reasoning items carry encrypted content. */
export type OutputItem = Readonly<Record<string, unknown>> & { readonly type: string }
export interface FunctionCall {
  callId: string
  name: string
  /** JSON text written by the model. */
  args: string
}
export type InputItem =
  | { role: 'user'; content: ({ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string })[] }
  | { type: 'function_call_output'; call_id: string; output: string }
  | OutputItem

export interface CalendarNamespace {
  type: 'namespace'
  name: 'calendar'
  description: string
  tools: { type: 'function'; name: string; description: string; parameters: Record<string, unknown>; strict: false }[]
}

/** The whole request. The preview turns many common fields down, so a field that is not here is not sent. */
export interface ResponsesBody {
  model: string
  instructions: string
  input: InputItem[]
  tools: [CalendarNamespace]
  reasoning?: { effort: Effort }
  store: false
  stream: true
}

export const calendarTools = (tools: readonly ToolDef[]): CalendarNamespace => ({
  type: 'namespace',
  name: 'calendar',
  description: 'Read the calendar, to-dos and notes, and propose changes to them.',
  tools: tools.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.inputSchema as Record<string, unknown>, strict: false }))
})

/** The docs do not show how a name from a namespace comes back, so a prefix is accepted and dropped. */
export function asFunctionCall(item: OutputItem): FunctionCall | null {
  if (item.type !== 'function_call' || typeof item.call_id !== 'string' || typeof item.name !== 'string') return null
  return { callId: item.call_id, name: item.name.replace(/^calendar(?:\.|__|\/)/, ''), args: typeof item.arguments === 'string' ? item.arguments : '{}' }
}

interface ApiFailure {
  status?: number
  code?: string
  param?: string
  detail?: string
  requestId?: string
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

/** What a failure means to the user. Decided by code and status, never by wording. */
export function explain(f: ApiFailure): Problem {
  const code = f.code ?? ''
  const is = (suffix: string) => code === `subscription_sharing_${suffix}`
  const reference = [f.code, f.requestId].filter(Boolean).join(', ')
  if (is('usage_limit_exceeded') || f.status === 429) return problem('usageLimit')
  if (is('user_not_eligible')) return problem('notEligible')
  if (is('usage_unavailable') || is('user_unavailable') || (f.status ?? 0) >= 500) return problem('unavailable')
  if (f.param?.startsWith('reasoning')) return problem('effortRejected')
  if (f.param === 'model' || code === 'model_not_found') return problem('modelRejected')
  if (is('invalid_user') || f.status === 401) return problem('accessRejected', reference ? `(${reference})` : undefined)
  return problem('refused', [f.detail, reference && `(${reference})`].filter(Boolean).join(' ') || undefined)
}

function readError(body: unknown): Pick<ApiFailure, 'code' | 'param' | 'detail'> {
  if (!isObj(body)) return {}
  const e = isObj(body.error) ? body.error : body
  return { code: text(e.code), param: text(e.param), detail: text(e.message) ?? text(e.detail) }
}

/** One request: refreshes the token once if it is turned down, and waits out a short outage. */
async function request(deps: ApiDeps, path: string, init: RequestInit): Promise<{ res: Response; clientId: string }> {
  let rejected: string | undefined
  for (let attempt = 0; ; ) {
    const grant = await deps.access(rejected)
    let res: Response
    try {
      res = await deps.fetch(RESOURCE + path, { ...init, headers: { ...init.headers, authorization: `Bearer ${grant.token}` } })
    } catch (err) {
      if (init.signal?.aborted) throw err
      throw new ChatProblem(problem('offline'))
    }
    if (res.ok) return { res, clientId: grant.clientId }
    if (res.status === 401 && !rejected) {
      rejected = grant.token
      continue
    }
    const failure: ApiFailure = { status: res.status, requestId: res.headers.get('x-request-id') ?? undefined, ...readError(await res.json().catch(() => null)) }
    if (res.status === 503 && attempt < 2) {
      await deps.sleep(attempt++ ? 4000 : 1000)
      continue
    }
    // Status, code and request ID only: never a header, a body or an address.
    console.warn('ChatGPT request failed:', failure.status, failure.code ?? '', failure.param ?? '', failure.requestId ?? '')
    throw new ChatProblem(explain(failure))
  }
}

export async function listModels(deps: ApiDeps): Promise<ChatGptModel[]> {
  const { res } = await request(deps, '/models', { signal: AbortSignal.timeout(30_000) })
  const models = parseModels(await res.json().catch(() => null))
  if (!models.length) throw new ChatProblem(problem('unavailable'))
  return models
}

/** Server-sent events: yields each `data:` payload, wherever the network split it. */
async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<Record<string, unknown>> {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer = (buffer + decoder.decode(chunk, { stream: true })).replace(/\r\n/g, '\n')
    let end: number
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const data = buffer
        .slice(0, end)
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n')
      buffer = buffer.slice(end + 2)
      if (!data || data === '[DONE]') continue
      try {
        const ev: unknown = JSON.parse(data)
        if (isObj(ev)) yield ev
      } catch {
        /* not an event we know */
      }
    }
  }
}

/**
 * Resolves with everything the model produced, and only after `response.completed`.
 * A stream that fails or breaks off throws, so half an answer can never call a tool.
 */
export async function streamResponse(deps: ApiDeps, body: ResponsesBody, onText: (delta: string) => void, signal: AbortSignal): Promise<{ items: OutputItem[]; clientId: string }> {
  const { res, clientId } = await request(deps, '/responses', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream' }, body: JSON.stringify(body), signal })
  const items: OutputItem[] = []
  try {
    for await (const ev of events(res.body!)) {
      const r = isObj(ev.response) ? ev.response : {}
      switch (ev.type) {
        case 'response.output_text.delta':
        case 'response.refusal.delta':
          if (typeof ev.delta === 'string') onText(ev.delta)
          break
        case 'response.output_item.done':
          if (isObj(ev.item)) items.push(ev.item as OutputItem)
          break
        case 'response.completed':
          return { items: items.length || !Array.isArray(r.output) ? items : (r.output as OutputItem[]), clientId }
        case 'response.failed':
          throw new ChatProblem(explain(readError(r)))
        case 'error':
          throw new ChatProblem(explain(readError(ev)))
        case 'response.incomplete':
          throw new ChatProblem(problem('interrupted'))
      }
    }
  } catch (err) {
    if (err instanceof ChatProblem || signal.aborted) throw err
  }
  throw new ChatProblem(problem('interrupted'))
}
