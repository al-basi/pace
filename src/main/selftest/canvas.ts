// Canvas, against a stand-in school.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DAY } from '../../core/time'
import { SCHOOL } from '../canvas/fake'
import type { Driver } from './driver'

export async function canvas({ win, dispatch, getDoc, school, userData, js, key, wait, has, until, press, check }: Driver): Promise<void> {
  const type = async (selector: string, text: string) => {
    await js(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select() })()`)
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(200)
  }
  // A form is sent by the character Enter makes, which a bare key press leaves out.
  const enter = async () => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
    win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
    await wait(300)
  }
  const choose = async (course: string, value: string) => {
    await js(`(() => {
      const select = document.querySelector('.cv-courses select[aria-label*=${JSON.stringify(course)}]')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(value)})
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await wait(300)
  }
  const handIn = (id: number) => getDoc().subjects.flatMap((s) => s.deadlines).find((d) => d.canvas?.id === String(id))
  const imported = () => getDoc().subjects.flatMap((s) => s.deadlines).filter((d) => d.canvas).length
  const undoText = () => js<string>(`document.querySelector('.rail [aria-label^="Undo"], .rail [aria-label^="Nothing to undo"]').title`)
  const refresh = async () => {
    const asked = school.requests.length
    await press('.cv-refresh')
    await until(async () => school.requests.length > asked && !(await has('.cv-refresh.spin')))
    await wait(200)
  }
  const [address, secret] = ['.cv-connect input[name="address"]', '.cv-connect input[name="secret"]']

  // ---- Connecting ----
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard', dockOpen: false } })
  await key('4')
  check('4 opens Canvas, which asks to connect and shows nothing made up', (await has('.cv-connect h2', 'Connect Canvas')) && !(await has('.cv')) && !(await has('.rail-count')))
  await press('.cv-connect .segmented button', 'Calendar feed')
  check('the calendar feed says what it leaves out', await has('.cv-connect p', 'No announcements, no grades'))
  await type(address, 'school.example.edu')
  await press('.cv-connect li button', 'Open Canvas calendar')
  await press('.cv-connect .segmented button', 'Access token')
  await press('.cv-connect li button', 'Open Canvas settings')
  check('the buttons open the right pages of the user’s own Canvas', school.opened.join() === `${SCHOOL}/calendar,${SCHOOL}/profile/settings`, school.opened.join())
  await type(secret, 'not-the-token')
  await enter()
  check('a wrong token is explained and connects nothing', (await until(() => has('.cv-connect [role="alert"]', 'did not accept the token'))) && imported() === 0)

  const undoBefore = await undoText()
  await type(secret, school.token)
  await enter()
  check('Enter connects, and hand-ins land in their classes', (await until(() => has('.cv h2', 'To hand in'))) && getDoc().subjects.find((s) => s.code === 'MATH2100')!.deadlines.some((d) => d.canvas?.id === '9003'))
  check('what is handed in is ticked, the rest is not', handIn(9001)?.done === true && !handIn(9006)?.done)
  check('hand-ins, announcements and grades are on the screen', (await has('.cv-group', 'Quiz: Flyt i nettverk')) && (await has('.cv-note', 'Ny frist for øving 10')) && (await has('.cv-side', '17.5 of 20')))
  check('the first time tells nothing and is not something to undo', !school.notices.length && (await undoText()) === undoBefore)
  check('the button in the rail counts the unread', (await has('.rail-count', '2')) && (await has('.rail [aria-label="Canvas, 2 unread"]')))

  // ---- Using it ----
  await js(`document.querySelector('.cv-row [aria-label="Mark Øving 10: Maks-flyt as handed in"]').click()`)
  await wait(300)
  check('ticking a hand-in here ticks it in the class', handIn(9006)?.done === true)
  await key('Z', ['control'])
  check('and undo takes the tick back, with Canvas still there', !handIn(9006)?.done && imported() > 0 && !!handIn(9003))

  await press('.cv-note .cv-main', 'Ny frist for øving 10')
  check('an announcement opens in place and is read', (await has('.cv-note.open .cv-text:not([hidden])', 'Lever som PDF')) && (await has('.rail-count', '1')))
  check('nothing in it runs, and a script link is only words', (await js<unknown>('window.__canvasRan')) === undefined && !(await has('.cv-text a', 'Klikk her')) && (await has('.cv-text', 'Klikk her')))
  await press('.cv-text a', 'oppgaven')
  check('its links open in the browser', school.opened.at(-1) === `${SCHOOL}/courses/101/assignments/9003` && win.webContents.getURL().includes('index.html'))
  await js(`document.querySelector('.cv-read').click()`)
  await wait(300)
  check('mark as read clears the count without opening it', !(await has('.rail-count')) && (await js<number>(`document.querySelectorAll('.cv-note.open').length`)) === 1)
  await js(`document.querySelector('[aria-label="Open Quiz: Flyt i nettverk in Canvas"]').click()`)
  await wait(200)
  check('a hand-in opens in Canvas', school.opened.at(-1) === `${SCHOOL}/courses/102/quizzes/5501`)
  await js(`document.querySelector('[aria-label="Plan time for Quiz: Flyt i nettverk"]').click()`)
  await wait(400)
  check('Plan asks the assistant about that hand-in', getDoc().ui.dockOpen && (await js<boolean>(`document.querySelector('.chat').textContent.includes('Plan time for Quiz') || (document.querySelector('.composer textarea')?.value ?? '').includes('Plan time for Quiz')`)))
  dispatch({ type: 'ui/update', patch: { dockOpen: false } })
  await wait(300)

  await choose('EXPH0300', 'create')
  check('a course can become a class, with its hand-ins', getDoc().subjects.some((s) => s.code === 'EXPH0300' && s.deadlines.some((d) => d.canvas?.id === '9010')))
  await choose('HMS-kurs', 'ignore')
  check('an ignored course is gone from the list', !(await has('.cv-group', 'Sikkerhetstest')))

  // ---- News ----
  school.handIns.push({ id: 9050, course: 102, title: 'Øving 11', dueAt: Date.now() + 4 * DAY, submissions: { submitted: false } })
  for (const id of [7050, 7051]) school.announcements.unshift({ ...school.announcements[0], id, title: `Beskjed ${id}`, posted_at: new Date().toISOString(), read_state: 'unread' })
  await refresh()
  check('news is told once, together', school.notices.join() === 'Canvas: 2 announcements, 1 new hand-in.' && (await has('.toast', '2 announcements')), school.notices.join(' | '))
  await refresh()
  check('and not again', school.notices.length === 1)
  await press('.cv-panel header .btn', 'Mark all as read')
  check('all can be marked as read', !(await has('.rail-count')))

  const s = getDoc().subjects.find((x) => x.code === 'COMP2200')!
  dispatch({ type: 'subject/update', id: s.id, patch: { deadlines: s.deadlines.filter((d) => d.canvas?.id !== '9050') } })
  await refresh()
  check('a hand-in the user removed stays away', !handIn(9050))
  await press('.cv-panel .link', 'Bring back')
  check('until it is brought back', !!handIn(9050))

  dispatch({ type: 'subject/update', id: s.id, patch: { totalLectures: 99 } })
  const moved = school.handIns.find((h) => h.id === 9006)!
  moved.dueAt! += 2 * DAY
  await refresh()
  await key('Z', ['control'])
  check('undoing something else does not bring back what Canvas has changed', getDoc().subjects.find((x) => x.id === s.id)!.totalLectures !== 99 && handIn(9006)?.dueAt === moved.dueAt)
  await refresh()

  school.failure = 'offline'
  await refresh()
  check('without Canvas the last copy stays, and it says so', (await has('.cv-status [role="alert"]')) && (await has('.cv-group', 'Øving 11')))
  school.failure = null

  // ---- Settings, disconnecting and the calendar feed ----
  await press('.rail [aria-label="Settings"]')
  await press('.settings-nav button', 'Calendars')
  const before = imported()
  check('Settings shows the connection', await has('.settings .cv-status', 'school.example.edu'))
  await press('.settings .cv-disconnect')
  await press('.settings .menu button', 'Keep the hand-ins')
  check('disconnecting can keep the hand-ins', imported() === before && before > 0 && !JSON.parse(readFileSync(join(userData, 'canvas.json'), 'utf8')).secret && !existsSync(join(userData, 'data', 'canvas.json')))
  await press('.group button', 'Connect Canvas')
  check('and Settings leads back to connecting', !(await has('.settings-nav')) && (await has('.cv-connect')))

  await press('.cv-connect .segmented button', 'Calendar feed')
  await type(secret, SCHOOL + school.feedPath)
  await enter()
  check('the calendar feed connects without doubling anything', (await until(() => has('.cv', 'The calendar feed has hand-ins only.'))) && imported() === before)
  await press('.cv-panel button', 'Use a token instead')
  check('from the feed there is a way to a token, and back', await has('.cv-connect input[name="secret"]'))
  await press('.cv-connect footer button', 'Cancel')
  await press('.cv-disconnect')
  await press('.menu button', 'Remove the hand-ins')
  check('disconnecting can take them away', imported() === 0 && (await has('.cv-connect')))
  await key('Z', ['control'])
  check('which can be undone', imported() === before)

  // ---- The login ----
  await type(secret, school.token)
  await type(address, 'school.example.edu')
  await enter()
  await until(() => has('.cv h2', 'To hand in'))
  const files = (dir: string): string => readdirSync(dir, { withFileTypes: true }).map((f) => (f.isDirectory() ? files(join(dir, f.name)) : readFileSync(join(dir, f.name), 'utf8'))).join('\n')
  const seen = [JSON.stringify(getDoc()), await js<string>(`chroniq.getCanvas().then((v) => document.documentElement.outerHTML + JSON.stringify(v))`), files(join(userData, 'data')), readFileSync(join(userData, 'canvas.json'), 'utf8'), school.notices.join()].join('\n')
  check('the token and the feed link are nowhere to be read', seen.includes('school.example.edu') && !seen.includes(school.token) && !seen.includes(school.feedPath))
  check('nothing was asked of anyone but the school', school.requests.every((r) => r.url.startsWith(`${SCHOOL}/`)))
}
