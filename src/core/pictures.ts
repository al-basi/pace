// The backgrounds that come with the app. The files are in the renderer, as
// assets/pictures/<id>.jpg with a small copy in assets/pictures/small/.
// To add one: put both files there and a line here.

export const PICTURES = [{ id: 'default', name: 'Mountain' }] as const

export type PictureId = (typeof PICTURES)[number]['id']
export const PICTURE_IDS = PICTURES.map((p) => p.id)
