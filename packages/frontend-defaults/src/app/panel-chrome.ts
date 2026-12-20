import {createContext, useContext} from 'solid-js'
import {widgetErrors} from '@conciv/errors'
import type {Placement} from '../shell/placement.js'

type PanelChrome = {
  close: () => void
  frame: (element: HTMLElement) => void
  panel: () => HTMLElement | undefined
  widget: () => HTMLElement | undefined
  place: Placement
}

export const PanelChromeContext = createContext<PanelChrome>()

export function usePanelChrome(): PanelChrome {
  const value = useContext(PanelChromeContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'usePanelChrome', provider: 'the panel chrome provider'})
  return value
}
