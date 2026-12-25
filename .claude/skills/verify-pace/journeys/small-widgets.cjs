// Every widget as small as it goes, in three window sizes: no words on top of words, and each says
// the same as the page it is about. Run with --now=2026-10-14T13:00, without --demo.
const { setup, at, day } = require('../data/one-of-each.cjs')
const { look } = require('./fits.cjs')
const SMALL = [['agenda', 2, 2], ['deadlines', 2, 2], ['todo', 2, 2], ['weekReview', 2, 2], ['examStatus', 2, 1], ['countdown', 2, 1], ['nextLecture', 2, 1], ['backlog', 2, 1], ['lectureProgress', 2, 1], ['progress', 2, 1, { source: 'subject:c' }], ['studyLoad', 2, 1], ['streak', 2, 1], ['calWeek', 3, 2], ['calDay', 2, 2], ['calMonth', 2, 2], ['freeTime', 2, 2]]

module.exports = async (d) => {
  const { win, act, js, wait, check, shot, doc } = d
  await setup(d, { widgets: SMALL, settings: { hour12: true } })
  await act({ type: 'ui/update', patch: { screen: 'dashboard' } })
  // The messages about what was just added go away by themselves.
  await wait(6500)
  for (const [w, h] of [[1480, 920], [1100, 700], [940, 600]]) {
    win.setContentSize(w, h)
    await wait(500)
    const found = await js(`(${look})()`)
    check(`${w}x${h}: no words on top of words`, !found.length, found.slice(0, 8).join(' ; '))
    await shot(`small-${w}`)
  }
  win.setContentSize(1480, 920)
  await wait(300)
  const text = (sel) => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.innerText.replace(/\\n+/g, ' | ')).join(' ; ')`)
  const progress = await text('.widget-progress')
  check('the progress of a class goes by its alias', /Calc/.test(progress) && !/MATH2100/.test(progress), progress)
  const handIns = await text('.widget-deadlines')
  check('what is to be handed in counts the overdue one', /4 open/.test(handIns), handIns.slice(0, 80))

  for (const w of (await doc()).widgets) await act({ type: 'widget/remove', id: w.id })
  for (const [type, w, h] of [['agenda', 3, 6], ['calDay', 3, 6], ['calWeek', 6, 4]]) await act({ type: 'widget/add', widget: { id: `b-${type}`, type, w, h, config: {} } })
  await wait(700)
  const rows = await js(`[...document.querySelectorAll('.widget-agenda li')].map((e) => e.className + '|' + e.innerText.replace(/\\n+/g, '|'))`)
  const tomorrow = rows.slice(rows.findIndex((r) => /rows-head.*Tomorrow/.test(r)))
  check('a night shift says tomorrow when it ends', tomorrow.some((r) => /–6(:00)? ?am\|Night shift/i.test(r)), tomorrow.join(' ; '))
  const line = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e && getComputedStyle(e).textDecorationLine })()`)
  check('what is done has a line through it', (await line('.w-cal.day .tl-ev.done')) === 'line-through' && (await line('.w-cal.day .w-cal-top .done')) !== 'none')
  await shot('big')
  await act({ type: 'ui/update', patch: { screen: 'notes' } })
  await wait(500)
  const head = await text('h1')
  check('the notes page calls an overdue hand-in overdue', /Hand-in late is overdue/.test(head), head)

  // A trip over four days stays in sight although one of the days is full.
  for (let i = 0; i < 6; i++) await act({ type: 'todo/add', todo: { id: `f${i}`, title: `Full ${i}`, createdAt: at(0), dueOn: day(0) } })
  await act({ type: 'ui/update', patch: { screen: 'calendar', view: 'month' } })
  await wait(600)
  const month = await text('main')
  check('a trip shows on its days although one of them is full', /Cabin trip/.test(month))
  await shot('month')
}
