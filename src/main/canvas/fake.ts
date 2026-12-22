// A stand-in school, used by the tests, `npm run selftest` and `npm run
// screenshots`. It answers in the shapes Canvas documents, in short pages, and
// can be told to fail in the ways a real one does.

import { DAY, HOUR, addDays, atTime, dayKey, zonedParts } from '../../core/time'
import type { Fetch } from './client'

export type FakeFailure = 'offline' | 'tokenRejected' | 'loggedOut' | 'refused' | 'busy' | 'busyOnce' | 'server' | 'moved' | 'webPage' | 'foreignPage' | 'huge'

export interface FakeHandIn {
  id: number
  course: number
  title: string
  dueAt: number | null
  points?: number
  type?: 'assignment' | 'quiz' | 'discussion_topic' | 'planner_note' | 'calendar_event'
  /** The id of the quiz or discussion behind it. */
  behind?: number
  submissions?: Record<string, unknown> | false
  score?: number
  gradedAt?: number
}

export const SCHOOL = 'https://school.example.edu'
const PAGE = 4

/** A course as Canvas lists it. Schools leave out most of what would tell old from new. */
export interface FakeCourse {
  id: number
  course_code: string
  name: string
  score?: number
  grade?: string
  concluded?: boolean
  is_favorite?: boolean
  created_at?: string
  start_at?: string
  end_at?: string
  term?: { id: number; name: string; start_at?: string | null; end_at?: string | null }
}


const json = (body: unknown, headers: Record<string, string> = {}, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

export function fakeCanvas(now: () => number = Date.now, tz = 'Europe/Oslo') {
  const today = dayKey(now(), tz)
  const at = (days: number, h = 23, m = 59) => atTime(addDays(today, days), h * 60 + m, tz)
  // Semesters by how far they are from this one, so the school is always in the middle of one.
  const [year, month] = today.split('-').map(Number)
  const semester = (from: number) => {
    const n = year * 2 + (month >= 8 ? 1 : 0) + from
    const [y, half] = [Math.floor(n / 2), n % 2]
    return { short: `${y % 100}${half ? 'H' : 'V'}`, long: `${y} ${half ? 'HØST' : 'VÅR'}` }
  }
  const [last, before, next] = [semester(-1), semester(-2), semester(1)]
  const fake = {
    token: '7~stand-in-token-that-must-never-be-seen',
    /** The login as it is now. Canvas renews it when it is used, and the old one then no longer works here. */
    cookie: 'canvas_session=stand-in-login-that-must-never-be-seen-0',
    /** Set = the next answer renews the login. */
    renews: false,
    feedPath: '/feeds/calendars/user_stand-in-link-that-must-never-be-seen.ics',
    failure: null as FakeFailure | null,
    /** How far the clock of the connection is ahead. */
    later: 0,
    /** Courses that keep their announcements to themselves. */
    silent: new Set<number>([104]),
    courses: [
      { id: 101, course_code: `MATH2100-${semester(0).short}`, name: `MATH2100 Calculus 3 (${semester(0).long})`, score: 88.4, grade: 'B' },
      { id: 102, course_code: 'COMP2200', name: 'Algorithms and data structures', score: 92.5, grade: 'A' },
      { id: 103, course_code: 'PHYS1250 V1', name: 'Physics' },
      { id: 104, course_code: 'HMS0001', name: 'HMS-kurs for laboratoriearbeid' },
      { id: 105, course_code: 'EXPH0300', name: 'EXPH0300 Examen philosophicum' }
    ] as FakeCourse[],
    /** Courses of other semesters. Canvas lists them just the same. */
    otherCourses: [
      { id: 201, course_code: `TDT4180-${next.short}`, name: `TDT4180 Menneske-maskin-interaksjon (${next.long})` },
      { id: 202, course_code: `TDT4100-${last.short}`, name: `TDT4100 Objektorientert programmering (${last.long})`, score: 91, grade: 'A' },
      { id: 203, course_code: 'TMA4245', name: 'TMA4245 Statistikk', term: { id: 8, name: last.long, start_at: null, end_at: null } },
      // The same course as 103, taken a year ago.
      { id: 204, course_code: `PHYS1250-${before.short}`, name: `PHYS1250 Physics (${before.long})` },
      { id: 205, course_code: `MATH1100-${before.short}`, name: `MATH1100 Calculus 1 (${before.long})`, score: 77, grade: 'C' },
      { id: 206, course_code: 'FORKURS', name: 'Forkurs i matematikk', concluded: true, end_at: new Date(now() - 480 * DAY).toISOString() },
      { id: 207, course_code: 'MTDT', name: 'Programside datateknologi', created_at: new Date(now() - 850 * DAY).toISOString(), term: { id: 1, name: 'Default term', start_at: '2015-01-01T00:00:00Z', end_at: null } }
    ] as FakeCourse[],
    handIns: [
      { id: 9001, course: 101, title: 'Exercise 8', dueAt: at(-12), points: 10, submissions: { submitted: true, graded: true, excused: false, late: false, missing: false, needs_grading: false }, score: 9, gradedAt: at(-9, 14, 5) },
      { id: 9002, course: 101, title: 'Exercise 9', dueAt: at(-5), points: 10, submissions: { submitted: true, graded: false, excused: false, late: true, missing: false, needs_grading: true } },
      // The demo week already has this one, typed in by hand.
      { id: 9003, course: 101, title: 'Exercise 10', dueAt: at(3), points: 10, submissions: { submitted: false, graded: false, excused: false, late: false, missing: false, needs_grading: false } },
      { id: 9004, course: 102, title: 'Exercise 8: Minimum spanning trees', dueAt: at(-2), points: 100, submissions: { submitted: false, graded: false, excused: false, late: false, missing: true, needs_grading: false } },
      { id: 9005, course: 102, title: 'Quiz: Flyt i nettverk', dueAt: at(1, 12, 0), points: 5, type: 'quiz', behind: 5501, submissions: { submitted: false, graded: false, excused: false, late: false, missing: false, needs_grading: false } },
      { id: 9006, course: 102, title: 'Exercise 10: Max flow', dueAt: at(12), points: 100, submissions: { submitted: false, graded: false, excused: false, late: false, missing: false, needs_grading: false } },
      { id: 9007, course: 103, title: 'Lab report 5', dueAt: at(6, 16, 0), points: 20, submissions: { submitted: false, graded: false, excused: false, late: false, missing: false, needs_grading: false } },
      { id: 9008, course: 103, title: 'Lab report 3', dueAt: at(-16, 16, 0), points: 20, submissions: { submitted: true, graded: true, excused: false, late: false, missing: false, needs_grading: false }, score: 17.5, gradedAt: at(-1, 9, 30) },
      { id: 9009, course: 104, title: 'Sikkerhetstest', dueAt: at(9, 12, 0), points: 20, submissions: { submitted: false, graded: false, excused: false, late: false, missing: false, needs_grading: false } },
      { id: 9010, course: 105, title: 'Semesteroppgave, utkast', dueAt: at(8, 14, 0), submissions: { submitted: false, graded: false, excused: false, late: false, missing: false, needs_grading: false } },
      { id: 9011, course: 102, title: 'Les kapittel 26', dueAt: null, type: 'discussion_topic', behind: 6601, submissions: false },
      { id: 9012, course: 101, title: 'Husk kalkulator', dueAt: null, type: 'planner_note', submissions: false }
    ] as FakeHandIn[],
    announcements: [
      {
        id: 7001,
        title: 'Ny frist for øving 10',
        context_code: 'course_101',
        posted_at: new Date(now() - 3 * HOUR).toISOString(),
        user_name: 'Kari Nordmann',
        read_state: 'unread',
        html_url: `${SCHOOL}/courses/101/discussion_topics/7001`,
        message:
          '<style>.x{color:red}</style><p>Hei alle!</p><p>Fristen for <strong>&oslash;ving&nbsp;10</strong> er flyttet, se <a href="/courses/101/assignments/9003">oppgaven</a>.</p><ul><li>Lever som PDF</li><li>Skriv navn p&aring; begge</li></ul><script>window.__canvasRan = 1</script><img src=x onerror="window.__canvasRan = 2"><p><a href="javascript:window.__canvasRan=3">Klikk her</a></p>'
      },
      {
        id: 7002,
        title: 'Løsningsforslag til øving 7 <b onclick="x()">ligger ute</b>',
        context_code: 'course_102',
        posted_at: new Date(now() - 28 * HOUR).toISOString(),
        user_name: 'Ola Hansen',
        read_state: 'unread',
        html_url: `${SCHOOL}/courses/102/discussion_topics/7002`,
        message: '<div>Løsningsforslaget til øving 7 ligger under Filer. Spørsmål tas i øvingstimen på torsdag.<!-- <p>ikke vis dette</p> --></div>'
      },
      {
        id: 7003,
        title: 'Labgruppene er klare',
        context_code: 'course_103',
        posted_at: new Date(now() - 6 * DAY).toISOString(),
        user_name: 'Emma Berg',
        read_state: 'read',
        html_url: `${SCHOOL}/courses/103/discussion_topics/7003`,
        message: '<p>Gruppene ligger på siden til laboratoriet.</p>'
      },
      {
        id: 7004,
        title: 'Open help session before the hand-in',
        context_code: 'course_105',
        posted_at: new Date(now() - 9 * DAY).toISOString(),
        user_name: 'Per Lund',
        read_state: 'read',
        html_url: `${SCHOOL}/courses/105/discussion_topics/7004`,
        message: '<p>Kom innom kontoret mellom 10 og 12.</p>'
      },
      {
        id: 7005,
        title: 'Kontinuasjonseksamen',
        context_code: 'course_202',
        posted_at: new Date(now() - 5 * HOUR).toISOString(),
        user_name: 'Nina Dahl',
        read_state: 'unread',
        html_url: `${SCHOOL}/courses/202/discussion_topics/7005`,
        message: '<p>Oppmelding innen fredag.</p>'
      }
    ] as Record<string, unknown>[],
    /** What the app asked for, and with which token or login. */
    requests: [] as { url: string; bearer: string | null; cookie: string | null }[],
    /** Addresses the app opened in the browser. */
    opened: [] as string[],
    /** System notifications the app would have shown. */
    notices: [] as string[],
    fetch: undefined as unknown as Fetch,
    at
  }

  const ical = (): string => {
    const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '')
    const events = fake.handIns.flatMap((h) => {
      const course = fake.courses.find((c) => c.id === h.course)
      if (h.dueAt === null || !course) return []
      const p = zonedParts(h.dueAt, tz)
      const wholeDay = p.h === 23 && p.mi === 59
      return ['BEGIN:VEVENT', `UID:event-assignment-${h.id}`, wholeDay ? `DTSTART;VALUE=DATE:${dayKey(h.dueAt, tz).replace(/-/g, '')}` : `DTSTART:${stamp(h.dueAt)}`, `SUMMARY:${h.title.replace(/,/g, '\\,')} [${course.course_code}]`, `URL;VALUE=URI:${SCHOOL}/calendar?include_contexts=course_${course.id}&month=${p.m}&year=${p.y}#assignment_${h.id}`, 'END:VEVENT']
    })
    const meeting = ['BEGIN:VEVENT', 'UID:event-calendar-event-44', `DTSTART:${stamp(now() + DAY)}`, 'SUMMARY:Spørretime [MATH2100-26H]', 'END:VEVENT']
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Student Canvas', ...events, ...meeting, 'END:VCALENDAR'].join('\r\n')
  }

  const pages = (url: URL, items: unknown[]): Response => {
    const page = Number(url.searchParams.get('page') ?? 1)
    const link = (n: number) => {
      const next = new URL(url)
      next.searchParams.set('page', String(n))
      return `<${fake.failure === 'foreignPage' && n > page ? next.href.replace(SCHOOL, 'https://elsewhere.example.com') : next.href}>`
    }
    const more = page * PAGE < items.length
    return json(items.slice((page - 1) * PAGE, page * PAGE), { LINK: [`${link(page)}; rel="current"`, ...(more ? [`${link(page + 1)}; rel="next"`] : []), `${link(1)}; rel="first"`].join(',') })
  }

  fake.fetch = async (address, init) => {
    const url = new URL(address)
    const bearer = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? null
    const cookie = new Headers(init?.headers).get('cookie')
    fake.requests.push({ url: address, bearer, cookie })
    init?.signal?.throwIfAborted()
    if (url.origin !== SCHOOL || fake.failure === 'offline') throw new TypeError(`fetch failed: ${address}`)
    if (fake.failure === 'busyOnce') {
      fake.failure = null
      return new Response('429 Too Many Requests (Rate Limit Exceeded)', { status: 429 })
    }
    if (fake.failure === 'busy') return new Response('403 Forbidden (Rate Limit Exceeded)', { status: 403 })
    if (fake.failure === 'server') return new Response('<h1>Page Error</h1>', { status: 502 })
    if (fake.failure === 'moved') return new Response(null, { status: 302, headers: { location: 'https://elsewhere.example.com/login' } })
    if (fake.failure === 'webPage') return new Response('<!doctype html><title>Welcome</title>', { headers: { 'content-type': 'text/html' } })
    if (fake.failure === 'huge') return new Response('x', { headers: { 'content-length': '99000000' } })
    if (url.pathname === fake.feedPath) return new Response(ical(), { headers: { 'content-type': 'text/calendar' } })
    if (!url.pathname.startsWith('/api/v1/')) return new Response('Not found', { status: 404 })
    // A login ended in another browser: Canvas leaves the header out.
    if (fake.failure === 'loggedOut') return json({ errors: [{ message: 'An error occurred.', error_code: 'unauthorized' }] }, {}, 401)
    if ((bearer !== fake.token && cookie !== fake.cookie) || fake.failure === 'tokenRejected') return json({ errors: [{ message: 'Invalid access token.' }] }, { 'WWW-Authenticate': 'Bearer realm="canvas-lms"' }, 401)
    if (fake.failure === 'refused') return json({ status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] }, {}, 403)

    if (fake.renews && cookie) {
      fake.renews = false
      fake.cookie = fake.cookie.replace(/\d+$/, (n) => String(Number(n) + 1))
      const answer = await fake.fetch(address, { ...init, headers: { cookie: fake.cookie } })
      answer.headers.append('set-cookie', `${fake.cookie}; path=/; secure; HttpOnly`)
      answer.headers.append('set-cookie', 'something_else=1; path=/')
      return answer
    }

    const q = url.searchParams
    const range = (ms: number) => ms >= Date.parse(q.get('start_date') ?? '') && ms <= Date.parse(q.get('end_date') ?? '')
    switch (url.pathname.slice('/api/v1/'.length)) {
      case 'users/self':
        return json({ id: '1', name: 'Student' })
      case 'courses':
        return pages(url, [
          ...[...fake.courses, ...fake.otherCourses].map(({ score, grade, ...c }) => ({ ...c, id: String(c.id), workflow_state: 'available', enrollments: [{ type: 'student', enrollment_state: 'active', ...(q.getAll('include[]').includes('total_scores') ? { computed_current_score: score ?? null, computed_current_grade: grade ?? null } : {}) }] })),
          { id: '199', access_restricted_by_date: true }
        ])
      case 'planner/items':
        return pages(
          url,
          fake.handIns
            .filter((h) => h.dueAt === null || range(h.dueAt))
            .map((h) => ({
              context_type: 'Course',
              course_id: String(h.course),
              plannable_id: String(h.behind ?? h.id),
              plannable_type: h.type ?? 'assignment',
              planner_override: null,
              submissions: h.submissions ?? false,
              plannable: { id: String(h.behind ?? h.id), title: h.title, ...(h.dueAt === null ? { todo_date: new Date(now()).toISOString() } : { due_at: new Date(h.dueAt).toISOString(), points_possible: h.points ?? null, ...(h.behind ? { assignment_id: String(h.id) } : {}) }) },
              html_url: `/courses/${h.course}/${h.type === 'quiz' ? 'quizzes' : 'assignments'}/${h.behind ?? h.id}`
            }))
        )
      case 'announcements': {
        const asked = q.getAll('context_codes[]')
        if (asked.some((c) => fake.silent.has(Number(c.slice(7))))) return json({ status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] }, {}, 401)
        return pages(url, fake.announcements.filter((a) => asked.includes(String(a.context_code)) && range(Date.parse(String(a.posted_at)))))
      }
      case 'users/self/graded_submissions':
        return pages(
          url,
          fake.handIns.filter((h) => h.gradedAt).map((h) => ({ assignment_id: String(h.id), score: h.score, grade: String(h.score), graded_at: new Date(h.gradedAt!).toISOString(), workflow_state: 'graded', assignment: { id: String(h.id), course_id: String(h.course), name: h.title, points_possible: h.points, html_url: `${SCHOOL}/courses/${h.course}/assignments/${h.id}` } }))
        )
    }
    return new Response('Not found', { status: 404 })
  }
  return fake
}
