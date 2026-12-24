// A desk of long notes still fills: a card stops growing at the lines it shows, so the column
// it stands in is not treated as full while short notes wait further down.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-long.cjs --demo
module.exports = async (d) => {
  const { js, check, wait, press, shot } = d
  await press('.rail button', 'Notes')
  await wait(700)

  const LONG = 'Lagrange multipliers and the case where the gradient is zero, which most people forget about when they revise. '
  // Newest first: six notes far too long for a card, then one-liners.
  await js(`(async () => {
    const s = await window.pace.getState()
    for (const x of s.doc.notes) window.pace.dispatch({ type: 'note/remove', id: x.id })
    const long = ${JSON.stringify(LONG)}
    for (let i = 0; i < 25; i++) window.pace.dispatch({ type: 'note/add', note: { id: 'g' + i, text: i >= 19 ? 'Long ' + i + '\\n' + long.repeat(9) : 'Short ' + i, createdAt: Date.now() - (24 - i) * 3600000 } })
    return 25
  })()`)
  await wait(2000)

  const lay = () =>
    js(`(() => {
      const sc = document.querySelector('.desk-scroll'), floor = sc.getBoundingClientRect().bottom
      const cards = [...document.querySelectorAll('.desk-grid .card')]
      return { open: cards.length, cut: cards.filter((c) => c.getBoundingClientRect().bottom > floor + 1).length,
        spare: Math.max(...[...document.querySelectorAll('.desk-main, .desk-col')].map((c) => Math.round(floor - c.getBoundingClientRect().bottom))),
        waiting: document.querySelectorAll('.desk-older .desk-line').length,
        reach: new Set([...document.querySelectorAll('.desk-scroll [data-id]')].map((e) => e.dataset.id)).size }
    })()`)

  const v = await lay()
  check('every card is whole', !v.cut, `${v.cut} cut`)
  check('every note is reachable', v.reach === 25, `${v.open} open + ${v.waiting} below`)
  // A one-liner is about 70 px tall: no column may be left with room for one while any wait below.
  check('no column is left with room while short notes wait below', !v.waiting || v.spare < 120, `${v.spare} px spare, ${v.waiting} waiting`)
  check('more than the long ones lie open', v.open >= 8, `${v.open} open`)
  await shot('long-desk')
}
