import {plainLog, type PlainLog} from '@internal/log'
import {stderrWrite} from '@internal/log/server'
import {projectLogs} from '@conciv/home/log-settings'

export function makeTryLog(workspace: string | undefined): PlainLog {
  const logs = projectLogs({root: workspace, env: process.env})
  return plainLog(stderrWrite('conciv-try', () => logs))
}
