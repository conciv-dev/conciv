import {mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {DEFAULT_RUNTIME_FILE, localUrl, withContext, withLoadedPage} from '../../../src/s03/anchors/loader.js'
import {fixture, runCli} from '../../utils/s03-anchors/cli.js'

describe('the stored-page loader', () => {
  test('snapshots a local fixture page to .mhtml, reloads it, injects the runtime and asserts the global', async () => {
    const mhtml = join(tempDir('s03-loader-'), 'shop-a.mhtml')
    const saved = runCli(['snapshot', fixture('shop-a', 'day0.html'), mhtml])
    expect(saved.code).toBe(0)
    expect(readFileSync(mhtml, 'utf8')).toMatch(/^From: <Saved by Blink>/)
    const loaded = await withContext((context) =>
      withLoadedPage(context, mhtml, DEFAULT_RUNTIME_FILE, async (page) => ({
        rows: await page.locator('li').count(),
        global: await page.evaluate(() => typeof Reflect.get(Reflect.get(window, '__concivOverlay'), 'resolveAnchor')),
      })),
    )
    expect(loaded).toEqual({rows: 22, global: 'function'})
  })

  test.for<[string, string, string | undefined]>([
    ['a runtime file that does not exist', 'absent.js', undefined],
    ['a runtime that defines no global', 'inert.js', 'const inert = 1'],
  ])('%s is UNDECIDED: runtime-absent', ([, name, source]) => {
    const dir = tempDir('s03-runtime-')
    if (source !== undefined) writeFileSync(join(dir, name), source)
    const outcome = runCli([
      'reresolve',
      '--ops',
      fixture('shop-a', 'ops.json'),
      '--day0',
      fixture('shop-a', 'day0.html'),
      '--dayN',
      fixture('shop-a', 'dayN.html'),
      '--out',
      join(dir, 'records.jsonl'),
      '--runtime',
      join(dir, name),
    ])
    expect(outcome.code).toBe(2)
    expect(outcome.stderr).toContain('UNDECIDED: runtime-absent')
  })

  test('a browser that cannot start is UNDECIDED: browser-unavailable', () => {
    const empty = join(tempDir('s03-nobrowser-'), 'browsers')
    mkdirSync(empty)
    const outcome = runCli(['snapshot', fixture('shop-a', 'day0.html'), join(empty, 'x.mhtml')], {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH: empty,
    })
    expect(outcome.code).toBe(2)
    expect(outcome.stderr).toContain('UNDECIDED: browser-unavailable')
  })

  test.for<[string, boolean]>([
    ['https://example.com/', false],
    ['http://localhost:8080/', false],
    ['http://10.0.0.5/', false],
    ['http://127.0.0.1.example.com/', false],
    ['ftp://127.0.0.1/', false],
    ['http://127.0.0.1:4100/page.html', true],
    ['file:///srv/fixtures/page.html', true],
    ['/srv/fixtures/page.html', true],
  ])('target %s is local-only: %s', ([target, allowed]) => {
    if (allowed) expect(localUrl(target)).toMatch(/^(file|http):/)
    else expect(() => localUrl(target)).toThrow('non-local target refused')
  })

  test('no source file under src/s03 uses addScriptTag', () => {
    const SRC = fileURLToPath(new URL('../../../src/s03', import.meta.url))
    const files = readdirSync(SRC, {recursive: true, withFileTypes: true}).filter((entry) => entry.isFile())
    const offenders = files
      .map((entry) => join(entry.parentPath, entry.name))
      .filter((file) => readFileSync(file, 'utf8').includes('addScriptTag'))
    expect(files.length).toBeGreaterThan(0)
    expect(offenders).toEqual([])
  })
})
