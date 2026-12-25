// The calendar views themselves: what is drawn where, dragging in every view, and the keyboard.

import { DAY, MIN, addDays, atTime, dayKey, fmtTime, startOfWeek } from '../../core/time'
import type { LocalEvent } from '../../core/types'
import { newId } from '../../core/util'
import type { Driver } from './driver'

export async function views({ dispatch, getDoc, win, wait, js, mouse, drag, click, key, rectOf, has, check }: Driver): Promise<void> {
  const tz = getDoc().settings.timezone
  const settings = getDoc().settings
  const devtools = win.webContents.debugger
  // A quiet week, far enough ahead that the demo timetable has ended.
  const monday = addDays(startOfWeek(dayKey(Date.now(), tz), 1), 15 * 7)
  const day = (i: number) => addDays(monday, i)
  const calendarId = getDoc().calendars.find((c) => c.kind === 'local')!.id
  const event = (id: string) => getDoc().events.find((e) => e.id === id)!
  const add = (patch: Partial<LocalEvent>): string => {
    const id = newId()
    dispatch({ type: 'event/add', event: { id, calendarId, title: 'Test', start: 0, end: 0, ...patch } })
    return id
  }
  const timed = (title: string, date: string, from: number, to: number) => add({ title, start: atTime(date, from, tz), end: atTime(date, to, tz) })
  const allDay = (title: string, first: string, after: string) => add({ title, allDay: true, date: first, endDate: after })
  const show = async (view: 'month' | 'week' | 'day' | 'agenda', date: string) => {
    await key('Escape')
    dispatch({ type: 'ui/update', patch: { screen: 'calendar', view, date, dockOpen: false, sidebarOpen: false, viewId: null } })
    await wait(700)
    await js(`document.activeElement.blur()`)
  }
  const box = async (id: string) => (await rectOf(`[data-key="l:${id}"]`))!
  const cell = async (date: string) => (await rectOf(`.month-cell[data-day="${date}"], .tg-col[data-day="${date}"]`))!
  const middle = (r: { left: number; top: number; width: number; height: number }): [number, number] => [r.left + r.width / 2, r.top + r.height / 2]
  const focus = (selector: string) => js(`document.querySelector(${JSON.stringify(selector)}).focus()`)
  /** A button answers to the character of the key, which the driver's `key` leaves out. */
  const pressButton = async (keyCode: 'Return' | 'Space') => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
    win.webContents.sendInputEvent({ type: 'char', keyCode: keyCode === 'Return' ? '\r' : ' ' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
    await wait(400)
  }
  const panel = () => js<boolean>(`!!document.querySelector('.panel')`)
  /** Pixels per minute, and the minute at the top of the grid. */
  const scale = () => js<{ px: number; from: number }>(`(() => { const d = document.querySelectorAll('.tg-hours div'); return { px: d[0].getBoundingClientRect().height / 60, from: (Number(d[1].textContent.slice(0, 2)) - 1) * 60 } })()`)
  const yAt = async (date: string, minute: number) => {
    const { px, from } = await scale()
    return (await cell(date)).top + (minute - from) * px
  }
  const clock = (ms: number) => `${dayKey(ms, tz)} ${fmtTime(ms, tz)}`
  /** What is actually on top at a point: the test for "can be clicked". */
  const keyAt = (x: number, y: number) => js<string | null>(`document.elementFromPoint(${x}, ${y})?.closest('[data-key]')?.dataset.key ?? null`)

  // ---- New events (H7, L4) ----
  await show('week', monday)
  const events = getDoc().events.length
  const undoBefore = await js<string>(`window.pace.getState().then((s) => s.undo + '|' + s.redo)`)
  const col = await cell(day(2))
  const x = col.left + col.width / 2
  await click(x, await yAt(day(2), 600))
  check('a click on an empty hour opens a new event', (await panel()) && (await has('.ev', 'New event')))
  await click(x, await yAt(day(2), 900))
  check('the next click only closes the panel, and the untouched event is gone', !(await panel()) && !(await has('.ev', 'New event')) && getDoc().events.length === events)
  await click(x, await yAt(day(2), 600))
  await key('Escape')
  check('Esc on an untouched new event leaves nothing behind, also not in undo', !(await has('.ev', 'New event')) && getDoc().events.length === events && (await js<string>(`window.pace.getState().then((s) => s.undo + '|' + s.redo)`)) === undoBefore)

  const y = await yAt(day(2), 10 * 60 + 5)
  mouse('mouseMove', x, y)
  mouse('mouseDown', x, y)
  mouse('mouseMove', x + 1, y + 5)
  mouse('mouseUp', x + 1, y + 5)
  await wait(400)
  for (const ch of 'Wobble') win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
  await key('Enter')
  const wobble = getDoc().events[getDoc().events.length - 1]
  check('a click that wobbles 5 pixels makes an event of the usual length', wobble.title === 'Wobble' && wobble.end - wobble.start === settings.defaultEventMinutes * MIN, `${(wobble.end - wobble.start) / MIN} min`)
  await key('Escape')
  await key('Z', ['control'])
  check('a new event with a name is one step in undo', getDoc().events.length === events)

  // ---- Short and overlapping events (M14, L12) ----
  const short = timed('Short', day(5), 17 * 60, 17 * 60 + 5)
  timed('After short', day(5), 17 * 60 + 5, 18 * 60 + 5)
  const late = timed('Late', day(5), 24 * 60 - 5, 24 * 60)
  const six = Array.from({ length: 6 }, (_, i) => timed(`Group ${i + 1}`, day(6), 600 + i * 10, 720))
  await wait(500)
  const s = await box(short)
  check('a five minute event is seen and can be clicked beside the next one', s.height >= 18 && s.width > 60 && (await keyAt(...middle(s))) === `l:${short}`)
  await js(`document.querySelector('.tg-scroll').scrollTop = 9999`)
  await wait(100)
  const l = await box(late)
  check('an event just before midnight is inside the grid', l.bottom <= (await cell(day(5))).bottom + 1 && l.height >= 18)
  const widths = await js<number[]>(`${JSON.stringify(six)}.map((id) => document.querySelector('[data-key="l:' + id + '"]')).filter(Boolean).map((e) => e.getBoundingClientRect().width)`)
  const strip = await js<string>(`document.querySelector('.ev-more')?.textContent ?? ''`)
  check('of six overlapping events the first are readable and the rest are counted', widths.length >= 2 && Math.min(...widths) >= 50 && strip === `+${6 - widths.length}`, `${widths.map(Math.round).join(', ')} px, ${strip}`)
  await click(...middle((await rectOf('.ev-more'))!))
  check('the count opens the day with all six', (await js<number>(`[...document.querySelectorAll('.peek-row')].filter((r) => r.textContent.includes('Group')).length`)) === 6)
  await show('day', day(6))
  const inDay = await js<number[]>(`${JSON.stringify(six)}.map((id) => document.querySelector('[data-key="l:' + id + '"]')?.getBoundingClientRect().width ?? 0)`)
  check('the day view shows all six side by side', Math.min(...inDay) > 100, inDay.map(Math.round).join(', '))

  // ---- Past midnight (L3) ----
  await show('week', monday)
  const evening = timed('Evening', day(1), 23 * 60, 24 * 60)
  await wait(500)
  await js(`document.querySelector('.tg-scroll').scrollTop = 9999`)
  await wait(100)
  const e = await box(evening)
  const { px } = await scale()
  await drag(e.left + 20, e.top + 6, e.left + 20, e.top + 6 + 60 * px)
  check('an event can be dragged past midnight', event(evening).start === atTime(day(2), 0, tz) && event(evening).end === atTime(day(2), 60, tz), clock(event(evening).start))

  // ---- A night that goes into the second day ----
  const night = timed('Night', day(3), 22 * 60, 26 * 60)
  await wait(500)
  await js(`document.querySelector('.tg-scroll').scrollTop = 0`)
  await wait(100)
  const second = await js<{ left: number; top: number }>(`(() => { const r = [...document.querySelectorAll('[data-key="l:${night}"]')][1].getBoundingClientRect(); return { left: r.left, top: r.top } })()`)
  const thursday = await cell(day(3))
  await drag(second.left + 20, second.top + 20, second.left + 20 - thursday.width, second.top + 20 + 60 * (await scale()).px)
  check('an event grabbed on its second day moves by what the pointer moved', event(night).start === atTime(day(2), 23 * 60, tz) && event(night).end === atTime(day(3), 3 * 60, tz), `${clock(event(night).start)} to ${clock(event(night).end)}`)

  // ---- The days with 23 and 25 hours (L2) ----
  for (const date of ['2027-03-28', '2027-10-31']) {
    await show('week', date)
    const early = timed('Early', date, 0, 15)
    await wait(500)
    await js(`document.querySelector('.tg-scroll').scrollTop = 0`)
    await wait(100)
    const c = await cell(date)
    await drag(c.left + 20, (await yAt(date, 60)) + 2, c.left + 20, (await yAt(date, 5 * 60)) + 2)
    for (const ch of 'Clock change') win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await key('Enter')
    const made = getDoc().events[getDoc().events.length - 1]
    check(`dragging from 01 to 05 on ${date} makes 01 to 05`, made.title === 'Clock change' && made.start === atTime(date, 60, tz) && made.end === atTime(date, 300, tz), `${fmtTime(made.start, tz)}–${fmtTime(made.end, tz)}`)
    await key('Escape')
    const b = await box(made.id)
    const step = 60 * (await scale()).px
    await drag(b.left + 20, b.bottom - 3, b.left + 20, b.bottom - 3 + step)
    check(`and its end can be dragged to 06`, event(made.id).end === atTime(date, 360, tz), fmtTime(event(made.id).end, tz))
    dispatch({ type: 'event/remove', id: made.id })
    dispatch({ type: 'event/remove', id: early })
  }

  // ---- Bars across days, in the all-day row (L6) ----
  await show('week', monday)
  const trip = allDay('Trip', day(1), day(4))
  await wait(500)
  const wide = (await cell(day(0))).width
  let bar = await box(trip)
  check('three days are one bar across three columns', (await js<number>(`document.querySelectorAll('[data-key="l:${trip}"]').length`)) === 1 && Math.abs(bar.width - 3 * wide) < 12, `${Math.round(bar.width)} px`)
  await drag(bar.left + 1.5 * wide, bar.top + 9, bar.left + 2.5 * wide, bar.top + 9)
  check('the bar can be dragged, also from its middle', event(trip).date === day(2) && event(trip).endDate === day(5), `${event(trip).date} to ${event(trip).endDate}`)
  bar = await box(trip)
  await drag(bar.right - 3, bar.top + 9, bar.right - 3 + wide, bar.top + 9)
  check('its end can be dragged a day further', event(trip).date === day(2) && event(trip).endDate === day(6))
  bar = await box(trip)
  await drag(bar.left + 3, bar.top + 9, bar.left + 3 + 5 * wide, bar.top + 9)
  check('its start stops at the last day', event(trip).date === day(5) && event(trip).endDate === day(6), `${event(trip).date} to ${event(trip).endDate}, dragged from ${Math.round(bar.left)} with days ${Math.round(wide)} wide`)
  await key('Z', ['control'])

  // Two quick drags while the window has not heard of the first one yet, as on a busy computer.
  const send = win.webContents.send
  win.webContents.send = (...args) => void setTimeout(() => send.apply(win.webContents, args), 2000)
  const twice = allDay('Twice', day(0), day(2))
  await wait(2500)
  bar = await box(twice)
  await drag(bar.right - 3, bar.top + 9, bar.right - 3 + wide, bar.top + 9)
  // The clock moves on in between, as it does twice a minute.
  await js(`window.dispatchEvent(new Event('focus'))`)
  await wait(100)
  bar = await box(twice)
  check('the first of two quick drags is seen at once', Math.abs(bar.width - 3 * wide) < 12, `${Math.round(bar.width / wide)} days`)
  await drag(bar.left + 3, bar.top + 9, bar.left + 3 + wide, bar.top + 9)
  check('a second drag builds on the first, also before that is saved', event(twice).date === day(1) && event(twice).endDate === day(3), `${event(twice).date} to ${event(twice).endDate}`)
  win.webContents.send = send
  await wait(2200)
  dispatch({ type: 'event/remove', id: twice })

  bar = await box(trip)
  await click(...middle(bar))
  check('a click on the bar opens it', await panel())
  await key('Escape')
  const spot = (await rectOf(`.tg-allday-cell[data-day="${day(0)}"]`))!
  await click(spot.left + 30, spot.top + 6)
  await js(`[...document.querySelectorAll('.panel [role="radio"]')].find((e) => e.innerText === 'Event').click()`)
  for (const ch of 'Bill') win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
  await pressButton('Return')
  const bill = getDoc().events[getDoc().events.length - 1]
  check('a click in the all-day row makes an all-day event', bill.title === 'Bill' && bill.allDay === true && bill.date === day(0) && bill.endDate === day(1))

  // ---- The month (L5) ----
  await show('month', monday)
  const from = await cell(day(3))
  const target = await cell(day(4))
  bar = await box(trip)
  await drag(from.left + 30, bar.top + 9, target.left + 30, bar.top + 9)
  check('in the month, a bar grabbed on its second day moves one day when the pointer does', event(trip).date === day(3) && event(trip).endDate === day(7), `${event(trip).date} to ${event(trip).endDate}`)
  bar = await box(trip)
  await drag(bar.right - 3, bar.top + 9, bar.right - 3 - target.width, bar.top + 9)
  check('its end can be dragged in the month too', event(trip).date === day(3) && event(trip).endDate === day(6))
  const nightChip = await box(night)
  const tuesday = await cell(day(1))
  await drag(nightChip.left + 30, nightChip.top + 9, tuesday.left + 30, tuesday.top + 60)
  check('an event dragged in the month keeps its time', event(night).start === atTime(day(1), 23 * 60, tz) && event(night).end - event(night).start === 4 * 60 * MIN, clock(event(night).start))
  const empty = await cell(day(0))
  await click(...middle(await box(night)))
  const opened = await panel()
  await click(empty.left + empty.width / 2, empty.bottom - 12)
  check('with the panel open, a click on a day only closes it', opened && !(await panel()) && !(await js<boolean>(`!!document.querySelector('.peek')`)))

  // ---- Exams and hand-ins in every view (M17, M18) ----
  const subject = getDoc().subjects[0]
  const deadline = { id: newId(), title: 'Views hand-in', dueAt: atTime(day(1), 23 * 60 + 59, tz) }
  dispatch({ type: 'subject/update', id: subject.id, patch: { examAt: atTime(day(1), 9 * 60, tz) } })
  dispatch({ type: 'deadline/add', subjectId: subject.id, deadline })
  const isDone = () => !!getDoc().subjects[0].deadlines.find((d) => d.id === deadline.id)?.done
  for (const view of ['month', 'week', 'day', 'agenda'] as const) {
    await show(view, view === 'agenda' ? monday : day(1))
    check(`the exam and the hand-in are in the ${view} view`, (await has(`[data-key="x:${subject.id}"]`, `${subject.code} exam`)) && (await has(`[data-key="d:${deadline.id}"]`, 'Views hand-in')))
    const tick = (await rectOf(`[data-key="d:${deadline.id}"] .check`))!
    await click(...middle(tick))
    const ticked = isDone()
    const item = view === 'agenda' ? `[data-key="d:${deadline.id}"] .agenda-main` : `[data-key="d:${deadline.id}"]`
    await focus(item)
    await pressButton('Space')
    check(`${view}: a click on the circle hands it in, Space takes it back`, ticked && !isDone())
    await focus(item)
    await pressButton('Return')
    check(`${view}: Enter on a hand-in opens its class`, await js<boolean>(`!!document.querySelector('.sp')`))
    await key('Escape')
  }
  await show('month', monday)
  await js(`document.querySelector('.month-cell[data-day="${day(1)}"] .daynum').click()`)
  await wait(400)
  check('the day panel lists the exam and the hand-in', (await has('.peek-row', `${subject.code} exam`)) && (await has('.peek-row', 'Views hand-in')))
  await focus(`.peek-row[data-key="d:${deadline.id}"] button:not(.check)`)
  await pressButton('Space')
  check('Space hands it in from the day panel', isDone())
  await key('Escape')
  const lecture = add({ title: `${subject.code} Exam`, start: atTime(day(1), 540, tz), end: atTime(day(1), 780, tz) })
  await wait(400)
  check('an exam that is already an event is not shown twice', !(await has(`[data-key="x:${subject.id}"]`)))
  dispatch({ type: 'event/remove', id: lecture })

  // ---- Space, Enter and the circle (L7, L8) ----
  const walk = timed('Walk', day(4), 12 * 60, 14 * 60)
  for (const view of ['month', 'week', 'day', 'agenda'] as const) {
    await show(view, view === 'agenda' ? monday : day(4))
    const item = `[data-key="l:${walk}"]${view === 'agenda' ? ' .agenda-main' : ''}`
    await focus(item)
    await pressButton('Space')
    const on = event(walk).done
    await pressButton('Space')
    check(`${view}: Space ticks the focused event off and on again`, on === true && !event(walk).done && !(await panel()))
    await pressButton('Return')
    check(`${view}: Enter opens the focused event`, await panel())
  }
  await show('week', monday)
  await focus(`[data-key="l:${walk}"] .check`)
  await pressButton('Return')
  check('Enter on the circle only ticks', event(walk).done === true && !(await panel()))
  await pressButton('Space')
  check('Space on the circle ticks once', !event(walk).done)

  // ---- Week numbers when the week starts on Sunday (L1) ----
  dispatch({ type: 'settings/update', patch: { weekStart: 0, showWeekNumbers: true } })
  await show('week', monday)
  const headline = await js<string>(`document.querySelector('.top h1').textContent.match(/Week (\\d+)/)[1]`)
  check('the grid and the headline agree on the week', (await js<string>(`document.querySelector('.tg-gutter').textContent`)) === `wk ${headline}`, headline)
  await show('month', monday)
  const row = await js<string>(`document.querySelector('.month-cell[data-day="${monday}"]').parentElement.querySelector('.month-wk').textContent`)
  check('and so does the month', row === headline, row)
  dispatch({ type: 'settings/update', patch: { showWeekNumbers: false, showWeekends: false } })
  await wait(400)
  const cells = await js<number[]>(`[...document.querySelectorAll('.month-row')][1].querySelectorAll('.month-cell').length ? [...[...document.querySelectorAll('.month-row')][1].querySelectorAll('.month-cell')].map((c) => c.getBoundingClientRect().width) : []`)
  check('without week numbers and weekends the days still fill the month', cells.length === 5 && Math.max(...cells) - Math.min(...cells) < 2 && cells[0] > 200, cells.map(Math.round).join(', '))
  dispatch({ type: 'settings/update', patch: { weekStart: settings.weekStart, showWeekNumbers: settings.showWeekNumbers, showWeekends: settings.showWeekends } })

  // ---- Motion ----
  await show('week', monday)
  const moving = () => js<number>(`(document.querySelector('.top [aria-label="Next"]').click(), new Promise((r) => setTimeout(() => r(document.getAnimations().filter((a) => a.effect.target?.classList?.contains('enters')).length), 60)))`)
  check('the events slide in when the week changes', (await moving()) > 0)
  await devtools.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  check('and stand still with reduced motion', (await moving()) === 0)

  // Leave the demo data as it was found.
  const mine = getDoc().events.filter((ev) => ev.start > Date.now() + 60 * DAY || (ev.date && ev.date > addDays(dayKey(Date.now(), tz), 60)))
  for (const ev of mine) dispatch({ type: 'event/remove', id: ev.id })
  dispatch({ type: 'subject/update', id: subject.id, patch: { examAt: subject.examAt } })
  dispatch({ type: 'deadline/remove', subjectId: subject.id, id: deadline.id })
}
