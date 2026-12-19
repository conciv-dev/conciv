import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {usePanelChrome} from '../app/panel-chrome.js'

export function onEscape(leave: () => void): (event: KeyboardEvent) => void {
  const layers = useLayers()
  const resizing = usePanelChrome().place.size.resizing
  return (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || layers.anyOpen() || resizing()) return
    event.preventDefault()
    leave()
  }
}
