// The small window that opens from any program reads a line as the paper on the desk does.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/quick-note.cjs --demo
module.exports = async (d) => {
  const { check, wait, act, doc, other, shortcuts } = d
  await act({ type: 'settings/update', patch: { capture: { on: true, keys: 'Alt+Shift+N' } } })
  await d.js(`window.pace.captureKeys?.()`)
  await wait(600)
  check('the keys are taken', !!shortcuts['Alt+Shift+N'], Object.keys(shortcuts).join())
  shortcuts['Alt+Shift+N']()
  const small = await other()
  await wait(800)
  // Everything in it stands inside it, and the field is only words on the window.
  const look = () => small.js(`(() => { const f = document.querySelector('textarea'), s = getComputedStyle(f)
    return { out: [...document.querySelectorAll('.capture *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.bottom > innerHeight || r.right > innerWidth || r.left < 0) }).map((e) => e.className.baseVal ?? e.className), box: s.borderTopWidth, size: innerWidth + ' by ' + innerHeight } })()`)
  const empty = await look()
  check('everything in the window fits in it', !empty.out.length, JSON.stringify(empty))
  check('the field has no box of its own', empty.box === '0px', empty.box)
  await small.shot('0-empty')

  await small.type('Flat with Jonas: the landlord wants an answer tomorrow #phys')
  await wait(400)
  const said = () => small.js(`document.querySelector('.capture-read').innerText.replace(/\\n+/g, ' / ')`)
  check('it says which page and class it is about', /PHYS1250/.test(await said()) && /Flat with Jonas/.test(await said()), await said())
  check('no name is cut while there is room', !(await small.js(`[...document.querySelectorAll('.capture-read .class-tag > span:last-child, .capture-page b')].some((e) => e.scrollWidth > e.clientWidth)`)))
  const full = await look()
  check('and still fits', !full.out.length, JSON.stringify(full))
  await small.shot('1-page')
  await small.key('Enter')
  await wait(600)
  const now = await doc()
  const flat = now.notes.find((n) => n.text.startsWith('# Flat with Jonas')).id
  check('it is kept on that page', now.notes.some((n) => n.text.includes('the landlord wants') && n.pageId === flat))

  shortcuts['Alt+Shift+N']()
  await wait(500)
  await small.type('Ask about the flat with jonas key')
  await wait(400)
  await small.press('.capture-page .icon-btn')
  await wait(300)
  check('the page can be refused', !(await said()).includes('Flat'), await said())
  await small.key('Enter')
  await wait(600)
  check('and then it is on no page', (await doc()).notes.some((n) => n.text.startsWith('Ask about the flat') && !n.pageId))

  // Two pages of one name, made on different days.
  await act({ type: 'note/add', note: { id: 'twin', text: '# Flat with Jonas', createdAt: Date.now() - 40 * 864e5 } })
  shortcuts['Alt+Shift+N']()
  await wait(500)
  await small.type('Flat with Jonas needs a new lock')
  await wait(400)
  check('pages of the same name are told apart by when they were made', /Flat with Jonas, \d+ [A-Z][a-z]{2}/.test(await said()), await said())
  await small.shot('2-twins')
}
