import {plainLog, type PlainLog} from '@internal/log'
import {eventWrite, startEvlogConsole} from '@internal/log/server'
import type {Engine} from '@conciv/backend/start'
import {projectLogs} from '@conciv/home/log-settings'
import type {ConcivConfig, EffectiveLogs} from '@conciv/types/config-types'

export type HostLog = {
  readonly log: PlainLog
  readonly current: () => EffectiveLogs
  readonly drainTo: (engine: Engine) => Engine
}

const HOST_SERVICE = 'conciv-unplugin'

export function readHostLogs(options: ConcivConfig, root: string): EffectiveLogs {
  return projectLogs({
    root,
    stateRoot: options.stateRoot,
    homeDir: options.homeDir,
    config: {level: options.logLevel, redact: options.logRedact},
    env: process.env,
  })
}

export function startHostLog(options: ConcivConfig, root: string): HostLog {
  startEvlogConsole({silent: false})
  const draining: {engine: Engine | undefined} = {engine: undefined}
  const current = (): EffectiveLogs => readHostLogs(options, root)
  const write = eventWrite({
    service: HOST_SERVICE,
    logs: () => draining.engine?.logs.current() ?? current(),
    drain: (context) => draining.engine?.logs.drain(context),
  })
  return {
    log: plainLog(write),
    current,
    drainTo: (engine) => {
      draining.engine = engine
      return {
        ...engine,
        stop: async () => {
          if (draining.engine === engine) draining.engine = undefined
          await engine.stop()
        },
      }
    },
  }
}
