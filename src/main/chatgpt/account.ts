// Who is signed in to ChatGPT. The only code that reads or writes chatgpt.json,
// and the only place a token lives.
//
// The file sits beside data/, never inside it, so no backup or snapshot can
// contain a login. Tokens in it are encrypted with the operating system's key store.

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { problem, type ChatGptCommand, type ChatGptModel, type ChatGptView, type ModelCatalog, type Problem, type SavedAccount, type SignInChoice } from '../../core/chatgpt'
import { atomicWrite } from '../store'
import { DEAD_REFRESH_CODES, OAuthError, PLAN_SCOPE, attemptSecrets, authorizeUrl, completeSignIn, listenForCallback, refreshTokens, revoke, type Attempt, type ClientId, type Fetch, type SignInResult, type Tokens } from './oauth'

/** Thrown when there is something specific to tell the user. */
export class ChatProblem extends Error {
  constructor(readonly problem: Problem) {
    super(problem.text)
  }
}

interface Registration {
  clientId: ClientId
  subject: string
  email?: string
  addedAt: number
}
interface ActiveSession {
  clientId: ClientId
  idToken: string
  /** null = ended by OpenAI. The ID token stays, so coming back takes one click. */
  tokens: Tokens | null
}
interface AccountFile {
  version: 1
  /** Names this installation to OpenAI. Made once, before the first sign-in. */
  hostId: string
  welcomed: boolean
  /** Most recent first. No secrets, and they outlive a sign-out so an account is not registered twice. */
  registrations: Registration[]
  /** ActiveSession as JSON, sealed. */
  session: string | null
}

/** Electron's safeStorage in the app, a stand-in under test. */
export interface Vault {
  seal(text: string): Promise<string>
  /** null = cannot be read by this user on this computer. */
  open(sealed: string): Promise<string | null>
}

export interface AccessGrant {
  token: string
  clientId: string
}

export interface AccountDeps {
  file: string
  fetch: Fetch
  vault: Vault
  openBrowser(url: string): Promise<void>
  /** Loads the model list with the given way of getting a token. */
  listModels(access: (rejected?: string) => Promise<AccessGrant>): Promise<ChatGptModel[]>
  now(): number
  onChange(view: ChatGptView): void
  /** The signed-in account ended or changed: whatever is running on it must stop. */
  onSwitch(): void
}

export interface ChatGptAccount {
  view(): ChatGptView
  /** Settles when the command is done. What went wrong is in view().notice. */
  run(command: ChatGptCommand): Promise<void>
  /** A token that is good now. `rejected` is one OpenAI just turned down. Throws ChatProblem. */
  access(rejected?: string): Promise<AccessGrant>
  models(): Promise<readonly ChatGptModel[]>
}

const SIGN_IN_TIMEOUT = 10 * 60_000
/** Refresh when less than this is left. */
const MARGIN = 5 * 60_000

function load(file: string): AccountFile {
  try {
    const f = JSON.parse(readFileSync(file, 'utf8')) as AccountFile
    if (f.version === 1 && typeof f.hostId === 'string' && Array.isArray(f.registrations)) return f
  } catch {
    /* first use, or unreadable: start over */
  }
  return { version: 1, hostId: `urn:uuid:${randomUUID()}`, welcomed: false, registrations: [], session: null }
}

export async function openAccount(deps: AccountDeps): Promise<ChatGptAccount> {
  let file = load(deps.file)
  let session: ActiveSession | null = null
  try {
    const text = file.session && (await deps.vault.open(file.session))
    session = text ? (JSON.parse(text) as ActiveSession) : null
  } catch {
    /* sealed on another computer: signed out, accounts kept */
  }
  let busy: ChatGptView['busy'] = null
  let notice: Problem | undefined
  let catalog: ModelCatalog = { state: 'loading' }
  let catalogLoad: Promise<readonly ChatGptModel[]> | null = null
  let refreshing: Promise<void> | null = null
  let attempt: AbortController | null = null
  /** A client ID issued to a sign-in that failed after that point. */
  let unfinished: ClientId | null = null

  const label = (r: Registration): SavedAccount => {
    const twins = file.registrations.filter((x) => x.email === r.email)
    return { clientId: r.clientId, label: `${r.email ?? 'ChatGPT account'}${twins.length > 1 ? ` (added ${new Date(r.addedAt).toISOString().slice(0, 10)})` : ''}` }
  }
  const hasPlan = () => !!session?.tokens?.scopes.includes(PLAN_SCOPE)
  const view = (): ChatGptView => {
    const reg = session && file.registrations.find((r) => r.clientId === session!.clientId)
    const account = reg && label(reg)
    return {
      session: !session || !account ? { state: 'signedOut' } : !session.tokens ? { state: 'expired', account } : !hasPlan() ? { state: 'planOff', account } : { state: 'ready', account, catalog, showWelcome: !file.welcomed },
      busy,
      saved: file.registrations.map(label),
      notice
    }
  }
  const changed = () => deps.onChange(view())
  let written = Promise.resolve()
  /** Settles when what is known now is on disk. One write at a time, so an older session never lands on a newer one. */
  const save = (): Promise<void> =>
    (written = written.then(async () => {
      const current = session
      try {
        const sealed = current && (await deps.vault.seal(JSON.stringify(current)))
        // Changed while it was being sealed: the save of that change is next in line.
        if (session !== current) return
        file = { ...file, session: sealed }
        atomicWrite(deps.file, JSON.stringify(file, null, 1), 0o600)
      } catch {
        notice = problem('notSaved')
      }
    }))

  const refresh = async (): Promise<void> => {
    const from = session!
    try {
      const tokens = await refreshTokens(deps.fetch, from.clientId, from.tokens!, deps.now)
      // Someone signed in or out meanwhile: their session stands.
      if (session !== from) return
      session = { ...from, tokens }
      await save()
    } catch (err) {
      const code = err instanceof OAuthError && err.reason === 'server' ? err.code! : null
      if (!code) throw new ChatProblem(problem(err instanceof OAuthError && err.reason === 'network' ? 'offline' : 'accessRejected'))
      if (!DEAD_REFRESH_CODES.includes(code)) throw new ChatProblem(problem(code === 'invalid_client' ? 'clientRejected' : 'accessRejected', `(${code})`))
      if (session === from) {
        session = { ...from, tokens: null }
        await save()
        changed()
      }
      throw new ChatProblem(problem('expired'))
    }
  }

  const access = async (rejected?: string): Promise<AccessGrant> => {
    for (;;) {
      if (refreshing) await refreshing
      if (!session) throw new ChatProblem(problem('notSignedIn'))
      const { tokens } = session
      if (!tokens) throw new ChatProblem(problem('expired'))
      if (!hasPlan()) throw new ChatProblem(problem('planOff'))
      const left = tokens.expiresAt - deps.now()
      const due = tokens.access === rejected || left <= 0 || (left < MARGIN && !!tokens.refresh && deps.now() >= (tokens.earliestRefreshAt ?? 0))
      if (!due) return { token: tokens.access, clientId: session.clientId }
      if (!tokens.refresh) {
        session = { ...session, tokens: null }
        await save()
        changed()
        throw new ChatProblem(problem('expired'))
      }
      refreshing ??= refresh().finally(() => (refreshing = null))
      await refreshing
      rejected = undefined
    }
  }

  const models = (): Promise<readonly ChatGptModel[]> => {
    if (catalog.state === 'loaded') return Promise.resolve(catalog.models)
    if (catalogLoad) return catalogLoad
    const owner = session?.clientId
    catalog = { state: 'loading' }
    const load = deps.listModels(access).then(
      (list) => {
        if (session?.clientId === owner) catalog = { state: 'loaded', models: list }
        return list
      },
      (err: unknown) => {
        const p = err instanceof ChatProblem ? err.problem : problem('unavailable')
        if (session?.clientId === owner) catalog = { state: 'failed', problem: p }
        throw new ChatProblem(p)
      }
    )
    const mine: typeof load = load.finally(() => {
      if (catalogLoad === mine) catalogLoad = null
      changed()
    })
    return (catalogLoad = mine)
  }
  const loadModels = () => {
    catalog = { state: 'loading' }
    catalogLoad = null
    if (hasPlan()) void models().catch(() => undefined)
  }

  const plan = (choice: SignInChoice): Attempt => {
    if (choice.kind === 'new') return { kind: 'register' }
    if (choice.kind === 'continue' && unfinished) return { kind: 'finish', clientId: unfinished }
    const id = choice.kind === 'saved' ? choice.clientId : (session?.clientId ?? file.registrations[0]?.clientId)
    const reg = file.registrations.find((r) => r.clientId === id)
    if (!reg) return { kind: 'register' }
    return { kind: 'return', clientId: reg.clientId, subject: reg.subject, email: reg.email, idTokenHint: session?.clientId === reg.clientId ? session.idToken : undefined, askConsent: choice.kind === 'enablePlan' }
  }

  const commit = async (r: SignInResult): Promise<void> => {
    const previous = session
    const old = file.registrations.find((x) => x.clientId === r.clientId)
    unfinished = null
    session = { clientId: r.clientId, idToken: r.idToken, tokens: r.tokens }
    file = { ...file, registrations: [{ clientId: r.clientId, subject: r.subject, email: r.email, addedAt: old?.addedAt ?? deps.now() }, ...file.registrations.filter((x) => x.clientId !== r.clientId)] }
    const saved = save()
    deps.onSwitch()
    if (previous?.tokens?.refresh && previous.clientId !== r.clientId) void revoke(deps.fetch, previous.clientId, previous.tokens.refresh)
    if (!hasPlan()) notice = problem('planOff')
    loadModels()
    await saved
  }

  const signIn = async (choice: SignInChoice): Promise<void> => {
    attempt?.abort()
    const mine = (attempt = new AbortController())
    const a = plan(choice)
    const secrets = attemptSecrets()
    busy = 'signingIn'
    changed()
    let timer: NodeJS.Timeout | undefined
    let close = () => {}
    try {
      // OpenAI must see the same installation every time, so the ID is on disk before it is used.
      await save()
      if (mine.signal.aborted) return
      const loop = await listenForCallback(secrets.state)
      close = loop.close
      await deps.openBrowser(authorizeUrl(a, secrets, file.hostId, loop.redirectUri)).catch(() => {
        throw new ChatProblem(problem('browserFailed'))
      })
      const params = await Promise.race([
        loop.callback,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new ChatProblem(problem('timedOut'))), SIGN_IN_TIMEOUT)
          mine.signal.addEventListener('abort', () => reject(new OAuthError('denied', 'cancelled')))
        })
      ])
      const result = await completeSignIn(deps.fetch, a, secrets, loop.redirectUri, params, deps.now)
      if (!mine.signal.aborted) await commit(result)
    } catch (err) {
      if (mine.signal.aborted) return
      if (err instanceof OAuthError && err.issued) unfinished = err.issued
      if (err instanceof ChatProblem) notice = err.problem
      else if (err instanceof OAuthError) notice = problem(err.reason === 'denied' ? 'declined' : err.reason === 'network' ? 'offline' : err.reason === 'wrongAccount' ? 'wrongAccount' : err.code === 'invalid_client' || err.code === 'unauthorized_client' ? 'clientRejected' : 'signInFailed', err.reason === 'invalid' || err.reason === 'server' ? `(${err.code})` : undefined)
      else notice = problem('signInFailed')
    } finally {
      clearTimeout(timer)
      close()
      if (attempt === mine) {
        attempt = null
        busy = null
        changed()
      }
    }
  }

  const signOut = async (): Promise<void> => {
    attempt?.abort()
    deps.onSwitch()
    busy = 'signingOut'
    changed()
    await refreshing?.catch(() => undefined)
    const ending = session
    session = null
    catalog = { state: 'loading' }
    await save()
    const refreshToken = ending?.tokens?.refresh
    if (refreshToken && !(await revoke(deps.fetch, ending.clientId, refreshToken))) notice = problem('revokeUnconfirmed')
    busy = null
    changed()
  }

  if (hasPlan()) queueMicrotask(loadModels)

  return {
    view,
    access,
    models,
    async run(command) {
      notice = undefined
      switch (command.type) {
        case 'signIn':
          return signIn(command.choice)
        case 'cancelSignIn':
          attempt?.abort()
          attempt = null
          busy = null
          return changed()
        case 'signOut':
          return signOut()
        case 'reloadModels':
          loadModels()
          return changed()
        case 'welcomeSeen':
          file = { ...file, welcomed: true }
          await save()
          return changed()
      }
    }
  }
}
