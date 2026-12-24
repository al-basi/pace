// Rubbing out and cutting across lines: a mark that was never picked out must stay.
module.exports = async ({ doc, press, key, check, js, shot, act, wait, has }) => {
  const sheet = '.sheet .paper-write'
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
  const home = async () => {
    await press(sheet)
    await key('Home', 'control')
    await key('ArrowDown')
    await key('Home')
  }

  // ---- Delete over part of a later line ----
  await open('r1', 'Week\n- milk and bread\n[x] eggs\n## Later notes')
  check('the note opened', await has('.sheet'))
  await home()
  for (let i = 0; i < 2; i++) await key('ArrowDown', 'shift')
  for (let i = 0; i < 3; i++) await key('ArrowRight', 'shift')
  await key('Backspace')
  await wait(300)
  const gone = await screen()
  check('the dash of a line only partly written over stays', gone.includes('pl-list|er notes'), gone)
  await key('Escape')
  await wait(1600)
  check('and the note keeps it', (await stored('r1')) === 'Week\n- er notes', JSON.stringify(await stored('r1')))
  await shot('md-rub-delete')

  // ---- Cut with nothing picked out ----
  await open('r2', 'Trip\n- pack the bag\n- buy a ticket')
  await home()
  await key('x', 'control')
  await wait(300)
  const after = await screen()
  check('cutting with nothing picked out leaves the line alone', after.includes('pl-list|pack the bag'), after)
  await key('Escape')
  await wait(1600)
  check('and the note is unchanged', (await stored('r2')) === 'Trip\n- pack the bag\n- buy a ticket', JSON.stringify(await stored('r2')))

  // ---- Cutting whole lines still takes their marks ----
  await open('r3', 'List\n- one\n- two')
  await home()
  await key('ArrowDown', 'shift')
  await key('End', 'shift')
  await key('x', 'control')
  await wait(300)
  const whole = await screen()
  check('cutting whole lines takes their marks with them', whole.endsWith('List\npl-plain|'), whole)
  await shot('md-rub-cut')
}
