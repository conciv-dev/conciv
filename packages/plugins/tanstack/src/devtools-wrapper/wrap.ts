import {createElement, useEffect, useRef, useState, type ReactElement, type ReactNode} from 'react'
import {
  DEVTOOLS_ANNOUNCE_EVENT,
  DEVTOOLS_ASK_EVENT,
  DEVTOOLS_GONE_EVENT,
  DEVTOOLS_PANEL_EVENT,
  DEVTOOLS_SHOWN_EVENT,
  type DevtoolsAnnounce,
  type DevtoolsCorner,
  type DevtoolsGone,
  type DevtoolsPanel,
} from '../devtools-channel.js'
import type {Devtool} from '../devtools-flight-machine.js'

function readShown(event: Event, devtool: Devtool): boolean | null {
  const detail: {devtool?: unknown; shown?: unknown} = (event instanceof CustomEvent ? event.detail : null) ?? {}
  return detail.devtool === devtool && typeof detail.shown === 'boolean' ? detail.shown : null
}

export function wrapDevtools<Props>(
  devtool: Devtool,
  corner: (props: Props) => DevtoolsCorner,
  render: (shown: boolean, props: Props) => ReactNode,
) {
  return function WrappedDevtools(props: Props): ReactElement {
    const element = useRef<HTMLDivElement>(null)
    const placed = corner(props)
    const [shown, setShown] = useState<boolean | null>(null)
    useEffect(() => {
      const node = element.current
      if (node === null) return
      const wrapper: DevtoolsAnnounce = {devtool, element: node, corner: placed}
      const announce = () => window.dispatchEvent(new CustomEvent(DEVTOOLS_ANNOUNCE_EVENT, {detail: wrapper}))
      const show = (event: Event) => {
        const next = readShown(event, devtool)
        if (next !== null) setShown(next)
      }
      window.addEventListener(DEVTOOLS_SHOWN_EVENT, show)
      window.addEventListener(DEVTOOLS_ASK_EVENT, announce)
      announce()
      return () => {
        window.removeEventListener(DEVTOOLS_SHOWN_EVENT, show)
        window.removeEventListener(DEVTOOLS_ASK_EVENT, announce)
        window.dispatchEvent(new CustomEvent<DevtoolsGone>(DEVTOOLS_GONE_EVENT, {detail: wrapper}))
      }
    }, [placed])
    return createElement('div', {ref: element}, shown === null ? null : render(shown, props))
  }
}

export function announcePanel(panel: DevtoolsPanel): void {
  if (typeof window === 'undefined') return
  const announce = () => window.dispatchEvent(new CustomEvent<DevtoolsPanel>(DEVTOOLS_PANEL_EVENT, {detail: panel}))
  window.addEventListener(DEVTOOLS_ASK_EVENT, announce)
  announce()
}
