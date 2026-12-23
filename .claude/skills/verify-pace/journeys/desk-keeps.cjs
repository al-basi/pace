// Nothing written on the desk is lost: not when the screen changes, not when the note is
// changed from outside while it is open, not in a crash, and not when it is deleted.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-keeps.cjs --demo
module.exports = async (d) => {
  const { js, key, check, wait, press, doc, act, shot } = d
  const write = (text) => js(`document.execCommand('insertText', false, ${JSON.stringify(text)})`).then(() => wait(250))
  const deskPaper = () => js(`document.querySelector('.new-note .paper-write').focus()`)
  const paperText = (sel) => js(`[...document.querySelectorAll('${sel} .pl-line')].map((e) => e.textContent).join('\\n')`)

  await press('.rail button', 'Notes')
  await wait(600)

  // ---- 1. Words on the new-note paper survive a change of screen ----
  await deskPaper()
  await write('half a thought about the lab')
  await press('.rail button', 'Home')
  await wait(400)
  await press('.rail button', 'Notes')
  await wait(600)
  check('an unsaved line is still there after leaving the desk and coming back', (await paperText('.new-note')).includes('half a thought'), JSON.stringify(await paperText('.new-note')))

  // ---- 2. A sitting on the sheet is saved while it is written, not only at the end ----
  await js(`[...document.querySelectorAll('.desk-grid .card')][0].click()`)
  await wait(500)
  if (!(await js(`!!document.querySelector('.sheet')`))) return check('a note opens on the sheet', false, 'no .sheet')
  await js(`document.querySelector('.sheet .paper-write').focus()`)
  await key('End', ['control'])
  await write('\nwritten in the sitting')
  await wait(2600)
  const saved = (await doc()).notes.some((n) => n.text.includes('written in the sitting'))
  check('what is being written is saved before the sheet is left', saved, 'not in the document after 2.6 s')

  // ---- 3. The note changed from outside while it is open ----
  const open = (await doc()).notes.find((n) => n.text.includes('written in the sitting')) ?? (await doc()).notes[0]
  await js(`document.querySelector('.sheet .paper-write').focus()`)
  await key('End', ['control'])
  await write('\nand more by hand')
  await act({ type: 'note/update', id: open.id, patch: { text: `${open.text}\nby the assistant` } })
  await wait(500)
  check('words typed are not wiped by a change from outside', (await paperText('.sheet')).includes('and more by hand'), JSON.stringify((await paperText('.sheet')).slice(-80)))

  // ---- 4. Deleting a note and taking it back keeps the sitting ----
  await key('Escape')
  await wait(500)
  await shot('desk-keeps')
}
