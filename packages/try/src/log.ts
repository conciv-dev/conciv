import {startLogger} from '@conciv/errors'
import {projectLogs} from '@conciv/home/log-settings'

export function startTryLog(workspace: string | undefined): void {
  const logs = projectLogs({root: workspace, env: process.env})
  startLogger(logs.level, {
    env: {service: 'conciv-try'},
    redact: logs.redact,
  })
}
