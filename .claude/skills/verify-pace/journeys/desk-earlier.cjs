// The term is over and every class is archived: the notes keep their class and their lecture,
// lie in a pile of their own, and leave "Everything else" as it was.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-earlier.cjs --demo
module.exports = async (d) => {
  const { js, check, wait, press, shot } = d
  await press('.rail button', 'Notes')
  await wait(900)
  const piles = () => js(`Object.fromEntries([...document.querySelectorAll('.pile')].map((p) => [p.title, +p.querySelector('i').textContent]))`)
  const before = await piles()
  await js(`(async () => { const s = await window.pace.getState(); for (const x of s.doc.subjects.slice(0, 3)) window.pace.dispatch({ type: 'subject/update', id: x.id, patch: { archived: true } }); return 1 })()`)
  await wait(1200)
  const after = await piles()
  check('"Everything else" holds what it held', after['Everything else'] === before['Everything else'], JSON.stringify([before, after]))
  const total = (x) => Object.values(x).reduce((a, b) => a + b, 0)
  check('no note is lost on the way', total(after) === total(before), `${total(before)} and ${total(after)}`)
  await shot('earlier-desk')
  await press('.pile', 'Earlier classes')
  await wait(900)
  const head = await js(`document.querySelector('.desk').closest('body').innerText.match(/Earlier classes\\.[^\\n]*/)?.[0] ?? ''`)
  check('the headline names the pile and counts it', /24 notes|Twenty-four/i.test(head), head)
  await shot('earlier-pile')
  await js(`document.querySelector('.desk-grid .card').click()`)
  await wait(800)
  const about = await js(`document.querySelector('.sheet').innerText`)
  check('an open one still names its class', !/No class/.test(about), about.slice(0, 80).replace(/\n/g, ' | '))
  await shot('earlier-note')
}
