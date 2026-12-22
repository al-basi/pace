import type { KeyboardEvent } from 'react'

/** Enter opens the focused item, Space ticks it off. Buttons inside the item keep their own keys. */
export const itemKeys = (open: (rect: DOMRect) => void, tick?: () => void) => (e: KeyboardEvent<HTMLElement>) => {
  if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
  e.preventDefault()
  if (e.key === 'Enter') open(e.currentTarget.getBoundingClientRect())
  else tick?.()
}
