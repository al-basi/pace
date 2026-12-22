// A stand-in for OpenAI, used by the tests, `npm run selftest` and `npm run
// screenshots`. It signs real tokens with its own key and calls the real
// loopback address, so everything on our side runs as it would for a user.

import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { AUTHORIZE_URL, ISSUER, JWKS_URL, PLAN_SCOPE, RESOURCE, REVOKE_URL, TOKEN_URL, type Fetch } from './oauth'
import type { ResponsesBody } from './responses'

export type FakeReply =
  | { say?: string; call?: { name: string; args: unknown }[] }
  | { status: number; code?: string; param?: string }
  /** Fails after the stream has opened. */
  | { failedCode: string; say?: string }
  /** The connection drops without an ending. */
  | { cut: string; call?: { name: string; args: unknown }[] }
  /** Says this, then keeps thinking until the app gives up. */
  | { hang: string }

export type FakeSignIn = 'grant' | 'withoutPlan' | 'deny' | 'otherAccount' | 'badNonce' | 'badAudience' | 'badSignature' | 'never'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-request-id': 'req_test' } })
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')

// Making keys is slow, and every stand-in can share them.
const makeKeys = () => ({ ...generateKeyPairSync('rsa', { modulusLength: 2048 }), stranger: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey })
let keys: ReturnType<typeof makeKeys> | undefined

export function fakeOpenAi(now: () => number = Date.now) {
  const { publicKey, privateKey, stranger } = (keys ??= makeKeys())
  const fake = {
    signIn: 'grant' as FakeSignIn,
    refresh: 'ok' as 'ok' | 'dead' | 'offline',
    revoke: 'ok' as 'ok' | 'offline',
    exchange: 'ok' as 'ok' | 'fails',
    replies: [] as FakeReply[],
    /** Bytes per network chunk, to split events in awkward places. */
    chunk: 4096,
    models: [
      { slug: 'gpt-large', display_name: 'GPT Large', visibility: 'list', default_reasoning_level: 'medium', supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh', 'ultra'].map((effort) => ({ effort })) },
      { slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide' },
      { slug: 'gpt-small', display_name: 'GPT Small', visibility: 'list' }
    ] as unknown[],
    /** What the app sent. */
    authorize: [] as URLSearchParams[],
    token: [] as URLSearchParams[],
    revoked: [] as string[],
    requests: [] as { body: ResponsesBody; bearer: string }[],
    secrets: new Set<string>(),
    fetch: undefined as unknown as Fetch,
    openBrowser: undefined as unknown as (url: string) => Promise<void>
  }
  let serial = 0
  let currentAccess = ''
  let currentRefresh = ''
  const codes = new Map<string, URLSearchParams>()
  const issue = (kind: string) => {
    const s = `${kind}-${++serial}-${'x'.repeat(12)}`
    fake.secrets.add(s)
    return s
  }
  const idToken = (clientId: string, nonce: string) => {
    const claims = { iss: ISSUER, sub: fake.signIn === 'otherAccount' ? 'user-2' : 'user-1', aud: fake.signIn === 'badAudience' ? 'someone-else' : clientId, exp: Math.floor(now() / 1000) + 3600, nonce: fake.signIn === 'badNonce' ? 'stale' : nonce, email: fake.signIn === 'otherAccount' ? 'other@example.com' : 'student@example.com' }
    const head = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64(claims)}`
    const token = `${head}.${sign('RSA-SHA256', Buffer.from(head), fake.signIn === 'badSignature' ? stranger : privateKey).toString('base64url')}`
    fake.secrets.add(token)
    return token
  }

  fake.openBrowser = async (url) => {
    const p = new URL(url).searchParams
    if (!url.startsWith(AUTHORIZE_URL)) throw new Error('unexpected address')
    fake.authorize.push(p)
    if (fake.signIn === 'never') return
    const back = new URL(p.get('redirect_uri')!)
    back.searchParams.set('state', p.get('state')!)
    if (fake.signIn === 'deny') back.searchParams.set('error', 'access_denied')
    else {
      const code = `code-${++serial}`
      codes.set(code, p)
      back.searchParams.set('code', code)
      if (p.get('client_id') === 'dynamic_agent_client') back.searchParams.set('client_id', `oaiapp_${++serial}`)
      p.set('issued', back.searchParams.get('client_id') ?? p.get('client_id')!)
    }
    void globalThis.fetch(back)
  }

  const stream = (events: unknown[]): Response => {
    const bytes = new TextEncoder().encode(events.map((e) => `event: x\r\ndata: ${JSON.stringify(e)}\r\n\r\n`).join(''))
    let at = 0
    return new Response(
      new ReadableStream({
        pull(c) {
          if (at >= bytes.length) return c.close()
          c.enqueue(bytes.slice(at, (at += fake.chunk)))
        }
      }),
      { headers: { 'content-type': 'text/event-stream' } }
    )
  }

  const reply = (r: FakeReply, signal?: AbortSignal | null): Response => {
    if ('hang' in r)
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ type: 'response.output_text.delta', delta: r.hang })}\n\n`))
            signal?.addEventListener('abort', () => c.error(signal.reason))
          }
        }),
        { headers: { 'content-type': 'text/event-stream' } }
      )
    if ('status' in r) return json({ error: { code: r.code, param: r.param, message: 'refused by the fake' } }, r.status)
    const said = 'cut' in r ? r.cut : r.say
    const calls = 'call' in r ? (r.call ?? []) : []
    const items = [{ type: 'reasoning', id: `rs_${++serial}`, encrypted_content: `sealed-${serial}` }, ...calls.map((c) => ({ type: 'function_call', call_id: `call_${++serial}`, name: c.name, arguments: JSON.stringify(c.args) }))]
    const body = [...(said ?? '').split(/(?<= )/).map((delta) => ({ type: 'response.output_text.delta', delta })), ...items.map((item) => ({ type: 'response.output_item.done', item }))]
    if ('cut' in r) return stream(body)
    return stream([...body, 'failedCode' in r ? { type: 'response.failed', response: { error: { code: r.failedCode } } } : { type: 'response.completed', response: { status: 'completed', output: items } }])
  }

  fake.fetch = async (url, init) => {
    const form = () => new URLSearchParams(String(init?.body))
    if (url === JWKS_URL) return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }] })
    if (url === REVOKE_URL) {
      if (fake.revoke === 'offline') throw new TypeError('fetch failed')
      fake.revoked.push(form().get('token')!)
      return new Response(null, { status: 200 })
    }
    if (url === TOKEN_URL) {
      const f = form()
      fake.token.push(f)
      let nonce = ''
      let scopes = 'openid profile email offline_access resource.invoke'
      if (f.get('grant_type') === 'authorization_code') {
        const asked = codes.get(f.get('code')!)
        codes.delete(f.get('code')!)
        const challenge = createHash('sha256').update(f.get('code_verifier')!).digest('base64url')
        if (fake.exchange === 'fails' || !asked || asked.get('code_challenge') !== challenge || asked.get('issued') !== f.get('client_id') || asked.get('redirect_uri') !== f.get('redirect_uri')) return json({ error: 'invalid_grant' }, 400)
        nonce = asked.get('nonce')!
        if (fake.signIn !== 'withoutPlan') scopes += ` ${PLAN_SCOPE}`
      } else {
        if (fake.refresh === 'offline') throw new TypeError('fetch failed')
        if (fake.refresh === 'dead' || f.get('refresh_token') !== currentRefresh) return json({ error: 'refresh_token_reused' }, 400)
        scopes += ` ${PLAN_SCOPE}`
      }
      currentAccess = issue('access')
      currentRefresh = issue('refresh')
      return json({ access_token: currentAccess, refresh_token: currentRefresh, ...(nonce ? { id_token: idToken(f.get('client_id')!, nonce) } : {}), token_type: 'Bearer', expires_in: 3600, scope: scopes })
    }
    const bearer = String((init?.headers as Record<string, string> | undefined)?.authorization ?? '').replace('Bearer ', '')
    if (bearer !== currentAccess) return json({ error: { code: 'subscription_sharing_invalid_user' } }, 401)
    if (url === `${RESOURCE}/models`) return json({ models: fake.models })
    if (url === `${RESOURCE}/responses`) {
      init?.signal?.throwIfAborted()
      fake.requests.push({ body: JSON.parse(String(init?.body)) as ResponsesBody, bearer })
      return reply(fake.replies.shift() ?? { say: 'Done.' }, init?.signal)
    }
    throw new Error(`The fake does not know ${url}`)
  }
  return {
    ...fake,
    /** Live settings: assign to these. */
    set: fake,
    /** Makes the token the app holds invalid, as OpenAI would after revoking it. */
    invalidate: () => void (currentAccess = '')
  }
}
