import {z} from 'zod'
import {HubAccessSchema} from './chat-types.js'

const TriggerPositionSchema = z.enum([
  'top-left',
  'top-right',
  'middle-left',
  'middle-right',
  'bottom-left',
  'bottom-right',
])

export type TriggerPosition = z.infer<typeof TriggerPositionSchema>

export const LogLevelSchema = z.enum(['off', 'error', 'warn', 'info', 'debug', 'trace'])
export type LogLevel = z.infer<typeof LogLevelSchema>

export function readLogLevel(sources: {
  readonly flag?: string | undefined
  readonly env?: string | undefined
  readonly config?: LogLevel | undefined
}): LogLevel {
  const named = [sources.flag, sources.env, sources.config].find((value) => value !== undefined && value !== '')
  const parsed = LogLevelSchema.safeParse(named)
  return parsed.success ? parsed.data : 'error'
}

export const LogRedactSchema = z.stringbool({
  truthy: ['true', 'yes', 'on', '1', 'y'],
  falsy: ['false', 'no', 'off', '0', 'n'],
  case: 'sensitive',
})

export function readLogRedact(sources: {
  readonly flag?: boolean | undefined
  readonly env?: string | undefined
  readonly config?: boolean | undefined
}): boolean {
  if (sources.flag !== undefined) return sources.flag
  const fromEnv = LogRedactSchema.safeParse(sources.env)
  if (fromEnv.success) return fromEnv.data
  return sources.config ?? false
}

export function readLogEnv(env: {
  readonly CONCIV_LOG_LEVEL?: string | undefined
  readonly CONCIV_LOG_REDACT?: string | undefined
}): LogChoice {
  return {
    level: LogLevelSchema.safeParse(env.CONCIV_LOG_LEVEL).data,
    redact: LogRedactSchema.safeParse(env.CONCIV_LOG_REDACT).data,
  }
}

export const LogSettingSourceSchema = z.enum(['env', 'project', 'global', 'config', 'default'])
export type LogSettingSource = z.infer<typeof LogSettingSourceSchema>

export const LogChoiceSchema = z.object({level: LogLevelSchema.optional(), redact: z.boolean().optional()})
export type LogChoice = z.infer<typeof LogChoiceSchema>

export const LogSettingsSchema = z.object({
  logLevel: LogLevelSchema.optional().catch(undefined),
  logRedact: z.boolean().optional().catch(undefined),
})

export const EffectiveLogsSchema = z.object({
  level: LogLevelSchema,
  redact: z.boolean(),
  from: z.object({level: LogSettingSourceSchema, redact: LogSettingSourceSchema}),
  config: LogChoiceSchema,
})
export type EffectiveLogs = z.infer<typeof EffectiveLogsSchema>

type Layer<Value> = {readonly from: LogSettingSource; readonly value: Value | undefined}

function firstSet<Value>(layers: readonly Layer<Value>[], fallback: Value): {from: LogSettingSource; value: Value} {
  for (const layer of layers) if (layer.value !== undefined) return {from: layer.from, value: layer.value}
  return {from: 'default', value: fallback}
}

export function effectiveLogs(sources: {
  readonly env: LogChoice
  readonly project: Readonly<Record<string, unknown>>
  readonly global: Readonly<Record<string, unknown>>
  readonly config: LogChoice
}): EffectiveLogs {
  const project = LogSettingsSchema.parse(sources.project)
  const global = LogSettingsSchema.parse(sources.global)
  const level = firstSet<LogLevel>(
    [
      {from: 'env', value: sources.env.level},
      {from: 'project', value: project.logLevel},
      {from: 'global', value: global.logLevel},
      {from: 'config', value: sources.config.level},
    ],
    'error',
  )
  const redact = firstSet<boolean>(
    [
      {from: 'env', value: sources.env.redact},
      {from: 'project', value: project.logRedact},
      {from: 'global', value: global.logRedact},
      {from: 'config', value: sources.config.redact},
    ],
    false,
  )
  return {
    level: level.value,
    redact: redact.value,
    from: {level: level.from, redact: redact.from},
    config: sources.config,
  }
}

export type Retention = {
  readonly value: number
  readonly unit: 'd' | 'h' | 'm'
  readonly totalMinutes: number
  readonly totalMs: number
}

const RETENTION_FORMAT = /^(\d+)(d|h|m)$/

const RETENTION_MINUTES = {m: 1, h: 60, d: 24 * 60} as const

function isRetentionUnit(value: string | undefined): value is Retention['unit'] {
  return value === 'd' || value === 'h' || value === 'm'
}

export type RetentionResult =
  | {readonly ok: true; readonly value: Retention}
  | {readonly ok: false; readonly error: string}

export function parseRetention(retention: string): RetentionResult {
  const [, digits, unit] = RETENTION_FORMAT.exec(retention) ?? []
  if (digits === undefined || !isRetentionUnit(unit)) {
    return {
      ok: false,
      error: `Invalid retention format: "${retention}". The retention value must be a number followed by a unit: d (days), h (hours), or m (minutes), e.g., "30d", "24h", or "60m"`,
    }
  }
  const value = Number(digits)
  const totalMinutes = value * RETENTION_MINUTES[unit]
  return {ok: true, value: {value, unit, totalMinutes, totalMs: totalMinutes * 60 * 1000}}
}

const RetentionSchema = z.string().superRefine((value, context) => {
  const parsed = parseRetention(value)
  if (!parsed.ok) context.addIssue({code: 'custom', message: parsed.error})
})

const ModalConfigSchema = z.object({position: TriggerPositionSchema.optional()})

const QuickTerminalConfigSchema = z.object({hotkey: z.union([z.string(), z.array(z.string())]).optional()})

const ConcivSurfaceSchema = z.enum(['page', 'dock'])

export type ConcivSurface = z.infer<typeof ConcivSurfaceSchema>

export const WidgetConfigSchema = z.object({
  modal: z.union([z.boolean(), ModalConfigSchema]).optional(),
  quickTerminal: z.union([z.boolean(), QuickTerminalConfigSchema]).optional(),
})

export type WidgetConfig = z.infer<typeof WidgetConfigSchema>

export const ConcivSettingsInitSchema = WidgetConfigSchema.extend({
  defaultOpen: z.boolean().optional(),
  launcher: z.union([z.enum(['native', 'mascot']), z.literal(false)]).optional(),
  surface: ConcivSurfaceSchema.optional(),
})

export type ConcivSettingsInit = z.infer<typeof ConcivSettingsInitSchema>

export type SettingsInitRead =
  | {readonly ok: true; readonly settings: ConcivSettingsInit}
  | {readonly ok: false; readonly detail: string}

function settingsJson(raw: string): {ok: true; value: unknown} | {ok: false; detail: string} {
  try {
    return {ok: true, value: JSON.parse(raw === '' ? '{}' : raw)}
  } catch (error) {
    return {ok: false, detail: error instanceof Error ? error.message : String(error)}
  }
}

export function readSettingsInit(raw: string): SettingsInitRead {
  const json = settingsJson(raw)
  if (!json.ok) return {ok: false, detail: json.detail}
  const parsed = ConcivSettingsInitSchema.safeParse(json.value)
  return parsed.success ? {ok: true, settings: parsed.data} : {ok: false, detail: z.prettifyError(parsed.error)}
}

const PolicyStatementSchema = z.object({
  action: z.enum([
    'provider.use',
    'tool.use',
    'integration.connect',
    'integration.use',
    'mcp.use',
    'skill.use',
    'plugin.use',
    'websearch.use',
  ]),
  resource: z.string(),
  effect: z.enum(['allow', 'deny']),
})

const PluginEntrySchema = z.union([z.string(), z.tuple([z.string(), z.record(z.string(), z.json())])], {
  error: (issue) =>
    Array.isArray(issue.input) && typeof issue.input[0] === 'string'
      ? `plugin "${issue.input[0]}": the entry must be [name, options] and every option value must be JSON (a string, number, boolean, null, array or object)`
      : undefined,
})

const PermissionEffectSchema = z.enum(['allow', 'deny', 'ask'])

const PermissionRuleSchema = z.object({action: z.string(), resource: z.string(), effect: PermissionEffectSchema})

const PermissionShortSchema = z.union([
  PermissionEffectSchema,
  z.record(z.string(), z.union([PermissionEffectSchema, z.record(z.string(), PermissionEffectSchema)])),
])

export const ConcivConfigSchema = z.object({
  enabled: z
    .boolean()
    .optional()
    .describe('false turns conciv off: no engine starts and no widget is added. Default: true.'),
  plugins: z
    .array(PluginEntrySchema)
    .readonly()
    .optional()
    .describe(
      'Plugins to load: a package name or a path, or [name, options] where every option value is JSON. Default: none.',
    ),
  policies: z
    .array(PolicyStatementSchema)
    .readonly()
    .optional()
    .describe(
      'Rules that allow or deny whole kinds of use, such as plugin.use for a plugin. effect is allow or deny. Default: none.',
    ),
  permission: PermissionShortSchema.optional().describe('Permission rules in short form. Default: none.'),
  permissions: z
    .array(PermissionRuleSchema)
    .readonly()
    .optional()
    .describe('Permission rules in full form, applied after permission. Default: none.'),
  widget: z
    .union([WidgetConfigSchema, z.literal(false)])
    .optional()
    .describe(
      'The two layouts, modal and quickTerminal. false adds no widget to the page; the engine still runs, for a widget you render yourself. Default: both layouts on.',
    ),
  stateRoot: z
    .string()
    .optional()
    .describe('The folder that holds the .conciv state folder. Default: the project root.'),
  harness: z
    .string()
    .optional()
    .describe('The harness a new chat starts with: claude, codex, opencode, gemini-cli or pi. Default: claude.'),
  sessionId: z
    .string()
    .optional()
    .describe(
      'A conciv session id (ses_...). The engine makes sure this session exists when it starts. Any other value stops the engine with an error.',
    ),
  port: z
    .number()
    .optional()
    .describe(
      'The engine port. Default: the port the engine used last time in this project. Else, on Vite, a free port; on Next.js, webpack and Rspack, one of 1000 ports from 24170 up, picked from the project folder.',
    ),
  devEndpointDir: z
    .string()
    .optional()
    .describe('The folder for dev-endpoint.json, the file the iOS SDK reads to find the engine. Default: ~/.conciv.'),
  homeDir: z
    .string()
    .optional()
    .describe(
      'Where conciv keeps the data it shares across projects, such as the agents you connected. Default: your platform data folder.',
    ),
  hubAccess: HubAccessSchema.optional().describe(
    'Whether an agent connected from outside, such as your own terminal agent, has to be allowed in the tab first. Default: open.',
  ),
  systemPrompt: z
    .union([z.string(), z.boolean()])
    .optional()
    .describe(
      "The prompt conciv gives the harness: a string replaces conciv's built-in prompt, false gives none. Default: the built-in prompt.",
    ),
  claudeSessionId: z
    .string()
    .optional()
    .describe(
      'A harness session id: up to 128 letters, digits, _ and -. The engine makes sure a conciv session for it exists when it starts.',
    ),
  logRetention: RetentionSchema.optional().describe(
    'How long the engine keeps its stored logs: a number and d, h or m, such as 24h or 60m. Default: 7d.',
  ),
  historyRetention: RetentionSchema.optional().describe(
    'How long the engine keeps the saved navigation of a widget in a browser tab no one has opened since: a number and d, h or m, such as 24h or 60m. Default: 30d.',
  ),
  logLevel: LogLevelSchema.optional().describe(
    'The lowest engine and widget log level kept: error, warn, info, debug or trace, or off. Default: error. CONCIV_LOG_LEVEL, then the logLevel setting (Settings > General > Logs or conciv logs level, this project over all projects) win over it. The engine reads the setting from its settings file before it logs, so a saved setting applies from the first line.',
  ),
  logRedact: z
    .boolean()
    .optional()
    .describe(
      'Whether conciv masks emails, tokens, card numbers and similar values in every log it writes. Default: false. CONCIV_LOG_REDACT, then the logRedact setting (Settings > General > Logs or conciv logs redact, this project over all projects) win over it. The engine reads the setting from its settings file before it logs, so a saved setting masks from the first line.',
    ),
})

export type ConcivConfig = z.infer<typeof ConcivConfigSchema>

export function defineConfig<T extends ConcivConfig>(config: T): T {
  return config
}
