// Fetching subscribed calendars. A failed fetch never replaces the last good copy.

import { keepIds } from '../core/feed-ids'
import { parseIcs } from '../core/ical'
import { codesOf, nameLinks, notAsked, timetableLinks } from '../core/timetable'
import type { FeedData, Subject } from '../core/types'

export const USER_AGENT = 'Pace (study calendar)'

export function normalizeUrl(input: string): string {
  const url = input.trim().replace(/^webcals?:\/\//i, 'https://')
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('That does not look like a link. Paste the full iCal address, starting with https://')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Only http(s) and webcal links are supported.')
  // TimeEdit has the calendar next to the page a student copies the address of.
  if (/(^|\.)timeedit\.net$/.test(parsed.hostname)) parsed.pathname = parsed.pathname.replace(/(\/ri[^/]*)\.html$/, '$1.ics')
  return parsed.toString()
}

/** The server is there and says no: a term that is over, or not out yet. */
class Refused extends Error {}

/** The calendar behind a link, with the ids it had the last time. */
export const fetchLink = async (url: string, now: number, last?: FeedData, ask: typeof fetch = fetch): Promise<FeedData> => keepIds(await fetchFeed(url, now, ask), last)

/**
 * The timetable of the classes. A school hands out only the terms that are on, so one it says no to
 * keeps what the last copy had. A term that fails any other way fails them all, and nothing changes.
 */
export async function fetchSchool(school: string, subjects: Subject[], today: string, now: number, last?: FeedData, ask: typeof fetch = fetch): Promise<FeedData> {
  const links = timetableLinks(school, codesOf(subjects), today)
  const parts = await Promise.all(links.map((url) => fetchFeed(url, now, ask).then((feed) => ({ term: new URL(url).searchParams.get('sem')!, feed }), (err) => {
    if (err instanceof Refused) return null
    throw err
  })))
  const got = parts.filter((p) => p !== null)
  if (links.length && !got.length) throw new Refused('The school has not put out the timetable for this term yet.')
  // Two terms can both have the week between them.
  const events = [...new Map(got.flatMap((p) => p.feed.events).map((e) => [`${e.uid}::${JSON.stringify(e.recurrenceId ?? '')}`, e])).values()]
  const kept = last ? notAsked(last, subjects, got.map((p) => p.term)) : []
  const held = new Set(kept)
  const timezone = got.find((p) => p.feed.timezone)?.feed.timezone ?? last?.timezone
  const fresh = keepIds({ events, fetchedAt: now, ...(timezone ? { timezone } : {}) }, last && { ...last, events: last.events.filter((e) => !held.has(e)) })
  const has = new Set(fresh.events.map((e) => e.uid))
  return { ...fresh, events: [...fresh.events, ...kept.filter((e) => !has.has(e.uid))] }
}

/** What the school calls the classes. The file with the lectures has only the codes. */
export async function fetchNames(school: string, codes: string[], today: string, ask: typeof fetch = fetch): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  for (const url of nameLinks(school, today)) {
    if (codes.every((c) => names.has(c))) break
    const res = await ask(url, { signal: AbortSignal.timeout(25_000), headers: { Accept: 'application/json', 'User-Agent': USER_AGENT } })
    // No list for a term is an answer. "Not now" is not.
    if (res.status >= 500 || res.status === 429 || res.status === 408) throw new Error(`The server answered ${res.status}.`)
    const list: unknown = res.ok ? await res.json() : []
    for (const c of Array.isArray(list) ? list : []) {
      const [id, name] = [String(c?.id).toUpperCase(), typeof c?.name === 'string' ? c.name.trim().slice(0, 200) : '']
      if (name && codes.includes(id) && !names.has(id)) names.set(id, name)
    }
  }
  return names
}

export async function fetchFeed(url: string, now: number, ask: typeof fetch = fetch): Promise<FeedData> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25_000)
  let text: string
  try {
    const res = await ask(normalizeUrl(url), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { Accept: 'text/calendar, text/plain;q=0.8, */*;q=0.5', 'User-Agent': USER_AGENT }
    })
    if (!res.ok) throw new (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429 ? Refused : Error)(`The server answered ${res.status}${res.status === 404 ? ' (not found). Check that the link is complete' : ''}.`)
    text = await res.text()
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('The calendar server did not answer in time.')
    if (err instanceof TypeError) throw new Error('Could not reach the calendar server. Check your internet connection and the link.')
    throw err
  } finally {
    clearTimeout(timer)
  }
  return readFeed(text, now)
}

export function readFeed(text: string, now: number): FeedData {
  let feed: FeedData
  try {
    feed = parseIcs(text)
  } catch {
    const looksLikeHtml = /^\s*<(!doctype|html)/i.test(text)
    throw new Error(
      looksLikeHtml
        ? 'The link returned a web page, not a calendar. For Google Calendar, use "Secret address in iCal format" from the calendar settings.'
        : 'This is not an iCalendar (.ics) file.'
    )
  }
  return { ...feed, fetchedAt: now }
}
