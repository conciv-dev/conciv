export * as RecorderCaptureControlMachine from './capture-control-machine.js'
import type {RecorderControl} from './rpc.js'

const CAPTURE_TTL_MS = 10 * 60 * 1000

const VIEWER_LEASE_MS = 20_000

type Capture = {
  readonly captureId: string
  readonly tabId: string
  readonly startTs: number
  readonly expiresAt: number
}

type Viewer = {readonly viewerId: string; readonly expiresAt: number}

export type CaptureRange = {readonly tabId: string; readonly startTs: number; readonly stopTs: number}

export type CaptureControlState =
  | {readonly status: 'idle'}
  | {readonly status: 'live'; readonly captures: readonly Capture[]; readonly viewers: readonly Viewer[]}
  | {readonly status: 'disposed'}

export type CaptureControlEvent =
  | {readonly type: 'capture.started'; readonly captureId: string; readonly tabId: string; readonly now: number}
  | {readonly type: 'capture.stopped'; readonly captureId: string; readonly now: number}
  | {readonly type: 'viewer.renewed'; readonly viewerId: string; readonly now: number}
  | {readonly type: 'viewer.dropped'; readonly viewerId: string; readonly now: number}
  | {readonly type: 'clock.ticked'; readonly now: number}
  | {readonly type: 'disposed'}

export type CaptureControlEffect =
  | {readonly type: 'emit'; readonly control: RecorderControl}
  | {readonly type: 'answer-stop'; readonly captureId: string; readonly range: CaptureRange | undefined}

type CaptureControlTransition = {
  readonly state: CaptureControlState
  readonly effects: readonly CaptureControlEffect[]
}

type Claims = {readonly captures: readonly Capture[]; readonly viewers: readonly Viewer[]}

const NO_CLAIMS: Claims = {captures: [], viewers: []}

const TURNED_LIVE: CaptureControlEffect = {type: 'emit', control: {type: 'live', live: true}}

const TURNED_IDLE: CaptureControlEffect = {type: 'emit', control: {type: 'live', live: false}}

const TAKE_SNAPSHOT: CaptureControlEffect = {type: 'emit', control: {type: 'snapshot'}}

const FLUSH: CaptureControlEffect = {type: 'emit', control: {type: 'flush'}}

export const initialCaptureControl: CaptureControlState = {status: 'idle'}

export function isCaptureLive(state: CaptureControlState): boolean {
  return state.status === 'live'
}

function readClaims(state: CaptureControlState): Claims {
  return state.status === 'live' ? state : NO_CLAIMS
}

function settle(claims: Claims): CaptureControlState {
  if (claims.captures.length === 0 && claims.viewers.length === 0) return {status: 'idle'}
  return {status: 'live', captures: claims.captures, viewers: claims.viewers}
}

function expire(state: CaptureControlState, now: number): CaptureControlTransition {
  const claims = readClaims(state)
  const captures = claims.captures.filter((capture) => capture.expiresAt > now)
  const viewers = claims.viewers.filter((viewer) => viewer.expiresAt > now)
  if (captures.length === claims.captures.length && viewers.length === claims.viewers.length)
    return {state, effects: []}
  const next = settle({captures, viewers})
  return {state: next, effects: isCaptureLive(next) ? [] : [TURNED_IDLE]}
}

function followWith(
  expired: CaptureControlTransition,
  step: (state: CaptureControlState) => CaptureControlTransition,
): CaptureControlTransition {
  const next = step(expired.state)
  return {state: next.state, effects: [...expired.effects, ...next.effects]}
}

function startCapture(
  state: CaptureControlState,
  started: {readonly captureId: string; readonly tabId: string; readonly now: number},
): CaptureControlTransition {
  const claims = readClaims(state)
  const {captureId, tabId, now} = started
  return {
    state: settle({
      ...claims,
      captures: [...claims.captures, {captureId, tabId, startTs: now, expiresAt: now + CAPTURE_TTL_MS}],
    }),
    effects: [TURNED_LIVE, TAKE_SNAPSHOT, FLUSH],
  }
}

function stopCapture(state: CaptureControlState, captureId: string, now: number): CaptureControlTransition {
  const claims = readClaims(state)
  const capture = claims.captures.find((candidate) => candidate.captureId === captureId)
  if (!capture) return {state, effects: [{type: 'answer-stop', captureId, range: undefined}]}
  const next = settle({...claims, captures: claims.captures.filter((candidate) => candidate !== capture)})
  return {
    state: next,
    effects: [
      FLUSH,
      isCaptureLive(next) ? TURNED_LIVE : TURNED_IDLE,
      {type: 'answer-stop', captureId, range: {tabId: capture.tabId, startTs: capture.startTs, stopTs: now}},
    ],
  }
}

function renewViewer(state: CaptureControlState, viewerId: string, now: number): CaptureControlTransition {
  const claims = readClaims(state)
  const known = claims.viewers.some((viewer) => viewer.viewerId === viewerId)
  const viewers = [
    ...claims.viewers.filter((viewer) => viewer.viewerId !== viewerId),
    {viewerId, expiresAt: now + VIEWER_LEASE_MS},
  ]
  const next = settle({...claims, viewers})
  if (known) return {state: next, effects: []}
  const turnsLive: readonly CaptureControlEffect[] =
    viewers.length === 1 && claims.captures.length === 0 ? [TURNED_LIVE] : []
  return {state: next, effects: [...turnsLive, TAKE_SNAPSHOT, FLUSH]}
}

function dropViewer(state: CaptureControlState, viewerId: string): CaptureControlTransition {
  const claims = readClaims(state)
  if (!claims.viewers.some((viewer) => viewer.viewerId === viewerId)) return {state, effects: []}
  const next = settle({...claims, viewers: claims.viewers.filter((viewer) => viewer.viewerId !== viewerId)})
  return {state: next, effects: isCaptureLive(next) ? [] : [TURNED_IDLE]}
}

export function transitionCaptureControl(
  state: CaptureControlState,
  event: CaptureControlEvent,
): CaptureControlTransition {
  if (state.status === 'disposed') return {state, effects: []}
  if (event.type === 'disposed') return {state: {status: 'disposed'}, effects: []}
  const expired = expire(state, event.now)
  if (event.type === 'clock.ticked') return expired
  if (event.type === 'capture.started')
    return followWith(expired, (current) =>
      startCapture(current, {captureId: event.captureId, tabId: event.tabId, now: event.now}),
    )
  if (event.type === 'capture.stopped')
    return followWith(expired, (current) => stopCapture(current, event.captureId, event.now))
  if (event.type === 'viewer.renewed')
    return followWith(expired, (current) => renewViewer(current, event.viewerId, event.now))
  return followWith(expired, (current) => dropViewer(current, event.viewerId))
}
