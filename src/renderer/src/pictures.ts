import { PICTURES, type PictureId } from '../../core/pictures'

const full = import.meta.glob<string>('./assets/pictures/*.jpg', { eager: true, query: '?url', import: 'default' })
const small = import.meta.glob<string>('./assets/pictures/small/*.jpg', { eager: true, query: '?url', import: 'default' })

export const pictureUrl = (id: PictureId): string => full[`./assets/pictures/${id}.jpg`]
export const pictures = PICTURES.map((p) => ({ ...p, small: small[`./assets/pictures/small/${p.id}.jpg`] }))
