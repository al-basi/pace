// Writing on the sheet, the way a student does: a dash becomes a list, "[ ] " becomes a
// box that a screen reader can find and tick, and one Ctrl+Z takes a whole stretch back.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/paper.cjs --demo
module.exports = async (d) => {
  const { js, key, check, wait, win, press, shot } = d
  const chars = async (text) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(220)
  }
  const sheet = '.paper-write'
  const words = () => js(`[...document.querySelector('${sheet}').children].map((e) => e.textContent).join('\\n')`)
  const kinds = () => js(`[...document.querySelector('${sheet}').children].map((e) => e.className.replace('pl-line pl-', '')).join(',')`)

  await press('.rail button', 'Notes')
  await wait(500)
  if (!(await js(`!!document.querySelector('${sheet}')`))) return check('the notes page has a sheet to write on', false, 'no .paper-write on the page')

  check('the sheet is a labelled multiline text box', (await js(`(() => { const e = document.querySelector('${sheet}'); return !!e.getAttribute('aria-label') && e.getAttribute('aria-multiline') === 'true' })()`)) === true)
  await js(`document.querySelector('${sheet}').focus()`)
  await wait(150)

  await chars('- milk')
  check('a dash becomes a list while you write', (await kinds()).includes('list') && (await words()).includes('milk'), await kinds())
  // On this paper Enter keeps the line, as the line under it says. Shift+Enter writes on.
  await key('Enter', 'shift')
  await chars('bread')
  check('Enter carries the list on', (await words()).endsWith('milk\nbread') && (await kinds()).endsWith('list,list'), await kinds())
  await key('Enter', 'shift')
  await key('Enter', 'shift')
  await chars('[ ] find the room')
  check('"[ ] " becomes a box to tick', (await kinds()).endsWith('tick'), await kinds())
  check('the box is a control that says it is not ticked', (await js(`(() => { const b = [...document.querySelectorAll('${sheet} .pl-box')].pop(); return b.getAttribute('role') + '|' + b.getAttribute('aria-checked') + '|' + b.getAttribute('aria-label') })()`)) === 'checkbox|false|find the room')

  await key('Enter', 'control')
  check('Ctrl+Enter ticks the line the caret is on', (await js(`[...document.querySelectorAll('${sheet} .pl-box')].pop().getAttribute('aria-checked')`)) === 'true')
  check('and the line is crossed out', (await js(`!!document.querySelector('${sheet} .pl-done')`)) === true)

  const ticked = () => js(`[...document.querySelectorAll('${sheet} .pl-box')].pop().getAttribute('aria-checked')`)
  const before = await words()
  await key('Z', 'control')
  check('one Ctrl+Z takes the tick back', (await ticked()) === 'false')
  await key('Z', 'control')
  const back = await words()
  check('the next takes back a whole stretch of writing, not one letter', !back.includes('find the room'), JSON.stringify(back.slice(-30)))
  await key('Y', 'control')
  await key('Y', 'control')
  check('Ctrl+Y puts it all back', (await words()) === before && (await ticked()) === 'true')
  check('the app behind did not undo as well', (await js(`!!document.querySelector('${sheet}')`)) === true)
  await shot('paper')
}
