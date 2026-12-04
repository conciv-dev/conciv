import type {Devtool} from './devtools-flight-machine.js'

export const DEVTOOLS_ANNOUNCE_EVENT = 'conciv:tanstack-devtools-announce'
export type DevtoolsAnnounce = {readonly devtool: Devtool; readonly element: HTMLElement | null}

export const DEVTOOLS_GONE_EVENT = 'conciv:tanstack-devtools-gone'
export type DevtoolsGone = {readonly devtool: Devtool}

export const DEVTOOLS_ASK_EVENT = 'conciv:tanstack-devtools-ask'

export const DEVTOOLS_SHOWN_EVENT = 'conciv:tanstack-devtools-shown'
export type DevtoolsShown = {readonly devtool: Devtool; readonly shown: boolean}
