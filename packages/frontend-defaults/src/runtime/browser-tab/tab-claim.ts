import type {Log} from 'evlog'
import {persistenceErrors, tabErrors} from '@conciv/errors'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import type {WebStorage} from '@internal/storage-history'
import {
  startTabClaim,
  transitionTabClaim,
  type ClaimedTab,
  type TabClaimEffect,
  type TabClaimEvent,
} from './tab-claim-machine.js'

export type {ClaimedTab} from './tab-claim-machine.js'

type ClaimBrowserTabInput = {
  readonly widget: string
  readonly storage: WebStorage | undefined
  readonly locks: LockManager | undefined
  readonly log: Log
}

type Claim = 'granted' | 'refused' | 'failed'

function readId(input: ClaimBrowserTabInput, key: string): TabClaimEvent {
  if (input.storage === undefined) return {type: 'id-read', read: 'unreadable'}
  try {
    const stored = BrowserTabId.safeParse(input.storage.getItem(key))
    return stored.success ? {type: 'id-read', read: 'value', tab: stored.data} : {type: 'id-read', read: 'missing'}
  } catch {
    input.log.warn({
      message: 'the browser tab id could not be read',
      action: 'persistence',
      error: persistenceErrors.NOT_READ({key}),
    })
    return {type: 'id-read', read: 'unreadable'}
  }
}

function saveId(input: ClaimBrowserTabInput, key: string, id: BrowserTabId): TabClaimEvent {
  if (input.storage === undefined) return {type: 'id-saved', saved: 'failed'}
  try {
    input.storage.setItem(key, id)
    return {type: 'id-saved', saved: 'ok'}
  } catch {
    input.log.warn({
      message: 'the browser tab id could not be saved',
      action: 'persistence',
      error: persistenceErrors.NOT_STORED({key}),
    })
    return {type: 'id-saved', saved: 'failed'}
  }
}

function holdLock(locks: LockManager, name: string, signal: AbortSignal): Promise<Claim> {
  return new Promise<Claim>((answer, fail) => {
    locks
      .request(name, {ifAvailable: true}, (lock) => {
        answer(lock === null ? 'refused' : 'granted')
        if (lock === null || signal.aborted) return
        return new Promise<void>((release) => signal.addEventListener('abort', () => release(), {once: true}))
      })
      .catch(fail)
  })
}

async function requestLock(
  input: ClaimBrowserTabInput,
  tab: BrowserTabId,
  signal: AbortSignal,
): Promise<TabClaimEvent> {
  if (input.locks === undefined) return {type: 'lock-answered', answer: 'unavailable'}
  const name = `conciv-tab:${tab}`
  const answer = await holdLock(input.locks, name, signal).catch((): Claim => {
    input.log.warn({
      message: 'the browser tab id could not be claimed',
      action: 'browser tab',
      error: tabErrors.NOT_CLAIMED({name}),
    })
    return 'failed'
  })
  return {type: 'lock-answered', answer}
}

function perform(
  input: ClaimBrowserTabInput,
  key: string,
  effect: TabClaimEffect,
  signal: AbortSignal,
): TabClaimEvent | Promise<TabClaimEvent> {
  if (effect.type === 'read-id') return readId(input, key)
  if (effect.type === 'save-id') return saveId(input, key, effect.tab)
  if (effect.type === 'make-uuid') return {type: 'uuid-made', uuid: crypto.randomUUID()}
  return requestLock(input, effect.tab, signal)
}

export async function claimBrowserTab(input: ClaimBrowserTabInput, signal: AbortSignal): Promise<ClaimedTab> {
  const key = `conciv-tab-id:${input.widget}`
  let step = startTabClaim()
  while (step.state.type !== 'claimed') {
    const [effect] = step.effects
    if (effect === undefined) return {tab: BrowserTabId.parse(`tab_${crypto.randomUUID()}`), persist: false}
    step = transitionTabClaim(step.state, await perform(input, key, effect, signal))
  }
  return {tab: step.state.tab, persist: step.state.persist}
}
