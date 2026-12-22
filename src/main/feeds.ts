// Fetching subscribed calendars. A failed fetch never replaces the last good copy.

import { parseIcs } from '../core/ical'
import type { FeedData } from '../core/types'

export const USER_AGENT = 'Chroniq (study calendar)'

export function normalizeUrl(input: string): string {
  const url = input.trim().replace(/^webcals?:\/\//i, 'https://')
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('That does not look like a link. Paste the full iCal address, starting with https://')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Only http(s) and webcal links are supported.')
  return parsed.toString()
}

export async function fetchFeed(url: string, now: number): Promise<FeedData> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25_000)
  let text: string
  try {
    const res = await fetch(normalizeUrl(url), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { Accept: 'text/calendar, text/plain;q=0.8, */*;q=0.5', 'User-Agent': USER_AGENT }
    })
    if (!res.ok) throw new Error(`The server answered ${res.status}${res.status === 404 ? ' (not found). Check that the link is complete' : ''}.`)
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
