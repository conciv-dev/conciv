import {createEventListener} from '@solid-primitives/event-listener'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {usePanelChrome} from '../app/panel-chrome.js'

export function onEscape(screen: () => Element | undefined, leave: () => void): (event: KeyboardEvent) => void {
  const layers = useLayers()
  const resizing = usePanelChrome().place.size.resizing
  let layerTook = false
  createEventListener(screen, 'keydown', (event) => (layerTook = event.defaultPrevented), {capture: true})
  return (event) => {
    if (event.key !== 'Escape' || layerTook || layers.anyOpen() || resizing()) return
    event.preventDefault()
    leave()
  }
}
