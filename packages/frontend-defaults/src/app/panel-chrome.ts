import {createContext, useContext} from 'solid-js'
import {widgetErrors} from '@conciv/errors'

type PanelChrome = {
  close: () => void
  frame: (element: HTMLElement) => void
  panel: () => HTMLElement | undefined
  widget: () => HTMLElement | undefined
}

export const PanelChromeContext = createContext<PanelChrome>()

export function usePanelChrome(): PanelChrome {
  const value = useContext(PanelChromeContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'usePanelChrome', provider: 'the panel chrome provider'})
  return value
}
