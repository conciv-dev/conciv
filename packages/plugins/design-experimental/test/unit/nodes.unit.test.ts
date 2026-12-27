import {readFile, readdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'

describe('the node model', () => {
  it('declares every field, leaving unknown only to the pasted document', async () => {
    const sources = async (directory: URL): Promise<readonly URL[]> => {
      const entries = await readdir(directory, {withFileTypes: true})
      const found = entries.map(async (entry) => {
        const child = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, directory)
        return entry.isDirectory() ? await sources(child) : [child]
      })
      return (await Promise.all(found)).flat()
    }
    const field = /^\s*(readonly )?[A-Za-z_][A-Za-z0-9_]*\??: unknown/
    const root = new URL('../../src/', import.meta.url)
    const boundary = fileURLToPath(new URL('tools/schemas.ts', root))
    const files = (await sources(root)).filter((file) => fileURLToPath(file) !== boundary)
    const read = files.map(async (file) => {
      const text = await readFile(file, 'utf8')
      const lines = text.split('\n').filter((line) => field.test(line))
      return lines.length === 0
        ? undefined
        : `${fileURLToPath(file).slice(fileURLToPath(root).length)}: ${lines[0]?.trim()}`
    })
    expect((await Promise.all(read)).filter((file) => file !== undefined)).toEqual([])
  })
})
