// A calm place to write. Lists, boxes to tick, #topics and web addresses look
// finished while you type, and the text behind them stays plain all the way
// through: the rules live in `src/core/paper.ts` and are shared with the cards.
//
// The lines on the screen are drawn by hand, not by React, because a field that
// is rebuilt under the caret loses the caret, the input method and the undo.

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  TOPIC,
  URL,
  WORD,
  enter,
  fold,
  noHistory,
  plainLine,
  readLine,
  readText,
  remember,
  replace,
  setDone,
  shape,
  sliceText,
  step,
  titleAt,
  toggle as toggleMark,
  unmark,
  writeLine,
  writeText,
  type Doing,
  type Edit,
  type History,
  type Line,
  type Span,
  type Spot
} from '../../../core/paper'
import { t } from '../i18n'
import { api } from '../store'
import { cx } from '../ui'

export interface PaperHandle {
  focus(at?: 'start' | 'end'): void
  toggle(kind: 'tick' | 'list'): void
}

interface PaperProps {
  /** Plain text, the format of `src/core/notes.ts`. */
  text: string
  /** For screen readers. */
  label: string
  placeholder?: string
  autoFocus?: boolean
  /** The first line is drawn as a title when more follows. */
  titled?: boolean
  /** Words to light up. */
  lit?: string[]
  onChange(text: string): void
  /** Set: Enter saves and Shift+Enter makes a line. Not set: Enter makes a line. */
  onSubmit?(): void
  onLeave?(): void
  onTopic?(topic: string): void
}

interface Host {
  change(text: string): void
  /** True when Enter was taken for saving. */
  submit(): boolean
  /** True when the page wanted Esc. */
  leave(): boolean
  topic(name: string): void
  titled(): boolean
}

const spotAt = (line: number, at: number): Spot => ({ line, at })
const boxOf = (node: EventTarget | null): HTMLElement | null => (node instanceof Element ? node.closest('.pl-box') : null)
const swap = (lines: Line[], at: number, line: Line): Line[] => {
  const out = lines.slice()
  out[at] = line
  return out
}

// One registry for every sheet on the screen: the browser keeps highlights by name, not by field.
const live = new Set<Sheet>()
const KINDS = ['topic', 'link', 'hit'] as const
type Kind = (typeof KINDS)[number]

function paint(): void {
  if (!window.CSS?.highlights) return
  for (const kind of KINDS) CSS.highlights.set(`pl-${kind}`, new Highlight(...[...live].flatMap((sheet) => sheet.spans.flatMap((line) => line[kind]))))
}

class Sheet {
  lines: Line[] = [plainLine()]
  /** What to light up, one entry per line, kept until that line's words change. */
  spans: Record<Kind, Range[]>[] = []
  private history: History = noHistory()
  private lit = new Set<string>()
  /** The text as the outside last saw it. */
  private clean = ''
  private scroller: HTMLElement | null | undefined
  private soon = 0
  private off: (() => void)[] = []

  constructor(
    private root: HTMLElement,
    private host: Host
  ) {
    const on = <K extends keyof HTMLElementEventMap>(type: K, run: (e: HTMLElementEventMap[K]) => void) => {
      root.addEventListener(type, run as EventListener)
      this.off.push(() => root.removeEventListener(type, run as EventListener))
    }
    on('beforeinput', (e) => this.before(e))
    on('keydown', (e) => this.keys(e))
    on('compositionend', () => this.readBack())
    on('input', (e) => {
      if (!(e as InputEvent).isComposing) this.readBack()
    })
    // An input method that is left half way finishes when the field does.
    on('blur', () => this.readBack())
    on('mousedown', (e) => {
      if (boxOf(e.target)) e.preventDefault()
    })
    on('mousemove', (e) => {
      root.style.cursor = boxOf(e.target) || this.wordAt(e.clientX, e.clientY) ? 'pointer' : ''
    })
    on('click', (e) => this.pressed(e))
    for (const type of ['copy', 'cut'] as const)
      on(type, (e) => {
        const where = this.selection()
        if (!where || !e.clipboardData) return
        e.preventDefault()
        e.clipboardData.setData('text/plain', sliceText(this.lines, where))
        if (type !== 'cut') return
        this.keep('paste', where.from)
        // A cut takes away exactly what it copied, the line's mark included.
        const whole = !where.from.at && (where.to.line > where.from.line || where.to.at >= this.lines[where.from.line].text.length)
        const gone = replace(this.lines, where, [''])
        this.apply(whole ? unmark(gone.lines, gone.caret) : gone)
      })
    live.add(this)
  }

  stop(): void {
    cancelAnimationFrame(this.soon)
    for (const drop of this.off) drop()
    live.delete(this)
    paint()
  }

  // ---- Where a place on the screen is in the text, and back ----

  private spot(node: Node, offset: number): Spot {
    if (node === this.root) {
      const line = Math.max(0, Math.min(offset, this.lines.length - 1))
      return spotAt(line, offset > line ? this.lines[line].text.length : 0)
    }
    let el: Node | null = node
    while (el && el.parentNode !== this.root) el = el.parentNode
    const line = el ? [...this.root.children].indexOf(el as Element) : -1
    if (line < 0) return spotAt(0, 0)
    // A text node gives the place straight. A line break or a box is the start or the end of the line.
    const at = node.nodeType === Node.TEXT_NODE ? offset : offset ? this.lines[line].text.length : 0
    return spotAt(line, Math.min(at, this.lines[line].text.length))
  }

  private selection(): Span | null {
    const sel = getSelection()
    if (!sel?.rangeCount) return null
    const range = sel.getRangeAt(0)
    if (!this.root.contains(range.startContainer) || !this.root.contains(range.endContainer)) return null
    return { from: this.spot(range.startContainer, range.startOffset), to: this.spot(range.endContainer, range.endOffset) }
  }

  private place({ line, at }: Spot): [Node, number] {
    const el = this.root.children[line]
    const first = el?.firstChild
    return first?.nodeType === Node.TEXT_NODE ? [first, Math.min(at, (first as Text).length)] : [el ?? this.root, 0]
  }

  private point(from: Spot, to = from): void {
    getSelection()?.setBaseAndExtent(...this.place(from), ...this.place(to))
    this.reveal(to)
  }

  /** Brings the caret back into view on the next frame, so a key press never waits for a layout. */
  private reveal({ line }: Spot): void {
    cancelAnimationFrame(this.soon)
    this.soon = requestAnimationFrame(() => {
      const el = this.root.children[line]
      if (!el) return
      if (this.scroller === undefined) {
        let box = this.root.parentElement
        while (box && box.scrollHeight <= box.clientHeight + 1) box = box.parentElement
        this.scroller = box
      }
      const box = this.scroller
      if (!box) return
      const seen = box.getBoundingClientRect()
      const here = el.getBoundingClientRect()
      if (here.bottom > seen.bottom - 8) box.scrollTop += here.bottom - seen.bottom + 24
      else if (here.top < seen.top) box.scrollTop -= seen.top - here.top + 16
    })
  }

  // ---- Drawing ----

  private draw(caret?: Spot, end?: Spot): void {
    const kids = this.root.children
    while (kids.length > this.lines.length) this.root.lastElementChild!.remove()
    const top = this.host.titled() ? titleAt(this.lines.map(writeLine)) : -1
    this.lines.forEach((line, i) => {
      let el = kids[i] as HTMLElement | undefined
      if (!el) {
        el = document.createElement('div')
        el.dir = 'auto'
        this.root.append(el)
      }
      const cls = cx('pl-line', `pl-${line.kind}`, line.done && 'pl-done', i === top && 'pl-title')
      if (el.className !== cls) el.className = cls
      const first = el.firstChild
      let wrote = !first
      if (line.text) {
        if (first?.nodeType === Node.TEXT_NODE) {
          if ((first as Text).data !== line.text) {
            ;(first as Text).data = line.text
            wrote = true
          }
        } else {
          this.fill(el, document.createTextNode(line.text))
          wrote = true
        }
      } else if (!(first instanceof HTMLBRElement)) {
        this.fill(el, document.createElement('br'))
        wrote = true
      }
      this.boxOn(el, line, i)
      // Only a line whose words moved is read again: with 300 lines that is the whole cost of a key press.
      if (wrote || !this.spans[i]) this.spans[i] = this.scan(el)
    })
    this.spans.length = this.lines.length
    this.root.toggleAttribute('data-blank', this.lines.length === 1 && this.lines[0].kind === 'plain' && !this.lines[0].text)
    if (caret) this.point(caret, end ?? caret)
    paint()
  }

  /** Puts the words in, leaving the box where it is. */
  private fill(el: HTMLElement, node: Node): void {
    if (el.firstChild) el.replaceChild(node, el.firstChild)
    else el.append(node)
  }

  /** The box is a real control, after the words so that no caret can stand before it. */
  private boxOn(el: HTMLElement, line: Line, i: number): void {
    const last = el.lastElementChild
    const had = last instanceof HTMLButtonElement ? last : null
    if (line.kind !== 'tick') return had?.remove()
    const box = had ?? document.createElement('button')
    if (!had) {
      box.type = 'button'
      box.className = 'pl-box'
      box.contentEditable = 'false'
      box.tabIndex = -1
      box.setAttribute('role', 'checkbox')
      box.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>'
      el.append(box)
    }
    const says = line.text.trim() || t('Empty line')
    if (box.getAttribute('aria-checked') !== String(line.done)) box.setAttribute('aria-checked', String(line.done))
    if (box.getAttribute('aria-label') !== says) {
      box.setAttribute('aria-label', says)
      box.title = says
    }
    if (box.dataset.line !== String(i)) box.dataset.line = String(i)
  }

  private highlight(): void {
    this.spans = [...this.root.children].map((el) => this.scan(el))
    paint()
  }

  /** The topics, web addresses and searched-for words in one line. */
  private scan(el: Element): Record<Kind, Range[]> {
    const out: Record<Kind, Range[]> = { topic: [], link: [], hit: [] }
    const node = el.firstChild
    if (!window.CSS?.highlights || node?.nodeType !== Node.TEXT_NODE) return out
    const text = (node as Text).data
    const add = (kind: Kind, from: number, len: number) => {
      const range = document.createRange()
      range.setStart(node, from)
      range.setEnd(node, from + len)
      out[kind].push(range)
    }
    for (const m of text.matchAll(URL)) add('link', m.index, m[0].length)
    for (const m of text.matchAll(TOPIC)) add('topic', m.index + m[1].length, m[2].length + 1)
    if (this.lit.size) for (const m of text.matchAll(WORD)) if (this.lit.has(fold(m[0]))) add('hit', m.index, m[0].length)
    return out
  }

  /** The web address or topic under the pointer, if the pointer is inside one rather than at its edge. */
  private wordAt(x: number, y: number): { url?: string; topic?: string } | null {
    const where = document.caretPositionFromPoint?.(x, y)
    const node = where?.offsetNode
    if (!node || node.nodeType !== Node.TEXT_NODE || !this.root.contains(node)) return null
    const text = (node as Text).data
    const inside = (from: number, len: number) => where.offset > from && where.offset < from + len
    for (const m of text.matchAll(URL)) if (inside(m.index, m[0].length)) return { url: m[0].replace(/[.,;:!?)\]]+$/, '') }
    for (const m of text.matchAll(TOPIC)) if (inside(m.index + m[1].length, m[2].length + 1)) return { topic: m[2] }
    return null
  }

  private pressed(e: MouseEvent): void {
    const box = boxOf(e.target)
    if (box) {
      e.preventDefault()
      return this.tick(Number(box.dataset.line))
    }
    // Picking out words with a double click, or dragging over them, is not a press.
    if (e.detail > 1 || !getSelection()?.isCollapsed) return
    const word = this.wordAt(e.clientX, e.clientY)
    if (word?.url) api.openExternal(word.url)
    else if (word?.topic) this.host.topic(word.topic)
  }

  // ---- Changing the text ----

  private apply(edit: Edit): void {
    this.lines = edit.lines
    this.draw(edit.caret, edit.end)
    this.tell()
  }

  private tell(): void {
    const text = writeText(this.lines)
    if (text === this.clean) return
    this.clean = text
    this.host.change(text)
  }

  private keep(doing: Doing, caret: Spot): void {
    this.history = remember(this.history, { lines: this.lines, caret }, doing, performance.now())
  }

  private back(ahead: boolean): void {
    const taken = step(this.history, { lines: this.lines, caret: this.selection()?.from ?? spotAt(0, 0) }, ahead)
    if (!taken) return
    this.history = taken.history
    this.apply({ lines: taken.step.lines, caret: taken.step.caret })
  }

  private tick(i: number): void {
    const line = this.lines[i]
    if (!line || line.kind !== 'tick') return
    this.keep('tick', this.selection()?.from ?? spotAt(i, 0))
    this.lines = swap(this.lines, i, setDone(line, !line.done))
    // No caret: a box ticked with the mouse leaves the writing where it was.
    this.draw()
    this.tell()
  }

  private before(e: InputEvent): void {
    if (e.isComposing || e.inputType === 'insertCompositionText') return
    e.preventDefault()
    const range = e.getTargetRanges()[0]
    const target = range ? { from: this.spot(range.startContainer, range.startOffset), to: this.spot(range.endContainer, range.endOffset) } : null
    const now = this.selection() ?? target
    if (!now) return
    const where = target ?? now
    const type = e.inputType
    if (type === 'historyUndo') return this.back(false)
    if (type === 'historyRedo') return this.back(true)
    const line = this.lines[now.from.line]
    const flat = now.from.line === now.to.line && now.from.at === now.to.at

    if (type === 'insertParagraph' || type === 'insertLineBreak') {
      this.keep('line', now.from)
      return this.apply(enter(this.lines, now))
    }
    if (type.startsWith('delete')) {
      // Backspace before the words takes the mark off instead of pulling the line up.
      const strip = flat && /Backward$/.test(type) && now.from.at === 0 && line.kind !== 'plain'
      this.keep(strip ? 'mark' : type === 'deleteByDrag' ? 'drag' : flat ? 'delete' : 'paste', now.from)
      return this.apply(strip ? unmark(this.lines, now.from) : replace(this.lines, where, ['']))
    }
    const data = e.data ?? e.dataTransfer?.getData('text/plain')
    if (data == null) return
    this.keep(type === 'insertText' ? 'type' : type === 'insertFromDrop' ? 'drag' : 'paste', now.from)
    const edit = replace(this.lines, where, data.replace(/\r\n?/g, '\n').split('\n'))
    this.apply(shape(edit.lines, edit.caret))
  }

  private keys(e: KeyboardEvent): void {
    const box = boxOf(e.target)
    if (box) {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      return this.tick(Number(box.dataset.line))
    }
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    // Undo belongs to the field while the caret is in it, never to the app behind it.
    if (mod && (k === 'z' || k === 'y')) {
      e.preventDefault()
      e.stopPropagation()
      return this.back(k === 'y' || e.shiftKey)
    }
    if (mod && e.key === 'Enter') {
      const where = this.selection()
      if (!where || this.lines[where.to.line]?.kind !== 'tick') return
      e.preventDefault()
      e.stopPropagation()
      return this.tick(where.to.line)
    }
    if (e.key === 'Enter' && !e.shiftKey && !mod && !e.isComposing && this.host.submit()) return e.preventDefault()
    // Esc is the page's unless it asked for it here.
    if (e.key === 'Escape' && this.host.leave()) return e.stopPropagation()
    // Nothing here is bold or italic.
    if (mod && (k === 'b' || k === 'i' || k === 'u')) e.preventDefault()
  }

  /** What an input method wrote straight into the page. */
  private readBack(): void {
    const kids = [...this.root.children]
    let moved = kids.length !== this.lines.length
    const next = kids.map((el, i) => {
      const text = el.textContent ?? ''
      const was = this.lines[i]
      if (!was) {
        moved = true
        return readLine(text)
      }
      if (was.text === text) return was
      moved = true
      return { ...was, text }
    })
    if (!moved) return
    this.lines = next.length ? next : [plainLine()]
    const where = this.selection()
    this.apply(where ? shape(this.lines, where.to) : { lines: this.lines, caret: spotAt(0, 0) })
  }

  // ---- What the page outside asks for ----

  load(text: string): void {
    this.lines = readText(text)
    this.clean = text
    this.history = noHistory()
    this.draw()
  }

  /** The text changed somewhere else. The caret keeps the place it can. */
  accept(text: string): void {
    if (text === this.clean) return
    const where = document.activeElement === this.root ? this.selection() : null
    this.load(text)
    if (!where) return
    const line = Math.min(where.to.line, this.lines.length - 1)
    this.point(spotAt(line, Math.min(where.to.at, this.lines[line].text.length)))
  }

  setLit(words: string[] | undefined): void {
    this.lit = new Set((words ?? []).map(fold).filter(Boolean))
    this.highlight()
  }

  redraw(): void {
    this.draw()
  }

  focus(at: 'start' | 'end' = 'end'): void {
    this.root.focus({ preventScroll: true })
    const line = at === 'start' ? 0 : this.lines.length - 1
    this.point(spotAt(line, at === 'start' ? 0 : this.lines[line].text.length))
  }

  toggle(kind: 'tick' | 'list'): void {
    const last = spotAt(this.lines.length - 1, this.lines[this.lines.length - 1].text.length)
    const where = this.selection() ?? { from: last, to: last }
    this.keep('mark', where.from)
    this.root.focus({ preventScroll: true })
    this.apply(toggleMark(this.lines, where, kind, this.host.titled()))
  }
}

export const Paper = forwardRef<PaperHandle, PaperProps>(function Paper(props, ref) {
  const root = useRef<HTMLDivElement>(null)
  const sheet = useRef<Sheet | null>(null)
  // The sheet is built once and never torn down, so it reads the props of the moment through here.
  const now = useRef(props)
  now.current = props
  const { text, lit, titled, label, placeholder } = props

  useEffect(() => {
    const made = new Sheet(root.current!, {
      change: (next) => now.current.onChange(next),
      submit: () => {
        if (!now.current.onSubmit) return false
        now.current.onSubmit()
        return true
      },
      leave: () => {
        if (!now.current.onLeave) return false
        now.current.onLeave()
        return true
      },
      topic: (name) => now.current.onTopic?.(name),
      titled: () => !!now.current.titled
    })
    sheet.current = made
    made.load(now.current.text)
    made.setLit(now.current.lit)
    if (now.current.autoFocus) made.focus('end')
    return () => made.stop()
  }, [])

  useEffect(() => sheet.current?.accept(text), [text])
  useEffect(() => sheet.current?.setLit(lit), [lit])
  useEffect(() => sheet.current?.redraw(), [titled])
  useImperativeHandle(ref, () => ({ focus: (at) => sheet.current?.focus(at), toggle: (kind) => sheet.current?.toggle(kind) }), [])

  return (
    <div
      ref={root}
      className={cx('paper-write', titled && 'titled')}
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      data-placeholder={placeholder ?? ''}
      contentEditable
      suppressContentEditableWarning
    />
  )
})
