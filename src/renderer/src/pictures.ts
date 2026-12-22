import { PICTURES, headlineShade, type PictureId } from '../../core/pictures'

const full = import.meta.glob<string>('./assets/pictures/*.jpg', { eager: true, query: '?url', import: 'default' })
const small = import.meta.glob<string>('./assets/pictures/small/*.jpg', { eager: true, query: '?inline', import: 'default' })

export const pictureUrl = (id: PictureId): string => full[`./assets/pictures/${id}.jpg`]
// The small copies are inside the program, because a canvas may not read a file next to it.
const smallUrl = (id: PictureId): string => small[`./assets/pictures/small/${id}.jpg`]

/** How dark the top of a picture has to be made for the headline on it. */
export async function shadeFor(picture: PictureId | { own: string }): Promise<number> {
  const image = new Image()
  image.src = typeof picture === 'string' ? smallUrl(picture) : picture.own
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 12
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0, image.naturalWidth * 0.7, image.naturalHeight * 0.15, 0, 0, 64, 12)
  return headlineShade(ctx.getImageData(0, 0, 64, 12).data)
}

export const pictures = PICTURES.map((p) => ({ ...p, small: smallUrl(p.id) }))
