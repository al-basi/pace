// One note pointing at another by name. "[[" offers the pages, a real press opens one,
// a name with no page behind it makes one, and renaming a page carries its links with it.
module.exports = async ({ doc, key, press, check, shot, js, wait, has, win, mouse, rect, act }) => {
  const chars = async (text) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(320)
  }
  const paper = '.new-note .paper-write'
  const rows = () => js(`[...document.querySelectorAll('[role="listbox"] [role="option"]')].map((e) => e.textContent).join(' | ')`)
  const chosen = () => js(`document.querySelector('[role="option"][aria-selected="true"]')?.textContent ?? 'none'`)
  const written = () => js(`document.querySelector('${paper}').textContent`)
  // The name of the page the sheet has open, as a reader sees it: no page, no name.
  const openPage = () => js(`document.querySelector('.sheet .pl-head')?.innerText ?? 'no page'`)
  const notes = async () => (await doc()).notes
  const named = async (name) => (await notes()).find((n) => n.text.startsWith(`# ${name}`))
  // A press a person makes: the button is down for a moment, and nothing may move under it.
  const realPress = async (selector, text) => {
    const before = await rect(selector, text)
    if (!before) return check(`found ${selector} ${text ?? ''}`, false)
    await mouse('mouseMoved', before.x, before.y)
    await mouse('mousePressed', before.x, before.y, 1)
    await wait(100)
    const during = await rect(selector, text)
    check('the words stay where they are while the button is down', !!during && Math.abs(during.x - before.x) < 1, JSON.stringify([before.x, during && during.x]))
    await mouse('mouseReleased', before.x, before.y)
    await wait(600)
  }

  // ---- "[[" on the desk paper ----
  await key('5')
  await wait(500)
  check('the keyboard lands on the paper', await has(paper))
  await chars('Ask Mira about [[')
  check('the pages are offered under the caret', await has('[role="listbox"]'))
  check('both plans are there', (await rows()).includes('Exchange next autumn') && (await rows()).includes('Flat with Jonas'), await rows())
  check('the first one is the one Enter would take', (await chosen()).includes('Exchange') || (await chosen()).includes('Flat'), await chosen())
  // The first picture after a screen opens needs a moment: the one before it is still on the glass.
  await wait(1200)
  await shot('1-list')

  await chars('fl')
  check('what is typed narrows the list', (await rows()).includes('Flat with Jonas') && !(await rows()).includes('Exchange next autumn'), await rows())
  check('and the name that was typed can be made into a page', (await rows()).includes('New page'), await rows())
  await key('ArrowDown')
  check('the arrows walk the list', (await chosen()).includes('New page'), await chosen())
  await key('ArrowUp')
  await key('Enter')
  await wait(300)
  check('Enter writes the name with its brackets', (await js(`document.querySelector('${paper}').innerText`)).includes('Flat with Jonas'))
  check('the list is gone once a page is taken', !(await has('[role="listbox"]')))
  const line = await js(`document.querySelector('${paper} .pl-page')?.dataset.page ?? 'none'`)
  check('the name is drawn as the page it points at', line === 'Flat with Jonas', line)

  // ---- Esc leaves what was typed, and Enter still keeps the note ----
  await chars(' and [[zzz')
  check('a name nobody has opens the one row that makes it', (await rows()).includes('New page'), await rows())
  await key('Escape')
  check('Esc sends the list away', !(await has('[role="listbox"]')))
  check('and leaves what was typed', (await written()).includes('[[zzz'), await written())
  for (let i = 0; i < 5; i++) await key('Backspace')
  await wait(200)
  const before = (await notes()).length
  await key('Enter')
  await wait(500)
  const kept = (await notes()).find((n) => n.text.startsWith('Ask Mira about'))
  check('with no list open Enter keeps the note, as it always did', (await notes()).length === before + 1, `${before} notes`)
  check('and what is stored is plain markdown', kept?.text.includes('[[Flat with Jonas]]'), JSON.stringify(kept?.text))

  // ---- The brackets fold away, and the name is pressed like a link ----
  await press('.card', 'Ask Mira about')
  await wait(700)
  check('the note opens on the sheet', await has('.sheet'))
  const folded = await js(`(() => {
    const mark = document.querySelector('.sheet .pl-page .pl-mark')
    return mark ? getComputedStyle(mark).display : 'no mark'
  })()`)
  check('the brackets are folded away while the caret is elsewhere', folded === 'none', folded)
  await shot('2-sheet')

  // The keyboard alone: walk the caret into the name and open it with Alt+Enter.
  await key('End')
  for (let i = 0; i < 8; i++) await key('ArrowLeft')
  await key('Enter', 'alt')
  await wait(700)
  check('Alt+Enter opens the page the caret stands in', (await openPage()) === 'Flat with Jonas', await openPage())
  check('and the note that named it is written about it', await has('.sheet-about .desk-line', 'Ask Mira about'))
  await shot('3-page')

  await key('Escape')
  await wait(500)
  await press('.card', 'Ask Mira about')
  await wait(700)
  await realPress('.sheet .pl-page', 'Flat with Jonas')
  check('a press of the mouse opens it too', (await openPage()) === 'Flat with Jonas', await openPage())

  // ---- A name with no page behind it is quiet words, and a press makes the page ----
  await key('Escape')
  await wait(500)
  await act({ type: 'note/add', note: { id: 'gone1', createdAt: Date.now(), text: 'Sam asked about [[The cabin weekend]] again' } })
  await press('.card', 'Sam asked about')
  await wait(700)
  const quiet = await js(`document.querySelector('.sheet .pl-page')?.className ?? 'none'`)
  check('a page that is not there yet is drawn as plain muted words', quiet.includes('pl-gone'), quiet)
  await realPress('.sheet .pl-page', 'The cabin weekend')
  check('pressing it makes the page', !!(await named('The cabin weekend')))
  check('and opens it', (await openPage()) === 'The cabin weekend', await openPage())

  // ---- The same list on the large sheet, and Tab takes a page as Enter does ----
  await key('End')
  await key('Enter')
  await chars('see [[ex')
  check('the pages are offered on the sheet as well', await has('[role="listbox"]'))
  await key('Tab')
  await wait(1600)
  const onPage = (await named('The cabin weekend'))?.text
  check('Tab writes the name it stands on', onPage?.includes('see [[Exchange next autumn]]'), JSON.stringify(onPage))

  // ---- Renaming a page carries its links, and one undo takes both back ----
  await key('Escape')
  await wait(500)
  await press('.page-row', 'Flat with Jonas')
  await wait(700)
  await press('.sheet .pl-head')
  await key('End')
  await chars(' 2027')
  await wait(400)
  const half = (await notes()).find((n) => n.text.startsWith('Ask Mira about'))?.text
  check('nothing is written into the other note while the name is being typed', half.includes('[[Flat with Jonas]]'), JSON.stringify(half))
  await key('ArrowDown')
  await wait(1600)
  const carried = (await notes()).find((n) => n.text.startsWith('Ask Mira about'))?.text
  check('the links follow once the caret leaves the name', carried.includes('[[Flat with Jonas 2027]]'), JSON.stringify(carried))
  await key('Escape')
  await wait(600)
  await key('z', 'control')
  await wait(800)
  const back = (await notes()).find((n) => n.text.startsWith('Ask Mira about'))?.text
  const title = (await named('Flat with Jonas'))?.text.split('\n')[0]
  check('one step back brings the old name and the links that said it', back.includes('[[Flat with Jonas]]') && title === '# Flat with Jonas', JSON.stringify([back, title]))

  // ---- The name the links say is the last one the page had, whatever happened in between ----
  const link = async () => (await notes()).find((n) => n.text.startsWith('Ask Mira about'))?.text
  await press('.page-row', 'Flat with Jonas')
  await wait(700)
  await press('.sheet .pl-head')
  await key('End')
  await chars(' A')
  await key('ArrowDown')
  await wait(800)
  await js(`window.pace.undo()`)
  await wait(800)
  await press('.sheet .pl-head')
  await key('End')
  await chars(' B')
  await key('ArrowDown')
  await wait(800)
  check('a rename after an undo still carries the links', (await link()).includes('[[Flat with Jonas B]]'), await link())
  await press('.sheet .pl-head')
  await key('Home', 'shift')
  await key('Backspace')
  await key('ArrowDown')
  await wait(400)
  await js(`(() => { const l = document.querySelector('.sheet .pl-line'); getSelection().collapse(l, 0) })()`)
  await wait(200)
  await chars(await js(`!!document.querySelector('.sheet .pl-line.pl-head')`) ? 'The flat' : '# The flat')
  await key('ArrowDown')
  await wait(800)
  check('and so does a title cleared and written again', (await link()).includes('[[The flat]]'), await link())
  await key('Escape')
  await wait(500)

  // ---- Both themes, and a narrow window ----
  await press('.card', 'Ask Mira about')
  await wait(700)
  await act({ type: 'settings/update', patch: { theme: 'light' } })
  await wait(600)
  await shot('4-light')
  await key('Escape')
  await wait(400)
  win.setContentSize(900, 620)
  await wait(900)
  await press('.rail button', 'Notes')
  await wait(500)
  await press(paper)
  await chars('[[fl')
  check('the list still stands under the caret in a small window', await has('[role="listbox"]'))
  const where = await rect('[role="listbox"]')
  check('and it stays inside the window', !!where && where.left >= 0 && where.left + where.width <= 900 && where.top >= 0, JSON.stringify(where))
  await shot('5-narrow')
}
