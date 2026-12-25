import {Effect} from 'effect'
import type {DesignError} from '../../src/errors/errors.js'
import {pairingFrom, type ComposedPairing} from '../../src/pairing/composed-pairing.js'
import {compositionsFrom, pairingOptions, type ConfiguredPairing} from '../../src/pairing/composition.js'
import {designStrategies} from '../../src/pairing/registry.js'

export const composedPairing = (pairing?: ConfiguredPairing): Effect.Effect<ComposedPairing, DesignError> =>
  Effect.gen(function* composed() {
    const strategies = designStrategies()
    const configured = yield* pairingOptions(pairing === undefined ? {} : {pairing})
    const compositions = yield* compositionsFrom({strategies, configured})
    return yield* pairingFrom({compositions, strategies})
  })
