import {startStderrLog} from '@internal/log/server'
import {projectLogs} from '@conciv/home/log-settings'

export function startTryLog(workspace: string | undefined): void {
  const logs = projectLogs({root: workspace, env: process.env})
  startStderrLog('conciv-try', logs.level, logs.redact)
}
