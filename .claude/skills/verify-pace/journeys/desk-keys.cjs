// The desk by keyboard alone: the arrows walk the rows and the column, Enter opens a note and
// Escape puts the keyboard back where it was, and a row that goes away hands the keyboard on.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-keys.cjs --demo
module.exports = async (d) => {
  const { js, key, check, wait, press, doc, shot } = d
  await press('.rail button', 'Notes')
  await wait(1000)
  await js(`document.activeElement.blur()`)
  await wait(200)
  const where = () => js(`(() => { const e = document.activeElement; return e === document.body ? 'body' : (e.className.baseVal ?? e.className) + '|' + e.textContent.slice(0, 24) })()`)

  // ---- The arrows ----
  await js(`document.querySelector('.card.row').focus()`)
  const walked = []
  for (let i = 0; i < 5; i++) {
    await key('ArrowDown')
    walked.push(await where())
  }
  check('ArrowDown walks down the rows', new Set(walked).size === 5 && walked.every((x) => x.startsWith('card row')), JSON.stringify(walked))
  const seen = await js(`(() => { const r = document.activeElement.getBoundingClientRect(), l = (document.querySelector('.desk-board.wide') ? document.querySelector('.desk-list') : document.querySelector('.desk-main')).getBoundingClientRect(); return { past: Math.round(r.bottom - l.bottom), above: Math.round(l.top - r.top) } })()`)
  check('the row the keyboard is on is in sight', seen.past <= 1 && seen.above <= 1, JSON.stringify(seen))
  await key('ArrowRight')
  check('ArrowRight reaches the column beside the list', /page-row|side-row|pile|page-chip/.test(await where()), await where())
  await key('ArrowLeft')
  check('ArrowLeft comes back to a row', (await where()).startsWith('card row'), await where())

  // ---- Enter and Escape ----
  const row = await js(`(() => { const e = [...document.querySelectorAll('.card.row')][3]; e.focus(); return e.dataset.id })()`)
  await key('Enter')
  await wait(600)
  check('Enter opens the note', await js(`!!document.querySelector('.sheet')`))
  await key('Escape')
  await wait(700)
  check('Escape puts the keyboard back on its row', await js(`document.activeElement.dataset?.id === ${JSON.stringify(row)}`), await where())

  // ---- A row that goes away hands the keyboard on ----
  const doomed = await js(`(() => { const e = [...document.querySelectorAll('.card.row')][2]; e.focus(); return e.dataset.id })()`)
  await key('Delete')
  await wait(700)
  check('Delete removes the note', !(await doc()).notes.some((n) => n.id === doomed))
  check('and the keyboard lands on another row', (await where()).startsWith('card row'), await where())
  await key('ArrowDown')
  check('so the arrows still walk after a delete', (await where()).startsWith('card row'), await where())
  await key('z', 'control')
  await wait(600)

  const made = await js(`(() => { const e = [...document.querySelectorAll('.card.row')][4]; e.focus(); return e.dataset.id })()`)
  await key('t')
  await wait(700)
  check('T makes a to-do of the row', !(await doc()).notes.some((n) => n.id === made))
  check('T on a row does not also take you to today in the calendar', await js(`!!document.querySelector('.screen-notes')`), await js(`document.querySelector('.screen')?.className`))
  check('and the keyboard lands on another row', (await where()).startsWith('card row'), await where())
  await key('z', 'control')
  await wait(600)
  await shot('desk-keys')
}
