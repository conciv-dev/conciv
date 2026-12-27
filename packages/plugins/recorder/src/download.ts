import type {VideoPiece} from './panel.js'
import {causeFrom, recorderErrors} from './errors/errors.js'

export function saveFileToDisk(file: File): void {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  anchor.click()
  URL.revokeObjectURL(url)
}

export function videoPieceReader(
  exportVideo: (input: {id: string; offset: number}) => Promise<VideoPiece>,
): (id: string, offset: number) => Promise<VideoPiece> {
  return (id, offset) =>
    exportVideo({id, offset}).catch((cause: unknown) => {
      throw recorderErrors.EXPORT_FAILED(causeFrom(cause))
    })
}
