import {contains, isLeftClick} from '@zag-js/dom-query'
import type {normalizeProps} from '@zag-js/solid'
import {parts} from './fold.anatomy.js'
import * as dom from './fold.dom.js'
import type {FoldApi, FoldService} from './fold.types.js'

const FOLD_MOTION = 'titlebar-fold-motion'
const FADE = 'titlebar-fade'
const FADED = 'titlebar-fade pointer-events-none'
const FADED_AT = 0.5
const LINE = 'titlebar-line'

function connect(service: FoldService, normalize: typeof normalizeProps): FoldApi {
  const {context, prop, scope, send} = service
  const fold = context.get('fold')
  const folded = fold >= 1
  const smooth = context.get('smooth')

  function crosses(event: {currentTarget: EventTarget | null; relatedTarget: EventTarget | null}): boolean {
    return !(event.currentTarget instanceof scope.getWin().Node && contains(event.currentTarget, event.relatedTarget))
  }

  function shows(target: EventTarget | null): boolean {
    return target instanceof scope.getWin().Element && target.matches(':focus-visible')
  }

  return {
    fold,
    folded,
    roomy: context.get('roomy'),
    statusShown: context.get('statusShown'),
    hold(source) {
      send({type: 'HOLD', source})
    },
    release(source) {
      send({type: 'RELEASE', source})
    },
    getRootProps() {
      return normalize.element({
        ...parts.root.attrs,
        id: dom.getRootId(scope),
        class: smooth ? FOLD_MOTION : undefined,
        'data-folded': folded ? '' : undefined,
        style: {'--fold': String(fold)},
      })
    },
    getBarProps() {
      return normalize.element({
        ...parts.bar.attrs,
        id: dom.getBarId(scope),
        class: fold >= FADED_AT ? LINE : undefined,
        'data-folded': folded ? '' : undefined,
        'on:pointerover'(event: PointerEvent) {
          if (event.pointerType !== 'touch' && event.buttons === 0 && crosses(event)) send({type: 'POINTER_ENTER'})
        },
        'on:pointerout'(event: PointerEvent) {
          if (event.pointerType !== 'touch' && crosses(event)) send({type: 'POINTER_LEAVE'})
        },
        'on:focusin'(event: FocusEvent) {
          send({type: shows(event.target) ? 'FOCUS_IN' : 'FOCUS_OUT'})
        },
        'on:focusout'(event: FocusEvent) {
          if (crosses(event)) send({type: 'FOCUS_OUT'})
        },
        'on:pointerdown'(event: PointerEvent) {
          if (isLeftClick(event)) send({type: 'PRESS', point: {x: event.clientX, y: event.clientY}})
        },
        'on:click'(event: MouseEvent) {
          send({type: 'CLICK', point: {x: event.clientX, y: event.clientY}, keyboard: event.detail === 0})
        },
      })
    },
    getContentProps() {
      return normalize.element({...parts.content.attrs, 'data-overlay': prop('scroll') ? '' : undefined})
    },
    getKeepProps() {
      return normalize.element({...parts.keep.attrs})
    },
    getFadeProps() {
      return normalize.element({...parts.fade.attrs, class: fold >= FADED_AT ? FADED : FADE})
    },
  }
}

export {connect}
