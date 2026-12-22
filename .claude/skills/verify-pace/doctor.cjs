module.exports = async ({ doc, has, press, check, shot }) => {
  check('the demo week is there', (await doc()).subjects.length === 4)
  await press('.rail button', 'Notes')
  check('the notes page opens', await has('.notes'))
  await shot('notes')
}
