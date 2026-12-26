import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {cli} from '../utils/cli.js'
import {tempDir} from '@internal/vitest-config/temp-dir'

describe('mcp', () => {
  it('on a machine with no claude CLI, connect claude says why it failed, list stays empty, and disconnect claude notes the entry it could not remove; once claude is installed with no npm on PATH, connect adds the conciv server run through npx from an empty folder in the conciv home and explains that npm was not found on PATH, and disconnect removes it', async () => {
    const bin = tempDir('mcp-bin-')
    const calls = join(bin, 'calls.log')
    const env = {PATH: bin, CONCIV_HOME: tempDir('mcp-home-')}

    expect(JSON.parse((await cli(['mcp', 'list'], {env})).stdout)).toMatchObject({ok: true, data: []})

    expect(JSON.parse((await cli(['mcp', 'connect', 'claude'], {env})).stdout)).toMatchObject({
      ok: false,
      error: {message: expect.stringContaining('claude')},
    })

    expect(JSON.parse((await cli(['mcp', 'list'], {env})).stdout)).toMatchObject({ok: true, data: []})

    expect(JSON.parse((await cli(['mcp', 'disconnect', 'claude'], {env})).stdout)).toMatchObject({
      ok: true,
      data: {disconnected: 'claude', note: expect.stringContaining('could not remove its conciv entry')},
    })

    writeFileSync(join(bin, 'claude'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${calls}'\n`, {mode: 0o755})
    expect(JSON.parse((await cli(['mcp', 'connect', 'claude'], {env})).stdout)).toMatchObject({
      ok: true,
      data: {
        connected: 'claude',
        note: 'Claude is configured to start conciv through npx because npm was not found on PATH.',
      },
    })
    expect(JSON.parse((await cli(['mcp', 'list'], {env})).stdout)).toMatchObject({
      ok: true,
      data: [{harness: 'claude'}],
    })
    expect(JSON.parse((await cli(['mcp', 'disconnect', 'claude'], {env})).stdout)).toMatchObject({
      ok: true,
      data: {disconnected: 'claude'},
    })
    expect(readFileSync(calls, 'utf8').trim().split('\n')).toEqual([
      `mcp add -s user conciv -e CONCIV_HOME=${env.CONCIV_HOME} -- npx --prefix ${join(env.CONCIV_HOME, 'npx')} -y @conciv/cli@latest mcp serve --agent claude`,
      'mcp remove -s user conciv',
    ])
  })
})
