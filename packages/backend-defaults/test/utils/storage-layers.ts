import {Bus, EventJournalDrizzle, EventJournalMemory, Identifier, KV, PermissionSaved} from '@conciv/backend-app-api'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {Cause, Effect, Exit, Layer, Stream} from 'effect'
import {configuredClient} from '../../src/core/database/layer.js'
import {openDb} from '../../src/db/connection.js'

const ids = () => Layer.sync(Identifier.Service, Identifier.makeMaker)

const drizzleLayers = () =>
  Layer.mergeAll(EventJournalDrizzle.layerDrizzle, KV.layer, PermissionSaved.layer).pipe(
    Layer.provide(
      Layer.unwrap(Effect.suspend(() => openDb(tempDir('conciv-storage-'))).pipe(Effect.map(configuredClient))),
    ),
    Layer.provideMerge(ids()),
  )

const memoryLayers = () =>
  Layer.mergeAll(EventJournalMemory.layerMemory(), KV.layerMemory, PermissionSaved.layerMemory).pipe(
    Layer.provideMerge(ids()),
  )

export const storageLayers = [
  {name: 'drizzle', storage: drizzleLayers},
  {name: 'memory', storage: memoryLayers},
]

export const defect = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? Cause.pretty(exit.cause) : 'succeeded'

export const readLog = (bus: Bus.Interface, aggregateID: string) =>
  bus.log({aggregateID}).pipe(
    Stream.runCollect,
    Effect.map((items) =>
      items.map((item) => (Bus.isSynced(item) ? {synced: item.seq} : {seq: item.durable?.seq, data: item.data})),
    ),
  )
