// Typing an event: what the preview promises and what ends up in the document.

import { addDays, atTime, dayKey, startOfWeek, weekdayOf } from '../../core/time'
import type { Driver } from './driver'

export async function quickadd({ dispatch, getDoc, win, wait, js, click, key, rectOf, has, check }: Driver): Promise<void> {
  const tz = getDoc().settings.timezone
  const today = dayKey(Date.now(), tz)
  const next = (weekday: number) => addDays(today, (weekday - weekdayOf(today) + 7) % 7)
  // Later than today, so the hour the test runs at does not matter.
  const monday = addDays(startOfWeek(today, 1), 7)
  const type = async (text: string) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(300)
  }
  const preview = () => js<string>(`document.querySelector('.quick-when')?.innerText ?? ''`)
  const ask = async (text: string) => {
    await key('N')
    await type(text)
    return preview()
  }
  // A form is sent by the character Enter types, not by the key going down.
  const submit = async () => {
    win.webContents.sendInputEvent({ type: 'char', keyCode: 'Enter' })
    await wait(400)
  }
  const saved = (title: string) => getDoc().events.filter((e) => e.title === title)
  const before = getDoc()
  dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week', date: today, dockOpen: false, sidebarOpen: false, viewId: null } })
  await wait(500)

  // 1. Norwegian.
  let shown = await ask('Møte mandag uke 40 10-12')
  await key('Enter')
  let [e] = saved('Møte')
  check('quick add reads a Norwegian day and week', shown.includes('Monday') && shown.includes('10:00–12:00') && !!e && weekdayOf(dayKey(e.start, tz)) === 1 && e.end - e.start === 7_200_000, shown.split('\n')[0])
  check('the calendar moves to the new event', !!e && getDoc().ui.date === dayKey(e.start, tz))

  // 2. Across midnight.
  shown = await ask('Nattevakt fredag 22-02')
  await key('Enter')
  ;[e] = saved('Nattevakt')
  check('a party can end the next day', shown.includes('the next day') && !!e && dayKey(e.start, tz) !== dayKey(e.end, tz) && e.end > e.start && weekdayOf(dayKey(e.start, tz)) === 5, shown.split('\n')[0])

  // 3. Repeats are one series and one undo step.
  shown = await ask('Selftest yoga hver mandag 18-19 6 ganger')
  await key('Enter')
  const yoga = saved('Selftest yoga')
  check('"hver mandag" makes a series', yoga.length === 6 && new Set(yoga.map((x) => x.seriesId)).size === 1 && !!yoga[0].seriesId && yoga.every((x) => weekdayOf(dayKey(x.start, tz)) === 1), `${yoga.length} events`)
  check('the preview says how often and until when', shown.includes('Every Monday until') && shown.includes('6 times'), shown.replace(/\n/g, ' | '))
  await key('Z', ['control'])
  check('one undo takes the series back', saved('Selftest yoga').length === 0)

  // 4. Several days, and words that only look like times.
  const from = addDays(monday, 1)
  const to = addDays(monday, 4)
  const dm = (day: string) => `${Number(day.slice(8))}.${Number(day.slice(5, 7))}`
  shown = await ask(`Selftest trip ${dm(from)}-${dm(to)}`)
  await key('Enter')
  ;[e] = saved('Selftest trip')
  check('two dates make one event over those days', !!e?.allDay && e.date === from && e.endDate === addDays(to, 1), shown.split('\n')[0])
  await ask('Read chapter 3-5')
  await key('Enter')
  ;[e] = saved('Read chapter 3-5')
  check('"chapter 3-5" is not a time', !!e?.allDay && e.date === today)

  // 5. The preview knows the clock setting, the class, and what would hide the event.
  dispatch({ type: 'settings/update', patch: { hour12: true } })
  shown = await ask('MATH2100 øving 11 monday 14-16')
  check('the preview follows the 12-hour clock', shown.includes('2pm–4pm'), shown.split('\n')[0])
  check('the preview shows the class', await has('.quick-class', 'MATH2100'))
  check('nothing is said to be hidden when it is not', !(await has('.quick-hidden')))
  await key('Escape')
  dispatch({ type: 'settings/update', patch: { hour12: false, showWeekends: false } })
  shown = await ask('Skitur saturday 10-12')
  check('the preview says when a hidden weekend swallows the event', await has('.quick-hidden', 'Weekends are hidden'), shown.replace(/\n/g, ' | '))
  await key('Escape')
  dispatch({ type: 'settings/update', patch: { showWeekends: true } })
  dispatch({ type: 'ui/update', patch: { viewId: getDoc().views[0].id } })
  await wait(300)
  await ask('Dentist monday 14:00')
  check('the preview says when the active view leaves it out', await has('.quick-hidden', getDoc().views[0].name))
  await key('Escape')

  // 6. The day panel: same words, its own day, and #calendar.
  dispatch({ type: 'ui/update', patch: { viewId: null, view: 'month', date: today } })
  await wait(600)
  const cell = (await rectOf('.month-cell.today'))!
  await click(cell.left + cell.width / 2, cell.top + 12)
  await js(`document.querySelector('.peek-add input').focus()`)
  await type('Selftest swim 10-11 #events')
  shown = await preview()
  await submit()
  ;[e] = saved('Selftest swim')
  const events = getDoc().calendars.find((c) => c.name === 'Events')!
  check('the day panel puts #events in that calendar, on its day', shown.includes('Events') && e?.calendarId === events.id && e.start === atTime(today, 600, tz), shown.replace(/\n/g, ' | '))
  check('the field is ready for the next one', (await js<string>(`document.querySelector('.peek-add input').value`)) === '')
  await type('Selftest call saturday 12:00')
  await submit()
  ;[e] = saved('Selftest call')
  check('a day named in the day panel wins', !!e && [next(6), addDays(next(6), 7)].includes(dayKey(e.start, tz)))
  await key('Escape')

  // Leave the calendar as it was for the parts that follow.
  for (const x of getDoc().events) if (!before.events.some((b) => b.id === x.id)) dispatch({ type: 'event/remove', id: x.id })
  dispatch({ type: 'ui/update', patch: before.ui })
  await wait(300)
}
