// Finding a note while a class is chosen: the pile stays chosen, only its own notes answer,
// and the headline counts the same notes the desk shows.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-find.cjs --demo
module.exports = async (d) => {
  const { js, check, wait, press, doc, type, shot } = d
  await press('.rail button', 'Notes')
  await wait(1000)
  await js(`document.activeElement.blur()`)

  const rows = () => js(`[...document.querySelectorAll('.desk-list .card')].map((c) => c.dataset.id)`)
  const headline = () => js(`document.querySelector('.top-text h1')?.innerText.replace(/\\n/g, ' ') ?? ''`)
  const find = async (text) => {
    await js(`(() => { const f = document.querySelector('.finder input'); f.focus(); const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; set.call(f, ''); f.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await wait(300)
    if (text) await type(text)
    await wait(900)
  }

  await press('.pile', 'Physics')
  await wait(800)
  const chosen = await js(`document.querySelector('.pile.on')?.title ?? 'none'`)
  check('a class can be chosen', chosen === 'Physics', chosen)

  // "laplace" is written in another class, so this class has nothing to show.
  await find('laplace')
  const after = await rows()
  check('the class stays chosen while something is looked for', (await js(`document.querySelector('.pile.on')?.title ?? 'none'`)) === chosen)
  const want = (await doc()).subjects.find((s) => (s.name || s.code) === 'Physics').id
  const notes = (await doc()).notes
  check('only that class answers', after.every((id) => notes.find((n) => n.id === id)?.subjectId === want), JSON.stringify(after.length))
  const says = await headline()
  check('the headline counts what the desk shows', after.length ? /note/i.test(says) : /^No notes/.test(says.trim()), `${after.length} rows, headline "${says}"`)
  check('and the desk says why it is empty', !after.length === (await js(`!!document.querySelector('.desk-none.big')`)), `${after.length} rows`)
  await shot('find-in-a-class')

  // Everything else: the same word, nothing chosen, answers.
  await press('.pile', 'Physics')
  await wait(800)
  const all = await rows()
  check('the same word answers on the whole desk', all.length > 0, `${all.length} rows`)
  check('and the headline counts those', /note/i.test(await headline()), await headline())
  await shot('find-on-the-whole-desk')
  await find('')
}
