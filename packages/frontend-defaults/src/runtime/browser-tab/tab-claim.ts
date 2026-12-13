import type {EvlogError} from 'evlog'
import {persistenceErrors, tabErrors} from '@conciv/errors'
import {BrowserTabId, type WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {WebStorage} from '@internal/storage-history'
import {
  startTabClaim,
  transitionTabClaim,
  type TabClaim,
  type TabClaimEffect,
  type TabClaimEvent,
  type TabClaimTransition,
} from './tab-claim-machine.js'

type ClaimBrowserTabInput = {
  readonly widget: WidgetId
  readonly storage: WebStorage | undefined
  readonly locks: LockManager | undefined
  readonly signal: AbortSignal
}

type Claiming = ClaimBrowserTabInput & {readonly problems: EvlogError[]}

export type ClaimedTab = TabClaim & {readonly problems: readonly EvlogError[]}

type LockAnswer = Extract<TabClaimEvent, {type: 'lock-answered'}>['answer']

export function freshTabId(): BrowserTabId {
  return BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
}

function readId(input: Claiming, key: string): TabClaimEvent {
  if (input.storage === undefined) return {type: 'id-read', read: 'unreadable'}
  try {
    const stored = BrowserTabId.safeParse(input.storage.getItem(key))
    return stored.success ? {type: 'id-read', read: 'value', tab: stored.data} : {type: 'id-read', read: 'missing'}
  } catch {
    input.problems.push(persistenceErrors.NOT_READ({key}))
    return {type: 'id-read', read: 'unreadable'}
  }
}

function saveId(input: Claiming, key: string, tab: BrowserTabId): TabClaimEvent {
  if (input.storage === undefined) return {type: 'id-saved', saved: 'failed'}
  try {
    input.storage.setItem(key, tab)
    return {type: 'id-saved', saved: 'ok'}
  } catch {
    input.problems.push(persistenceErrors.NOT_STORED({key}))
    return {type: 'id-saved', saved: 'failed'}
  }
}

function untilAborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    signal.addEventListener('abort', () => resolve(), {once: true})
  })
}

async function holdLock(locks: LockManager, name: string, input: Claiming): Promise<LockAnswer> {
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
    input.problems.push(tabErrors.NOT_CLAIMED({name}))
    return 'failed'
  }
}

async function perform(input: Claiming, key: string, effect: TabClaimEffect): Promise<TabClaimEvent> {
  if (effect.type === 'read-id') return readId(input, key)
  if (effect.type === 'save-id') return saveId(input, key, effect.tab)
  if (effect.type === 'make-uuid') return {type: 'uuid-made', uuid: crypto.randomUUID()}
  if (input.locks === undefined) return {type: 'lock-answered', answer: 'unavailable'}
  return {type: 'lock-answered', answer: await holdLock(input.locks, `conciv-tab:${effect.tab}`, input)}
}

async function settle(input: Claiming, key: string, step: TabClaimTransition): Promise<ClaimedTab> {
  if (step.state.type === 'claimed') return {tab: step.state.tab, persist: step.state.persist, problems: input.problems}
  const [effect] = step.effects
  if (effect === undefined) return {tab: freshTabId(), persist: false, problems: input.problems}
  return settle(input, key, transitionTabClaim(step.state, await perform(input, key, effect)))
}

export function tabIdKey(widget: WidgetId): string {
  return `conciv-tab-id:${widget}`
}

export async function claimBrowserTab(input: ClaimBrowserTabInput): Promise<ClaimedTab> {
  return settle({...input, problems: []}, tabIdKey(input.widget), startTabClaim())
}
