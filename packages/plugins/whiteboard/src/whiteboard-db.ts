import {Whiteboard} from './rpc.js'
import {useWhiteboardRoom} from './room.js'
import {whiteboardStores} from './stores.js'
import {createCollection} from '@tanstack/solid-db'
import {usePlugin} from '@conciv/frontend-plugin-api'
import {createChangeFeed, rpcChangeSource} from './change-feed.js'
import {whiteboardCollectionOptions, whiteboardElementOptions} from './whiteboard-collection.js'
import {
  type CommentRow,
  type ElementRow,
  elementRowToInsert,
  type PendingRow,
  type PinRow,
  type ReadRow,
  type ReplyRow,
} from './rows.js'

const withoutRoom = <Row extends {room: string}>({room: _room, ...row}: Row): Omit<Row, 'room'> => row
const withoutSession = <Row extends {sessionId: string}>({sessionId: _session, ...row}: Row): Omit<Row, 'sessionId'> =>
  row

export function createWhiteboardDb() {
  const {client, room, catchUpRetryMs} = useWhiteboardRoom()
  const whiteboard = client.rpc(Whiteboard)
  const plugin = usePlugin<{stores: typeof whiteboardStores}>()
  const log = plugin.log
  const feed = createChangeFeed(rpcChangeSource(client, room, log), {retryMs: catchUpRetryMs, log})
  const account = plugin.stores.account
  const closing = new AbortController()
  const onWriteFailed = (error: unknown): void => {
    log.error({message: 'a whiteboard change could not be saved', action: 'whiteboard', room, error})
    void plugin.toast.show({title: 'Could not save your whiteboard change. Try again.', variant: 'error'})
  }
  const fresh = account.value.id ?? crypto.randomUUID()
  if (account.value.id === null) account.set({id: fresh})

  const comments = createCollection(
    whiteboardCollectionOptions<CommentRow, Omit<CommentRow, 'sessionId'>>({
      feed,
      room,
      signal: closing.signal,
      table: 'comments',
      ops: {
        list: (signal) => whiteboard['comments.list']({room}, {signal}),
        get: (id, signal) => whiteboard['comments.get']({room, id}, {signal}),
        insert: (row) => whiteboard['comments.insert']({room, row}),
        update: (id, patch) => whiteboard['comments.update']({room, id, patch}),
        remove: (id) => whiteboard['comments.remove']({room, id}),
      },
      toInsert: withoutSession,
      log,
      onWriteFailed,
    }),
  )
  const pins = createCollection(
    whiteboardCollectionOptions<PinRow, Omit<PinRow, 'room'>>({
      feed,
      room,
      signal: closing.signal,
      table: 'pins',
      ops: {
        list: (signal) => whiteboard['pins.list']({room}, {signal}),
        get: (id, signal) => whiteboard['pins.get']({room, id}, {signal}),
        insert: (row) => whiteboard['pins.insert']({room, row}),
        update: (id, patch) => whiteboard['pins.update']({room, id, patch}),
        remove: (id) => whiteboard['pins.remove']({room, id}),
      },
      toInsert: withoutRoom,
      log,
      onWriteFailed,
    }),
  )
  const reads = createCollection(
    whiteboardCollectionOptions<ReadRow, Omit<ReadRow, 'sessionId'>>({
      feed,
      room,
      signal: closing.signal,
      table: 'reads',
      ops: {
        list: (signal) => whiteboard['reads.list']({room}, {signal}),
        get: (id, signal) => whiteboard['reads.get']({room, id}, {signal}),
        insert: (row) => whiteboard['reads.insert']({room, row}),
        update: (id, patch) => whiteboard['reads.update']({room, id, patch}),
        remove: (id) => whiteboard['reads.remove']({room, id}),
      },
      toInsert: withoutSession,
      log,
      onWriteFailed,
    }),
  )
  const canvasPending = createCollection(
    whiteboardCollectionOptions<PendingRow, Omit<PendingRow, 'room'>>({
      feed,
      room,
      signal: closing.signal,
      table: 'canvasPending',
      ops: {
        list: (signal) => whiteboard['canvasPending.list']({room}, {signal}),
        get: (id, signal) => whiteboard['canvasPending.get']({room, id}, {signal}),
        insert: (row) => whiteboard['canvasPending.insert']({room, row}),
        update: (id, patch) => whiteboard['canvasPending.update']({room, id, patch}),
        remove: (id) => whiteboard['canvasPending.remove']({room, id}),
      },
      toInsert: withoutRoom,
      log,
      onWriteFailed,
    }),
  )
  const canvasReplies = createCollection(
    whiteboardCollectionOptions<ReplyRow, Omit<ReplyRow, 'room'>>({
      feed,
      room,
      signal: closing.signal,
      table: 'canvasReplies',
      ops: {
        list: (signal) => whiteboard['canvasReplies.list']({room}, {signal}),
        get: (id, signal) => whiteboard['canvasReplies.get']({room, id}, {signal}),
        insert: (row) => whiteboard['canvasReplies.insert']({room, row}),
        update: (id, patch) => whiteboard['canvasReplies.update']({room, id, patch}),
        remove: (id) => whiteboard['canvasReplies.remove']({room, id}),
      },
      toInsert: withoutRoom,
      log,
      onWriteFailed,
    }),
  )
  const elementOps = (scope: 'live' | 'draft') => ({
    list: (signal: AbortSignal) => whiteboard['elements.list']({room, scope}, {signal}),
    get: (elementId: string, signal: AbortSignal) => whiteboard['elements.get']({room, scope, elementId}, {signal}),
    upsert: (row: ElementRow) => whiteboard['elements.upsert']({room, scope, row: elementRowToInsert(row)}),
    bulkUpsert: (rows: ElementRow[]) =>
      whiteboard['elements.bulkUpsert']({room, scope, rows: rows.map(elementRowToInsert)}),
    bulkDelete: (elementIds: string[]) => whiteboard['elements.bulkDelete']({room, scope, elementIds}),
  })
  const canvasElements = createCollection(
    whiteboardElementOptions({feed, room, scope: 'live', log, signal: closing.signal, ops: elementOps('live')}),
  )
  const canvasDraftElements = createCollection(
    whiteboardElementOptions({feed, room, scope: 'draft', log, signal: closing.signal, ops: elementOps('draft')}),
  )

  return {
    comments,
    pins,
    reads,
    canvasPending,
    canvasReplies,
    canvasElements,
    canvasDraftElements,
    bulkUpsertElements: (scope: 'live' | 'draft', rows: ElementRow[]) => elementOps(scope).bulkUpsert(rows),
    claimPending: (id: string, signal: AbortSignal) => whiteboard['canvasPending.claim']({room, id}, {signal}),
    listElements: (scope: 'live' | 'draft', signal: AbortSignal) => elementOps(scope).list(signal),
    bulkDeleteElements: (scope: 'live' | 'draft', elementIds: string[]) => elementOps(scope).bulkDelete(elementIds),
    accountId: (): string => account.value.id ?? fresh,
    room,
    dispose: () => {
      closing.abort()
      canvasElements.utils.cleanupStrategy()
      canvasDraftElements.utils.cleanupStrategy()
    },
  }
}

export type WhiteboardDb = ReturnType<typeof createWhiteboardDb>
