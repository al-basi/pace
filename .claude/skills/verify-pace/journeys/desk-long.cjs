// Long notes do not push the short ones away: in the list each takes a few lines, whatever its
// length, and a hundred at a time are drawn however many there are.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-long.cjs --demo
module.exports = async (d) => {
  const { js, check, wait, press, shot } = d
  await press('.rail button', 'Notes')
  await wait(700)

  const LONG = 'Lagrange multipliers and the case where the gradient is zero, which most people forget about when they revise. '
  const fill = (count) => js(`(async () => {
    const { doc } = await window.pace.getState()
    for (const x of doc.notes) await window.pace.dispatch({ type: 'note/remove', id: x.id })
    for (let i = 0; i < ${count}; i++) await window.pace.dispatch({ type: 'note/add', note: { id: 'g' + i, text: i % 3 ? 'Short ' + i : 'Long ' + i + '\\n' + ${JSON.stringify(LONG)}.repeat(9), createdAt: Date.now() - i * 3600000 } })
    return 1
  })()`)
  const rows = () => js(`[...document.querySelectorAll('.desk-list .card')].map((c) => Math.round(c.getBoundingClientRect().height))`)

  await fill(25)
  await wait(1200)
  const some = await rows()
  check('every note has its row', some.length === 25, some.length)
  check('a long note takes a few lines at most', Math.max(...some) <= 110, `${Math.max(...some)} px`)
  check('a short one takes one', Math.min(...some) <= 48, `${Math.min(...some)} px`)
  await shot('long-desk')

  await fill(250)
  await wait(2500)
  check('a hundred are drawn at a time', (await rows()).length === 100, (await rows()).length)
  await press('.desk-more', 'Show 100 more')
  await wait(500)
  await press('.desk-more', 'Show 50 more')
  await wait(500)
  check('and the rest are a press away', (await rows()).length === 250 && !(await js(`!!document.querySelector('.desk-more')`)), (await rows()).length)
}
