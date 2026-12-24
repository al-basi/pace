// What was written on one lecture weeks ago is found with Ctrl+K, and opens that lecture.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/find-lecture-note.cjs --demo
module.exports = async (d) => {
  const { js, key, check, wait, press, type, shot, act } = d
  // A lecture two weeks back is written on the way the app keeps it.
  await press('.rail button', 'Calendar')
  await key('ArrowLeft')
  await key('ArrowLeft')
  await wait(700)
  const at = await js(`(() => { return document.querySelector('.ev.readonly[data-key]')?.dataset.key })()`)
  check('there is a lecture two weeks back', !!at, at)
  await act({ type: 'overlay/set', key: at.slice(2), patch: { note: 'Gyroscopes\nAsk about precession' } })
  await key('t')
  await wait(400)
  await key('k', 'control')
  await wait(400)
  await type('precession')
  await wait(500)
  const said = await js(`[...document.querySelectorAll('.find .quick-option')].map((e) => e.innerText.replace(/\\n+/g, ' / ')).join(' | ')`)
  check('it is found by a word of it, with the line', /Ask about precession/.test(said), said)
  await shot('found')
  await key('Enter')
  await wait(900)
  check('and opens that lecture', await js(`[...document.querySelectorAll('textarea')].some((e) => e.value.includes('Ask about precession')) || document.body.innerText.includes('Ask about precession')`))
  await shot('opened')
}
