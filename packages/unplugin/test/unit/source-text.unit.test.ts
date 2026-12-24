import {describe, expect, it} from 'vitest'
import {addPrelude, asInlineBlock, withInlinedSource, withRuntimeImport} from '../../src/core/source-text.js'

describe('prepending a plugin\u2019s page hooks to a module the app loads', () => {
  const HOOKS = 'virtual:conciv-hooks/app'
  const BINDING = '__concivPageHooks10c645ab'
  const injected = `import * as ${BINDING} from ${JSON.stringify(HOOKS)}\nvoid ${BINDING}\n`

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

    const prelude = addPrelude("'use client'\nexport const a = 1\n", ['first', 'second'])

    expect(prelude).toMatch(
      /^'use client'\nimport \* as (\w+) from "first"\nvoid \1\nimport \* as (\w+) from "second"\nvoid \2\nexport const a = 1\n$/u,
    )
    expect(prelude).not.toContain('import "first"')

    const source = 'globalThis.__inlined = 1\n'
    const inlined = withInlinedSource("'use client'\nexport const a = 1\n", source)

    expect(inlined).toBe(`'use client'\n${source}export const a = 1\n`)
    expect(withInlinedSource(inlined, source)).toBe(inlined)
    expect(withInlinedSource('export const a = 1\n', '')).toBe('export const a = 1\n')
    expect(withInlinedSource('export const a = 1\n', 'globalThis.__inlined = 1')).toBe(`${source}export const a = 1\n`)

    expect(asInlineBlock('var e = 1\n')).toBe(
      ['{', 'const runConcivHooks = () => {', 'var e = 1', '}', 'runConcivHooks()', '}', ''].join('\n'),
    )
    expect(asInlineBlock('')).toBe('')
  })

  it('imports one half once however many times it is named, and never takes an identifier the module already declares', () => {
    const named = addPrelude('export const a = 1\n', ['first', 'second', 'first'])

    expect(named).toMatch(
      /^import \* as (\w+) from "first"\nvoid \1\nimport \* as (\w+) from "second"\nvoid \2\nexport const a = 1\n$/u,
    )

    const taken = `const ${BINDING} = 1\nexport const a = 1\n`
    const beside = withRuntimeImport(taken, HOOKS)

    expect(beside).toBe(`import * as ${BINDING}_ from ${JSON.stringify(HOOKS)}\nvoid ${BINDING}_\n${taken}`)
    expect(withRuntimeImport(beside, HOOKS)).toBe(beside)

    const twice = withRuntimeImport(`const ${BINDING} = 1\nconst ${BINDING}_ = 2\n`, HOOKS)

    expect(twice.startsWith(`import * as ${BINDING}__ from`)).toBe(true)

    const below = `export const a = 1\nimport * as ${BINDING} from ${JSON.stringify(HOOKS)}\n`

    expect(withRuntimeImport(below, HOOKS)).toBe(below)
  })
})
