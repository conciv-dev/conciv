import type {createElement} from 'react'
import type {createRoot} from 'react-dom/client'
import type {TanStackRouterDevtoolsPanel} from '@tanstack/react-router-devtools'
import type {ReactQueryDevtoolsPanel} from '@tanstack/react-query-devtools'
import type {Devtool} from './devtools-flight-machine.js'

export const DEVTOOLS_ANNOUNCE_EVENT = 'conciv:tanstack-devtools-announce'
export type DevtoolsAnnounce = {readonly devtool: Devtool; readonly element: HTMLElement | null}

export const DEVTOOLS_GONE_EVENT = 'conciv:tanstack-devtools-gone'
export type DevtoolsGone = {readonly devtool: Devtool}

export const DEVTOOLS_ASK_EVENT = 'conciv:tanstack-devtools-ask'

export const DEVTOOLS_SHOWN_EVENT = 'conciv:tanstack-devtools-shown'
export type DevtoolsShown = {readonly devtool: Devtool; readonly shown: boolean}

type ReactParts = {readonly createElement: typeof createElement; readonly createRoot: typeof createRoot}

export const DEVTOOLS_PANEL_EVENT = 'conciv:tanstack-devtools-panel'
export type RouterPanel = ReactParts & {readonly devtool: 'router'; readonly Panel: typeof TanStackRouterDevtoolsPanel}
export type QueryPanel = ReactParts & {readonly devtool: 'query'; readonly Panel: typeof ReactQueryDevtoolsPanel}
export type DevtoolsPanel = RouterPanel | QueryPanel

export function isDevtoolsPanel(detail: unknown): detail is DevtoolsPanel {
  return (
    typeof detail === 'object' &&
    detail !== null &&
    'devtool' in detail &&
    (detail.devtool === 'router' || detail.devtool === 'query') &&
    'createElement' in detail &&
    typeof detail.createElement === 'function' &&
    'createRoot' in detail &&
    typeof detail.createRoot === 'function' &&
    'Panel' in detail &&
    typeof detail.Panel === 'function'
  )
}
