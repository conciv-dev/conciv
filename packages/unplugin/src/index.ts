import {log} from 'evlog'
import {createUnplugin, type UnpluginInstance, type UnpluginOptions} from 'unplugin'
import type {Engine} from '@conciv/backend'
import type {ConcivConfig, EffectiveLogs} from '@conciv/types/config-types'
import {makeEngineBooter, type Builtins} from './core/boot.js'
import {CONCIV_DEFAULT_PORT, WIDGET_START_SPECIFIER, chooseEnginePort} from './core/nextjs.js'
import {makeViteHook} from './core/vite.js'
import {isScriptModule, makePluginBundlerHooks} from './core/plugin-bundlers.js'
import {isAppModule, preludeSpecifiers, withRuntimeImport} from './core/prelude.js'
import {existsSync, mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {concivStateDir} from '@conciv/home/state-dir'
import {isEnginePort} from './core/widget-start.js'
import {widgetStarterPath} from './core/widget-module.js'
import {startHostLog} from './core/host-log.js'
import {causeFrom, unpluginErrors} from '@conciv/errors'

const STATE_GITIGNORE = ['*', '!.gitignore', '!settings/', '!settings/**', ''].join('\n')

function createStateDirNow(stateDir: string): void {
  mkdirSync(stateDir, {recursive: true})
  const ignoreFile = join(stateDir, '.gitignore')
  if (existsSync(ignoreFile)) return
  try {
    writeFileSync(ignoreFile, STATE_GITIGNORE, {flag: 'wx'})
  } catch (error) {
    log.error({message: 'could not write the state folder ignore file', action: 'unplugin', path: ignoreFile, error})
  }
}

function writeWidgetClient(
  root: string,
  client: {askedPort: number; port: number; logs: EffectiveLogs},
): string | undefined {
  const {askedPort, port, logs} = client
  if (!isEnginePort(port)) {
    log.error({
      message: 'the engine port must be an integer from 1 to 65535, so the page gets no widget',
      action: 'unplugin',
      port: String(port),
    })
    return undefined
  }
  const stateDir = concivStateDir(root)
  const path = join(stateDir, `widget-client.${String(askedPort)}.gen.js`)
  const source = [
    `import {startConcivWidget} from '${WIDGET_START_SPECIFIER}'`,
    `startConcivWidget(${String(port)}, ${JSON.stringify(logs.redact)})`,
    '',
  ].join('\n')
  try {
    createStateDirNow(stateDir)
    writeFileSync(path, source, 'utf8')
  } catch (error) {
    log.error({
      message: 'could not write the widget client, so the page gets no widget',
      action: 'unplugin',
      path,
      error,
    })
    return undefined
  }
  return path
}

export type {Builtins} from './core/boot.js'

type WatchingCompiler = {
  hooks: {
    watchRun: {tapPromise: (name: string, run: () => Promise<void>) => void}
    watchClose: {tap: (name: string, close: () => void) => void}
    shutdown: {tapPromise: (name: string, close: () => Promise<void>) => void}
  }
}

type ResolveAlias = Record<string, unknown> | ReadonlyArray<unknown> | false | undefined

type BundlerCompiler = WatchingCompiler & {
  context: string
  options: {mode?: string; resolve: {alias?: ResolveAlias}}
  webpack: {
    EntryPlugin: new (
      context: string,
      entry: string,
      options: {name: undefined},
    ) => {apply(compiler: BundlerCompiler): void}
  }
}

type EngineSlot =
  | {stage: 'idle'}
  | {stage: 'running'; engine: Promise<Engine>}
  | {stage: 'stopping'; stopped: Promise<void>}

function withAlias(alias: ResolveAlias, specifier: string, path: string): ResolveAlias {
  if (Array.isArray(alias)) return [...alias, {name: specifier, alias: path}]
  return {...alias, [specifier]: path}
}

function reportStartFailure(error: unknown): never {
  throw unpluginErrors.ENGINE_START_FAILED(causeFrom(error))
}

export function createConcivUnplugin(builtins: Builtins = {}): UnpluginInstance<ConcivConfig | undefined> {
  return createUnplugin<ConcivConfig | undefined>((options = {}) => {
    const hostLog = startHostLog(options, process.cwd())
    const askedPort = options.port ?? CONCIV_DEFAULT_PORT
    const state: {slot: EngineSlot} = {slot: {stage: 'idle'}}
    const startEngine = async (onPort: (port: number) => void): Promise<Engine> => {
      const slot = state.slot
      if (slot.stage === 'running') return slot.engine
      if (slot.stage === 'stopping') {
        await slot.stopped
        return startEngine(onPort)
      }
      const engine = chooseEnginePort(options.port, options.stateRoot ?? process.cwd())
        .then((port) => {
          onPort(port)
          return makeEngineBooter({...options, port}, process.cwd(), builtins)()
        })
        .catch(reportStartFailure)
      state.slot = {stage: 'running', engine}
      return engine
    }
    const stopEngine = async (): Promise<void> => {
      const slot = state.slot
      if (slot.stage === 'idle') return
      if (slot.stage === 'stopping') return slot.stopped
      const stopped = slot.engine
        .then(
          (engine) => engine.stop(),
          () => undefined,
        )
        .catch((error: unknown) => log.error({message: 'stopping the engine failed', action: 'unplugin', error}))
        .then(() => {
          state.slot = {stage: 'idle'}
        })
      state.slot = {stage: 'stopping', stopped}
      return stopped
    }
    const serveWidgetInDevelopment = (compiler: BundlerCompiler) => {
      if (options.enabled === false || (compiler.options.mode ?? 'production') === 'production') return
      const client =
        options.widget === false
          ? undefined
          : writeWidgetClient(compiler.context, {askedPort, port: askedPort, logs: hostLog.current()})
      compiler.hooks.watchRun.tapPromise('conciv', async () => {
        await startEngine((port) => {
          if (
            client === undefined ||
            writeWidgetClient(compiler.context, {askedPort, port, logs: hostLog.current()}) !== undefined
          )
            return
          throw unpluginErrors.WIDGET_CLIENT_NOT_REWRITTEN({port})
        })
      })
      compiler.hooks.watchClose.tap('conciv', stopEngine)
      compiler.hooks.shutdown.tapPromise('conciv', stopEngine)
      if (client === undefined) return
      compiler.options.resolve.alias = withAlias(
        compiler.options.resolve.alias,
        WIDGET_START_SPECIFIER,
        widgetStarterPath(),
      )
      new compiler.webpack.EntryPlugin(compiler.context, client, {name: undefined}).apply(compiler)
    }

    const [vite, serverGate] = makeViteHook(options, builtins)
    const claims = (id: string) => state.slot.stage === 'running' && isScriptModule(id)
    const prelude = options.enabled === false ? [] : preludeSpecifiers(options.plugins, process.cwd())
    const claimsPrelude = (id: string) => isAppModule(id, process.cwd())
    const addPrelude = async (code: string, id: string) => {
      if (!claimsPrelude(id)) return null
      const injected = (await prelude).reduce(withRuntimeImport, code)

      return injected === code ? null : injected
    }

    return [
      {
        name: 'conciv',

        vite: vite as UnpluginOptions['vite'],
        webpack: serveWidgetInDevelopment,
        rspack: serveWidgetInDevelopment,
        rollup: {},
        esbuild: {},
      },
      {
        name: 'conciv:plugins',
        transformInclude: claims,
        loadInclude: claims,
        ...makePluginBundlerHooks(() => (state.slot.stage === 'running' ? state.slot.engine : undefined)),
        vite: {apply: 'serve', enforce: 'pre', ...makePluginBundlerHooks(vite.api.engine)},
      },
      {
        name: 'conciv:prelude',
        transformInclude: claimsPrelude,
        transform: addPrelude,
        vite: {apply: 'serve', enforce: 'pre', transform: addPrelude},
      },
      {name: 'conciv:server-gate', vite: serverGate},
    ]
  })
}

export const unplugin: UnpluginInstance<ConcivConfig | undefined> = createConcivUnplugin()

export default unplugin
