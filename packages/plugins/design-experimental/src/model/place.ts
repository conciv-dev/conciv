import type {DesignRef} from '../tools/schemas.js'

export type SourceAt = {readonly file: string; readonly line: number; readonly column: number}

export type DesignAt = {readonly fileKey: string; readonly nodeId: string}

const PLACE_PARTS = 3

const FROM_THE_RIGHT = -2

const NOT_A_PLACE = null

export const figmaEditorUrl = (ref: DesignRef): string =>
  `https://www.figma.com/design/${encodeURIComponent(ref.file)}/x?node-id=${encodeURIComponent(ref.node.replaceAll(':', '-'))}`

export const readSourcePlace = (key: string | null): SourceAt | null => {
  if (key === null) return NOT_A_PLACE
  const parts = key.split(':')
  if (parts.length < PLACE_PARTS) return NOT_A_PLACE
  const [line, column] = parts.slice(FROM_THE_RIGHT).map((part) => Number.parseInt(part, 10))
  const file = parts.slice(0, FROM_THE_RIGHT).join(':')
  if (file === '' || line === undefined || column === undefined) return NOT_A_PLACE
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(column)) return NOT_A_PLACE
  return {file, line, column}
}

export const readDesignPlace = (ref: DesignRef | null, node: string): DesignAt | null =>
  ref === null ? NOT_A_PLACE : {fileKey: ref.file, nodeId: node}

export const sayPlace = (place: SourceAt): string => `${place.file}:${String(place.line)}:${String(place.column)}`
