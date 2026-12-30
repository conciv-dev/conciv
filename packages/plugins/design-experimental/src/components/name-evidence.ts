import type {FomNode} from '../model/nodes.js'
import {readLogRatio} from '../pairing/weights.js'
import {namesLayerKind} from '../figma/mcp-metadata.js'
import {beyondChance, MEASURED_TOLERANCES} from '../pairing/tolerances.js'

const NAME_FLOOR = beyondChance(MEASURED_TOLERANCES.asymmetry.missingCost)

export const imageReference = (node: FomNode): string | null => {
  const filled = node.fills.find((paint) => paint.layer === 'image')
  if (filled !== undefined) return filled.source
  return node.stroke?.paints.find((paint) => paint.layer === 'image')?.source ?? null
}

export type NameEvidence = {
  readonly canonical: string
  readonly imageRef: string | null
  readonly occurrences: number
  readonly total: number
}

export const nameRefusal = (evidence: NameEvidence, pkg: string | null): string | null => {
  const {canonical, imageRef, occurrences, total} = evidence
  if (namesLayerKind(canonical)) return 'A Figma layer type alone does not identify a component.'
  if (imageRef !== null && pkg === 'lucide-react')
    return 'The design uses an image fill and this package supplies vector icons.'
  const chance = total > 1 ? (occurrences - 1) / (total - 1) : 0
  if (readLogRatio(1, chance) <= NAME_FLOOR)
    return `${String(occurrences)} of ${String(total)} assets share this name, so a match by name alone is too common.`
  return null
}
