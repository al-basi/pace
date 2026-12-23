// The home screen: arranging it, how it moves, and the widgets that hold data of their own.

import { GRID_COLUMNS, WIDGET_CATALOG, WIDGET_MIN, WIDGET_SIZES, defaultWidgets, widget } from '../../core/defaults'
import { pack } from '../../core/grid'
import { addDays, atTime, dayKey } from '../../core/time'
import type { WidgetType } from '../../core/types'
import type { Driver } from './driver'

export async function home({ dispatch, getDoc, win, mouse, wait, js, key, drag, click, rectOf, has, press, check }: Driver): Promise<void> {
  const ids = () => getDoc().widgets.map((w) => w.id)
  const types = () => getDoc().widgets.map((w) => w.type)
  const find = (type: WidgetType) => getDoc().widgets.find((w) => w.type === type)!
  const tile = (id: string) => `[data-widget="${id}"]`
  const boxOf = async (id: string) => (await rectOf(tile(id)))!
  const text = async (s: string) => {
    for (const ch of s) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(150)
  }
  /** Enter as a keyboard sends it: with the character that submits a form. */
  const enter = async () => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
    win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
    await wait(400)
  }
  // Counted in the page, on every frame it draws. Asking from here can miss a whole slide when the computer is busy.
  await js(`(() => {
    window.__most = 0
    const look = () => {
      window.__most = Math.max(window.__most, [...document.querySelectorAll('.home-grid > *')].filter((el) => el.getAnimations().some((a) => a.playState === 'running')).length)
      requestAnimationFrame(look)
    }
    look()
  })()`)
  /** Runs a change and watches it: the most tiles that moved at once. */
  const during = async (change: () => void | Promise<void>) => {
    await wait(500)
    await js('window.__most = 0')
    await change()
    await wait(900)
    return js<number>('window.__most')
  }

  await key('Escape')
  await js(`document.activeElement.blur()`)
  dispatch({ type: 'ui/update', patch: { dockOpen: false } })
  await key('1')
  check('1 opens home with its widgets', (await js<number>(`document.querySelectorAll('[data-widget]').length`)) === getDoc().widgets.length)
  dispatch({ type: 'widget/reset' })
  await wait(800)

  // ---- Starting and ending ----
  await key('E')
  check('E starts arranging', await has('.tray .btn', 'Done'))
  await key('E')
  check('E ends arranging', !(await has('.tray')))
  await key('E')
  await key('Escape')
  check('Esc ends arranging', !(await has('.tray')))
  await key('E')
  await key('2')
  await key('1')
  check('leaving home ends arranging', !(await has('.tray')))

  // ---- The rule for where widgets land is the browser's ----
  const agrees = async () => {
    const cells = pack(getDoc().widgets.map((w) => ({ w: w.w!, h: w.h! })), GRID_COLUMNS)
    const page = await js<{ id: string; x: number; y: number }[]>(`[...document.querySelectorAll('[data-widget]')].map((el) => ({ id: el.dataset.widget, x: el.offsetLeft, y: el.offsetTop }))`)
    const g = await js<{ x: number; y: number }>(`(() => { const g = document.querySelector('.home-grid'), c = getComputedStyle(g); return { x: (g.clientWidth + 12) / 12, y: parseFloat(c.gridAutoRows) + 12 } })()`)
    return page.every(({ id, x, y }) => {
      const cell = cells[ids().indexOf(id)]
      return Math.round(x / g.x) === cell.col && Math.round(y / g.y) === cell.row
    })
  }
  check('widgets land where the grid rule says', await agrees())

  // ---- Adding ----
  await key('E')
  const before = ids()
  await press('.tray [role="radio"]', 'Day')
  const slid = await during(() => void js(`[...document.querySelectorAll('.tray-card button')].find((b) => b.textContent.includes('Free time')).click()`))
  const added = ids().find((id) => !before.includes(id))!
  check('clicking a widget in the tray adds it', types().at(-1) === 'freeTime' && ids().length === before.length + 1)
  check('a new widget grows in', slid > 0, `${slid} moving`)
  const [box, tray] = [await boxOf(added), (await rectOf('.tray'))!]
  check('and is scrolled into view, above the tray', box.top >= 0 && box.bottom <= tray.top, `${Math.round(box.top)} to ${Math.round(box.bottom)}, tray at ${Math.round(tray.top)}`)
  check('a widget that is there already cannot be added twice', await js<boolean>(`[...document.querySelectorAll('.tray-card button')].find((b) => b.textContent.includes('Today')).disabled`))

  // ---- Undo and redo move the same way ----
  const gone = await during(() => void key('Z', ['control']))
  check('undo takes the widget away again, and it shrinks', ids().join() === before.join() && gone > 0, `${gone} moving`)
  check('nothing is left behind', (await js<number>(`document.querySelectorAll('.home-grid > *').length`)) === ids().length)
  await key('Z', ['control', 'shift'])
  check('redo brings it back', ids().includes(added))
  await key('Z', ['control'])
  await wait(500)

  // ---- From the tray to a place ----
  await js(`document.querySelector('.home-scroll').scrollTo({ top: 0, behavior: 'instant' })`)
  await wait(200)
  const card = (await js<{ x: number; y: number }>(`(() => { const r = [...document.querySelectorAll('.tray-card')].find((b) => b.textContent.includes('Links')).getBoundingClientRect(); return { x: r.left + 80, y: r.top + 50 } })()`))!
  const first = await boxOf(ids()[0])
  await drag(card.x, card.y, first.left + first.width / 2, first.top + 26)
  check('dragging from the tray puts the widget where it is dropped', types()[0] === 'links', types().join())
  await wait(500)
  const dropped = await boxOf(ids()[0])
  check('it settles in its place', Math.abs(dropped.left - first.left) < 1 && Math.abs(dropped.top - first.top) < 1)
  await key('Z', ['control'])
  await wait(500)

  // ---- Dragging: follows the pointer, the rest makes room, Esc puts it back ----
  const [a] = ids()
  const from = await boxOf(a)
  mouse('mouseMove', from.left + 60, from.top + 60)
  mouse('mouseDown', from.left + 60, from.top + 60)
  await js('window.__most = 0')
  for (let i = 1; i <= 8; i++) {
    mouse('mouseMove', from.left + 60 + i * 70, from.top + 60 + i * 10)
    await wait(30)
  }
  await wait(300)
  const others = await js<number>('window.__most')
  const carried = await boxOf(a)
  check('a lifted widget follows the pointer', Math.abs(carried.left + carried.width / 2 - (from.left + from.width / 2 + 560)) < 12, `${Math.round(carried.left - from.left)} px`)
  check('the others slide out of its way', others > 0, `${others} moving`)
  const order = ids().join()
  await key('Escape')
  await wait(500)
  mouse('mouseUp', from.left + 620, from.top + 140)
  const back = await boxOf(a)
  check('Esc puts it back and changes nothing', ids().join() === order && Math.abs(back.left - from.left) < 1 && (await has('.tray')))

  const last = await boxOf(ids().at(-1)!)
  await drag(from.left + 60, from.top + 30, last.left + 60, last.top + 30)
  check('dragging moves a widget', ids()[0] !== a && ids().includes(a), types().join())
  check('the page agrees with the grid rule after a move', await agrees())
  await key('Z', ['control'])
  check('undo puts it back', ids().join() === order)

  // ---- A second change starts from where things are ----
  // Slowed down, so the second change certainly comes in the middle of the first.
  await wait(500)
  await js(`document.documentElement.style.setProperty('--slow', '3000ms')`)
  const start = await boxOf(a)
  /** Follows a tile on screen, frame by frame: how far it got, and the most it moved beyond what its slide covers. */
  const follow = (change: string) =>
    js<{ jump: number; far: number }>(`new Promise((done) => {
      const el = document.querySelector('${tile(a)}'), at = () => { const r = el.getBoundingClientRect(); return [r.left, r.top] }
      const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1])
      let was = at(), jump = 0, far = 0, then = document.timeline.currentTime
      const began = then, first = was
      const step = () => {
        const is = at(), now = document.timeline.currentTime
        // A late frame covers more ground, so what counts is ground beyond what the slide covers at its
        // fastest, 2 px a millisecond. Timed by the clock the slide itself runs on.
        jump = Math.max(jump, apart(is, was) - 2 * (now - then))
        then = now
        far = Math.max(far, apart(is, first))
        was = is
        now - began < 1500 ? requestAnimationFrame(step) : done({ jump, far })
      }
      step()
      ${change}
    })`)
  const told = ({ jump, far }: { jump: number; far: number }) => `${Math.round(far)} px away, ${Math.round(jump)} px faster than it slides`
  // The page scrolls along with a tile that has focus. That is another motion, so it is kept out of this.
  await js(`document.activeElement.blur()`)
  const turned = await follow(`window.pace.dispatch({ type: 'widget/move', id: '${a}', to: 6 }); const back = setInterval(() => { if (apart(at(), first) > 150) { clearInterval(back); window.pace.undo() } }, 10)`)
  check('a change in the middle of a move does not jump', turned.far > 100 && turned.jump < 15, told(turned))
  await wait(3000)

  // At the bottom of a page that gets shorter, the browser scrolls back at once.
  dispatch({ type: 'widget/move', id: a, to: 6 })
  await wait(3300)
  const scrolled = () => js<number>(`document.querySelector('.home-scroll').scrollTop`)
  await js(`document.querySelector('.home-scroll').scrollTo({ top: 99999, behavior: 'instant' })`)
  await wait(100)
  const low = await scrolled()
  const shorter = await follow('window.pace.undo()')
  check('nor does anything when the page gets shorter', low - (await scrolled()) > 50 && shorter.jump < 15, `${told(shorter)}, scrolled ${low - (await scrolled())} px`)
  await js(`document.querySelector('.home-scroll').scrollTo({ top: 0, behavior: 'instant' })`)
  await js(`document.documentElement.style.removeProperty('--slow')`)
  await wait(3000)
  check('and ends where it belongs', ids().join() === order && Math.abs((await boxOf(a)).left - start.left) < 1)

  // ---- Resizing ----
  const size = () => {
    const w = getDoc().widgets.find((x) => x.id === a)!
    return `${w.w}x${w.h}`
  }
  const old = size()
  const r = await boxOf(a)
  const step = (r.width + 12) / 3
  await drag(r.right - 8, r.bottom - 8, r.right - 8 + step, r.bottom - 8)
  check('dragging the corner resizes', size() === '4x4', size())
  await key('Z', ['control'])
  check('undo gives the size back', size() === old)

  // ---- Keyboard ----
  await wait(500)
  await js(`document.querySelector('${tile(a)}').focus()`)
  await key('Right')
  const once = ids().indexOf(a)
  await key('Right')
  check('the arrows move a widget and keep it in focus', once > 0 && ids().indexOf(a) !== once && (await js<boolean>(`document.activeElement.dataset.widget === '${a}'`)), `place ${once}, then ${ids().indexOf(a)}`)
  await key('Down', ['shift'])
  check('Shift and an arrow resizes', size() === '3x5', size())
  await key('Delete')
  check('Delete removes it and moves on to the next', !ids().includes(a) && (await js<boolean>(`!!document.activeElement.dataset.widget`)))
  for (let i = 0; i < 4; i++) await key('Z', ['control'])
  check('each step can be undone', ids().join() === order && size() === old)

  // ---- Reset ----
  dispatch({ type: 'widget/remove', id: ids()[2] })
  dispatch({ type: 'widget/move', id: a, to: 4 })
  await wait(700)
  const reset = await during(() => void press('.tray .btn', 'Reset'))
  check('reset slides everything back', types().join() === defaultWidgets().map((w) => w.type).join() && ids()[0] === a && reset > 2, `${reset} moving`)

  // ---- Less motion ----
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const calm = await during(() => dispatch({ type: 'widget/move', id: a, to: 3 }))
  check('nothing slides when less motion is asked for', calm === 0, `${calm} moving`)
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] })
  dispatch({ type: 'widget/reset' })

  // ---- Every widget, at every size it can have, with nothing sticking out ----
  await key('Escape')
  for (const { type } of WIDGET_CATALOG) if (!types().includes(type)) dispatch({ type: 'widget/add', widget: widget(type) })
  // Something going on right now is when Now has the most to show, whatever the time is.
  const nowish = Date.now(), local = getDoc().calendars.find((c) => c.kind === 'local')!.id
  dispatch({ type: 'event/add', event: { id: 'going-on', calendarId: local, title: 'A meeting with a rather long name', start: nowish - 10 * 60_000, end: nowish + 50 * 60_000 } })
  // Lists scroll on their own, so anything else that is larger than its box is cut off. A few px to the side is room for a focus ring.
  const cutOff = () => js<string[]>(`[...document.querySelectorAll('[data-widget] .widget-body')].filter((b) => !b.firstElementChild || b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 6).map((b) => b.parentElement.getAttribute('aria-label') + ' ' + [b.scrollWidth, b.scrollHeight, b.clientWidth, b.clientHeight].join(' '))`)
  for (const dockOpen of [true, false]) {
    dispatch({ type: 'ui/update', patch: { dockOpen } })
    for (const [name, sizes] of [['smallest', WIDGET_MIN], ['standard', WIDGET_SIZES], ['large', null]] as const) {
      for (const w of getDoc().widgets) {
        const [width, height] = sizes?.[w.type] ?? [6, 5]
        dispatch({ type: 'widget/layout', id: w.id, patch: { w: width, h: height } })
      }
      await wait(900)
      const bad = await cutOff()
      check(`every widget fits its box, ${name}${dockOpen ? ', beside the chat' : ''}`, !bad.length, bad.join())
    }
  }
  dispatch({ type: 'widget/reset' })

  // ---- Study sessions that did not happen ----
  const yesterday = Date.now() - 26 * 60 * 60000
  dispatch({ type: 'event/add', event: { id: 'missed', calendarId: getDoc().events[0].calendarId, title: 'Selftest session', start: yesterday, end: yesterday + 60 * 60000, category: 'study', subjectId: null } })
  dispatch({ type: 'widget/add', widget: widget('studyLoad'), to: 0 })
  await wait(600)
  await press('.widget-studyLoad header .widget-meta')
  await wait(500)
  const moves = getDoc().proposals.at(-1)?.changes.flatMap((c) => (c.op === 'update_event' && c.eventId === 'missed' ? [c.patch.start ?? 0] : [])) ?? []
  check('a study session that did not happen can get a new time', getDoc().ui.screen === 'calendar' && moves.length === 1 && moves[0] > Date.now(), moves.join())
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
  await wait(400)
  check('and is not offered twice', !(await has('.widget-studyLoad header .widget-meta')))
  const offer = getDoc().proposals.at(-1)!
  dispatch({ type: 'proposal/resolve', proposalId: offer.id, accept: [], reject: offer.changes.map((c) => c.id), at: Date.now() })
  dispatch({ type: 'event/remove', id: 'missed' })
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
  await wait(400)

  // ---- Week review ----
  const zone = getDoc().settings.timezone
  const todayKey = dayKey(Date.now(), zone)
  const longName = 'Selftest: ask about the second half of the reading list before the seminar'
  dispatch({ type: 'todo/add', todo: { id: 'late-1', title: longName, createdAt: 0, dueOn: addDays(todayKey, -1) } })
  dispatch({ type: 'todo/add', todo: { id: 'late-2', title: 'Selftest late', createdAt: 0, dueOn: addDays(todayKey, -9) } })
  dispatch({ type: 'event/add', event: { id: 'missed-2', calendarId: local, title: 'Selftest session', start: yesterday, end: yesterday + 60 * 60000, category: 'study', subjectId: null } })
  dispatch({ type: 'widget/add', widget: widget('weekReview'), to: 0 })
  await wait(600)
  const lateDays = () => ['late-1', 'late-2'].map((id) => getDoc().todos.find((x) => x.id === id)?.dueOn)
  const was = lateDays().join()
  check('the week review says what is left over', (await has('.review-left', 'overdue to-dos')) && (await has('.review-left', 'missed session')))
  await press('.review-left .btn', 'Move to')
  await wait(400)
  const [one, two] = lateDays()
  check('overdue to-dos move together to a day ahead', one === two && one! >= todayKey && !(await has('.review-left', 'overdue')), `${one}, ${two}`)
  await js(`document.activeElement.blur()`)
  await key('Z', ['control'])
  check('one undo gives each its own day back', lateDays().join() === was && (await has('.review-left', 'overdue to-dos')), lateDays().join())
  await press('.review-left .btn', 'Find new times')
  await wait(500)
  const found = getDoc().proposals.at(-1)!
  check('missed sessions get new times from there', getDoc().ui.screen === 'calendar' && found.status === 'pending' && found.changes.some((c) => c.op === 'update_event' && c.eventId === 'missed-2'))
  dispatch({ type: 'proposal/resolve', proposalId: found.id, accept: [], reject: found.changes.map((c) => c.id), at: Date.now() })
  dispatch({ type: 'event/remove', id: 'missed-2' })
  for (const id of ['late-1', 'late-2']) dispatch({ type: 'todo/remove', id })
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
  await wait(400)

  // ---- Habits ----
  dispatch({ type: 'widget/add', widget: widget('habits'), to: 0 })
  await wait(600)
  await js(`document.querySelector('.habits form input').focus()`)
  await text('Selftest habit')
  await enter()
  const habit = () => getDoc().habits.find((h) => h.name === 'Selftest habit')
  const day = () => js<string>(`[...document.querySelectorAll('.habits li')].find((li) => li.textContent.includes('Selftest habit')).lastElementChild.getAttribute('aria-checked')`)
  const tickHabit = () => js(`[...document.querySelectorAll('.habits li')].find((li) => li.textContent.includes('Selftest habit')).lastElementChild.click()`)
  check('typing and Enter adds a habit', !!habit() && (await day()) === 'false')
  await tickHabit()
  await wait(300)
  check('its last circle is today', habit()?.days.join() === dayKey(Date.now(), getDoc().settings.timezone) && (await day()) === 'true', habit()?.days.join())
  await tickHabit()
  await wait(300)
  check('and can be cleared again', habit()?.days.length === 0)
  // In the field, Ctrl+Z is about the text.
  await js(`document.activeElement.blur()`)
  for (let i = 0; i < 3; i++) await key('Z', ['control'])
  check('and undone', !habit())

  // ---- To do ----
  dispatch({ type: 'widget/add', widget: widget('todo'), to: 0 })
  await wait(600)
  const todos = getDoc().todos.length
  await js(`document.querySelector('.todo form input').focus()`)
  await text('Selftest errand')
  await enter()
  const errand = () => getDoc().todos.find((x) => x.title === 'Selftest errand')
  check('typing and Enter adds a to-do', getDoc().todos.length === todos + 1 && !!errand() && (await has('.todo li', 'Selftest errand')))
  check('and the field is ready for the next', await js<boolean>(`document.activeElement === document.querySelector('.todo form input') && !document.activeElement.value`))
  await js(`document.activeElement.blur()`)
  const row = (selector: string) => js(`[...document.querySelectorAll('.todo li')].find((li) => li.textContent.includes('Selftest errand')).querySelector('${selector}').click()`)
  await row('[aria-label^="Find time"]')
  await wait(400)
  const planned = getDoc().events.find((e) => e.id === errand()?.eventId)
  const tz = getDoc().settings.timezone
  const open = planned && [480, 1200].map((m) => atTime(dayKey(planned.start, tz), m, tz))
  check('a to-do can be given time in the calendar', !!planned && planned.title === 'Selftest errand' && planned.start >= Date.now() && planned.start >= open![0] && planned.end <= open![1])
  await row('.check')
  await wait(400)
  check('ticking it ticks the event too', !!errand()?.doneAt && getDoc().events.find((e) => e.id === planned?.id)?.done === true)
  for (let i = 0; i < 3; i++) await key('Z', ['control'])
  check('and all of it can be undone', getDoc().todos.length === todos && !getDoc().events.some((e) => e.title === 'Selftest errand'))

  // ---- Links ----
  dispatch({ type: 'widget/add', widget: widget('links'), to: 0 })
  await wait(600)
  await press('.widget-links .btn', 'Add a link')
  await text('not a link')
  await enter()
  check('nonsense is not taken for a link', await has('.widget-links [role="alert"]'))
  await js(`document.querySelector('.widget-links input').select()`)
  await text('www.nrk.no/sport')
  await enter()
  check('a link is saved with a name', JSON.stringify(find('links').config.links) === JSON.stringify([{ url: 'https://www.nrk.no/sport', title: 'Nrk' }]))
  await click(...(await js<[number, number]>(`(() => { const r = document.querySelector('.widget-links header button').getBoundingClientRect(); return [r.left + 9, r.top + 9] })()`)))
  check('and shows when done', await has('.widget-links .links button', 'Nrk'))

  // ---- Free time ----
  dispatch({ type: 'widget/add', widget: widget('freeTime'), to: 0 })
  await wait(600)
  const events = getDoc().events.length
  await js(`document.querySelector('.free-slot').click()`)
  await wait(500)
  check('clicking a gap adds an event in it', getDoc().events.length === events + 1 && (await has('.panel')))
  await key('Escape')
  await js(`document.activeElement.blur()`)
  await key('Z', ['control'])
  dispatch({ type: 'widget/reset' })
}
