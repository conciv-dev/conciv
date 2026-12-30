import {z} from 'zod'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {concivStateDir} from './state-dir.js'
import {concivHome} from './registry/home-db.js'
import {effectiveLogs, type EffectiveLogs, type LogChoice, readLogEnv} from '@conciv/types/config-types'

const SavedSettingsSchema = z.record(z.string(), z.unknown()).catch({})

export type LogFolders = {readonly home: string; readonly stateDir: string | undefined}

export type LogSources = {readonly env: LogChoice; readonly config: LogChoice}

function readSavedSettings(folder: string | undefined): Record<string, unknown> {
  if (folder === undefined) return {}
  try {
    return SavedSettingsSchema.parse(JSON.parse(readFileSync(join(folder, 'settings', 'conciv.json'), 'utf8')))
  } catch {
    return {}
  }
}

export function savedLogs(sources: LogSources, folders: LogFolders): EffectiveLogs {
  return effectiveLogs({
    ...sources,
    project: readSavedSettings(folders.stateDir),
    global: readSavedSettings(folders.home),
  })
}

export type ProjectLogsOptions = {
  readonly root: string | undefined
  readonly stateRoot?: string | undefined
  readonly homeDir?: string | undefined
  readonly config?: LogChoice | undefined
  readonly env: NodeJS.ProcessEnv
}

export function projectLogs(options: ProjectLogsOptions): EffectiveLogs {
  const stateRoot = options.stateRoot ?? options.env['CONCIV_STATE_ROOT'] ?? options.root
  return savedLogs(
    {env: readLogEnv(options.env), config: options.config ?? {}},
    {
      home: concivHome({homeDir: options.homeDir, env: options.env}),
      stateDir: stateRoot === undefined ? undefined : concivStateDir(stateRoot),
    },
  )
}
