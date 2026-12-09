import type {PlainLog} from '@internal/log'
import {Effect, Scope} from 'effect'
import {persistenceErrors, tabErrors} from '@conciv/errors'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import type {WebStorage} from '@internal/storage-history'
import {
  startTabClaim,
  transitionTabClaim,
  type ClaimedTab,
  type TabClaimEffect,
  type TabClaimEvent,
  type TabClaimTransition,
} from './tab-claim-machine.js'

export type {ClaimedTab} from './tab-claim-machine.js'

type ClaimBrowserTabInput = {
  readonly widget: string
  readonly storage: WebStorage | undefined
  readonly locks: LockManager | undefined
  readonly log: PlainLog
}

type Claim = 'granted' | 'refused' | 'failed'

function readId({storage, log}: ClaimBrowserTabInput, key: string): Effect.Effect<TabClaimEvent> {
  if (storage === undefined) return Effect.succeed({type: 'id-read', read: 'unreadable'})
  return Effect.try({
    try: () => storage.getItem(key),
    catch: () => persistenceErrors.NOT_READ({key}),
  }).pipe(
    Effect.map((value): TabClaimEvent => {
      const stored = BrowserTabId.safeParse(value)
      return stored.success ? {type: 'id-read', read: 'value', tab: stored.data} : {type: 'id-read', read: 'missing'}
    }),
    Effect.catch((error) =>
      Effect.sync((): TabClaimEvent => {
        log.warn('the browser tab id could not be read', {action: 'persistence', cause: error})
        return {type: 'id-read', read: 'unreadable'}
      }),
    ),
  )
}

function saveId({storage, log}: ClaimBrowserTabInput, key: string, id: BrowserTabId): Effect.Effect<TabClaimEvent> {
  if (storage === undefined) return Effect.succeed({type: 'id-saved', saved: 'failed'})
  return Effect.try({
    try: () => storage.setItem(key, id),
    catch: () => persistenceErrors.NOT_STORED({key}),
  }).pipe(
    Effect.as<TabClaimEvent>({type: 'id-saved', saved: 'ok'}),
    Effect.catch((error) =>
      Effect.sync((): TabClaimEvent => {
        log.warn('the browser tab id could not be saved', {action: 'persistence', cause: error})
        return {type: 'id-saved', saved: 'failed'}
      }),
    ),
  )
}

function holdLock({
  locks,
  name,
  scope,
  log,
}: {
  readonly locks: LockManager
  readonly name: string
  readonly scope: Scope.Scope
  readonly log: PlainLog
}) {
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
        log.warn('the browser tab id could not be claimed', {action: 'browser tab', cause: error})
        return 'failed'
      }),
    ),
  )
}

function perform(input: ClaimBrowserTabInput, key: string, scope: Scope.Scope, effect: TabClaimEffect) {
  if (effect.type === 'read-id') return readId(input, key)
  if (effect.type === 'save-id') return saveId(input, key, effect.tab)
  if (effect.type === 'make-uuid')
    return Effect.sync((): TabClaimEvent => ({type: 'uuid-made', uuid: crypto.randomUUID()}))
  if (input.locks === undefined) return Effect.succeed<TabClaimEvent>({type: 'lock-answered', answer: 'unavailable'})
  return holdLock({locks: input.locks, name: `conciv-tab:${effect.tab}`, scope, log: input.log}).pipe(
    Effect.map((answer): TabClaimEvent => ({type: 'lock-answered', answer})),
  )
}

function settle(
  input: ClaimBrowserTabInput,
  key: string,
  scope: Scope.Scope,
  step: TabClaimTransition,
): Effect.Effect<ClaimedTab> {
  if (step.state.type === 'claimed') return Effect.succeed(step.state)
  const [effect] = step.effects
  if (effect === undefined) return Effect.succeed({tab: freshId(), persist: false})
  const state = step.state
  return perform(input, key, scope, effect).pipe(
    Effect.flatMap((event) => settle(input, key, scope, transitionTabClaim(state, event))),
  )
}

function freshId(): BrowserTabId {
  return BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
}

export const claimBrowserTab = Effect.fn('BrowserTab.claim')(function* (input: ClaimBrowserTabInput) {
  yield* Effect.annotateCurrentSpan('widget', input.widget)
  const scope = yield* Effect.scope
  const claimed = yield* settle(input, `conciv-tab-id:${input.widget}`, scope, startTabClaim())
  yield* Effect.annotateCurrentSpan({persist: claimed.persist, derived: claimed.tab.includes('.')})
  return {tab: claimed.tab, persist: claimed.persist}
})
