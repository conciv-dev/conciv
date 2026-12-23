import {mkdirSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const DESIGN_FOLDER = 'conciv-design'

const UNNAMEABLE = /[^\w.@]+/gu

const EDGES = /^-+|-+$/gu

const DASH = '-'

const NAMELESS = 'unnamed'

const readFolderName = (named: string): string => {
  const spelled = named.replaceAll(UNNAMEABLE, DASH).replaceAll(EDGES, '')
  return spelled === '' ? NAMELESS : spelled
}

export const designFolder = (of: string): string => join(tmpdir(), DESIGN_FOLDER, of)

export const emptyStoreFolder = (input: {readonly of: string; readonly named: string}): string => {
  const folder = join(designFolder(input.of), readFolderName(input.named))
  rmSync(folder, {recursive: true, force: true})
  mkdirSync(folder, {recursive: true})
  return folder
}
