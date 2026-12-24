// A line about two pages with long names, in a class with a long name, in a small window: its
// words keep their room, nothing stands outside the line, and the tools that come up under the
// hand never cover something that can be pressed.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-crowded.cjs --demo --size=900x620
module.exports = async (d) => {
  const { js, check, wait, press, shot, act, doc } = d
  const now = Date.now()
  const long = (await doc()).subjects.find((s) => s.name.length > 20) ?? (await doc()).subjects[0]
  const pages = ['Everything about the exchange next autumn', 'The big project in the last half of the year', 'Mo']
  for (const [i, name] of pages.entries()) await act({ type: 'note/add', note: { id: `page${i}`, text: `# ${name}`, createdAt: now - 9e5 } })
  await act({ type: 'note/add', note: { id: 'crowded', text: `Compare ${pages[0]} with ${pages[1]}`, subjectId: long.id, showOn: '2020-01-01', pinned: true, createdAt: now } })
  await act({ type: 'note/add', note: { id: 'short', text: 'Call the office', pageId: 'page2', createdAt: now - 1000 } })
  await press('.rail button', 'Notes')
  await wait(1000)
  const look = (id) => js(`(() => {
    const row = document.querySelector('.desk-list [data-id="${id}"]'); row.scrollIntoView({ block: 'center' })
    const box = (e) => e.getBoundingClientRect(), edge = box(row), tools = box(row.querySelector('.card-tools'))
    const over = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    return { words: Math.round(box(row.querySelector('h3, .card-body')).width), row: Math.round(edge.width),
      out: [...row.querySelectorAll('footer > *')].filter((e) => box(e).right > edge.right - 8 || box(e).left < edge.left).length,
      covered: [...row.querySelectorAll('footer button')].filter((e) => over(box(e), tools)).map((e) => e.textContent) }
  })()`)
  for (const id of ['crowded', 'short']) {
    const v = await look(id)
    check(`${id}: the words keep their room`, v.words >= v.row * 0.35, JSON.stringify(v))
    check(`${id}: nothing stands outside the line`, v.out === 0, v.out)
    check(`${id}: the tools cover nothing to press`, v.covered.length === 0, v.covered.join(', '))
  }
  await shot('crowded')
}
