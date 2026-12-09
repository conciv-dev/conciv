import {startLogger} from '@internal/log/server'
import type {DrainContext} from 'evlog'
import type {Engine} from '@conciv/backend/start'
import {projectLogs} from '@conciv/home/log-settings'
import type {ConcivConfig, EffectiveLogs} from '@conciv/types/config-types'

export type HostLog = {readonly current: () => EffectiveLogs}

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

function applyHostLog(logs: EffectiveLogs, drain?: (context: DrainContext) => void): void {
  startLogger(logs.level, {
    env: {service: HOST_SERVICE},
    redact: logs.redact,
    drain,
  })
}

export function startHostLog(options: ConcivConfig, root: string): HostLog {
  applyHostLog(readHostLogs(options, root))
  return {current: () => readHostLogs(options, root)}
}

export function drainHostLogToEngine(options: ConcivConfig, root: string, engine: Engine): Engine {
  const draining = {current: true}
  const drainWhileRunning = (context: DrainContext): void => {
    if (draining.current) engine.logs.drain(context)
  }
  const drainTo = (logs: EffectiveLogs): void => {
    if (draining.current) applyHostLog(logs, drainWhileRunning)
  }
  drainTo(readHostLogs(options, root))
  engine.logs.changes(() => drainTo(engine.logs.current()))
  return {
    ...engine,
    stop: async () => {
      draining.current = false
      await engine.stop()
    },
  }
}
