// The desk with little room: the side bar or the chat open, and a note on the sheet.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/desk-narrow.cjs --demo --size=1100x700
module.exports = async (d) => {
  const { js, key, check, wait, press, shot } = d
  await press('.rail button', 'Notes')
  await wait(700)
  const box = (q) => js(`(() => { const r = document.querySelector(${JSON.stringify(q)})?.getBoundingClientRect(); return r && { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) } })()`)
  const look = async (name) => {
    const [adder, paper, desk] = [await box('.desk-adder'), await box('.new-note'), await box('.desk')]
    check(`${name}: a to-do can be added`, adder.h >= 24 && adder.bottom <= desk.bottom, JSON.stringify(adder))
    check(`${name}: the paper is wide enough to write on`, paper.w >= 300 && paper.h >= 100, JSON.stringify(paper))
    const out = await js(`(() => { const e = document.querySelector('.desk').getBoundingClientRect(); return [...document.querySelectorAll('.desk *')].filter((x) => x.checkVisibility({ opacityProperty: true }) && x.getBoundingClientRect().right > e.right + 1).map((x) => x.className.baseVal ?? x.className).slice(0, 5) })()`)
    check(`${name}: nothing sticks out`, !out.length, JSON.stringify(out))
    const thin = await js(`Math.min(...[...document.querySelectorAll('.desk-tasks .row-main')].map((e) => e.getBoundingClientRect().width))`)
    check(`${name}: a to-do has room for its words`, thin >= 90, `${Math.round(thin)} px`)
    await shot(name)
    await js(`document.querySelector('.desk').scrollTo(0, 1e6)`)
    await wait(300)
    const list = await js(`(() => { const t = document.querySelector('.desk-tasks-list'); t.scrollTo(0, 1e6); const l = [...document.querySelectorAll('.desk-tasks li')].at(-1).getBoundingClientRect(), b = t.getBoundingClientRect(); return b.height > 200 && l.top >= b.top && l.bottom <= Math.min(b.bottom, innerHeight) + 1 })()`)
    check(`${name}: the last to-do can be reached`, list)
    await shot(`${name}-to-dos`)
    await js(`(document.querySelector('.desk').scrollTo(0, 0), document.querySelector('.desk-tasks-list').scrollTo(0, 0))`)
    await js(`document.querySelector('.desk-list .card').click()`)
    await wait(500)
    const [main, beside] = [await box('.sheet-main'), await box('.beside')]
    check(`${name}: the note has room, and what is about it is there`, main.w >= 300 && main.h >= 160 && beside?.h >= 60 && beside.bottom <= (await js('innerHeight')), JSON.stringify({ main, beside }))
    await shot(`${name}-sheet`)
    await key('Escape')
    await wait(400)
  }
  await look('plain')
  await key('b', 'control')
  await wait(700)
  await look('side-bar')
  await key('b', 'control')
  await key('i', 'control')
  await wait(900)
  await look('chat')
}
