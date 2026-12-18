import {readFile, readdir} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'

describe('the machines', () => {
  it('has a signature for every machine the spec names', async () => {
    const machineFiles = async (root: URL) => {
      const folders = await readdir(root, {withFileTypes: true})
      const nested = folders
        .filter((entry) => entry.isDirectory())
        .map(async (entry) => readdir(new URL(`${entry.name}/`, root)))
      return (await Promise.all(nested)).flat().filter((file) => file.endsWith('-machine.ts'))
    }
    const found = await machineFiles(new URL('../../src/', import.meta.url))
    expect(found.toSorted()).toEqual([
      'anchor-machine.ts',
      'collapse-machine.ts',
      'delta-machine.ts',
      'elements-machine.ts',
      'hint-machine.ts',
      'key-machine.ts',
      'layout-machine.ts',
      'pin-machine.ts',
      'site-machine.ts',
      'token-machine.ts',
      'tree-machine.ts',
      'verdict-machine.ts',
      'widths-machine.ts',
    ])
  })

  it('keeps every machine free of effect and of services', async () => {
    const machineSources = async (root: URL) => {
      const folders = await readdir(root, {withFileTypes: true})
      const nested = folders
        .filter((entry) => entry.isDirectory())
        .map(async (entry) => {
          const folder = new URL(`${entry.name}/`, root)
          const files = (await readdir(folder)).filter((file) => file.endsWith('-machine.ts'))
          return Promise.all(files.map(async (file) => ({file, text: await readFile(new URL(file, folder), 'utf8')})))
        })
      return (await Promise.all(nested)).flat()
    }
    const sources = await machineSources(new URL('../../src/', import.meta.url))
    const importing = sources.filter(({text}) => text.includes("from 'effect'") || text.includes('../services/'))
    expect(importing).toEqual([])
  })
})
