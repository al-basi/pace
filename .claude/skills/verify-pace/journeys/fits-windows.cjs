// What opens on top of the pages, in a large and in the smallest window: nothing covered, nothing cut off.
const { look } = require('./fits.cjs')

module.exports = async ({ win, js, doc, act, wait, key, press, has, check, shot }) => {
  const found = new Set()
  const say = async (where) => {
    for (const x of await js(`(${look})()`)) {
      if (found.has(x)) continue
      found.add(x)
      await shot(`${String(found.size).padStart(2, '0')}-${where.replace(/[^a-z0-9]+/gi, '-')}`)
      console.log(`      ${where}: ${x}`)
    }
  }
  const to = async (patch) => (await act({ type: 'ui/update', patch }), await wait(300))
  let opened = 0
  for (const [w, h] of [[1480, 920], [940, 600]]) {
    win.setContentSize(w, h)
    /** Opens something, looks, and closes it again. */
    const window = async (name, open, sign, close = () => key('Escape')) => {
      await open()
      await wait(450)
      if (await has(sign)) opened++
      else check(`${name} opens at ${w}x${h}`, false, sign)
      await say(`${w}x${h} ${name}`)
      await close()
      await wait(250)
    }
    await to({ screen: 'dashboard' })
    await window('settings', () => press('.rail button', 'Settings'), '.settings-nav', async () => {})
    const parts = await js(`document.querySelectorAll('.settings-nav button').length`)
    for (let i = 1; i < parts; i++) {
      await js(`document.querySelectorAll('.settings-nav button')[${i}].click()`)
      await wait(350)
      await say(`${w}x${h} settings ${i + 1}`)
    }
    await key('Escape')
    await wait(250)
    await window('search', () => key('k', 'control'), '[role=dialog] input')
    await window('look', () => press('.rail button', 'Change the look'), '.look-pictures')
    await to({ screen: 'calendar', view: 'month' })
    await window('day', () => press('.month-cell.today .daynum'), '[role=dialog]')
    await to({ view: 'week' })
    const own = (await doc()).events.find((e) => !e.allDay && e.start > Date.now() - 3 * 864e5 && e.start < Date.now() + 864e5)
    await window('own event', () => js(`(() => { const e = document.querySelector('[data-key="l:${own?.id}"]'); e?.scrollIntoView({ block: 'center' }); e?.click() })()`), '.panel')
    await window('new event', () => key('n'), '[role=dialog]')
    await window('views', () => press('header button', 'Everything'), '[role=menu], [role=listbox], .menu')
    await window('chat', () => key('i', 'control'), '.chat', () => key('i', 'control'))
    const side = (await doc()).ui.sidebarOpen
    if (!side) await key('b', 'control')
    await wait(500)
    await say(`${w}x${h} side bar`)
    if (!side) await key('b', 'control')
    await to({ screen: 'notes' })
    await window('note', () => press('.desk-list .card'), '.sheet, [role=dialog]')
  }
  check('nothing covered or cut off in what opens on top', found.size === 0, `${opened} windows, ${found.size} found`)
}
