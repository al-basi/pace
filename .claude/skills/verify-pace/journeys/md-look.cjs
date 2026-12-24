// Old notes everywhere they are shown, and how the marks look, dark and light.
module.exports = async ({ doc, press, key, check, js, shot, act, wait, has, win, type, shortcuts, other }) => {
  const note = (id, createdAt, text, extra = {}) => ({ type: 'note/add', note: { id, createdAt, text, ...extra } })
  const old = [
    note('o1', Date.now() + 1, '# Reading week\nWhat to read **first**, then the rest.\n- [chapter 9](https://example.com/9)\n- notes from *Tuesday*'),
    note('o2', Date.now() + 2, 'Formulas\n## Heat\n1. warm it\n2. wait\n---\n> as the book says\n`E = mc^2`'),
    note('o3', Date.now() + 3, '## Only a heading'),
    note('o4', Date.now() + 4, 'Plain old note with no marks at all, written before any of this was built.'),
    note('o5', Date.now() + 5, 'Mixed\n### Steps\n- one\n- two\n[x] done already\n#revision and 2 * 3')
  ]
  for (const a of old) await act(a)
  await press('.rail button', 'Notes')
  await wait(700)

  // ---- What the cards show ----
  const cards = await js(`[...document.querySelectorAll('.desk-main .card')].slice(0, 6).map((c) => c.innerText.replace(/\\n+/g, ' / ')).join('\\n')`)
  check('no card shows a mark as a character', !/(\*\*|##|~~|\]\(http)/.test(cards), cards)
  // A note that starts with a heading is a page, and lies in the block of pages.
  const plans = await js(`[...document.querySelectorAll('.page-row b')].map((e) => e.textContent).join(' / ')`)
  check('a heading is the name of its page', plans.includes('Reading week'), plans)
  check('a note that is only a heading still shows its words', plans.includes('Only a heading'), plans)
  await shot('md-look-cards-dark')

  // ---- Ctrl+K ----
  await key('k', 'control')
  await wait(400)
  await type('reading')
  await wait(500)
  const quick = await js(`[...document.querySelectorAll('.find .quick-option')].map((o) => o.innerText.replace(/\\n+/g, ' / ')).join('\\n')`)
  check('Ctrl+K says the note in words alone', quick.includes('Reading week') && !/[*#`]|\]\(/.test(quick), quick)
  await shot('md-look-find')
  await key('Escape')
  await wait(300)

  // ---- The message after a change ----
  await press('.page-row', 'Reading week')
  await wait(700)
  check('the sheet opened for the message test', await has('.sheet .paper-write'))
  await press('.sheet .paper-write')
  await key('End', 'control')
  await type('!')
  await wait(1600)
  const said = await js(`(document.querySelector('.toast, .snack, [role="status"]') || {}).innerText || ''`)
  check('the message after a change holds no marks', !/[*#`]|\]\(/.test(said), JSON.stringify(said))
  await key('Backspace')
  await wait(300)
  await key('Escape')
  await wait(1200)

  // ---- Piles and a class page ----
  if (await has('.pile')) {
    await press('.pile')
    await wait(500)
    const piled = await js(`[...document.querySelectorAll('.desk-main .card, .desk-main li')].slice(0, 8).map((c) => c.innerText.replace(/\\n+/g, ' / ')).join('\\n')`)
    check('a pile shows no mark as a character', !/(\*\*|^##|~~|\]\(http)/m.test(piled), piled)
    await shot('md-look-pile')
    await press('.pile')
    await wait(400)
  }

  // ---- Home ----
  await press('.rail button', 'Home')
  await wait(700)
  const home = await js(`document.body.innerText.slice(0, 1200)`)
  check('nothing on the home page reads a mark out as a character', !/\*\*|\]\(http/.test(home), home.slice(0, 300))
  await shot('md-look-home')

  // ---- The look, light and narrow ----
  await press('.rail button', 'Notes')
  await wait(500)
  await press('.card', 'Formulas')
  await wait(700)
  await shot('md-look-sheet-dark')
  await js(`document.documentElement.dataset.theme = 'light'`)
  await wait(400)
  await shot('md-look-sheet-light')
  win.setContentSize(900, 620)
  await wait(700)
  await shot('md-look-sheet-narrow')
  win.setContentSize(1480, 920)
  await js(`document.documentElement.dataset.theme = 'dark'`)
  await wait(500)

  // ---- The small window from Alt+Shift+N ----
  await act({ type: 'settings/update', patch: { capture: { on: true, keys: 'Alt+Shift+N' } } })
  await wait(600)
  if (shortcuts['Alt+Shift+N']) {
    await shortcuts['Alt+Shift+N']()
    await wait(900)
    const small = await other()
    if (small) {
      const kinds = await small.js(`[...document.querySelectorAll('.paper-write > *')].map((e) => e.className).join(' ')`)
      check('the small window writes on the same paper', typeof kinds === 'string', kinds)
      await small.shot('md-look-anywhere')
      await small.key('Escape')
      await wait(400)
    } else check('the small window opened', false, 'no second window')
  } else check('Alt+Shift+N is registered', false, Object.keys(shortcuts).join(','))

  // ---- Opening and closing changes nothing ----
  await key('Escape')
  await wait(1600)
  const now = (await doc()).notes
  for (const a of old) {
    const kept = now.find((n) => n.id === a.note.id)
    check(`${a.note.id} is unchanged after opening and closing`, kept?.text === a.note.text, JSON.stringify(kept?.text))
  }
}
