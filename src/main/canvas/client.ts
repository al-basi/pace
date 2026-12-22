// Asking Canvas. Only GET requests, only over https, and only to the school's
// own address. A redirect is never followed, because it would take the token
// or the private link with it. Errors carry a code and nothing from the request.

import { canvasProblem, readAnnouncements, readCourses, readFeedHandIns, readGrades, readPlanner, type CanvasCourse, type CanvasProblemCode, type CanvasSnapshot } from '../../core/canvas'
import { parseIcs } from '../../core/ical'
import { DAY } from '../../core/time'
import { USER_AGENT } from '../feeds'

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export interface ClientDeps {
  fetch: Fetch
  sleep(ms: number): Promise<void>
  now(): number
  /** Adds what the user's calendar knows about each course. */
  withLectures(courses: CanvasCourse[], now: number): CanvasCourse[]
  /** The courses to ask for announcements. `snapshot` has none yet. */
  worthAsking(snapshot: CanvasSnapshot): CanvasCourse[]
}

export class CanvasError extends Error {
  constructor(readonly code: CanvasProblemCode) {
    super(canvasProblem(code).text)
  }
}

const TIMEOUT = 25_000
const MAX_BYTES = 8_000_000
const PAGE_SIZE = 100
const MAX_PAGES = 30
/** How long to wait when Canvas asks us to slow down, once per try. */
const WAITS = [2_000, 8_000]

/** The same reach as Canvas's own calendar feed. */
const BACK = 30 * DAY
const AHEAD = 366 * DAY
const ANNOUNCEMENTS_BACK = 60 * DAY
/** Canvas writes no more than this many hand-ins in a feed. */
const FEED_LIMIT = 1000

async function readText(res: Response): Promise<string> {
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new CanvasError('unexpected')
  if (!res.body) return ''
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > MAX_BYTES) {
      void reader.cancel().catch(() => undefined)
      throw new CanvasError('unexpected')
    }
    text += decoder.decode(value, { stream: true })
  }
}

interface Answer {
  status: number
  text: string
  headers: Headers
}

async function get(deps: ClientDeps, url: string, headers: Record<string, string>, signal: AbortSignal): Promise<Answer> {
  for (let tries = 0; ; tries++) {
    const limit = AbortSignal.timeout(TIMEOUT)
    let answer: Answer
    try {
      const res = await deps.fetch(url, { headers: { ...headers, 'User-Agent': USER_AGENT }, redirect: 'manual', signal: AbortSignal.any([signal, limit]) })
      answer = { status: res.type === 'opaqueredirect' ? 302 : res.status, text: await readText(res), headers: res.headers }
    } catch (err) {
      if (err instanceof CanvasError) throw err
      // Whatever went wrong below this may quote the address, so it stops here.
      throw new CanvasError('offline')
    }
    // Canvas documents 429, and older versions answer 403 with these words.
    const slowDown = answer.status === 429 || (answer.status === 403 && /rate limit exceeded/i.test(answer.text))
    if (!slowDown) return answer
    if (tries >= WAITS.length) throw new CanvasError('busy')
    await deps.sleep(WAITS[tries])
    if (signal.aborted) throw new CanvasError('offline')
  }
}

function nextPage(link: string | null, origin: string): string | null {
  for (const part of (link ?? '').split(/,\s*(?=<)/)) {
    const m = /^\s*<([^>]+)>\s*;(.*)$/s.exec(part)
    if (!m || !/\brel="?next"?/i.test(m[2])) continue
    let url: URL
    try {
      url = new URL(m[1], origin)
    } catch {
      throw new CanvasError('unexpected')
    }
    // Leaving the page out would look like everything on it had been deleted.
    if (url.origin !== origin) throw new CanvasError('unexpected')
    return url.href
  }
  return null
}

/** What is shown to Canvas with every request. Canvas renews the cookies of a login as it goes. */
export type CanvasKey = { kind: 'token'; token: string } | { kind: 'login'; cookies: string }

const credentials = (key: CanvasKey): Record<string, string> => (key.kind === 'token' ? { Authorization: `Bearer ${key.token}` } : { Cookie: key.cookies })

/** The Cookie header after an answer that carried new cookies. */
export function renewCookies(cookies: string, setCookies: string[]): string {
  const jar = new Map(cookies.split('; ').map((c): [string, string] => [c.slice(0, c.indexOf('=')), c]))
  for (const line of setCookies) {
    const pair = line.split(';', 1)[0].trim()
    const name = pair.slice(0, pair.indexOf('='))
    // Only what we were given at login. An empty one is Canvas taking it back.
    if (!jar.has(name)) continue
    if (pair.endsWith('=')) jar.delete(name)
    else jar.set(name, pair)
  }
  return [...jar.values()].join('; ')
}

const whoAmI = (deps: ClientDeps, origin: string, cookies: string, signal: AbortSignal) => get(deps, `${origin}/api/v1/users/self`, { Cookie: cookies, Accept: 'application/json' }, signal)

export async function isLoggedIn(deps: ClientDeps, origin: string, cookies: string, signal: AbortSignal): Promise<boolean> {
  try {
    return (await whoAmI(deps, origin, cookies, signal)).status === 200
  } catch {
    return false
  }
}

/** Canvas says no to this one thing. The rest may still work. */
class Denied extends Error {}

export async function fetchWithKey(deps: ClientDeps, origin: string, key: CanvasKey, signal: AbortSignal): Promise<CanvasSnapshot> {
  // Ids can be larger than a JavaScript number holds, so Canvas is asked to write them as text.
  const over = key.kind === 'token' ? 'tokenRejected' : 'loginOver'

  const list = async (path: string, params: [string, string][], maxPages = MAX_PAGES): Promise<{ items: unknown[]; cut: boolean }> => {
    const items: unknown[] = []
    let url: string | null = `${origin}/api/v1/${path}?${new URLSearchParams([...params, ['per_page', String(PAGE_SIZE)]])}`
    // One request at a time: that is what keeps Canvas from asking us to slow down.
    for (let page = 0; url; page++) {
      if (page >= maxPages) return { items, cut: true }
      const { status, text, headers: got } = await get(deps, url, { ...credentials(key), Accept: 'application/json+canvas-string-ids' }, signal)
      if (status >= 300 && status < 400) throw new CanvasError(key.kind === 'token' ? 'moved' : 'loginOver')
      // Canvas also answers 401 for "not yours to see". A dead key comes with this header.
      if (status === 401 && got.has('www-authenticate')) throw new CanvasError(over)
      // A login that was ended in another browser comes without it, so then Canvas is asked who this is.
      if (status === 401 && key.kind === 'login' && (await whoAmI(deps, origin, key.cookies, signal)).status !== 200) throw new CanvasError(over)
      // Never from a refusal: that carries the cookies of somebody who is not logged in.
      if (status === 200 && key.kind === 'login') key.cookies = renewCookies(key.cookies, got.getSetCookie())
      if (status === 401 || status === 403) throw new Denied()
      if (status === 404) throw new CanvasError('notCanvas')
      if (status >= 500) throw new CanvasError('server')
      let json: unknown
      try {
        json = JSON.parse(text)
      } catch {
        throw new CanvasError(page ? 'unexpected' : 'notCanvas')
      }
      if (status !== 200 || !Array.isArray(json)) throw new CanvasError('unexpected')
      items.push(...json)
      url = nextPage(got.get('link'), origin)
    }
    return { items, cut: false }
  }
  const optional = async (what: Promise<{ items: unknown[] }>): Promise<unknown[] | null> => {
    try {
      return (await what).items
    } catch (err) {
      if (err instanceof Denied || (err instanceof CanvasError && err.code === 'notCanvas')) return null
      throw err
    }
  }

  const now = deps.now()
  const day = (ms: number) => new Date(ms).toISOString()
  const [from, to] = [now - BACK, now + AHEAD]
  try {
    // "active" is the enrollment, not the course: old courses nobody closed are here too, and Pace picks.
    const facts = ['total_scores', 'term', 'concluded', 'favorites'].map((f): [string, string] => ['include[]', f])
    const courses = deps.withLectures(readCourses((await list('courses', [['enrollment_state', 'active'], ...facts])).items), now)
    const planner = await list('planner/items', [['start_date', day(from)], ['end_date', day(to)]])

    const announcementsOf = (ids: string[]) =>
      optional(list('announcements', [...ids.map((id): [string, string] => ['context_codes[]', `course_${id}`]), ['start_date', day(now - ANNOUNCEMENTS_BACK)], ['end_date', day(now + DAY)]], 10))
    const draft: CanvasSnapshot = { version: 1, kind: key.kind, fetchedAt: now, from, to, ...(planner.cut ? { cut: true } : {}), courses, handIns: readPlanner(planner.items, origin), announcements: [], grades: [] }
    const asked = deps.worthAsking(draft)
    let announcements: unknown[] = []
    if (asked.length) {
      const all = await announcementsOf(asked.map((c) => c.id))
      // One course that keeps its announcements to itself makes the whole question fail.
      if (all) announcements = all
      else for (const c of asked) announcements.push(...((await announcementsOf([c.id])) ?? []))
    }
    const grades = (await optional(list('users/self/graded_submissions', [['include[]', 'assignment'], ['only_current_enrollments', 'true']], 5))) ?? []

    return {
      ...draft,
      asked: asked.map((c) => c.id),
      announcements: readAnnouncements(announcements, origin).sort((a, b) => b.postedAt - a.postedAt),
      grades: readGrades(grades, origin).sort((a, b) => b.gradedAt - a.gradedAt)
    }
  } catch (err) {
    throw err instanceof Denied ? new CanvasError('refused') : err
  }
}

export async function fetchWithFeed(deps: ClientDeps, link: string, tz: string, signal: AbortSignal): Promise<CanvasSnapshot> {
  const { status, text } = await get(deps, link, { Accept: 'text/calendar' }, signal)
  if (status >= 500) throw new CanvasError('server')
  if (status !== 200) throw new CanvasError('feedGone')
  const now = deps.now()
  let feed
  try {
    feed = parseIcs(text)
  } catch {
    throw new CanvasError('feedGone')
  }
  const { courses, handIns } = readFeedHandIns(feed, tz)
  return { version: 1, kind: 'feed', fetchedAt: now, from: now - BACK + DAY, to: now + AHEAD - DAY, ...(feed.events.length >= FEED_LIMIT ? { cut: true } : {}), courses: deps.withLectures(courses, now), handIns, announcements: [], grades: [] }
}
