// A stand-in for the schools' timetables, used by the tests and the screenshots. It answers as TP
// does: every group of a class, an empty calendar for a code it does not know, a no for a term that
// is over, new ids each time, and a list of every class with its name.

import { demoIcs, demoNames } from '../core/demo'
import { expandFeed } from '../core/feed'
import { parseIcs } from '../core/ical'
import { DAY } from '../core/time'

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '')

export const fakeTimetable: typeof fetch = async (input) => {
  const url = new URL(String(input))
  if (url.hostname !== 'tp.educloud.no') throw new TypeError('The tests stay off the net.')
  if (url.pathname.endsWith('/info.php')) return Response.json(Object.entries(demoNames).map(([id, name]) => ({ id, name })))
  const codes = url.searchParams.getAll('id[]')
  const now = Date.now()
  // Only the term that is on and the next, once that is out: the rest is refused, as the schools do.
  const [sem, year, month] = [url.searchParams.get('sem')!, new Date(now).getUTCFullYear() % 100, new Date(now).getUTCMonth()]
  const open = month >= 6 ? [`${year}h`, ...(month >= 10 ? [`${year + 1}v`] : [])] : [`${year}v`]
  if (!open.includes(sem)) return new Response('iCalendar feed for past semesters/dates not supported', { status: 400 })
  const all = expandFeed({ ...parseIcs(demoIcs(now, 'Europe/Oslo').timetable), fetchedAt: now }, now - 120 * DAY, now + 120 * DAY, 'Europe/Oslo')
  const mine = all
    .filter((o) => codes.some((c) => o.summary.startsWith(`${c} `)))
    .flatMap((o) => {
      const code = o.summary.split(' ')[0]
      const kind = o.summary.split(' - ').at(-1)!
      if (!/exercise/i.test(kind)) return [{ ...o, summary: `${code} ${kind} 1 \\n${kind}` }]
      return [1, 2, 3].map((n) => ({ ...o, summary: `${code} Group ${n} \\nExercise class`, start: o.start + (n - 1) * 60 * 60_000, end: o.end + (n - 1) * 60 * 60_000 }))
    })
    // Each term is asked for by itself.
    .filter((o) => `${new Date(o.start).getUTCFullYear() % 100}${new Date(o.start).getUTCMonth() >= 6 ? 'h' : 'v'}` === sem)
  const body = mine.map((o, i) => ['BEGIN:VEVENT', `UID:${i}${Math.random().toString(16).slice(2)}`, `DTSTART:${stamp(o.start)}`, `DTEND:${stamp(o.end)}`, `LOCATION:${o.location ?? ''}`, `SUMMARY:${o.summary}`, 'END:VEVENT'].join('\r\n'))
  return new Response(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UiO//TP', ...body, 'END:VCALENDAR'].join('\r\n'), { headers: { 'content-type': 'text/calendar' } })
}
