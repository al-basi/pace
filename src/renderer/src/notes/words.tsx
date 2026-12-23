// The words of a note as they are read: web addresses and #topics can be pressed,
// and whatever was looked for is lit up.

import { fold } from '../../../core/desk'
import { linkParts } from '../../../core/notes'
import { api } from '../store'

/** `lit` holds folded words. */
export function Words({ text, lit, onTopic }: { text: string; lit?: Set<string>; onTopic?(topic: string): void }) {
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
