import type {Accessor} from 'solid-js'
import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'
import type {ReaderScroll} from '@conciv/ui-kit-chat'
import type {Point} from '@conciv/ui-kit-system'

interface TitleBarScroll {
  reader: Accessor<ReaderScroll>
}

interface FoldProps {
  id?: string
  ids?: {root?: string; bar?: string}
  getRootNode?: () => ShadowRoot | Document | Node
  scroll?: TitleBarScroll | undefined
  generation: number
}

type FoldState = 'open' | 'following' | 'settling' | 'folded' | 'aiming' | 'peeking' | 'leaving'

type FoldMotion = 'track' | 'settle'

interface FoldSchema {
  props: FoldProps
  context: {
    fold: number
    rest: number
    motion: FoldMotion
    holds: string[]
    pointerInside: boolean
    focusInside: boolean
    roomy: boolean
    statusShown: boolean
  }
  state: FoldState
  refs: {scroll: TitleBarScroll | undefined; travel: number; reach: number; pressedAt: Point | null}
  guard: 'canFold' | 'isBackward' | 'isClick' | 'foldsForward' | 'letsGo' | 'restsFolded' | 'restsOpen'
  effect: 'trackRoomy' | 'waitForGrace' | 'waitForIntent' | 'waitForPause'
  action:
    | 'measureReach'
    | 'applyTravel'
    | 'clearFold'
    | 'foldFully'
    | 'rememberFold'
    | 'peek'
    | 'restoreFold'
    | 'addHold'
    | 'removeHold'
    | 'setPointer'
    | 'setFocus'
    | 'setPressed'
    | 'setRoomy'
  event:
    | {type: 'TRAVEL'; delta: number}
    | {type: 'PRESS'; point: Point}
    | {type: 'CLICK'; point: Point; keyboard: boolean}
    | {type: 'HOLD' | 'RELEASE'; source: string}
    | {type: 'RESIZE'; roomy: boolean; statusShown: boolean}
    | {
        type:
          | 'SCROLL_END'
          | 'RESET'
          | 'GRACE_DONE'
          | 'INTENT_DONE'
          | 'PAUSE_DONE'
          | 'POINTER_ENTER'
          | 'POINTER_LEAVE'
          | 'FOCUS_IN'
          | 'FOCUS_OUT'
      }
}

type FoldService = Service<FoldSchema>

interface FoldApi<T extends PropTypes = PropTypes> {
  fold: number
  folded: boolean
  roomy: boolean
  statusShown: boolean
  hold(source: string): void
  release(source: string): void
  getRootProps(): T['element']
  getBarProps(): T['element']
  getContentProps(): T['element']
  getKeepProps(): T['element']
  getFadeProps(): T['element']
}

export type {FoldApi, FoldMotion, FoldProps, FoldSchema, FoldService, TitleBarScroll}
