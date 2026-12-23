// Change the background and the theme.
module.exports = async ({ win, doc, js, rect, click, check, shot, wait, press, key }) => {
  await press('.rail button', 'Change the look')
  await wait(400)
  const pictures = await js(`document.querySelectorAll('.look-pictures button').length`)
  check('the pictures are offered', pictures >= 14, String(pictures))
  const before = JSON.stringify((await doc()).settings)
  await js(`document.querySelectorAll('.look-pictures button')[3].setAttribute('data-verify', '')`)
  const r = await rect('[data-verify]')
  await click(r.x, r.y)
  await wait(800)
  check('choosing one is saved', JSON.stringify((await doc()).settings) !== before)
  await shot('1-chosen')
  // Every frame that is painted while the background changes. A black one means the old picture went before the new was ready.
  const frames = []
  const onPaint = (_e, _dirty, image) => {
    const { width } = image.getSize()
    const pixels = image.toBitmap()
    let light = 0
    let n = 0
    for (let y = 4; y < 90; y += 6) for (let x = Math.round(width * 0.6); x < width * 0.8; x += 6, n++) light += pixels[(y * width + x) * 4 + 1]
    frames.push(light / n)
  }
  const at = []
  win.webContents.on('paint', onPaint)
  for (const i of [5, 7, 8]) {
    frames.length = 0
    await js(`document.querySelectorAll('.look-pictures button')[${i}].click()`)
    await wait(1200)
    at.push({ lowest: Math.round(Math.min(...frames)), from: Math.round(frames[0]), to: Math.round(frames.at(-1)) })
  }
  win.webContents.off('paint', onPaint)
  check('no black frame between two backgrounds', at.every((x) => x.lowest >= Math.min(x.from, x.to) - 6), at)
  await key('Escape')
  await shot('2-behind-the-app')
}
