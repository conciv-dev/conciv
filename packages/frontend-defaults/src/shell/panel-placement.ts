import type {JSX} from 'solid-js'
import {panelPlacement} from '../lib/draggable-position.js'
import type {useFabAnchor} from '../app/context.js'
import type {PanelResize} from './panel-edges.js'

const PANEL_BASE =
  'fixed flex flex-col text-chat-text font-normal text-[0.875rem] leading-[1.45] font-chat overflow-hidden [container-type:size]'
const PANEL_CARD =
  '[background:var(--chat-bg)] w-125 h-[min(750px,90vh)] [border:1px_solid_var(--chat-line)] [border-radius:var(--chat-radius-lg)] shadow-chat-lg'
const PANEL_SHEET = '[background:var(--chat-bg)] inset-0 w-full h-full rounded-none pad-safe'
const PANEL_OPEN =
  'pointer-events-auto visible trans-pop-in opacity-100 [transform:none] starting:opacity-0 starting:[transform:translateY(8px)_scale(0.98)]'
const PANEL_CLOSING = 'pointer-events-none invisible trans-pop-out opacity-0 [transform:translateY(8px)_scale(0.98)]'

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
