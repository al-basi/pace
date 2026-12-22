// The user's own backgrounds: files in the data folder, beside the document and never part of it or of a backup.

import { nativeImage } from 'electron'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { isOwnId, newPictureId } from '../core/pictures'

export interface OwnPicture {
  id: string
  /** A small copy, as a data URL. */
  small: string
}

export function ownPictures(userData: string) {
  const dir = join(userData, 'pictures')
  const smallDir = join(dir, 'small')
  const file = (id: string) => join(dir, `${id}.jpg`)
  const smallFile = (id: string) => join(smallDir, `${id}.jpg`)
  const dataUrl = (path: string) => `data:image/jpeg;base64,${readFileSync(path).toString('base64')}`

  // There was room for one picture before, in a file of its own.
  const before = join(userData, 'background.jpg')
  if (existsSync(before) && !existsSync(file('background'))) {
    mkdirSync(dir, { recursive: true })
    renameSync(before, file('background'))
  }

  const ids = () => (existsSync(dir) ? readdirSync(dir).flatMap((name) => (name.endsWith('.jpg') && isOwnId(name.slice(0, -4)) ? [name.slice(0, -4)] : [])).sort() : [])

  const small = (id: string): string | null => {
    if (!existsSync(smallFile(id))) {
      const image = nativeImage.createFromPath(file(id))
      if (image.isEmpty()) return null
      mkdirSync(smallDir, { recursive: true })
      writeFileSync(smallFile(id), image.resize({ width: 320, quality: 'good' }).toJPEG(80))
    }
    return dataUrl(smallFile(id))
  }

  return {
    list: (): OwnPicture[] =>
      ids().flatMap((id) => {
        const s = small(id)
        return s ? [{ id, small: s }] : []
      }),
    /** The whole picture as a data URL. Null when the file is gone. */
    full: (id: string): string | null => (isOwnId(id) && existsSync(file(id)) ? dataUrl(file(id)) : null),
    /** Null when the file is not a picture. */
    add(path: string): string | null {
      const image = nativeImage.createFromPath(path)
      if (image.isEmpty()) return null
      const id = newPictureId(basename(path), ids())
      mkdirSync(dir, { recursive: true })
      // Kept small enough to load at every start.
      writeFileSync(file(id), (image.getSize().width > 2880 ? image.resize({ width: 2880, quality: 'best' }) : image).toJPEG(88))
      return id
    },
    /** `discard` decides what happens to the file. */
    async remove(id: string, discard: (path: string) => Promise<void>): Promise<void> {
      if (!isOwnId(id) || !existsSync(file(id))) return
      await discard(file(id))
      rmSync(smallFile(id), { force: true })
    }
  }
}
