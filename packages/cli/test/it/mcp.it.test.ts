import {chmodSync, existsSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {cli} from '../utils/cli.js'
import {tempDir} from '@internal/vitest-config/temp-dir'

describe('mcp', () => {
  it('on a machine with no claude CLI, connect claude says why it failed, list stays empty, and disconnect claude notes the entry it could not remove; once claude is installed, connect adds the conciv server run through npx from an empty folder in the conciv home while npm cannot reach the registry, then installs the published CLI into the conciv home and adds it run by node, while a second connect during that install leaves npm to it and adds npx, and disconnect removes it', async () => {
    const npmBin = tempDir('mcp-npm-')
    const calls = join(npmBin, 'calls.log')
    const online = join(npmBin, 'online')
    const running = join(npmBin, 'running')
    const release = join(npmBin, 'release')
    const npm = [
      '#!/bin/sh',
      `printf '%s\\n' "npm $*" >> '${calls}'`,
      `if [ ! -f '${online}' ]; then echo 'npm error network request to the registry failed' >&2; exit 1; fi`,
      `if ! /bin/mkdir '${running}' 2>/dev/null; then echo 'npm error EEXIST: another npm is writing this prefix' >&2; exit 1; fi`,
      `while [ ! -f '${release}' ]; do /bin/sleep 0.05; done`,
      '/bin/mkdir -p "$4/lib/node_modules/@conciv/cli/dist"',
      ': > "$4/lib/node_modules/@conciv/cli/dist/bin.js"',
      `/bin/rmdir '${running}'`,
    ]
    writeFileSync(join(npmBin, 'npm'), `${npm.join('\n')}\n`, {mode: 0o755})
    const env = {PATH: `${npmBin}:/usr/bin:/bin`, CONCIV_HOME: tempDir('mcp-home-')}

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

    const bin = tempDir('mcp-bin-')
    writeFileSync(join(bin, 'claude'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${calls}'\n`)
    chmodSync(join(bin, 'claude'), 0o755)
    const installed = {...env, PATH: `${bin}:${env.PATH}`}
    expect(JSON.parse((await cli(['mcp', 'connect', 'claude'], {env: installed})).stdout)).toMatchObject({
      ok: true,
      data: {connected: 'claude', note: expect.stringContaining('network request to the registry failed')},
    })
    writeFileSync(online, '')
    const installing = cli(['mcp', 'connect', 'claude'], {env: installed})
    await expect.poll(() => existsSync(running)).toBe(true)
    expect(JSON.parse((await cli(['mcp', 'connect', 'claude'], {env: installed})).stdout)).toMatchObject({
      ok: true,
      data: {connected: 'claude', note: expect.stringContaining('another conciv process is installing it')},
    })
    writeFileSync(release, '')
    expect(JSON.parse((await installing).stdout)).toEqual({ok: true, data: {connected: 'claude'}})
    expect(JSON.parse((await cli(['mcp', 'list'], {env: installed})).stdout)).toMatchObject({
      ok: true,
      data: [{harness: 'claude'}],
    })
    expect(JSON.parse((await cli(['mcp', 'disconnect', 'claude'], {env: installed})).stdout)).toMatchObject({
      ok: true,
      data: {disconnected: 'claude'},
    })
    const hub = join(env.CONCIV_HOME, 'hub')
    const install = `npm install -g --prefix ${hub} @conciv/cli@latest --no-audit --no-fund`
    const register = `mcp add -s user conciv -e CONCIV_HOME=${env.CONCIV_HOME} --`
    expect(readFileSync(calls, 'utf8').trim().split('\n')).toEqual([
      install,
      install,
      `${register} npx --prefix ${join(env.CONCIV_HOME, 'npx')} -y @conciv/cli@latest mcp serve --agent claude`,
      install,
      `${register} npx --prefix ${join(env.CONCIV_HOME, 'npx')} -y @conciv/cli@latest mcp serve --agent claude`,
      `${register} node ${join(hub, 'lib', 'node_modules', '@conciv', 'cli', 'dist', 'bin.js')} mcp serve --agent claude`,
      'mcp remove -s user conciv',
    ])
  })
})
