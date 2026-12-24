// "## " on the paper becomes clearly larger type at once, and a note named with marks
// is never read as characters anywhere on the page.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/headings.cjs --demo
module.exports = async (d) => {
  const { js, check, wait, press, type, key, act, shot } = d
  await press('.rail button', 'Notes')
  await wait(700)
  await type('## Plan')
  await key('Enter', 'shift')
  await type('Save for the trip')
  await wait(200)
  const size = await js(`(() => {
    const of = (q) => { const e = document.querySelector('.new-note ' + q); return e ? parseFloat(getComputedStyle(e).fontSize) : 0 }
    return { head: of('.pl-h2'), body: of('.pl-plain:not(.pl-title)'), says: document.querySelector('.new-note .pl-h2')?.innerText.trim() }
  })()`)
  check('"## " is at least a third larger than the words under it', size.head >= size.body * 1.33, `${size.head} px over ${size.body} px`)
  check('its marks are gone', size.says === 'Plan', String(size.says))
  await shot('heading-paper')
  const TEXT = '# A year in Lisbon\nWhy, when and how.\n## Before February\n[ ] Ask for the letter\n[x] Check the grades\n### Who to ask\n- The office\n- Last year\'s students\n> Apply early, he said\n## Money\n1. Rent, about **450** a month\n2. Flights\n---\nSee `form B`'
  await act({ type: 'note/add', note: { id: 'hh1', text: TEXT, createdAt: Date.now() + 1000 } })
  await act({ type: 'note/add', note: { id: 'hh2', text: '**call** the office', createdAt: Date.now() - 86400000 * 200 } })
  await wait(700)
  const raw = await js(`(() => { const seen = document.querySelector('.desk').innerText; return ['# A year', '## ', '**', '- The office'].filter((m) => seen.includes(m)) })()`)
  check('no mark is read as characters on the desk', !raw.length, raw.join(' '))
  await shot('heading-desk')
  await js(`document.querySelector('[data-id="hh1"]').click()`)
  await wait(700)
  const sizes = await js(`['.pl-h1', '.pl-h2', '.pl-h3', '.pl-plain'].map((q) => parseFloat(getComputedStyle(document.querySelector('.sheet ' + q)).fontSize))`)
  check('three sizes of heading, each larger than the next', sizes.every((s, i) => !i || sizes[i - 1] > s), sizes.join(' > '))
  await shot('heading-sheet')
}
