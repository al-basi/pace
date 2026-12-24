// Nine classes in a small window: every chip along the foot still says which class it is,
// in no more than two rows.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-piles.cjs --demo --size=900x620
module.exports = async (d) => {
  const { js, check, wait, press, act, shot } = d
  await press('.rail button', 'Notes')
  await wait(700)

  const NAMES = [
    ['Calculus 3', 'MATH2100'],
    ['Algorithms and data structures', 'COMP2200'],
    ['Physics for engineers', 'TFY4145'],
    ['Computer networks', 'COMP2410'],
    ['Statistics and probability', 'ST1201'],
    ['Organic chemistry', 'KJ1020'],
    ['Norwegian language and culture', 'NORD1100'],
    ['Databases and data modelling', 'TDT4145'],
    ['Operating systems', 'TDT4186']
  ]
  await js(`(async () => {
    const s = await window.pace.getState()
    for (const x of s.doc.notes) window.pace.dispatch({ type: 'note/remove', id: x.id })
    for (const x of s.doc.subjects) window.pace.dispatch({ type: 'subject/remove', id: x.id })
    const like = s.doc.subjects
    const names = ${JSON.stringify(NAMES)}
    names.forEach(([name, code], i) => window.pace.dispatch({ type: 'subject/add', subject: { ...structuredClone(like[i % like.length]), id: 'c' + i, name, code, deadlines: [], examAt: undefined, icon: undefined } }))
    for (let i = 0; i < 27; i++) window.pace.dispatch({ type: 'note/add', note: { id: 'p' + i, text: 'Note ' + i + '\\nSomething worth keeping', createdAt: Date.now() - i * 7200000, subjectId: 'c' + (i % 9) } })
    return 9
  })()`)
  await wait(1800)

  const seen = () =>
    js(`(() => {
      const chips = [...document.querySelectorAll('.piles .pile')]
      const desk = document.querySelector('.desk').getBoundingClientRect()
      return { rows: new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top))).size,
        named: chips.map((c) => (c.querySelector('b')?.textContent ?? '').trim()),
        width: Math.round(chips[0].getBoundingClientRect().width),
        past: Math.round(document.querySelector('.piles').getBoundingClientRect().bottom - desk.bottom) }
    })()`)

  for (const theme of ['dark', 'light']) {
    await act({ type: 'settings/update', patch: { theme } })
    await wait(900)
    const v = await seen()
    check(`${theme}: ten chips stand in two rows`, v.rows <= 2, `${v.rows} rows of ${v.named.length}, ${v.width} px wide`)
    check(`${theme}: every chip says which class it is`, v.named.every(Boolean), v.named.join(' | '))
    check(`${theme}: the piles stay inside the desk`, v.past <= 1, `${v.past} px past`)
    await shot(`piles-${theme}`)
  }
}
