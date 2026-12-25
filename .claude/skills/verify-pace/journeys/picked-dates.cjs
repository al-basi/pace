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

  // A time written shorter is the same time, and must not come back later as if it were new.
  await act({ type: 'event/add', event: { id: 'timed', calendarId, title: 'Meeting', start: Date.parse(`${later}T09:00Z`), end: Date.parse(`${later}T10:00Z`) } })
  await act({ type: 'ui/update', patch: { screen: 'calendar', view: 'month', date: later, viewId: null } })
  await wait(500)
  const span = async () => (await doc()).events.filter((e) => e.id === 'timed').map((e) => `${stamp(e.start).slice(11)} ${(e.end - e.start) / 6e4}`)[0]
  const value = (label) => js(`document.querySelector('.panel input[aria-label="${label}"]').value`)
  const write = async (label, text) => (await press(`.panel input[aria-label="${label}"]`), await key('a', 'control'), await type(text), await key('Enter'), await wait(300))
  for (const [i, same] of ['11', 'x'].entries()) {
    await press('[data-key="l:timed"]')
    await wait(300)
    await write('End', same)
    await write('Start', i ? '10' : '12')
    const end = await value('End')
    await key('Escape')
    await wait(400)
    const want = i ? '10:00 60' : '12:00 60'
    check(`"${same}" as the end, then another start: the end follows`, (await span()) === want && end === (i ? '11:00' : '13:00'), `${await span()} ${end}`)
  }
  // Written twice, then taken back.
  await act({ type: 'subject/update', id: subject.id, patch: { examAt: Date.parse(`${day}T08:00Z`) } })
  await open()
  const time = '.sp input[aria-label="Exam, time"]'
  for (let i = 0; i < 2; i++) (await press(time), await key('a', 'control'), await type('13'), await key('Enter'), await wait(300))
  await key('z', 'control')
  await wait(400)
  const said = await js(`document.querySelector(${JSON.stringify(time)}).value`)
  await key('Escape')
  await wait(400)
  check('an exam time taken back stays back', said === '09:00' && (await exam()) === `${day} 09:00`, `${said} ${await exam()}`)
}
