import { describe, expect, it } from 'vitest'
import { headlineShade, isOwnId, newPictureId, pictureName } from '../src/core/pictures'

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const contrastWithWhite = (grey: number) => 1.05 / (linear(grey) + 0.05)

describe('the shade behind the headline', () => {
  it('leaves a dark picture alone', () => {
    expect(headlineShade([40, 40, 60, 255, 90, 90, 90, 255])).toBe(0)
  })
  it.each([140, 180, 220, 255])('makes white readable on grey %i', (grey) => {
    const shade = headlineShade([grey, grey, grey, 255])
    expect(contrastWithWhite((grey / 255) * (1 - shade))).toBeGreaterThan(4.4)
    expect(contrastWithWhite((grey / 255) * (1 - shade))).toBeLessThan(5.2)
  })
})

describe('names of the user\'s own pictures', () => {
  it.each([
    ['Race Car.JPG', 'race-car'],
    ['IMG_2041 (1).jpeg', 'img-2041-1'],
    ['Blåtårn.png', 'blatarn'],
    ['夏.png', 'picture'],
    ['../../etc.jpg', 'etc']
  ])('%s becomes a safe file name', (file, id) => {
    expect(newPictureId(file, [])).toBe(id)
    expect(isOwnId(id)).toBe(true)
  })
  it('does not write over one that is there', () => {
    expect(newPictureId('dog.jpg', ['dog', 'dog-2'])).toBe('dog-3')
  })
  it('stays short', () => {
    expect(isOwnId(newPictureId('a'.repeat(300) + '.jpg', ['a'.repeat(50)]))).toBe(true)
  })
  it('reads well', () => {
    expect(pictureName('race-car')).toBe('Race car')
  })
})
