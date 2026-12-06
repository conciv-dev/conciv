import {
  chmodSync,
  lutimesSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {cli} from '../utils/cli.js'
import {tempDir} from '@internal/vitest-config/temp-dir'

describe('mcp', () => {
  it('on a machine with no claude CLI, connect claude says why it failed, list stays empty, and disconnect claude notes the entry it could not remove; once claude is installed, connect adds the conciv server run through npx from an empty folder in the conciv home while npm cannot reach the registry, then installs the newest published CLI into the conciv home and adds it run by node from the current link, follows the latest tag back to a previous version it still keeps, keeps only the current and previous versions and no leftover of a crashed install, and disconnect removes it', async () => {
    const npmBin = tempDir('mcp-npm-')
    const calls = join(npmBin, 'calls.log')
    const latest = join(npmBin, 'latest')
    const npm = [
      '#!/bin/sh',
      'for spec; do :; done',
      `if [ "$1" = view ]; then printf '%s\\n' "npm $*" >> '${calls}'; fi`,
      `if [ ! -f '${latest}' ]; then echo 'npm error network request to the registry failed' >&2; exit 1; fi`,
      `if [ "$1" = view ]; then /bin/cat '${latest}'; exit 0; fi`,
      'while [ "$1" != --prefix ]; do shift; done',
      'package="$2/node_modules/@conciv/cli"',
      '/bin/mkdir -p "$package/dist"',
      `printf '{"name":"@conciv/cli","version":"%s","bin":{"conciv":"./dist/bin.js"}}' "\${spec#@conciv/cli@}" > "$package/package.json"`,
      ': > "$package/dist/bin.js"',
      `printf 'npm install %s\\n' "$spec" >> '${calls}'`,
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
    const hub = join(env.CONCIV_HOME, 'hub')
    expect(JSON.parse((await cli(['mcp', 'connect', 'claude'], {env: installed})).stdout)).toMatchObject({
      ok: true,
      data: {connected: 'claude', note: expect.stringContaining('network request to the registry failed')},
    })
    const hourAgo = new Date(Date.now() - 3_600_000)
    for (const leftover of ['.staging-crashed', '.staging-running']) mkdirSync(join(hub, leftover), {recursive: true})
    utimesSync(join(hub, '.staging-crashed'), hourAgo, hourAgo)
    symlinkSync('0.0.0', join(hub, '.current-crashed'))
    lutimesSync(join(hub, '.current-crashed'), hourAgo, hourAgo)
    for (const version of ['0.0.1', '0.0.2', '0.0.3', '0.0.3', '0.0.2']) {
      writeFileSync(latest, `${version}\n`)
      expect(JSON.parse((await cli(['mcp', 'connect', 'claude'], {env: installed})).stdout)).toEqual({
        ok: true,
        data: {connected: 'claude'},
      })
      expect(readlinkSync(join(hub, 'current'))).toBe(version)
    }
    expect(readdirSync(hub).toSorted()).toEqual(['.staging-running', '0.0.2', '0.0.3', 'current'])
    expect(JSON.parse((await cli(['mcp', 'list'], {env: installed})).stdout)).toMatchObject({
      ok: true,
      data: [{harness: 'claude'}],
    })
    expect(JSON.parse((await cli(['mcp', 'disconnect', 'claude'], {env: installed})).stdout)).toMatchObject({
      ok: true,
      data: {disconnected: 'claude'},
    })
    const viaNpx = `mcp add -s user conciv -e CONCIV_HOME=${env.CONCIV_HOME} -- npx --prefix ${join(env.CONCIV_HOME, 'npx')} -y @conciv/cli@latest mcp serve --agent claude`
    const viaNode = `mcp add -s user conciv -e CONCIV_HOME=${env.CONCIV_HOME} -- node ${join(hub, 'current', 'node_modules', '@conciv', 'cli', 'dist', 'bin.js')} mcp serve --agent claude`
    const view = 'npm view @conciv/cli@latest version'
    expect(readFileSync(calls, 'utf8').trim().split('\n')).toEqual([
      view,
      view,
      viaNpx,
      view,
      'npm install @conciv/cli@0.0.1',
      viaNode,
      view,
      'npm install @conciv/cli@0.0.2',
      viaNode,
      view,
      'npm install @conciv/cli@0.0.3',
      viaNode,
      view,
      viaNode,
      view,
      viaNode,
      'mcp remove -s user conciv',
    ])
  })
})
