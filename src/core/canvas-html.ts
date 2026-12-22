// HTML written by others, reduced to paragraphs, list items and links. Tags are
// never passed on: what comes out is plain data that the window draws itself.

export interface Run {
  text: string
  /** Always http or https. */
  href?: string
}
export interface Block {
  kind: 'p' | 'li' | 'h'
  runs: Run[]
}

const MAX_HTML = 300_000
const MAX_TEXT = 20_000

/** Everything between these tags is dropped, not only the tags. */
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math', 'head', 'title', 'textarea', 'select', 'button', 'audio', 'video'])
const VOID = new Set(['embed'])
const BREAKS = new Set(['p', 'div', 'ul', 'ol', 'table', 'tr', 'blockquote', 'pre', 'hr', 'section', 'article', 'header', 'footer', 'figure', 'dl', 'dt', 'dd'])

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', copy: '©', deg: '°', euro: '€', pound: '£', sect: '§', times: '×', divide: '÷', plusmn: '±', laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', rarr: '→', larr: '←', frac12: '½', sup2: '²', sup3: '³', micro: 'µ',
  aelig: 'æ', AElig: 'Æ', oslash: 'ø', Oslash: 'Ø', aring: 'å', Aring: 'Å', auml: 'ä', Auml: 'Ä', ouml: 'ö', Ouml: 'Ö', uuml: 'ü', Uuml: 'Ü', eacute: 'é', Eacute: 'É', egrave: 'è', ecirc: 'ê', aacute: 'á', agrave: 'à', oacute: 'ó', ograve: 'ò', ocirc: 'ô', iacute: 'í', uacute: 'ú', ntilde: 'ñ', ccedil: 'ç', szlig: 'ß'
}

function decode(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,8}));?/g, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return NAMED[name] ?? all
    const code = dec ? Number(dec) : parseInt(hex!, 16)
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : ''
  })
}

/** One line of text without characters that hide or reorder what stands next to them. */
export const plain = (text: string): string => text.replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ')

/** An address that is safe to open in the browser, or undefined. */
export function webLink(value: unknown, base?: string): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  try {
    const url = new URL(value.trim(), base)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
  } catch {
    return undefined
  }
}

/** Where the tag that starts at `from` ends. A ">" inside quotes does not count. -1 = never. */
function tagEnd(html: string, from: number): number {
  let quote = ''
  for (let i = from + 1; i < html.length; i++) {
    const c = html[i]
    if (quote) quote = c === quote ? '' : quote
    else if (c === '"' || c === "'") quote = c
    else if (c === '>') return i
  }
  return -1
}

export function readHtml(source: string, base?: string): Block[] {
  const html = source.slice(0, MAX_HTML)
  // Only A to Z: lower-casing other letters can change the length, and the two are read side by side.
  const lower = html.replace(/[A-Z]+/g, (s) => s.toLowerCase())
  const blocks: Block[] = []
  let block: Block = { kind: 'p', runs: [] }
  let href: string | undefined
  let left = MAX_TEXT

  const add = (text: string) => {
    const said = text.slice(0, left)
    if (!said) return
    left -= said.length
    const last = block.runs[block.runs.length - 1]
    if (last && last.href === href) last.text += said
    else block.runs.push(href ? { text: said, href } : { text: said })
  }
  const next = (kind: Block['kind']) => {
    const runs = block.runs.map((r) => ({ ...r, text: r.text.replace(/ *\n */g, '\n').replace(/ {2,}/g, ' ') }))
    if (runs.length) {
      runs[0].text = runs[0].text.trimStart()
      runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd()
    }
    const said = runs.filter((r) => r.text)
    if (said.some((r) => r.text.trim())) blocks.push({ kind: block.kind, runs: said })
    block = { kind, runs: [] }
  }

  let at = 0
  while (at < html.length && left > 0) {
    const open = html.indexOf('<', at)
    if (open < 0) {
      add(plain(decode(html.slice(at))))
      break
    }
    if (open > at) add(plain(decode(html.slice(at, open))))
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4)
      if (end < 0) break
      at = end + 3
      continue
    }
    const name = /^<\/?([a-z][a-z0-9]*)|^<[!?]/.exec(lower.slice(open, open + 24))
    if (!name) {
      add('<')
      at = open + 1
      continue
    }
    const end = tagEnd(html, open)
    if (end < 0) break
    at = end + 1
    const tag = name[1]
    if (!tag) continue
    const closing = html[open + 1] === '/'
    if (DROP.has(tag)) {
      if (closing || VOID.has(tag)) continue
      const close = lower.indexOf(`</${tag}`, at)
      if (close < 0) break
      at = close
    } else if (tag === 'a') {
      const found = closing ? null : /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(html.slice(open, end))
      href = found ? webLink(decode(found[1] ?? found[2] ?? found[3]), base) : undefined
    } else if (tag === 'br') add('\n')
    else if (tag === 'li') next(closing ? 'p' : 'li')
    else if (/^h[1-6]$/.test(tag)) next(closing ? 'p' : 'h')
    else if (tag === 'td' || tag === 'th') add(' ')
    // A paragraph inside a list item is still that list item.
    else if (BREAKS.has(tag) && !(block.kind === 'li' && !block.runs.length)) next('p')
  }
  next('p')
  return blocks
}

export const blocksToText = (blocks: Block[]): string => blocks.map((b) => (b.kind === 'li' ? '- ' : '') + b.runs.map((r) => r.text).join('')).join('\n')
