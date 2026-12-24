// Real keys on the paper: what is on the screen, what is stored, and where the caret is.
module.exports = async ({ doc, press, key, check, js, shot, act, wait, win, has, click, rect }) => {
  const chars = async (text) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(300)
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
      return [...root.children].indexOf(el) + ':' + run.toString().length + (sel.isCollapsed ? '' : '+')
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

  // ---- Text that only looks like markdown ----
  const odd = 'Sums\n2 * 3 * 4 and snake_case\nC# and #1 and a_b_c\n5 > 3 and 1.5 kg\n- 5 degrees\n** and *half and `open\n1995. I was born\nring 555-0199 or 5 ** 2'
  await open('k1', odd)
  check('the note opened', await has('.sheet'))
  const look = await screen()
  const want = [
    ['2 * 3 * 4 is arithmetic', 'pl-plain|2 * 3 * 4 and snake_case'],
    ['C# and #1 and a_b_c stay as written', 'pl-plain|C# and #1 and a_b_c'],
    ['5 > 3 is not a quote', 'pl-plain|5 > 3 and 1.5 kg'],
    ['"- 5 degrees" is a list, as the dash and space say', 'pl-list|5 degrees'],
    ['half marks stay as characters', 'pl-plain|** and *half and `open'],
    ['1995. keeps its full stop', 'pl-plain|1995. I was born'],
    ['a phone number and 5 ** 2 stay plain', 'pl-plain|ring 555-0199 or 5 ** 2']
  ]
  for (const [name, line] of want) check(name, look.includes(line), look)
  const shapes = await js(`[...document.querySelectorAll('${sheet} em, ${sheet} strong, ${sheet} s, ${sheet} code, ${sheet} .pl-link')].length`)
  check('not one of them is drawn as a shape', shapes === 0, `${shapes} shapes drawn`)
  check('opening the note changed nothing', (await stored('k1')) === odd, JSON.stringify(await stored('k1')))
  await shot('md-keys-odd')
  await key('Escape')
  await wait(600)

  // ---- Arrows, Home and End over folded marks ----
  await open('k2', 'Shopping\n- milk and **bread** now\n[x] eggs\n## Later')
  await press(sheet)
  await key('Home', 'control')
  await key('ArrowDown')
  await key('Home')
  const steps = []
  for (let i = 0; i < 24; i++) {
    steps.push(await caret())
    await key('ArrowRight')
  }
  const line1 = steps.filter((s) => s.startsWith('1:')).map((s) => Number(s.slice(2)))
  const rose = line1.every((n, i) => i === 0 || n > line1[i - 1])
  check('the caret moves on at every press, over the folded marks too', rose, steps.join(' '))
  check('it reaches the end of the line and steps on', line1[line1.length - 1] === 22 && steps.includes('2:0'), steps.join(' '))
  const row = async () => {
    await key('Home', 'control')
    await key('ArrowDown')
    await key('Home')
  }
  await row()
  check('Home goes to the first word', (await caret()) === '1:0', await caret())
  await key('End')
  check('End goes past the folded marks to the last word', (await caret()) === '1:22', await caret())

  // ---- Backspace and Delete across a folded mark ----
  for (let i = 0; i < 4; i++) await key('ArrowLeft')
  await key('Backspace')
  await wait(200)
  // The arrow lands against the words, so what goes is the letter that is seen to stand there.
  check('backspace beside a folded mark takes the letter before it, not half a mark', (await screen()).includes('milk and **brea** now'), await screen())
  await key('z', 'control')
  await wait(200)
  check('one undo puts it back', (await screen()).includes('milk and **bread** now'), await screen())
  await row()
  for (let i = 0; i < 9; i++) await key('ArrowRight')
  await key('Delete')
  await wait(200)
  check('delete forward takes one letter, never a whole mark', (await screen()).includes('milk and *bread** now'), await screen())
  await key('z', 'control')
  await wait(200)

  // ---- Double click, and picking words out over several lines ----
  await row()
  const at = await rect(`${sheet} .pl-list`)
  const [x, y] = [Math.round(at.left + 40), Math.round(at.y)]
  await click(x, y)
  await wait(100)
  await wait(600)
  for (const clickCount of [1, 2]) for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount })
  await wait(200)
  const word = await js(`getSelection().toString()`)
  check('a double click picks out one word, not a mark', /^\w+ ?$/.test(word), JSON.stringify(word))

  // ---- Cut and paste over several lines ----
  await key('Home', 'control')
  await key('ArrowDown')
  await key('Home')
  for (let i = 0; i < 2; i++) await key('ArrowDown', 'shift')
  const span = await caret()
  await key('x', 'control')
  await wait(300)
  const cut = await screen()
  check('cutting over three lines leaves the rest standing', !cut.includes('eggs') && cut.includes('Shopping'), `${span} then ${cut}`)
  await key('v', 'control')
  await wait(400)
  const back = await screen()
  check('pasting it back gives the same lines, marks and all', back.includes('pl-list|milk and **bread** now') && back.includes('|eggs') && back.includes('pl-head pl-h2|Later'), back)
  await shot('md-keys-paste')

  // ---- Undo and redo in the field ----
  await key('z', 'control')
  await wait(250)
  const undone = await screen()
  await key('y', 'control')
  await wait(250)
  check('undo and redo in the field come back to the same text', (await screen()) === back, `${undone} || ${await screen()}`)

  await key('Escape')
  await wait(1600)
  const end = (await doc()).notes.find((n) => n.id === 'k2')?.text
  check('what is stored is what the screen showed', end === 'Shopping\n- milk and **bread** now\n[x] eggs\n## Later', JSON.stringify(end))
  await shot('md-keys-end')
}
