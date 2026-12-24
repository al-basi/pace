// A to-do with only a date shows on the home screen: Today, This week, Day and the month's dots.
//   npx electron .claude/skills/verify-pace/drive.cjs .claude/skills/verify-pace/journeys/todo-widgets.cjs --demo
module.exports = async ({ doc, js, key, press, type, wait, check, shot, act, win }) => {
  await press('.rail button', 'Notes')
  await wait(900)
  await js(`document.querySelector('.desk-tasks input').focus()`)
  for (const text of ['Post the letter today', 'Water the plants tomorrow']) {
    await type(text)
    await key('Enter')
    await wait(400)
  }
  await press('.rail button', 'Home')
  await wait(900)
  const row = (words) => `[...document.querySelectorAll('.widget .rows li')].find((e) => e.innerText.includes('${words}'))`
  check('Today has the to-do of today', await js(`!!${row('Post the letter')}`))
  check('and under tomorrow the one of tomorrow', await js(`(() => { const li = [...document.querySelectorAll('.widget .rows li')], at = (w) => li.findIndex((e) => e.innerText.includes(w)); return at('Water the plants') > at('Tomorrow') && at('Tomorrow') >= 0 })()`))
  check('This week has it as well', await js(`[...document.querySelectorAll('.w-cal.week .w-cal-col.today .w-cal-top button')].some((e) => e.title === 'Post the letter')`))
  const lines = await js(`[...document.querySelectorAll('.w-cal.week .tl')].map((e) => Math.round(e.getBoundingClientRect().top))`)
  check('the hours of the days still line up', new Set(lines).size === 1, lines.join())
  check('the headline does not say the day is empty', !/^Nothing/.test(await js(`document.querySelector('header').innerText.split('\\n').find((l) => /left today/.test(l)) ?? 'Nothing'`)))
  await shot('1-home')
  await js(`${row('Post the letter')}.querySelector('input, [role=checkbox], .check').click()`)
  await wait(500)
  check('it can be ticked there', !!(await doc()).todos.find((x) => x.title === 'Post the letter').doneAt)
  await act({ type: 'settings/update', patch: { theme: 'light' } })
  await wait(600)
  await shot('2-light')
  win.setContentSize(1000, 660)
  await wait(900)
  await shot('3-small')
  // The Day widget, in place of the week.
  win.setContentSize(1480, 920)
  const week = (await doc()).widgets.find((w) => w.type === 'calWeek')
  await act({ type: 'widget/remove', id: week.id })
  await act({ type: 'widget/add', widget: { ...week, id: 'day', type: 'calDay' } })
  await wait(1000)
  check('Day has the to-dos of today on top', await js(`[...document.querySelectorAll('.w-cal.day .w-cal-top button')].some((e) => e.innerText.includes('Post the letter'))`))
  await shot('4-day')
  // The To do widget, narrow: a long name is cut before the class and the date beside it.
  const [first] = (await doc()).widgets
  await act({ type: 'widget/remove', id: first.id })
  await act({ type: 'widget/add', widget: { ...first, id: 'list', type: 'todo', w: 3 } })
  await wait(900)
  await js(`document.querySelector('.widget-todo').scrollIntoView({ block: 'center' })`)
  const names = await js(`[...document.querySelectorAll('.widget-todo li')].map((li) => { const b = li.querySelector('.row-title b'), next = li.querySelector('.row-main').nextElementSibling; return [getComputedStyle(b).display, Math.round(b.getBoundingClientRect().right), Math.round(next.getBoundingClientRect().left)] })`)
  check('names stay clear of the dates in To do', names.length > 5 && names.every(([display, right, left]) => display !== 'inline' && right <= left), JSON.stringify(names.slice(0, 3)))
  await shot('5-todo')
}
