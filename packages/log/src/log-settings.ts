import {Context, type Effect, type Stream} from 'effect'
import {isLevelEnabled, type DrainContext, type LogLevel, type RequestLogger, type WideEvent} from 'evlog'
import type {BaseEvlogOptions} from 'evlog/toolkit'
import {z} from 'zod'
import {EventLevel} from '@conciv/protocol'
import type {EffectiveLogs} from '@conciv/types/config-types'
import type {EvlogWrite} from './effect-log.js'

export type LogDrain = (context: DrainContext) => void

export type RpcEvents = Pick<BaseEvlogOptions, 'drain' | 'enrich' | 'exclude' | 'plugins'>

export interface Interface {
  readonly read: () => EffectiveLogs
  readonly changes: Stream.Stream<EffectiveLogs>
  readonly follow: (saved: Stream.Stream<EffectiveLogs>) => Effect.Effect<void>
  readonly log: EvlogWrite
  readonly drain: LogDrain
  readonly rpc: RpcEvents
  readonly openUnits: WeakSet<RequestLogger>
}

export const Service = Context.Service<Interface>('@conciv/LogSettings')

export function kept(logs: EffectiveLogs, level: LogLevel): boolean {
  return logs.level !== 'off' && isLevelEnabled(level, logs.level)
}

const CallSchema = z.object({
  error: z.unknown().optional(),
  requestLogs: z.array(z.object({level: EventLevel})).optional(),
})

export function callLevel(context: Readonly<Record<string, unknown>>): LogLevel {
  const call = CallSchema.safeParse(context).data
  const logged = new Set(call?.requestLogs?.map(({level}) => level))
  if (logged.has('fatal')) return 'fatal'
  if (call?.error !== undefined) return 'error'
  if (logged.has('warn')) return 'warn'
  return 'info'
}

const EntrySchema = z.object({level: EventLevel})

function entryKept(entry: unknown, logs: EffectiveLogs): boolean {
  const level = EntrySchema.safeParse(entry).data?.level
  return level === undefined || kept(logs, level)
}

export function dropEntriesBelowLevel(event: WideEvent, logs: EffectiveLogs): void {
  const entries = event['requestLogs']
  if (!Array.isArray(entries)) return
  event['requestLogs'] = entries.filter((entry) => entryKept(entry, logs))
}

export function discardBelowLevel(logger: RequestLogger, logs: EffectiveLogs): void {
  if (!kept(logs, callLevel(logger.getContext()))) logger.discard()
}

function holdsKeptEntry(context: Readonly<Record<string, unknown>>, logs: EffectiveLogs): boolean {
  const entries = context['requestLogs']
  return Array.isArray(entries) && entries.some((entry) => entryKept(entry, logs))
}

export function discardUnitWithNothingToSay(logger: RequestLogger, logs: EffectiveLogs): void {
  const context = logger.getContext()
  const level = callLevel(context)
  if (!kept(logs, level) || (level === 'info' && !holdsKeptEntry(context, logs))) logger.discard()
}
