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

  // ---- 4. Esc belongs to the top thing open ----
  await press('.sheet .beside-class')
  await wait(300)
  check('the class menu opens on the sheet', await js(`!!document.querySelector('.menu-items, .menu-list, [role="menu"]')`))
  await key('Escape')
  await wait(300)
  check('Esc closes the menu and leaves the sheet open', (await js(`!!document.querySelector('.sheet')`)) === true && (await js(`!!document.querySelector('[role="menu"]')`)) === false)

  // ---- 5. A whole sitting is one step back, and a deleted note comes back with it ----
  // A new sitting: the sheet is left and opened again.
  await key('Escape')
  await wait(400)
  const was = (await doc()).notes.find((n) => n.id === open.id).text
  await js(`[...document.querySelectorAll('.desk-grid .card')].find((c) => c.textContent.includes('and more by hand')).click()`)
  await wait(500)
  await js(`document.querySelector('.sheet .paper-write').focus()`)
  await key('End', ['control'])
  await write('\none')
  await wait(1500)
  await write('\ntwo')
  await wait(1500)
  await key('Escape')
  await wait(400)
  const after = (await doc()).notes.find((n) => n.id === open.id).text
  check('both bursts of writing are saved', after.includes('\none') && after.includes('\ntwo'), JSON.stringify(after.slice(-20)))
  await js('window.pace.undo()')
  await wait(400)
  check('one undo takes the whole sitting back, not one burst', (await doc()).notes.find((n) => n.id === open.id)?.text === was, JSON.stringify((await doc()).notes.find((n) => n.id === open.id)?.text.slice(-20)))

  await js(`[...document.querySelectorAll('.desk-grid .card')].find((c) => c.textContent.includes('written in the sitting')).click()`)
  await wait(500)
  await js(`document.querySelector('.sheet .paper-write').focus()`)
  await key('End', ['control'])
  await write('\nlast words')
  await press('.sheet [aria-label="Delete"]')
  await wait(400)
  check('deleting a note from the sheet deletes it', !(await doc()).notes.some((n) => n.id === open.id))
  await js('window.pace.undo()')
  await wait(400)
  check('undoing the delete brings back the words of the sitting', (await doc()).notes.find((n) => n.id === open.id)?.text.includes('last words'), JSON.stringify((await doc()).notes.find((n) => n.id === open.id)?.text.slice(-20)))

  // ---- 6. A note cleared to be written again is not taken away in the pause ----
  await js(`[...document.querySelectorAll('.desk-grid .card')].find((c) => c.textContent.includes('written in the sitting')).click()`)
  await wait(500)
  await js(`document.querySelector('.sheet .paper-write').focus()`)
  await js(`document.execCommand('selectAll')`)
  await key('Backspace')
  await wait(300)
  check('the note is cleared', (await paperText('.sheet')).trim() === '', JSON.stringify(await paperText('.sheet')))
  await wait(1700)
  check('a cleared note stays open while you think', (await js(`!!document.querySelector('.sheet')`)) && (await doc()).notes.some((n) => n.id === open.id))
  if (await js(`!!document.querySelector('.sheet')`)) {
    await write('written again')
    await key('Escape')
    await wait(400)
    check('what is written in its place is kept', (await doc()).notes.find((n) => n.id === open.id)?.text === 'written again', JSON.stringify((await doc()).notes.find((n) => n.id === open.id)?.text))
  }
  await shot('desk-keeps')
}
