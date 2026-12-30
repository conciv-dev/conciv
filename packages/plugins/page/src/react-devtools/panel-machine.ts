export const FRAME_READY = 'conciv.devtools.frame-ready'

export const FRAME_FAILED = 'conciv.devtools.frame-failed'

const BACKEND_UNAVAILABLE =
  'The React DevTools backend could not be installed on this page. A content security policy that forbids an inline script stops it.'

const ANOTHER_PANEL_DRIVES_IT =
  'Another React DevTools panel is open on this page and is driving its hook. Close it to use this one: conciv does not attach a second agent while that one runs.'

export type HookSlot =
  | {readonly kind: 'absent'}
  | {readonly kind: 'refresh-stub'}
  | {readonly kind: 'instrumented'; readonly source: string}
  | {readonly kind: 'devtools'; readonly agent: boolean; readonly interfaces: number}
  | {readonly kind: 'unrecognised'}

export type RendererCounts = {readonly registered: number; readonly readable: number}

export type Observed = {readonly slot: HookSlot; readonly counts: RendererCounts}

export type PanelAction = 'install' | 'upgrade' | 'join' | 'agent'

export type Decision = {readonly observed: Observed; readonly action: PanelAction}

export type Reader = 'hook' | 'page-react' | 'none'

export type ReadingFacts = {readonly renderers: number; readonly through: Reader; readonly roots: number}

export type PanelFailure = {readonly where: 'frame' | 'read'; readonly because: string}

export type Negotiating = {
  readonly status: 'negotiating'
  readonly observed: Observed | undefined
  readonly installed: boolean
}

export type PanelState =
  | Negotiating
  | {readonly status: 'declined'; readonly observed: Observed | undefined; readonly because: string}
  | {readonly status: 'framing'; readonly decision: Decision}
  | {readonly status: 'reading'; readonly decision: Decision; readonly tree: boolean}
  | {readonly status: 'awaiting-tree'; readonly decision: Decision; readonly facts: ReadingFacts}
  | {readonly status: 'showing'; readonly decision: Decision; readonly facts: ReadingFacts}
  | {
      readonly status: 'failed'
      readonly decision: Decision
      readonly facts: ReadingFacts | undefined
      readonly failure: PanelFailure
    }
  | {readonly status: 'closed'}

export type PanelEvent =
  | {readonly type: 'slot.observed'; readonly observed: Observed}
  | {readonly type: 'backend.installed'}
  | {readonly type: 'backend.unavailable'}
  | {readonly type: 'frame.mounted'}
  | {readonly type: 'frame.ready'}
  | {readonly type: 'frame.failed'; readonly because: string}
  | {readonly type: 'operations.seen'}
  | {readonly type: 'read.succeeded'; readonly facts: ReadingFacts}
  | {readonly type: 'read.failed'; readonly because: string}
  | {readonly type: 'theme.changed'; readonly mode: 'light' | 'dark'}
  | {readonly type: 'panel.closed'}

export type PanelEffect =
  | {readonly type: 'backend.install'}
  | {readonly type: 'decision.taken'}
  | {readonly type: 'frame.inject'}
  | {readonly type: 'theme.post'; readonly mode: 'light' | 'dark'}
  | {readonly type: 'read.start'; readonly action: PanelAction}
  | {readonly type: 'read.stop'}

export type PanelTransition = {readonly state: PanelState; readonly effects: readonly PanelEffect[]}

export function startPanel(): PanelState {
  return {status: 'negotiating', observed: undefined, installed: false}
}

export function transitionPanel(state: PanelState, event: PanelEvent): PanelTransition {
  if (event.type === 'theme.changed') {
    return {state, effects: [{type: 'theme.post', mode: event.mode}]}
  }

  if (event.type === 'panel.closed') {
    return {state: {status: 'closed'}, effects: aReadStarted(state) ? [{type: 'read.stop'}] : []}
  }

  if (state.status === 'negotiating') {
    return whileNegotiating(state, event)
  }

  return onceDecided(state, event)
}

function whileNegotiating(state: Negotiating, event: PanelEvent): PanelTransition {
  switch (event.type) {
    case 'slot.observed':
      if (state.installed) return decideFor(event.observed)

      return {
        state: {status: 'negotiating', observed: event.observed, installed: false},
        effects: [{type: 'backend.install'}],
      }

    case 'backend.installed':
      if (state.observed === undefined) {
        return changesNothing({status: 'negotiating', observed: undefined, installed: true})
      }

      return decideFor(state.observed)

    case 'backend.unavailable':
      return declineWith(state.observed, BACKEND_UNAVAILABLE)

    default:
      return changesNothing(state)
  }
}

function onceDecided(state: PanelState, event: PanelEvent): PanelTransition {
  switch (event.type) {
    case 'frame.mounted':
      if (state.status !== 'framing') return changesNothing(state)

      return {state, effects: [{type: 'frame.inject'}]}

    case 'frame.ready':
      if (state.status !== 'framing') return changesNothing(state)

      return {
        state: {status: 'reading', decision: state.decision, tree: false},
        effects: [{type: 'read.start', action: state.decision.action}],
      }

    case 'frame.failed':
      return failWith(state, {where: 'frame', because: event.because})

    case 'read.failed':
      return failWith(state, {where: 'read', because: event.because})

    case 'operations.seen':
      return whenTheTreeArrives(state)

    case 'read.succeeded':
      return whenTheReadLands(state, event.facts)

    default:
      return changesNothing(state)
  }
}

export function panelDecision(state: PanelState): Decision | undefined {
  return 'decision' in state ? state.decision : undefined
}

export function panelObserved(state: PanelState): Observed | undefined {
  if ('observed' in state) return state.observed

  return panelDecision(state)?.observed
}

export function panelFacts(state: PanelState): ReadingFacts | undefined {
  return 'facts' in state ? state.facts : undefined
}

export function describeSlot(slot: HookSlot): string {
  switch (slot.kind) {
    case 'absent':
      return 'none on the page'
    case 'refresh-stub':
      return "react-refresh's stub"
    case 'instrumented':
      return `bippy's patched hook (${slot.source})`
    case 'devtools':
      return slot.agent
        ? 'a full React DevTools hook with its agent already running'
        : 'a full React DevTools hook we did not install, with no agent on it'
    case 'unrecognised':
      return 'an object we do not recognise'
  }
}

export function describeAction(action: PanelAction): string {
  switch (action) {
    case 'install':
      return 'installed the devtools backend'
    case 'upgrade':
      return 'upgraded the hook that was there'
    case 'join':
      return 'joined the hook that was there'
    case 'agent':
      return 'started an agent on the renderers the hook already reads'
  }
}

function changesNothing(state: PanelState): PanelTransition {
  return {state, effects: []}
}

function declineWith(observed: Observed | undefined, because: string): PanelTransition {
  return {state: {status: 'declined', observed, because}, effects: [{type: 'decision.taken'}]}
}

function decideFor(observed: Observed): PanelTransition {
  const action = chooseAction(observed.slot)

  if (action === undefined) return declineWith(observed, ANOTHER_PANEL_DRIVES_IT)

  return {state: {status: 'framing', decision: {observed, action}}, effects: [{type: 'decision.taken'}]}
}

function chooseAction(slot: HookSlot): PanelAction | undefined {
  switch (slot.kind) {
    case 'absent':
      return 'install'
    case 'refresh-stub':
      return 'upgrade'
    case 'instrumented':
      return 'upgrade'
    case 'unrecognised':
      return 'upgrade'
    case 'devtools':
      if (slot.agent) return undefined

      return slot.interfaces > 0 ? 'agent' : 'join'
  }
}

function failWith(state: PanelState, failure: PanelFailure): PanelTransition {
  const decision = panelDecision(state)

  if (decision === undefined) return changesNothing(state)

  return {state: {status: 'failed', decision, facts: panelFacts(state), failure}, effects: []}
}

function whenTheTreeArrives(state: PanelState): PanelTransition {
  if (state.status === 'reading') {
    return changesNothing({status: 'reading', decision: state.decision, tree: true})
  }

  if (state.status === 'awaiting-tree') {
    return changesNothing({status: 'showing', decision: state.decision, facts: state.facts})
  }

  return changesNothing(state)
}

function whenTheReadLands(state: PanelState, facts: ReadingFacts): PanelTransition {
  if (state.status === 'closed') return {state, effects: [{type: 'read.stop'}]}

  if (state.status === 'failed') return changesNothing({...state, facts})

  if (state.status !== 'reading') return changesNothing(state)

  return changesNothing({status: state.tree ? 'showing' : 'awaiting-tree', decision: state.decision, facts})
}

function aReadStarted(state: PanelState): boolean {
  return (
    state.status === 'reading' ||
    state.status === 'awaiting-tree' ||
    state.status === 'showing' ||
    state.status === 'failed'
  )
}
