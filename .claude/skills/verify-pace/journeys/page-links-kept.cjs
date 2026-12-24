// Links that are hard to get right: names with brackets or marks in them, links inside bold
// words, the caret after a page is made, and a title finished with Enter.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/page-links-kept.cjs --demo
module.exports = async ({ doc, key, press, check, shot, js, wait, win, act }) => {
  const chars = async (text) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(320)
  }
  const paper = '.new-note .paper-write'
  const written = () => js(`document.querySelector('${paper}').textContent`)
  const opened = () => js(`document.querySelector('.sheet .pl-head')?.innerText ?? 'no page'`)
  const pages = async (name) => (await doc()).notes.filter((n) => n.text.split('\n')[0].replace(/[#*]/g, '').trim() === name)
  const blank = async () => {
    await js(`document.querySelector('${paper}').focus()`)
    await key('a', 'control')
    await key('Backspace')
    await wait(200)
  }
  const now = Date.now()
  await act({ type: 'note/add', note: { id: 'draft', text: '# Plan [draft]', createdAt: now - 5000 } })
  await act({ type: 'note/add', note: { id: 'money', text: '# Money\nRent is 450.', createdAt: now - 4000 } })
  await act({ type: 'note/add', note: { id: 'says', text: 'Deposit is 8000, see [[Money]]', createdAt: now - 3000 } })
  await key('5')
  await wait(900)

  await blank()
  await chars('See [[Plan [')
  await blank()
  await chars('See [[Plan')
  await key('Enter')
  await wait(300)
  await key('Enter', 'alt')
  await wait(900)
  check('a page with brackets in its name can be linked to', (await opened()).includes('Plan [draft]'), await opened())
  await key('Escape')
  await wait(600)

  await blank()
  await chars('**See [[Money]]**')
  for (let i = 0; i < 6; i++) await key('ArrowLeft')
  await key('Enter', 'alt')
  await wait(900)
  check('Alt+Enter opens a link inside bold words', (await opened()).includes('Money'), await opened())
  await key('Escape')
  await wait(600)

  for (const text of ['**bold** first', 'last **bold**', '`code`']) {
    await blank()
    await chars(text)
    await key('ArrowUp')
    await blank()
    check(`selecting everything and deleting takes the marks of "${text}" too`, (await written()) === '', await written())
  }

  await blank()
  await chars('Ask about [[Zebra')
  await key('Enter')
  await wait(900)
  await chars(' today')
  check('the caret stays after the link when a page is made', (await written()).endsWith('[[Zebra]] today'), await written())

  await blank()
  await chars('Buy [[**Pots**')
  await key('Enter')
  await wait(900)
  await key('Enter', 'alt')
  await wait(900)
  check('a page made from a name with marks is the page the link opens', (await opened()).includes('Pots') && (await pages('Pots')).length === 1, `${await opened()}, ${(await pages('Pots')).length} of them`)
  await key('Escape')
  await wait(600)
  await blank()

  await js(`document.activeElement.blur()`)
  await press('.page-row', 'Money')
  await wait(900)
  await press('.sheet .pl-head')
  await key('End')
  await chars(' this year')
  await key('Enter')
  await chars('Food is 200.')
  // Longer than the pause that saves, with the caret still on the new line.
  await wait(1700)
  const said = (await doc()).notes.find((n) => n.id === 'says').text
  check('Enter after the title finishes the name, and the links follow', said.includes('[[Money this year]]'), said)
  check('and nothing written since is lost', (await doc()).notes.find((n) => n.id === 'money').text === '# Money this year\nFood is 200.\nRent is 450.', JSON.stringify((await doc()).notes.find((n) => n.id === 'money').text))
  await shot('kept')
}
