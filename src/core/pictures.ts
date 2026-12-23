// The backgrounds that come with the app. The files are in the renderer, as
// assets/pictures/<id>.jpg with a small copy in assets/pictures/small/.
// To add one: put both files there and a line here.

export const PICTURES = [
  { id: 'default', name: 'Mountain' },
  { id: 'first-light', name: 'First light' },
  { id: 'mountain-hut', name: 'Mountain hut' },
  { id: 'sky-islands', name: 'Sky islands' },
  { id: 'floating-farm', name: 'Floating farm' },
  { id: 'summer-path', name: 'Summer path' },
  { id: 'rainy-station', name: 'Rainy station' },
  { id: 'window-desk', name: 'Desk by the window' },
  { id: 'rice-fields', name: 'Rice fields' },
  { id: 'river-boat', name: 'River boat' },
  { id: 'snow-village', name: 'Snowy village' },
  { id: 'forest-stream', name: 'Forest stream' },
  { id: 'harbour-town', name: 'Harbour town' },
  { id: 'misty-fjord', name: 'Misty fjord' },
  { id: 'birch-road', name: 'Birch road' },
  { id: 'night-lake', name: 'Night lake' },
  { id: 'noodle-stall', name: 'Noodle stall' },
  { id: 'rooftop-night', name: 'Rooftop at night' },
  { id: 'lake-camp', name: 'Lake camp' },
  { id: 'coast-road', name: 'Coast road' },
  { id: 'barley-field', name: 'Barley field' },
  { id: 'snowy-bridge', name: 'Snowy bridge' }
] as const

/**
 * How much black (0 to 1) to lay over the top of a picture so that the white
 * headline there reads at 4.5:1. Takes the RGBA pixels behind the headline.
 */
export function headlineShade(rgba: ArrayLike<number>): number {
  const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  let sum = 0
  for (let i = 0; i < rgba.length; i += 4) sum += 0.2126 * linear(rgba[i] / 255) + 0.7152 * linear(rgba[i + 1] / 255) + 0.0722 * linear(rgba[i + 2] / 255)
  const light = sum / (rgba.length / 4)
  const most = 1.05 / 4.5 - 0.05
  const shown = (l: number) => 1.055 * l ** (1 / 2.4) - 0.055
  return light > most ? 1 - shown(most) / shown(light) : 0
}

export type PictureId = (typeof PICTURES)[number]['id']
/** One of the app's pictures, or one the user added: a file in the data folder, never in the document or a backup. */
export type PictureChoice = PictureId | `own:${string}`

const OWN_ID = /^[a-z0-9][a-z0-9-]{0,59}$/
export const isOwnId = (id: unknown): id is string => typeof id === 'string' && OWN_ID.test(id)

/** The id of the user's own picture, or null for one of the app's. */
export const ownPictureId = (choice: PictureChoice): string | null => (choice.startsWith('own:') ? choice.slice(4) : null)

/** Reads a saved choice. A name the app does not have means a picture of the user's own by that name. */
export function readPictureChoice(v: unknown, fallback: PictureChoice): PictureChoice {
  if (typeof v !== 'string') return fallback
  if (PICTURES.some((p) => p.id === v)) return v as PictureId
  // There was room for one own picture before, and it had no name.
  if (v === 'own') return 'own:background'
  const id = v.replace(/^own:/, '')
  return isOwnId(id) ? `own:${id}` : fallback
}

/** An id for a picture file the user adds, not yet in use. */
export function newPictureId(fileName: string, taken: string[]): string {
  const base =
    fileName
      .replace(/\.[^.]*$/, '')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+/, '')
      .slice(0, 50)
      .replace(/-+$/, '') || 'picture'
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`
    if (!taken.includes(id)) return id
  }
}

/** "race-car" reads "Race car". */
export const pictureName = (id: string): string => {
  const words = id.replace(/-+/g, ' ')
  return words[0].toUpperCase() + words.slice(1)
}
