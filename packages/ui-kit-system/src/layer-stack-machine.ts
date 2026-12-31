type Layer = {
  readonly ownsEscape: boolean
  readonly deferEscape?: () => boolean
  readonly isOpen: () => boolean
}

type LayerEntry = Layer & {readonly id: number; readonly status: 'open' | 'closing'}

type LayerStackState = {readonly issued: number; readonly entries: readonly LayerEntry[]}

type LayerStackEvent =
  | ({type: 'open'} & Layer)
  | {type: 'activate'; id: number}
  | {type: 'close'; id: number}
  | {type: 'closed'; id: number}

function topOpen(state: LayerStackState): LayerEntry | undefined {
  const open = (entry: LayerEntry) => entry.status === 'open' && entry.isOpen()
  const owner = state.entries.findLast((entry) => entry.ownsEscape && open(entry))
  if (owner) return owner
  let feedback: LayerEntry | undefined
  for (let index = state.entries.length - 1; index >= 0; index--) {
    const entry = state.entries[index]
    if (!entry || entry.ownsEscape || !open(entry)) continue
    if (!entry.deferEscape?.()) return entry
    feedback ??= entry
  }
  return feedback
}

function escapeTarget(state: LayerStackState): number | undefined {
  return topOpen(state)?.id
}

function transitionLayers(event: LayerStackEvent, previous: LayerStackState): LayerStackState {
  const {issued, entries} = previous
  if (event.type === 'open') {
    const id = issued + 1
    const {type: _type, ...layer} = event
    return {issued: id, entries: [...entries, {id, status: 'open', ...layer}]}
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

export {escapeTarget, topOpen, transitionLayers, type Layer, type LayerStackEvent, type LayerStackState}
