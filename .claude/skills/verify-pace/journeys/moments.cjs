// Run it as in the morning, before the exercise class it waits for: --demo --now=2026-12-24T10:00
// A to-do can wait for an event instead of a date. It says so while it is written, stands on the
// day of the next one, lies in that event, and can be refused or changed.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/moments.cjs --demo
module.exports = async (d) => {
  const { js, check, wait, press, shot, key, type, doc } = d
  const last = async () => (await doc()).todos.at(-1)
  const under = () => js(`document.querySelector('.desk-adder-moment')?.innerText ?? ''`)
  const field = async (text) => {
    await js(`document.querySelector('.desk-adder input').focus()`)
    await type(text)
    await wait(300)
  }
  await press('.rail button', 'Notes')
  await wait(900)

  await field('Bring the goggles to the lab')
  check('one that fits is said under the line, with its day', /^Lab, /.test(await under()), await under())
  await shot('1-guess')
  await key('Enter')
  await wait(400)
  const lab = await last()
  check('kept, it waits for the lab and belongs to the class', lab.waits?.category === 'lab' && lab.subjectId === lab.waits.subjectId && !lab.dueOn, lab)
  const row = () => js(`[...document.querySelectorAll('.task-group li')].find((x) => x.innerText.includes('goggles'))?.innerText ?? ''`)
  check('the list gives it the day, and does not say again what the line says', /day|Tomorrow|\d/.test((await row()).split('lab')[1]) && !/Lab/.test(await row()), await row())

  await field('Ask about 3b in the exercise class')
  const choices = await js(`document.querySelectorAll('.new-moment.choice').length`)
  check('two classes that fit are a question', choices === 2, await under())
  const said = (await under()).split('\n').filter(Boolean)
  check('and each says its class in words', said.length === 2 && said.every((x) => /^[A-Z]{3,}\d+ /.test(x)) && said[0] !== said[1], said)
  await shot('2-which')
  await press('.new-moment.choice', 'Exercise class')
  await wait(300)
  check('the choice is taken and the caret is back in the field', (await js(`document.activeElement === document.querySelector('.desk-adder input')`)) && !(await js(`document.querySelectorAll('.new-moment.choice').length`)), await under())
  await key('Enter')
  await wait(400)
  const ask = await last()
  check('and kept', ask.waits?.category === 'exercise', ask)

  await field('Pay the fee at football practice')
  await press('.new-moment button', 'Not for')
  await wait(200)
  await type(' ')
  await wait(150)
  check('a guess can be refused', !(await under()), await under())
  await key('Enter')
  await wait(400)
  check('then it is a plain to-do', !(await last()).waits, await last())
  await field('Pay the coach at football practice')
  check('and the next line is read afresh', /^Football practice/.test(await under()), await under())
  await key('Enter')
  await wait(400)

  // In the event itself.
  const next = await js(`(async () => { const s = await window.pace.getState(); const cal = s.doc.events.filter((e) => e.title === 'Football practice' && e.end > Date.now()).sort((a, b) => a.start - b.start)[0]; return cal ? { id: cal.id, day: new Date(cal.start).toISOString().slice(0, 10) } : null })()`)
  await d.act({ type: 'ui/set', patch: { screen: 'calendar' } }).catch(() => {})
  await press('.rail button', 'Calendar')
  await wait(900)
  let seen = false
  for (let week = 0; week < 3 && !seen; week++) {
    const evs = await js(`[...document.querySelectorAll('.ev')].filter((e) => e.innerText.includes('Football')).length`)
    for (let i = 0; i < evs && !seen; i++) {
      await js(`[...document.querySelectorAll('.ev')].filter((e) => e.innerText.includes('Football'))[${i}].click()`)
      await wait(500)
      seen = await js(`(document.querySelector('.panel-waiting')?.innerText ?? '').includes('Pay the coach')`)
      if (!seen) await key('Escape')
      await wait(200)
    }
    if (!seen) {
      await key('ArrowRight')
      await wait(700)
    }
  }
  check('it lies in the next one in the calendar', seen, next)
  await shot('3-event')
  if (seen) {
    await press('.panel-waiting .check', '')
    await wait(400)
    check('ticked there, it is done', !!(await last()).doneAt, await last())
    check('and stays in sight, to be put right', await js(`!!document.querySelector('.panel-waiting li.done')`))
    await key('Escape')
  }

  // On the home screen it stands under the event.
  await press('.rail button', 'Home')
  await wait(900)
  check('Today says what was kept for the event', /Ask about 3b/.test(await js(`[...document.querySelectorAll('.row-kept')].map((x) => x.innerText).join()`)))
  await shot('5-home')

  // With no more of them ahead it stays in the list, says so, and can still be set free.
  await d.act({ type: 'todo/add', todo: { id: 'gone', title: 'Return the key', createdAt: Date.now(), waits: { calendarId: 'nowhere', title: 'Choir' } } })

  // Why it stands where it does can be taken away again.
  await press('.rail button', 'Notes')
  await wait(700)
  const gone = await js(`[...document.querySelectorAll('.task-group li')].find((x) => x.innerText.includes('Return the key'))?.innerText ?? ''`)
  check('one with nothing left to wait for says so', /Choir, none ahead/.test(gone), gone)
  await press('.task-group .row-title', 'Bring the goggles')
  await wait(300)
  await shot('4-edit')
  const inside = await js(`(() => { const a = document.querySelector('.task-edit').getBoundingClientRect(); return a.bottom < innerHeight - 16 && document.elementFromPoint(a.x + a.width / 2, a.bottom - 6)?.closest('.task-edit') !== null })()`)
  check('a row that opens at the foot is not under the edge', inside)
  await press('.task-edit .btn', 'Lab')
  await wait(400)
  check('it can be set free in the list', !(await doc()).todos.find((x) => x.id === lab.id).waits)
  await key('Escape')
}
