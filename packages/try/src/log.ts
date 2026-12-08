import {startLogger} from '@conciv/errors'
import type {DrainContext} from 'evlog'
import {projectLogs} from '@conciv/home/log-settings'

export function writeEventToStderr({event}: DrainContext): void {
  process.stderr.write(`${JSON.stringify(event)}\n`)
}

export function startTryLog(workspace: string | undefined): void {
  const logs = projectLogs({root: workspace, env: process.env})
  startLogger(logs.level, {
    env: {service: 'conciv-try'},
    redact: logs.redact,
    pretty: false,
    silent: true,
    _suppressDrainWarning: true,
    drain: writeEventToStderr,
  })
}
