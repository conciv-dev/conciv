import {BrowserTabId} from '@conciv/types/chat-types'

const MAX_TAB_SEGMENTS = 8

export type ClaimedTab = {readonly tab: BrowserTabId; readonly persist: boolean}

type TabClaimState =
  | {readonly type: 'reading'}
  | {
      readonly type: 'making'
      readonly parent: BrowserTabId | undefined
      readonly save: boolean
      readonly refusals: number
    }
  | {readonly type: 'saving'; readonly tab: BrowserTabId; readonly refusals: number}
  | {readonly type: 'locking'; readonly tab: BrowserTabId; readonly refusals: number}
  | ({readonly type: 'claimed'} & ClaimedTab)

export type TabClaimEvent =
  | {readonly type: 'id-read'; readonly read: 'missing' | 'unreadable'}
  | {readonly type: 'id-read'; readonly read: 'value'; readonly tab: BrowserTabId}
  | {readonly type: 'uuid-made'; readonly uuid: string}
  | {readonly type: 'lock-answered'; readonly answer: 'granted' | 'refused' | 'unavailable' | 'failed'}
  | {readonly type: 'id-saved'; readonly saved: 'ok' | 'failed'}

export type TabClaimEffect =
  | {readonly type: 'read-id'}
  | {readonly type: 'make-uuid'}
  | {readonly type: 'request-lock'; readonly tab: BrowserTabId}
  | {readonly type: 'save-id'; readonly tab: BrowserTabId}

export type TabClaimTransition = {readonly state: TabClaimState; readonly effects: readonly TabClaimEffect[]}

function deriveTab(parent: BrowserTabId | undefined, uuid: string): BrowserTabId {
  if (parent === undefined || parent.split('.').length >= MAX_TAB_SEGMENTS) return BrowserTabId.parse(`tab_${uuid}`)
  return BrowserTabId.parse(`${parent}.${uuid}`)
}

function claimed(tab: BrowserTabId, persist: boolean): TabClaimTransition {
  return {state: {type: 'claimed', tab, persist}, effects: []}
}

function locking(tab: BrowserTabId, refusals: number): TabClaimTransition {
  return {state: {type: 'locking', tab, refusals}, effects: [{type: 'request-lock', tab}]}
}

function making(parent: BrowserTabId | undefined, save: boolean, refusals: number): TabClaimTransition {
  return {state: {type: 'making', parent, save, refusals}, effects: [{type: 'make-uuid'}]}
}

export function startTabClaim(): TabClaimTransition {
  return {state: {type: 'reading'}, effects: [{type: 'read-id'}]}
}

function afterRead(event: Extract<TabClaimEvent, {type: 'id-read'}>): TabClaimTransition {
  if (event.read === 'value') return locking(event.tab, 0)
  return making(undefined, event.read === 'missing', 0)
}

function afterUuid(state: Extract<TabClaimState, {type: 'making'}>, uuid: string): TabClaimTransition {
  const tab = deriveTab(state.parent, uuid)
  if (!state.save) return claimed(tab, false)
  return {state: {type: 'saving', tab, refusals: state.refusals}, effects: [{type: 'save-id', tab}]}
}

function afterLock(
  state: Extract<TabClaimState, {type: 'locking'}>,
  answer: Extract<TabClaimEvent, {type: 'lock-answered'}>['answer'],
): TabClaimTransition {
  if (answer === 'granted') return claimed(state.tab, true)
  if (answer === 'refused' && state.refusals === 0) return making(state.tab, true, state.refusals + 1)
  return making(undefined, false, state.refusals + 1)
}

export function transitionTabClaim(state: TabClaimState, event: TabClaimEvent): TabClaimTransition {
  if (state.type === 'reading' && event.type === 'id-read') return afterRead(event)
  if (state.type === 'making' && event.type === 'uuid-made') return afterUuid(state, event.uuid)
  if (state.type === 'saving' && event.type === 'id-saved')
    return event.saved === 'ok' ? locking(state.tab, state.refusals) : claimed(state.tab, false)
  if (state.type === 'locking' && event.type === 'lock-answered') return afterLock(state, event.answer)
  return {state, effects: []}
}
