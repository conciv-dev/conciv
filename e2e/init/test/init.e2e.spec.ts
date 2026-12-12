import {execFileSync, spawn, spawnSync, type ChildProcessWithoutNullStreams} from 'node:child_process'
import {once} from 'node:events'
import {createServer, type ServerResponse} from 'node:http'
import {existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {constants} from 'node:os'
import {join} from 'node:path'
import {expect, test} from '@playwright/test'

test.describe('conciv init on a real project', () => {
  const initTest = test.extend<{
    startInit: (cwd: string, env: NodeJS.ProcessEnv, bin: string) => ChildProcessWithoutNullStreams
    registry: {url: string; asked: Promise<void>}
  }>({
    // eslint-disable-next-line no-empty-pattern
    registry: async ({}, use) => {
      const held: ServerResponse[] = []
      const asked = Promise.withResolvers<void>()
      const server = createServer((_request, response) => {
        held.push(response)
        asked.resolve()
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const address = server.address()
      if (address === null || typeof address === 'string') throw new Error('the held registry has no port')
      await use({url: `http://127.0.0.1:${address.port}/`, asked: asked.promise})
      for (const response of held) response.destroy()
      server.closeAllConnections()
      server.close()
      await once(server, 'close')
    },
    // eslint-disable-next-line no-empty-pattern
    startInit: async ({}, use) => {
      const started: ChildProcessWithoutNullStreams[] = []
      await use((cwd, env, bin) => {
        const child = spawn(process.execPath, [bin, 'init', '--yes'], {cwd, env, detached: true})
        started.push(child)
        return child
      })
      for (const child of started) {
        if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) continue
        const closed = once(child, 'close')
        process.kill(-child.pid, 'SIGTERM')
        await closed
      }
    },
  })

  const seed = {name: 'init-e2e', private: true, devDependencies: {vite: '^7.0.0'}}
  const manifest = `${JSON.stringify(seed, null, 2)}\n`
  const lock = {
    name: seed.name,
    lockfileVersion: 3,
    requires: true,
    packages: {'': {name: seed.name, devDependencies: seed.devDependencies}},
  }
  const lockfile = `${JSON.stringify(lock, null, 2)}\n`

  function seedProject(binaries: string[]) {
    const project = test.info().outputPath('project')
    const tools = test.info().outputPath('tools')
    const home = test.info().outputPath('home')
    mkdirSync(project, {recursive: true})
    mkdirSync(tools, {recursive: true})
    mkdirSync(home, {recursive: true})
    writeFileSync(join(project, 'package.json'), manifest)
    writeFileSync(join(project, 'package-lock.json'), lockfile)
    writeFileSync(
      join(project, 'vite.config.ts'),
      "import {defineConfig} from 'vite'\n\nexport default defineConfig({plugins: []})\n",
    )
    execFileSync('git', ['init'], {cwd: project})
    execFileSync('git', ['add', '-A'], {cwd: project})
    execFileSync('git', ['-c', 'user.email=init@e2e', '-c', 'user.name=init', 'commit', '-m', 'seed'], {cwd: project})
    symlinkSync(process.execPath, join(tools, 'node'))
    for (const binary of binaries) {
      symlinkSync(execFileSync('which', [binary], {encoding: 'utf8'}).trim(), join(tools, binary))
    }
    const npmCache = execFileSync('npm', ['config', 'get', 'cache'], {encoding: 'utf8'}).trim()
    const env = {PATH: tools, HOME: home, NO_COLOR: '1', npm_config_cache: npmCache}
    const bin = createRequire(import.meta.url).resolve('@conciv/cli/bin')
    return {project, home, env, bin}
  }

  initTest(
    'init --yes with no npm on PATH plans npm, gives the npm install as a manual step and wires the rest',
    async ({startInit}) => {
      const {project, home, env, bin} = seedProject(['git'])
      mkdirSync(join(home, '.claude'))

      const child = startInit(project, env, bin)
      const chunks: string[] = []
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => chunks.push(chunk))
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => chunks.push(chunk))
      const [exitCode] = await once(child, 'close')
      const output = chunks.join('')

      expect(exitCode).toBe(0)

      expect(output).toContain('Detected: vite (vite.config.ts) · npm · harnesses: claude')
      expect(output).toContain('Installing @conciv/it with npm')
      expect(output).toContain('needs a manual step (spawn npm ENOENT)')
      expect(output).toContain('The automatic install failed. Run this in your project:')
      expect(output).toMatch(/^│ +npm install --save-dev @conciv\/it +│$/m)
      expect(readFileSync(join(project, 'package.json'), 'utf8')).toBe(manifest)
      expect(output).toContain('Wired vite.config.ts')
      expect(readFileSync(join(project, 'vite.config.ts'), 'utf8')).toBe(
        "import {defineConfig} from 'vite'\nimport conciv from '@conciv/it/plugin/vite'\n\nexport default defineConfig({plugins: [conciv()]})\n",
      )
      expect(output).toContain('Wrote the conciv section to AGENTS.md')
      const agentsMd = readFileSync(join(project, 'AGENTS.md'), 'utf8')
      expect(output).toContain('Installing the conciv claude plugin')
      expect(output).toContain('claude plugin install conciv-connect@conciv --scope local')
      expect(
        JSON.parse(readFileSync(join(project, '.conciv/claude-connect/.claude-plugin/marketplace.json'), 'utf8')),
      ).toMatchObject({name: 'conciv', plugins: [{name: 'conciv-connect'}]})
      expect(existsSync(join(project, '.conciv/claude-connect/conciv-connect/.mcp.json'))).toBe(false)
      const skill = readFileSync(join(project, '.conciv/claude-connect/conciv-connect/skills/conciv/SKILL.md'), 'utf8')
      for (const taught of [agentsMd, skill]) {
        expect(taught).toContain('1. Call `list_tabs` (CLI: `.conciv/bin/conciv tools tabs`).')
        expect(taught).toContain('With no tab listed, the answer has a sign-in link.')
        expect(taught).toContain("do everything in that page with conciv, the app's own login included")
        expect(taught).toContain(
          '`return await external_page_snapshot({})`, or `.conciv/bin/conciv tools page snapshot`',
        )
        expect(taught).toContain('`page_fill_form`')
        expect(taught).toContain('`page_eval` runs code in the page. It is the last resort')
        expect(taught).not.toMatch(/getComputedStyle|elementFromPoint|on `window`|only when the `conciv` MCP server/)
      }
    },
  )

  function childPids(pid: number): number[] {
    const listed = spawnSync('pgrep', ['-P', String(pid)], {encoding: 'utf8'}).stdout
    return listed.split('\n').filter(Boolean).map(Number)
  }

  function alive(pid: number): boolean {
    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }

  initTest(
    'SIGTERM while the claude plugin installs stops the claude command, puts the config back and says so',
    async ({startInit, registry}) => {
      const {project, home, env, bin} = seedProject(['git'])
      mkdirSync(join(home, '.claude'))
      writeFileSync(join(env.PATH, 'claude'), `#!/bin/sh\nexec /usr/bin/curl -s ${registry.url}\n`, {mode: 0o755})

      const child = startInit(project, env, bin)
      const output: string[] = []
      const read = (chunk: string) => output.push(chunk)
      child.stdout.setEncoding('utf8').on('data', read)
      child.stderr.setEncoding('utf8').on('data', read)
      const closed = once(child, 'close')
      await registry.asked
      const initPid = child.pid
      if (initPid === undefined) throw new Error('conciv init did not start')
      const commands = childPids(initPid)
      expect(commands).toHaveLength(1)
      const [claudePid] = commands
      if (claudePid === undefined) throw new Error('conciv init started no claude command')
      process.kill(initPid, 'SIGTERM')
      const [exitCode] = await closed

      expect(exitCode).toBe(128 + constants.signals.SIGTERM)
      expect(alive(claudePid)).toBe(false)
      expect(output.join('')).toContain('Installing the conciv claude plugin')
      expect(output.join('')).toContain('Interrupted')
      expect(output.join('')).toContain('your config was restored.')
      expect(readFileSync(join(project, 'vite.config.ts'), 'utf8')).not.toContain('conciv')
      expect(existsSync(join(project, '.conciv/claude-connect/.claude-plugin/marketplace.json'))).toBe(false)
    },
  )

  for (const stop of [
    {name: 'Ctrl-C', signal: 'SIGINT', group: true},
    {name: 'SIGTERM', signal: 'SIGTERM', group: false},
    {name: 'SIGHUP', signal: 'SIGHUP', group: false},
  ] satisfies {name: string; signal: NodeJS.Signals; group: boolean}[]) {
    initTest(
      `${stop.name} while @conciv/it installs stops the npm install, puts package.json back and says the config was restored`,
      async ({startInit, registry}) => {
        const {project, env, bin} = seedProject(['npm', 'git'])

        const child = startInit(project, {...env, npm_config_registry: registry.url}, bin)
        const output: string[] = []
        const read = (chunk: string) => output.push(chunk)
        child.stdout.setEncoding('utf8').on('data', read)
        child.stderr.setEncoding('utf8').on('data', read)
        const closed = once(child, 'close')
        await registry.asked
        const initPid = child.pid
        if (initPid === undefined) throw new Error('conciv init did not start')
        const installs = childPids(initPid)
        expect(installs).toHaveLength(1)
        const [installPid] = installs
        if (installPid === undefined) throw new Error('conciv init started no npm install')
        process.kill(stop.group ? -initPid : initPid, stop.signal)
        const [exitCode] = await closed

        expect(exitCode).toBe(128 + constants.signals[stop.signal])
        expect(alive(installPid)).toBe(false)
        expect(output.join('')).toContain('Installing @conciv/it with npm')
        expect(output.join('')).toContain('Interrupted')
        expect(output.join('')).toContain('your config was restored.')
        expect(readFileSync(join(project, 'package.json'), 'utf8')).toBe(manifest)
        expect(readFileSync(join(project, 'vite.config.ts'), 'utf8')).not.toContain('conciv')
      },
    )
  }
})
