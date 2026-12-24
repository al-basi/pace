// Canvas, against a stand-in school.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { app, type BrowserWindow, type Session } from 'electron'
import { DAY, MIN } from '../../core/time'
import { SCHOOL } from '../canvas/fake'
import type { Driver } from './driver'

/**
 * The school's pages inside the login window: Canvas sends to a login service on another host, which
 * sends back. The login page also tries what a page that has been taken over could try.
 */
function schoolPages(school: Driver['school']) {
  const seen = { reached: [] as string[], titles: [] as string[], downloads: [] as string[], probe: null as Record<string, unknown> | null, windows: 0 }
  const page = (html: string) => new Response(`<!doctype html><title>Trust me</title>${html}`, { headers: { 'content-type': 'text/html' } })
  const hostile = `<script>(async () => {
    const seen = window.sofar = { node: typeof require + typeof process, bridge: 'pace' in window, popup: window.open('https://elsewhere.example.com/popup') ? 'opened' : 'refused' }
    seen.notifications = await Notification.requestPermission()
    seen.camera = await navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'given', () => 'refused')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['x'])); a.download = 'x.txt'; a.click()
    for (const to of ['http://elsewhere.example.com/plain', 'file:///C:/Windows/win.ini']) { const f = document.createElement('iframe'); f.src = to; document.body.append(f) }
    setTimeout(() => (window.probe = seen), 300)
  })()</script>`
  const onSession = (ses: Session) => {
    // Asked a moment later, when the window's own guard has had its say.
    ses.on('will-download', (e) => setImmediate(() => seen.downloads.push(e.defaultPrevented ? 'stopped' : 'went through')))
    const answer = async (req: Request): Promise<Response> => {
      const url = new URL(req.url)
      if (url.href === `${SCHOOL}/login`) return new Response(null, { status: 302, headers: { location: 'https://login.example.edu/sso' } })
      if (url.href === 'https://login.example.edu/sso' && req.method === 'GET') {
        await ses.cookies.set({ url: url.href, name: 'sso', value: 'national-login', secure: true, httpOnly: true })
        return page(`<body><form method="post"><input name="password" type="password"></form>${hostile}`)
      }
      if (url.href === 'https://login.example.edu/sso') {
        const [name, value] = school.cookie.split('=')
        await ses.cookies.set({ url: SCHOOL, name, value, secure: true, httpOnly: true })
        return page(`<script>location.href = '${SCHOOL}/?login_success=1'</script>`)
      }
      if (url.origin === SCHOOL) return page('<h1>Dashboard</h1>')
      seen.reached.push(url.href)
      return page('')
    }
    ses.protocol.handle('https', answer)
    ses.protocol.handle('http', answer)
  }
  /** Plays the student from outside. The window has no way in for scripts of the app. */
  const student = (does: 'logs in' | 'closes the window') => {
    app.once('browser-window-created', (_e, win: BrowserWindow) => {
      seen.windows++
      win.webContents.on('did-finish-load', async () => {
        seen.titles.push(win.getTitle())
        if (!win.webContents.getURL().startsWith('https://login.example.edu') || seen.probe) return
        if (does === 'closes the window') return win.close()
        seen.probe = await win.webContents.executeJavaScript('new Promise((r) => { const t = setInterval(() => window.probe && (clearInterval(t), r(window.probe)), 50); setTimeout(() => r({ ...window.sofar, tooSlow: true }), 45000) })')
        await win.webContents.executeJavaScript(`document.querySelector('input').value = 'made-up-password'; document.querySelector('form').submit()`)
      })
    })
  }
  app.on('session-created', onSession)
  return { seen, student, end: () => void app.off('session-created', onSession) }
}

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
  await js(`document.querySelector('.cv-row [aria-label="Mark Exercise 10: Max flow as handed in"]').click()`)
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
  check('what is seen no longer looks new', !(await has('.cv-note.unread')) && (await has('.cv-group h3', 'New')))

  const notes = () => js<number>(`document.querySelectorAll('.cv-note').length`)
  const seenFold = '.cv-panel[aria-label="Announcements"] .cv-more'
  const unfolded = await notes()
  check('seen ones are folded, but say how many', await has(seenFold, 'Seen 2'), await js<string>(`document.querySelector('${seenFold}')?.textContent ?? ''`))
  await press(seenFold)
  const everyNote = await notes()
  check('and unfold', everyNote === unfolded + 2 && getDoc().ui.canvasSeen, `${unfolded} to ${everyNote}`)
  await js(`document.querySelector('.cv-star[aria-label="Star Ny frist for øving 10"]').click()`)
  await press('.cv-starred')
  check('a starred announcement can be found among the starred', (await notes()) === 1 && (await has('.cv-note .cv-star.on')) && getDoc().canvasStarred[0]?.title === 'Ny frist for øving 10')
  await press('.cv-starred')
  check('and the rest come back', (await notes()) === everyNote)
  await js(`document.querySelector('.cv-panel[aria-label="Announcements"] .cv-filter button').click()`)
  await wait(200)
  const one = await notes()
  check('announcements can be seen for one course', one > 0 && one < everyNote, `${one} of ${everyNote}`)
  await js(`document.querySelector('.cv-panel[aria-label="Announcements"] .cv-filter [aria-pressed="true"]').click()`)
  await wait(200)
  check('and pressing it again shows them all', (await notes()) === everyNote)
  const shownHandIns = () => js<string>(`[...document.querySelectorAll('.cv-panel[aria-label="To hand in"] .cv-main b')].map((b) => b.textContent).join()`)
  await js(`document.querySelector('.cv-panel[aria-label="To hand in"] .cv-filter [aria-label="COMP2200"]').click()`)
  await wait(200)
  const only = await shownHandIns()
  check('so can hand-ins', only.includes('Quiz: Flyt i nettverk') && !only.includes('Lab report 5'), only)
  check('overdue is folded, but says how many', !only.includes('Minimum spanning trees') && (await has('.cv-group.overdue .cv-more', 'Overdue 1')))
  await press('.cv-group.overdue .cv-more')
  check('and unfolds', (await shownHandIns()).includes('Minimum spanning trees') && getDoc().ui.canvasOverdue)
  await press('.cv-group.overdue .cv-more')
  await js(`document.querySelector('.cv-panel[aria-label="To hand in"] .cv-filter [aria-pressed="true"]').click()`)
  await wait(200)
  await js(`document.querySelector('[aria-label="Open Quiz: Flyt i nettverk in Canvas"]').click()`)
  await wait(200)
  check('a hand-in opens in Canvas', school.opened.at(-1) === `${SCHOOL}/courses/102/quizzes/5501`)
  await js(`document.querySelector('[aria-label="Plan time for Quiz: Flyt i nettverk"]').click()`)
  await wait(400)
  check('Plan asks the assistant about that hand-in', getDoc().ui.dockOpen && (await js<boolean>(`document.querySelector('.chat').textContent.includes('Plan time for Quiz') || (document.querySelector('.composer textarea')?.value ?? '').includes('Plan time for Quiz')`)))
  dispatch({ type: 'ui/update', patch: { dockOpen: false } })
  await wait(300)

  // ---- Classes from courses ----
  const codes = () => getDoc().subjects.map((s) => s.code).join()
  const had = codes()
  check('past courses are not offered as classes', (await js<number>(`document.querySelectorAll('.cv-panel [aria-label$=" as a class"]').length`)) === 2 && !(await has('.cv-others [aria-label$=" as a class"]')))
  await press('.cv-panel button', 'Add all')
  check('one press makes a class of each course that has none, with its hand-ins', codes() === `${had},HMS0001,EXPH0300` && !!handIn(9009) && !!handIn(9010) && !(await has('.cv-panel button', 'Add all')), codes())
  const colours = getDoc().subjects.map((s) => s.color.toLowerCase())
  check('each has a readable name and a colour of its own', getDoc().subjects.at(-1)!.name === 'Examen philosophicum' && new Set(colours).size === colours.length)
  await key('Z', ['control'])
  check('one undo takes all of them back', codes() === had && !handIn(9009) && !handIn(9010) && (await has('.cv-panel button', 'Add all')))
  await press('.cv-courses [aria-label="Add EXPH0300 Examen philosophicum as a class"]')
  check('a course can be added alone', codes() === `${had},EXPH0300` && !!handIn(9010) && !handIn(9009))
  const exph = getDoc().subjects.at(-1)!
  dispatch({ type: 'subject/update', id: exph.id, patch: { archived: true } })
  // As if the course has a new room this semester, which nothing is matched to.
  dispatch({ type: 'canvas/match', course: '105', classId: '' })
  await wait(300)
  await press('.cv-courses button', 'Bring back')
  check('an archived class with the same code comes back, and there is no double', codes() === `${had},EXPH0300` && !getDoc().subjects.at(-1)!.archived && !!handIn(9010))
  check('courses of other semesters are kept out', !(await has('.cv-courses', 'Objektorientert')) && !(await has('.cv-note', 'Kontinuasjonseksamen')) && (await has('.cv-others .cv-more', 'Not shown 7')))
  const pressLabel = async (label: string) => {
    await js(`document.querySelector('[aria-label=${JSON.stringify(label)}]').click()`)
    await until(async () => !(await has('.cv-refresh.spin')))
    await wait(300)
  }
  await pressLabel('Hide HMS-kurs for laboratoriearbeid')
  check('a course can be hidden in one press', !(await has('.cv-group', 'Sikkerhetstest')) && getDoc().canvas.shown['104'] === 'hide')
  // Leaving and coming back sorts what was read in between under "Seen".
  await press(seenFold)
  await key('1')
  await wait(300)
  await key('4')
  await wait(400)
  check('with everything seen the panel says nothing is new', (await notes()) === 0 && (await has('.cv-panel[aria-label="Announcements"] .cv-none', 'Nothing new.')) && (await has(seenFold, `Seen ${everyNote}`)))
  await press(seenFold)
  check('and the choice is kept', (await notes()) === everyNote)

  await press('.cv-others .cv-more')
  check('what is not shown says why', (await has('.cv-others li', 'You hid this')) && (await has('.cv-others li', 'Starts in')))
  await pressLabel('Show HMS-kurs for laboratoriearbeid')
  check('and showing it again leaves the choice to Pace', (await has('.cv-group', 'Sikkerhetstest')) && !('104' in getDoc().canvas.shown))
  const oldCourse = school.otherCourses.find((c) => c.id === 202)!.name
  await pressLabel(`Show ${oldCourse}`)
  check('an old course can be shown, and its announcements are fetched', await until(() => has('.cv-note', 'Kontinuasjonseksamen')))
  await key('Z', ['control'])
  check('which can be undone', !(await has('.cv-note', 'Kontinuasjonseksamen')))
  await pressLabel('Hide HMS-kurs for laboratoriearbeid')

  // ---- News ----
  school.handIns.push({ id: 9050, course: 102, title: 'Exercise 11', dueAt: Date.now() + 4 * DAY, submissions: { submitted: false } })
  for (const id of [7050, 7051]) school.announcements.unshift({ ...school.announcements[0], id, title: `Beskjed ${id}`, posted_at: new Date().toISOString(), read_state: 'unread' })
  await refresh()
  check('news is told once, together', school.notices.join() === 'Canvas: 2 announcements, 1 new hand-in.' && (await has('.toast', '2 announcements')), school.notices.join(' | '))
  await refresh()
  check('and not again', school.notices.length === 1)
  await press('.cv-group .link', 'Mark all as read')
  check('all can be marked as read', !(await has('.rail-count')))

  const s = getDoc().subjects.find((x) => x.code === 'COMP2200')!
  dispatch({ type: 'deadline/remove', subjectId: s.id, id: handIn(9050)!.id })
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

  // ---- By itself ----
  const wait6 = async (look: () => unknown) => {
    school.later += 6 * MIN
    const asked = school.requests.length
    await look()
    return until(async () => school.requests.length > asked && !(await has('.cv-refresh.spin')))
  }
  check('coming back to the window updates what is a few minutes old', await wait6(() => win.emit('focus')))
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
  await wait(300)
  check('so does opening Canvas', await wait6(() => key('4')))
  const asked = school.requests.length
  win.emit('focus')
  await wait(300)
  check('but not again right away', school.requests.length === asked)

  school.failure = 'offline'
  await refresh()
  check('the top of the screen says that it is old', await has('.top .cv-refresh.late', 'Not updated since'))
  check('without Canvas the last copy stays, and it says so', (await has('.cv-status [role="alert"]')) && (await has('.cv-group', 'Exercise 11')))
  school.failure = null

  // ---- Settings, disconnecting and the calendar feed ----
  await press('.rail [aria-label="Settings"]')
  await press('.settings-nav button', 'Calendars')
  const before = imported()
  check('Settings shows the connection', await has('.settings .cv-status', 'school.example.edu'))
  await press('.settings .cv-disconnect')
  await press('.settings .menu button', 'Keep the hand-ins')
  check('disconnecting can keep the hand-ins', imported() === before && before > 0 && !JSON.parse(readFileSync(join(userData, 'canvas.json'), 'utf8')).secret && !existsSync(join(userData, 'data', 'canvas.json')))
  await press('.set-group button', 'Connect Canvas')
  check('and Settings leads back to connecting', !(await has('.settings-nav')) && (await has('.cv-connect')))

  await press('.cv-connect .segmented button', 'Calendar feed')
  await type(secret, SCHOOL + school.feedPath)
  await enter()
  check('the calendar feed connects without doubling anything', (await until(() => has('.cv', 'The calendar feed has hand-ins only.'))) && imported() === before)
  await press('.cv-panel button', 'Log in instead')
  check('from the feed there is a way to log in, and back', (await has('.cv-connect p', 'on your school’s own pages')) && !(await has('.cv-connect input[name="secret"]')))
  await press('.cv-connect footer button', 'Cancel')
  await press('.cv-disconnect')
  await press('.menu button', 'Remove the hand-ins')
  check('disconnecting can take them away', imported() === 0 && (await has('.cv-connect')))
  await key('Z', ['control'])
  check('which can be undone', imported() === before)

  // ---- Logging in on the school's own pages ----
  const pages = schoolPages(school)
  await type(address, 'school.example.edu')
  pages.student('closes the window')
  await enter()
  check('closing the login window connects nothing, and says so', (await until(() => has('.cv-connect [role="alert"]', 'You were not logged in'))) && !(await has('.cv')))
  pages.student('logs in')
  await enter()
  // The camera can take many seconds to refuse on a busy computer.
  for (let i = 0; i < 4 && !pages.seen.probe; i++) await until(async () => !!pages.seen.probe)
  check('logging in there connects, with announcements and grades', (await until(() => has('.cv-note', 'Ny frist for øving 10'))) && (await has('.cv-side', '17.5 of 20')) && pages.seen.windows === 2)
  const { probe, titles, reached, downloads } = pages.seen
  check('the login page gets no way into the app, no popup, no permission and no download', probe?.node === 'undefinedundefined' && probe.bridge === false && probe.popup === 'refused' && probe.notifications === 'denied' && probe.camera === 'refused' && downloads.join() === 'stopped', JSON.stringify([probe, downloads]))
  check('it cannot leave https, and the title is always the host', !reached.length && titles.every((x) => x === 'login.example.edu' || x === 'school.example.edu'), [...reached, ...titles].join())
  check('the assistant is kept out until the user lets it in', await has('.cv-status [role="switch"][aria-checked="false"]'))
  await press('.cv-status [role="switch"]')
  check('which is one switch', getDoc().canvas.assistant === true && (await has('.cv-status [role="switch"][aria-checked="true"]')))
  school.renews = true
  const first = school.cookie
  await refresh()
  await refresh()
  check('a login Canvas renews keeps working', school.cookie !== first && !(await has('.cv-status [role="alert"]')))
  school.failure = 'loggedOut'
  await refresh()
  check('a login that has ended says so, and the last copy stays', (await has('.cv-status [role="alert"]', 'Your Canvas login has run out')) && (await has('.cv-note', 'Ny frist for øving 10')))
  await press('.cv-status .link', 'Connect again')
  check('with the way back one press away', (await js<string>(`document.querySelector('${address}').value`)) === 'school.example.edu')
  school.failure = null
  await press('.cv-connect footer button', 'Cancel')
  const readable = (dir: string): string => readdirSync(dir, { withFileTypes: true }).map((f) => (f.isDirectory() ? readable(join(dir, f.name)) : readFileSync(join(dir, f.name), 'latin1'))).join('\n')
  const kept = readFileSync(join(userData, 'canvas.json'), 'utf8') + readable(join(userData, 'data')) + JSON.stringify(getDoc()) + (await js<string>('pace.getCanvas().then(JSON.stringify)'))
  check('no login or password can be read afterwards', !['stand-in-login', 'national-login', 'made-up-password'].some((x) => kept.includes(x)))
  check('only the school got the login', school.requests.every((r) => !r.cookie || (r.url.startsWith(`${SCHOOL}/`) && !r.cookie.includes('sso'))))
  pages.end()
  await press('.cv-disconnect')
  await press('.menu button', 'Keep the hand-ins')

  // ---- The token ----
  await press('.cv-connect .segmented button', 'Access token')
  await type(secret, school.token)
  await type(address, 'school.example.edu')
  await enter()
  await until(() => has('.cv h2', 'To hand in'))
  const files = (dir: string): string => readdirSync(dir, { withFileTypes: true }).map((f) => (f.isDirectory() ? files(join(dir, f.name)) : readFileSync(join(dir, f.name), 'utf8'))).join('\n')
  const seen = [JSON.stringify(getDoc()), await js<string>(`pace.getCanvas().then((v) => document.documentElement.outerHTML + JSON.stringify(v))`), files(join(userData, 'data')), readFileSync(join(userData, 'canvas.json'), 'utf8'), school.notices.join()].join('\n')
  check('the token and the feed link are nowhere to be read', seen.includes('school.example.edu') && !seen.includes(school.token) && !seen.includes(school.feedPath))
  check('nothing was asked of anyone but the school', school.requests.every((r) => r.url.startsWith(`${SCHOOL}/`)))
}
