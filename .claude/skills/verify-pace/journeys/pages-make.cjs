// How a student finds out about pages: a button on the paper, a plus by the plans, and what the
// block does with a plan that is over or a step that was put in the calendar.
module.exports = async ({ doc, key, type, press, check, shot, js, wait, has, act, rect, drag }) => {
  const paper = '.new-note .paper-write'
  const names = () => js(`[...document.querySelectorAll('.page-row b')].map((e) => e.textContent)`)
  await press('.rail button', 'Notes')
  await wait(900)
  await press('.pages .icon-btn', 'New page')
  await wait(300)
  check('the plus by the plans readies the paper for one', (await has('.new-read', 'Page')) && (await js(`document.activeElement === document.querySelector('${paper}')`)))
  await key('Enter')
  await wait(300)
  check('nothing is kept without a name', !(await doc()).notes.some((n) => /^#\s*$/.test(n.text)))
  await type('Move to Lisbon')
  await wait(200)
  await shot('1-new-page')
  await key('Enter')
  await wait(500)
  check('its name written, it is a page', (await doc()).notes.some((n) => n.text === '# Move to Lisbon') && (await names()).includes('Move to Lisbon'), await names())

  await js(`document.querySelector('${paper}').focus()`)
  await type('Ask about the deposit')
  await wait(200)
  await press('.new-tools .icon-btn', 'Make it a page')
  await wait(200)
  check('the button makes a page of what is on the paper', await js(`document.querySelector('${paper} .pl-head')?.textContent === 'Ask about the deposit'`))
  await press('.new-tools .icon-btn', 'Make it an ordinary note')
  await wait(200)
  check('and takes it back', await js(`!document.querySelector('${paper} .pl-head') && document.querySelector('${paper}').innerText.trim() === 'Ask about the deposit'`))
  await key('Enter')
  await wait(400)

  // A step set aside in the calendar has a day, on the desk as in the list.
  const { notes, calendars } = await doc()
  const lisbon = notes.find((n) => n.text === '# Move to Lisbon').id
  await act({ type: 'todo/add', todo: { id: 'step-a', title: 'Call the landlord', createdAt: Date.now(), pageId: lisbon } })
  check('adding a step says so', await has('.toasts', 'Step added'))
  const at = Date.now() + 2 * 864e5
  await act({ type: 'todo/plan', id: 'step-a', event: { id: 'ev-a', calendarId: calendars.find((c) => c.kind === 'local').id, title: 'Call the landlord', start: at, end: at + 36e5 } })
  await wait(300)
  const row = await js(`[...document.querySelectorAll('.page-row')].find((e) => e.textContent.includes('Move to Lisbon'))?.innerText`)
  check('a step put in the calendar shows its day on the desk', /Call the landlord\n?.*(day|\d)/s.test(row), row)
  await act({ type: 'todo/done', id: 'step-a', done: true, at: Date.now() })
  await wait(300)
  check('a plan with every step done stands last', (await names()).at(-1) === 'Move to Lisbon', await names())
  await shot('2-over')

  // A long plan opens at its name.
  const long = '# The long plan\n' + Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n')
  await act({ type: 'note/add', note: { id: 'long', createdAt: Date.now(), text: long } })
  await press('.page-row', 'The long plan')
  await wait(700)
  const name = await rect('.sheet .pl-head')
  const seen = await js(`(() => { const r = document.querySelector('.sheet .pl-head').getBoundingClientRect(); return r.top > 0 && r.top < 300 })()`)
  check('it opens at its name, not at its last line', seen, name)
  check('an empty heading is not shown', !(await has('.sheet-about h2')))
  await shot('3-long')
  await type('!')
  await wait(300)
  check('and writing goes on at the end, in sight', await js(`(() => { const l = [...document.querySelectorAll('.sheet .paper-write > *')].at(-1); const r = l.getBoundingClientRect(); return l.textContent === 'line 60!' && r.bottom < innerHeight })()`))
  await key('Escape')
  await wait(400)
}
