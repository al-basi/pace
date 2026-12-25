// Nothing lies on top of something else, and no words are cut off without a sign, on every page,
// in several window sizes and with several kinds of data. The demo week is only one kind: a student
// who has just started has to-dos and no notes, long names, and classes with nothing in them.
const LONG = 'Week 36 and 37: Numerical integration, then non-linear equations and systems'
const SIZES = [[1480, 920], [1180, 700], [940, 600]]

/** Runs in the page. What is wrong with what is drawn right now. */
const look = () => {
  const out = []
  const name = (e) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`
  const words = (e) => (e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 32)
  const style = new Map()
  const css = (e) => style.get(e) ?? style.set(e, getComputedStyle(e)).get(e)
  // Anything that is meant to lie on top: a window, a menu, a message.
  const layer = (e) => {
    for (let x = e; x && x !== document.body; x = x.parentElement) if (css(x).position === 'fixed' || x.matches('[role=dialog], [role=menu], [role=listbox], .toast, .toasts')) return x
    return null
  }
  /** The part of a box that is not scrolled or cut away. */
  const seen = (e, r) => {
    let [l, t, ri, b] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)]
    for (let x = e; x && x !== document.documentElement; x = x.parentElement) {
      const c = css(x)
      if (c.overflowX !== 'visible' || c.overflowY !== 'visible') {
        const o = x.getBoundingClientRect()
        if (c.overflowX !== 'visible') (l = Math.max(l, o.left)), (ri = Math.min(ri, o.right))
        if (c.overflowY !== 'visible') (t = Math.max(t, o.top)), (b = Math.min(b, o.bottom))
      }
      if (c.position === 'fixed') break
    }
    return ri - l > 2 && b - t > 2 ? { l, t, r: ri, b } : null
  }
  const clear = (e) => {
    for (let x = e; x; x = x.parentElement) if (css(x).visibility === 'hidden' || Number(css(x).opacity) < 0.05) return true
    return false
  }
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const done = new Set()
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement
    if (!n.data.trim() || !e || done.has(e) || e.closest('svg, script, style, [aria-hidden=true]')) continue
    done.add(e)
    const range = document.createRange()
    range.selectNodeContents(n)
    if (!e.getClientRects().length || clear(e)) continue
    // Each line of the words, at its start, middle and end.
    for (const line of range.getClientRects()) {
      const v = seen(e, line)
      if (!v) continue
      const y = (v.t + v.b) / 2
      const over = [v.l + 2, (v.l + v.r) / 2, v.r - 2].map((x) => document.elementFromPoint(x, y)).find((p) => p && p !== e && !e.contains(p) && !p.contains(e) && css(p).pointerEvents !== 'none' && !clear(p))
      if (!over) continue
      const [mine, its] = [layer(e), layer(over)]
      if (its && its !== mine) continue
      // Two events at the same hour, one in front of the other, is how a day is drawn.
      if (e.closest('.ev, .tl-ev') && over.closest('.ev, .tl-ev')) continue
      out.push(`"${words(e)}" (${name(e)}) lies under ${name(over)} "${words(over)}"`)
      break
    }
    const c = css(e)
    if (c.display !== 'inline' && c.overflowX !== 'visible' && c.textOverflow !== 'ellipsis' && !['auto', 'scroll'].includes(c.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 4) out.push(`"${words(e)}" (${name(e)}) is cut off without a sign`)
  }
  // Buttons and fields that stick out of the window can not be reached.
  for (const e of document.querySelectorAll('button, input, textarea, a[href]')) {
    const r = e.getBoundingClientRect()
    if (!r.width || clear(e)) continue
    let scrolls = false
    for (let x = e.parentElement; x && !scrolls; x = x.parentElement) scrolls = ['auto', 'scroll', 'hidden', 'clip'].includes(css(x).overflowX) && x !== document.body && x !== document.documentElement
    if (!scrolls && (r.right > innerWidth + 1 || r.left < -1)) out.push(`${name(e)} "${words(e)}" is outside the window`)
  }
  return [...new Set(out)]
}

module.exports = async ({ win, js, doc, act, wait, key, press, rect, check, shot }) => {
  const seenIt = new Map()
  let n = 0
  const say = async (where) => {
    for (const x of await js(`(${look})()`)) {
      if (seenIt.has(x)) continue
      seenIt.set(x, where)
      if (seenIt.size <= 40) await shot(`${String(++n).padStart(2, '0')}-${where.replace(/[^a-z0-9]+/gi, '-')}`)
      console.log(`      ${where}: ${x}`)
    }
  }
  const tour = async (kind) => {
    for (const [w, h] of SIZES) {
      win.setContentSize(w, h)
      const at = (page) => `${kind} ${w}x${h} ${page}`
      for (const screen of ['dashboard', 'classes', 'notes', 'canvas']) {
        await act({ type: 'ui/update', patch: { screen } })
        await wait(450)
        await say(at(screen))
      }
      for (const view of ['day', 'week', 'month', 'agenda']) {
        await act({ type: 'ui/update', patch: { screen: 'calendar', view } })
        await wait(450)
        await say(at(view))
      }
      await act({ type: 'ui/update', patch: { screen: 'classes' } })
      await wait(300)
      const classes = await js(`[...document.querySelectorAll('.class')].map((e) => e.dataset.item)`)
      for (const id of [classes[0], classes.at(-1)].filter((x, i, a) => x && a.indexOf(x) === i)) {
        await js(`document.querySelector('.class[data-item="${id}"] .class-head').scrollIntoView({ inline: 'center' })`)
        await wait(150)
        await press(`.class[data-item="${id}"] .class-head`)
        await wait(450)
        await say(at(`class page`))
        await key('Escape')
        await wait(250)
      }
    }
  }
  const kinds = []
  const add = async (id, name, code, color, more = {}) => act({ type: 'subject/add', subject: { id, code, name, color, deadlines: [], rule: { calendarIds: [], match: [code], lectureWords: [], excludeWords: [], countUnlabeled: false }, ...more } })
  const day = (i) => new Date(Date.now() + i * 864e5).toISOString().slice(0, 10)
  const demo = (await doc()).subjects.length > 0
  // The first start has a window of its own on top.
  await key('Escape')
  await wait(300)
  if (demo) {
    kinds.push('demo')
    await tour('demo')
  } else {
    kinds.push('empty')
    await tour('empty')
    await add('m', 'Maths 4D', 'MATH4', '#5CE1D6')
    await add('l', 'Introduction to the philosophy of science and academic writing for engineers', 'PHIL1000X', '#F2B33D', { examAt: Date.now() + 40 * 864e5 })
    for (let i = 0; i < 14; i++) await act({ type: 'todo/add', todo: { id: `t${i}`, title: i % 3 ? `Week ${i + 30}: Laplace ${i}` : LONG, createdAt: Date.now() + i, dueOn: day(i), subjectId: i % 4 === 3 ? 'l' : 'm' } })
    await act({ type: 'todo/add', todo: { id: 'other', title: 'Read', createdAt: Date.now(), dueOn: day(0), subjectId: 'l' } })
    kinds.push('to-dos and no notes')
    await tour('to-dos and no notes')
  }
  check(`nothing covered or cut off (${kinds.join(', ')})`, seenIt.size === 0, `${seenIt.size} found`)
  if (!demo) {
    // A to-do carries the colour of its class wherever it is drawn.
    win.setContentSize(1480, 920)
    const edge = (selector) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return e && getComputedStyle(e).boxShadow.match(/(?:color|oklch|oklab|rgba?)\\([^)]*\\)/)?.[0] })()`)
    for (const view of ['week', 'month']) {
      await act({ type: 'ui/update', patch: { screen: 'calendar', view } })
      await wait(500)
      const [a, b] = [await edge('[data-key="t:t0"]'), await edge('[data-key="t:other"]')]
      check(`${view}: to-dos of two classes have two colours`, !!a && !!b && a !== b, `${a} ${b}`)
    }
    await shot('colours')
  }
}
module.exports.look = look
