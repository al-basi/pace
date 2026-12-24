// The places in the calendar where an event could end up somewhere the student did not put it, or out of sight.
module.exports = async ({ js, key, press, type, wait, shot, act, has, check, doc, drag, app }) => {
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
  check('let go over the all-day row, it stays where it was', (await doc()).events.find((e) => e.id === down.id).start === down.start, clock((await doc()).events.find((e) => e.id === down.id).start))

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
}
