import {createMemo, onCleanup} from 'solid-js'
import {render} from 'solid-js/web'
import {createKeyed, Panel, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import type {FindingFacts} from '../model/row.js'
import {readLiveRects, readPaintedBy} from './live-page.js'
import {collapsedAbove, overlayDrawn, readRegistration, type Drawn} from './overlay-draw-machine.js'
import {DesignOverlayLayer, type DrawTone, type LayerDeps} from './overlay-layer.js'
import {DesignOverlayPanel, type PanelDeps} from './overlay-panel.js'
import {createSceneReader} from './overlay-load.js'
import {paintedNodes} from './overlay-painted-machine.js'
import type {OverlayLayer, Scene} from './overlay-rpc.js'
import {createOverlayState, type OverlayHeld, type StandingHeld} from './overlay-state.js'

const OVERLAY_PANEL = 'design-overlay'

const NO_NODES: Scene['nodes'] = []

const NO_FINDINGS: readonly FindingFacts[] = []

const STALE: readonly string[] = ['moved', 'superseded']

const READ_FROM_THE_PAGE: OverlayLayer = 'cssom'

const readTone = (standing: StandingHeld): DrawTone => {
  if (standing.status !== 'read') return 'unchecked'
  if (STALE.includes(standing.standing.stands)) return 'stale'
  return standing.standing.stands === 'unmoved' ? 'live' : 'unchecked'
}

const readBanner = (standing: StandingHeld): string | null => {
  if (standing.status === 'checking') return 'reading whether this page still matches the pairing these boxes came from'
  if (standing.status === 'failed') return standing.reason
  if (standing.status !== 'read') return null
  const {stands} = standing.standing
  if (stands === 'unmoved') return null
  return 'reason' in standing.standing ? standing.standing.reason : stands
}

export const installOverlay = (ctx: Context): void => {
  const held: OverlayHeld = createOverlayState()
  const reader = createSceneReader({ctx, held})
  const scene = (): Scene | null => (held.state.scene.status === 'ready' ? held.state.scene.scene : null)

  const nodes = createMemo(() => {
    const read = scene()?.nodes ?? NO_NODES
    return [
      ...read.filter((node) => node.layer !== READ_FROM_THE_PAGE),
      ...paintedNodes({
        painted: held.state.painted,
        attributed: read.filter((node) => node.layer === READ_FROM_THE_PAGE),
      }),
    ]
  })

  const registration = createMemo(() =>
    readRegistration({nodes: nodes(), rects: held.state.rects, anchor: scene()?.anchor ?? null}),
  )

  const drawn = createMemo(() =>
    overlayDrawn({
      nodes: nodes(),
      layers: held.state.layers,
      rects: held.state.rects,
      placed: registration(),
    }),
  )

  const focused = createMemo(() => {
    const id = held.state.hovered ?? held.state.pinned
    if (id === null) return null
    const read = drawn()
    return read.drawn.find((one) => one.id === id) ?? read.collapsed.nodes.find((one) => one.id === id) ?? null
  })

  const collapsedOver = (one: Drawn): readonly Drawn[] => collapsedAbove({collapsed: drawn().collapsed.nodes, of: one})

  const findingsAt = (one: Drawn): readonly FindingFacts[] => {
    const read = scene()
    if (read === null) return NO_FINDINGS
    if (one.layer === 'fom') return read.findings.filter((finding) => finding.designKey === one.key)
    const pageKey = one.node.drawnAt ?? one.key
    return read.findings.filter((finding) => finding.pageKey === pageKey)
  }

  const reload = (): void => {
    held.write({nonce: held.state.nonce + 1, pinned: null, hovered: null})
  }

  const layerDeps: LayerDeps = {
    held,
    drawn,
    tone: () => readTone(held.state.standing),
    banner: () => readBanner(held.state.standing),
    painted: () => held.state.painted,
    findingsAt,
    components: () => drawn().components,
    collapsedOver,
    viewport: () => held.state.view,
  }

  const panelDeps: PanelDeps = {
    ui: ctx.ui,
    held,
    drawn,
    scene,
    registration,
    focused,
    findingsAt,
    collapsedOver,
    reload,
    openSource: ctx.desktop === undefined ? null : (at) => void ctx.desktop?.launch(at.file, {line: at.line}),
  }

  createKeyed(
    () => (held.state.on ? {revision: held.state.revision, nonce: held.state.nonce} : undefined),
    (asked) => void reader.load(asked),
    {equals: (previous, next) => previous.revision === next.revision && previous.nonce === next.nonce},
  )

  createKeyed(
    () => (held.state.on && held.state.layers.cssom ? {nonce: held.state.nonce, width: held.state.view.w} : undefined),
    () => held.write({painted: readPaintedBy(document.body)}),
    {equals: (previous, next) => previous.nonce === next.nonce && previous.width === next.width},
  )

  createKeyed(
    () => held.state.on || undefined,
    () => {
      const layer = ctx.overlay()
      const dispose = render(() => <DesignOverlayLayer deps={layerDeps} />, layer.element)
      let frame = 0
      const settle = (): void => {
        frame = 0
        held.write({rects: readLiveRects(document.body), view: {w: window.innerWidth, h: window.innerHeight}})
      }
      const follow = (): void => {
        if (frame === 0) frame = requestAnimationFrame(settle)
      }
      window.addEventListener('scroll', follow, {capture: true, passive: true})
      window.addEventListener('resize', follow, {passive: true})
      onCleanup(() => {
        if (frame !== 0) cancelAnimationFrame(frame)
        window.removeEventListener('scroll', follow, {capture: true})
        window.removeEventListener('resize', follow)
        dispose()
        layer.dispose()
        held.write({hovered: null})
      })
    },
  )

  const tab: PanelTab = {
    id: OVERLAY_PANEL,
    title: 'Design',
    pinned: true,
    label: () => (
      <>
        <ctx.ui.Icon name="scan-search" />
        Design
      </>
    ),
  }

  ctx.add(Panel, {
    id: OVERLAY_PANEL,
    region: 'pane',
    list: () => [tab],
    render: () => <DesignOverlayPanel deps={panelDeps} />,
  })
}
