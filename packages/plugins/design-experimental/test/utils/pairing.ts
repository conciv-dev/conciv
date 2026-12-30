import {Effect} from 'effect'
import type {DesignError} from '../../src/errors/errors.js'
import {designStrategies} from '../../src/pairing/registry.js'
import {type ComposedPairing, pairingFrom} from '../../src/pairing/composed-pairing.js'
import {compositionsFrom, type ConfiguredPairing, pairingOptions} from '../../src/pairing/composition.js'

export const composedPairing = (pairing?: ConfiguredPairing): Effect.Effect<ComposedPairing, DesignError> =>
  Effect.gen(function* composed() {
    const strategies = designStrategies()
    const configured = yield* pairingOptions(pairing === undefined ? {} : {pairing})
    const compositions = yield* compositionsFrom({strategies, configured})
    return yield* pairingFrom({compositions, strategies})
  })
