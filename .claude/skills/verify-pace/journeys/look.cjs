// Change the background and the theme.
module.exports = async ({ doc, js, rect, click, check, shot, wait, press, key }) => {
  await press('.rail button', 'Change the look')
  await wait(400)
  const pictures = await js(`document.querySelectorAll('.look-pictures button').length`)
  check('the pictures are offered', pictures >= 11, String(pictures))
  const before = JSON.stringify((await doc()).settings)
  await js(`document.querySelectorAll('.look-pictures button')[3].setAttribute('data-verify', '')`)
  const r = await rect('[data-verify]')
  await click(r.x, r.y)
  await wait(800)
  check('choosing one is saved', JSON.stringify((await doc()).settings) !== before)
  await shot('1-chosen')
  await key('Escape')
  await shot('2-behind-the-app')
}
