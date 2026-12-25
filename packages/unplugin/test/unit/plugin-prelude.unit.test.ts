import {join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {pluginPreludes} from '../../src/core/plugin-prelude.js'

describe('the text a plugin produces for the page', () => {
  const fixture = (name: string) => join(import.meta.dirname, '..', 'fixtures', 'plugins', name)

  test.for([
    {kind: 'an import statement, which the served classic script cannot parse', plugin: 'bad-prelude', says: 'imports'},
    {
      kind: 'a dynamic import of a bare specifier, which no browser resolves',
      plugin: 'bare-import',
      says: 'which a browser cannot resolve',
    },
    {kind: 'text that does not parse on its own', plugin: 'broken-prelude', says: 'not valid javascript'},
  ])('is refused, naming the plugin, when it carries $kind', async ({plugin, says}) => {
    const refused = pluginPreludes({plugins: [fixture(plugin)]}, process.cwd())

    await expect(refused).rejects.toThrowError(says)
    await expect(refused).rejects.toThrowError(plugin)
  })

  test('is collected pre before post, and not at all from a plugin the config removes', async () => {
    const collected = await pluginPreludes(
      {plugins: [fixture('late'), fixture('plain'), fixture('early')]},
      process.cwd(),
    )
    const withoutEarly = await pluginPreludes({plugins: [fixture('early'), `-${fixture('early')}`]}, process.cwd())

    expect(collected.join('\n')).toContain("(window.__concivPreludeOrder ??= []).push('early')")
    expect(collected.findIndex((text) => text.includes("push('early')"))).toBeLessThan(
      collected.findIndex((text) => text.includes("push('late')")),
    )
    expect(withoutEarly.join('\n')).not.toContain('__concivPreludeOrder')
  })
})
