const { writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join } = require('path')

// The places in the calendar where an event could end up somewhere the student did not put it, or out of sight.
module.exports = async ({ js, key, press, type, wait, shot, act, has, check, doc, drag, files }) => {
  const at = (day, minute) =>
    js(`(() => {
      const [scroller, hours] = [document.querySelector('.tg-scroll'), [...document.querySelectorAll('.tg-hours > div')]]
      const hour = hours[0].getBoundingClientRect().height
      const y = (${minute} / 60 - Number(hours[1].textContent.trim().split(':')[0]) + 1) * hour
      scroller.scrollTop = Math.max(0, y - scroller.clientHeight / 2)
      const col = document.querySelector('.tg-col[data-day="${day}"]').getBoundingClientRect()
      return { x: col.left + col.width * 0.8, y: col.top + y + 1 }
    })()`)
  const go = async (view, date) => (await act({ type: 'ui/update', patch: { screen: 'calendar', view, date, viewId: null, sidebarOpen: true } }), await wait(500))
  const tz = (await doc()).settings.timezone
  const clock = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(ms)
  const last = async () => (await doc()).events.at(-1)
  const close = async () => (await has('.panel')) && (await key('Escape'), await wait(300))
  const draw = async (day, from, to, title) => {
    const [a, b] = [await at(day, from), await at(day, to)]
    await drag(a.x, a.y, b.x, b.y)
    await wait(300)
    if (await has('.panel')) (await type(title), await key('Enter'), await wait(200), await close())
    await wait(300)
    return last()
  }
  // A week of its own, with nothing in the way.
  const [mon, tue, wed] = ['2027-08-02', '2027-08-03', '2027-08-04']
  await go('week', mon)

  const down = await draw(mon, 610, 690, 'Down')
  check('drawn down, it ends where the pointer is', clock(down.start).endsWith('10:00') && clock(down.end).endsWith('11:30'), `${clock(down.start)} ${clock(down.end)}`)
  const up = await draw(tue, 895, 810, 'Up')
  check('drawn up, the pressed quarter is in it', clock(up.start).endsWith('13:30') && clock(up.end).endsWith('15:00'), `${clock(up.start)} ${clock(up.end)}`)

  await js(`document.querySelector('.tg-scroll').scrollTop = 0`)
  await wait(200)
  const block = await js(`(() => { const r = document.querySelector('.ev[data-key="l:${down.id}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 8, top: document.querySelector('.tg-scroll').getBoundingClientRect().top } })()`)
  await drag(block.x, block.y, block.x, block.top - 14)
  await wait(500)
  const lifted = (await doc()).events.find((e) => e.id === down.id)
  check('let go above the hours, it lies on the whole day', lifted.allDay === true && lifted.date === mon, JSON.stringify(lifted))
  const chip = await js(`(() => { const r = document.querySelector('.mchip[data-key="l:${down.id}"]').getBoundingClientRect(); return { x: r.left + 20, y: r.top + 8 } })()`)
  const there = await at(mon, 13 * 60 + 5)
  await drag(chip.x, chip.y, there.x, there.y)
  await wait(500)
  const lowered = (await doc()).events.find((e) => e.id === down.id)
  check('and dragged down again it has its length back', !lowered.allDay && clock(lowered.start).endsWith('13:00') && lowered.end - lowered.start === down.end - down.start, `${clock(lowered.start)} ${clock(lowered.end)}`)

  // Out of sight.
  await act({ type: 'view/add', view: { id: 'only', name: 'Only lectures', calendarIds: null, categories: ['lecture'] } })
  await act({ type: 'ui/update', patch: { viewId: 'only' } })
  await wait(400)
  const count = (await doc()).events.length
  await draw(wed, 600, 660, 'Unseen')
  check('a view that would hide it says so, and nothing is made', (await doc()).events.length === count && (await has('.toast', 'Hidden by the view "Only lectures"')))
  await shot('1-hidden')
  await act({ type: 'ui/update', patch: { viewId: null } })
  const own = (await doc()).calendars.filter((c) => c.kind === 'local')
  await js(`localStorage.setItem('pace.lastCalendar', ${JSON.stringify(own[0].id)})`)
  await act({ type: 'calendar/update', id: own[0].id, patch: { visible: false } })
  await wait(400)
  const seen = await draw(wed, 600, 660, 'Seen')
  check('with the last calendar off, it goes in one that shows', seen.title === 'Seen' && seen.calendarId !== own[0].id && (await has(`.ev[data-key="l:${seen.id}"]`)))
  await act({ type: 'calendar/update', id: own[0].id, patch: { visible: true } })

  // The panel.
  await press(`.ev[data-key="l:${seen.id}"]`)
  await wait(300)
  await press('.panel-foot .btn', 'Repeat')
  await press('.panel-repeat input[aria-label="How many more"]')
  await key('Backspace')
  check('the number can be emptied', (await js(`document.querySelector('.panel-repeat input[aria-label="How many more"]').value`)) === '')
  await type('6')
  check('and another one written', await has('.panel-repeat .btn', 'Add 6'))
  await close()

  // Over several days, across the clock change.
  const over = { id: 'over', calendarId: seen.calendarId, title: 'Trip', start: Date.parse('2027-03-19T17:00Z'), end: Date.parse('2027-03-21T11:00Z') }
  await act({ type: 'event/add', event: over })
  await go('month', '2027-03-19')
  await press('[data-key="l:over"]')
  await wait(300)
  await press('.panel-foot .btn', 'Repeat')
  await press('.panel-repeat input[aria-label="How many more"]')
  await key('Backspace')
  await type('1')
  await press('.panel-repeat .btn', 'Add 1')
  await wait(400)
  const copy = await last()
  check('a copy over the clock change ends at the same time', clock(copy.end) === clock(over.end).replace('21/', '28/'), clock(copy.end))
  await close()
  const marked = await js(`[...document.querySelectorAll('.side .mini button')].filter((b) => /^(19|20|21)$/.test(b.textContent.trim())).map((b) => [b.textContent.trim(), b.className])`)
  check('the small month marks each of its days', marked.filter(([, c]) => /busy/.test(c)).length >= 3, JSON.stringify(marked))

  // Last night, in the list of today.
  await act({ type: 'event/add', event: { id: 'late', calendarId: seen.calendarId, title: 'Cinema', start: Date.parse('2027-08-10T21:00Z'), end: Date.parse('2027-08-10T23:00Z') } })
  await go('agenda', '2027-08-11')
  const row = await js(`document.querySelector('.agenda-row[data-key="l:late"] .agenda-time')?.textContent`)
  check('the list says only when last night ends', row === 'until 01:00', row)
  await shot('2-list')

  // The last day cannot come before the first.
  await act({ type: 'event/add', event: { id: 'days', calendarId: seen.calendarId, title: 'Cabin', start: Date.parse('2027-09-06T22:00Z'), end: Date.parse('2027-09-09T22:00Z'), allDay: true, date: '2027-09-07', endDate: '2027-09-10' } })
  await go('week', '2027-09-06')
  await press('[data-key="l:days"]')
  await wait(300)
  const lastDay = () => js(`document.querySelector('.panel input[aria-label="Last day"]')?.value`)
  await press('.panel input[aria-label="Last day"]')
  await key('a', 'control')
  await type('1 sep')
  await key('Enter')
  await wait(400)
  const first = await js(`[...document.querySelectorAll('.panel input.date-field')][0].value`)
  check('a last day before the first becomes the first, also in the field', (await doc()).events.find((e) => e.id === 'days').endDate === '2027-09-08' && (await lastDay()) === first, `${await lastDay()} ${first}`)
  await close()

  // One lecture in two calendars: ticked before the second came, and one click takes the tick away from both.
  const addFile = async (name) => {
    files.open = join(tmpdir(), name)
    writeFileSync(files.open, ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', `UID:${name}`, 'DTSTART:20270913T080000Z', 'DTEND:20270913T100000Z', 'SUMMARY:ABC1234 Lecture', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'))
    if (!(await has('.side'))) (await key('b', 'control'), await wait(300))
    await press('.side button[aria-label="Add a calendar"]')
    await wait(400)
    await press('.modal .segmented button', 'From a file')
    await wait(200)
    await press('.modal .btn.primary')
    await wait(1200)
    if (await has('.modal', 'Classes found')) (await press('.modal .btn', 'Skip'), await wait(300))
    if (await has('.modal')) (await key('Escape'), await wait(300))
  }
  const lecture = (what) => js(`(() => { const all = [...document.querySelectorAll('.tg-col[data-day="2027-09-13"] .ev')].filter((e) => e.innerText.includes('ABC1234')); return ${what} })()`)
  const tick = async () => {
    await press('.tg-col[data-day="2027-09-13"] .ev')
    await wait(300)
    await press('.panel [role="checkbox"], .panel .check')
    await wait(400)
  }
  await addFile('first.ics')
  await go('week', '2027-09-13')
  await tick()
  await press('.panel textarea')
  await type('Old note')
  await close()
  await addFile('second.ics')
  await go('week', '2027-09-13')
  check('the lecture stands there once', (await lecture('all.length')) === 1, await lecture('all.length'))
  const said = async () => Object.entries((await doc()).overlays).filter(([k]) => /^(first|second)\.ics/.test(k)).map(([k, v]) => [k, !!v.done, v.note ?? ''])
  await tick()
  await press('.panel textarea')
  await key('a', 'control')
  await type('New note')
  await close()
  const on = await said()
  check('one click takes the tick away, and the new note is on both', on.length === 2 && on.every(([, done, note]) => !done && note === 'New note'), JSON.stringify(on))
  // A session for one of the copies ticks the lecture, and unticks it.
  const second = 'f:second.ics::'
  await act({ type: 'event/add', event: { id: 'session', calendarId: seen.calendarId, title: 'Go through it', category: 'study', start: Date.parse('2027-09-14T08:00Z'), end: Date.parse('2027-09-14T09:00Z'), linkedLectureKeys: [second] } })
  await wait(400)
  const flip = async () => (await press('.ev[data-key="l:session"] [role="checkbox"], .ev[data-key="l:session"] .check'), await wait(500), await said())
  const ticked = await flip()
  const open = await flip()
  check('a session ticks its lecture in both calendars, and unticks it', ticked.every(([, done]) => done) && open.every(([, done]) => !done) && ticked.length === 2, JSON.stringify([ticked, open]))
  await shot('3-shared')
}
