// A press is not one moment: the button goes down, a tenth of a second passes, and it comes up.
// Nothing may move under the pointer in between, or the link that was pressed is not the one let go of.
module.exports = async ({ press, key, check, js, act, wait, mouse, rect, opened, doc }) => {
  const sheet = '.sheet .paper-write'
  await act({ type: 'note/add', note: { id: 'pr', createdAt: Date.now(), text: 'Addresses\n[one](https://example.com/a-rather-long-address) and [two](https://example.com/2) and [three](https://example.com/3) for **later** use' } })
  await press('.rail button', 'Notes')
  await wait(400)
  await press('.card', 'Addresses')
  await wait(600)
  const hold = async (r, ms) => {
    await mouse('mouseMoved', r.x, r.y)
    await mouse('mousePressed', r.x, r.y, 1)
    await wait(ms)
    const still = await rect(`${sheet} .pl-link`, r.name)
    await mouse('mouseReleased', r.x, r.y)
    await wait(250)
    return Math.abs(still.left - r.left) < 1
  }
  for (const [name, ms, url] of [['one', 120, 'a-rather-long-address'], ['three', 250, '/3'], ['two', 60, '/2'], ['one', 400, 'a-rather-long-address']]) {
    const before = opened.length
    const stood = await hold({ ...(await rect(`${sheet} .pl-link`, name)), name }, ms)
    check(`"${name}" held for ${ms} ms opens, once`, opened.length === before + 1 && opened.at(-1).endsWith(url), opened)
    check(`and it stood still under the pointer`, stood)
  }
  // Let go, the caret stands in the piece that was pressed, and its marks show.
  const at = await rect(`${sheet} .pl-bold`)
  await mouse('mouseMoved', at.x, at.y)
  await mouse('mousePressed', at.x, at.y, 1)
  await wait(120)
  await mouse('mouseReleased', at.x, at.y)
  await wait(250)
  check('the marks of a bold word show once it is let go of', await js(`!!document.querySelector('${sheet} .pl-bold .pl-seen')`))
  // Dragging over words picks them out, and marks do not jump about on the way.
  const from = await rect(`${sheet} .pl-line.pl-title`)
  await mouse('mouseMoved', from.left + 4, from.y)
  await mouse('mousePressed', from.left + 4, from.y, 1)
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', from.left + 4 + i * 12, from.y, 1)
  await mouse('mouseReleased', from.left + 76, from.y)
  await wait(250)
  check('dragging picks out words', /^\w{3,}/.test(await js(`getSelection().toString()`)), await js(`getSelection().toString()`))
  await key('Escape')
  await wait(900)
  check('and the note is as it was', (await doc()).notes.find((n) => n.id === 'pr').text.startsWith('Addresses\n[one](https'))
}
