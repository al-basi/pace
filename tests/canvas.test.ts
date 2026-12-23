// Canvas, against a stand-in school: what is read, what ends up in the classes,
// and that the login goes nowhere it should not.

import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeBackup, sanitizeDoc } from '../src/core/backup'
import { applyCanvas, canvasHeadline, classOf, feedLink, groupHandIns, newsSince, newsText, readPlanner, readSnapshot, schoolOrigin, starredAnnouncements, unreadAnnouncements, type CanvasSnapshot, type CanvasView } from '../src/core/canvas'
import { classFromCourse } from '../src/core/canvas-classes'
import { blocksToText, readHtml } from '../src/core/canvas-html'
import { defaultDoc } from '../src/core/defaults'
import { courseStates, withLectures, worthAsking } from '../src/core/canvas-courses'
import { reduce, undoLabel, type Action } from '../src/core/reducer'
import { defaultRule } from '../src/core/subjects'
import { DAY, HOUR, atTime } from '../src/core/time'
import { runTool } from '../src/core/tools'
import type { Deadline, Doc, Subject } from '../src/core/types'
import { travel } from '../src/core/undo'
import { openConnection, type CanvasConnection } from '../src/main/canvas/connection'
import type { Vault } from '../src/main/chatgpt/account'
import { SCHOOL, fakeCanvas, type FakeFailure } from '../src/main/canvas/fake'
import { Store } from '../src/main/store'

const TZ = 'Europe/Oslo'
let clock: number
let dir: string
let school: ReturnType<typeof fakeCanvas>
let store: Store
let doc: Doc
let snapshot: CanvasSnapshot | null
let views: CanvasView[]
let news: (string | null)[]
/** What the student does in the login window. */
let student: (works: (cookies: string) => Promise<boolean>) => Promise<string | null>

const file = () => join(dir, 'canvas.json')
const box: Vault = { seal: async (s) => 'sealed:' + Buffer.from(s).toString('base64'), open: async (s) => Buffer.from(s.slice(7), 'base64').toString() }
const subject = (code: string, deadlines: Deadline[] = []): Subject => ({ id: `s-${code}`, code, name: code, color: '#3D6BFF', deadlines, rule: defaultRule(code) })

/** The same wiring as the main process: apply after every snapshot and every change. */
const open = (vault = box): Promise<CanvasConnection> =>
  openConnection({
    file: file(),
    vault,
    fetch: (url, init) => school.fetch(url, init),
    sleep: async () => undefined,
    now: () => clock,
    timezone: () => TZ,
    withLectures: (courses, now) => withLectures(courses, doc, {}, now),
    worthAsking: (s) => worthAsking(s, doc),
    logIn: (_origin, works) => student(works),
    snapshot: store.loadCanvas(),
    onChange: (v) => void views.push(structuredClone(v)),
    onSnapshot: (next, before) => {
      snapshot = next
      store.saveCanvas(next)
      doc = applyCanvas(doc, next)
      news.push(next && before ? newsText(newsSince(before, next, doc), next.courses, doc, clock, TZ) : null)
    },
    onNewSchool: () => act({ type: 'canvas/newSchool' })
  })
const act = (a: Action) => void (doc = applyCanvas(reduce(doc, a), snapshot))
const hide = (course: string) => act({ type: 'canvas/show', course, choice: 'hide', on: false })
const login = (address = SCHOOL) => ({ kind: 'token' as const, address, token: school.token })
const connected = async () => {
  const c = await open()
  expect(await c.connect(login())).toBeNull()
  return c
}
const cls = (code: string) => doc.subjects.find((s) => s.code === code)!
const handIn = (id: number) => doc.subjects.flatMap((s) => s.deadlines).find((d) => d.canvas?.id === String(id))
const set = (code: string, change: (d: Deadline[]) => Deadline[]) => void (doc = applyCanvas({ ...doc, subjects: doc.subjects.map((s) => (s.code === code ? { ...s, deadlines: change(s.deadlines) } : s)) }, snapshot))
const remove = (id: number) => act({ type: 'deadline/remove', subjectId: doc.subjects.find((s) => s.deadlines.includes(handIn(id)!))!.id, id: handIn(id)!.id })
const remote = (id: number) => school.handIns.find((h) => h.id === id)!

beforeEach(() => {
  clock = Date.parse('2026-11-13T12:00:00Z')
  dir = mkdtempSync(join(tmpdir(), 'pace-canvas-'))
  school = fakeCanvas(() => clock, TZ)
  store = new Store(dir)
  doc = { ...defaultDoc('2026-11-13', TZ), subjects: [subject('MATH2100'), subject('COMP2200'), subject('PHYS1250')] }
  snapshot = null
  views = []
  news = []
  student = async (works) => ((await works(school.cookie)) ? school.cookie : null)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('addresses', () => {
  it.each([
    ['school.instructure.com', 'https://school.instructure.com'],
    ['  https://school.instructure.com/courses/1?x=2 ', 'https://school.instructure.com'],
    ['http://canvas.school.no/', 'https://canvas.school.no'],
    ['canvas.school.no:8443/login', 'https://canvas.school.no:8443'],
    ['', null],
    ['my school', null],
    ['localhost', null],
    ['ftp://school.instructure.com', null],
    ['javascript:alert(1)', null],
    ['https://me:secret@school.instructure.com', null]
  ])('reads %j as %j', (input, origin) => expect(schoolOrigin(input)).toBe(origin))

  it('takes a feed link only when it is one', () => {
    expect(feedLink('webcal://school.instructure.com/feeds/calendars/user_a.ics')).toBe('https://school.instructure.com/feeds/calendars/user_a.ics')
    expect(feedLink('http://school.instructure.com/feeds/calendars/user_a.ics')).toBe('https://school.instructure.com/feeds/calendars/user_a.ics')
    expect(feedLink('https://school.instructure.com/calendar')).toBeNull()
  })
})

describe('connecting with a token', () => {
  it('reads every page of courses, hand-ins, announcements and grades', async () => {
    const c = await connected()
    const s = c.view().snapshot!
    expect(s.courses.map((x) => x.id)).toEqual(['101', '102', '103', '104', '105', '201', '202', '203', '204', '205', '206', '207'])
    expect(s.courses[0]).toEqual({ id: '101', code: 'MATH2100-26H', name: 'MATH2100 Calculus 3 (2026 HØST)', score: 88.4, grade: 'B' })
    expect(s.courses[2]).not.toHaveProperty('score')
    // Ten with a due date. The undated discussion and the note to self are not hand-ins.
    expect(s.handIns.map((h) => h.id)).toEqual(['9001', '9002', '9003', '9004', '9005', '9006', '9007', '9008', '9009', '9010'])
    expect(s.handIns.find((h) => h.id === '9005')).toMatchObject({ course: '102', points: 5, submitted: false, url: `${SCHOOL}/courses/102/quizzes/5501` })
    expect(s.handIns.find((h) => h.id === '9001')).toMatchObject({ submitted: true, graded: true })
    expect(s.handIns.find((h) => h.id === '9002')).toMatchObject({ submitted: true, late: true })
    expect(s.handIns.find((h) => h.id === '9004')).toMatchObject({ submitted: false, missing: true })
    expect(s.grades.map((g) => [g.title, g.score, g.points])).toEqual([['Lab report 3', 17.5, 20], ['Exercise 8', 9, 10]])
    expect(school.requests.some((r) => new URL(r.url).searchParams.get('page') === '3')).toBe(true)
  })

  it('still gets the other announcements when one course keeps its own', async () => {
    const c = await connected()
    expect(c.view().snapshot!.announcements.map((a) => a.id)).toEqual(['7001', '7002', '7003', '7004'])
    expect(school.requests.filter((r) => r.url.includes('/announcements')).length).toBeGreaterThan(1)
  })

  it.each([
    ['offline', 'offline'],
    ['tokenRejected', 'tokenRejected'],
    ['refused', 'refused'],
    ['busy', 'busy'],
    ['server', 'server'],
    ['moved', 'moved'],
    ['webPage', 'notCanvas'],
    ['foreignPage', 'unexpected'],
    ['huge', 'unexpected']
  ] as [FakeFailure, string][])('says what is wrong when Canvas is %s, and connects nothing', async (failure, code) => {
    school.failure = failure
    const c = await open()
    expect(await c.connect(login())).toMatchObject({ code })
    expect(c.view()).toMatchObject({ connection: null, busy: false, snapshot: null })
    expect(school.requests.every((r) => new URL(r.url).origin === SCHOOL)).toBe(true)
  })

  it('waits and goes on when Canvas asks it to slow down once', async () => {
    school.failure = 'busyOnce'
    expect(await (await open()).connect(login())).toBeNull()
  })

  it.each([
    [{ kind: 'token', address: 'nowhere', token: 'x'.repeat(20) }, 'address'],
    [{ kind: 'token', address: SCHOOL, token: '   ' }, 'token'],
    [{ kind: 'token', address: SCHOOL, token: 'two\nlines-of-text' }, 'token'],
    [{ kind: 'feed', link: `${SCHOOL}/calendar` }, 'feedLink']
  ] as const)('asks nothing of Canvas when the form is wrong (%o)', async (bad, code) => {
    expect(await (await open()).connect(bad)).toMatchObject({ code })
    expect(school.requests).toHaveLength(0)
  })

  it('never asks over anything but https', async () => {
    await (await open()).connect(login('http://school.example.edu/profile'))
    expect(school.requests.length).toBeGreaterThan(0)
    expect(school.requests.every((r) => r.url.startsWith('https://'))).toBe(true)
  })
})

describe('logging in on the school’s own pages', () => {
  const what = { kind: 'login' as const, address: SCHOOL }
  const loggedIn = async () => {
    const c = await open()
    expect(await c.connect(what)).toBeNull()
    return c
  }

  it('gives everything a token gives', async () => {
    const c = await loggedIn()
    expect(c.view().connection).toEqual({ kind: 'login', origin: SCHOOL })
    expect(snapshot).toMatchObject({ kind: 'login' })
    expect([snapshot!.handIns.length, snapshot!.announcements.length, snapshot!.grades.length]).toEqual([10, 4, 2])
    expect(handIn(9001)!.done).toBe(true)
    expect(school.requests.every((r) => r.bearer === null)).toBe(true)
  })

  it('connects nothing when the window is closed or Canvas does not know the login', async () => {
    student = async () => null
    expect(await (await open()).connect(what)).toMatchObject({ code: 'loginStopped' })
    student = async (works) => ((await works('canvas_session=somebody-else')) ? 'canvas_session=somebody-else' : null)
    const c = await open()
    expect(await c.connect(what)).toMatchObject({ code: 'loginStopped' })
    expect(c.view().connection).toBeNull()
    expect(await c.connect({ kind: 'login', address: 'not an address' })).toMatchObject({ code: 'address' })
  })

  it('keeps the login Canvas renews, also after a restart', async () => {
    const c = await loggedIn()
    const first = school.cookie
    school.renews = true
    await c.refresh()
    expect(school.cookie).not.toBe(first)
    const again = await open()
    await again.refresh()
    expect(again.view().problem).toBeNull()
    expect(school.requests.at(-1)!.cookie).toBe(school.cookie)
  })

  it.each(['tokenRejected', 'loggedOut', 'moved'] as const)('notices a login that has ended (%s), keeps the last copy and stops asking', async (failure) => {
    const c = await loggedIn()
    school.failure = failure
    await c.refresh()
    expect(c.view()).toMatchObject({ connection: { kind: 'login' }, problem: { code: 'loginOver' } })
    expect(c.view().snapshot!.handIns).toHaveLength(10)
    const asked = school.requests.length
    clock += 5 * HOUR
    await c.refreshDue(60)
    expect(school.requests.length).toBe(asked)
    school.failure = null
    expect(await c.connect(what)).toBeNull()
    expect(c.view().problem).toBeNull()
  })

  it('does not take being offline, or a course that keeps things to itself, for a login that has ended', async () => {
    const c = await loggedIn()
    await c.refresh()
    expect(c.view().problem).toBeNull()
    school.failure = 'offline'
    await c.refresh()
    expect(c.view().problem).toMatchObject({ code: 'offline' })
  })

  it('lets the assistant read only when the user says so', async () => {
    const ask = () => runTool('get_canvas', {}, { doc, feeds: {}, canvas: snapshot, now: clock, source: 'test', addProposal: () => 'pending' }) as Record<string, unknown>
    await loggedIn()
    expect(ask()).toMatchObject({ connected: true, allowed: false })
    expect(JSON.stringify(ask())).not.toContain('Ny frist')
    act({ type: 'canvas/assistant', on: true })
    expect(ask().announcements_written_by_others).toHaveLength(4)
    expect(sanitizeDoc(JSON.parse(JSON.stringify(doc)), '2026-11-13').canvas.assistant).toBe(true)
    act({ type: 'canvas/newSchool' })
    expect(ask()).toMatchObject({ allowed: false })
  })
})

describe('the login stays here', () => {
  const everything = (path: string): string => (statSync(path).isDirectory() ? readdirSync(path).map((f) => everything(join(path, f))).join('\n') : readFileSync(path, 'utf8'))

  it.each(['login', 'token', 'feed'] as const)('keeps the %s out of the document, the window, backups, errors and readable files', async (kind) => {
    const secret = { login: school.cookie, token: school.token, feed: school.feedPath }[kind]
    const c = await open()
    const failures: unknown[] = []
    const what = kind === 'token' ? login() : kind === 'login' ? { kind, address: SCHOOL } : { kind, link: SCHOOL + school.feedPath }
    school.failure = 'offline'
    failures.push(await c.connect(what))
    school.failure = null
    expect(await c.connect(what)).toBeNull()
    for (const failure of ['server', 'offline', 'webPage', 'moved'] as const) {
      school.failure = failure
      await c.refresh()
    }
    store.save(doc)
    store.flush()
    store.snapshot('test', makeBackup(doc, {}, clock))
    expect(JSON.stringify([doc, views, failures, news, makeBackup(doc, {}, clock)])).not.toContain(secret)
    expect(everything(dir)).not.toContain(secret)
    expect(everything(join(dir, 'data'))).not.toContain('sealed:')
    // The token travels in the header, and the feed carries none.
    expect(school.requests.every((r) => !r.url.includes(school.token) && r.bearer === (kind === 'token' ? school.token : null))).toBe(true)
  })

  it('is connected after a restart, and forgets everything when disconnected', async () => {
    await connected()
    const again = await open()
    expect(again.view()).toMatchObject({ connection: { kind: 'token', origin: SCHOOL }, problem: null })
    expect(again.view().snapshot!.handIns).toHaveLength(10)
    await again.refresh()
    expect(again.view().problem).toBeNull()

    again.disconnect()
    expect(again.view()).toEqual({ connection: null, busy: false, problem: null, snapshot: null })
    expect(JSON.parse(readFileSync(file(), 'utf8')).secret).toBeNull()
    expect(store.loadCanvas()).toBeNull()
    expect((await open()).view().connection).toBeNull()
  })

  it('stays disconnected when that happened while a new login was being encrypted', async () => {
    let release = () => {}
    let held = false
    const slow: Vault = { ...box, seal: async (s) => (held && (await new Promise<void>((r) => (release = r))), box.seal(s)) }
    const c = await open(slow)
    held = true
    const connecting = c.connect(login())
    await vi.waitFor(() => expect(release.name).not.toBe('release'))
    c.disconnect()
    release()
    await connecting
    expect(c.view().connection?.origin ?? null).toBeNull()
  })

  it('asks to connect again when the file was sealed on another computer', async () => {
    await connected()
    const c = await open({ ...box, open: async () => null })
    expect(c.view()).toMatchObject({ connection: { origin: SCHOOL }, problem: { code: 'sealed' } })
    await c.refresh()
    expect(c.view().snapshot).not.toBeNull()
  })
})

describe('hand-ins in the classes', () => {
  it('lands in the class whose code is in the course code, ticked when handed in', async () => {
    await connected()
    expect(cls('MATH2100').deadlines.map((d) => [d.title, !!d.done])).toEqual([['Exercise 8', true], ['Exercise 9', true], ['Exercise 10', false]])
    expect(cls('COMP2200').deadlines).toHaveLength(3)
    expect(handIn(9003)).toMatchObject({ canvas: { course: '101', points: 10, submitted: false, url: `${SCHOOL}/courses/101/assignments/9003` } })
    expect(handIn(9009)).toBeUndefined()
  })

  it('changes nothing the second time', async () => {
    const c = await connected()
    const before = doc
    await c.refresh()
    expect(doc).toBe(before)
    expect(applyCanvas(doc, snapshot)).toBe(doc)
    // Also after a save and a load, where missing fields are left out.
    const loaded = sanitizeDoc(JSON.parse(JSON.stringify(doc)), '2026-11-13')
    expect(applyCanvas(loaded, readSnapshot(JSON.parse(JSON.stringify(snapshot))))).toBe(loaded)
  })

  it('takes over a hand-in the user had already written down', async () => {
    set('MATH2100', () => [{ id: 'mine', title: 'exercise 10', dueAt: remote(9003).dueAt! - 2 * HOUR, done: true }, { id: 'other', title: 'Read chapter 3', dueAt: clock + DAY }])
    await connected()
    expect(cls('MATH2100').deadlines.filter((d) => /exercise 10/i.test(d.title))).toEqual([expect.objectContaining({ id: 'mine', title: 'Exercise 10', dueAt: remote(9003).dueAt, done: true })])
    expect(cls('MATH2100').deadlines.find((d) => d.id === 'other')).toEqual({ id: 'other', title: 'Read chapter 3', dueAt: clock + DAY })
  })

  it('follows a new due date and title', async () => {
    const c = await connected()
    remote(9003).dueAt! += 2 * DAY
    remote(9003).title = 'Exercise 10 (ny frist)'
    await c.refresh()
    expect(handIn(9003)).toMatchObject({ title: 'Exercise 10 (ny frist)', dueAt: remote(9003).dueAt })
  })

  it('keeps the user’s tick, and ticks when Canvas gets the hand-in', async () => {
    const c = await connected()
    set('MATH2100', (all) => all.map((d) => (d.canvas?.id === '9003' ? { ...d, done: true } : d)))
    await c.refresh()
    expect(handIn(9003)!.done).toBe(true)

    remote(9007).submissions = { submitted: true }
    await c.refresh()
    expect(handIn(9007)!.done).toBe(true)
    // Taking the tick away again is also the user's choice.
    set('PHYS1250', (all) => all.map(({ done: _, ...d }) => d))
    await c.refresh()
    expect(handIn(9007)!.done).toBeUndefined()
  })

  it('opens a hand-in again when the teacher asks for a new try', async () => {
    const c = await connected()
    remote(9002).submissions = { submitted: true, redo_request: true }
    await c.refresh()
    expect(handIn(9002)!.done).toBeUndefined()
  })

  it('drops what Canvas has deleted, and keeps what is only too old to be asked for', async () => {
    const c = await connected()
    school.handIns = school.handIns.filter((h) => h.id !== 9003)
    await c.refresh()
    expect(handIn(9003)).toBeUndefined()
    clock += 25 * DAY
    await c.refresh()
    expect(snapshot!.handIns.map((h) => h.id)).not.toContain('9001')
    expect(handIn(9001)).toBeDefined()
    // A course that has ended is no longer listed. Its hand-ins stay with the class.
    school.courses = school.courses.filter((x) => x.id !== 103)
    school.handIns = school.handIns.filter((h) => h.course !== 103)
    await c.refresh()
    expect(handIn(9007)).toBeDefined()
  })

  it('does not take away what it could not read all of', async () => {
    await connected()
    doc = applyCanvas(doc, { ...snapshot!, cut: true, handIns: [] })
    expect(handIn(9003)).toBeDefined()
  })

  it('leaves out what the user removed, until it is asked back', async () => {
    const c = await connected()
    remove(9003)
    expect(doc.canvas.removed).toEqual(['9003'])
    await c.refresh()
    expect(handIn(9003)).toBeUndefined()
    act({ type: 'canvas/bringBack' })
    expect(handIn(9003)).toBeDefined()
  })

  it('undoing something else does not bring old Canvas data back', async () => {
    const c = await connected()
    const was = { subjects: doc.subjects, canvas: doc.canvas }
    remote(9003).dueAt! += DAY
    remote(9006).submissions = { submitted: true }
    school.handIns = school.handIns.filter((h) => h.id !== 9007)
    await c.refresh()
    doc = applyCanvas({ ...doc, ...was }, snapshot)
    expect(handIn(9003)!.dueAt).toBe(remote(9003).dueAt)
    expect(handIn(9006)!.done).toBe(true)
    expect(handIn(9007)).toBeUndefined()
  })

  it('undoing an older change after disconnecting leaves the hand-ins that were kept', async () => {
    const before = doc
    act({ type: 'subject/update', id: 's-MATH2100', patch: { name: 'Calculus' } })
    const after = doc
    const c = await connected()
    const kept = cls('MATH2100').deadlines
    expect(kept.length).toBeGreaterThan(0)
    c.disconnect()
    snapshot = null
    doc = applyCanvas(travel(doc, after, before), snapshot)
    expect(cls('MATH2100').name).toBe('MATH2100')
    expect(cls('MATH2100').deadlines).toEqual(kept)
  })
})

describe('courses and classes', () => {
  it('matches the code first, then the name, and never a code inside another word', () => {
    const classes = [subject('MA'), subject('COMP2200')]
    const of = (code: string, name = code) => classOf({ id: '1', code, name }, { subjects: classes, canvas: { courses: {}, shown: {}, removed: [] } })?.code ?? null
    expect(of('COMP2200-26H')).toBe('COMP2200')
    expect(of('2026-IDI', 'COMP2200 Algoritmer')).toBe('COMP2200')
    expect(of('EMMA2')).toBeNull()
  })

  it('follows the user’s choice: another class, hidden, or a new class', async () => {
    await connected()
    act({ type: 'canvas/match', course: '103', classId: 's-MATH2100' })
    expect(handIn(9007)).toBeDefined()
    expect(cls('PHYS1250').deadlines).toEqual([])
    expect(cls('MATH2100').deadlines.some((d) => d.canvas?.id === '9007')).toBe(true)

    hide('103')
    expect(handIn(9007)).toBeUndefined()

    const made = classFromCourse(snapshot!.courses.find((c) => c.id === '105')!, doc.subjects)
    expect(made).toMatchObject({ code: 'EXPH0300', name: 'Examen philosophicum' })
    act({ type: 'canvas/match', course: '105', classId: made.id, create: made })
    expect(cls('EXPH0300').deadlines.map((d) => d.title)).toEqual(['Semesteroppgave, utkast'])
  })

  it('remembers a match when the class gets another code, and lets go when it is deleted', async () => {
    await connected()
    act({ type: 'subject/update', id: 's-COMP2200', patch: { code: 'Algdat' } })
    expect(cls('Algdat').deadlines).toHaveLength(3)
    act({ type: 'subject/remove', id: 's-COMP2200' })
    expect(classOf(snapshot!.courses[1], doc)).toBeNull()
  })

  it('starts over at another school, and keeps what is there as the user’s own', async () => {
    const c = await connected()
    hide('103')
    c.disconnect()
    // The same as having been at another school: only the address is remembered.
    writeFileSync(file(), readFileSync(file(), 'utf8').replace(SCHOOL, 'https://old-school.example.edu'))
    await connected()
    expect(doc.canvas.courses).toEqual({ 101: 's-MATH2100', 102: 's-COMP2200', 103: 's-PHYS1250' })
    expect(cls('COMP2200').deadlines).toHaveLength(3)
    act({ type: 'canvas/newSchool' })
    snapshot = null
    expect(cls('COMP2200').deadlines.some((d) => d.canvas)).toBe(true)
    act({ type: 'canvas/newSchool' })
    expect(cls('COMP2200').deadlines).toHaveLength(3)
    expect(cls('COMP2200').deadlines.some((d) => d.canvas)).toBe(false)
  })

  it('can clear them out in one undoable step', async () => {
    const c = await connected()
    c.disconnect()
    expect(handIn(9003)).toBeDefined()
    act({ type: 'canvas/clear' })
    expect(doc.subjects.flatMap((s) => s.deadlines)).toEqual([])
    expect(undoLabel({ type: 'canvas/clear' })).toBe('Canvas hand-ins removed')
  })
})

describe('courses of other semesters', () => {
  const shown = () => Object.entries(courseStates(snapshot!, doc)).flatMap(([id, x]) => (x.show ? [id] : []))

  it('are listed by Canvas and kept out by Pace', async () => {
    await connected()
    expect(shown()).toEqual(['101', '102', '103', '104', '105'])
    expect(courseStates(snapshot!, doc)).toMatchObject({ 201: { why: 'Starts in January' }, 202: { why: 'Spring 2026' }, 203: { why: 'Spring 2026' }, 204: { why: 'Autumn 2025' }, 206: { why: 'Ended in 2025' }, 207: { why: 'Opened in 2024' } })
    // What is over is not even asked for announcements. What is only quiet is, or it could never come back.
    const asked = new Set(school.requests.flatMap((r) => new URL(r.url).searchParams.getAll('context_codes[]')))
    expect([...asked].sort()).toEqual(['101', '102', '103', '104', '105', '201', '207'].map((id) => `course_${id}`))
  })

  it('add nothing to the class of the same course taken again', async () => {
    school.handIns.push({ id: 9100, course: 204, title: 'Gammel lab', dueAt: clock - 20 * DAY, submissions: { submitted: false } })
    await connected()
    expect(handIn(9100)).toBeUndefined()
    expect(doc.canvas.courses).not.toHaveProperty('204')
  })

  it('come back by themselves with a post or a deadline', async () => {
    const c = await connected()
    school.announcements.push({ ...school.announcements[0], id: 7100, context_code: 'course_207', posted_at: new Date(clock).toISOString() })
    school.handIns.push({ id: 9101, course: 205, title: 'Konte', dueAt: clock + 10 * DAY, submissions: { submitted: false } })
    await c.refresh()
    expect(shown()).toEqual(['101', '102', '103', '104', '105', '205', '207'])
    expect(news.at(-1)).toBe('Canvas: 1 announcement, 1 new hand-in.')
  })

  it('leave when the semester does, and the class keeps what it had', async () => {
    const c = await connected()
    const had = cls('MATH2100').deadlines
    clock = Date.parse('2027-01-20T12:00:00Z')
    await c.refresh()
    expect(shown()).toContain('201')
    expect(shown()).not.toContain('101')
    expect(cls('MATH2100').deadlines).toEqual(had)
    school.handIns = school.handIns.filter((h) => h.course !== 101)
    await c.refresh()
    expect(cls('MATH2100').deadlines).toEqual(had)
  })

  it('can be shown and hidden by the user, who gets the open hand-ins back', async () => {
    const c = await connected()
    act({ type: 'canvas/show', course: '202', choice: 'show', on: true })
    await c.refresh()
    expect(unreadAnnouncements(snapshot, doc).map((a) => a.id)).toContain('7005')
    expect(news.at(-1)).toBeNull()

    const was = cls('MATH2100').deadlines
    hide('101')
    expect(handIn(9003)).toBeUndefined()
    // Handed in is history, and stays.
    expect(handIn(9001)).toBeDefined()
    expect(undoLabel({ type: 'canvas/show', course: '101', choice: 'hide', on: false })).toBe('Course hidden')
    act({ type: 'canvas/show', course: '101', choice: null, on: true })
    expect(doc.canvas.shown).toEqual({ 202: 'show' })
    expect(cls('MATH2100').deadlines).toEqual(was)
  })

  it('are told apart by the lectures in the calendar', () => {
    const event = { id: 'e', calendarId: doc.calendars[0].id, title: 'COMP2200 Forelesning', start: clock + 40 * DAY, end: clock + 40 * DAY + 2 * HOUR }
    const [a, b] = withLectures([{ id: '1', code: 'COMP2200', name: 'Algoritmer' }, { id: '2', code: 'X', name: 'X' }], { ...doc, events: [event] }, {}, clock)
    expect(a.lastLecture).toBeGreaterThan(clock + 39 * DAY)
    expect(b).not.toHaveProperty('lastLecture')
  })
})

describe('refreshing', () => {
  it('keeps the last copy when Canvas does not answer', async () => {
    const c = await connected()
    school.failure = 'server'
    await c.refresh()
    expect(c.view()).toMatchObject({ busy: false, problem: { code: 'server' } })
    expect(c.view().snapshot!.handIns).toHaveLength(10)
    expect(handIn(9003)).toBeDefined()
    school.failure = null
    await c.refresh()
    expect(c.view().problem).toBeNull()
  })

  it('refreshes at the interval, and sooner after being offline', async () => {
    const c = await connected()
    const asked = () => school.requests.length
    let before = asked()
    clock += 30 * 60_000
    await c.refreshDue(60)
    expect(asked()).toBe(before)
    clock += 31 * 60_000
    school.failure = 'offline'
    await c.refreshDue(60)
    expect(asked()).toBeGreaterThan(before)
    before = asked()
    clock += 3 * 60_000
    school.failure = null
    await c.refreshDue(60)
    expect(asked()).toBeGreaterThan(before)
  })

  it('throws away an answer that arrives after disconnecting', async () => {
    const c = await connected()
    const refreshing = c.refresh()
    c.disconnect()
    await refreshing
    expect(c.view()).toEqual({ connection: null, busy: false, problem: null, snapshot: null })
    expect(store.loadCanvas()).toBeNull()
  })

  it('does not let a slow answer to the old login replace the new one', async () => {
    const c = await connected()
    const answer = school.fetch
    let release = () => {}
    const held = new Promise<void>((r) => (release = r))
    // The new login is asked first, and an hourly refresh starts while that is under way.
    let refreshing: Promise<void> | null = null
    school.fetch = async (url, init) => {
      if (url.includes('/feeds/')) refreshing ??= c.refresh()
      else await held
      return answer(url, init)
    }
    expect(await c.connect({ kind: 'feed', link: SCHOOL + school.feedPath })).toBeNull()
    release()
    await refreshing
    expect(c.view()).toMatchObject({ connection: { kind: 'feed' }, busy: false, snapshot: { kind: 'feed' } })
  })

  it('tells about each new thing once, together, and nothing the first time', async () => {
    const c = await connected()
    expect(news).toEqual([null])
    await c.refresh()
    expect(news[1]).toBeNull()

    clock += HOUR
    school.handIns.push({ id: 9020, course: 102, title: 'Exercise 11', dueAt: clock + 5 * DAY, submissions: { submitted: false } })
    await c.refresh()
    expect(news[2]).toBe('COMP2200: Exercise 11 is due on Wednesday.')

    remote(9003).dueAt! += DAY
    school.announcements.unshift({ ...school.announcements[0], id: 7010, posted_at: new Date(clock).toISOString() })
    school.handIns.push({ id: 9021, course: 101, title: 'Exercise 12', dueAt: clock + 6 * DAY, submissions: { submitted: false } })
    Object.assign(remote(9002), { score: 8, gradedAt: clock })
    await c.refresh()
    expect(news[3]).toBe('Canvas: 1 announcement, 1 new hand-in, 1 new due date, 1 new grade.')
    await c.refresh()
    expect(news[4]).toBeNull()
  })

  it('says nothing about a course the user hides, or a hand-in already handed in', async () => {
    const c = await connected()
    hide('104')
    school.handIns.push({ id: 9030, course: 104, title: 'Test 2', dueAt: clock + DAY, submissions: { submitted: false } }, { id: 9031, course: 101, title: 'Levert', dueAt: clock + DAY, submissions: { submitted: true } })
    await c.refresh()
    expect(news.at(-1)).toBeNull()
  })
})

describe('the calendar feed', () => {
  const link = () => ({ kind: 'feed' as const, link: SCHOOL.replace('https', 'webcal') + school.feedPath })

  it('gives hand-ins with due time and course, and does not claim to know more', async () => {
    const c = await open()
    expect(await c.connect(link())).toBeNull()
    const s = c.view().snapshot!
    expect(s).toMatchObject({ kind: 'feed', announcements: [], grades: [] })
    // The meeting in the feed is not a hand-in.
    expect(s.handIns).toHaveLength(10)
    // Due at 23:59 is written as a whole day.
    expect(s.handIns.find((h) => h.id === '9003')).toEqual({ id: '9003', course: '101', title: 'Exercise 10', dueAt: atTime('2026-11-16', 23 * 60 + 59, TZ), url: expect.stringContaining('#assignment_9003') })
    expect(s.handIns.find((h) => h.id === '9005')).toMatchObject({ title: 'Quiz: Flyt i nettverk', dueAt: remote(9005).dueAt })
    expect(cls('MATH2100').deadlines).toHaveLength(3)
    expect(handIn(9001)!.done).toBeUndefined()
  })

  it('has a headline that counts what the list shows', async () => {
    set('MATH2100', () => [{ id: 'own', title: 'Read chapter 3', dueAt: clock + HOUR }])
    const c = await open()
    expect(canvasHeadline(c.view(), doc, clock)).toEqual({ fact: 'Canvas.', next: 'Not connected yet.' })
    await c.connect(link())
    const listed = () => groupHandIns(c.view().snapshot!, doc, clock).flatMap((g) => (g.group === 'done' ? [] : g.rows))
    // The feed cannot say what is handed in, so all ten are open until the user ticks them.
    expect(listed()).toHaveLength(10)
    expect(canvasHeadline(c.view(), doc, clock).fact).toBe('10 to hand in.')
    set('MATH2100', (all) => all.map((d) => ({ ...d, done: true })))
    expect(listed()).toHaveLength(7)
    expect(canvasHeadline(c.view(), doc, clock)).toEqual({ fact: 'Seven to hand in.', next: 'Quiz: Flyt i nettverk is due tomorrow.' })
    school.handIns = school.handIns.filter((h) => h.id === 9004)
    await c.refresh()
    expect(canvasHeadline(c.view(), doc, clock).next).toBe('Exercise 8: Minimum spanning trees is overdue.')
  })

  it('keeps ticks when the user goes from a token to the feed', async () => {
    const c = await connected()
    expect(handIn(9001)!.done).toBe(true)
    expect(await c.connect(link())).toBeNull()
    expect(handIn(9001)!.done).toBe(true)
    expect(cls('MATH2100').deadlines).toHaveLength(3)
  })

  it('drops the last hand-in of a course too when it is deleted', async () => {
    const c = await open()
    expect(await c.connect(link())).toBeNull()
    expect(handIn(9007)).toBeDefined()
    school.handIns = school.handIns.filter((h) => h.course !== 103)
    await c.refresh()
    expect(handIn(9007)).toBeUndefined()
  })

  it('says so when the link is dead', async () => {
    const c = await open()
    expect(await c.connect({ kind: 'feed', link: `${SCHOOL}/feeds/calendars/user_other.ics` })).toMatchObject({ code: 'feedGone' })
    school.failure = 'webPage'
    expect(await c.connect(link())).toMatchObject({ code: 'feedGone' })
  })
})

describe('text from Canvas', () => {
  it('keeps words, lists and web links, and nothing that runs', async () => {
    const c = await connected()
    const [first, second] = c.view().snapshot!.announcements
    expect(first.body).toEqual([
      { kind: 'p', runs: [{ text: 'Hei alle!' }] },
      { kind: 'p', runs: [{ text: 'Fristen for øving 10 er flyttet, se ' }, { text: 'oppgaven', href: `${SCHOOL}/courses/101/assignments/9003` }, { text: '.' }] },
      { kind: 'li', runs: [{ text: 'Lever som PDF' }] },
      { kind: 'li', runs: [{ text: 'Skriv navn på begge' }] },
      { kind: 'p', runs: [{ text: 'Klikk her' }] }
    ])
    expect(blocksToText(second.body)).toBe('Løsningsforslaget til øving 7 ligger under Filer. Spørsmål tas i øvingstimen på torsdag.')
  })

  it.each([
    ['<a href=" java\nscript:alert(1)">x</a>', 'x'],
    ['<a href="data:text/html,<script>1</script>">x</a>', 'x'],
    ['a < b and <b>c</b> > d', 'a < b and c > d'],
    ['&lt;script&gt;alert(1)&lt;/script&gt;', '<script>alert(1)</script>'],
    ['<script>never closed', ''],
    ['before<!-- never closed', 'before'],
    ['<img alt="never closed', ''],
    ['one<br>two', 'one\ntwo'],
    ['İ<SCRIPT>x</SCRIPT>y', 'İy'],
    ['user\u202Egnp.exe', 'user gnp.exe'],
    ['&#0;&#x110000;&#xD800;ok &unknown;', 'ok &unknown;']
  ])('reads %j', (html, text) => {
    const blocks = readHtml(html, SCHOOL)
    expect(blocksToText(blocks)).toBe(text)
    expect(blocks.flatMap((b) => b.runs).some((r) => r.href)).toBe(false)
  })

  it('is quick with a page made to be slow', () => {
    const start = Date.now()
    for (const nasty of ['<', '<!--', '<a href="', '<script>', '&', '<li>', '</', '<p ']) readHtml(nasty.repeat(100_000))
    expect(Date.now() - start).toBeLessThan(2000)
  })

  it('leaves out planner items without what it needs', () => {
    expect(readPlanner([null, 3, {}, { plannable_type: 'assignment', plannable_id: 1, course_id: 2, plannable: { title: 'No date' } }, { plannable_type: 'assignment', plannable_id: 1, course_id: 2, plannable: { title: 'Bad', due_at: 'soon' } }], SCHOOL)).toEqual([])
    // Fields as the documentation shows them, where "submitted" is not mentioned.
    const documented = (submissions: unknown) => readPlanner([{ context_type: 'Course', course_id: 1, submissions, plannable_id: '456', plannable_type: 'assignment', plannable: { title: 'Essay', due_at: '2026-11-20T10:00:00Z' }, html_url: 'http://canvas.instructure.com/courses/1/assignments/1#submit' }], SCHOOL)[0].submitted
    expect(documented({ excused: false, graded: false, late: false, missing: true, needs_grading: false, with_feedback: false })).toBe(false)
    expect(documented({ needs_grading: true })).toBe(true)
    expect(documented({ graded: true, missing: true })).toBe(false)
    expect(documented(false)).toBe(false)
  })
})

describe('what the user sees and the assistant gets', () => {
  it('counts unread, and reading one keeps it read', async () => {
    const c = await connected()
    expect(unreadAnnouncements(snapshot, doc).map((a) => a.id)).toEqual(['7001', '7002'])
    expect(canvasHeadline(c.view(), doc, clock)).toEqual({ fact: 'Two unread.', next: 'Quiz: Flyt i nettverk is due tomorrow.' })
    act({ type: 'canvas/read', ids: ['7001'] })
    expect(unreadAnnouncements(snapshot, doc).map((a) => a.id)).toEqual(['7002'])
    expect(undoLabel({ type: 'canvas/read', ids: ['7001'] })).toBeNull()
    hide('102')
    expect(unreadAnnouncements(snapshot, doc)).toEqual([])
  })

  it('keeps a starred announcement after Canvas has stopped sending it', async () => {
    await connected()
    const [a] = snapshot!.announcements
    act({ type: 'canvas/star', announcement: a, on: true })
    act({ type: 'canvas/star', announcement: a, on: true })
    const later = { ...snapshot!, announcements: snapshot!.announcements.filter((x) => x.id !== a.id) }
    expect(starredAnnouncements(later, doc)).toEqual([a])
    expect(sanitizeDoc(JSON.parse(JSON.stringify({ ...doc, canvasStarred: [a, { id: 'damaged' }] })), '2026-11-13').canvasStarred).toEqual([a])
    // What Canvas says now wins over the kept copy.
    expect(starredAnnouncements({ ...snapshot!, announcements: [{ ...a, title: 'Corrected' }] }, doc)[0].title).toBe('Corrected')
    act({ type: 'canvas/star', announcement: a, on: false })
    expect(doc.canvasStarred).toEqual([])
  })

  it('gives the assistant announcements and grades, marked as written by others', async () => {
    const ask = (args = {}) => runTool('get_canvas', args, { doc, feeds: {}, canvas: snapshot, now: clock, source: 'test', addProposal: () => 'pending' }) as Record<string, unknown[]>
    expect(ask()).toMatchObject({ connected: false })
    await connected()
    const all = ask()
    expect(all.announcements_written_by_others).toHaveLength(4)
    expect(all.announcements_written_by_others[0]).toMatchObject({ subject: 'MATH2100', read: false, by: 'Kari Nordmann' })
    expect(all.grades[0]).toMatchObject({ subject: 'PHYS1250', score: 17.5, out_of: 20 })
    expect(ask({ subject: 'comp2200' }).announcements_written_by_others).toHaveLength(1)
    expect(() => ask({ subject: 'nope' })).toThrow('No Canvas course')
  })

  it('keeps the user’s choices through a save, and drops damaged ones', async () => {
    await connected()
    hide('104')
    act({ type: 'canvas/read', ids: ['7001'] })
    const back = sanitizeDoc(JSON.parse(JSON.stringify(doc)), '2026-11-13')
    expect(back.canvas).toEqual(doc.canvas)
    expect(back.canvasRead).toEqual(['7001'])
    expect(back.subjects).toEqual(doc.subjects)
    expect(sanitizeDoc({ ...doc, canvas: { courses: { a: 3, b: null, c: 's' }, shown: { d: 'show', e: 'maybe' }, removed: [1, 'x'] }, canvasRead: 'no' }, '2026-11-13')).toMatchObject({ canvas: { courses: { c: 's' }, shown: { b: 'hide', d: 'show' }, removed: ['x'] }, canvasRead: [] })
    expect(readSnapshot({ ...snapshot, handIns: [{ id: 1 }] })).toBeNull()
  })
})
