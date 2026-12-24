// The term is over and every class is archived: the notes keep their class and their lecture,
// lie in a pile of their own, and leave "Everything else" as it was.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-earlier.cjs --demo
module.exports = async (d) => {
  const { js, check, wait, press, doc, shot } = d
  await press('.rail button', 'Notes')
  await wait(900)
  const piles = () => js(`Object.fromEntries([...document.querySelectorAll('.pile')].map((p) => [p.title, +(p.querySelector('i')?.textContent ?? 0)]))`)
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
  await js(`document.querySelector('.desk-list .card').click()`)
  await wait(800)
  const about = await js(`document.querySelector('.sheet').innerText`)
  check('an open one still names its class', !/No class/.test(about), about.slice(0, 80).replace(/\n/g, ' | '))
  await shot('earlier-note')
  // A plan that belonged to one of those classes goes with it.
  await press('.sheet button', 'Desk')
  await wait(500)
  await js(`(async () => { const { doc } = await window.pace.getState(); const plan = doc.notes.find((n) => n.text.startsWith('# Flat with Jonas')); window.pace.dispatch({ type: 'note/update', id: plan.id, patch: { subjectId: doc.subjects[0].id } }); return 1 })()`)
  await wait(700)
  const plans = () => js(`[...document.querySelectorAll('.page-row, .page-chip')].map((x) => x.querySelector('b').textContent)`)
  const inPile = await plans()
  check('a plan of a class that is over lies in that pile', inPile.join() === 'Flat with Jonas', inPile)
  await press('.pile', 'Earlier classes')
  await wait(700)
  const front = await plans()
  check('and not among the ones that are running', front.join() === 'Exchange next autumn', front)
  // Out of the column it has to be somewhere, or a whole plan is gone from the open desk.
  const plan = (await doc()).notes.find((n) => n.text.startsWith('# Flat with Jonas'))
  const seen = await js(`[...new Set([...document.querySelectorAll('.desk-board [data-id]')].map((e) => e.dataset.id))]`)
  check('but it still stands under its day, like the other notes of that class', seen.includes(plan.id), `${seen.length} on the desk, not this one`)
  await shot('earlier-plan')
}
