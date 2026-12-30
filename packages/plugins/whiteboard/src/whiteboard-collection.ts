import {createPacedMutations, throttleStrategy} from '@tanstack/solid-db'
import type {
  DeleteMutationFnParams,
  InsertMutationFnParams,
  SyncConfig,
  UpdateMutationFnParams,
} from '@tanstack/solid-db'
import {delay, Mutex} from 'es-toolkit'
import {EvlogError} from 'evlog'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {z} from 'zod'
import {elementRow, type ElementRow} from './rows.js'
import type {ChangeFeed, ChangeMessage} from './change-feed.js'
import {canvasErrors} from './errors/canvas-errors.js'
import {causeFrom} from './errors/cause.js'

const ELEMENT_WRITE_THROTTLE_MS = 50
const OPEN_TRIES = 3
const OPEN_AGAIN_MS = 1_000

const NotFound = z.object({type: z.literal('NOT_FOUND')})
const Conflict = z.object({type: z.literal('CONFLICT'), data: z.object({current: elementRow})})

type SyncParams<Row extends object> = Parameters<SyncConfig<Row, string>['sync']>[0]

type Confirmed<Row extends object> =
  | {readonly type: 'write'; readonly row: Row}
  | {readonly type: 'delete'; readonly key: string}

function confirmRows<Row extends object>(
  sync: SyncParams<Row> | undefined,
  confirmed: readonly Confirmed<Row>[],
): void {
  if (!sync) return
  sync.begin()
  for (const entry of confirmed) {
    if (entry.type === 'delete') sync.write({type: 'delete', key: entry.key})
    else sync.write({type: 'update', value: entry.row})
  }
  sync.commit()
}

const missingRow = (error: unknown): boolean =>
  EvlogError.isEvlogError(error) && error.code === canvasErrors.ROW_MISSING.code

async function readRows<Row>(signal: AbortSignal, read: () => Promise<Row>): Promise<Row> {
  try {
    return await read()
  } catch (cause) {
    if (signal.aborted) throw canvasErrors.ROWS_CANCELLED(causeFrom(cause))
    throw NotFound.safeParse(cause).success
      ? canvasErrors.ROW_MISSING()
      : canvasErrors.ROWS_UNREADABLE(causeFrom(cause))
  }
}

const buildSync = <Row extends object>(deps: {
  feed: ChangeFeed
  table: string
  log: BaseContext['log']
  signal: AbortSignal
  loadRows: (signal: AbortSignal) => Promise<Row[]>
  readRow: (key: string, signal: AbortSignal) => Promise<Row>
  onReady: (params: SyncParams<Row> | undefined) => void
}): SyncConfig<Row, string> => {
  const {feed, table, log, loadRows, readRow, onReady} = deps
  let failedOpens = 0
  return {
    rowUpdateMode: 'full',
    sync: (params) => {
      if (failedOpens >= OPEN_TRIES) failedOpens = 0
      onReady(params)
      const closing = new AbortController()
      const stopped = AbortSignal.any([deps.signal, closing.signal])
      const order = new Mutex()
      const restart = async (error: unknown): Promise<void> => {
        if (failedOpens >= OPEN_TRIES)
          return log.error({
            message: 'the whiteboard rows would not load, so this table waits for a feed reload',
            action: 'whiteboard',
            table,
            tries: failedOpens,
            error,
          })
        try {
          await delay(OPEN_AGAIN_MS, {signal: stopped})
          if (!stopped.aborted) await params.collection.reload()
        } catch (cause) {
          if (stopped.aborted) return
          log.warn({message: 'the whiteboard table could not be reloaded', action: 'whiteboard', table, error: cause})
        }
      }
      const write = (key: string, row: Row | undefined): void => {
        params.begin()
        if (!row) params.write({type: 'delete', key})
        if (row) params.write({type: 'update', value: row})
        params.commit()
      }
      const load = async (replace: boolean): Promise<void> => {
        const loaded = await readRows(stopped, () => loadRows(stopped))
        if (stopped.aborted) return
        params.begin()
        if (replace) params.truncate()
        loaded.forEach((row) => params.write({type: 'insert', value: row}))
        params.commit()
      }
      const apply = async (message: ChangeMessage): Promise<void> => {
        if (message.type === 'reload') return load(true)
        if (message.type === 'delete') return void write(message.key, undefined)
        const row = await readRows(stopped, () => readRow(message.key, stopped)).catch((error: unknown) => {
          if (missingRow(error)) return undefined
          throw error
        })
        if (!stopped.aborted) write(message.key, row)
      }
      const inOrder = async (message: ChangeMessage): Promise<void> => {
        await order.acquire()
        try {
          if (stopped.aborted) return
          if (failedOpens >= OPEN_TRIES && message.type === 'reload') await params.collection.reload()
          else if (failedOpens === 0) await apply(message)
        } finally {
          order.release()
        }
      }
      const opened = Promise.withResolvers<void>()
      const unfollow = feed.follow(table, (message) => {
        void opened.promise
          .then(() => inOrder(message))
          .catch((error: unknown) => {
            if (stopped.aborted) return
            log.error({message: 'a whiteboard change could not be applied', action: 'whiteboard', table, error})
          })
      })
      const open = async (): Promise<void> => {
        await feed.opened
        try {
          if (stopped.aborted) throw canvasErrors.ROWS_CANCELLED()
          await load(false)
          if (stopped.aborted) throw canvasErrors.ROWS_CANCELLED()
          params.markReady()
          failedOpens = 0
        } catch (error) {
          params.fail(error)
          if (stopped.aborted) return
          failedOpens += 1
          void restart(error)
        }
      }
      opened.resolve(
        open().catch((error: unknown) => {
          log.error({message: 'the whiteboard table could not be opened', action: 'whiteboard', table, error})
        }),
      )
      return () => {
        closing.abort()
        unfollow()
        onReady(undefined)
      }
    },
  }
}

type TableClient<Row extends {id: string}, Insert> = {
  list: (signal: AbortSignal) => Promise<Row[]>
  get: (id: string, signal: AbortSignal) => Promise<Row>
  insert: (row: Insert) => Promise<Row>
  update: (id: string, patch: Partial<Row>) => Promise<Row>
  remove: (id: string) => Promise<{deleted: boolean}>
}

export function whiteboardCollectionOptions<Row extends {id: string}, Insert>(deps: {
  feed: ChangeFeed
  room: string
  table: string
  log: BaseContext['log']
  signal: AbortSignal
  ops: TableClient<Row, Insert>
  toInsert: (row: Row) => Insert
  onWriteFailed: (error: unknown) => void
}) {
  const {feed, room, table, log, signal, ops, toInsert, onWriteFailed} = deps
  let params: SyncParams<Row> | undefined
  const reported = async <Mutation>(
    mutations: readonly Mutation[],
    save: (mutation: Mutation) => Promise<Confirmed<Row>>,
  ): Promise<void> => {
    try {
      for (const mutation of mutations) confirmRows(params, [await save(mutation)])
    } catch (error) {
      onWriteFailed(error)
      throw error
    }
  }

  return {
    id: `${table}:${room}`,
    getKey: (row: Row) => row.id,
    sync: buildSync<Row>({
      feed,
      table,
      log,
      signal,
      loadRows: ops.list,
      readRow: ops.get,
      onReady: (ready) => {
        params = ready
      },
    }),
    onInsert: ({transaction}: InsertMutationFnParams<Row, string>) =>
      reported(transaction.mutations, async (mutation) => ({
        type: 'write',
        row: await ops.insert(toInsert(mutation.modified)),
      })),
    onUpdate: ({transaction}: UpdateMutationFnParams<Row, string>) =>
      reported(transaction.mutations, async (mutation) => ({
        type: 'write',
        row: await ops.update(String(mutation.key), mutation.changes),
      })),
    onDelete: ({transaction}: DeleteMutationFnParams<Row, string>) =>
      reported(transaction.mutations, async (mutation) => {
        await ops.remove(String(mutation.key))
        return {type: 'delete', key: String(mutation.key)}
      }),
  }
}

type ElementClient = {
  list: (signal: AbortSignal) => Promise<ElementRow[]>
  get: (elementId: string, signal: AbortSignal) => Promise<ElementRow>
  upsert: (row: ElementRow) => Promise<ElementRow>
  bulkUpsert: (rows: ElementRow[]) => Promise<{rows: ElementRow[]}>
  bulkDelete: (elementIds: string[]) => Promise<{deleted: number}>
}

export function whiteboardElementOptions(deps: {
  feed: ChangeFeed
  room: string
  scope: 'live' | 'draft'
  log: BaseContext['log']
  signal: AbortSignal
  ops: ElementClient
}) {
  const {feed, room, scope, log, signal, ops} = deps
  const table = scope === 'draft' ? 'canvasDraftElements' : 'canvasElements'
  let params: SyncParams<ElementRow> | undefined
  const confirm = (rows: readonly ElementRow[]): void =>
    confirmRows(
      params,
      rows.map((row) => ({type: 'write', row}) as const),
    )
  const putElement = async (row: ElementRow): Promise<void> => {
    const stored = await ops.upsert(row).catch((error: unknown) => {
      const conflict = Conflict.safeParse(error)
      if (!conflict.success) throw error
      return conflict.data.data.current
    })
    confirm([stored])
  }

  const strategy = throttleStrategy({wait: ELEMENT_WRITE_THROTTLE_MS, leading: true, trailing: true})
  const pacedWrite = createPacedMutations<ElementRow, ElementRow>({
    strategy,
    onMutate: (row) => {
      const sync = params
      if (!sync) return
      if (sync.collection.has(row.elementId))
        return void sync.collection.update(row.elementId, (draft) => {
          draft.data = row.data
          draft.version = row.version
        })
      sync.collection.insert(row)
    },
    mutationFn: async ({transaction}) => {
      if (signal.aborted) return
      const modified = transaction.mutations.map((mutation) => mutation.modified)
      const [first] = modified
      if (modified.length === 1 && first) return putElement(first)
      confirm((await ops.bulkUpsert(modified)).rows)
    },
  })

  return {
    id: `${table}:${room}`,
    getKey: (row: ElementRow) => row.elementId,
    sync: buildSync<ElementRow>({
      feed,
      table,
      log,
      signal,
      loadRows: ops.list,
      readRow: ops.get,
      onReady: (ready) => {
        params = ready
      },
    }),
    onDelete: async ({transaction}: DeleteMutationFnParams<ElementRow, string>) => {
      if (signal.aborted) return
      await ops.bulkDelete(transaction.mutations.map((mutation) => String(mutation.key)))
    },
    utils: {
      write: (row: ElementRow) => pacedWrite(row),
      cleanupStrategy: strategy.cleanup,
    },
  }
}
