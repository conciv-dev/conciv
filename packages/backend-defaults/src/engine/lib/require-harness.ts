import {Effect} from 'effect'
import type {HarnessRegistry} from '@conciv/harness'
import {engineRuntimeErrors} from '@conciv/errors'

export function requireHarness(registry: HarnessRegistry, id: string) {
  const found = registry.get(id)
  if (found) return Effect.succeed(found)
  const known = registry
    .list()
    .map((adapter) => adapter.id)
    .join(', ')
  return Effect.fail(engineRuntimeErrors.HARNESS_UNKNOWN({id, known}))
}
