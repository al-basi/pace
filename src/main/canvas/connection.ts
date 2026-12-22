// The connection to the school's Canvas. The only code that reads or writes
// canvas.json, and the only place the token or the feed link lives.
//
// The file sits beside data/, never inside it, so no backup or snapshot can
// contain it, and the secret in it is encrypted with the system's key store.

import { readFileSync, rmSync } from 'node:fs'
import { canvasProblem, feedLink, isCanvasKind, schoolOrigin, type CanvasKind, type CanvasLogin, type CanvasProblem, type CanvasSnapshot, type CanvasView } from '../../core/canvas'
import { MIN } from '../../core/time'
import type { Vault } from '../chatgpt/account'
import { atomicWrite } from '../store'
import { CanvasError, fetchWithFeed, fetchWithKey, isLoggedIn, type CanvasKey, type ClientDeps } from './client'

interface ConnectionFile {
  version: 1
  /** Outlives the connection, so coming back to another school is noticed. */
  origin: string
  kind: CanvasKind
  /** The cookies of the login, the token or the feed link, sealed. null = disconnected. */
  secret: string | null
}

export interface ConnectionDeps extends ClientDeps {
  file: string
  vault: Vault
  timezone(): string
  /** Lets the student log in on the school's own pages. null = the window was closed. */
  logIn(origin: string, works: (cookies: string) => Promise<boolean>, signal: AbortSignal): Promise<string | null>
  /** The last snapshot, from the data folder. */
  snapshot: CanvasSnapshot | null
  onChange(view: CanvasView): void
  /** `before` is null the first time after connecting: everything is new then, and nothing is news. */
  onSnapshot(snapshot: CanvasSnapshot | null, before: CanvasSnapshot | null): void
  onNewSchool(): void
}

export interface CanvasConnection {
  view(): CanvasView
  /** Tries the login before it replaces what is there. */
  connect(login: CanvasLogin): Promise<CanvasProblem | null>
  refresh(): Promise<void>
  /** Refreshes when the last try is older than this. */
  refreshDue(minutes: number): Promise<void>
  disconnect(): void
}

function load(file: string): ConnectionFile | null {
  try {
    const f = JSON.parse(readFileSync(file, 'utf8')) as ConnectionFile
    return f.version === 1 && typeof f.origin === 'string' && isCanvasKind(f.kind) ? f : null
  } catch {
    return null
  }
}

export async function openConnection(deps: ConnectionDeps): Promise<CanvasConnection> {
  let file = load(deps.file)
  let secret: string | null = null
  let problem: CanvasProblem | null = null
  if (file?.secret) {
    try {
      secret = await deps.vault.open(file.secret)
    } catch {
      /* sealed for another user or computer */
    }
    if (!secret) problem = canvasProblem('sealed')
  }
  let snapshot = file?.secret ? deps.snapshot : null
  let busy = false
  let lastTry = 0
  let running: Promise<void> | null = null
  /** Stops what is on its way for a connection that has ended. */
  let stop = new AbortController()

  const view = (): CanvasView => ({ connection: file?.secret ? { kind: file.kind, origin: file.origin } : null, busy, problem, snapshot })
  const changed = () => deps.onChange(view())
  /** The snapshot, and the secret as it is after asking. */
  const ask = async (kind: CanvasKind, origin: string, secret: string, signal: AbortSignal): Promise<[CanvasSnapshot, string]> => {
    if (kind === 'feed') return [await fetchWithFeed(deps, secret, deps.timezone(), signal), secret]
    const key: CanvasKey = kind === 'token' ? { kind, token: secret } : { kind, cookies: secret }
    return [await fetchWithKey(deps, origin, key, signal), key.kind === 'login' ? key.cookies : secret]
  }
  const reason = (err: unknown): CanvasProblem => canvasProblem(err instanceof CanvasError ? err.code : 'unexpected')

  const save = (next: ConnectionFile): boolean => {
    try {
      atomicWrite(deps.file, JSON.stringify(next, null, 1), 0o600)
      return true
    } catch {
      return false
    }
  }

  const refresh = async (): Promise<void> => {
    if (!file?.secret || !secret) return
    const { signal } = stop
    const asked = file
    // A new login may have taken over while Canvas was answering the old one.
    const ended = () => signal.aborted || file !== asked
    busy = true
    lastTry = deps.now()
    changed()
    try {
      const [next, renewed] = await ask(file.kind, file.origin, secret, signal)
      if (ended()) return
      if (renewed !== secret) {
        const sealed = await deps.vault.seal(renewed)
        if (ended()) return
        secret = renewed
        file.secret = sealed
        save(file)
      }
      const before = snapshot
      snapshot = next
      problem = null
      deps.onSnapshot(next, before)
    } catch (err) {
      // The last snapshot stays: old news is better than an empty page.
      if (!ended()) problem = reason(err)
    } finally {
      if (!ended()) {
        busy = false
        changed()
      }
    }
  }

  const self: CanvasConnection = {
    view,
    async connect(login) {
      let key = login.kind === 'token' ? login.token.trim() : login.kind === 'feed' ? feedLink(login.link) : null
      const origin = schoolOrigin(login.kind === 'feed' ? (key ?? '') : login.address)
      if (login.kind !== 'feed' && !origin) return canvasProblem('address')
      if (!origin || (!key && login.kind !== 'login')) return canvasProblem(login.kind === 'token' ? 'token' : 'feedLink')
      // Anything else cannot be put in a request header.
      if (login.kind === 'token' && !/^[\x21-\x7e]{8,512}$/.test(key!)) return canvasProblem('token')

      stop.abort()
      const { signal } = (stop = new AbortController())
      busy = true
      changed()
      try {
        key ??= await deps.logIn(origin, (cookies) => isLoggedIn(deps, origin, cookies, signal), signal)
        if (signal.aborted) return null
        if (!key) return canvasProblem('loginStopped')
        const [first, renewed] = await ask(login.kind, origin, key, signal)
        if (signal.aborted) return null
        const next: ConnectionFile = { version: 1, origin, kind: login.kind, secret: await deps.vault.seal(renewed) }
        if (signal.aborted) return null
        if (!save(next)) return canvasProblem('notSaved')
        if (file && file.origin !== origin) deps.onNewSchool()
        file = next
        secret = renewed
        snapshot = first
        problem = null
        lastTry = deps.now()
        deps.onSnapshot(first, null)
        return null
      } catch (err) {
        return signal.aborted ? null : reason(err)
      } finally {
        if (!signal.aborted) {
          busy = false
          changed()
        }
      }
    },
    refresh: () => (running ??= refresh().finally(() => (running = null))),
    async refreshDue(minutes) {
      // Only the user can log in again. Asking every hour until then is of no use to anyone.
      if (problem?.code === 'loginOver') return
      // Being offline passes quickly, so that is tried again soon.
      const wait = problem?.code === 'offline' ? Math.min(minutes, 2) : minutes
      if (deps.now() - lastTry >= wait * MIN) await self.refresh()
    },
    disconnect() {
      stop.abort()
      stop = new AbortController()
      if (!file) {
        busy = false
        return changed()
      }
      const over = { ...file, secret: null }
      // A file that cannot be written must not keep the login either.
      if (!save(over)) rmSync(deps.file, { force: true })
      file = over
      secret = null
      snapshot = null
      problem = null
      busy = false
      deps.onSnapshot(null, null)
      changed()
    }
  }
  return self
}
