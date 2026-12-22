// The planner without AI: a suggestion changes nothing until it is accepted.
module.exports = async ({ doc, key, has, press, check, shot, wait }) => {
  await key('2')
  await key('i', 'control')
  await wait(400)
  check('Ctrl+I opens the chat', await has('.chat'))
  const before = (await doc()).events.length
  await press('.chat-ideas button', 'Plan my week without AI')
  await wait(800)
  check('a suggestion waits for an answer', await has('.proposal'))
  check('and nothing has changed yet', (await doc()).events.length === before)
  await shot('1-suggested')
  await press('.proposal .btn.spark')
  await wait(600)
  const after = (await doc()).events.length
  check('accepting puts the sessions in', after > before, `${before} to ${after}`)
  await shot('2-accepted')
  await key('z', 'control')
  check('one undo takes all of them back', (await doc()).events.length === before)
  await key('i', 'control')
  await wait(400)
  check('Ctrl+I closes the chat', !(await has('.chat')))
}
