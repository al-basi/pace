// Everything on the desk can be reached and nothing covers it: old notes further down, the
// message after a change, the buttons on a card with the side bar open.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-reach.cjs --demo [--size=1100x700]
module.exports = async (d) => {
  const { js, key, check, wait, press, doc, act, shot } = d
  await press('.rail button', 'Notes')
  await wait(700)

  const kept = (await doc()).notes
  const ids = await js(`[...new Set([...document.querySelectorAll('.desk-scroll [data-id]')].map((e) => e.dataset.id))]`)
  check('every note is on the desk or further down it', kept.every((n) => ids.includes(n.id)), `${ids.length} of ${kept.length}`)
  const heads = await js(`[...document.querySelectorAll('.desk-older h2')].map((e) => e.textContent)`)
  check('no month is named twice', new Set(heads).size === heads.length, heads.join(', '))
  const lay = await js(`(() => { const b = (q) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()), floor = b('.desk-scroll')[0].bottom
    return { cut: b('.desk-grid .card').filter((r) => r.bottom > floor).length, hole: Math.round(b('.desk-older')[0].top - Math.min(...b('.desk-col').map((r) => r.bottom))) } })()`)
  check('every card is whole', !lay.cut, lay.cut)
  check('no column ends far above the others', lay.hole < 110, `${lay.hole} px`)
  const starts = await js(`[...new Set([...document.querySelectorAll('.desk-line')].map((e) => Math.round(e.querySelector('b').getBoundingClientRect().left - e.getBoundingClientRect().left)))]`)
  check('every line starts at the same place', starts.length === 1, starts.join(', '))
  await shot('1-top')
  await js(`document.querySelector('.desk-scroll').scrollTo(0, 1e6)`)
  await wait(400)
  const last = await js(`(() => { const r = [...document.querySelectorAll('.desk-line')].at(-1).getBoundingClientRect(), b = document.querySelector('.desk-scroll').getBoundingClientRect(); return r.bottom <= b.bottom + 1 })()`)
  check('the last of them can be scrolled to', last)
  await shot('2-bottom')
  await js(`document.querySelector('.desk-scroll').scrollTo(0, 0)`)

  await act({ type: 'note/add', note: { id: 'reach', text: 'Something new', createdAt: Date.now() } })
  await wait(500)
  const over = await js(`(() => { const t = document.querySelector('.toast').getBoundingClientRect(), p = document.querySelector('.piles').getBoundingClientRect(); return { toast: Math.round(t.bottom), piles: Math.round(p.top) } })()`)
  check('the message stands clear of the piles', over.toast <= over.piles, JSON.stringify(over))
  await shot('3-message')

  const width = () => js(`document.querySelector('.desk').getBoundingClientRect().width`)
  const before = await width()
  await key('b', 'control')
  await wait(700)
  check('the side bar opens beside the desk', (await width()) < before - 100, `${before} to ${await width()}`)
  const out = await js(`(() => { const edge = document.querySelector('.desk').getBoundingClientRect().right; return [...document.querySelectorAll('.desk *')].map((e) => [e.className.baseVal ?? e.className, Math.round(e.getBoundingClientRect().right - edge)]).filter((x) => x[1] > 0).slice(0, 6) })()`)
  check('nothing sticks out past the desk with the side bar open', !out.length, JSON.stringify(out))
  await shot('4-side-bar')

  await key('b', 'control')
  await wait(500)
  await press('.rail button', 'Home')
  await wait(500)
  await act({ type: 'note/remove', id: 'reach' })
  await wait(400)
  const foot = await js(`innerHeight - document.querySelector('.toast').getBoundingClientRect().bottom`)
  check('elsewhere the message stays at the foot of the window', Math.round(foot) === 18, foot)
}
