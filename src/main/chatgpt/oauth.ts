// "Sign in with ChatGPT" for open-source, locally hosted apps: the protocol only.
// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
//
// Values in, values or an OAuthError out. What is signed in is account.ts's business.

import { createHash, createPublicKey, randomBytes, verify, type JsonWebKey } from 'node:crypto'
import { createServer } from 'node:http'

export const ISSUER = 'https://auth.openai.com'
export const AUTHORIZE_URL = `${ISSUER}/api/accounts/authorize`
export const TOKEN_URL = `${ISSUER}/api/accounts/oauth/token`
export const REVOKE_URL = `${ISSUER}/api/accounts/oauth/revoke`
export const JWKS_URL = `${ISSUER}/.well-known/jwks.json`
export const RESOURCE = 'https://api.openai.com/v1'
/** The entry point for a first sign-in. OpenAI answers with a client ID of our own, which is used from then on. */
export const REGISTRATION_CLIENT = 'dynamic_agent_client'
export const PLAN_SCOPE = 'chatgpt.tokens.use.direct'
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`
/** OpenAI lets the port vary between sign-ins, never the path. */
const CALLBACK_PATH = '/auth/callback'

/** A client ID issued by OpenAI. Only `issuedClientId` makes one, so the entry point above cannot be stored by mistake. */
export type ClientId = string & { readonly __brand: 'ClientId' }
export const issuedClientId = (raw: unknown): ClientId | null => (typeof raw === 'string' && raw && raw !== REGISTRATION_CLIENT ? (raw as ClientId) : null)

/** One trip through the browser. The kind decides what is sent and what the result must match. */
export type Attempt =
  | { kind: 'register' }
  /** OpenAI issued an ID but the exchange after it failed. */
  | { kind: 'finish'; clientId: ClientId }
  | { kind: 'return'; clientId: ClientId; subject: string; email?: string; idTokenHint?: string; askConsent: boolean }

export interface AttemptSecrets {
  state: string
  nonce: string
  verifier: string
}

export interface Tokens {
  access: string
  /** Missing when offline access was not granted; the session then ends with the access token. */
  refresh?: string
  expiresAt: number
  earliestRefreshAt?: number
  scopes: string[]
}

export interface SignInResult {
  clientId: ClientId
  subject: string
  email?: string
  idToken: string
  tokens: Tokens
}

export class OAuthError extends Error {
  constructor(
    /** 'network' = no usable answer. 'invalid' = an answer that failed our checks. 'server' = OpenAI said no. */
    readonly reason: 'network' | 'denied' | 'invalid' | 'wrongAccount' | 'server',
    readonly code?: string,
    /** Set when OpenAI had issued an ID before the failure, so the next attempt can finish it. */
    public issued?: ClientId
  ) {
    super(code ? `${reason}: ${code}` : reason)
  }
}

/** After these the refresh token is dead and must be thrown away. */
export const DEAD_REFRESH_CODES = ['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>

const secret = () => randomBytes(32).toString('base64url')
export const attemptSecrets = (): AttemptSecrets => ({ state: secret(), nonce: secret(), verifier: secret() })

export function authorizeUrl(a: Attempt, s: AttemptSecrets, hostId: string, redirectUri: string): string {
  const p = new URLSearchParams({
    client_id: a.kind === 'register' ? REGISTRATION_CLIENT : a.clientId,
    ext_agent_host_id: hostId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: SCOPES,
    resource: RESOURCE,
    state: s.state,
    nonce: s.nonce,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(s.verifier).digest('base64url')
  })
  if (a.kind === 'register') p.set('agent_name_hint', 'Chroniq')
  if (a.kind === 'return') {
    if (a.idTokenHint) p.set('id_token_hint', a.idTokenHint)
    if (a.email) p.set('login_hint', a.email)
    if (a.askConsent) p.set('prompt', 'consent')
  }
  return `${AUTHORIZE_URL}?${p}`
}

const page = (text: string) => `<!doctype html><meta charset="utf-8"><title>Chroniq</title><body style="font:16px system-ui;display:grid;place-items:center;height:90vh;margin:0"><p>${text}</p>`

export interface Loopback {
  redirectUri: string
  /** The first request to the callback path with the right `state`. Anything else is turned away and the wait goes on. */
  callback: Promise<URLSearchParams>
  close(): void
}

export function listenForCallback(state: string): Promise<Loopback> {
  return new Promise((resolve, reject) => {
    let received: (p: URLSearchParams) => void
    const callback = new Promise<URLSearchParams>((r) => (received = r))
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const ok = req.method === 'GET' && url.pathname === CALLBACK_PATH && url.searchParams.get('state') === state
      res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', connection: 'close' })
      res.end(ok ? page('You can close this tab and go back to Chroniq.') : page('Not found.'))
      if (ok) received(url.searchParams)
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      resolve({ redirectUri: `http://127.0.0.1:${port}${CALLBACK_PATH}`, callback, close: () => server.close() })
    })
  })
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

async function post(fetch: Fetch, url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
  let res: Response
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(20_000) })
  } catch {
    throw new OAuthError('network')
  }
  const body: unknown = await res.json().catch(() => null)
  if (res.ok) return isObj(body) ? body : {}
  if (res.status >= 500 || res.status === 429) throw new OAuthError('network', String(res.status))
  const error = isObj(body) ? body.error : undefined
  throw new OAuthError('server', String((isObj(error) ? error.code : error) ?? res.status))
}

/** The field is documented by name only: a number is taken as Unix time, text as a date. */
function moment(v: unknown): number | undefined {
  const ms = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(ms) ? ms : undefined
}

function readTokens(body: Record<string, unknown>, now: number, previous?: Tokens): Tokens {
  if (typeof body.access_token !== 'string') throw new OAuthError('invalid', 'no access token')
  return {
    access: body.access_token,
    refresh: typeof body.refresh_token === 'string' ? body.refresh_token : previous?.refresh,
    expiresAt: now + (typeof body.expires_in === 'number' ? body.expires_in : 3600) * 1000,
    earliestRefreshAt: moment(body.earliest_refresh_at),
    scopes: typeof body.scope === 'string' ? body.scope.split(/\s+/).filter(Boolean) : (previous?.scopes ?? [])
  }
}

const decode = (part: string | undefined): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(Buffer.from(part ?? '', 'base64url').toString('utf8'))
    return isObj(v) ? v : {}
  } catch {
    return {}
  }
}

/** Checks who the token is from, who it is for, and that it belongs to this attempt. */
export async function verifyIdToken(fetch: Fetch, idToken: string, expect: { clientId: ClientId; nonce: string }, now: number): Promise<{ subject: string; email?: string }> {
  const [h, p, sig] = idToken.split('.')
  const header = decode(h)
  const claims = decode(p)
  const jwks = await fetch(JWKS_URL, { signal: AbortSignal.timeout(20_000) })
    .then((r) => r.json() as Promise<{ keys?: (JsonWebKey & { kid?: string })[] }>)
    .catch(() => {
      throw new OAuthError('network')
    })
  const key = jwks.keys?.find((k) => k.kid === header.kid)
  const signed = header.alg === 'RS256' && !!key && !!sig && verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key, format: 'jwk' }), Buffer.from(sig, 'base64url'))
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  const failed = !signed ? 'signature' : claims.iss !== ISSUER ? 'issuer' : !audience.includes(expect.clientId) ? 'audience' : typeof claims.exp !== 'number' || claims.exp * 1000 < now - 300_000 ? 'expiry' : claims.nonce !== expect.nonce ? 'nonce' : typeof claims.sub !== 'string' || !claims.sub ? 'subject' : null
  if (failed) throw new OAuthError('invalid', failed)
  return { subject: claims.sub as string, email: typeof claims.email === 'string' ? claims.email : undefined }
}

/** Turns the browser's answer into a verified account with tokens, or throws. */
export async function completeSignIn(fetch: Fetch, a: Attempt, s: AttemptSecrets, redirectUri: string, callback: URLSearchParams, now: () => number): Promise<SignInResult> {
  const error = callback.get('error')
  if (error) throw new OAuthError(error === 'access_denied' ? 'denied' : 'server', error)
  const iss = callback.get('iss')
  if (iss && iss !== ISSUER) throw new OAuthError('invalid', 'issuer')
  const issued = issuedClientId(callback.get('client_id'))
  if (a.kind !== 'register' && issued && issued !== a.clientId) throw new OAuthError('wrongAccount')
  const clientId = a.kind === 'register' ? issued : a.clientId
  const code = callback.get('code')
  if (!clientId || !code) throw new OAuthError('invalid', 'incomplete registration')
  try {
    const body = await post(fetch, TOKEN_URL, { grant_type: 'authorization_code', client_id: clientId, code, code_verifier: s.verifier, redirect_uri: redirectUri, resource: RESOURCE })
    const tokens = readTokens(body, now())
    if (typeof body.id_token !== 'string') throw new OAuthError('invalid', 'no ID token')
    const who = await verifyIdToken(fetch, body.id_token, { clientId, nonce: s.nonce }, now())
    if (a.kind === 'return' && who.subject !== a.subject) throw new OAuthError('wrongAccount')
    return { clientId, ...who, idToken: body.id_token, tokens }
  } catch (err) {
    if (err instanceof OAuthError && a.kind !== 'return') err.issued = clientId
    throw err
  }
}

export async function refreshTokens(fetch: Fetch, clientId: ClientId, tokens: Tokens, now: () => number): Promise<Tokens> {
  return readTokens(await post(fetch, TOKEN_URL, { grant_type: 'refresh_token', client_id: clientId, refresh_token: tokens.refresh ?? '', resource: RESOURCE }), now(), tokens)
}

/** True only when OpenAI confirmed it. */
export async function revoke(fetch: Fetch, clientId: ClientId, refresh: string): Promise<boolean> {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch(REVOKE_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refresh, token_type_hint: 'refresh_token', client_id: clientId }).toString(), signal: AbortSignal.timeout(5000) })
      if (res.ok) return true
      if (res.status < 500) return false
    } catch {
      /* try once more */
    }
  }
  return false
}
