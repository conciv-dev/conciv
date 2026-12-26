import {createStore, type SetStoreFunction} from 'solid-js/store'
import type {LiveRects, PaintedBy} from './live-page.js'
import type {OverlayLayer, OverlayStanding, Scene} from './overlay-rpc.js'

export type LayerFlags = Readonly<Record<OverlayLayer, boolean>>

export const EVERY_LAYER: readonly OverlayLayer[] = ['fom', 'dom', 'cssom', 'com', 'src']

export type SceneHeld =
  | {readonly status: 'idle'}
  | {readonly status: 'loading'}
  | {readonly status: 'ready'; readonly scene: Scene}
  | {readonly status: 'failed'; readonly reason: string}

export type OverlayStandingHeld =
  | {readonly status: 'idle'}
  | {readonly status: 'checking'}
  | {readonly status: 'read'; readonly standing: OverlayStanding}
  | {readonly status: 'failed'; readonly reason: string}

export type Viewport = {readonly w: number; readonly h: number}

export type OverlayState = {
  readonly on: boolean
  readonly nonce: number
  readonly view: Viewport
  readonly layers: LayerFlags
  readonly revision: string | null
  readonly scene: SceneHeld
  readonly standing: OverlayStandingHeld
  readonly rects: LiveRects
  readonly painted: ReadonlyMap<string, PaintedBy> | null
  readonly hovered: string | null
  readonly pinned: string | null
  readonly expanded: ReadonlySet<string>
}

export type OverlayWrites = SetStoreFunction<OverlayState>

export type OverlayHeld = {readonly state: OverlayState; readonly write: OverlayWrites}

const STARTS_ON: LayerFlags = {fom: true, dom: true, cssom: false, com: false, src: false}

export const createOverlayState = (): OverlayHeld => {
  const [state, write] = createStore<OverlayState>({
    on: false,
    nonce: 0,
    view: {w: 0, h: 0},
    layers: STARTS_ON,
    revision: null,
    scene: {status: 'idle'},
    standing: {status: 'idle'},
    rects: new Map(),
    painted: null,
    hovered: null,
    pinned: null,
    expanded: new Set(),
  })
  return {state, write}
}

export const setLayer = (held: OverlayHeld, layer: OverlayLayer, on: boolean): void => {
  held.write({layers: {...held.state.layers, [layer]: on}})
}
