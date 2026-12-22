// `npm run selftest`: drives the real UI off-screen with mouse and keyboard
// input against demo data in a temporary folder, and checks what ends up in the
// document. Covers the things unit tests cannot: dragging, check-off, the
// proposal flow and undo, end to end through IPC.

import type { BrowserWindow } from 'electron'
import { buildOccurrences } from '../core/occurrences'
import { planStudySessions } from '../core/planner'
import type { Action } from '../core/reducer'
import { DAY, MIN, addDays, atTime, dayKey, dayStart, startOfWeek } from '../core/time'
import type { Doc, Feeds } from '../core/types'
import { newId } from '../core/util'
import type { fakeOpenAi } from './chatgpt/fake'

interface Hooks {
  dispatch(action: Action): void
  getDoc(): Doc
  getFeeds(): Feeds
  /** The stand-in for OpenAI. Nothing here reaches the real one. */
  openAi: ReturnType<typeof fakeOpenAi>
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function runSelfTest(win: BrowserWindow, { dispatch, getDoc, getFeeds, openAi }: Hooks): Promise<boolean> {
  win.setContentSize(1480, 920)
  await new Promise<void>((resolve) => win.webContents.once('did-finish-load', () => resolve()))
  await wait(2000)
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code)
  const mouse = (type: 'mouseDown' | 'mouseUp' | 'mouseMove', x: number, y: number) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 })
  const drag = async (x0: number, y0: number, x1: number, y1: number) => {
    mouse('mouseMove', x0, y0)
    mouse('mouseDown', x0, y0)
    for (let i = 1; i <= 6; i++) {
      mouse('mouseMove', x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6)
      await wait(30)
    }
    mouse('mouseUp', x1, y1)
    await wait(400)
  }
  const click = async (x: number, y: number) => {
    mouse('mouseMove', x, y)
    mouse('mouseDown', x, y)
    mouse('mouseUp', x, y)
    await wait(400)
  }
  const key = async (keyCode: string, modifiers: ('control' | 'shift')[] = []) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    await wait(400)
  }
  const rectOf = (selector: string) => js<{ left: number; top: number; right: number; bottom: number; width: number; height: number } | null>(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null })()`)

  let ok = true
  const check = (name: string, pass: boolean, detail = '') => {
    if (!pass) ok = false
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  }

  const tz = getDoc().settings.timezone
  const now = Date.now()
  const monday = addDays(startOfWeek(dayKey(now, tz), 1), 7)
  const sunday = addDays(monday, 6)
  dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week', date: monday, dockOpen: false, sidebarOpen: false, viewId: null } })
  await wait(800)

  // Geometry of the time grid, read from the page.
  const grid = await js<{ firstHour: number; hourH: number }>(`(() => { const d = document.querySelectorAll('.tg-hours div'); return { firstHour: Number(d[1].textContent.slice(0, 2)) - 1, hourH: d[0].getBoundingClientRect().height } })()`)
  const yOf = (colTop: number, minutes: number) => colTop + ((minutes - grid.firstHour * 60) * grid.hourH) / 60
  const sunCol = (await rectOf('.tg-col:nth-of-type(8)'))! // 1 is the hour gutter
  const before = getDoc().events.length

  // 1. Drag on empty space creates an event.
  const x = sunCol.left + sunCol.width / 2
  await drag(x, yOf(sunCol.top, 10 * 60) + 2, x, yOf(sunCol.top, 11 * 60 + 30) + 2)
  let created = getDoc().events[getDoc().events.length - 1]
  check('drag on empty space creates an event', getDoc().events.length === before + 1 && created.start === atTime(sunday, 600, tz) && created.end === atTime(sunday, 690, tz), `${new Date(created.start).toISOString()} to ${new Date(created.end).toISOString()}`)
  check('the details panel opens for the new event', await js<boolean>(`!!document.querySelector('.panel input.panel-title')`))
  await key('Escape')

  // 2. Drag the block one hour later and one day earlier.
  let block = (await rectOf(`[data-key="l:${created.id}"]`))!
  await drag(block.left + 20, block.top + 12, block.left + 20 - sunCol.width, block.top + 12 + grid.hourH)
  created = getDoc().events.find((e) => e.id === created.id)!
  check('dragging moves an event to another day and time', created.start === atTime(addDays(sunday, -1), 660, tz) && created.end - created.start === 90 * MIN, new Date(created.start).toISOString())

  // 3. Drag the bottom edge to make it 30 minutes longer.
  block = (await rectOf(`[data-key="l:${created.id}"]`))!
  await drag(block.left + 20, block.bottom - 3, block.left + 20, block.bottom - 3 + grid.hourH / 2)
  created = getDoc().events.find((e) => e.id === created.id)!
  check('dragging the bottom edge changes the length', created.end - created.start === 120 * MIN, `${(created.end - created.start) / MIN} min`)

  // 4. Undo three times removes it again; redo brings it back.
  await key('Z', ['control'])
  await key('Z', ['control'])
  await key('Z', ['control'])
  check('undo steps back through resize, move and create', getDoc().events.length === before)
  await key('Z', ['control', 'shift'])
  check('redo restores the event', getDoc().events.length === before + 1)
  await key('Z', ['control'])

  // 5. Tick off a subscribed lecture: stored as an overlay, the feed is untouched.
  const lectureKey = await js<string>(`document.querySelector('.ev.readonly').dataset.key`)
  const checkRect = (await rectOf(`[data-key="${lectureKey}"] .check`))!
  await click(checkRect.left + checkRect.width / 2, checkRect.top + checkRect.height / 2)
  check('ticking a subscribed event stores a local overlay', getDoc().overlays[lectureKey.slice(2)]?.done === true)
  check('a subscribed event cannot be dragged', await (async () => {
    const r = (await rectOf(`[data-key="${lectureKey}"]`))!
    const feedsBefore = JSON.stringify(getFeeds())
    const eventsBefore = JSON.stringify(getDoc().events)
    await drag(r.left + 20, r.top + 30, r.left + 20, r.top + 30 + grid.hourH)
    await key('Escape')
    return JSON.stringify(getFeeds()) === feedsBefore && JSON.stringify(getDoc().events) === eventsBefore
  })())
  await key('Z', ['control'])
  check('undo removes the check-off', getDoc().overlays[lectureKey.slice(2)] === undefined)

  // 6. Proposal flow: nothing changes until accepted; one undo takes it all back.
  const doc = getDoc()
  const occurrences = buildOccurrences(doc, getFeeds(), { from: now - 300 * DAY, to: now + 300 * DAY, includeHidden: true })
  const plan = planStudySessions({ doc, occurrences, from: dayStart(monday, tz), to: dayStart(addDays(monday, 7), tz), now })
  const proposalId = newId()
  dispatch({ type: 'proposal/add', proposal: { id: proposalId, createdAt: now, source: 'autoplan', rationale: plan.rationale, changes: plan.changes, status: 'pending' } })
  await wait(900)
  const sessions = plan.changes.filter((c) => c.op === 'create_event').length
  const ghosts = await js<number>(`document.querySelectorAll('.ev.ghost').length`)
  check('a proposal shows as dashed blocks and changes nothing', ghosts === sessions && getDoc().events.length === before, `${ghosts} ghost blocks`)

  // Drag one ghost before accepting.
  const ghostKey = await js<string>(`document.querySelector('.ev.ghost').dataset.key`)
  const g = (await rectOf(`[data-key="${ghostKey}"]`))!
  const changeId = ghostKey.slice(2)
  const ghostBefore = getDoc().proposals.find((p) => p.id === proposalId)!.changes.find((c) => c.id === changeId)!
  await drag(g.left + 20, g.top + 14, g.left + 20, g.top + 14 + grid.hourH / 2)
  const ghostAfter = getDoc().proposals.find((p) => p.id === proposalId)!.changes.find((c) => c.id === changeId)!
  check('a proposed block can be dragged before accepting', ghostBefore.op === 'create_event' && ghostAfter.op === 'create_event' && ghostAfter.start === ghostBefore.start + 30 * MIN && getDoc().events.length === before)

  const accept = (await rectOf('.proposal .btn.spark'))!
  await click(accept.left + accept.width / 2, accept.top + accept.height / 2)
  const accepted = getDoc().proposals.find((p) => p.id === proposalId)!
  check('accepting applies every change', getDoc().events.length === before + sessions && accepted.status === 'accepted', `${getDoc().events.length - before} events added`)
  check('the adjusted time was kept', ghostAfter.op === 'create_event' && getDoc().events.some((e) => e.start === ghostAfter.start && e.title === ghostAfter.title))
  await key('Z', ['control'])
  check('one undo takes the whole proposal back', getDoc().events.length === before && getDoc().proposals.find((p) => p.id === proposalId)!.status === 'pending')

  // 7. Keyboard: views and quick add.
  await key('M')
  check('M switches to month view', getDoc().ui.view === 'month' && (await js<boolean>(`!!document.querySelector('.month-grid')`)))
  await key('D')
  check('D switches to day view', getDoc().ui.view === 'day')
  await key('N')
  for (const ch of 'Selftest lunch tomorrow 12-13') win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
  await wait(300)
  await key('Enter')
  const lunch = getDoc().events.find((e) => e.title === 'Selftest lunch')
  const tomorrow = addDays(dayKey(Date.now(), tz), 1)
  check('quick add understands plain text', !!lunch && lunch.start === atTime(tomorrow, 720, tz) && lunch.end === atTime(tomorrow, 780, tz))

  // 8. The assistant on a ChatGPT plan: sign in, choose, ask, decide.
  const has = (selector: string, text = '') => js<boolean>(`[...document.querySelectorAll(${JSON.stringify(selector)})].some((e) => e.textContent.includes(${JSON.stringify(text)}))`)
  const until = async (what: () => Promise<boolean>) => {
    for (let i = 0; i < 40; i++) {
      if (await what()) return true
      await wait(100)
    }
    return false
  }
  const press = async (selector: string, text = '') => {
    await js(`[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)}))?.click()`)
    await wait(300)
  }
  const send = async (text: string) => {
    await js(`document.querySelector('.composer textarea').focus()`)
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(200)
    await key('Enter')
    await until(async () => !getDoc().chat.some((m) => m.pending))
    await wait(300)
  }
  dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week', date: monday } })
  await key('C')
  check('C opens the assistant, which asks to connect', await has('.chat .connect button', 'Continue with ChatGPT'))
  await press('.chat .connect button', 'Continue with ChatGPT')
  check('signing in brings the models of the account', await until(() => has('.model-btn', 'GPT Large')))
  check('the first sign-in says whose plan is used, once', await has('.chat .connect', 'You’re using your ChatGPT plan'))
  await press('.chat .connect button', 'Got it')
  check('the welcome goes away', !(await has('.chat .connect')))

  await press('.model-btn')
  await press('.effort-steps button:nth-child(3)')
  check('intensity follows the choice', getDoc().settings.chatEfforts.chatgpt === 'high' && (await has('.model-btn', 'High')))
  await press('.models button', 'GPT Small')
  check('model follows the choice', getDoc().settings.chatModels.chatgpt === 'gpt-small' && (await has('.model-btn', 'GPT Small')))
  await key('Escape')

  const saturday = `${addDays(monday, 5)}T10:00`
  const propose = (title: string) => ({ name: 'propose_changes', args: { rationale: 'A free morning.', changes: [{ op: 'create_event', title, start: saturday, end: `${addDays(monday, 5)}T11:00` }] } })
  const events = getDoc().events.length
  openAi.replies.push({ say: 'Looking. ', call: [propose('Read chapter 4')] }, { say: 'Saturday morning is free.' })
  await send('Find an hour to read')
  const sent = openAi.requests[openAi.requests.length - 1]?.body
  check('the chosen model and intensity are what is sent', sent?.model === 'gpt-small' && sent.reasoning?.effort === 'high')
  check('an answer proposes and changes nothing', getDoc().events.length === events && (await has('.changes', 'Read chapter 4')) && (await has('.msg.assistant', 'Saturday morning is free.')))
  await press('.changes button', 'Accept')
  check('accepting in the chat adds it', getDoc().events.length === events + 1)
  await press('.changes button', 'Undo')
  check('undo in the chat takes it back', getDoc().events.length === events)
  await press('.changes button', 'Discard')

  dispatch({ type: 'settings/update', patch: { reviewChanges: false } })
  openAi.replies.push({ call: [propose('Go for a run')] }, { say: 'Added.' })
  await send('Add a run')
  check('with asking switched off, the change is made at once', getDoc().events.some((e) => e.title === 'Go for a run'))
  await js(`document.activeElement.blur()`)
  await key('Z', ['control'])
  check('and one undo takes it back', getDoc().events.length === events)
  dispatch({ type: 'settings/update', patch: { reviewChanges: true } })

  openAi.replies.push({ status: 429, code: 'subscription_sharing_usage_limit_exceeded' })
  await send('And again')
  check('a used-up plan says so and offers the way on', await has('.msg.error button', 'Manage usage'))
  const shown = JSON.stringify(getDoc()) + (await js<string>(`document.documentElement.outerHTML`))
  check('no token reaches the document or the window', openAi.secrets.size > 0 && ![...openAi.secrets].some((s) => shown.includes(s)))

  // 9. Home: arrange, resize with the keyboard-reachable buttons, and put back.
  await key('Escape')
  await js(`document.activeElement.blur()`)
  await key('1')
  check('1 opens home with its widgets', (await js<number>(`document.querySelectorAll('.widget').length`)) === getDoc().widgets.length)

  console.log(ok ? '\nSELFTEST PASSED' : '\nSELFTEST FAILED')
  return ok
}
