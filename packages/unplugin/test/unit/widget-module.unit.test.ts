import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import {
  PRELUDE_ROUTE,
  loadWidgetModule,
  makePreludeBundleReader,
  resolveWidgetModule,
} from '../../src/core/widget-module.js'

describe('the prelude the page runs before its framework', () => {
  it("is the iife the package publishes, concatenated verbatim and called through the global that file declares, carrying the real magic-link read, a plugin's own text before the widget starts, and naming the widget only as the argument of import()", () => {
    const moduleStatement = /\bimport\b(?!\s*[(.])|\bexport\b|\brequire\s*\(/
    const widgetEntry = fileURLToPath(import.meta.resolve('@conciv/app'))
    const resolved = resolveWidgetModule(PRELUDE_ROUTE)
    if (resolved === null) throw new Error(`${PRELUDE_ROUTE} resolved to nothing`)
    const served = loadWidgetModule(resolved, {
      apiBase: 'http://127.0.0.1:24170',
      embedEntry: widgetEntry,
      logRedact: false,
      preludeBundle: makePreludeBundleReader(),
      pluginPreludes: ['window.__concivPluginRan = true'],
    })
    if (served === null) throw new Error(`${PRELUDE_ROUTE} loaded nothing`)

    expect(served).not.toMatch(moduleStatement)
    expect([...served.matchAll(/import\(([^)]*)\)/g)].map(([, specifier]) => specifier)).toEqual([
      JSON.stringify(widgetEntry),
    ])
    expect(served.split(widgetEntry)).toHaveLength(2)

    const published = readFileSync(new URL('../../dist/core/prelude.iife.js', import.meta.url), 'utf8')
    expect(published).not.toMatch(moduleStatement)
    expect(served).toContain(published)

    const declaredGlobal = /\bvar (\w+) = \(function\(/.exec(published)?.[1]
    expect(declaredGlobal).toMatch(/^\w+$/)
    expect(served).toContain(`${declaredGlobal}.startConcivPrelude({`)

    expect(served).toContain('consumeMagicLinkCode')
    expect(served).toContain('__NA')
    expect(served).toContain('window.__CONCIV_API_BASE__ ??= start.apiBase')
    expect(served).toContain('apiBase: "http://127.0.0.1:24170"')
    expect(served.indexOf('window.__concivPluginRan = true')).toBeLessThan(
      served.indexOf(`${declaredGlobal}.startConcivPrelude({`),
    )
  })
})
