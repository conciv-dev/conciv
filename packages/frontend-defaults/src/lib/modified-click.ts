function isClick(event: Event | undefined): event is MouseEvent {
  return event?.type === 'click'
}

export function opensElsewhere(event: Event | undefined): boolean {
  if (!isClick(event)) return false
  return event.button !== 0 || [event.metaKey, event.ctrlKey, event.shiftKey, event.altKey].some(Boolean)
}
