// Everything on the desk can be reached and nothing covers it: old notes further down, the
// message after a change, the buttons on a card with the side bar open.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-reach.cjs --demo [--size=1100x700]
module.exports = async (d) => {
  const { js, key, check, wait, press, doc, act, mouse, shot } = d
  await press('.rail button', 'Notes')
  await wait(700)

  // ---- The tools that come up under the hand stand clear of what the row asks you to press ----
  await act({ type: 'note/add', note: { id: 'cover', text: 'Bring the goggles to the lab', createdAt: Date.now() - 3600000, showOn: await js(`new Date().toISOString().slice(0, 10)`) } })
  await wait(600)
  const seen = await js(`(() => { const b = [...document.querySelectorAll('.card.row[data-id="cover"] footer button')].find((x) => x.textContent.includes('Seen')); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), y: Math.round(r.top + r.height / 2) } })()`)
  check('a note that comes back today offers Seen', !!seen, JSON.stringify(seen))
  if (seen) {
    await mouse('mouseMoved', seen.left - 80, seen.y)
    await wait(400)
    const tools = await js(`Math.round(document.querySelector('.card.row[data-id="cover"] .card-tools').getBoundingClientRect().left)`)
    check('the tools under the hand leave Seen whole', tools >= seen.right, `Seen ends at ${seen.right}, the tools start at ${tools}`)
    await shot('0-seen-and-tools')
    await mouse('mouseMoved', 4, 4)
  }
  await act({ type: 'note/remove', id: 'cover' })
  await wait(400)

  const kept = (await doc()).notes
  const ids = await js(`[...new Set([...document.querySelectorAll('.desk-board [data-id]')].map((e) => e.dataset.id))]`)
  check('every note is in the list or among the pages', kept.every((n) => ids.includes(n.id)), `${ids.length} of ${kept.length}`)
  const heads = await js(`[...document.querySelectorAll('.day h2')].map((e) => e.textContent)`)
  check('no day is named twice', new Set(heads).size === heads.length, heads.join(', '))
  const starts = await js(`[...new Set([...document.querySelectorAll('.desk-list .card')].map((e) => Math.round(e.querySelector('h3, .card-body').getBoundingClientRect().left)))]`)
  check('every line starts at the same place', starts.length === 1, starts.join(', '))
  await shot('1-top')
  // Beside the pages only the list moves; without that column the paper goes with it.
  const move = (to) => js(`[...document.querySelectorAll('.desk-main, .desk-list')].forEach((e) => e.scrollTo(0, ${to}))`)
  await move(1e6)
  await wait(400)
  const last = await js(`(() => { const r = [...document.querySelectorAll('.desk-list .card')].at(-1).getBoundingClientRect(), b = document.querySelector('.desk-main').getBoundingClientRect(); return r.bottom <= b.bottom + 1 })()`)
  check('the last of them can be scrolled to', last)
  const wide = await js(`!!document.querySelector('.desk-side')`)
  check('with the pages beside it the paper stays where it was', !wide || (await js(`document.querySelector('.new-note').getBoundingClientRect().top >= document.querySelector('.desk').getBoundingClientRect().top - 1`)))
  await shot('2-bottom')
  await move(0)

  await act({ type: 'note/add', note: { id: 'reach', text: 'Something new', createdAt: Date.now() } })
  await wait(500)
  const over = await js(`(() => { const t = document.querySelector('.toast').getBoundingClientRect(), p = document.querySelector('.piles').getBoundingClientRect(); return { toast: Math.round(t.bottom), right: Math.round(t.right), piles: Math.round(p.top), left: Math.round(p.left) } })()`)
  check('the message stands clear of the classes', over.toast <= over.piles || over.right <= over.left, JSON.stringify(over))
  await shot('3-message')

  const width = () => js(`document.querySelector('.desk').getBoundingClientRect().width`)
  const before = await width()
  await key('b', 'control')
  await wait(700)
  check('the side bar opens beside the desk', (await width()) < before - 100, `${before} to ${await width()}`)
  const out = await js(`(() => { const edge = document.querySelector('.desk').getBoundingClientRect().right; return [...document.querySelectorAll('.desk *')].map((e) => [e.className.baseVal ?? e.className, Math.round(e.getBoundingClientRect().right - edge)]).filter((x) => x[1] > 1).slice(0, 6) })()`)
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
