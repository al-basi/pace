// A to-do with a day and a time, then "Find time": it stands once in the calendar, at that time.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/todo-time.cjs --demo
module.exports = async ({ doc, js, key, press, type, wait, check, shot, act }) => {
  const DAY = 864e5
  const inDays = (n) => new Date(Date.now() + n * DAY)
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  await press('.rail button', 'Notes')
  await wait(900)
  await js(`document.querySelector('.desk-tasks input').focus()`)
  const day = inDays(3)
  await type(`Fetch the parcel ${day.getDate()} ${day.toLocaleString('en', { month: 'short' })} 14:00`)
  await key('Enter')
  await wait(500)
  const todo = async () => (await doc()).todos.find((x) => x.title.startsWith('Fetch the parcel'))
  check('the to-do has the day that was written', (await todo())?.dueOn === iso(day), JSON.stringify(await todo()))

  const find = `document.querySelector('[aria-label^="Find time for Fetch"]')`
  // Twice before the app has answered, as a quick double press does.
  await js(`(() => { const b = ${find}; b.click(); b.click() })()`)
  await wait(700)
  const events = (await doc()).events.filter((e) => e.title.startsWith('Fetch the parcel'))
  check('one event, however fast the button is pressed', events.length === 1, events.length)
  const at = new Date(events[0].start)
  check('on that day at that time', iso(at) === iso(day) && at.getHours() === 14, at.toString())

  // One due later, set aside before its day.
  await act({ type: 'todo/add', todo: { id: 'early', title: 'Return the skis', createdAt: Date.now(), dueOn: iso(inDays(4)) } })
  const start = new Date(iso(inDays(2)) + 'T18:00').getTime()
  await act({ type: 'todo/plan', id: 'early', event: { id: 'ski', calendarId: events[0].calendarId, title: 'Return the skis', start, end: start + 36e5 } })
  await act({ type: 'ui/update', patch: { screen: 'calendar', date: iso(inDays(3)) } })
  for (const view of ['month', 'agenda', 'week']) {
    await act({ type: 'ui/update', patch: { view, date: iso(inDays(view === 'agenda' ? 0 : 3)) } })
    await wait(1100)
    const count = async (words) => js(`[...document.querySelectorAll('[data-key], .agenda-row')].filter((e) => e.innerText.includes(${JSON.stringify(words)}) && !e.parentElement.closest('[data-key], .agenda-row')).length`)
    // A week shows seven days, and the three may lie in two of them.
    let [a, b] = [await count('Fetch the parcel'), await count('Return the skis')]
    if (view === 'week') {
      await key('ArrowRight')
      await wait(900)
      a += await count('Fetch the parcel')
      b += await count('Return the skis')
      await key('ArrowLeft')
      await wait(900)
    }
    check(`${view}: each stands there once`, a === 1 && b === 1, `${a} and ${b}`)
    await shot(view)
  }
}
