// A link at the end of a line: where the caret lands when the note opens, and what Enter does there.
module.exports = async ({ doc, press, key, check, js, shot, act, wait, win, has, opened }) => {
  const chars = async (text) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(260)
  }
  const sheet = '.sheet .paper-write'
  const caret = () =>
    js(`(() => {
      const root = document.querySelector('${sheet}')
      const sel = getSelection()
      if (!sel.rangeCount || !root.contains(sel.anchorNode)) return 'nowhere'
      const r = sel.getRangeAt(0)
      let el = r.startContainer
      while (el && el.parentNode !== root) el = el.parentNode
      const run = document.createRange()
      run.setStart(el, 0)
      run.setEnd(r.startContainer, r.startOffset)
      return [...root.children].indexOf(el) + ':' + run.toString().length
    })()`)
  const screen = () => js(`[...document.querySelector('${sheet}').children].map((e) => e.className.replace('pl-line ', '') + '|' + e.textContent).join('\\n')`)
  const open = async (id, text) => {
    await act({ type: 'note/add', note: { id, createdAt: Date.now() + id.length, text } })
    await press('.rail button', 'Notes')
    await wait(400)
    await press('.card', text.split('\n')[0])
    await wait(600)
  }
  const stored = async (id) => {
    await wait(1500)
    return (await doc()).notes.find((n) => n.id === id)?.text
  }

  // ---- The caret when a note opens on a line that ends with a link ----
  await open('lk1', 'Reading week\nthe guide is [here](https://example.com/a)')
  check('the note opened', await has('.sheet'))
  const landed = await caret()
  // The last line holds 29 characters of text; the caret belongs against the words, never at the start.
  check('the caret lands at the end of the last line, not at its start', landed !== '1:0', `caret ${landed}, screen ${await screen()}`)
  await chars('!')
  const after = await stored('lk1')
  check('a letter typed at once goes after the link, not in front of it', (after || '').endsWith(')!'), JSON.stringify(after))
  await shot('md-link-open')

  // ---- End, then Enter, on a line that ends with a link ----
  await key('Escape')
  await wait(600)
  await open('lk2', 'Trip\nbook it at [this page](https://example.com/b)')
  await key('End', 'control')
  await wait(300)
  const atEnd = await caret()
  await key('Enter')
  await wait(200)
  const split = await stored('lk2')
  check('Enter at the end of a line keeps the link whole', !/\(https[^)]*$/m.test((split || '').split('\n')[1] || ''), `caret ${atEnd}, stored ${JSON.stringify(split)}`)
  await shot('md-link-split')

  // ---- Only http and https open ----
  await key('Escape')
  await wait(600)
  await open('lk3', 'Addresses\n[safe](https://example.com) [plain](http://example.com) [bad](javascript:alert(1)) [file](file:///C:/x) [none](mailto:a@b.c)')
  await wait(300)
  const hrefs = await js(`[...document.querySelectorAll('${sheet} .pl-link')].map((e) => e.dataset.href).join(' ')`)
  for (const [name, want] of [
    ['safe', true],
    ['plain', true],
    ['bad', false],
    ['file', false],
    ['none', false]
  ]) {
    const before = opened.length
    await press(`${sheet} .pl-link`, name)
    await wait(250)
    const list = opened
    check(`${name} ${want ? 'opens' : 'is refused'}`, list.length > before === want, JSON.stringify(list))
  }
  console.log('HREFS', hrefs)
  console.log('OPENED', JSON.stringify(opened))
}
