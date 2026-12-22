// The backgrounds that come with the app. The files are in the renderer, as
// assets/pictures/<id>.jpg with a small copy in assets/pictures/small/.
// To add one: put both files there and a line here.

export const PICTURES = [
  { id: 'default', name: 'Mountain' },
  // Oil paintings, painted after the artworks in ref-pics/background.
  { id: 'race-car', name: 'Race car' },
  { id: 'golf-trip', name: 'Golf trip' },
  { id: 'lake-view', name: 'Lake view' },
  { id: 'blue-tower', name: 'Blue tower' },
  { id: 'private-jet', name: 'Private jet' },
  { id: 'colosseum', name: 'Colosseum' },
  { id: 'red-tower', name: 'Red tower' }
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
export const PICTURE_IDS = PICTURES.map((p) => p.id)
