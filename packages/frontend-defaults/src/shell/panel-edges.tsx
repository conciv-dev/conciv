import {createResizable} from '@conciv/ui-kit-system'
import type {Accessor, JSX} from 'solid-js'

const PANEL_HEIGHT_INSET_REM = 7.5
const PANEL_DEFAULT_HEIGHT_PX = 750
const PANEL_MIN_HEIGHT = 400
const PANEL_MIN_WIDTH = 448
const PANEL_DEFAULT_WIDTH = 500

const PANEL_TICK_TOP =
  'absolute inset-inline-0 top-0 h-1.25 pointer-events-none [background-image:repeating-linear-gradient(90deg,var(--chat-perforation)_0_1px,transparent_1px_12px)]'
const PANEL_TICK_LEFT =
  'absolute inset-block-0 left-0 w-1 -z-1 pointer-events-none [background-image:repeating-linear-gradient(180deg,var(--chat-perforation)_0_1px,transparent_1px_12px)]'
const RESIZE =
  'absolute z-[3] focus-visible:outline-none focus-visible:bg-chat-accent-20 focus-visible:ring-inset-accent'
const RESIZE_Y = 'left-0 right-0 h-2 cursor-ns-resize'
const RESIZE_X = 'top-0 bottom-0 w-2 cursor-ew-resize'

function panelHeightCap(viewportHeightPx: number, fontSizePx: number): number {
  return viewportHeightPx - PANEL_HEIGHT_INSET_REM * fontSizePx
}

function defaultPanelHeight(viewportHeightPx: number, fontSizePx: number): number {
  return Math.min(PANEL_DEFAULT_HEIGHT_PX, viewportHeightPx * 0.9, panelHeightCap(viewportHeightPx, fontSizePx))
}

function rootFontSizePx(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
}

type PanelAnchor = {
  anchoredBottom: Accessor<boolean>
  anchoredRight: Accessor<boolean>
  widthCap: Accessor<number>
}

export type PanelResize = {
  height: ReturnType<typeof createResizable>
  width: ReturnType<typeof createResizable>
}

export function createPanelResize(options: PanelAnchor & {close: () => void}): PanelResize {
  return {
    height: createResizable({
      initial: defaultPanelHeight(window.innerHeight, rootFontSizePx()),
      min: PANEL_MIN_HEIGHT,
      max: () => panelHeightCap(window.innerHeight, rootFontSizePx()),
      collapseAt: 140,
      storageKey: 'conciv-modal-height',
      grow: () => (options.anchoredBottom() ? 'up' : 'down'),
      onCollapse: options.close,
    }),
    width: createResizable({
      initial: PANEL_DEFAULT_WIDTH,
      min: PANEL_MIN_WIDTH,
      max: options.widthCap,
      storageKey: 'conciv-modal-width',
      grow: () => (options.anchoredRight() ? 'left' : 'right'),
    }),
  }
}

export function PanelEdges(props: PanelAnchor & {resize: PanelResize}): JSX.Element {
  return (
    <>
      <div class={PANEL_TICK_TOP} aria-hidden="true" />
      <div class={PANEL_TICK_LEFT} aria-hidden="true" />
      <div
        class={`${RESIZE}  ${RESIZE_Y}  ${props.anchoredBottom() ? 'top-0' : 'bottom-0'}`}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize chat height"
        aria-valuemin={PANEL_MIN_HEIGHT}
        aria-valuenow={Math.round(props.resize.height.size())}
        tabindex={0}
        onPointerDown={(event) => props.resize.height.onPointerDown(event)}
        onKeyDown={(event) => props.resize.height.onKeyDown(event)}
      />
      <div
        class={`${RESIZE}  ${RESIZE_X}  ${props.anchoredRight() ? 'left-0' : 'right-0'}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chat width"
        aria-valuemin={PANEL_MIN_WIDTH}
        aria-valuemax={Math.round(props.widthCap())}
        aria-valuenow={Math.round(props.resize.width.size())}
        tabindex={0}
        onPointerDown={(event) => props.resize.width.onPointerDown(event)}
        onKeyDown={(event) => props.resize.width.onKeyDown(event)}
      />
    </>
  )
}
