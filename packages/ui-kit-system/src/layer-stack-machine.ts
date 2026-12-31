type LayerEntry = {
  readonly id: number
  readonly status: 'open' | 'closing'
  readonly ownsEscape: boolean
  readonly isOpen: () => boolean
}

type LayerStackState = {readonly issued: number; readonly entries: readonly LayerEntry[]}

type LayerStackEvent =
  | {type: 'open'; ownsEscape: boolean; isOpen: () => boolean}
  | {type: 'activate'; id: number}
  | {type: 'close'; id: number}
  | {type: 'closed'; id: number}

function topOpen(state: LayerStackState): LayerEntry | undefined {
  const open = (entry: LayerEntry) => entry.status === 'open' && entry.isOpen()
  return (
    state.entries.findLast((entry) => entry.ownsEscape && open(entry)) ??
    state.entries.findLast((entry) => !entry.ownsEscape && open(entry))
  )
}

function escapeTarget(state: LayerStackState): number | undefined {
  return topOpen(state)?.id
}

function transitionLayers(event: LayerStackEvent, previous: LayerStackState): LayerStackState {
  const {issued, entries} = previous
  if (event.type === 'open') {
    const id = issued + 1
    return {issued: id, entries: [...entries, {id, status: 'open', ownsEscape: event.ownsEscape, isOpen: event.isOpen}]}
  }

  const target = entries.find((entry) => entry.id === event.id)
  if (!target) return previous
  if (event.type === 'closed') return {issued, entries: entries.filter((entry) => entry.id !== target.id)}
  if (target.status === 'closing') return previous
  if (event.type === 'activate') {
    if (target === entries.at(-1)) return previous
    return {issued, entries: [...entries.filter((entry) => entry !== target), target]}
  }

  return {
    issued,
    entries: entries.map((entry) => (entry.id === target.id ? {...entry, status: 'closing'} : entry)),
  }
}

export {escapeTarget, topOpen, transitionLayers, type LayerEntry, type LayerStackEvent, type LayerStackState}
