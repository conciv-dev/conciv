import {kindMatchers} from '../../src/pairing/pair.js'
import {measuredPairing} from '../../src/pairing/measured.js'
import {GUMTREE} from '../../src/pairing/registry.js'
import {treePairing} from '../../src/pairing/tree-match.js'
import type {KindMatchers} from '../../src/services/matchers.js'

export const FLAT_ASSIGNMENT = 'flat-assignment'

export const testMatchers = (): KindMatchers =>
  kindMatchers({
    structure: {named: FLAT_ASSIGNMENT, use: measuredPairing},
    tree: {named: GUMTREE, use: treePairing},
  })
