import type {JSX} from 'solid-js'
import {panelPlacement} from '../lib/draggable-position.js'
import type {useFabAnchor} from '../app/context.js'
import type {PanelResize} from './panel-edges.js'

const PANEL_BASE =
  'fixed flex flex-col text-chat-text font-normal text-chat-body leading-chat font-chat overflow-hidden container-size'
const PANEL_CARD = 'bg-chat-bg w-125 h-panel-float border border-chat-line rounded-chat-lg shadow-chat-lg'
const PANEL_SHEET = 'bg-chat-bg inset-0 w-full h-full rounded-none pad-safe'
const PANEL_OPEN =
  'pointer-events-auto visible trans-pop-in opacity-100 transform-none starting:opacity-0 starting:transform-pop-from'
const PANEL_CLOSING = 'pointer-events-none invisible trans-pop-out opacity-0 transform-pop-from'

export function panelClass(sheet: boolean, open: boolean): string {
  return `${PANEL_BASE} ${sheet ? PANEL_SHEET : PANEL_CARD} ${open ? PANEL_OPEN : PANEL_CLOSING}`
}

export function panelStyle(
  sheet: boolean,
  anchor: ReturnType<ReturnType<typeof useFabAnchor>>,
  resize: PanelResize,
): JSX.CSSProperties | undefined {
  if (sheet) return undefined
  return {...panelPlacement(anchor), height: `${resize.height.size()}px`, width: `${resize.width.size()}px`}
}
