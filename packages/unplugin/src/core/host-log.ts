import {startLogger} from '@conciv/errors'
import {log} from 'evlog'
import {projectLogs} from '@conciv/home/log-settings'
import type {ConcivConfig, EffectiveLogs} from '@conciv/types/config-types'

export type HostLog = {readonly current: () => EffectiveLogs}

const HOST_SERVICE = 'conciv-unplugin'

type HostFields = Readonly<Record<string, unknown>>

export const hostLog = {
  warn: (fields: HostFields): void => log.warn({service: HOST_SERVICE, ...fields}),
  error: (fields: HostFields): void => log.error({service: HOST_SERVICE, ...fields}),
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
    env: {service: HOST_SERVICE},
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
  return {current: () => readHostLogs(options, root)}
}
