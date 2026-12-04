import {log} from 'evlog'
import {Effect, Scope} from 'effect'
import {persistenceErrors, tabErrors} from '@conciv/errors'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import type {WebStorage} from '@internal/storage-history'

type ClaimBrowserTabInput = {
  readonly widget: string
  readonly storage: WebStorage | undefined
  readonly locks: LockManager | undefined
}

type Claim = 'granted' | 'refused' | 'failed'

function freshId(): BrowserTabId {
  return BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
}

function readId(storage: WebStorage, key: string) {
  return Effect.try({
    try: () => storage.getItem(key),
    catch: () => persistenceErrors.NOT_READ({key}),
  }).pipe(
    Effect.map((value) => ({readable: true, stored: BrowserTabId.safeParse(value).data})),
    Effect.catch((error) =>
      Effect.sync(() => {
        log.warn({action: 'persistence', message: 'the browser tab id could not be read', error})
        return {readable: false, stored: undefined}
      }),
    ),
  )
}

function saveId(storage: WebStorage, key: string, id: BrowserTabId) {
  return Effect.try({
    try: () => storage.setItem(key, id),
    catch: () => persistenceErrors.NOT_STORED({key}),
  }).pipe(
    Effect.catch((error) =>
      Effect.sync(() => log.warn({action: 'persistence', message: 'the browser tab id could not be saved', error})),
    ),
  )
}

function holdLock(locks: LockManager, name: string, scope: Scope.Scope) {
  const held = Promise.withResolvers<void>()
  const refuse = () => tabErrors.NOT_CLAIMED({name})
  return Scope.addFinalizer(
    scope,
    Effect.sync(() => held.resolve()),
  ).pipe(
    Effect.andThen(
      Effect.callback<Claim, ReturnType<typeof refuse>>((resume) => {
        try {
          locks
            .request(name, {ifAvailable: true}, (lock) => {
              resume(Effect.succeed(lock === null ? 'refused' : 'granted'))
              return lock === null ? undefined : held.promise
            })
            .catch(() => resume(Effect.fail(refuse())))
        } catch {
          resume(Effect.fail(refuse()))
        }
      }),
    ),
    Effect.catch((error) =>
      Effect.sync((): Claim => {
        log.warn({action: 'browser tab', message: 'the browser tab id could not be claimed', error})
        return 'failed'
      }),
    ),
  )
}

export const claimBrowserTab = Effect.fn('BrowserTab.claim')(function* (input: ClaimBrowserTabInput) {
  yield* Effect.annotateCurrentSpan('widget', input.widget)
  const key = `conciv-tab-id:${input.widget}`
  const storage = input.storage
  const read = storage === undefined ? {readable: false, stored: undefined} : yield* readId(storage, key)
  const settle = (id: BrowserTabId, claimed: boolean) =>
    Effect.annotateCurrentSpan({claimed, fresh: id !== read.stored}).pipe(Effect.as(id))
  if (storage === undefined || !read.readable) return yield* settle(freshId(), false)
  const first = read.stored ?? freshId()
  if (read.stored === undefined) yield* saveId(storage, key, first)
  if (input.locks === undefined) return yield* settle(first, false)
  const scope = yield* Effect.scope
  const claim = yield* holdLock(input.locks, `conciv-tab:${first}`, scope)
  if (claim !== 'refused') return yield* settle(first, claim === 'granted')
  const next = freshId()
  yield* saveId(storage, key, next)
  const again = yield* holdLock(input.locks, `conciv-tab:${next}`, scope)
  return yield* settle(next, again === 'granted')
})
