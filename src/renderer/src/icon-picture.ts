// Turns a file the user chose, pasted or dropped into a small picture for a class.

import { ICON_PIXELS, readClassIcon } from '../../core/class-icon'
import { planPicture } from '../../core/icon-picture'
import type { ClassIcon } from '../../core/types'

/** Enough to judge a picture by, whatever its real size. */
const LOOK_PIXELS = 512

/** Null when the file is not a picture this window can read. */
export async function iconFromFile(file: Blob): Promise<ClassIcon | null> {
  const image = await load(file)
  if (!image) return null
  // A drawing without a size of its own reports 0.
  const [w, h] = [image.naturalWidth || LOOK_PIXELS, image.naturalHeight || LOOK_PIXELS]
  const scale = Math.min(1, LOOK_PIXELS / Math.max(w, h))
  const look = canvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)))
  look.drawImage(image, 0, 0, look.canvas.width, look.canvas.height)
  const plan = planPicture(look.getImageData(0, 0, look.canvas.width, look.canvas.height).data, look.canvas.width, look.canvas.height)
  if (!plan) return null

  const { x, y, w: cw, h: ch } = plan.crop
  const out = canvas(ICON_PIXELS, ICON_PIXELS)
  if (plan.fill) {
    out.fillStyle = plan.fill
    out.fillRect(0, 0, ICON_PIXELS, ICON_PIXELS)
  }
  const size = plan.fit === 'cover' ? ICON_PIXELS / Math.min(cw, ch) : ICON_PIXELS / Math.max(cw, ch)
  const [dw, dh] = [cw * size, ch * size]
  out.drawImage(image, x / scale, y / scale, cw / scale, ch / scale, (ICON_PIXELS - dw) / 2, (ICON_PIXELS - dh) / 2, dw, dh)
  return readClassIcon({ kind: 'picture', dataUrl: out.canvas.toDataURL('image/webp', 0.92), plate: plan.plate }) ?? null
}

function canvas(width: number, height: number): CanvasRenderingContext2D {
  const el = document.createElement('canvas')
  el.width = width
  el.height = height
  const ctx = el.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

/** By data URL, which the window's content policy allows and which keeps a drawing readable. */
function load(file: Blob): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onerror = () => resolve(null)
    reader.onload = () => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => resolve(null)
      image.src = reader.result as string
    }
    reader.readAsDataURL(file)
  })
}
