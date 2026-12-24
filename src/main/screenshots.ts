// `npm run screenshots`: starts the app off-screen with demo data in a temporary
// data folder, walks through the main views in different looks and writes the
// pictures the README uses to docs/screenshots. To check the design, set
// PACE_SHOTS to a folder and get every picture there.

import type { BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildOccurrences } from '../core/occurrences'
import { planStudySessions } from '../core/planner'
import type { Action } from '../core/reducer'
import { DAY, addDays, atTime, dayKey, dayStart, startOfWeek } from '../core/time'
import { newId } from '../core/util'
import type { Doc, Feeds } from '../core/types'
import type { fakeCanvas } from './canvas/fake'
import type { fakeOpenAi } from './chatgpt/fake'
import { classShots } from './screenshots-classes'
import { homeShots } from './screenshots-home'

interface Hooks {
  dispatch(action: Action): void
  getDoc(): Doc
  getFeeds(): Feeds
  /** The stand-in for OpenAI. Nothing here reaches the real one. */
  openAi: ReturnType<typeof fakeOpenAi>
  school: ReturnType<typeof fakeCanvas>
}

const README = new Set(['home', 'home-dusk', 'home-light', 'week', 'month', 'classes', 'notes', 'chat-proposal', 'look'])

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function runScreenshots(win: BrowserWindow, { dispatch, getDoc, getFeeds, openAi, school }: Hooks): Promise<void> {
  const out = join(process.env.PACE_SHOTS ?? join(process.cwd(), 'docs', 'screenshots'))
  mkdirSync(out, { recursive: true })
  win.setContentSize(1480, 920)
  await new Promise<void>((resolve) => win.webContents.once('did-finish-load', () => resolve()))
  await wait(2500)

  const shot = async (name: string) => {
    if (!process.env.PACE_SHOTS && !README.has(name)) return
    // What the last step said about itself is no part of the screen.
    await win.webContents.executeJavaScript(`document.querySelectorAll('.toast button:last-child').forEach((b) => b.click())`)
    await wait(700)
    const image = await win.webContents.capturePage()
    writeFileSync(join(out, `${name}.jpg`), image.toJPEG(84))
    console.log('wrote', name)
  }

  if (process.argv.includes('--part=home')) return homeShots({ win, dispatch, getDoc, shot })

  const click = async (selector: string) => {
    const rect = await win.webContents.executeJavaScript(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + Math.min(r.width / 2, 30), y: r.top + Math.min(r.height / 2, 14) } : null })()`)
    if (!rect) return console.log('not found:', selector)
    const at = { x: Math.round(rect.x), y: Math.round(rect.y) }
    win.webContents.sendInputEvent({ type: 'mouseMove', ...at })
    win.webContents.sendInputEvent({ type: 'mouseDown', ...at, button: 'left', clickCount: 1 })
    win.webContents.sendInputEvent({ type: 'mouseUp', ...at, button: 'left', clickCount: 1 })
    await wait(350)
  }
  const key = async (keyCode: string) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
    await wait(300)
  }
  const type = async (text: string) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(300)
  }

  const tz = getDoc().settings.timezone
  const now = Date.now()
  const today = dayKey(now, tz)
  const nextMonday = addDays(startOfWeek(today, 1), 7)

  const js = (code: string) => win.webContents.executeJavaScript(code)
  const clickText = (selector: string, text: string) => js(`[...document.querySelectorAll(${JSON.stringify(selector)})].find((b) => b.textContent.includes(${JSON.stringify(text)}))?.click()`)
  const go = (patch: Extract<Action, { type: 'ui/update' }>['patch']) => dispatch({ type: 'ui/update', patch })
  const look = (patch: Partial<Doc['settings']['look']>, theme: 'dark' | 'light' = 'dark') => dispatch({ type: 'settings/update', patch: { theme, look: { ...getDoc().settings.look, ...patch } } })

  // ---- Canvas, against the stand-in school ----
  const canvasShots = async () => {
    // Eight courses at once is about as many as a student takes.
    const extra = [['COMP2410', 'Computer networks'], ['COMP2450', 'Databases'], ['ECON1010', 'Economics']]
    extra.forEach(([code, name], i) => {
      const id = 106 + i
      school.courses.push({ id, course_code: code, name: `${code} ${name}`, score: 84 + i * 3, grade: 'B' })
      school.handIns.push({ id: 9200 + i, course: id, title: ['Lab 4: Wireshark', 'Prosjekt, del 2', 'Case 3: Investering'][i], dueAt: school.at(4 + i * 2), points: 20, submissions: { submitted: false } })
      school.announcements.push({ ...school.announcements[2], id: 7200 + i, title: ['Lab 4 kan gjøres hjemme', 'Prosjektgrupper for siste del', 'Gjesteforelesning er lagt ut'][i], context_code: `course_${id}`, read_state: i ? 'unread' : 'read' })
    })
    go({ screen: 'canvas' })
    await shot('canvas-connect')
    look({}, 'light')
    await shot('canvas-connect-light')
    look({}, 'dark')
    await clickText('.cv-connect .segmented button', 'Calendar feed')
    await shot('canvas-connect-feed')
    await clickText('.cv-connect .segmented button', 'Access token')
    await wait(200)
    await click('.cv-connect input[name="address"]')
    await type('school.example.edu')
    await click('.cv-connect input[name="secret"]')
    await type('not-the-token')
    await clickText('.cv-connect footer .btn', 'Connect')
    await wait(500)
    await shot('canvas-refused')
    await js(`document.querySelector('.cv-connect input[name="secret"]').select()`)
    await type(school.token)
    await clickText('.cv-connect footer .btn', 'Connect')
    await wait(1200)
    await shot('canvas')
    await click('.cv-star')
    await click('.cv-group.overdue .cv-more')
    await click('.cv-note .cv-main')
    await clickText('.cv-more', 'Done')
    await shot('canvas-open')
    await click('.cv-others .cv-more')
    await js(`document.querySelector('.cv-courses .cv-row:not(.open) .cv-hide').focus()`)
    await shot('canvas-courses')
    await click('.cv-others .cv-more')
    await click('.cv-panel[aria-label="To hand in"] .cv-filter button')
    await click('.cv-starred')
    await shot('canvas-filtered')
    await click('.cv-panel[aria-label="To hand in"] .cv-filter button')
    await click('.cv-starred')
    look({}, 'light')
    await shot('canvas-light')
    look({ scene: 'plain' }, 'light')
    await shot('canvas-plain-light')
    look({ scene: 'dawn' }, 'dark')
    school.failure = 'tokenRejected'
    await click('.cv-refresh')
    await wait(500)
    await click('.cv-disconnect')
    await shot('canvas-problem')
    await key('Escape')
    school.failure = null
    go({ dockOpen: true })
    await shot('canvas-chat')
    go({ dockOpen: false })
    win.setContentSize(1000, 680)
    await wait(400)
    await shot('small-canvas')
    win.setContentSize(1480, 920)
    await wait(400)
    await click('.rail [aria-label="Settings"]')
    await clickText('.settings-nav button', 'Calendars')
    await js(`document.querySelector('.cv-status').scrollIntoView({ block: 'center' })`)
    await shot('canvas-settings')
    await key('Escape')
    go({ screen: 'canvas' })
    await wait(300)
    await click('.cv-disconnect')
    await clickText('.menu button', 'Keep the hand-ins')
    await wait(300)
    await clickText('.cv-connect .segmented button', 'Calendar feed')
    await wait(200)
    await click('.cv-connect input[name="secret"]')
    await type(`https://school.example.edu${school.feedPath}`)
    await clickText('.cv-connect footer .btn', 'Connect')
    await wait(1200)
    await shot('canvas-feed')
    go({ screen: 'dashboard' })
    await shot('canvas-home')
  }
  if (process.argv.includes('--part=canvas')) return canvasShots()

  // A plan for next week from the built-in planner, given to the stand-in for OpenAI as its answer.
  const doc = getDoc()
  const occurrences = buildOccurrences(doc, getFeeds(), { from: now - 300 * DAY, to: now + 300 * DAY, includeHidden: true })
  const plan = planStudySessions({ doc, occurrences, from: dayStart(nextMonday, tz), to: dayStart(addDays(nextMonday, 7), tz), now })
  const changes = plan.changes.flatMap((c) => (c.op === 'create_event' ? [{ op: c.op, title: c.title, start: new Date(c.start).toISOString(), end: new Date(c.end).toISOString() }] : []))

  // Earlier conversations, so the chat has something to go back to.
  const talk = (daysAgo: number, asked: string, answered: string) => {
    const at = now - daysAgo * DAY
    const conversationId = `shots-${daysAgo}`
    dispatch({ type: 'chat/add', conversationId, message: { id: `${conversationId}-q`, role: 'user', text: asked, at } })
    dispatch({ type: 'chat/add', conversationId, message: { id: `${conversationId}-a`, role: 'assistant', text: answered, at: at + 20_000 } })
  }
  talk(23, 'What should I read before the physics lab?', 'Chapter 7 covers it.')
  talk(9, 'Plan for my exam in Calculus 3', 'Start with Laplace transforms.')
  talk(4, 'Move my run to Sunday', 'Done.')
  talk(2, 'When do I have two free hours?', 'Friday from 14:15.')
  talk(1, 'I was sick yesterday, move what I missed', 'Nothing left to move.')
  dispatch({ type: 'chat/open', conversationId: null })

  // ---- The three screens, in each scene ----
  await shot('home')
  for (const scene of ['dusk', 'blue', 'night', 'plain'] as const) {
    look({ scene })
    await shot(`home-${scene}`)
  }
  look({ scene: 'dawn' }, 'light')
  await shot('home-light')
  go({ screen: 'calendar', view: 'week', date: nextMonday })
  await shot('week-light')
  look({}, 'dark')
  await shot('week')
  for (const view of ['month', 'day', 'agenda'] as const) {
    go({ view, date: view === 'day' ? addDays(nextMonday, 1) : today })
    await shot(view)
  }

  // ---- A full week: bars across days, an exam, short events and six at once ----
  if (process.env.PACE_SHOTS) {
    const monday = addDays(nextMonday, 14)
    const [first, second] = doc.subjects
    const calendarId = doc.calendars.find((c) => c.kind === 'local')!.id
    const timed = (title: string, day: number, from: number, to: number) => ({ id: newId(), calendarId, title, start: atTime(addDays(monday, day), from, tz), end: atTime(addDays(monday, day), to, tz) })
    const events = [
      { id: newId(), calendarId, title: 'Cabin trip', start: 0, end: 0, allDay: true, date: addDays(monday, 1), endDate: addDays(monday, 4) },
      timed('Call the bank', 5, 17 * 60, 17 * 60 + 5),
      timed('Dinner', 5, 17 * 60 + 5, 18 * 60 + 5),
      ...Array.from({ length: 6 }, (_, i) => timed(`Group ${i + 1}`, 6, 600 + i * 10, 720))
    ]
    dispatch({ type: 'event/addMany', events })
    const handIn = { id: newId(), title: 'Exercise 11', dueAt: atTime(addDays(monday, 3), 1439, tz) }
    dispatch({ type: 'deadline/add', subjectId: first.id, deadline: handIn })
    dispatch({ type: 'subject/update', id: second.id, patch: { examAt: atTime(addDays(monday, 3), 540, tz) } })
    for (const theme of ['dark', 'light'] as const) {
      look({}, theme)
      for (const view of ['week', 'month', 'agenda'] as const) {
        go({ view, date: monday })
        await shot(`full-${view}-${theme}`)
      }
      go({ view: 'day', date: addDays(monday, 6) })
      await shot(`full-day-${theme}`)
      go({ view: 'month', date: monday })
      await wait(300)
      await click(`.month-cell[data-day="${addDays(monday, 3)}"] .daynum`)
      await shot(`full-day-panel-${theme}`)
      await key('Escape')
    }
    look({}, 'dark')
    for (const e of events) dispatch({ type: 'event/remove', id: e.id })
    dispatch({ type: 'deadline/remove', subjectId: first.id, id: handIn.id })
    dispatch({ type: 'subject/update', id: second.id, patch: { examAt: second.examAt } })
  }
  go({ screen: 'classes' })
  await shot('classes')
  go({ screen: 'notes' })
  await wait(1500)
  await shot('notes')

  // ---- What opens on top ----
  go({ screen: 'dashboard' })
  await wait(300)
  await clickText('.top-actions .btn', 'Arrange')
  await shot('home-arrange')
  await key('Escape')
  await click('.look-btn')
  await shot('look')
  await key('Escape')
  go({ screen: 'calendar', view: 'month', date: today })
  await wait(300)
  await click('.month-cell.today')
  await shot('day-panel')
  await key('Escape')
  go({ view: 'week', date: nextMonday, sidebarOpen: true })
  await wait(300)
  await shot('sidebar')
  await click('.side-subject button')
  await shot('subject-page')
  await key('Escape')
  go({ sidebarOpen: false })
  await wait(300)
  await click('.ev.readonly')
  await shot('panel-lecture')
  await key('Escape')
  await click('.quick-btn')
  await shot('quick-add-help')
  await type('Math exercise fri 14-16')
  await shot('quick-add')
  await key('Escape')
  await click('.quick-btn')
  await type('MATH2100 øving hver mandag 14-16 til 1. mai')
  await shot('quick-add-repeat')
  look({}, 'light')
  await shot('quick-add-repeat-light')
  look({}, 'dark')
  await key('Escape')
  go({ viewId: getDoc().views[0].id })
  await wait(300)
  await click('.quick-btn')
  await type('Party fredag 22-02 #events')
  await shot('quick-add-hidden')
  await key('Escape')
  go({ viewId: null, view: 'month', date: today })
  await wait(400)
  await click('.month-cell.today')
  await js(`document.querySelector('.peek-add input').focus()`)
  await type('Ski trip 27.12-30.12 #events')
  await shot('day-panel-add')
  look({}, 'light')
  await shot('day-panel-add-light')
  look({}, 'dark')
  await key('Escape')
  go({ view: 'week', date: nextMonday })

  // ---- The assistant ----
  go({ dockOpen: true })
  await shot('chat-connect')
  await clickText('.connect button', 'Continue with ChatGPT')
  await wait(1200)
  await clickText('.connect button', 'Got it')
  await shot('chat-clean')
  await click('.chat-title')
  await shot('chat-list')
  look({ scene: 'dawn' }, 'light')
  await shot('chat-list-light')
  await key('Escape')
  await shot('chat-clean-light')
  look({}, 'dark')
  go({ sidebarOpen: true })
  await shot('both-week')
  for (const [screen, name] of [['dashboard', 'both-home'], ['classes', 'both-classes']] as const) {
    go({ screen })
    await shot(name)
  }
  win.setContentSize(1100, 720)
  await shot('both-small-classes')
  go({ screen: 'dashboard' })
  await shot('both-small-home')
  go({ screen: 'calendar' })
  await shot('both-small-week')
  go({ dockOpen: false })
  await shot('side-small-week')
  win.setContentSize(1480, 920)
  go({ dockOpen: true, sidebarOpen: false })
  await wait(500)
  await click('.model-btn')
  await shot('chat-models')
  await key('Escape')
  openAi.replies.push({ say: 'I looked at your week. ', call: [{ name: 'propose_changes', args: { rationale: plan.rationale, changes } }] }, { say: plan.rationale })
  await js(`document.querySelector('.composer textarea').focus()`)
  await type('Plan the week so I catch up on lectures. I work, and I see a doctor on Tuesday.')
  await key('Enter')
  await wait(3000)
  await shot('chat-proposal')
  await click('.chat-title')
  await key('Down')
  await shot('chat-list-waiting')
  await key('Escape')
  look({ scene: 'plain' }, 'light')
  await shot('chat-proposal-light')
  look({ scene: 'dawn' }, 'dark')
  await clickText('.compare button', 'Current')
  await shot('proposal-compare')
  await clickText('.compare button', 'Suggested')
  openAi.replies.push({ status: 429, code: 'subscription_sharing_usage_limit_exceeded' })
  await js(`document.querySelector('.composer textarea').focus()`)
  await type('And Friday?')
  await key('Enter')
  await wait(1200)
  await shot('chat-limit')
  go({ dockOpen: false })

  // ---- Settings ----
  await click('.rail [aria-label="Settings"]')
  await shot('settings-general')
  for (const tab of ['Classes', 'Planning', 'Assistant', 'Data', 'Calendars']) {
    await clickText('.settings-nav button', tab)
    await shot(`settings-${tab.toLowerCase().split(' ')[0]}`)
  }
  await key('Escape')

  // ---- Classes ----
  if (process.env.PACE_SHOTS) await classShots({ win, dispatch, getDoc, shot, click, key, type, js })
  await canvasShots()

  // ---- Small window ----
  win.setContentSize(1000, 680)
  go({ screen: 'dashboard' })
  await shot('small-home')
  go({ screen: 'calendar', view: 'week', dockOpen: true })
  await shot('small-week')
}
