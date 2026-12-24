// Which reminders fall due between two moments. The clock and the notifications live in main.

import { shortName } from './subjects'
import { attended, keyOf, nextOf, waitingFor, type NextOf } from './moments'
import type { buildOccurrences } from './occurrences'
import { DAY, HOUR, MIN, dayKey, diffDays, fmtDayLong, fmtTime } from './time'
import type { Doc, Occurrence } from './types'
import { inAny } from './views'

type Occurrences = ReturnType<typeof buildOccurrences>

export interface Reminder {
  /** When it should be shown. */
  at: number
  title: string
  body: string
  /** The day to open when it is clicked. */
  day: string
}

/** A notification has room for a line or three under the time. */
const few = (titles: string[]): string[] => (titles.length > 3 ? [...titles.slice(0, 2), `and ${titles.length - 2} more`] : titles)

/** Long leads are rounded down to what people say: "in 2 days", "tomorrow", "in 3 hours". */
function away(from: number, to: number, tz: string): string {
  const days = diffDays(dayKey(from, tz), dayKey(to, tz))
  if (to - from >= 12 * HOUR && days > 0) return days === 1 ? 'tomorrow' : `in ${days} days`
  const minutes = Math.round((to - from) / MIN)
  if (minutes < 1) return 'now'
  if (minutes < 90) return minutes === 1 ? 'in 1 minute' : `in ${minutes} minutes`
  return `in ${Math.round(minutes / 60)} hours`
}

/** The longest lead that can be chosen, so callers know how far ahead to look. */
export const LONGEST_LEAD = 7 * DAY

/**
 * Reminders due after `after` and no later than `now`. Things that have already
 * started are left out: after a night of sleep, yesterday's lectures are not news.
 */
export function remindersDue(doc: Doc, occurrences: Occurrences, after: number, now: number): Reminder[] {
  const { timezone: tz, hour12, reminders } = doc.settings
  const out: (Reminder & { start: number })[] = []
  const add = (lead: number | null, start: number, title: string, body: string[], bring: string[] = []) => {
    if (lead === null) return
    const at = start - lead * MIN
    if (at <= after || at > now || (start < now && lead > 0)) return
    out.push({ at, start, title, body: [body.filter(Boolean).join(', '), ...bring].join('\n'), day: dayKey(start, tz) })
  }
  const shown = new Set(doc.calendars.filter((c) => c.visible).map((c) => c.id))
  const hidden = new Map(doc.subjects.map((s) => [s.id, s.hide ?? []]))
  // What waits for an event is said with it: that is the moment it was kept for. Which event
  // is the next of its kind is worked out once per kind, not once per event and to-do.
  const mine = attended(occurrences, doc.calendars, doc.subjects)
  const known = new Map<string, Occurrence | undefined>()
  const upcoming: NextOf = (m) => {
    const k = keyOf(m)
    if (!known.has(k)) known.set(k, nextOf(m, mine, now))
    return known.get(k)
  }
  for (const o of occurrences) {
    if (o.allDay || o.done || !inAny(shown, o) || (o.subjectId && hidden.get(o.subjectId)?.includes(o.category))) continue
    add(reminders.events, o.start, o.label, [`${fmtTime(o.start, tz, hour12)} to ${fmtTime(o.end, tz, hour12)}`, away(now, o.start, tz), o.location ?? ''], few(waitingFor(o, doc.todos, upcoming).map((x) => x.title)))
  }
  for (const s of doc.subjects) {
    if (s.archived) continue
    const when = (at: number) => `${fmtDayLong(dayKey(at, tz))} at ${fmtTime(at, tz, hour12)}`
    if (s.examAt) add(reminders.exams, s.examAt, `${shortName(s)} exam ${away(now, s.examAt, tz)}`, [when(s.examAt)])
    for (const d of s.deadlines) if (!d.done) add(reminders.handIns, d.dueAt, `${shortName(s)} ${d.title} is due ${away(now, d.dueAt, tz)}`, [when(d.dueAt)])
  }
  return out.sort((a, b) => a.start - b.start).map(({ start: _, ...r }) => r)
}

/** Many at once, such as after a weekend asleep, become one message. */
export function bundle(list: Reminder[]): Reminder[] {
  if (list.length <= 3) return list
  return [{ ...list[0], title: `${list.length} things coming up`, body: list.slice(0, 4).map((r) => r.title).join('\n') + (list.length > 4 ? `\nand ${list.length - 4} more` : '') }]
}
