// How a picture of any kind becomes a class mark: what to cut away, what to put
// behind it, and whether it may fill the mark. Looks at the pixels only.

export interface PicturePlan {
  /** The part worth keeping, in pixels of what was looked at. */
  crop: { x: number; y: number; w: number; h: number }
  /** `cover` fills the mark and may lose its edges, `contain` shows all of it. */
  fit: 'cover' | 'contain'
  /** Colour around a picture that does not fill the square, taken from the picture itself. */
  fill?: string
  /** A see-through logo needs a light or dark plate to be seen on any class colour. */
  plate?: 'light' | 'dark'
}

/** Below this share of clear pixels it is a square app icon with round corners, not a logo. */
const ROUND_CORNERS = 0.12
/** Above this a logo is too pale for a white plate. */
const PALE = 0.66

/** `rgba` is four bytes per pixel, row by row. Null when there is nothing to see. */
export function planPicture(rgba: ArrayLike<number>, width: number, height: number): PicturePlan | null {
  let [left, top, right, bottom] = [width, height, -1, -1]
  let clear = 0
  let weight = 0
  let light = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const alpha = rgba[i + 3]
      if (alpha < 128) clear++
      if (alpha <= 8) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
      weight += alpha
      light += (alpha * (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2])) / 255
    }
  if (right < 0) return null
  const crop = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }
  const share = clear / (width * height)
  if (share >= ROUND_CORNERS) return { crop, fit: 'contain', plate: light / weight > PALE ? 'dark' : 'light' }
  if (clear > 0) return { crop, fit: 'cover' }

  // The same colour in all four corners is a background, so a wide logo on white keeps its ends.
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((p) => [rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]])
  const flat = corners.every((c) => c.every((v, i) => Math.abs(v - corners[0][i]) < 14))
  return flat ? { crop, fit: 'contain', fill: `rgb(${corners[0].join(' ')})` } : { crop, fit: 'cover' }
}
