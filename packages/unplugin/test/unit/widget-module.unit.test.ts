import {describe, expect, it} from 'vitest'
import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'
import {PRELUDE_ROUTE, loadWidgetModule, resolveWidgetModule} from '../../src/core/widget-module.js'

describe('the prelude the page runs before its framework', () => {
  it('is self-contained text that names the widget only inside import(), and does the api base and the magic-link code before it waits for the DOM', () => {
    const widgetEntry = '/@fs/project/node_modules/@conciv/app/dist/index.js'
    const resolved = resolveWidgetModule(PRELUDE_ROUTE)
    if (resolved === null) throw new Error(`${PRELUDE_ROUTE} resolved to nothing`)
    const served = loadWidgetModule(resolved, {
      apiBase: 'http://127.0.0.1:24170',
      embedEntry: widgetEntry,
      logRedact: false,
    })
    if (served === null) throw new Error(`${PRELUDE_ROUTE} loaded nothing`)

    expect(served).not.toMatch(/\bimport\b(?!\s*[(.])|\bexport\b|\brequire\s*\(/)
    expect([...served.matchAll(/import\(([^)]*)\)/g)].map(([, specifier]) => specifier)).toEqual([
      JSON.stringify(widgetEntry),
    ])

    expect(served).toContain('window.__CONCIV_API_BASE__ ??= "http://127.0.0.1:24170"')
    expect(served.indexOf(JSON.stringify(MAGIC_LINK_PARAM))).toBeLessThan(served.indexOf('DOMContentLoaded'))
  })
})
