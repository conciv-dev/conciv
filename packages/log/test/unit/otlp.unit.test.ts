import {Effect, Option} from 'effect'
import {describe, expect, it} from 'vitest'
import {Otlp} from '../../src/server/index.js'

describe('the engine meters its AI calls only when an OTLP endpoint is configured', () => {
  it.for<{endpoint: string | undefined; metered: boolean}>([
    {endpoint: 'http://127.0.0.1:4318', metered: true},
    {endpoint: undefined, metered: false},
  ])('an endpoint of $endpoint gives a meter: $metered', async ({endpoint, metered}) => {
    const app = {client: 'conciv', version: 'test', channel: 'test'}
    const options = endpoint === undefined ? {} : {endpoint}

    const found = await Effect.runPromise(
      Otlp.metricsLayer(options, app, 'test-run').pipe(
        Effect.flatMap((layer) => Effect.serviceOption(Otlp.OtelMeter).pipe(Effect.provide(layer))),
      ),
    )

    expect(Option.map(found, (meter) => typeof meter.createHistogram)).toEqual(
      metered ? Option.some('function') : Option.none(),
    )
  })
})
