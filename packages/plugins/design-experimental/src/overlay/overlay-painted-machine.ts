import type {PaintedBy} from './browser/live-page.js'
import type {CssomNodeView, OverlayNode} from './overlay-rpc.js'

const NONE = 0

const UNATTRIBUTED =
  'this revision holds no dom-cssom row for this element, so what paints it is read from the page as it stands and no pairing names the rule behind it'

export type PaintedInput = {
  readonly painted: ReadonlyMap<string, PaintedBy> | null
  readonly attributed: readonly OverlayNode[]
}

const attributedByKey = (nodes: readonly OverlayNode[]): ReadonlyMap<string, CssomNodeView> => {
  const held = new Map<string, CssomNodeView>()
  for (const node of nodes) if (node.layer === 'cssom') held.set(node.key, node)
  return held
}

const attributedReason = (held: CssomNodeView | undefined): string | null =>
  held === undefined ? UNATTRIBUTED : held.reason

export const paintedNodes = (input: PaintedInput): readonly CssomNodeView[] => {
  const {painted} = input
  if (painted === null) return []
  const byKey = attributedByKey(input.attributed)
  return [...painted.keys()].map((key): CssomNodeView => {
    const held = byKey.get(key)
    return {
      layer: 'cssom',
      key,
      name: null,
      parentKey: null,
      drawnAt: key,
      pairedTo: held?.pairedTo ?? null,
      state: held?.state ?? null,
      confidence: held?.confidence ?? null,
      margin: held?.margin ?? null,
      reason: attributedReason(held),
      findings: NONE,
      violated: NONE,
    }
  })
}
