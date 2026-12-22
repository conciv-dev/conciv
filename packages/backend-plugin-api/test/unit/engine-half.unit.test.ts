// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {engineWithoutHooks} from '../../src/split/analyse.js'

describe('lifting a plugin\u2019s hooks out of its engine part', () => {
  it('drops the declaration, the bindings only it reached and the imports only they used, and keeps everything the engine still needs', () => {
    const source = [
      "import {Effect} from 'effect'",
      "import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'",
      "import {install, type Runtime} from './runtime.js'",
      "import {register} from './tools.js'",
      '',
      "const HANDLE = '__concivViewport'",
      '',
      'const started = () => install(HANDLE)',
      '',
      'export default Plugin.define({',
      "  id: 'viewport',",
      '  hooks: defineBundlerHook((ctx) => ctx.inject(() => void started())),',
      '  effect: (ctx) => Effect.sync(() => register(ctx)),',
      '})',
      '',
    ].join('\n')

    const engine = engineWithoutHooks(source, 'ts')

    expect(engine).toBeDefined()
    expect(engine).not.toContain('defineBundlerHook')
    expect(engine).not.toContain('./runtime.js')
    expect(engine).not.toContain('install')
    expect(engine).not.toContain('started')
    expect(engine).not.toContain('__concivViewport')
    expect(engine).toContain('import {Plugin} from "@conciv/backend-plugin-api/effect"')
    expect(engine).toContain("import {Effect} from 'effect'")
    expect(engine).toContain("import {register} from './tools.js'")
    expect(engine).toContain("id: 'viewport',")
    expect(engine).toContain('effect: (ctx) => Effect.sync(() => register(ctx)),')
    expect(engineWithoutHooks("export default {id: 'plain'}\n", 'ts')).toBeUndefined()
  })
})
