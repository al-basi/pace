// Writing on the sheet, the way a student does: a dash becomes a list, "[ ] " becomes a
// box that a screen reader can find and tick, and one Ctrl+Z takes a whole stretch back.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/paper.cjs --demo
module.exports = async (d) => {
  const { js, key, check, wait, win, press, shot, doc, act } = d
  const chars = async (text) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(220)
  }
  const sheet = '.paper-write'
  const words = () => js(`[...document.querySelector('${sheet}').children].map((e) => e.textContent).join('\\n')`)
  const kinds = () => js(`[...document.querySelector('${sheet}').children].map((e) => e.className.replace('pl-line pl-', '')).join(',')`)

  await press('.rail button', 'Notes')
  await wait(500)
  if (!(await js(`!!document.querySelector('${sheet}')`))) return check('the notes page has a sheet to write on', false, 'no .paper-write on the page')

  check('the sheet is a labelled multiline text box', (await js(`(() => { const e = document.querySelector('${sheet}'); return !!e.getAttribute('aria-label') && e.getAttribute('aria-multiline') === 'true' })()`)) === true)
  await js(`document.querySelector('${sheet}').focus()`)
  await wait(150)

  await chars('- milk')
  check('a dash becomes a list while you write', (await kinds()).includes('list') && (await words()).includes('milk'), await kinds())
  // On this paper Enter keeps the line, as the line under it says. Shift+Enter writes on.
  await key('Enter', 'shift')
  await chars('bread')
  check('Enter carries the list on', (await words()).endsWith('milk\nbread') && (await kinds()).endsWith('list,list'), await kinds())
  await key('Enter', 'shift')
  await key('Enter', 'shift')
  await chars('[ ] find the room')
  check('"[ ] " becomes a box to tick', (await kinds()).endsWith('tick'), await kinds())
  check('the box is a control that says it is not ticked', (await js(`(() => { const b = [...document.querySelectorAll('${sheet} .pl-box')].pop(); return b.getAttribute('role') + '|' + b.getAttribute('aria-checked') + '|' + b.getAttribute('aria-label') })()`)) === 'checkbox|false|find the room')

  await key('Enter', 'control')
  check('Ctrl+Enter ticks the line the caret is on', (await js(`[...document.querySelectorAll('${sheet} .pl-box')].pop().getAttribute('aria-checked')`)) === 'true')
  check('and the line is crossed out', (await js(`!!document.querySelector('${sheet} .pl-done')`)) === true)

  const ticked = () => js(`[...document.querySelectorAll('${sheet} .pl-box')].pop().getAttribute('aria-checked')`)
  const before = await words()
  await key('Z', 'control')
  check('one Ctrl+Z takes the tick back', (await ticked()) === 'false')
  await key('Z', 'control')
  const back = await words()
  check('the next takes back a whole stretch of writing, not one letter', !back.includes('find the room'), JSON.stringify(back.slice(-30)))
  await key('Y', 'control')
  await key('Y', 'control')
  check('Ctrl+Y puts it all back', (await words()) === before && (await ticked()) === 'true')
  check('the app behind did not undo as well', (await js(`!!document.querySelector('${sheet}')`)) === true)
  await shot('paper')

  // ---- Markdown, shown the moment it is written ----

  const line = (n) => `document.querySelector('${sheet}').children[${n}]`
  /** How far into the words of its line the caret stands, hidden marks counted with the rest. */
  const caretAt = () =>
    js(`(() => {
      const s = getSelection()
      const box = (s.focusNode.nodeType === 3 ? s.focusNode.parentElement : s.focusNode).closest('.pl-line')
      const r = document.createRange()
      r.setStart(box, 0)
      r.setEnd(s.focusNode, s.focusOffset)
      return r.toString().length
    })()`)
  const style = (sel, prop) => js(`(() => { const e = document.querySelector('${sel}'); return e ? getComputedStyle(e).${prop} : 'no element' })()`)

  await press('.rail button', 'Notes')
  await wait(400)
  await js(`document.querySelector('${sheet}').focus()`)
  await key('A', 'control')
  await key('Delete')
  await wait(150)
  check('rubbing out everything leaves a clean sheet, with no mark left behind', (await kinds()) === 'plain', await kinds())

  await chars('## Trip to Bergen')
  check('"## " becomes a heading while the space is typed', (await kinds()).startsWith('head'), await kinds())
  check('the hashes are not among the words on the screen', (await words()) === 'Trip to Bergen', await words())
  check(
    'a screen reader hears a heading, and how deep it is',
    (await js(`${line(0)}.getAttribute('role') + '/' + ${line(0)}.getAttribute('aria-level')`)) === 'heading/2',
    await js(`${line(0)}.outerHTML`)
  )
  check('it is drawn larger than the words under it', parseFloat(await style(`${sheet} .pl-h2`, 'fontSize')) > parseFloat(await style(sheet, 'fontSize')), await style(`${sheet} .pl-h2`, 'fontSize'))

  await key('Home')
  await key('Backspace')
  check('Backspace at its start makes the line plain again', (await kinds()).startsWith('plain'), await kinds())
  await chars('## ')
  await key('End')

  // Shift+Enter writes on; Enter would save the note.
  await key('Enter', 'shift')
  await chars('Take the **warm** coat')
  check('"**bold**" takes shape once it is closed', (await js(`!!document.querySelector('${sheet} .pl-bold')`)) === true, await js(`${line(1)}.innerHTML`))
  check('the words on the screen still read as they were written', (await words()).endsWith('Take the **warm** coat'), await words())
  const home = await caretAt()
  await key('Home')
  await wait(120)
  check('the marks fold away once the caret leaves the piece', (await style(`${sheet} .pl-bold .pl-mark`, 'display')) === 'none')
  check('and the caret keeps its place in the words', (await caretAt()) === 0 && home === 'Take the **warm** coat'.length, `${home} then ${await caretAt()}`)
  await key('End')
  for (let i = 0; i < 5; i++) await key('ArrowLeft')
  await wait(120)
  check('they come back when it stands in that piece again', (await style(`${sheet} .pl-bold .pl-mark`, 'display')) === 'inline')
  // Five steps left over " coat" and the folded mark: the caret lands against the words, never inside a mark it cannot see.
  check('and the caret stands where the words end, not inside the mark', (await caretAt()) === 'Take the **warm'.length, `${await caretAt()} of ${home}`)
  await key('End')

  await key('Enter', 'shift')
  await chars('1. pack')
  check('"1. " becomes a numbered line', (await kinds()).includes('number'), await kinds())
  await key('Enter', 'shift')
  await chars('book the train')
  await key('Enter', 'shift')
  await chars('sleep')
  check('Enter counts the numbers on', (await js(`[...document.querySelectorAll('${sheet} .pl-number')].map((e) => e.dataset.n).join('')`)) === '1.2.3.')
  await key('Tab')
  check('Tab steps the line in under the one above it', (await js(`!!document.querySelector('${sheet} .pl-number.pl-in1')`)) === true, await kinds())
  check('and it is counted again where it now stands', (await js(`[...document.querySelectorAll('${sheet} .pl-number')].map((e) => e.dataset.n).join('')`)) === '1.2.1.')
  await key('Tab', 'shift')
  check('Shift+Tab steps it back out', (await js(`[...document.querySelectorAll('${sheet} .pl-number')].map((e) => e.dataset.n).join('')`)) === '1.2.3.')

  await key('Enter', 'shift')
  await key('Enter', 'shift')
  await chars('---')
  check('three dashes draw a line across', (await kinds()).includes('rule') && (await style(`${sheet} .pl-rule`, 'position')) === 'relative', await kinds())
  await key('Enter', 'shift')
  await chars('> and the #topic stays a topic')
  check('"> " becomes a quote', (await kinds()).includes('quote'), await kinds())
  check('a word with a hash and no space is left as a topic', (await js(`!!window.CSS?.highlights?.get('pl-topic')?.size`)) === true)
  await shot('markdown')

  // Ctrl+B belongs to the field while the caret is in it, and to the side bar everywhere else.
  const wide = await js(`!!document.querySelector('.side')`)
  await chars(' bold me')
  await js(`(() => { const s = getSelection(); const n = s.focusNode; s.setBaseAndExtent(n, s.focusOffset - 7, n, s.focusOffset) })()`)
  await key('B', 'control')
  check('Ctrl+B puts the marks round the words picked out', (await words()).includes('**bold me**'), await words())
  check('and the side bar did not open or close behind it', (await js(`!!document.querySelector('.side')`)) === wide)

  const written = await words()
  await key('Enter')
  await wait(400)
  const saved = (await doc()).notes.find((n) => n.text.includes('Bergen'))
  check('what is saved is the markdown itself, character for character', !!saved && saved.text.startsWith('## Trip to Bergen\nTake the **warm** coat\n1. pack\n2. book the train\n3. sleep\n---\n> and the #topic stays a topic'), JSON.stringify(saved && saved.text))
  check('and the screen said the same before it was saved', written.includes('Trip to Bergen') && !written.includes('## '), written)
  await wait(300)

  // ---- The same shapes where the note is only read ----

  // A note that starts with a heading is a page and lies in the block of pages, not as a card.
  check('it lies among the pages, by its name alone', (await js(`[...document.querySelectorAll('.page-row b')].map((e) => e.textContent).join('|')`)).includes('Trip to Bergen'))
  const trip = (await doc()).notes.find((n) => n.text.startsWith('## Trip to Bergen'))
  await act({ type: 'note/update', id: trip.id, patch: { text: trip.text.replace('## Trip', 'Trip').replace('1. pack', '## Before\n1. pack') } })
  await wait(400)
  const card = `[...document.querySelectorAll('.card')].find((e) => e.textContent.includes('Bergen'))`
  const read = await js(`${card}.textContent`)
  check('the note lies on the desk with not one mark left to read', !['**', '## ', '> ', '---'].some((m) => read.includes(m)), read)
  check('its first line is the title of the card, in words alone', (await js(`${card}.querySelector('h3').textContent`)) === 'Trip to Bergen')
  check('the numbered lines, the quote and the line across are all drawn there', (await js(`['nl-number', 'nl-quote', 'nl-rule'].filter((c) => ${card}.querySelector('.' + c)).join(',')`)) === 'nl-number,nl-quote,nl-rule', await js(`${card}.querySelector('.card-body').innerHTML`))
  check('the words that were marked bold are bold on the card', (await js(`!!${card}.querySelector('strong')`)) === true)
  check('the title of the pile under it says the words alone', (await js(`[...document.querySelectorAll('.pile')].some((e) => e.textContent.includes('## '))`)) === false)
  await shot('markdown-card')

  // A web address dropped over words that are picked out makes those words the link.
  await js(`document.querySelector('${sheet}').focus()`)
  await wait(150)
  await chars('the plan')
  await js(`(() => { const s = getSelection(); const n = s.focusNode; s.setBaseAndExtent(n, s.focusOffset - 8, n, s.focusOffset) })()`)
  await js(`(() => {
    const held = new DataTransfer()
    held.setData('text/plain', 'https://x.no/plan')
    document.querySelector('${sheet}').dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', dataTransfer: held, bubbles: true, cancelable: true }))
  })()`)
  await wait(200)
  check('a web address put over words that are picked out makes them the link', (await words()) === '[the plan](https://x.no/plan)' && (await js(`!!document.querySelector('${sheet} .pl-link')`)), await words())
  await key('Z', 'control')
  check('and one Ctrl+Z takes the link back off', (await words()) === 'the plan', await words())

}
