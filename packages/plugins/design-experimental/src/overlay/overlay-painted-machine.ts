import type {PaintedBy} from './live-page.js'
import type {OverlayNode} from './overlay-rpc.js'

const NONE = 0

const UNATTRIBUTED =
  'this revision holds no dom-cssom row for this element, so what paints it is read from the page as it stands and no pairing names the rule behind it'

export type PaintedInput = {
  readonly painted: ReadonlyMap<string, PaintedBy> | null
  readonly attributed: readonly OverlayNode[]
}

const attributedReason = (held: OverlayNode | undefined): string | null =>
  held === undefined ? UNATTRIBUTED : held.reason

export const paintedNodes = (input: PaintedInput): readonly OverlayNode[] => {
  const {painted} = input
  if (painted === null) return []
  const byKey = new Map(input.attributed.map((node) => [node.key, node]))
  return [...painted.keys()].map((key): OverlayNode => {
    const held = byKey.get(key)
    return {
      layer: 'cssom',
      key,
      name: null,
      parentKey: null,
      stated: null,
      states: null,
      boxless: 'dom-of-the-same-key',
      drawnAt: key,
      pairedTo: held?.pairedTo ?? null,
      state: held?.state ?? null,
      confidence: held?.confidence ?? null,
      margin: held?.margin ?? null,
      reason: attributedReason(held),
      text: null,
      unitKey: held?.unitKey ?? null,
      sourceKey: null,
      findings: NONE,
      violated: NONE,
    }
  })
}
