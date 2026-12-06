import {permissionErrors} from '@conciv/errors'
import {Bus, EventJournal, KV, PermissionSaved, SessionEvent, SessionSchema} from '@conciv/backend-app-api'
import {ProjectId} from '@conciv/protocol/schema/project-id'
import {it} from '@effect/vitest'
import {Deferred, Effect, Exit, Fiber, Layer} from 'effect'
import {describe, expect} from 'vitest'
import {defect, readLog, storageLayers} from '../utils/storage-layers.js'

describe.for(storageLayers)('a durable aggregate on the $name journal', ({storage}) => {
  it.live(
    'publishes number from 0, replays only what matches, rolls back a failed projector, honours the owner, forgets a removed aggregate, and a rollback keeps another aggregate’s write',
    () =>
      Effect.gen(function* () {
        const bus = yield* Bus.Service
        const journal = yield* EventJournal.Service
        const first = SessionSchema.Id.make('ses_first')
        const held = SessionSchema.Id.make('ses_held')
        const kept = SessionSchema.Id.make('ses_kept')
        const side = SessionSchema.Id.make('ses_side')

        const one = yield* bus.publish(SessionEvent.Renamed, {sessionID: first, title: 'one'})
        const two = yield* bus.publish(SessionEvent.Renamed, {sessionID: first, title: 'two'})
        expect([one.durable.seq, two.durable.seq]).toEqual([0, 1])
        const published = [
          {seq: 0, data: {sessionID: first, title: 'one'}},
          {seq: 1, data: {sessionID: first, title: 'two'}},
          {synced: 1},
        ]
        expect(yield* readLog(bus, first)).toEqual(published)

        const stored = {
          id: two.id,
          type: Bus.versionedType(SessionEvent.Renamed.type, 1),
          created: two.created,
          seq: 1,
          aggregateID: first,
          data: {sessionID: first, title: 'two'},
        }
        yield* bus.replay(stored)
        expect(yield* readLog(bus, first)).toEqual(published)

        const diverged = yield* bus.replay({...stored, data: {sessionID: first, title: 'other'}}).pipe(Effect.exit)
        expect(defect(diverged)).toContain('Replay diverged at aggregate ses_first sequence 1')

        const entered = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void, string>()
        yield* bus.project(SessionEvent.Renamed, (event) => {
          if (event.data.title === 'boom')
            return bus
              .publish(SessionEvent.Renamed, {sessionID: side, title: 'side'})
              .pipe(Effect.andThen(Effect.die('the projector failed')))
          if (event.data.title === 'held')
            return Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release)), Effect.orDie)
          return Effect.void
        })
        const boom = yield* bus.publish(SessionEvent.Renamed, {sessionID: first, title: 'boom'}).pipe(Effect.exit)
        expect(defect(boom)).toContain('the projector failed')
        expect(yield* journal.latestSequence(side)).toBe(-1)
        expect(yield* readLog(bus, side)).toEqual([{synced: undefined}])
        expect(yield* journal.latestSequence(first)).toBe(1)
        expect(yield* readLog(bus, first)).toEqual(published)

        yield* bus.claim(first, 'owner-a')
        const stranger = yield* bus
          .replay(
            {...stored, seq: 2, data: {sessionID: first, title: 'three'}},
            {ownerID: 'owner-b', strictOwner: true},
          )
          .pipe(Effect.exit)
        expect(defect(stranger)).toContain(
          'Replay owner mismatch for aggregate ses_first: expected owner-a, got owner-b',
        )

        yield* bus.remove(first)
        expect(yield* readLog(bus, first)).toEqual([{synced: undefined}])
        const again = yield* bus.publish(SessionEvent.Renamed, {sessionID: first, title: 'again'})
        expect(again.durable.seq).toBe(0)

        yield* Effect.gen(function* () {
          const holding = yield* Effect.forkChild(bus.publish(SessionEvent.Renamed, {sessionID: held, title: 'held'}))
          yield* Deferred.await(entered)
          const keeping = yield* Effect.forkChild(bus.publish(SessionEvent.Renamed, {sessionID: kept, title: 'kept'}))
          yield* Effect.yieldNow
          expect(yield* Effect.sync(() => keeping.pollUnsafe())).toBeUndefined()
          yield* Deferred.fail(release, 'the held projector failed')
          expect(defect(yield* Fiber.await(holding))).toContain('the held projector failed')
          expect(Exit.isSuccess(yield* Fiber.await(keeping))).toBe(true)
          expect(yield* readLog(bus, held)).toEqual([{synced: undefined}])
          expect(yield* readLog(bus, kept)).toEqual([{seq: 0, data: {sessionID: kept, title: 'kept'}}, {synced: 0}])
        }).pipe(Effect.ensuring(Deferred.fail(release, 'the step ended')))
      }).pipe(Effect.provide(Bus.configured({persist: true}).pipe(Layer.provideMerge(storage())))),
  )
})

describe.for(storageLayers)('plugin storage on the $name KV layer', ({storage}) => {
  it.live(
    'reads back what it stored, forgets a removed key, and scans keys in code point order by prefix and after, clamping the limit',
    () =>
      Effect.gen(function* () {
        const kv = yield* KV.Service
        const scanKeys = ['b', '\u{10FFFF}x', 'a/2', '\u{FFFD}', 'ab', 'a', '\u{10000}', 'a/1']

        const scans: ReadonlyArray<{
          readonly input: KV.ScanOptions
          readonly keys: readonly string[]
          readonly next?: string
        }> = [
          {input: {prefix: 'a/'}, keys: ['a/1', 'a/2']},
          {input: {prefix: '', limit: 2}, keys: ['a', 'a/1'], next: 'a/1'},
          {input: {prefix: '', after: 'a/1'}, keys: ['a/2', 'ab', 'b', '\u{FFFD}', '\u{10000}', '\u{10FFFF}x']},
          {input: {prefix: '', limit: 0}, keys: ['a'], next: 'a'},
          {
            input: {prefix: '', limit: 5000},
            keys: ['a', 'a/1', 'a/2', 'ab', 'b', '\u{FFFD}', '\u{10000}', '\u{10FFFF}x'],
          },
          {input: {prefix: '', limit: Number.NaN, after: 'b'}, keys: ['\u{FFFD}', '\u{10000}', '\u{10FFFF}x']},
          {input: {prefix: '\u{10FFFF}'}, keys: ['\u{10FFFF}x']},
        ]

        yield* kv.set('greeting', {text: 'Shalom'})
        expect(yield* kv.get('greeting')).toEqual({text: 'Shalom'})
        yield* kv.set('greeting', {text: 'Hello'})
        expect(yield* kv.get('greeting')).toEqual({text: 'Hello'})
        yield* kv.remove('greeting')
        expect(yield* kv.get('greeting')).toBeUndefined()

        yield* Effect.forEach(scanKeys, (key) => kv.set(key, key.length))
        const results = yield* Effect.forEach(scans, (scan) => kv.scan(scan.input))
        expect(results).toEqual(
          scans.map((scan) => ({
            entries: scan.keys.map((key) => ({key, value: key.length})),
            ...(scan.next === undefined ? {} : {next: scan.next}),
          })),
        )
      }).pipe(Effect.provide(storage())),
  )
})

describe.for(storageLayers)('saved permissions on the $name layer', ({storage}) => {
  it.live(
    'adds rules once per project, lists them by project, edits one, refuses an edit onto another rule or an unknown id, and removes one',
    () =>
      Effect.gen(function* () {
        const saved = yield* PermissionSaved.Service
        const projectId = ProjectId.make('prj_storage')
        const rules = (listed: ReadonlyArray<PermissionSaved.Info>) =>
          listed
            .map((rule) => ({projectId: rule.projectId, action: rule.action, resource: rule.resource}))
            .toSorted(
              (left, right) => left.action.localeCompare(right.action) || left.resource.localeCompare(right.resource),
            )

        yield* saved.add({projectId, action: 'bash', resources: ['ls', 'pwd']})
        yield* saved.add({projectId: ProjectId.global, action: 'read', resources: ['*']})
        const all = [
          {projectId, action: 'bash', resource: 'ls'},
          {projectId, action: 'bash', resource: 'pwd'},
          {projectId: ProjectId.global, action: 'read', resource: '*'},
        ]
        expect(rules(yield* saved.list())).toEqual(all)
        expect(rules(yield* saved.list({projectId}))).toEqual(all.slice(0, 2))

        yield* saved.add({projectId, action: 'bash', resources: ['ls', 'pwd']})
        yield* saved.add({projectId: ProjectId.global, action: 'read', resources: ['*']})
        yield* saved.add({projectId, action: 'bash', resources: []})
        expect(rules(yield* saved.list())).toEqual(all)

        const listed = yield* saved.list({projectId})
        const ls = listed.find((rule) => rule.resource === 'ls')
        const pwd = listed.find((rule) => rule.resource === 'pwd')
        if (!ls || !pwd) return expect.unreachable('both project rules are listed')
        const edited = yield* saved.update({id: ls.id, resource: 'cat'})
        expect(edited).toMatchObject({id: ls.id, projectId, action: 'bash', resource: 'cat'})
        expect(rules(yield* saved.list({projectId}))).toEqual([
          {projectId, action: 'bash', resource: 'cat'},
          {projectId, action: 'bash', resource: 'pwd'},
        ])

        expect(yield* saved.update({id: ls.id, resource: 'pwd'}).pipe(Effect.flip)).toMatchObject({
          code: permissionErrors.SAVED_CONFLICT.code,
        })
        expect(
          yield* saved.update({id: PermissionSaved.Id.make('psv_missing'), action: 'read'}).pipe(Effect.flip),
        ).toMatchObject({code: permissionErrors.SAVED_NOT_FOUND.code})

        yield* saved.remove(pwd.id)
        expect(rules(yield* saved.list())).toEqual([
          {projectId, action: 'bash', resource: 'cat'},
          {projectId: ProjectId.global, action: 'read', resource: '*'},
        ])
      }).pipe(Effect.provide(storage())),
  )
})
