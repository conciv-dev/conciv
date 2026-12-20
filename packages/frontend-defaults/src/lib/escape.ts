import {useLayers} from '@internal/frontend-app-api/lib/layers'

function insideEditor(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.isContentEditable
}

export function leaveOnEscape(leave: () => void): (event: KeyboardEvent) => void {
  const layers = useLayers()
  return (event) => {
    if (event.key !== 'Escape' || layers.anyOpen()) return
    if (event.defaultPrevented && !insideEditor(event.target)) return
    event.preventDefault()
    leave()
  }
}
