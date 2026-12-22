// Nothing you type is lost, nothing half-typed is saved, and undo undoes one thing.

import { HOUR, MIN, addDays, atTime, dayKey, fmtHHMM, minutesOfDay, startOfWeek } from '../../core/time'
import type { LocalEvent } from '../../core/types'
import type { Driver } from './driver'

export async function data({ dispatch, getDoc, win, wait, js, click, key, rectOf, has, press, check, remindersAt }: Driver): Promise<void> {
  const tz = getDoc().settings.timezone
  const monday = addDays(startOfWeek(dayKey(Date.now(), tz), 1), 7)
  const cal = getDoc().calendars.find((c) => c.kind === 'local' && c.visible)!
  const id = 'data-test'
  const ev = (): LocalEvent => getDoc().events.find((e) => e.id === id)!
  const time = (at: number) => fmtHHMM(minutesOfDay(at, tz))
  const settings = getDoc().settings
  dispatch({ type: 'settings/update', patch: { hour12: false } })
  dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week', date: monday, dockOpen: false, sidebarOpen: false, viewId: null } })
  dispatch({ type: 'event/add', event: { id, calendarId: cal.id, title: 'Data test', start: atTime(addDays(monday, 5), 13 * 60, tz), end: atTime(addDays(monday, 5), 14 * 60, tz) } })
  await wait(700)

  const type = async (text: string) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(150)
  }
  const open = async () => {
    const r = (await rectOf(`[data-key="l:${id}"]`))!
    await click(r.left + r.width / 2, r.top + r.height - 8)
  }
  const into = (label: string, select = true) => js(`(() => { const el = document.querySelector('.panel [aria-label="${label}"]'); el.focus(); ${select ? 'el.select()' : ''} })()`)
  const outside = async () => {
    const r = (await rectOf('.tg-hours'))!
    await click(r.left + 8, r.top + r.height / 2)
  }

  // Typed text survives every way out.
  await open()
  await into('Notes')
  await type('Bring the red folder')
  await key('Escape')
  check('Esc in the notes closes the panel and keeps the text', ev().notes === 'Bring the red folder' && !(await has('.panel')), ev().notes)
  await open()
  await into('Title')
  await type('Renamed')
  await outside()
  check('a click outside keeps a typed title', ev().title === 'Renamed', ev().title)

  // Dates and times are saved when they are done, as one step.
  await open()
  await into('Start')
  await type('1')
  check('a half-typed time is not saved', time(ev().start) === '13:00', time(ev().start))
  await type('530')
  await key('Enter')
  check('a typed time is saved and keeps the length', time(ev().start) === '15:30' && time(ev().end) === '16:30', `${time(ev().start)} to ${time(ev().end)}`)
  await into('Start')
  await type('99')
  await key('Tab')
  check('a time that is not a time goes back', time(ev().start) === '15:30' && (await js<string>(`document.querySelector('.panel [aria-label="Start"]').value`)) === '15:30')
  await js(`document.activeElement.blur()`)
  await key('Escape')
  await key('Z', ['control'])
  check('one undo takes back the whole time', time(ev().start) === '13:00', time(ev().start))

  await open()
  await into('Date', false)
  await wait(200)
  check('a date field opens a small month', await has('.date-pop .mini-day'))
  await key('Escape')
  check('Esc closes the month and leaves the panel', !(await has('.date-pop')) && (await has('.panel')))
  await js(`document.activeElement.blur()`)
  const goal = addDays(monday, 4)
  const box = (await rectOf('.panel .date-field'))!
  await click(box.left + 20, box.top + box.height / 2)
  const day = (await rectOf(`.date-pop [aria-label="${goal}"]`))!
  await click(day.left + day.width / 2, day.top + day.height / 2)
  check('picking a day moves the event and keeps its time', dayKey(ev().start, tz) === goal && time(ev().start) === '13:00', `${dayKey(ev().start, tz)} ${time(ev().start)}`)

  // All day and back, several days, no class.
  const allDay = () => js(`document.querySelector('.panel [role="switch"][aria-label="All day"]').click()`)
  await allDay()
  await wait(300)
  await into('Last day')
  await type(addDays(goal, 2))
  await js(`document.activeElement.blur()`)
  await wait(300)
  check('an all-day event can span several days', ev().date === goal && ev().endDate === addDays(goal, 3), `${ev().date} to ${ev().endDate}`)
  await allDay()
  await wait(300)
  check('turning all day off brings the time back', !ev().allDay && time(ev().start) === '13:00' && time(ev().end) === '14:00', `${time(ev().start)} to ${time(ev().end)}`)
  await js(`(() => { const el = document.querySelector('.panel [aria-label="Class"]'); el.value = 'none'; el.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await wait(300)
  check('an event can be kept out of every class', ev().subjectId === null)

  // Repeats.
  const series = () => getDoc().events.filter((e) => e.seriesId && e.seriesId === ev()?.seriesId)
  await press('.panel-foot button', 'Repeat')
  await press('.panel-repeat .btn', 'Add')
  const once = series().map((e) => dayKey(e.start, tz))
  await press('.panel-foot button', 'Repeat')
  await press('.panel-repeat .btn', 'Add')
  const twice = series().map((e) => dayKey(e.start, tz))
  check('repeating again continues the series instead of doubling it', once.length === 5 && twice.length === 9 && new Set(twice).size === 9, `${once.length}, then ${twice.length}`)
  await key('Escape')
  dispatch({ type: 'event/removeSeries', seriesId: ev().seriesId! })
  await wait(300)

  // Undo.
  const toasts = () => js<number>(`document.querySelectorAll('.toast').length`)
  const add = (n: string) => dispatch({ type: 'event/add', event: { id: `undo-${n}`, calendarId: cal.id, title: n, start: atTime(monday, 600, tz), end: atTime(monday, 660, tz) } })
  add('a')
  await wait(400)
  await press('.toast .toast-x')
  await press('.toast .toast-x')
  await press('.toast .toast-x')
  const quiet = await toasts()
  add('b')
  await wait(400)
  check('the same change twice offers undo twice', quiet === 0 && (await toasts()) === 1, `${quiet}, then ${await toasts()}`)
  dispatch({ type: 'calendar/update', id: cal.id, patch: { visible: false } })
  await wait(200)
  await press('.toast button', 'Undo')
  check('undo leaves a calendar hidden that was hidden since', !getDoc().events.some((e) => e.id === 'undo-b') && getDoc().events.some((e) => e.id === 'undo-a') && getDoc().calendars.find((c) => c.id === cal.id)!.visible === false)
  dispatch({ type: 'calendar/update', id: cal.id, patch: { visible: true } })
  dispatch({ type: 'event/remove', id: 'undo-a' })

  // Reminders.
  const soon = Date.now() + 10 * MIN
  remindersAt(Date.now())
  dispatch({ type: 'event/add', event: { id: 'remind', calendarId: cal.id, title: 'Remind me', start: soon + 5000, end: soon + HOUR } })
  const first = remindersAt(Date.now() + 6000).map((r) => r.title)
  const again = remindersAt(Date.now() + 9000).map((r) => r.title)
  check('an event reminds once, ten minutes ahead', first.includes('Remind me') && !again.includes('Remind me'), first.join())
  dispatch({ type: 'event/remove', id: 'remind' })

  // Dialogs.
  await key(',', ['control'])
  await wait(300)
  const inside = () => js<boolean>(`!!document.querySelector('.modal')?.contains(document.activeElement)`)
  await key('Tab', ['shift'])
  const back = await inside()
  for (let i = 0; i < 3; i++) await key('Tab')
  check('Tab stays inside a dialog', back && (await inside()))
  const head = (await rectOf('.modal-head h2'))!
  await click(head.left + 10, head.top + head.height / 2)
  await key('Escape')
  check('Esc closes a dialog after a click on its heading', !(await has('.modal')))
  dispatch({ type: 'settings/update', patch: { hour12: settings.hour12 } })
}
