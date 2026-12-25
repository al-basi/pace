// A calm place to write. Lists, boxes to tick, #topics, web addresses and the names of
// other pages look finished while you type, and the text behind them stays plain all the
// way through: the rules live in `src/core/paper.ts` and are shared with the cards.
//
// The lines on the screen are drawn by hand, not by React, because a field that
// is rebuilt under the caret loses the caret, the input method and the undo.

import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  TOPIC,
  URL,
  WORD,
  depthOf,
  enter,
  fold,
  indent,
  levelOf,
  MARKED,
  naming,
  noHistory,
  numbers,
  pageLinks,
  pieces,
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
  withMarks,
  wrap,
  writeLine,
  writeText,
  type Doing,
  type Edit,
  type History,
  type Line,
  type Piece,
  type Shape,
  type Span,
  type Spot
} from '../../../core/paper'
import { linkTo, nameKey, pageByName, pageName, pagesOf, type Page } from '../../../core/pages'
import { newId } from '../../../core/util'
import { useUi } from '../app-context'
import { t } from '../i18n'
import { api, useStore } from '../store'
import { cx } from '../ui'

export interface PaperHandle {
  focus(at?: 'start' | 'end', still?: boolean): void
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
  /** The line that was being written is finished: the caret has left it, or the paper has. */
  onSettle?(text: string): void
}

/** A page offered after "[[". The last one makes a page of the name that was typed. */
interface Row {
  name: string
  make?: boolean
}

/** The list of pages while it is open, and where on the screen it stands. */
interface PageList {
  rows: Row[]
  at: number
  x: number
  y: number
  /** Above the caret, where there is no room under it. */
  up: boolean
}

interface Host {
  change(text: string): void
  /** True when Enter was taken for saving. */
  submit(): boolean
  /** True when the page wanted Esc. */
  leave(): boolean
  topic(name: string): void
  titled(): boolean
  settle(text: string): void
  /** Is there a page of this name? */
  has(name: string): boolean
  /** The names worth offering after "[[", newest page first. */
  names(): string[]
  /** Opens the page of this name, making it first when there is none. `only` makes it and stays. */
  page(name: string, only?: boolean): void
  show(list: PageList | null): void
}

const spotAt = (line: number, at: number): Spot => ({ line, at })
const boxOf = (node: EventTarget | null): HTMLElement | null => (node instanceof Element ? node.closest('.pl-box') : null)
const swap = (lines: Line[], at: number, line: Line): Line[] => {
  const out = lines.slice()
  out[at] = line
  return out
}

/** The element each shape inside a line is drawn with. */
const TAGS: Record<Shape, string> = { bold: 'strong', italic: 'em', strike: 's', code: 'code', link: 'span', page: 'span' }
/** How many pages "[[" offers before the one that makes a new page. */
const OFFERED = 5
/** Room the list needs under the caret before it stands above it instead. */
const LIST_ROOM = 200
const LIST_WIDE = 260
const ONE_URL = /^https?:\/\/[^\s<>"]+$/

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
  /** Where the caret stands, so the piece it is in shows its marks. */
  private open: Spot | null = null
  /** The words and the shown marks each line was last drawn with. */
  private drawn = new WeakMap<Element, string>()
  /** True while an input method is still writing a word. Nothing is drawn under it. */
  private writing = false
  /** The mouse button is down on the sheet. */
  private held = false
  /** The line the last change was written on, until the caret leaves it. */
  private wrote: number | null = null
  /** The pages offered after "[[", while they are offered. */
  private list: PageList | null = null
  /** Where a list was sent away with Esc, so it stays away while that name is written. */
  private shut: Spot | null = null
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
    on('compositionstart', () => {
      this.writing = true
    })
    on('compositionend', () => {
      this.writing = false
      this.readBack()
    })
    on('input', (e) => {
      if (!(e as InputEvent).isComposing) this.readBack()
    })
    // An input method that is left half way finishes when the field does.
    on('blur', () => {
      this.readBack()
      this.close()
      this.finished()
      if (!this.open) return
      this.open = null
      this.draw()
    })
    on('mousedown', (e) => {
      if (boxOf(e.target)) e.preventDefault()
      this.held = true
    })
    // The click comes right after the button is let go of, and it is asked for what was pressed.
    // Marks that unfolded before it would have moved another word, or nothing, under the pointer.
    const letGo = () => {
      if (!this.held) return
      setTimeout(() => {
        this.held = false
        this.caretMoved()
      })
    }
    for (const type of ['mouseup', 'dragend', 'blur'] as const) {
      window.addEventListener(type, letGo)
      this.off.push(() => window.removeEventListener(type, letGo))
    }
    on('mousemove', (e) => {
      root.style.cursor = boxOf(e.target) || this.wordAt(e.clientX, e.clientY) ? 'pointer' : ''
    })
    on('click', (e) => this.pressed(e))
    // The marks of the piece the caret stands in are shown, and hidden again when it leaves.
    const moved = () => this.caretMoved()
    document.addEventListener('selectionchange', moved)
    this.off.push(() => document.removeEventListener('selectionchange', moved))
    for (const type of ['copy', 'cut'] as const)
      on(type, (e) => {
        const picked = this.selection()
        // With nothing picked out there is nothing to take: what the student copied before stays.
        if (!picked || !e.clipboardData || (picked.from.line === picked.to.line && picked.from.at === picked.to.at)) return
        const where = withMarks(this.lines, picked, type === 'cut')
        e.preventDefault()
        e.clipboardData.setData('text/plain', sliceText(this.lines, where))
        if (type !== 'cut') return
        this.keep('paste', where.from)
        // A cut takes away exactly what it copied, the line's mark included. Only when the last line
        // goes whole: a line left half standing keeps the mark it was written with.
        const whole = !where.from.at && where.to.at >= this.lines[where.to.line].text.length
        const gone = replace(this.lines, where, [''])
        const left = whole ? unmark(gone.lines, gone.caret, true) : gone
        this.apply(shape(left.lines, left.caret))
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
    // How many characters of the line stand before this place, hidden marks counted with the rest.
    const run = document.createRange()
    run.setStart(el as Element, 0)
    run.setEnd(node, offset)
    return spotAt(line, Math.min(run.toString().length, this.lines[line].text.length))
  }

  /** Every piece of text in one line, in writing order, with where it begins. */
  private runs(el: Element): { node: Text; from: number; mark: boolean; hidden: boolean }[] {
    const out: { node: Text; from: number; mark: boolean; hidden: boolean }[] = []
    let at = 0
    const walk = (parent: Node, mark: boolean, hidden: boolean): void => {
      for (const kid of parent.childNodes) {
        if (kid.nodeType === Node.TEXT_NODE) {
          out.push({ node: kid as Text, from: at, mark, hidden })
          at += (kid as Text).length
        } else if (kid instanceof HTMLElement && !(kid instanceof HTMLButtonElement)) {
          const own = kid.classList.contains('pl-mark')
          walk(kid, mark || own, hidden || (own && !kid.classList.contains('pl-seen')))
        }
      }
    }
    walk(el, false, false)
    return out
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
    if (!el) return [this.root, 0]
    // The first piece of text the place falls in that a reader can see: never a mark that is folded away.
    // A place inside a folded mark stands against the words beside it, on the side the place is on,
    // so the end of a line that ends with a link is the end of that line and not the start of it.
    let near: [Node, number] | null = null
    for (const run of this.runs(el)) {
      if (run.hidden) continue
      if (run.from <= at && at <= run.from + run.node.length) return [run.node, at - run.from]
      if (run.from <= at) near = [run.node, run.node.length]
      else near ??= [run.node, 0]
    }
    return near ?? [el, 0]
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
    if (caret) this.open = end ?? caret
    const top = this.host.titled() ? titleAt(this.lines.map(writeLine)) : -1
    const count = numbers(this.lines)
    this.lines.forEach((line, i) => {
      let el = kids[i] as HTMLElement | undefined
      if (!el) {
        el = document.createElement('div')
        el.dir = 'auto'
        this.root.append(el)
      }
      const deep = Math.min(4, depthOf(line))
      // A heading of its own size is already the largest words on the page, so it is never also the title.
      const cls = cx(
        'pl-line',
        `pl-${line.kind}`,
        line.done && 'pl-done',
        line.kind === 'head' && `pl-h${levelOf(line)}`,
        deep > 0 && `pl-in${deep}`,
        i === top && line.kind === 'plain' && 'pl-title'
      )
      if (el.className !== cls) el.className = cls
      this.numberOn(el, line, count[i])
      // A screen reader hears a heading as a heading, with how deep it sits.
      if (line.kind === 'head') {
        el.setAttribute('role', 'heading')
        el.setAttribute('aria-level', String(levelOf(line)))
      } else if (el.hasAttribute('role')) {
        el.removeAttribute('role')
        el.removeAttribute('aria-level')
      }
      const shown = this.open?.line === i ? this.open.at : -1
      const key = `${line.text}\u0000${shown}`
      // Only a line whose words or shown marks moved is drawn again: with 300 lines that is the whole cost of a key press.
      const wrote = this.drawn.get(el) !== key
      if (wrote) {
        this.fill(el, line, shown)
        this.drawn.set(el, key)
      }
      this.boxOn(el, line, i)
      if (wrote || !this.spans[i]) this.spans[i] = this.scan(el)
    })
    this.spans.length = this.lines.length
    this.root.toggleAttribute('data-blank', this.lines.length === 1 && this.lines[0].kind === 'plain' && !this.lines[0].text)
    if (caret) this.point(caret, end ?? caret)
    paint()
  }

  /** The number a numbered line wears, counted for the run it stands in rather than taken from the text. */
  private numberOn(el: HTMLElement, line: Line, n: number): void {
    const says = n ? n + (line.mark.includes(')') ? ')' : '.') : ''
    if ((el.dataset.n ?? '') === says) return
    if (says) el.dataset.n = says
    else delete el.dataset.n
  }

  /** Puts the words in with their shapes drawn, leaving the box where it is. `shown` is where the caret stands, or -1. */
  private fill(el: HTMLElement, line: Line, shown: number): void {
    const text = line.text
    const list = pieces(text)
    const first = el.firstChild
    // Words with no mark in them keep the very text node they had, so an input method is never pulled out from under.
    if (text && list.length === 1 && list[0].kind === 'words' && first?.nodeType === Node.TEXT_NODE) {
      if ((first as Text).data !== text) (first as Text).data = text
      while (first.nextSibling && !(first.nextSibling instanceof HTMLButtonElement)) first.nextSibling.remove()
      return
    }
    const box = el.lastElementChild instanceof HTMLButtonElement ? el.lastElementChild : null
    while (el.firstChild && el.firstChild !== box) el.firstChild.remove()
    const made = document.createDocumentFragment()
    if (!text) made.append(document.createElement('br'))
    else this.build(list, made, text, shown)
    el.insertBefore(made, box)
  }

  /** The mark characters themselves: folded away unless the caret is in the piece they belong to. */
  private build(list: Piece[], into: Node, text: string, shown: number): void {
    const marked = (chars: string, seen: boolean): Node => {
      const span = document.createElement('span')
      span.className = seen ? 'pl-mark pl-seen' : 'pl-mark'
      span.textContent = chars
      return span
    }
    for (const piece of list) {
      if (piece.kind === 'words') {
        into.appendChild(document.createTextNode(text.slice(piece.from, piece.to)))
        continue
      }
      const seen = shown >= piece.from && shown <= piece.to
      const box = document.createElement(TAGS[piece.kind])
      box.className = `pl-${piece.kind}`
      if (piece.href) {
        box.dataset.href = piece.href
        box.title = piece.href
      }
      if (piece.kind === 'page') {
        // A page that is not there yet is quiet words: pressing them makes it.
        const name = text.slice(piece.open, piece.close)
        box.dataset.page = name
        box.setAttribute('role', 'link')
        if (!this.host.has(name)) box.className = 'pl-page pl-gone'
      }
      box.append(marked(text.slice(piece.from, piece.open), seen))
      this.build(piece.kids, box, text, shown)
      box.append(marked(text.slice(piece.close, piece.to), seen))
      into.appendChild(box)
    }
  }

  /** The caret moved on its own: the piece it left folds its marks away, the one it entered shows them. */
  private caretMoved(): void {
    if (this.writing || this.held || document.activeElement !== this.root) return
    const sel = getSelection()
    // While words are being picked out nothing folds, or the text would shift under the pointer.
    if (!sel?.isCollapsed) return
    const where = this.selection()
    const was = this.open
    this.open = where ? where.to : null
    if (was?.line === this.open?.line && was?.at === this.open?.at) return
    // A name is finished when the caret leaves the line it was written on, and the list of
    // pages belongs to the place it was opened at.
    if (this.wrote !== null && this.open?.line !== this.wrote) this.finished()
    if (this.list) this.offer()
    const stays = (spot: Spot | null) => !spot || !MARKED.test(this.lines[spot.line]?.text ?? '')
    if (stays(was) && stays(this.open)) return
    // The line is drawn again under the caret, so the caret is put back in the same place among the words.
    this.draw(this.open ?? undefined)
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

  /** The topics, web addresses and searched-for words in one line. A mark is never lit: it is not a word. */
  private scan(el: Element): Record<Kind, Range[]> {
    const out: Record<Kind, Range[]> = { topic: [], link: [], hit: [] }
    if (!window.CSS?.highlights) return out
    for (const { node, mark } of this.runs(el)) {
      if (mark) continue
      const text = node.data
      const add = (kind: Kind, from: number, len: number) => {
        const range = document.createRange()
        range.setStart(node, from)
        range.setEnd(node, from + len)
        out[kind].push(range)
      }
      for (const m of text.matchAll(URL)) add('link', m.index, m[0].length)
      for (const m of text.matchAll(TOPIC)) add('topic', m.index + m[1].length, m[2].length + 1)
      if (this.lit.size) for (const m of text.matchAll(WORD)) if (this.lit.has(fold(m[0]))) add('hit', m.index, m[0].length)
    }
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
    const page = e.target instanceof Element ? e.target.closest<HTMLElement>('.pl-page[data-page]') : null
    if (page?.dataset.page) return this.host.page(page.dataset.page)
    const named = e.target instanceof Element ? e.target.closest<HTMLElement>('.pl-link[data-href]') : null
    if (named?.dataset.href) return api.openExternal(named.dataset.href)
    const word = this.wordAt(e.clientX, e.clientY)
    if (word?.url) api.openExternal(word.url)
    else if (word?.topic) this.host.topic(word.topic)
  }

  // ---- Changing the text ----

  private apply(edit: Edit): void {
    const from = this.open?.line
    this.lines = edit.lines
    this.draw(edit.caret, edit.end)
    if (this.tell()) {
      // Enter leaves a line as surely as an arrow does, and there the caret has already moved.
      if (from !== undefined && from !== edit.caret.line) this.host.settle(this.clean)
      this.wrote = edit.caret.line
    }
    this.offer()
  }

  /** True when the words really changed. */
  private tell(): boolean {
    const text = writeText(this.lines)
    if (text === this.clean) return false
    this.clean = text
    this.host.change(text)
    return true
  }

  /** The line that was being written is done with: a name on it is a name now. */
  private finished(): void {
    if (this.wrote === null) return
    this.wrote = null
    this.host.settle(this.clean)
  }

  // ---- "[[" offers the pages there are, and makes the one there is not ----

  private close(): void {
    if (!this.list) return
    this.list = null
    this.host.show(null)
  }

  /** Where the caret is writing a name, if it is writing one and the list was not sent away. */
  private asked(): { here: Spot; query: string } | null {
    const where = this.selection()
    if (!where || where.from.line !== where.to.line || where.from.at !== where.to.at) return null
    const found = naming(this.lines[where.to.line].text, where.to.at)
    return found ? { here: spotAt(where.to.line, found.from), query: found.query } : null
  }

  /** The pages worth offering for what has been typed after "[[", and where to stand. */
  private offer(): void {
    const asked = this.asked()
    const same = (a: Spot | null, b: Spot | null) => !!a && !!b && a.line === b.line && a.at === b.at
    if (!same(this.shut, asked && asked.here)) this.shut = null
    if (!asked || this.shut) return this.close()
    const want = nameKey(asked.query)
    const seen = new Set<string>()
    const rows: Row[] = []
    // The ones whose name begins with what was typed come first; of the rest, the newest page.
    for (const pass of [true, false])
      for (const name of this.host.names()) {
        const key = nameKey(name)
        if (!key) continue
        if (seen.has(key) || !key.includes(want) || key.startsWith(want) !== pass) continue
        seen.add(key)
        if (rows.length < OFFERED) rows.push({ name })
      }
    // The name the page will have, so the link says the same.
    const made = pageName(`# ${asked.query}`)
    if (made && want && !seen.has(want)) rows.push({ name: made, make: true })
    if (!rows.length) return this.close()
    const el = this.root.children[asked.here.line]
    const spot = getSelection()?.getRangeAt(0).getBoundingClientRect()
    const box = spot?.height ? spot : el?.getBoundingClientRect()
    if (!box) return this.close()
    const up = box.bottom + LIST_ROOM > innerHeight
    this.list = { rows, at: 0, x: Math.max(8, Math.min(box.left, innerWidth - LIST_WIDE - 8)), y: up ? box.top - 6 : box.bottom + 6, up }
    this.host.show(this.list)
  }

  private move(by: 1 | -1): void {
    if (!this.list) return
    const n = this.list.rows.length
    this.list = { ...this.list, at: (this.list.at + by + n) % n }
    this.host.show(this.list)
  }

  /** Writes the name that was chosen, brackets and all. One step back takes it off again. */
  take(i: number): void {
    const row = this.list?.rows[i]
    const asked = this.asked()
    const to = this.selection()?.to
    if (!row || !asked || !to) return this.close()
    this.root.focus({ preventScroll: true })
    // A step back of its own: it takes the whole name off and leaves what was typed.
    this.keep('paste', to)
    this.apply(replace(this.lines, { from: asked.here, to }, [linkTo(row.name)]))
    if (row.make) this.host.page(row.name, true)
  }

  /** The page the caret stands in, for the keyboard. */
  private pageAt({ line, at }: Spot): string | undefined {
    const text = this.lines[line]?.text ?? ''
    const link = pageLinks(pieces(text)).find((p) => at >= p.from && at <= p.to)
    return link && text.slice(link.open, link.close)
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
    const type = e.inputType
    if (type === 'historyUndo') return this.back(false)
    if (type === 'historyRedo') return this.back(true)
    const line = this.lines[now.from.line]
    const flat = now.from.line === now.to.line && now.from.at === now.to.at
    const where = flat ? (target ?? now) : withMarks(this.lines, target ?? now, type.startsWith('delete'))

    if (type === 'insertParagraph' || type === 'insertLineBreak') {
      this.keep('line', now.from)
      return this.apply(enter(this.lines, now))
    }
    if (type.startsWith('delete')) {
      // Backspace before the words takes the mark off instead of pulling the line up.
      const strip = flat && /Backward$/.test(type) && now.from.at === 0 && line.kind !== 'plain'
      this.keep(strip ? 'mark' : type === 'deleteByDrag' ? 'drag' : flat ? 'delete' : 'paste', now.from)
      if (strip) return this.apply(unmark(this.lines, now.from))
      // Rubbing out whole lines takes their marks with them, exactly as cutting them would.
      // A last line only half rubbed out keeps the line standing, so its mark stays.
      const whole = !where.from.at && where.to.at >= this.lines[where.to.line].text.length
      const gone = replace(this.lines, where, [''])
      // The line the caret is left on takes shape again: a line across that keeps a word is three dashes.
      const left = whole && !flat ? unmark(gone.lines, gone.caret, true) : gone
      return this.apply(shape(left.lines, left.caret))
    }
    const data = e.data ?? e.dataTransfer?.getData('text/plain')
    if (data == null) return
    this.keep(type === 'insertText' ? 'type' : type === 'insertFromDrop' ? 'drag' : 'paste', now.from)
    // A web address dropped over words that were picked out makes those words the link.
    const held = !flat && now.from.line === now.to.line ? line.text.slice(Math.min(now.from.at, now.to.at), Math.max(now.from.at, now.to.at)) : ''
    if (held && !/[\n[\]]/.test(held) && ONE_URL.test(data.trim())) {
      const at = (x: number) => spotAt(now.from.line, x)
      const span = { from: at(Math.min(now.from.at, now.to.at)), to: at(Math.max(now.from.at, now.to.at)) }
      return this.apply(replace(this.lines, span, [`[${held}](${data.trim()})`]))
    }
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
    // While the pages are offered the arrows walk them, Enter and Tab take one, and Esc
    // sends them away and leaves what was typed. With no list open every key is as it was.
    if (this.list && !mod && !e.altKey && !e.shiftKey && !e.isComposing) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        return this.move(e.key === 'ArrowDown' ? 1 : -1)
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        e.stopPropagation()
        return this.take(this.list.at)
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        this.shut = this.asked()?.here ?? null
        return this.close()
      }
    }
    // Alt+Enter opens the page the caret stands in, so no page needs the mouse.
    if (e.altKey && e.key === 'Enter' && !mod) {
      const where = this.selection()
      const name = where && this.pageAt(where.to)
      if (!name) return
      e.preventDefault()
      e.stopPropagation()
      return this.host.page(name)
    }
    // Undo belongs to the field while there is writing in it to undo. An empty one lets the app take back what was just kept.
    if (mod && (k === 'z' || k === 'y')) {
      const ahead = k === 'y' || e.shiftKey
      if (this.lines.every((l) => !l.text) && !step(this.history, { lines: this.lines, caret: spotAt(0, 0) }, ahead)) return
      e.preventDefault()
      e.stopPropagation()
      return this.back(ahead)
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
    // Bold and italic belong to the field while the caret is in it. Elsewhere the same keys still
    // open the side bar and the chat, so nothing is taken away from a student who is not writing. An empty field has nothing to
    // make bold, and it has the caret whenever the desk opens, so there too the keys go on.
    if (mod && !e.altKey && (k === 'b' || k === 'i')) {
      e.preventDefault()
      if (this.lines.every((l) => !l.text.trim())) return
      e.stopPropagation()
      const where = this.selection()
      const made = where && wrap(this.lines, where, k === 'b' ? '**' : '*')
      if (!made) return
      this.keep('mark', where!.from)
      return this.apply(made)
    }
    if (mod && k === 'u') e.preventDefault()
    // Tab steps a list in and out. On anything else the keyboard moves on, as it must.
    if (e.key === 'Tab' && !mod && !e.altKey) {
      const where = this.selection()
      const made = where && indent(this.lines, where, e.shiftKey ? -1 : 1)
      if (!made) return
      e.preventDefault()
      this.keep('mark', where!.from)
      this.apply(made)
    }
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
    this.open = null
    this.wrote = null
    this.shut = null
    this.close()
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

  /** `fresh` draws every line again, for a change the words alone do not show, such as a new page. */
  redraw(fresh = false): void {
    if (!fresh) return this.draw()
    // The words are put in anew, so a caret among them has to be put back.
    const where = document.activeElement === this.root ? this.selection() : null
    this.drawn = new WeakMap()
    this.draw(where?.from, where?.to)
  }

  /** `still` leaves the sheet where it is scrolled to, until something is written. */
  focus(at: 'start' | 'end' = 'end', still = false): void {
    this.root.focus({ preventScroll: true })
    const line = at === 'start' ? 0 : this.lines.length - 1
    // Drawn, not only pointed at: the piece the caret is asked for shows its marks first, so the
    // end of a line that ends with a link is the end of that line.
    this.draw(spotAt(line, at === 'start' ? 0 : this.lines[line].text.length))
    if (still) cancelAnimationFrame(this.soon)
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
  const { doc, dispatch } = useStore()
  const ui = useUi()
  const [list, setList] = useState<PageList | null>(null)
  const listId = useId()
  // The sheet is built once and never torn down, so it reads the props of the moment through here.
  const now = useRef(props)
  now.current = props
  const { text, lit, titled, label, placeholder } = props

  // Every page the student has, newest first: what "[[" offers, and what says whether a name
  // written in the text has a page behind it yet.
  const pages = useMemo(() => [...pagesOf(doc.notes)].sort((a, b) => b.note.createdAt - a.note.createdAt), [doc.notes])
  const named = useMemo(() => pages.map((p) => p.name).join('\n'), [pages])
  const live = useRef<{ pages: Page[] }>({ pages })
  live.current = { pages }

  // Opening a name: the page it points at, or a new page of that name. `only` makes it and
  // leaves the writing alone, which is what choosing "New page" while writing asks for.
  const born = useRef<string | null>(null)
  const open = useRef<(name: string, only?: boolean) => void>(() => {})
  open.current = (name, only = false) => {
    const page = pageByName(name, live.current.pages)
    if (page) return only ? undefined : ui.openNotes(page.note.id)
    const id = newId()
    dispatch({ type: 'note/add', note: { id, text: `# ${name.trim()}`, createdAt: Date.now() } })
    // A page is kept by the main process, so it can only be opened once it is really there.
    if (!only) born.current = id
  }
  useEffect(() => {
    if (!born.current || !doc.notes.some((n) => n.id === born.current)) return
    const id = born.current
    born.current = null
    ui.openNotes(id)
  }, [doc.notes])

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
      titled: () => !!now.current.titled,
      settle: (text) => now.current.onSettle?.(text),
      has: (name) => !!pageByName(name, live.current.pages),
      names: () => live.current.pages.map((p) => p.name),
      page: (name, only) => open.current(name, only),
      show: setList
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
  // A page made or renamed somewhere else changes what the names in this text point at.
  useEffect(() => sheet.current?.redraw(true), [named])
  useImperativeHandle(ref, () => ({ focus: (at, still) => sheet.current?.focus(at, still), toggle: (kind) => sheet.current?.toggle(kind) }), [])

  return (
    <>
      <div
        ref={root}
        className={cx('paper-write', titled && 'titled')}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-placeholder={placeholder ?? ''}
        aria-autocomplete="list"
        aria-expanded={list ? true : undefined}
        aria-controls={list ? listId : undefined}
        aria-activedescendant={list ? `${listId}-${list.at}` : undefined}
        contentEditable
        suppressContentEditableWarning
      />
      {list && (
        <div className={cx('pl-pages', list.up && 'up')} id={listId} role="listbox" aria-label={t('Pages')} style={{ left: list.x, top: list.y }}>
          {list.rows.map((row, i) => (
            <div
              key={`${row.name}${row.make ? '+' : ''}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === list.at}
              className={cx('pl-row', i === list.at && 'on')}
              // The paper keeps the keyboard: a press here must not take the caret out of the words.
              onMouseDown={(e) => (e.preventDefault(), sheet.current?.take(i))}
            >
              {row.make && <i>{t('New page')}</i>}
              <span>{row.name}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
})
