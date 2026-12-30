import {GUMTREE} from '../../src/pairing/registry.js'
import {scoredPairing} from '../../src/pairing/joins.js'
import {treePairing} from '../../src/pairing/tree-match.js'
import {measuredPairing} from '../../src/pairing/measured.js'
import {kindMatchers, SCORED_LABEL} from '../../src/pairing/pair.js'
import type {KindMatchers, NamedMatcher} from '../../src/model/pairing.js'

export const FLAT_ASSIGNMENT = 'flat-assignment'

export const testMatchers = (naming?: NamedMatcher): KindMatchers =>
  kindMatchers({
    structure: {named: FLAT_ASSIGNMENT, use: measuredPairing},
    tree: {named: GUMTREE, use: treePairing},
    naming: naming ?? {named: SCORED_LABEL, use: scoredPairing},
  })
