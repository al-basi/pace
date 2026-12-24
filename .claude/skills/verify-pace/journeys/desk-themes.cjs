// The paper on the desk and on a class page follows the theme, and what is on it can be read.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-themes.cjs --demo
module.exports = async (d) => {
  const { js, check, wait, press, shot, doc, act } = d
  // Any CSS colour as red, green and blue on top of another, by painting it.
  const read = (sel) => js(`(() => {
    const paint = (...colours) => { const c = new OffscreenCanvas(1, 1).getContext('2d'); for (const x of colours) { c.fillStyle = x; c.fillRect(0, 0, 1, 1) } return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3) }
    const light = (rgb) => rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0)
    const ratio = (a, b) => Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10
    const box = document.querySelector(${JSON.stringify(sel)}), bg = getComputedStyle(box).backgroundColor, on = light(paint(bg))
    const of = (el, pseudo) => ratio(light(paint(bg, getComputedStyle(el, pseudo).color)), on)
    return { light: Math.round(on * 100) / 100, waiting: of(box.querySelector('.paper-write'), '::after'), words: of(box.querySelector('.paper-write')), button: of(box.querySelector('.btn.small')) }
  })()`)
  for (const theme of ['dark', 'light']) {
    await act({ type: 'settings/update', patch: { theme } })
    await press('.rail button', 'Notes')
    await wait(900)
    const say = async (where, sel) => {
      const c = await read(sel)
      check(`${theme}: the paper ${where} is ${theme}`, theme === 'dark' ? c.light < 0.1 : c.light > 0.8, c.light)
      check(`${theme}: everything on it ${where} can be read`, Math.min(c.waiting, c.words, c.button) >= 4.5, JSON.stringify(c))
    }
    await say('on the desk', '.new-note')
    await shot(`${theme}-desk`)
    await js(`document.querySelector('.new-note .paper-write').focus()`)
    await js(`document.execCommand('insertText', false, 'Read chapter 4 on gradients tomorrow')`)
    await wait(500)
    await shot(`${theme}-writing`)
    await js(`document.execCommand('selectAll')`)
    await js(`document.execCommand('delete')`)
    await press('.rail button', 'Classes')
    await wait(600)
    await press('.class-card, .class-head', (await doc()).subjects[0].name)
    await wait(800)
    if (await js(`!!document.querySelector('.sp-side .new-note')`)) {
      await say('on a class page', '.sp-side .new-note')
      await shot(`${theme}-class`)
    } else check(`${theme}: a class page opens`, false)
    await d.key('Escape')
    await wait(400)
  }
}
