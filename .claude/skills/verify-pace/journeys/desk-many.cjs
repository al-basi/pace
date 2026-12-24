// A desk with a great deal on it: twelve classes, 160 notes and a few topics. The arrows, the way
// back from a note far down, the fold of the classes and the day headings all still hold.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-many.cjs --demo
module.exports = async ({ win, js, check, wait, press, key, shot, act, doc, type }) => {
  const now = Date.now()
  for (let i = 0; i < 8; i++) await act({ type: 'subject/add', subject: { ...(await doc()).subjects[0], id: `s${i}`, code: `TEST10${i}`, name: `Extra class ${i}` } })
  for (let i = 0; i < 160; i++) await act({ type: 'note/add', note: { id: `n${i}`, text: `Line number ${i} #${['tea', 'coffee', 'trip'][i % 3]}`, subjectId: `s${i % 8}`, createdAt: now - 864e5 * 3 - i * 6e4 } })
  await press('.rail button', 'Notes')
  await wait(1200)
  const at = () => js(`(() => { const a = document.activeElement; return a.dataset.id ?? (a.closest('.piles') ? 'class' : a.closest('.pages, .page-chips') ? 'page' : a.tagName) })()`)

  const side = await js(`({ classes: document.querySelectorAll('.piles.in-column .pile').length, topics: document.querySelector('.side-topics').getBoundingClientRect().top, foot: document.querySelector('.desk-side').getBoundingClientRect().bottom })`)
  check('with twelve classes the topics are still in sight', side.classes < 12 && side.topics < side.foot - 60, JSON.stringify(side))
  await shot('1-many')
  await press('.piles .btn.small')
  await wait(300)
  check('the rest of the classes unfold', (await js(`document.querySelectorAll('.piles.in-column .pile').length`)) >= 13)

  // Down to a note past the first hundred rows from inside the sheet, and back out.
  await js(`(() => { const r = [...document.querySelectorAll('.desk-list [data-id]')].at(-2); r.scrollIntoView(); r.focus() })()`)
  const from = await at()
  await key('Enter')
  await wait(500)
  for (let i = 0; i < 6; i++) {
    await js(`document.querySelector('.sheet [aria-label^="Next"], .sheet [aria-label*="next"]').click()`)
    await wait(120)
  }
  await key('Escape')
  await wait(500)
  await js(`document.activeElement.matches('.sheet *') && document.activeElement.blur()`)
  check('a note far down has a row to come back to', /^n\d+$/.test(await at()) && (await at()) !== from, `${from} to ${await at()}`)

  // Nothing found.
  await key('/')
  await type('zzqqxx')
  await wait(500)
  const head = await js(`document.querySelector('header h1, .headline')?.innerText ?? document.querySelector('header').innerText`)
  check('the headline says plainly that nothing was found', /No notes\./.test(head) && !/Nothing notes/.test(head), head)
  await key('Escape')
  await key('Escape')
  await wait(400)

  // In a small window, down from a page goes to the list under it.
  win.setContentSize(900, 620)
  await wait(900)
  const chip = await js(`(() => { const c = document.querySelector('.page-chip[data-nav]'); c?.focus(); return c?.innerText ?? 'none' })()`)
  await key('ArrowDown')
  check('down from a page chip is the first note under it', (await js(`document.activeElement === document.querySelector('.desk-list [data-nav]')`)), `${chip}, then ${await at()}`)
  await act({ type: 'settings/update', patch: { theme: 'light' } })
  await wait(600)
  await shot('2-small-light')
}
