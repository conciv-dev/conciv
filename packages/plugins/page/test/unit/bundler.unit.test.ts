import {Effect} from 'effect'
import {makePageHooks} from '../../src/bundler.js'
import {assert, describe, expect, it} from 'vitest'

describe('the page plugin in a host script', () => {
  it('imports the bippy install once after the prologue and serves it as a virtual module', () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const pageHooks = makePageHooks({
          appRoot: () => Effect.succeed('/src'),
          bippy: () => Effect.succeed('/node_modules/bippy/dist/index.js'),
        })
        const id = '/src/main.tsx'
        const body = 'import "./app.js"'
        const directives = `'use client'; "use strict"`
        const code = `${directives}\n${body}`
        const transformed = yield* pageHooks.transform(code, id)
        assert(transformed)
        const specifier = /import "([^"]+)";/u.exec(transformed.code)?.[1]
        assert(specifier)
        const install = `import "${specifier}";`
        expect(transformed.code).toBe(`${directives};${install}\n${body}`)
        expect(transformed.map.sourcesContent).toEqual([code])
        expect(transformed.map.mappings).not.toBe('')
        expect(yield* pageHooks.transform(transformed.code, id)).toBeNull()
        expect((yield* pageHooks.transform(body, id))?.code).toBe(install + body)
        const hashbang = '#!/usr/bin/env node'
        expect((yield* pageHooks.transform(hashbang, id))?.code).toBe(`${hashbang}\n${install}`)
        const resolved = yield* pageHooks.resolveId(specifier)
        assert(resolved)
        const source = yield* pageHooks.load(resolved)
        expect(source).toContain('/node_modules/bippy/dist/index.js')
        expect(source).toContain('The React DevTools hook is unavailable.')
        for (const skipped of [
          resolved,
          '/style.css',
          '/node_modules/app/index.js',
          '/src/app.ts?raw',
          'virtual:app.js',
          '/outside-the-app/main.tsx',
        ]) {
          expect(yield* pageHooks.transform(code, skipped)).toBeNull()
        }
      }),
    ))
})
