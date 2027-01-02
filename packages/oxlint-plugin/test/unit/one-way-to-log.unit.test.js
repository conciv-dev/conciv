import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/one-way-to-log.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({cwd: '/repo'})
const options = [
  {
    engineFiles: ['packages/backend-*/src/**'],
    consoleFiles: ['packages/cli/src/run.ts'],
    browserFiles: ['packages/client/**', 'packages/plugins/*/src/**/*.tsx'],
    pluginFiles: ['packages/plugins/*/src/**'],
    outsideUnits: {
      'packages/backend-defaults/src/db/**': 'drizzle queries log nothing',
      'packages/backend-defaults/src/engine/config.ts#resolveConfig': 'reads the config before any engine runtime',
    },
  },
]
const source = '/repo/packages/frontend-defaults/src/app.ts'
const engine = '/repo/packages/backend-defaults/src/engine/app.ts'
const effect = "import {Effect, Logger, References} from 'effect'\n"

tester.run('one-way-to-log', rule, {
  valid: [
    {
      name: 'the Log API',
      code: "import {Log} from '@internal/log/effect'\nLog.info('started', {port})",
      filename: engine,
      options,
    },
    {name: 'an Effect that is not a log call', code: `${effect}Effect.map(read, size)`, filename: engine, options},
    {name: 'a bare runner outside engine files', code: `${effect}Effect.runPromise(read)`, filename: source, options},
    {name: 'a runtime runner in engine files', code: 'runtime.runPromise(read)', filename: engine, options},
    {
      name: 'a runner on a ManagedRuntime outside engine files',
      code: "import {ManagedRuntime} from 'effect'\nconst managed = ManagedRuntime.make(layer)\nmanaged.runPromise(read)",
      filename: source,
      options,
    },
    {
      name: 'a bare runner in a file listed outside units',
      code: `${effect}Effect.runPromise(query)`,
      filename: '/repo/packages/backend-defaults/src/db/read-model.ts',
      options,
    },
    {
      name: 'a bare runner in the one function listed outside units',
      code: `${effect}export function resolveConfig() {\n  const read = () => Effect.runSync(env)\n  return Effect.runSync(env)\n}`,
      filename: '/repo/packages/backend-defaults/src/engine/config.ts',
      options,
    },
    {
      name: 'a bare runner in a browser file of an engine package',
      code: `${effect}Effect.runFork(follow)`,
      filename: '/repo/packages/client/src/a.ts',
      options: [{...options[0], engineFiles: ['packages/**']}],
    },
    {
      name: 'constant messages',
      code: "import {Log} from '@internal/log/effect'\nimport {log} from 'evlog'\nLog.warn('a job could not reach its session', {jobId})\nlog.info({message: `the engine started`})\nctx.log.error({message: 'the canvas failed to open', error})\nlog.info({message: ok ? 'an act ran' : 'an act failed'})\nlog.info({action: 'start'})",
      filename: source,
      options,
    },
    {
      name: 'a log object that is not the log package',
      code: 'const log = makeLogger()\nlog.info(message)',
      filename: engine,
      options,
    },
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
      name: 'a runner whose promise is awaited, returned, chained or kept, and a line logged from a callback',
      code: "async function stop() {\n  await runtime.runUnit('engine.stop', work)\n  return runtime.runOwnUnit('engine.stop', work)\n}\nruntime.runInCurrentUnit(query).then(done, failed)\nconst exit = runtime.runUnitExit('tool.call', work)\nruntime.logInUnit('chat.turn', Log.error('a run failed', {cause}))",
      filename: engine,
      options,
    },
    {
      name: "evlog's log as a type in engine files",
      code: "import type {log} from 'evlog'\nimport {createError, type log as Plain} from 'evlog'",
      filename: engine,
      options,
    },
    {
      name: "evlog's log in a host process",
      code: "import {log} from 'evlog'\nlog.info({message: 'the CLI started'})",
      filename: '/repo/packages/cli/src/a.ts',
      options,
    },
    {
      name: 'the client entry in a browser file',
      code: "import {startWidgetLog} from '@internal/log/client'",
      filename: '/repo/packages/client/src/a.ts',
      options,
    },
    {
      name: "evlog's page-wide config outside browser files",
      code: "import {initLogger} from 'evlog'\nimport {initLog} from 'evlog/client'\ninitLogger({})\ninitLog({})",
      filename: '/repo/packages/cli/src/a.ts',
      options,
    },
    {
      name: "evlog/client's log in a listed console file",
      code: "import {log} from 'evlog/client'",
      filename: '/repo/packages/cli/src/run.ts',
      options,
    },
    {
      name: 'other evlog exports in a browser file',
      code: "import {createDrainPipeline} from 'evlog/pipeline'\nimport * as evlog from 'evlog'\nevlog.createError({message})",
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
      name: 'the context and exit runners in engine files',
      code: `${effect}Effect.runForkWith(context)(work)\nEffect.runPromiseWith(context)(work)\nEffect.runPromiseExit(work)\nEffect.runPromiseExitWith(context)(work)\nEffect.runSyncWith(context)(work)\nEffect.runSyncExit(work)\nEffect.runSyncExitWith(context)(work)\nEffect.runCallbackWith(context)(work)`,
      filename: engine,
      options,
      errors: [
        {messageId: 'bareRun', data: {name: 'Effect.runForkWith'}},
        {messageId: 'bareRun', data: {name: 'Effect.runPromiseWith'}},
        {messageId: 'bareRun', data: {name: 'Effect.runPromiseExit'}},
        {messageId: 'bareRun', data: {name: 'Effect.runPromiseExitWith'}},
        {messageId: 'bareRun', data: {name: 'Effect.runSyncWith'}},
        {messageId: 'bareRun', data: {name: 'Effect.runSyncExit'}},
        {messageId: 'bareRun', data: {name: 'Effect.runSyncExitWith'}},
        {messageId: 'bareRun', data: {name: 'Effect.runCallbackWith'}},
      ],
    },
    {
      name: 'runners on a ManagedRuntime the file makes, in engine files',
      code: "import {ManagedRuntime} from 'effect'\nimport * as Managed from 'effect/ManagedRuntime'\nconst managed = ManagedRuntime.make(layer)\nconst other = Managed.make(layer)\nmanaged.runFork(work)\nother.runPromiseExit(work)",
      filename: engine,
      options,
      errors: [
        {messageId: 'bareRun', data: {name: 'managed.runFork'}},
        {messageId: 'bareRun', data: {name: 'other.runPromiseExit'}},
      ],
    },
    {
      name: 'a bare runner in another function of a file with one function listed outside units',
      code: `${effect}export function resolveConfig() {\n  return 1\n}\nconst later = () => Effect.runPromise(work)`,
      filename: '/repo/packages/backend-defaults/src/engine/config.ts',
      options,
      errors: [{messageId: 'bareRun', data: {name: 'Effect.runPromise'}}],
    },
    {
      name: 'console in product code',
      code: "console.error('failed', error)",
      filename: '/repo/apps/site/src/lib/mount.ts',
      options,
      errors: [{messageId: 'console'}],
    },
    {
      name: "evlog's page-wide config in a browser file",
      code: "import {initLogger} from 'evlog'\nimport {initLog as start} from 'evlog/client'\nimport * as evlog from 'evlog'\nevlog.initLogger({})",
      filename: '/repo/packages/client/src/a.ts',
      options,
      errors: [
        {messageId: 'initInBrowser', data: {name: 'initLogger'}},
        {messageId: 'initInBrowser', data: {name: 'initLog'}},
        {messageId: 'initInBrowser', data: {name: 'initLogger'}},
      ],
    },
    {
      name: 'the server entry in a browser file',
      code: "import {startLogger} from '@internal/log/server'",
      filename: '/repo/packages/client/src/a.ts',
      options,
      errors: [{messageId: 'serverInBrowser'}],
    },
    {
      name: 'messages that hold data',
      code: "import {Log} from '@internal/log/effect'\nimport {log} from 'evlog'\nimport {Log as PluginLog} from '@conciv/backend-plugin-api/effect'\nLog.warn(`Job ${id} could not reach its session`)\nlog.error({message})\nctx.log.warn({message: error.message, cause})\ncapture.log.info({message: `[ai] ${message}`})\nlog[level](message)",
      filename: engine,
      options,
      errors: [
        {messageId: 'plainLogInEngine'},
        {messageId: 'dataInMessage'},
        {messageId: 'dataInMessage'},
        {messageId: 'dataInMessage'},
        {messageId: 'dataInMessage'},
        {messageId: 'dataInMessage'},
      ],
    },
    {
      name: 'a runner whose promise is dropped',
      code: "void runtime.runUnit('chat.turn', Log.error('a run failed', {cause}))\nvoid deps.runtime.runOwnUnit('engine.stop', work)\nunits.runInCurrentUnit(query)\nruntime?.runUnitExit('tool.call', work)",
      filename: engine,
      options,
      errors: [
        {messageId: 'discardedRun', data: {name: 'runUnit'}},
        {messageId: 'discardedRun', data: {name: 'runOwnUnit'}},
        {messageId: 'discardedRun', data: {name: 'runInCurrentUnit'}},
        {messageId: 'discardedRun', data: {name: 'runUnitExit'}},
      ],
    },
    {
      name: "evlog's log in engine files",
      code: "import {log} from 'evlog'\nimport {createError, log as plain} from 'evlog'",
      filename: engine,
      options,
      errors: [{messageId: 'plainLogInEngine'}, {messageId: 'plainLogInEngine'}],
    },
    {
      name: "evlog's page log in a browser file, and evlog/client's outside a console file",
      code: "import {log} from 'evlog'\nimport {log as print} from 'evlog/client'",
      filename: '/repo/packages/client/src/a.ts',
      options,
      errors: [{messageId: 'pageLogInBrowser'}, {messageId: 'pageLogInBrowser'}],
    },
    {
      name: 'the log package in a plugin',
      code: "import {Log} from '@internal/log/effect'",
      filename: '/repo/packages/plugins/page/src/page.ts',
      options,
      errors: [{messageId: 'logInPlugin', data: {source: '@internal/log/effect'}}],
    },
  ],
})

const dotCwd = '/Users/someone/.herdr/worktrees/aidx/a-branch'
const dotTester = new RuleTester({cwd: dotCwd})

dotTester.run('one-way-to-log in a checkout under a dot directory', rule, {
  valid: [
    {
      name: 'the Log API in an engine file',
      code: "import {Log} from '@internal/log/effect'\nLog.info('started', {port})",
      filename: `${dotCwd}/packages/backend-defaults/src/engine/app.ts`,
      options,
    },
  ],
  invalid: [
    {
      name: 'a bare runner in an engine file',
      code: `${effect}Effect.runPromise(read)`,
      filename: `${dotCwd}/packages/backend-defaults/src/engine/app.ts`,
      options,
      errors: [{messageId: 'bareRun'}],
    },
  ],
})
