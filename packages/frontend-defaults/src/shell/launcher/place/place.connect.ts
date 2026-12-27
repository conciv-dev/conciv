import {isLeftClick} from '@zag-js/dom-query'
import type {normalizeProps} from '@zag-js/solid'
import {clamp} from 'es-toolkit'
import {
  directionCorner,
  mascotBox,
  pointSpot,
  quadrantCorner,
  readSide,
  roomyTop,
  spotBox,
  tabPercent,
  TriggerCornerSchema,
  TriggerEdgeSchema,
  type Point,
  type TriggerCorner,
  type TriggerEdge,
} from '../geometry.js'
import {PlaceSchema, readHome, type Place, type Spot} from '../place.js'
import {remToPx} from '../layout.js'
import {panelMinSize} from '../../panel/size.js'
import {parts} from './place.anatomy.js'
import * as dom from './place.dom.js'
import {hotCorner, hotEdge, isDrawerPull, type Drag} from './place.drag.js'
import {NUDGE} from './place.machine.js'
import type {PlaceApi, PlaceService} from './place.types.js'

const NO_DRAG = 'button, a, input, textarea, [role=button], [data-no-drag], [data-part=positioner]'
const FULL_PERCENT = 100

function pinnedCorner(place: Place): TriggerCorner | undefined {
  if (place.kind !== 'floating' || place.spot.kind !== 'corner') return undefined
  return place.spot.corner
}

function connect(service: PlaceService, normalize: typeof normalizeProps): PlaceApi {
  const {context, prop, scope, state, send} = service
  const value = context.get('value')
  const open = prop('open') === true
  const drag = context.get('drag')
  const launcherSize = context.get('launcherSize')
  const viewport = prop('viewport')
  const dockAllowed = prop('dockAllowed')
  const home = readHome(value)
  const bounds = {viewport, launcher: launcherSize}
  const anchor = spotBox({...bounds, spot: home.spot})
  const active = drag && !(dockAllowed && isDrawerPull(drag, value)) ? drag : null
  const markedCorner = active
    ? hotCorner({...bounds, drag: active, magnetic: prop('magnetic') || context.get('shift')})
    : null
  const markedEdge = active && !markedCorner ? hotEdge({...bounds, drag: active, dockAllowed}) : null

  function press(
    event: Pick<
      PointerEvent,
      'button' | 'preventDefault' | 'clientX' | 'clientY' | 'timeStamp' | 'pointerId' | 'shiftKey'
    >,
    from: Drag['from'],
  ) {
    if (!isLeftClick(event)) return
    event.preventDefault()
    send({
      type: 'POINTER_DOWN',
      from,
      point: {x: event.clientX, y: event.clientY},
      t: event.timeStamp,
      pointer: event.pointerId,
      shift: event.shiftKey,
    })
  }

  function setOpen(next: boolean) {
    if (typeof next === 'boolean') prop('onOpenChange')?.({open: next})
  }

  function roomy(spot: Spot): Spot {
    if (prop('sheet') || spot.kind !== 'point') return spot
    const launcher = spotBox({...bounds, spot})
    const panel = {width: prop('panelSize').width, height: panelMinSize(remToPx(1)).height}
    const top = roomyTop({launcher, panel, viewport})
    return top === launcher.top ? spot : pointSpot({mascot: {...mascotBox({spot, viewport}), top}, viewport})
  }

  function roomyPlace(place: Place): Place {
    return place.kind === 'floating' ? {...place, spot: roomy(place.spot)} : place
  }

  function moveTo(at: Point) {
    if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return
    const spot = roomy({kind: 'point', x: clamp(at.x, 0, FULL_PERCENT), y: clamp(at.y, 0, FULL_PERCENT)})
    const side = readSide({mascot: mascotBox({spot, viewport}), viewport})
    send({type: 'VALUE.SET', value: {kind: 'floating', spot, side}})
  }

  function pin(corner: TriggerCorner) {
    const parsed = TriggerCornerSchema.safeParse(corner)
    if (parsed.success) send({type: 'PIN', corner: parsed.data})
  }

  return {
    value,
    open,
    dragging: state.matches('dragging'),
    drag,
    hotEdge: markedEdge,
    hotCorner: markedCorner,
    launcherSize,
    dock(edge: TriggerEdge) {
      const parsed = TriggerEdgeSchema.safeParse(edge)
      if (!dockAllowed || !parsed.success) return
      const tab = tabPercent({edge: parsed.data, launcher: anchor, viewport})
      send({type: 'VALUE.SET', value: {kind: 'docked', edge: parsed.data, tab, home}})
    },
    float() {
      send({type: 'VALUE.SET', value: home})
    },
    moveTo,
    pin,
    setOpen,
    setValue(place) {
      const parsed = PlaceSchema.safeParse(place)
      if (parsed.success) send({type: 'VALUE.SET', value: roomyPlace(parsed.data)})
    },
    reset() {
      send({type: 'RESET'})
    },
    getRootProps() {
      return normalize.element({
        ...parts.root.attrs,
        id: dom.getRootId(scope),
        role: 'group',
        'aria-label': 'conciv launcher',
        'data-edge': value.kind === 'docked' ? value.edge : undefined,
        'data-corner': pinnedCorner(value),
        'data-drag-from': active?.moved === true ? active.from : undefined,
      })
    },
    getLauncherProps() {
      return normalize.element({
        ...parts.launcher.attrs,
        id: dom.getLauncherId(scope),
        onPointerDown(event) {
          press(event, event.currentTarget.hasAttribute('data-foot') ? 'foot' : 'launcher')
        },
        onKeyDown(event) {
          if (event.currentTarget.hasAttribute('data-foot')) return
          const dx = event.key === 'ArrowLeft' ? -NUDGE : event.key === 'ArrowRight' ? NUDGE : 0
          const dy = event.key === 'ArrowUp' ? -NUDGE : event.key === 'ArrowDown' ? NUDGE : 0
          if (!dx && !dy) return
          event.preventDefault()
          if (event.shiftKey) {
            const fallback =
              home.spot.kind === 'corner'
                ? home.spot.corner
                : quadrantCorner({at: {x: anchor.left, y: anchor.top}, size: launcherSize, viewport})
            const next = directionCorner({dx, dy, fallback})
            if (next) pin(next)
          } else {
            send({type: 'NUDGE', dx, dy})
          }
        },
      })
    },
    getTabProps() {
      return normalize.button({
        ...parts.tab.attrs,
        id: dom.getTabId(scope),
        type: 'button',
        'data-edge': value.kind === 'docked' ? value.edge : undefined,
        onPointerDown: (event) => press(event, 'tab'),
        onClick: () => setOpen(true),
      })
    },
    getDragHandleProps({from}) {
      return normalize.element({
        ...parts.panel.attrs,
        onPointerDown(event) {
          const target = event.target
          if (target instanceof scope.getWin().Element && !target.closest(NO_DRAG)) press(event, from)
        },
      })
    },
    getMarkProps() {
      return normalize.element({...parts.mark.attrs, 'aria-hidden': true})
    },
  }
}

export {connect}
