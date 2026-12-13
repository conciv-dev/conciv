import type {Log} from 'evlog'
import {persistenceErrors, tabErrors} from '@conciv/errors'
import {BrowserTabId, type WidgetId} from '@conciv/protocol/schema/browser-tab'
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
  readonly widget: WidgetId | undefined
  readonly storage: WebStorage | undefined
  readonly locks: LockManager | undefined
  readonly signal: AbortSignal
  readonly log: Pick<Log, 'warn'>
}

type LockAnswer = Extract<TabClaimEvent, {type: 'lock-answered'}>['answer']

function freshId(): BrowserTabId {
  return BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
}

function readId(input: ClaimBrowserTabInput, key: string): TabClaimEvent {
  if (input.storage === undefined) return {type: 'id-read', read: 'unreadable'}
  try {
    const stored = BrowserTabId.safeParse(input.storage.getItem(key))
    return stored.success ? {type: 'id-read', read: 'value', tab: stored.data} : {type: 'id-read', read: 'missing'}
  } catch {
    input.log.warn({
      message: 'the browser tab id could not be read',
      action: 'persistence',
      cause: persistenceErrors.NOT_READ({key}),
    })
    return {type: 'id-read', read: 'unreadable'}
  }
}

function saveId(input: ClaimBrowserTabInput, key: string, tab: BrowserTabId): TabClaimEvent {
  if (input.storage === undefined) return {type: 'id-saved', saved: 'failed'}
  try {
    input.storage.setItem(key, tab)
    return {type: 'id-saved', saved: 'ok'}
  } catch {
    input.log.warn({
      message: 'the browser tab id could not be saved',
      action: 'persistence',
      cause: persistenceErrors.NOT_STORED({key}),
    })
    return {type: 'id-saved', saved: 'failed'}
  }
}

function untilAborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    signal.addEventListener('abort', () => resolve(), {once: true})
  })
}

async function holdLock(locks: LockManager, name: string, input: ClaimBrowserTabInput): Promise<LockAnswer> {
  const answered = Promise.withResolvers<LockAnswer>()
  try {
    locks
      .request(name, {ifAvailable: true}, (lock) => {
        answered.resolve(lock === null ? 'refused' : 'granted')
        return lock === null ? undefined : untilAborted(input.signal)
      })
      .catch(answered.reject)
    return await answered.promise
  } catch {
    input.log.warn({
      message: 'the browser tab id could not be claimed',
      action: 'browser tab',
      cause: tabErrors.NOT_CLAIMED({name}),
    })
    return 'failed'
  }
}

async function perform(input: ClaimBrowserTabInput, key: string, effect: TabClaimEffect): Promise<TabClaimEvent> {
  if (effect.type === 'read-id') return readId(input, key)
  if (effect.type === 'save-id') return saveId(input, key, effect.tab)
  if (effect.type === 'make-uuid') return {type: 'uuid-made', uuid: crypto.randomUUID()}
  if (input.locks === undefined) return {type: 'lock-answered', answer: 'unavailable'}
  return {type: 'lock-answered', answer: await holdLock(input.locks, `conciv-tab:${effect.tab}`, input)}
}

async function settle(input: ClaimBrowserTabInput, key: string, step: TabClaimTransition): Promise<ClaimedTab> {
  if (step.state.type === 'claimed') return {tab: step.state.tab, persist: step.state.persist}
  const [effect] = step.effects
  if (effect === undefined) return {tab: freshId(), persist: false}
  return settle(input, key, transitionTabClaim(step.state, await perform(input, key, effect)))
}

export async function claimBrowserTab(input: ClaimBrowserTabInput): Promise<ClaimedTab> {
  if (input.widget === undefined) return {tab: freshId(), persist: false}
  return settle(input, `conciv-tab-id:${input.widget}`, startTabClaim())
}
