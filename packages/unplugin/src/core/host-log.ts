import {startLogger} from '@conciv/errors'
import {projectLogs} from '@conciv/home/log-settings'
import type {Engine} from '@conciv/backend/start'
import type {ConcivConfig, EffectiveLogs} from '@conciv/types/config-types'

export type HostLog = {
  readonly current: () => EffectiveLogs
  readonly follow: (engine: Pick<Engine, 'logs'>) => void
}

export function readHostLogs(options: ConcivConfig, root: string): EffectiveLogs {
  return projectLogs({
    root,
    stateRoot: options.stateRoot,
    homeDir: options.homeDir,
    config: {level: options.logLevel, redact: options.logRedact},
    env: process.env,
  })
}

function applyHostLog(logs: EffectiveLogs): void {
  startLogger(logs.level, {
    env: {service: 'conciv-unplugin'},
    redact: logs.redact,
    pretty: false,
    silent: true,
    _suppressDrainWarning: true,
    drain: ({event}) => {
      process.stderr.write(`${JSON.stringify(event)}\n`)
    },
  })
}

export function startHostLog(options: ConcivConfig, root: string): HostLog {
  applyHostLog(readHostLogs(options, root))
  return {
    current: () => readHostLogs(options, root),
    follow: (engine) => {
      engine.logs.follow(applyHostLog)
    },
  }
}
