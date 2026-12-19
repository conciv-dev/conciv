import {readFile, readdir} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'

describe('the services', () => {
  it('has a tag for every service the spec names', async () => {
    const module = await import('../../src/services/index.js')
    expect(Object.keys(module).toSorted()).toEqual([
      'Anchor',
      'Bench',
      'Candidates',
      'Carrier',
      'Catalog',
      'Collapser',
      'DesignSource',
      'Drift',
      'Judge',
      'MappingStore',
      'Measurer',
      'Resolver',
      'ScorerFactory',
      'Solver',
      'Stabiliser',
      'Stamper',
      'Vocabulary',
    ])
  })

  it('reaches the browser only through the measurer', async () => {
    const services = new URL('../../src/services/', import.meta.url)
    const filesMentioning = async (files: readonly string[], words: readonly string[]) => {
      const read = files.map(async (file) => {
        const text = await readFile(new URL(file, services), 'utf8')
        return words.some((word) => text.includes(word)) ? file : undefined
      })
      return (await Promise.all(read)).filter((file) => file !== undefined)
    }
    const files = await readdir(services)
    const browserish = await filesMentioning(files, ['document', 'window', 'HTMLElement'])
    expect(browserish).toEqual(['measurer.ts'])
  })
})
