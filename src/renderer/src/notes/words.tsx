// The words of a note as they are read: the marks are gone and what they said is drawn
// instead, web addresses and #topics can be pressed, and whatever was looked for is lit up.
// The rules are the same ones the paper writes by, in `src/core/paper.ts`.

import { fold } from '../../../core/desk'
import { linkParts } from '../../../core/notes'
import { pieces, type Piece } from '../../../core/paper'
import { api } from '../store'

interface Read {
  lit?: Set<string>
  onTopic?(topic: string): void
}

/** `lit` holds folded words. */
export function Words({ text, lit, onTopic }: { text: string } & Read) {
  return <Shapes list={pieces(text)} text={text} lit={lit} onTopic={onTopic} />
}

const TAGS = { bold: 'strong', italic: 'em', strike: 's', code: 'code' } as const

function Shapes({ list, text, lit, onTopic }: { list: Piece[]; text: string } & Read) {
  return list.map((piece, i) => {
    if (piece.kind === 'words') return <Flat key={i} text={text.slice(piece.from, piece.to)} lit={lit} onTopic={onTopic} />
    // What is written inside a code mark is shown as it stands, never read for more marks.
    if (piece.kind === 'code') return <code key={i}>{text.slice(piece.open, piece.close)}</code>
    // The name of another page, with its brackets gone. Pressing the card opens the note itself,
    // and the page is one press further on, from the words on the sheet.
    if (piece.kind === 'page') return <span key={i} className="nl-page">{text.slice(piece.open, piece.close)}</span>
    const inside = <Shapes list={piece.kids} text={text} lit={lit} onTopic={onTopic} />
    if (piece.kind === 'link')
      return (
        <button key={i} type="button" className="link" tabIndex={-1} title={piece.href} onClick={(e) => (e.stopPropagation(), api.openExternal(piece.href!))}>
          {inside}
        </button>
      )
    const Tag = TAGS[piece.kind]
    return <Tag key={i}>{inside}</Tag>
  })
}

/** Words with no shape of their own: the web addresses and topics in them can still be pressed. */
function Flat({ text, lit, onTopic }: { text: string } & Read) {
  return linkParts(text).map(({ text: part, url, topic }, i) =>
    url ? (
      <button key={i} type="button" className="link" tabIndex={-1} title={url} onClick={(e) => (e.stopPropagation(), api.openExternal(url))}>
        {part}
      </button>
    ) : topic && onTopic ? (
      <button key={i} type="button" className="topic" tabIndex={-1} onClick={(e) => (e.stopPropagation(), onTopic(topic))}>
        {part}
      </button>
    ) : (
      <Lit key={i} text={part} lit={lit} />
    )
  )
}

function Lit({ text, lit }: { text: string; lit?: Set<string> }) {
  if (!lit?.size) return text
  return text.split(/([\p{L}\p{N}]+)/u).map((piece, i) => (lit.has(fold(piece)) ? <mark key={i}>{piece}</mark> : piece))
}
