import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {text} from 'node:stream/consumers'
import {fileURLToPath} from 'node:url'
import {describe, expect, test} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {Otlp} from '@internal/log/server'

describe('resource', () => {
  const withResourceAttributes = test.extend<{setResourceAttributes: (value: string) => void}>({
    setResourceAttributes: async ({task: _task}, use) => {
      const previous = process.env.OTEL_RESOURCE_ATTRIBUTES
      try {
        await use((value) => {
          process.env.OTEL_RESOURCE_ATTRIBUTES = value
        })
      } finally {
        if (previous === undefined) delete process.env.OTEL_RESOURCE_ATTRIBUTES
        else process.env.OTEL_RESOURCE_ATTRIBUTES = previous
      }
    },
  })

  withResourceAttributes('parses and decodes OTEL resource attributes', ({setResourceAttributes}) => {
    setResourceAttributes(
      'service.namespace=anomalyco,team=platform%2Cobservability,label=hello%3Dworld,key%2Fname=value%20here',
    )

    expect(Otlp.resource().attributes).toMatchObject({
      'service.namespace': 'anomalyco',
      team: 'platform,observability',
      label: 'hello=world',
      'key/name': 'value here',
    })
  })

  withResourceAttributes('drops OTEL resource attributes when any entry is invalid', ({setResourceAttributes}) => {
    setResourceAttributes('service.namespace=anomalyco,broken')

    expect(Otlp.resource().attributes['service.namespace']).toBeUndefined()
    expect(Otlp.resource().attributes['conciv.client']).toBeDefined()
  })

  withResourceAttributes('keeps built-in attributes when env values conflict', ({setResourceAttributes}) => {
    setResourceAttributes('conciv.client=web,service.instance.id=override,service.namespace=anomalyco')

    const app = {client: 'cli', version: '1.2.3', channel: 'beta'}
    expect(Otlp.resource(app).attributes).toMatchObject({
      'conciv.client': 'cli',
      'service.namespace': 'anomalyco',
    })
    expect(Otlp.resource(app).attributes['service.instance.id']).not.toBe('override')
    expect(Otlp.resource(app).attributes['conciv.run']).toMatch(/^[0-9a-f]{8}$/)
  })
})

test("a line logged with an OTLP endpoint that cannot be reached still reaches the terminal through evlog's own output", async () => {
  const log = tempDir('conciv-observability-test-')
  const child = spawn(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `
        import {Effect, Layer} from 'effect'
        import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
        import {Global} from '@conciv/backend-app-api'
        import {Observability} from '@conciv/backend-defaults'
        const roots = Global.layerWith({cache: process.env.LOG_ROOT, config: process.env.LOG_ROOT, state: process.env.LOG_ROOT, log: process.env.LOG_ROOT}).pipe(Layer.provide(NodeFileSystem.layer))
        await Effect.logInfo('after the fallback').pipe(Effect.provide(Observability.layer({endpoint: '://invalid'}, {level: 'info', redact: false, from: {level: 'config', redact: 'default'}, config: {level: 'info'}}).pipe(Layer.provide(roots))), Effect.scoped, Effect.runPromise)
      `,
    ],
    {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      env: {...process.env, LOG_ROOT: log},
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  const [stdout, , [exitCode]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, 'exit')])

  expect(exitCode).toBe(0)
  expect(stdout).toContain('after the fallback')
})
