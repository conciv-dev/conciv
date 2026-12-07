import {clamp} from 'es-toolkit'
import type {normalizeProps} from '@zag-js/solid'
import {parts} from './place.anatomy.js'
import * as dom from './place.dom.js'
import type {PlaceApi, PlaceService} from './place.types.js'

const FULL_PERCENT = 100

function connect(service: PlaceService, normalize: typeof normalizeProps): PlaceApi {
  const {context, prop, scope, send} = service
  const current = context.get('current')
  const {phase, place} = current

  const getLauncherProps = () =>
    normalize.element({
      ...parts.launcher.attrs,
      id: dom.getLauncherId(scope),
      'data-phase': phase,
      'data-place': place.kind,
    })

  return {
    place,
    phase,
    gesture: current.phase === 'idle' ? null : current.gesture,
    dock(edge) {
      send({type: 'choose', at: edge})
    },
    float() {
      send({type: 'choose', at: 'float'})
    },
    moveTo(at) {
      send({
        type: 'place.set',
        place: {
          kind: 'floating',
          spot: {kind: 'point', x: clamp(at.x, 0, FULL_PERCENT), y: clamp(at.y, 0, FULL_PERCENT)},
        },
      })
    },
    pin(corner) {
      send({type: 'pin', dx: corner.endsWith('left') ? -1 : 1, dy: corner.startsWith('top') ? -1 : 1})
    },
    openPanel() {
      prop('onOpenRequest')?.()
    },
    closePanel() {
      prop('onCloseRequest')?.()
    },
    reset() {
      send({type: 'reset'})
    },
    send(event) {
      send(event)
    },
    getRootProps() {
      return normalize.element({
        ...parts.root.attrs,
        id: dom.getRootId(scope),
        'data-phase': phase,
        'data-place': place.kind,
      })
    },
    getLauncherProps,
    getTabProps() {
      return normalize.button({
        ...parts.tab.attrs,
        id: dom.getTabId(scope),
        type: 'button',
        'data-phase': phase,
        'data-place': place.kind,
      })
    },
    getPanelProps() {
      return normalize.element({
        ...parts.panel.attrs,
        id: dom.getPanelId(scope),
        'data-phase': phase,
        'data-place': place.kind,
      })
    },
  }
}

export {connect}
