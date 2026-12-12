import {Show, createResource, onCleanup, untrack, type JSX} from 'solid-js'
import type {Log} from 'evlog'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {persistenceErrors, tabErrors} from '@conciv/errors'
import {BrowserTabId, type WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {WebStorage} from '@internal/storage-history'
import {BrowserTabContext} from '../../app/context.js'
import {readSessionStorage} from '../persistence/session-storage.js'
import {
  startTabClaim,
  transitionTabClaim,
  type ClaimedTab,
  type TabClaimEffect,
  type TabClaimEvent,
  type TabClaimTransition,
} from './tab-claim-machine.js'

export type HeldTab = ClaimedTab & {readonly release: () => void}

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
    const cause = persistenceErrors.NOT_READ({key})
    input.log.warn({message: 'the browser tab id could not be read', action: 'persistence', cause})
    return {type: 'id-read', read: 'unreadable'}
  }
}

function saveId(input: ClaimBrowserTabInput, key: string, id: BrowserTabId): TabClaimEvent {
  if (input.storage === undefined) return {type: 'id-saved', saved: 'failed'}
  try {
    input.storage.setItem(key, id)
    return {type: 'id-saved', saved: 'ok'}
  } catch {
    const cause = persistenceErrors.NOT_STORED({key})
    input.log.warn({message: 'the browser tab id could not be saved', action: 'persistence', cause})
    return {type: 'id-saved', saved: 'failed'}
  }
}

async function holdLock(input: ClaimBrowserTabInput, locks: LockManager, name: string, held: Promise<void>) {
  try {
    return await new Promise<Claim>((resolve, reject) => {
      locks
        .request(name, {ifAvailable: true}, (lock) => {
          resolve(lock === null ? 'refused' : 'granted')
          return lock === null ? undefined : held
        })
        .catch(reject)
    })
  } catch {
    const cause = tabErrors.NOT_CLAIMED({name})
    input.log.warn({message: 'the browser tab id could not be claimed', action: 'browser tab', cause})
    return 'failed'
  }
}

async function perform(
  input: ClaimBrowserTabInput,
  key: string,
  held: Promise<void>,
  effect: TabClaimEffect,
): Promise<TabClaimEvent> {
  if (effect.type === 'read-id') return readId(input, key)
  if (effect.type === 'save-id') return saveId(input, key, effect.tab)
  if (effect.type === 'make-uuid') return {type: 'uuid-made', uuid: crypto.randomUUID()}
  if (input.locks === undefined) return {type: 'lock-answered', answer: 'unavailable'}
  return {type: 'lock-answered', answer: await holdLock(input, input.locks, `conciv-tab:${effect.tab}`, held)}
}

async function settle(
  input: ClaimBrowserTabInput,
  key: string,
  held: Promise<void>,
  step: TabClaimTransition,
): Promise<ClaimedTab> {
  if (step.state.type === 'claimed') return {tab: step.state.tab, persist: step.state.persist}
  const [effect] = step.effects
  if (effect === undefined) return {tab: BrowserTabId.parse(`tab_${crypto.randomUUID()}`), persist: false}
  return settle(input, key, held, transitionTabClaim(step.state, await perform(input, key, held, effect)))
}

export async function claimBrowserTab(input: ClaimBrowserTabInput): Promise<HeldTab> {
  const held = Promise.withResolvers<void>()
  const claimed = await settle(input, `conciv-tab-id:${input.widget}`, held.promise, startTabClaim())
  return {...claimed, release: () => held.resolve()}
}

function tabStorage(): Storage | undefined {
  try {
    return readSessionStorage()
  } catch (error) {
    reportError(error)
    return undefined
  }
}

export function BrowserTabProvider(props: {
  widget: WidgetId | undefined
  tab: ClaimedTab | 'claim' | undefined
  children: JSX.Element
}): JSX.Element {
  const asked = untrack(() => props.tab)
  const widget = untrack(() => props.widget)
  if (asked !== 'claim' || widget === undefined)
    return (
      <BrowserTabContext.Provider value={asked === 'claim' ? undefined : asked}>
        {props.children}
      </BrowserTabContext.Provider>
    )
  const claiming = claimBrowserTab({
    widget,
    storage: tabStorage(),
    locks: typeof navigator === 'undefined' ? undefined : navigator.locks,
    log: useLog(),
  })
  onCleanup(() => void claiming.then((held) => held.release()))
  const [claimed] = createResource(() => claiming.then(({tab, persist}): ClaimedTab => ({tab, persist})))
  return (
    <Show when={claimed()} keyed>
      {(tab) => <BrowserTabContext.Provider value={tab}>{props.children}</BrowserTabContext.Provider>}
    </Show>
  )
}
