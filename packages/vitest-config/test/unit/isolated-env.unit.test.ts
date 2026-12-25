import {describe, expect, it} from 'vitest'
import {isolatedEnv} from '@internal/vitest-config/isolated-env'

describe('the isolated environment a test run gets', () => {
  it('keeps the two documented log variables and drops every other conciv setting and every provider secret', () => {
    const isolated = isolatedEnv(
      {
        CONCIV_LOG_LEVEL: 'debug',
        CONCIV_LOG_REDACT: 'false',
        CONCIV_HOME: '/Users/dev/.conciv',
        CONCIV_PORT: '7331',
        CONCIV_TOKEN: 'a-developer-token',
        ANTHROPIC_API_KEY: 'a-developer-key',
      },
      '/tmp/isolated-home',
      '/tmp/isolated-temporary',
    )
    const conciv = Object.entries(isolated).filter(([name]) => name.startsWith('CONCIV_'))
    expect(Object.fromEntries(conciv)).toEqual({CONCIV_LOG_LEVEL: 'debug', CONCIV_LOG_REDACT: 'false'})
    expect(isolated['ANTHROPIC_API_KEY']).toBeUndefined()
  })
})
