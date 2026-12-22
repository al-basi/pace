// The backgrounds that come with the app. The files are in the renderer, as
// assets/pictures/<id>.jpg with a small copy in assets/pictures/small/.
// To add one: put both files there and a line here.

export const PICTURES = [
  { id: 'default', name: 'Mountain' },
  // Oil paintings in thick strokes (impasto), made with tools/paint.
  { id: 'night-bridge', name: 'Night bridge' },
  { id: 'dusk-flight', name: 'Dusk flight' },
  { id: 'fresh-breeze', name: 'Fresh breeze' },
  { id: 'evening-arches', name: 'Evening arches' },
  { id: 'lake-terrace', name: 'Lake terrace' },
  { id: 'red-kerb', name: 'Red kerb' },
  { id: 'wet-avenue', name: 'Wet avenue' }
] as const

export type PictureId = (typeof PICTURES)[number]['id']
export const PICTURE_IDS = PICTURES.map((p) => p.id)
