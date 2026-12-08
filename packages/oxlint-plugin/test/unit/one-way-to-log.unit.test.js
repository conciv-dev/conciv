import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/one-way-to-log.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester()
const options = [
  {
    engineFiles: ['packages/backend-*/src/**'],
    consoleFiles: ['packages/cli/src/run.ts'],
    browserFiles: ['packages/client/**', 'packages/plugins/*/src/**/*.tsx'],
    pluginFiles: ['packages/plugins/*/src/**'],
  },
]
const source = '/repo/packages/frontend-defaults/src/app.ts'
const engine = '/repo/packages/backend-defaults/src/engine/app.ts'
const effect = "import {Effect, Logger, References} from 'effect'\n"

tester.run('one-way-to-log', rule, {
  valid: [
    {
      name: 'the Log API',
      code: "import {Log} from '@internal/log'\nLog.info('started', {port})",
      filename: engine,
      options,
    },
    {name: 'an Effect that is not a log call', code: `${effect}Effect.map(read, size)`, filename: engine, options},
    {name: 'a bare runner outside engine files', code: `${effect}Effect.runPromise(read)`, filename: source, options},
    {name: 'a runtime runner in engine files', code: 'runtime.runPromise(read)', filename: engine, options},
    {name: 'a local Effect object', code: 'const Effect = {log}\nEffect.log(1)', filename: engine, options},
    {name: 'a reference that is not a log one', code: `${effect}References.Scheduler`, filename: engine, options},
    {
      name: 'console in a test',
      code: "console.log('x')",
      filename: '/repo/packages/a/test/unit/a.unit.test.ts',
      options,
    },
    {
      name: 'console in a build script',
      code: "console.log('x')",
      filename: '/repo/packages/a/scripts/build.ts',
      options,
    },
    {name: 'console in a config file', code: "console.log('x')", filename: '/repo/packages/a/vite.config.ts', options},
    {
      name: 'console in a listed CLI file',
      code: "console.log('x')",
      filename: '/repo/packages/cli/src/run.ts',
      options,
    },
    {name: 'a local console', code: "const console = sink\nconsole.log('x')", filename: source, options},
    {
      name: 'the server entry in the engine',
      code: "import {unit} from '@internal/log/server'",
      filename: engine,
      options,
    },
    {
      name: 'the client entry in a browser file',
      code: "import {startWidgetLog} from '@internal/log/client'",
      filename: '/repo/packages/client/src/a.ts',
      options,
    },
  ],
  invalid: [
    {
      name: 'Effect log calls and annotations',
      code: `${effect}Effect.logError('failed', error)\nEffect.annotateLogs({id})\nEffect.withLogSpan('x')\nEffect.catch(Effect.logWarning)`,
      filename: source,
      options,
      errors: [
        {messageId: 'effectLog', data: {name: 'Effect.logError'}},
        {messageId: 'effectLog', data: {name: 'Effect.annotateLogs'}},
        {messageId: 'effectLog', data: {name: 'Effect.withLogSpan'}},
        {messageId: 'effectLog', data: {name: 'Effect.logWarning'}},
      ],
    },
    {
      name: 'Effect from its module path',
      code: "import * as Effect from 'effect/Effect'\nEffect.log('x')",
      filename: source,
      options,
      errors: [{messageId: 'effectLog'}],
    },
    {
      name: 'Logger and the log References',
      code: `${effect}Logger.layer([sink])\nReferences.MinimumLogLevel\nReferences.CurrentLogAnnotations`,
      filename: '/repo/packages/a/test/unit/a.unit.test.ts',
      options,
      errors: [{messageId: 'logger'}, {messageId: 'logReference'}, {messageId: 'logReference'}],
    },
    {
      name: 'bare runners in engine files',
      code: `${effect}Effect.runFork(work)\nEffect.runPromise(work)\nEffect.runSync(work)\nEffect.runCallback(work)\nwork.pipe(Effect.runPromise)`,
      filename: engine,
      options,
      errors: [
        {messageId: 'bareRun', data: {name: 'Effect.runFork'}},
        {messageId: 'bareRun', data: {name: 'Effect.runPromise'}},
        {messageId: 'bareRun', data: {name: 'Effect.runSync'}},
        {messageId: 'bareRun', data: {name: 'Effect.runCallback'}},
        {messageId: 'bareRun', data: {name: 'Effect.runPromise'}},
      ],
    },
    {
      name: 'console in product code',
      code: "console.error('failed', error)",
      filename: '/repo/apps/site/src/lib/mount.ts',
      options,
      errors: [{messageId: 'console'}],
    },
    {
      name: 'the server entry in a browser file',
      code: "import {startLogger} from '@internal/log/server'",
      filename: '/repo/packages/client/src/a.ts',
      options,
      errors: [{messageId: 'serverInBrowser'}],
    },
    {
      name: 'the log package in a plugin',
      code: "import {Log} from '@internal/log'",
      filename: '/repo/packages/plugins/page/src/page.ts',
      options,
      errors: [{messageId: 'logInPlugin', data: {source: '@internal/log'}}],
    },
  ],
})
