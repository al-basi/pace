// What is being written in the chat. It outlives the panel, so closing the chat
// never loses a sentence, and only the composer redraws while the user types.

import { useSyncExternalStore } from 'react'
import type { ChatAttachment } from '../store'

export interface Draft {
  text: string
  images: ChatAttachment[]
}

const MAX_IMAGES = 4
let draft: Draft = { text: '', images: [] }
const listeners = new Set<() => void>()

export const getDraft = (): Draft => draft
export const isDrafting = (): boolean => !!draft.text.trim() || draft.images.length > 0

export function setDraft(patch: Partial<Draft>): void {
  draft = { ...draft, ...patch }
  listeners.forEach((l) => l())
}

export const attach = (list: ChatAttachment[]): void => setDraft({ images: [...draft.images, ...list].slice(0, MAX_IMAGES) })

export const useDraft = (): Draft =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => void listeners.delete(l)
  }, getDraft)

/** Reads pictures dropped or pasted into the chat as data URLs. */
export async function attachFiles(files: Iterable<File>): Promise<void> {
  const images = [...files].filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type)).slice(0, MAX_IMAGES)
  attach(
    await Promise.all(
      images.map(
        (f) =>
          new Promise<ChatAttachment>((resolve) => {
            const reader = new FileReader()
            reader.onload = () => resolve({ name: f.name || 'pasted.png', dataUrl: String(reader.result) })
            reader.readAsDataURL(f)
          })
      )
    )
  )
}
