import {describe, expect, it} from 'vitest'
import {join} from 'node:path'
import {
  addPrelude,
  asInlineBlock,
  inlineHalfPath,
  withInlinedSource,
  withRuntimeImport,
} from '../../src/core/prelude.js'

describe('prepending a plugin half to a module the app loads', () => {
  const HOOKS = 'virtual:conciv-hooks/app'
  const injected = `import ${JSON.stringify(HOOKS)}\n`

  it('lands after the whole directive prologue, keeps a hashbang first, and prepends once', () => {
    expect(withRuntimeImport('export const a = 1\n', HOOKS)).toBe(`${injected}export const a = 1\n`)

    expect(withRuntimeImport("'use client'\nexport const a = 1\n", HOOKS)).toBe(
      `'use client'\n${injected}export const a = 1\n`,
    )

    expect(withRuntimeImport("// a note\n'use client'\nexport const a = 1\n", HOOKS)).toBe(
      `// a note\n'use client'\n${injected}export const a = 1\n`,
    )

    expect(withRuntimeImport("/* a note */\n'use client'\nexport const a = 1\n", HOOKS)).toBe(
      `/* a note */\n'use client'\n${injected}export const a = 1\n`,
    )

    expect(withRuntimeImport("'use client'\n'use strict'\nexport const a = 1\n", HOOKS)).toBe(
      `'use client'\n'use strict'\n${injected}export const a = 1\n`,
    )

    expect(withRuntimeImport("'use client';import {a} from './a.js'\n", HOOKS)).toBe(
      `'use client';\n${injected}import {a} from './a.js'\n`,
    )

    expect(withRuntimeImport("#!/usr/bin/env node\n'use client'\nexport const a = 1\n", HOOKS)).toBe(
      `#!/usr/bin/env node\n'use client'\n${injected}export const a = 1\n`,
    )

    expect(withRuntimeImport('#!/usr/bin/env node\nexport const a = 1\n', HOOKS)).toBe(
      `#!/usr/bin/env node\n${injected}export const a = 1\n`,
    )

    expect(withRuntimeImport("'a' + 'b'\nexport const a = 1\n", HOOKS)).toBe(
      `${injected}'a' + 'b'\nexport const a = 1\n`,
    )

    const once = withRuntimeImport("'use client'\nexport const a = 1\n", HOOKS)

    expect(withRuntimeImport(once, HOOKS)).toBe(once)

    expect(addPrelude("'use client'\nexport const a = 1\n", ['first', 'second'])).toBe(
      `'use client'\nimport "first"\nimport "second"\nexport const a = 1\n`,
    )

    const source = 'globalThis.__half = 1\n'
    const inlined = withInlinedSource("'use client'\nexport const a = 1\n", source)

    expect(inlined).toBe(`'use client'\n${source}export const a = 1\n`)
    expect(withInlinedSource(inlined, source)).toBe(inlined)
    expect(withInlinedSource('export const a = 1\n', '')).toBe('export const a = 1\n')
    expect(withInlinedSource('export const a = 1\n', 'globalThis.__half = 1')).toBe(`${source}export const a = 1\n`)

    expect(asInlineBlock('var e = 1\n')).toBe(
      ['{', 'const runConcivHooks = () => {', 'var e = 1', '}', 'runConcivHooks()', '}', ''].join('\n'),
    )
    expect(asInlineBlock('')).toBe('')
    expect(inlineHalfPath(join('plugin', 'dist', 'runtime-entry.js'))).toBe(
      join('plugin', 'dist', 'runtime-entry.inline.js'),
    )
  })
})
