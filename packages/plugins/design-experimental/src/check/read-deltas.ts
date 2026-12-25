import {deltaMachine} from './delta-machine.js'
import {readStated, scoreAgreements} from './stated-tree.js'
import type {Hint} from '../hints/hint.js'
import type {Delta} from '../model/check.js'
import type {Mapping} from '../model/mapping.js'
import type {FomNode, Measured} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {Region} from '../tools/schemas.js'

export type DeltaReading = {
  readonly design: Tree<FomNode>
  readonly hints: readonly Hint[]
  readonly mapping: Mapping
  readonly page: Measured
  readonly region: Region
}

export const readDeltas = (reading: DeltaReading): readonly Delta[] => {
  const stated = readStated({design: reading.design, page: reading.page, mapping: reading.mapping})
  return deltaMachine({
    agreements: scoreAgreements(stated),
    design: reading.design,
    stated,
    hints: reading.hints,
    observed: [reading.page],
    pairs: reading.mapping.edges,
    region: reading.region,
    standings: reading.mapping.standings,
  }).deltas
}
