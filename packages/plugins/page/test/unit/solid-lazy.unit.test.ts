import {fileURLToPath} from 'node:url'
import {readFile} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'
import {dirname, relative, resolve} from 'node:path'

describe('loading the Solid introspector only on a Solid page', () => {
  const dist = fileURLToPath(new URL('../../dist/', import.meta.url))
  const staticImport = /(?:from|import)\s*['"](\.[^'"]+)['"]/g
  const hook = 'afterCreateOwner'

  const eagerModules = async (entry: string): Promise<Map<string, string>> => {
    const reached = new Map<string, string>()
    const queue = [entry]
    while (queue.length > 0) {
      const file = queue.pop()
      if (file === undefined || reached.has(file)) continue
      const source = await readFile(file, 'utf8').catch(() => null)
      if (source === null) continue
      reached.set(file, source)
      for (const [, specifier] of source.matchAll(staticImport)) {
        if (specifier !== undefined) queue.push(resolve(dirname(file), specifier))
      }
    }
    return reached
  }

  it('keeps the Solid folder out of the widget entry a React page loads', async () => {
    const reached = await eagerModules(resolve(dist, 'builtins.js'))
    const paths = [...reached.keys()].map((file) => relative(dist, file))

    expect(paths).toEqual(expect.arrayContaining(['builtins.js', 'renderer.js', 'operations.js', 'framework.js']))
    expect(paths.filter((path) => path.startsWith('solid/'))).toEqual([])
    expect([...reached].filter(([, source]) => source.includes(hook)).map(([file]) => relative(dist, file))).toEqual([])
  })
})
