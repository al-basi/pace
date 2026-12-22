// Pictures drawn in the window, handed to the icon picker the way a user would.

const DRAW = {
  /** A dark logo with nothing behind it, and a lot of empty room around it. */
  darkLogo: [600, 300, `x.fillStyle = '#0b2a5b'; x.fillRect(200, 100, 60, 100); x.beginPath(); x.arc(340, 150, 50, 0, 7); x.fill()`],
  whiteLogo: [400, 400, `x.fillStyle = '#fff'; x.beginPath(); x.moveTo(200, 60); x.lineTo(340, 320); x.lineTo(60, 320); x.fill()`],
  /** A wide word on a white page. */
  onWhite: [500, 200, `x.fillStyle = '#fff'; x.fillRect(0, 0, 500, 200); x.fillStyle = '#c8102e'; x.fillRect(20, 60, 460, 80)`],
  /** Large and busy, like a photo. */
  photo: [3000, 2000, `for (let i = 0; i < 600; i++) { x.fillStyle = 'hsl(' + (i * 37) % 360 + ' 70% ' + (30 + (i % 5) * 10) + '%)'; x.fillRect((i * 211) % 3000, (i * 97) % 2000, 260, 260) }`]
} as const

export type TestPicture = keyof typeof DRAW

/** Script that gives the open picker a picture by its button, by paste or by drop. */
export function givePicture(name: TestPicture, by: 'file' | 'paste' | 'drop'): string {
  const [w, h, draw] = DRAW[name]
  return `(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: ${w}, height: ${h} })
    const x = c.getContext('2d')
    ${draw}
    const data = new DataTransfer()
    data.items.add(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], '${name}.png', { type: 'image/png' }))
    const picker = document.querySelector('.picker')
    if ('${by}' === 'file') {
      const input = picker.querySelector('input[type=file]')
      input.files = data.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    } else if ('${by}' === 'paste') document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    else picker.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
  })()`
}
