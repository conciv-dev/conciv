import {Context, type Effect} from 'effect'
import type {LogsQuery} from '@conciv/protocol'
import type {PushedCondition} from './where.js'
import type {GroupCount, StoredLogEvent, ValueCount} from './rows.js'

export type Narrow = {
  readonly since?: string | undefined
  readonly until?: string | undefined
  readonly text?: string | undefined
  readonly pushed: readonly PushedCondition[]
}

export type RowOrder = NonNullable<LogsQuery['order']>

export type Cursor = {readonly value: string | number | null; readonly id: string}

export type RowPage = {readonly order: RowOrder; readonly after: Cursor | undefined; readonly size: number}

export type ScanPage = {readonly after: string; readonly size: number; readonly fields: ReadonlySet<string>}

export type GroupRequest = Pick<LogsQuery, 'groupBy' | 'bucket' | 'order' | 'limit'>

export interface Interface {
  readonly count: (narrow: Narrow) => Effect.Effect<number>
  readonly find: (id: string) => Effect.Effect<StoredLogEvent | undefined>
  readonly page: (narrow: Narrow, page: RowPage) => Effect.Effect<readonly StoredLogEvent[]>
  readonly scan: (narrow: Narrow, page: ScanPage) => Effect.Effect<readonly Readonly<Record<string, unknown>>[]>
  readonly groupCounts: (narrow: Narrow, request: GroupRequest) => Effect.Effect<readonly GroupCount[]>
  readonly keyCounts: (narrow: Narrow) => Effect.Effect<readonly ValueCount[]>
  readonly valueCounts: (narrow: Narrow, key: string, limit: number) => Effect.Effect<readonly ValueCount[]>
  readonly insert: (rows: readonly StoredLogEvent[]) => Effect.Effect<void>
  readonly deleteBefore: (cutoff: string) => Effect.Effect<number>
}

export const Service = Context.Service<Interface>('@conciv/LogRows')
