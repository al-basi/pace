// A date is kept when the window it was set in closes, whether it was picked, typed or stepped to.
module.exports = async ({ js, key, press, type, wait, shot, act, has, check, doc }) => {
  const subject = (await doc()).subjects[0]
  const tz = (await doc()).settings.timezone
  const stamp = (ms) => (ms === undefined ? 'none' : new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(ms))
  const exam = async () => stamp((await doc()).subjects.find((s) => s.id === subject.id).examAt)
  const field = '.sp input[aria-label="Exam, day"]'
  const shown = () => js(`document.querySelector(${JSON.stringify(field)}).value`)
  const open = async () => {
    await act({ type: 'ui/update', patch: { screen: 'classes' } })
    await wait(400)
    await press('.class-card, .classes li button, .classes button', subject.code)
    await wait(500)
  }
  const remove = async () => {
    await press(field)
    await wait(300)
    if (await has('.date-pop .btn', 'Remove the date')) await press('.date-pop .btn', 'Remove the date')
    await wait(300)
  }
  const pick = async (day) => {
    await press(field)
    await wait(300)
    for (let i = 0; i < 24 && !(await has(`.date-pop button[aria-label="${day}"]`)); i++) (await press('.date-pop button[aria-label="Next month"]'), await wait(80))
    await press(`.date-pop button[aria-label="${day}"]`)
    await wait(400)
  }
  const today = new Date(await js('Date.now()'))
  const day = new Date(today.getTime() + 40 * 864e5).toISOString().slice(0, 10)
  const later = new Date(today.getTime() + 50 * 864e5).toISOString().slice(0, 10)

  await open()
  check('the class page is open', await has(field))
  await remove()
  await key('Escape')
  await wait(500)
  check('removed, it is gone', (await exam()) === 'none', await exam())
  await open()
  await pick(day)
  check('a picked day stands in the field', (await shown()).includes(String(Number(day.slice(8)))), await shown())
  await key('Escape')
  await wait(500)
  check('and is kept when the page closes', (await exam()) === `${day} 09:00`, await exam())

  await open()
  await pick(later)
  await press('.sp button[aria-label="Close"]')
  await wait(500)
  check('so is another one, closed with the cross', (await exam()) === `${later} 09:00`, await exam())

  await open()
  await press('.sp input[aria-label="Exam, time"]')
  await key('a', 'control')
  await type('13:30')
  await key('Escape')
  await wait(500)
  check('a typed time is kept', (await exam()) === `${later} 13:30`, await exam())
  await open()
  await press(field)
  await key('a', 'control')
  await type(day)
  await key('Enter')
  await key('Escape')
  await wait(500)
  check('a typed day is kept', (await exam()) === `${day} 13:30`, await exam())
  await open()
  await remove()
  await key('Escape')
  await wait(500)
  check('removed again, it stays gone', (await exam()) === 'none', await exam())

  // The same field moves an event.
  const calendarId = (await doc()).calendars.find((c) => c.kind === 'local').id
  const start = Date.parse(`${day}T09:00Z`)
  await act({ type: 'event/add', event: { id: 'moved', calendarId, title: 'Dentist', start, end: start + 36e5 } })
  await act({ type: 'ui/update', patch: { screen: 'calendar', view: 'month', date: day, viewId: null } })
  await wait(500)
  await press('[data-key="l:moved"]')
  await wait(300)
  await press('.panel .date-field')
  await wait(300)
  const to = day.slice(0, 8) + (day.endsWith('15') ? '16' : '15')
  await press(`.date-pop button[aria-label="${to}"]`)
  await wait(400)
  await key('Escape')
  await wait(400)
  const now = stamp((await doc()).events.find((e) => e.id === 'moved').start).slice(0, 10)
  check('an event moved in the small month stays there', now === to, now)
  await shot('1-moved')
}
